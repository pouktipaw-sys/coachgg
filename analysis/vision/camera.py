"""Où es-tu sur la minimap, même caméra libre et icône cachée ?

1. Rectangle de caméra (cadre gris-blanc de la minimap = ce que montre l'écran). Sa TAILLE est la même pendant toute la
   partie (elle ne dépend que de l'écran et du zoom) : on l'estime une fois sur la vidéo, puis on ne cherche plus que sa
   position à chaque image. Le cadre peut être coupé par le bord de la carte (côtés invisibles ignorés), flou ou
   pâle (stream compressé) : on cherche des traits clairs et fins, pas du blanc pur.
2. Ta barre de vie au-dessus de ton champion : dans League of Legends, la TIENNE est verte (alliés bleus, ennemis
   rouges). Sa position à l'écran, reportée dans le rectangle de caméra, donne ta position sur la minimap.
   Sa longueur doit correspondre à la vie lue sur l'interface : ça écarte l'herbe et les effets verts.
"""
from __future__ import annotations

import math

import cv2
import numpy as np

LINE = 128          # côté de la carte des traits (px)
VIEW_W, VIEW_H = 1280, 720
LINE_ON = 0.35      # seuil « trait » (carte binaire, stockée en bits : ~2 Ko par image)
BOX_MIN_SPEC = 0.2
BOX_TRACK_SCORE = 0.3
BOX_TRACK_SPEC = 0.12


def line_bits(minimap_bgr: np.ndarray) -> np.ndarray:
    """Carte binaire des traits clairs, fins et peu colorés de la minimap, compressée en bits."""
    m = cv2.resize(minimap_bgr, (LINE, LINE), interpolation=cv2.INTER_AREA).astype(np.float32)
    lo = m.min(axis=2)
    sat = m.max(axis=2) - lo
    hp = lo - cv2.blur(lo, (7, 7))
    on = ((hp / 35.0 > LINE_ON) & (sat < 60) & (lo > 90)).astype(np.uint8)
    # Traits fins seulement : l'intérieur des taches claires (effets de sorts, texte) est retiré.
    core = cv2.erode(on, np.ones((3, 3), np.uint8))
    return np.packbits((on > 0) & (core == 0))


def unbits(bits: np.ndarray) -> np.ndarray:
    return np.unpackbits(bits)[: LINE * LINE].reshape(LINE, LINE).astype(np.float32)


