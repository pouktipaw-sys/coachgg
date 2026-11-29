"""Suivi des champions sur la minimap (exécution : OpenCV + NumPy uniquement, pas de PyTorch).

1. Détection : le modèle maison (ONNX, lu par cv2.dnn) donne les centres des icônes et leur équipe (anneau or = toi,
   bleu = allié, rouge = ennemi).
2. Identification : chaque icône est comparée aux portraits des champions de SA partie (5 par équipe au plus), et
   l'affectation la plus cohérente est choisie (ressemblance du portrait + continuité du trajet).
3. Lissage : suppression des sauts impossibles (une détection isolée loin du trajet), sans toucher aux vrais
   téléportations (retour à la base, Téléportation), qui durent.
"""
from __future__ import annotations

import itertools
import math
import os

import cv2
import numpy as np

TEAMS = ("self", "ally", "enemy")
INPUT = 256
STRIDE = 4
G = INPUT // STRIDE
RING_FRAC = 0.11      # épaisseur de l'anneau / diamètre (rendu du jeu : 8 à 14 %)
PATCH = 16            # côté du portrait comparé (px)
MAX_SPEED = 0.06      # déplacement max crédible par seconde (fraction de la carte ; ~ 900 unités/s, Flash compris)


def decode(out: np.ndarray, thr: float = 0.35, nms: int = 3):
    """Sortie du modèle [5, G, G] → [(x, y, équipe, score)] normalisés sur la minimap."""
    heat, off = out[:3], out[3:5]
    dets = []
    for t in range(3):
        h = heat[t]
        pad = np.pad(h, nms // 2, constant_values=0)
        win = np.lib.stride_tricks.sliding_window_view(pad, (nms, nms)).max(axis=(2, 3))
        ys, xs = np.nonzero((h >= win) & (h >= thr))
        for y, x in zip(ys, xs):
            dets.append(((x + float(off[0, y, x])) / G, (y + float(off[1, y, x])) / G, TEAMS[t], float(h[y, x])))
    # Une même icône vue par deux équipes (anneau ambigu) : on garde la plus probable.
    dets.sort(key=lambda d: -d[3])
    kept: list = []
    for d in dets:
        if all(math.hypot(d[0] - k[0], d[1] - k[1]) > 0.012 for k in kept):
            kept.append(d)
    return kept


class Detector:
    def __init__(self, model_path: str):
        self.net = cv2.dnn.readNetFromONNX(model_path)

    def __call__(self, minimap_bgr: np.ndarray, thr: float = 0.35):
        img = minimap_bgr if minimap_bgr.shape[:2] == (INPUT, INPUT) else cv2.resize(minimap_bgr, (INPUT, INPUT), interpolation=cv2.INTER_AREA)
        self.net.setInput(cv2.dnn.blobFromImage(img, 1 / 255.0, (INPUT, INPUT), swapRB=True))
        return decode(self.net.forward()[0], thr)


def _disc_mask(n: int) -> np.ndarray:
    yy, xx = np.mgrid[0:n, 0:n]
    return ((xx - (n - 1) / 2) ** 2 + (yy - (n - 1) / 2) ** 2) <= (n / 2) ** 2


_MASK = _disc_mask(PATCH)


def _norm(p: np.ndarray) -> np.ndarray:
    v = p.astype(np.float32)[_MASK]  # [N, 3]
    v = v - v.mean(axis=0, keepdims=True)
    n = np.linalg.norm(v)
    return v / n if n > 1e-6 else v


def template(icon_bgr: np.ndarray) -> np.ndarray:
    """Portrait de référence (icône Data Dragon) : centre de l'image, même cadrage que sur la minimap."""
    h = icon_bgr.shape[0]
    a, b = int(h * 0.06), int(h * 0.94)
    c = icon_bgr[a:b, a:b]
    m = int(c.shape[0] * 0.075)  # on garde 85 % du portrait (le bord est mangé par l'anneau et le flou)
    c = c[m: c.shape[0] - m, m: c.shape[0] - m]
    return _norm(cv2.resize(c, (PATCH, PATCH), interpolation=cv2.INTER_AREA))


SHIFTS = [(dx, dy) for dx in (-2, -1, 0, 1, 2) for dy in (-2, -1, 0, 1, 2) if abs(dx) + abs(dy) <= 3]


def patch_at(minimap_bgr: np.ndarray, x: float, y: float, d: float, shifts=((0, 0),)) -> np.ndarray | None:
    """Portrait(s) vu(s) sur la minimap autour du centre (x, y), icône de diamètre d (fractions de la minimap).
    Avec plusieurs décalages (px), renvoie une pile [k, N, 3] : le centre détecté peut être décalé de 1-2 px."""
    S = minimap_bgr.shape[0]
    inner = d * (1 - 2 * RING_FRAC) * 0.85 * S
    r = inner / 2
    out = []
    for dx, dy in shifts:
        cx, cy = x * S + dx, y * S + dy
        x0, y0, x1, y1 = int(round(cx - r)), int(round(cy - r)), int(round(cx + r)), int(round(cy + r))
        if x1 - x0 < 4 or x0 < 0 or y0 < 0 or x1 > S or y1 > S:
            continue
        out.append(_norm(cv2.resize(minimap_bgr[y0:y1, x0:x1], (PATCH, PATCH), interpolation=cv2.INTER_AREA)))
    if not out:
        return None
    return out[0] if len(shifts) == 1 else np.stack(out)


def similarity(p: np.ndarray | None, t: np.ndarray) -> float:
    """Corrélation normalisée (meilleur décalage si p est une pile)."""
    if p is None:
        return 0.0
    if p.ndim == 3:
        return float((p * t[None]).sum(axis=(1, 2)).max())
    return float((p * t).sum())


def assign(scores: np.ndarray, motion: np.ndarray) -> list[tuple[int, int]]:
    """Affectation détections (lignes) → champions (colonnes) maximisant ressemblance − pénalité de trajet.
    Au plus 5 colonnes : recherche exhaustive (≤ 120 permutations par équipe)."""
    nd, nc = scores.shape
    if nd == 0 or nc == 0:
        return []
    gain = scores - motion
    best, best_pairs = -1e9, []
    k = min(nd, nc)
    for dets in itertools.combinations(range(nd), k):
        for champs in itertools.permutations(range(nc), k):
            g = sum(gain[d, c] for d, c in zip(dets, champs))
            if g > best:
                best, best_pairs = g, list(zip(dets, champs))
    return best_pairs


def estimate_icon_size(frames: list[np.ndarray], dets_per_frame: list[list], templates: dict[str, np.ndarray]) -> float:
    """Taille des icônes (réglage du joueur, constante dans une vidéo) : celle qui fait le mieux ressembler les portraits."""
    best = (0.08, -1.0)
    for d in np.arange(0.055, 0.106, 0.005):
        tot, n = 0.0, 0
        for img, dets in zip(frames, dets_per_frame):
            for (x, y, _t, _s) in dets:
                p = patch_at(img, x, y, d)
                if p is None:
                    continue
                tot += max(similarity(p, t) for t in templates.values())
                n += 1
        if n and tot / n > best[1]:
            best = (float(d), tot / n)
    return best[0]


class Tracker:
    """Identifie et suit les champions d'une partie. roster : [{key, team: "ally"|"enemy", self: bool, icon: ndarray}].

    Hors ligne (toute la vidéo est connue) :
      1. chaque détection reçoit sa ressemblance avec chaque champion de son équipe ;
      2. les détections sont reliées en « tronçons » continus (même équipe, déplacement crédible, trou < 1,5 s) ;
      3. chaque tronçon est nommé EN ENTIER (somme des ressemblances sur toutes ses images), les plus sûrs d'abord,
         sans jamais donner le même nom à deux tronçons simultanés. Beaucoup plus fiable qu'image par image :
         une icône de 15 px peut ressembler à un autre portrait sur une image, rarement sur trente.
    """

    def __init__(self, roster: list[dict], icon_d: float):
        self.roster = roster
        self.d = icon_d
        self.tpl = {r["key"]: template(r["icon"]) for r in roster}
        self.me = next((r["key"] for r in roster if r.get("self")), None)
        self.obs: list[dict] = []  # {t, x, y, team, score, sims: {clé: ressemblance}}
        self.tracks: dict[str, list] = {r["key"]: [] for r in roster}

    def _group(self, team):
        if team == "self":
            return [self.me] if self.me else []
        return [r["key"] for r in self.roster if r["team"] == team and not r.get("self")]

    def update(self, t: float, img: np.ndarray, dets: list):
        for (x, y, team, s) in dets:
            champs = self._group(team)
            if not champs:
                continue
            p = patch_at(img, x, y, self.d, SHIFTS)
            self.obs.append({"t": t, "x": x, "y": y, "team": team, "score": s, "sims": {c: similarity(p, self.tpl[c]) for c in champs}})

    def finish(self):
        # « toi » : au plus une icône par instant (la plus sûre) ; les autres sont rendues à l'équipe alliée.
        by_t: dict[float, list] = {}
        for o in self.obs:
            if o["team"] == "self":
                by_t.setdefault(o["t"], []).append(o)
        allies = self._group("ally")
        for lst in by_t.values():
            lst.sort(key=lambda o: -o["score"])
            for o in lst[1:]:
                o["team"] = "ally"
                o["sims"] = {c: 0.0 for c in allies}
        for team in ("self", "ally", "enemy"):
            champs = self._group(team)
            obs = sorted((o for o in self.obs if o["team"] == team), key=lambda o: o["t"])
            if not champs or not obs:
                continue
            if team == "self":
                self.tracks[champs[0]] = [[round(o["t"], 2), round(o["x"], 4), round(o["y"], 4), round(min(1.0, o["score"]), 2), round(o["sims"][champs[0]], 2)] for o in obs]
                continue
            pieces = link(obs)
            for c, piece in name_pieces(pieces, champs):
                self.tracks[c] += [[round(o["t"], 2), round(o["x"], 4), round(o["y"], 4), round(min(1.0, o["score"]), 2), round(o["sims"][c], 2)] for o in piece]
            for c in champs:
                self.tracks[c].sort(key=lambda p: p[0])


def link(obs: list[dict], max_gap: float = 1.5) -> list[list[dict]]:
    """Relie les détections d'une équipe en tronçons : à chaque instant, appariement au plus proche (déplacement crédible)."""
    pieces: list[list[dict]] = []
    open_: list[list[dict]] = []
    times = sorted({o["t"] for o in obs})
    by_t: dict[float, list] = {}
    for o in obs:
        by_t.setdefault(o["t"], []).append(o)
    for t in times:
        cur = by_t[t]
        open_ = [p for p in open_ if t - p[-1]["t"] <= max_gap] + []
        pairs = []
        for i, p in enumerate(open_):
            last = p[-1]
            lim = MAX_SPEED * (t - last["t"]) + 0.02
            for j, o in enumerate(cur):
                dd = math.hypot(o["x"] - last["x"], o["y"] - last["y"])
                if dd <= lim:
                    pairs.append((dd, i, j))
        used_p, used_o = set(), set()
        for dd, i, j in sorted(pairs):
            if i in used_p or j in used_o:
                continue
            used_p.add(i)
            used_o.add(j)
            open_[i].append(cur[j])
        for j, o in enumerate(cur):
            if j not in used_o:
                p = [o]
                pieces.append(p)
                open_.append(p)
    return pieces


def name_pieces(pieces: list[list[dict]], champs: list[str]):
    """Nomme les tronçons : le plus sûr d'abord (somme des ressemblances, écart avec le 2e choix), sans doublon simultané.
    Un tronçon trop court et ambigu reste sans nom (mieux vaut un trou qu'une fausse position)."""
    scored = []
    for p in pieces:
        tot = {c: sum(o["sims"].get(c, 0.0) for o in p) for c in champs}
        ranked = sorted(tot.items(), key=lambda kv: -kv[1])
        best = ranked[0][1]
        second = ranked[1][1] if len(ranked) > 1 else 0.0
        scored.append((best - second + 0.1 * best, p, tot))
    used: dict[str, set] = {c: set() for c in champs}
    out = []
    for _conf, p, tot in sorted(scored, key=lambda s: -s[0]):
        times = {o["t"] for o in p}
        for c, v in sorted(tot.items(), key=lambda kv: -kv[1]):
            if v / len(p) < 0.05:
                break
            clash = len(times & used[c])
            if clash > 0.5 * len(p):
                continue  # ce nom est déjà porté par un tronçon plus sûr au même moment : choix suivant
            keep = [o for o in p if o["t"] not in used[c]]
            used[c] |= {o["t"] for o in keep}
            out.append((c, keep))
            break
    return out


def clean_track(points: list, max_speed: float = MAX_SPEED) -> list:
    """Enlève les points isolés incompatibles avec leurs deux voisins (erreur d'identification d'une image)."""
    if len(points) < 3:
        return points
    keep = [True] * len(points)
    for i in range(1, len(points) - 1):
        (t0, x0, y0), (t1, x1, y1), (t2, x2, y2) = (points[i - 1][:3], points[i][:3], points[i + 1][:3])
        far_prev = math.hypot(x1 - x0, y1 - y0) > max_speed * max(0.25, t1 - t0) + 0.04
        far_next = math.hypot(x2 - x1, y2 - y1) > max_speed * max(0.25, t2 - t1) + 0.04
        close_ends = math.hypot(x2 - x0, y2 - y0) <= max_speed * max(0.25, t2 - t0) + 0.04
        if far_prev and far_next and close_ends:
            keep[i] = False
    return [p for p, k in zip(points, keep) if k]


def load_icon(path: str) -> np.ndarray | None:
    return cv2.imread(path, cv2.IMREAD_COLOR) if path and os.path.exists(path) else None