def static_mask(bits: list[np.ndarray]) -> np.ndarray:
    """Traits immobiles (bord de la carte, cadres d'une incrustation de stream, icônes fixes) : présents sur plus de
    40 % des images. Le rectangle de caméra, lui, bouge avec toi."""
    if len(bits) < 8:
        return np.zeros((LINE, LINE), bool)
    freq = np.mean([unbits(b) for b in bits[:: max(1, len(bits) // 200)]], axis=0)
    return cv2.dilate((freq > 0.4).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0


def clean_map(bits: np.ndarray, static: np.ndarray) -> np.ndarray:
    L = unbits(bits)
    L[static] = 0
    return L


def _segment_sums(A: np.ndarray, length: int):
    """Sommes (valeurs, pixels visibles) sur tous les segments horizontaux de `length` px."""
    V = np.nan_to_num(A)
    C = (~np.isnan(A)).astype(np.float32)
    z = np.zeros((A.shape[0], 1), np.float32)
    cs = np.concatenate([z, np.cumsum(V, 1)], 1)
    cc = np.concatenate([z, np.cumsum(C, 1)], 1)
    return cs[:, length:] - cs[:, :-length], cc[:, length:] - cc[:, :-length]


def rect_scores(L: np.ndarray, w: int, h: int):
    """Score de chaque position d'un cadre w×h : part des pixels « trait » sur ses côtés visibles (bande ±1 px).
    Les côtés hors de la carte ne comptent pas, mais il faut l'équivalent de 2,4 côtés visibles.
    Renvoie (scores, décalage y, décalage x) : la case [i, j] correspond au coin (j − dx, i − dy) sur la carte."""
    S = L.shape[0]
    P = np.full((S + 2 * h + 2, S + 2 * w + 2), np.nan, np.float32)
    P[h + 1:h + 1 + S, w + 1:w + 1 + S] = L
    Pv = np.fmax(np.fmax(P, np.roll(P, 1, 0)), np.roll(P, -1, 0))
    Ph = np.fmax(np.fmax(P, np.roll(P, 1, 1)), np.roll(P, -1, 1))
    sh, ch = _segment_sums(Pv, w)
    sv, cv_ = _segment_sums(Ph.T, h)
    sv, cv_ = sv.T, cv_.T
    R, Cn = P.shape[0] - h, P.shape[1] - w
    sides = [
        (sh[:R, :Cn], ch[:R, :Cn], w), (sh[h:h + R, :Cn], ch[h:h + R, :Cn], w),
        (sv[:R, :Cn], cv_[:R, :Cn], h), (sv[:R, w:w + Cn], cv_[:R, w:w + Cn], h),
    ]
    vis = sum(c / n for _, c, n in sides)
    tot = sum(s for s, _, _ in sides)
    cnt = sum(c for _, c, _ in sides)
    return np.where((vis >= 2.4) & (cnt > 0), tot / np.maximum(cnt, 1), 0), h + 1, w + 1


def _score_at(L: np.ndarray, x: int, y: int, w: int, h: int) -> float:
    """Score d'un cadre précis (même règle que rect_scores, côtés hors carte ignorés)."""
    S = L.shape[0]
    tot = cnt = 0.0
    vis = 0.0
    for (ax, ay, bx, by, n) in ((x, y, x + w, y, w), (x, y + h, x + w, y + h, w), (x, y, x, y + h, h), (x + w, y, x + w, y + h, h)):
        xs = np.clip(np.arange(min(ax, bx), max(ax, bx) + (1 if ax != bx else 1)), -1, S)
        ys = np.clip(np.arange(min(ay, by), max(ay, by) + 1), -1, S)
        if ax == bx:
            xs = np.full(len(ys), ax)
        else:
            ys = np.full(len(xs), ay)
        ok = (xs >= 0) & (xs < S) & (ys >= 0) & (ys < S)
        if not ok.any():
            continue
        xv, yv = xs[ok], ys[ok]
        band = np.maximum.reduce([L[np.clip(yv + dy, 0, S - 1), np.clip(xv + dx, 0, S - 1)] for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))])
        tot += float(band.sum())
        cnt += len(xv)
        vis += len(xv) / max(1, n)
    return tot / cnt if cnt and vis >= 2.4 else 0.0


def specificity(L: np.ndarray, x: int, y: int, w: int, h: int, s: float) -> float:
    """Un vrai cadre a des côtés nets : le même cadre rétréci ou agrandi de 3 px ne tombe sur rien.
    Un « cadre » posé sur des traits du décor, lui, reste bon quand on le décale : spécificité faible."""
    inner = _score_at(L, x + 3, y + 3, max(2, w - 6), max(2, h - 6))
    outer = _score_at(L, x - 3, y - 3, w + 6, h + 6)
    return s - max(inner, outer)


def best_rect(L: np.ndarray, w: int, h: int):
    sc, oy, ox = rect_scores(L, w, h)
    k = int(np.argmax(sc))
    i, j = divmod(k, sc.shape[1])
    return float(sc[i, j]), j - ox, i - oy


def _better(v: float, w: int, h: int, best) -> bool:
    """Plus net, ou aussi net et plus grand (la bande de ±1 px laisse un cadre un peu plus petit « tenir » aussi)."""
    return v > best[0] + 0.005 or (abs(v - best[0]) <= 0.005 and w * h > best[1] * best[2])


def estimate_box_size(maps: list[np.ndarray]):
    """Taille du rectangle de caméra (w, h en px de la carte des traits) : celle dont le meilleur placement est le plus
    net (spécificité médiane) sur un échantillon d'images. None si aucun cadre ne ressort (minimap masquée, autre jeu)."""
    if not maps:
        return None
    sample = maps[:: max(1, len(maps) // 30)][:30]
    best = None
    for w in range(24, 60, 2):  # 19 à 47 % de la largeur de la carte : plage des réglages d'écran et de zoom
        for r in (0.45, 0.5, 0.55, 0.6, 0.65, 0.7):
            h = int(round(w * r))
            sp = []
            for L in sample:
                s, x, y = best_rect(L, w, h)
                sp.append(specificity(L, x, y, w, h, s))
            v = float(np.median(sp))
            if best is None or _better(v, w, h, best):
                best = (v, w, h)
    if best:  # affinage au pixel près autour de la meilleure taille
        _, w0, h0 = best
        for w in (w0 - 1, w0, w0 + 1):
            for h in (h0 - 1, h0, h0 + 1):
                sp = []
                for L in sample:
                    s, x, y = best_rect(L, w, h)
                    sp.append(specificity(L, x, y, w, h, s))
                v = float(np.median(sp))
                if _better(v, w, h, best):
                    best = (v, w, h)
    return (best[1], best[2]) if best and best[0] >= BOX_MIN_SPEC else None


def track_boxes(bits: list[np.ndarray], static: np.ndarray, size, fps: float = 4.0) -> list:
    """Rectangle de caméra à chaque image : (x, y, w, h, score) normalisés (x, y peuvent sortir de [0, 1] si coupé),
    ou None. Accepté si ses côtés sont nets (score et spécificité) ; une image isolée qui « saute » loin alors que le
    cadre précédent reste visible est ignorée ; les trous d'une seconde au plus, sans déplacement, sont comblés."""
    if not size:
        return [None] * len(bits)
    w, h = size
    raw: list = []
    prev = None
    for b in bits:
        L = clean_map(b, static)
        sc, oy, ox = rect_scores(L, w, h)
        k = int(np.argmax(sc))
        i, j = divmod(k, sc.shape[1])
        s, x, y = float(sc[i, j]), j - ox, i - oy
        if prev is not None and math.hypot(x - prev[0], y - prev[1]) > 0.25 * LINE:
            pi, pj = int(prev[1] + oy), int(prev[0] + ox)
            near = sc[max(0, pi - 3):pi + 4, max(0, pj - 3):pj + 4]
            if near.size and float(near.max()) >= max(BOX_TRACK_SCORE, s - 0.1):
                di, dj = divmod(int(np.argmax(near)), near.shape[1])
                s, x, y = float(near.max()), max(0, pj - 3) + dj - ox, max(0, pi - 3) + di - oy
        if s >= BOX_TRACK_SCORE and specificity(L, x, y, w, h, s) >= BOX_TRACK_SPEC:
            prev = (x, y)
            raw.append((x, y, s))
        else:
            raw.append(None)
    # Trous courts : le cadre était là avant et après, presque au même endroit.
    gap = int(round(fps))
    for i in range(len(raw)):
        if raw[i] is not None:
            continue
        a = next((k for k in range(i - 1, max(-1, i - gap - 1), -1) if raw[k] is not None), None)
        b = next((k for k in range(i + 1, min(len(raw), i + gap + 1)) if raw[k] is not None), None)
        if a is not None and b is not None and b - a <= gap + 1:
            pa, pb = raw[a], raw[b]
            if math.hypot(pa[0] - pb[0], pa[1] - pb[1]) <= 0.06 * LINE:
                k = (i - a) / (b - a)
                raw[i] = (pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k, 0.0)
    return [None if r is None else (r[0] / LINE, r[1] / LINE, w / LINE, h / LINE, round(r[2], 2)) for r in raw]


# ───────────────────────── ta barre de vie (verte) au-dessus de ton champion ─────────────────────────

def bar_candidates(view_bgr: np.ndarray, exclude: list[tuple[int, int, int, int]]) -> list[tuple[int, int, int, int]]:
    """Traits verts fins et plus clairs que juste au-dessus et en dessous (cadre sombre de la barre) : (x, y, w, h) px
    dans une vue 1280×720. Seuils larges : sur un stream délavé, le vert de la barre est peu saturé."""
    hsv = cv2.cvtColor(view_bgr, cv2.COLOR_BGR2HSV)
    hh, s, v = hsv[..., 0].astype(np.int16), hsv[..., 1].astype(np.int16), hsv[..., 2].astype(np.int16)
    up, dn = np.roll(v, 3, axis=0), np.roll(v, -3, axis=0)
    g = ((hh >= 38) & (hh <= 78) & (s >= 50) & (v >= 125) & (v - up >= 25) & (v - dn >= 25)).astype(np.uint8)
    for (x0, y0, x1, y1) in exclude:
        g[max(0, y0):y1, max(0, x0):x1] = 0
    n, _, st, _ = cv2.connectedComponentsWithStats(g, connectivity=8)
    out = []
    for i in range(1, n):
        x, y, w, h, area = (int(q) for q in st[i])
        if 5 <= w <= 110 and 1 <= h <= 6 and w >= 3 * h and area >= 0.5 * w * h:
            out.append((x, y, w, h))
    return out


def bar_full_width(cands: list[list], hp: list) -> float | None:
    """Longueur de ta barre à pleine vie (px) : longueur typique quand l'interface dit « vie ≥ 90 % »."""
    ws = [max(c[2] for c in cs) for cs, v in zip(cands, hp) if cs and v is not None and v >= 0.9]
    if len(ws) < 5:
        return None
    return float(np.percentile(ws, 75))


def pick_bar(cands: list, hp: float | None, full: float | None):
    """Ta barre parmi les candidats : celle dont la longueur correspond à ta vie (± 25 % de la pleine longueur)."""
    if not cands or not full:
        return None
    if hp is None:
        ok = [c for c in cands if 0.15 * full <= c[2] <= 1.15 * full]
        return max(ok, key=lambda c: c[2]) if ok else None
    if hp < 0.08:
        return None  # barre presque vide : illisible
    err = [(abs(c[2] / full - hp), c) for c in cands if c[2] <= 1.15 * full]
    err = [e for e in err if e[0] <= 0.25]
    return min(err, key=lambda e: e[0])[1] if err else None


def self_on_minimap(box, bar, full: float):
    """Position sur la minimap : centre de ton champion à l'écran (sous la barre), reporté dans le rectangle de caméra."""
    sx = (bar[0] + full / 2) / VIEW_W
    sy = min(1.0, (bar[1] + 0.07 * VIEW_H) / VIEW_H)
    return box[0] + sx * box[2], box[1] + sy * box[3]


def snap_to_icon(p, dets: list, radius: float = 0.035):
    """Recale sur l'icône détectée la plus proche (toutes équipes : ton portrait est souvent pris pour un ennemi)."""
    near = [d for d in dets if math.hypot(d[0] - p[0], d[1] - p[1]) <= radius]
    return min(near, key=lambda d: math.hypot(d[0] - p[0], d[1] - p[1])) if near else None


def locked_from_bars(on_screen: list) -> bool:
    """Caméra verrouillée sur toi ? Oui si ta barre est presque toujours au centre de l'écran (médiane < 6 %)."""
    d = [math.hypot(x - 0.5, y - 0.5) for x, y in on_screen]
    return bool(d) and float(np.median(d)) < 0.06
