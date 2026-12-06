#!/usr/bin/env python3
"""CoachGG — suivi des champions sur la minimap + lecture de la barre de vie (version track-0.1.0, expérimental).

    track.py --video v.mp4 --width W --height H --duration-ms D --minimap x,y,w,h --out tracks.json
             [--roster roster.json] [--fps 4] [--assets dossier] [--model fichier.onnx] [--no-hud]

roster.json : [{"champion": "Ahri", "team": "ally"|"enemy", "self": true|false}] (les 10 joueurs de la partie).
Sans roster : positions par équipe seulement (toi / alliés / ennemis), sans nom de champion.

Sortie (--out) : {"version", "fps", "iconSize", "tracks": {champion: [[t_s, x, y, score, ressemblance], ...]},
                  "teams": {"self"|"ally"|"enemy": [[t_s, x, y, score], ...]} (sans roster), "hp": [[t_s, 0..1], ...] | null,
                  "selfCam": [[t_s, x, y, score], ...] (toi : barre de vie verte reportée dans le rectangle de caméra),
                  "stats": {...}}
x, y : position sur la minimap (0..1, origine en haut à gauche). Progression sur stderr : « PROGRESS <0-100> ».
"""
from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "vision"))
from minimap_track import INPUT, Detector, Tracker, clean_track, estimate_icon_size, load_icon  # noqa: E402
import camera  # noqa: E402

VERSION = "track-0.2.0"
DEFAULT_MODEL = os.path.join(HERE, "vision", "models", "minimap_champs.onnx")
HUD_W, HUD_H = 512, 128


def progress(p: float) -> None:
    print(f"PROGRESS {int(max(0, min(100, p)))}", file=sys.stderr, flush=True)


def hud_box(width: int, height: int):
    """Interface du bas, centrée : largeur ~0,85 × hauteur de l'image (identique en 16:9 et en ultra-large)."""
    w = min(width, int(0.85 * height))
    h = int(0.2 * height)
    return (width - w) // 2, height - h, w, h


# ───────────────────────── barre de vie (HUD) ─────────────────────────

def green_mask(bgr: np.ndarray) -> np.ndarray:
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    return (h >= 40) & (h <= 85) & (s >= 90) & (v >= 80)


def longest_runs(m: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Par ligne : longueur et début de la plus longue suite de pixels vrais."""
    h, w = m.shape
    lens = np.zeros(h, int)
    starts = np.zeros(h, int)
    padded = np.zeros((h, w + 2), np.int8)
    padded[:, 1:-1] = m
    d = np.diff(padded, axis=1)
    for y in range(h):
        s = np.nonzero(d[y] == 1)[0]
        e = np.nonzero(d[y] == -1)[0]
        if len(s):
            L = e - s
            k = int(np.argmax(L))
            lens[y], starts[y] = L[k], s[k]
    return lens, starts


def thin_bar_rows(m: np.ndarray) -> np.ndarray:
    """Lignes où se trouve une BARRE : long trait vert continu, fin (pas de vert 6 px au-dessus ni en dessous),
    ce qui écarte l'herbe du décor et les grandes zones vertes."""
    lens, starts = longest_runs(m)
    h = m.shape[0]
    ok = np.zeros(h, bool)
    for y in np.nonzero(lens > HUD_W * 0.12)[0]:
        a, b = starts[y], starts[y] + lens[y]
        above = m[max(0, y - 6), a:b].mean() if y >= 6 else 0.0
        below = m[min(h - 1, y + 6), a:b].mean() if y + 6 < h else 0.0
        ok[y] = above < 0.3 and below < 0.3
    return ok


def hp_series(huds: list[np.ndarray]) -> tuple[list[float | None], dict]:
    """Vie du joueur (0..1) lue sur la barre verte de l'interface, auto-calibrée sur la vidéo :
    • la ligne de la barre = la ligne la plus souvent verte sur une grande longueur ;
    • bord gauche = position la plus fréquente du début du vert ; pleine vie = longueur la plus grande observée.
    Rien n'est renvoyé si aucune barre stable n'est trouvée (interface masquée, autre jeu, réglages exotiques)."""
    if not huds:
        return [], {"ok": False, "reason": "aucune image"}
    # Le texte « 872 / 1202 » écrit sur la barre la coupe en morceaux : on referme les trous horizontaux (≤ 21 px).
    close = np.ones((1, 21), np.uint8)
    masks = [cv2.morphologyEx(green_mask(h).astype(np.uint8), cv2.MORPH_CLOSE, close).astype(bool) for h in huds]
    rows = np.zeros(huds[0].shape[0])
    for m in masks[:: max(1, len(masks) // 300)]:
        rows += thin_bar_rows(m)
    y = int(np.argmax(rows))
    rows *= len(masks) / max(1, len(masks[:: max(1, len(masks) // 300)]))
    if rows[y] < 0.3 * len(masks):
        return [None] * len(huds), {"ok": False, "reason": "pas de barre verte stable dans l'interface"}
    lefts, rights = [], []
    for m in masks:
        # Plus long trait vert continu sur la ligne de la barre (le décor vert à côté de l'interface est ignoré).
        lens, starts = longest_runs(m[max(0, y - 1): y + 2])
        k = int(np.argmax(lens))
        ok = lens[k] > 4
        lefts.append(int(starts[k]) if ok else None)
        rights.append(int(starts[k] + lens[k] - 1) if ok else None)
    known = [l for l in lefts if l is not None]
    if len(known) < 0.3 * len(masks):
        return [None] * len(huds), {"ok": False, "reason": "barre de vie rarement visible"}
    left = int(np.median(known))
    stable = sum(1 for l in known if abs(l - left) <= 3) / len(known)
    full = float(np.percentile([r - left for r, l in zip(rights, lefts) if r is not None and l is not None and abs(l - left) <= 3], 97))
    if stable < 0.6 or full < HUD_W * 0.2:
        return [None] * len(huds), {"ok": False, "reason": "barre instable (interface non standard)"}
    out: list[float | None] = []
    for l, r in zip(lefts, rights):
        if l is None or r is None:
            out.append(0.0 if l is None and r is None else None)  # plus de vert du tout : vie à 0 (mort) ou barre masquée
        elif abs(l - left) > 3:
            out.append(None)
        else:
            out.append(round(min(1.0, (r - left + 1) / (full + 1)), 3))
    return out, {"ok": True, "row": y, "left": left, "fullPx": round(full, 1), "stable": round(stable, 2)}


# ─────────────────── vraies parties : bâtiments fixes, rectangle de caméra ───────────────────

STATIC_CELL = 0.02      # cellule de 2 % de la minimap (~300 unités)
STATIC_PRESENCE = 0.4   # détecté au même endroit sur plus de 40 % des images…
STATIC_JITTER = 0.007   # …avec une position qui ne bouge pas (écart-type < 0,7 %) : tourelle, inhibiteur, icône fixe


def static_spots(dets_per_frame: list[list]) -> list[tuple[float, float, float]]:
    """Détections immobiles sur toute la vidéo (bâtiments, icônes de l'interface) : [(x, y, rayon)].
    Un champion se déplace : il n'est jamais au même endroit sur plus de la moitié d'une vidéo."""
    n = len(dets_per_frame)
    if n < 20:
        return []
    cells: dict[tuple[int, int], list[tuple[float, float, int]]] = {}
    for i, dets in enumerate(dets_per_frame):
        for d in dets:
            cells.setdefault((int(d[0] / STATIC_CELL), int(d[1] / STATIC_CELL)), []).append((d[0], d[1], i))
    spots = []
    for (cx, cy), pts in cells.items():
        # Cellule + voisines : une icône qui tremble d'un pixel peut changer de cellule.
        near = [p for dx in (-1, 0, 1) for dy in (-1, 0, 1) for p in cells.get((cx + dx, cy + dy), [])]
        frames_hit = len({p[2] for p in near})
        if frames_hit / n < STATIC_PRESENCE:
            continue
        xs, ys = np.array([p[0] for p in near]), np.array([p[1] for p in near])
        if float(np.hypot(xs.std(), ys.std())) > STATIC_JITTER:
            continue
        x, y = float(np.median(xs)), float(np.median(ys))
        if not any(abs(x - sx) < STATIC_CELL and abs(y - sy) < STATIC_CELL for sx, sy, _ in spots):
            spots.append((x, y, 0.018))
    return spots


def drop_static(dets: list, spots) -> list:
    return [d for d in dets if not any(math.hypot(d[0] - sx, d[1] - sy) <= r for sx, sy, r in spots)]


def camera_box(minimap_bgr: np.ndarray):
    """Rectangle de caméra sur une image isolée (x, y, w, h normalisés) ou None. Sur une vidéo, le suivi à taille
    fixe (vision/camera.py : taille estimée une fois, traits immobiles retirés) est plus sûr et bien plus rapide."""
    L = camera.unbits(camera.line_bits(minimap_bgr))
    size = camera.estimate_box_size([L])
    if not size:
        return None
    s, x, y = camera.best_rect(L, *size)
    return (x / camera.LINE, y / camera.LINE, size[0] / camera.LINE, size[1] / camera.LINE)


def self_from_camera(dets: list, box) -> tuple | None:
    """Toi = l'icône la plus proche du centre du rectangle de caméra (à moins de 30 % de sa largeur).
    Toutes équipes confondues : sur de vraies parties, le modèle prend souvent une icône rose ou rouge (Ahri…)
    pour un ennemi ; la caméra, elle, ne se trompe pas de champion quand elle est verrouillée."""
    if not box:
        return None
    cx, cy = box[0] + box[2] / 2, box[1] + box[3] / 2
    cands = [d for d in dets if math.hypot(d[0] - cx, d[1] - cy) <= box[2] * 0.3]
    return min(cands, key=lambda d: (d[2] == "enemy", math.hypot(d[0] - cx, d[1] - cy))) if cands else None


def camera_locked(picks: list, boxes: list) -> bool:
    """Caméra verrouillée sur toi ? Oui si, quand ton icône est vue près du rectangle, elle en est presque au centre
    (médiane < 15 % de la largeur) sur au moins 20 % des images."""
    d = [math.hypot(p[0] - (b[0] + b[2] / 2), p[1] - (b[1] + b[3] / 2)) / b[2] for p, b in zip(picks, boxes) if p is not None and b]
    return len(d) >= 0.2 * max(1, len(boxes)) and float(np.median(d)) < 0.15


# ───────────────────────────── décodage ─────────────────────────────

def frames(video: str, width: int, height: int, mm: tuple, fps: float, hud: bool, threads: int, ffmpeg: str, view: bool = False):
    """Images de la minimap (256×256), de l'interface du bas (512×128) et, avec `view`, de toute la vue de jeu
    (1280×720, pour lire ta barre de vie au-dessus de ton champion), lues en une seule passe FFmpeg."""
    mx, my, mw, mh = mm
    cx, cy, cw, ch = int(mx * width), int(my * height), max(8, int(mw * width)), max(8, int(mh * height))
    cw, ch = min(cw, width - cx), min(ch, height - cy)
    hx, hy, hw, hh = hud_box(width, height)
    if hud and view:
        VW, VH = camera.VIEW_W, camera.VIEW_H
        fc = (f"[0:v]fps={fps},split=3[a][b][c];[a]crop={cw}:{ch}:{cx}:{cy},scale={INPUT}:{INPUT}:flags=area,pad={VW}:{INPUT}[m];"
              f"[b]crop={hw}:{hh}:{hx}:{hy},scale={HUD_W}:{HUD_H}:flags=area,pad={VW}:{HUD_H}[h];[c]scale={VW}:{VH}:flags=area[v];"
              f"[m][h][v]vstack=inputs=3[o]")
        fh, fw = INPUT + HUD_H + VH, VW
        cmd = [ffmpeg, "-v", "error", "-nostdin", "-threads", str(threads), "-i", video, "-filter_complex", fc, "-map", "[o]",
               "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        n = fw * fh * 3
        assert proc.stdout is not None
        while True:
            buf = proc.stdout.read(n)
            if len(buf) < n:
                break
            f = np.frombuffer(buf, np.uint8).reshape(fh, fw, 3)
            yield f[:INPUT, :INPUT].copy(), f[INPUT:INPUT + HUD_H, :HUD_W].copy(), f[INPUT + HUD_H:]
        proc.wait()
        return
    if hud:
        fc = (f"[0:v]fps={fps},split=2[a][b];[a]crop={cw}:{ch}:{cx}:{cy},scale={INPUT}:{INPUT}:flags=area,pad={HUD_W}:{INPUT}[m];"
              f"[b]crop={hw}:{hh}:{hx}:{hy},scale={HUD_W}:{HUD_H}:flags=area[h];[m][h]vstack=inputs=2[o]")
        fh, fw = INPUT + HUD_H, HUD_W
    else:
        fc = f"[0:v]fps={fps},crop={cw}:{ch}:{cx}:{cy},scale={INPUT}:{INPUT}:flags=area[o]"
        fh, fw = INPUT, INPUT
    cmd = [ffmpeg, "-v", "error", "-nostdin", "-threads", str(threads), "-i", video, "-filter_complex", fc, "-map", "[o]",
           "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    n = fw * fh * 3
    assert proc.stdout is not None
    while True:
        buf = proc.stdout.read(n)
        if len(buf) < n:
            break
        f = np.frombuffer(buf, np.uint8).reshape(fh, fw, 3)
        yield f[:INPUT, :INPUT].copy(), (f[INPUT:].copy() if hud else None), None
    proc.wait()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True)
    ap.add_argument("--width", type=int, required=True)
    ap.add_argument("--height", type=int, required=True)
    ap.add_argument("--duration-ms", type=int, required=True)
    ap.add_argument("--minimap", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--roster", default="")
    ap.add_argument("--fps", type=float, default=4.0)
    ap.add_argument("--assets", default=os.path.join(HERE, "vision", ".cache"))
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--no-hud", action="store_true")
    ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--ffmpeg", default="ffmpeg")
    a = ap.parse_args()
    cv2.setNumThreads(a.threads)
    if not os.path.exists(a.model):
        raise RuntimeError("modèle de suivi absent (analysis/vision/models/minimap_champs.onnx)")
    det = Detector(a.model)
    mm = tuple(float(v) for v in a.minimap.split(","))

    roster = []
    if a.roster:
        sys.path.insert(0, os.path.join(HERE, "vision"))
        from assets import fetch_all  # noqa: E402  (télécharge les icônes Data Dragon une seule fois)
        idx = fetch_all(a.assets)
        for r in json.load(open(a.roster)):
            key = idx["byId"].get(str(r["champion"]).lower().replace(" ", "").replace("'", "").replace(".", "")) or idx["byId"].get(str(r["champion"]).lower())
            icon = load_icon(idx["champions"].get(key, "")) if key else None
            if icon is not None:
                roster.append({"key": r["champion"], "team": r["team"], "self": bool(r.get("self")), "icon": icon})

    progress(1)
    expected = max(1, int(a.duration_ms / 1000 * a.fps))
    # Passe 1 : détections brutes, rectangle de caméra, interface. Sur une vraie partie, le modèle voit aussi les
    # bâtiments et des icônes fixes : on les repère sur toute la vidéo avant de construire les trajets.
    raw: list[list] = []
    boxes: list = []
    huds: list[np.ndarray] = []
    times: list[float] = []
    lines: list[np.ndarray] = []     # traits de la minimap (bits) : rectangle de caméra à taille fixe
    bars: list[list] = []            # barres vertes candidates dans la vue de jeu
    VW, VH = camera.VIEW_W, camera.VIEW_H
    hx, hy, hw, hh = hud_box(VW, VH)
    no_bar = [(hx, hy, hx + hw, VH), (int(mm[0] * VW) - 4, int(mm[1] * VH) - 4, int((mm[0] + mm[2]) * VW) + 4, int((mm[1] + mm[3]) * VH) + 4)]
    for i, (mimg, himg, vimg) in enumerate(frames(a.video, a.width, a.height, mm, a.fps, not a.no_hud, a.threads, a.ffmpeg, view=not a.no_hud)):
        times.append(i / a.fps)
        if himg is not None:
            huds.append(himg)
        raw.append(det(mimg))
        lines.append(camera.line_bits(mimg))
        bars.append(camera.bar_candidates(vimg, no_bar) if vimg is not None else [])
        if i % 20 == 0:
            progress(2 + (47 if roster else 93) * i / expected)
    n_det = sum(len(d) for d in raw)
    spots = static_spots(raw)
    clean = [drop_static(d, spots) for d in raw]
    hp, hp_info = hp_series(huds) if huds else ([], {"ok": False, "reason": "lecture de l'interface désactivée"})
    # Toi, caméra libre comprise : ta barre de vie verte, reportée dans le rectangle de caméra (taille fixe sur la vidéo).
    static = camera.static_mask(lines)
    sample = [camera.clean_map(b, static) for b in lines[:: max(1, len(lines) // 30)][:30]]
    box_size = camera.estimate_box_size(sample)
    cam_boxes = camera.track_boxes(lines, static, box_size, a.fps)
    boxes = [b[:4] if b else None for b in cam_boxes]
    hp_at = hp if hp_info.get("ok") else [None] * len(times)
    full = camera.bar_full_width(bars, hp_at)
    self_cam: list = []
    on_screen: list = []  # position de ta barre à l'écran (0..1) : caméra verrouillée = toujours au centre
    for t, box, cands, v, dets in zip(times, cam_boxes, bars, hp_at, clean):
        bar = camera.pick_bar(cands, v, full)
        if bar and full:
            on_screen.append(((bar[0] + full / 2) / VW, (bar[1] + 0.07 * VH) / VH))
        if not bar or not box:
            self_cam.append(None)
            continue
        p = camera.self_on_minimap(box, bar, full)
        if not (-0.02 <= p[0] <= 1.02 and -0.02 <= p[1] <= 1.02):
            self_cam.append(None)
            continue
        icon = camera.snap_to_icon(p, dets)
        self_cam.append((icon[0], icon[1], icon, 0.9) if icon else (min(1.0, max(0.0, p[0])), min(1.0, max(0.0, p[1])), None, 0.6))
    cam_self = 0
    filled = 0
    picks = [self_from_camera(d, b) for d, b in zip(clean, boxes)]
    # Verrouillage : jugé sur ta barre de vie quand elle est lue (fiable), sinon sur l'icône au centre du rectangle.
    locked = camera.locked_from_bars(on_screen) if len(on_screen) >= 20 else camera_locked(picks, boxes)
    if not locked:
        picks = [None] * len(picks)  # caméra libre : l'icône au centre du rectangle n'est pas forcément toi
    teams: dict[str, list] = {"self": [], "ally": [], "enemy": []}
    for t, dets, box, me, sc in zip(times, clean, boxes, picks, self_cam):
        if sc is not None:
            # Barre de vie + caméra : la mesure la plus sûre. L'icône recalée (souvent classée « ennemi ») devient toi.
            me = sc[2]
            if me is None:
                teams["self"].append([round(t, 2), round(sc[0], 4), round(sc[1], 4), sc[3]])
        elif me is not None:
            cam_self += 1
        elif any(d[2] == "self" for d in dets):
            me = max((d for d in dets if d[2] == "self"), key=lambda d: d[3])
        for d in dets:
            team = "self" if d is me else ("ally" if d[2] == "self" else d[2])
            teams[team].append([round(t, 2), round(d[0], 4), round(d[1], 4), round(d[3], 2)])
        if me is None and locked and box:
            # Icône masquée (texte, autre icône) mais caméra verrouillée : tu es au centre du rectangle.
            teams["self"].append([round(t, 2), round(box[0] + box[2] / 2, 4), round(box[1] + box[3] / 2, 4), 0.3])
            filled += 1
    teams["self"].sort(key=lambda p: p[0])
    tracker: Tracker | None = None
    if roster:
        # Passe 2 (avec la composition) : noms des champions par ressemblance d'icône, sans les détections fixes.
        from minimap_track import template  # noqa: E402
        tpls = {r["key"]: template(r["icon"]) for r in roster}
        warm: list[tuple[float, np.ndarray, list]] = []
        for i, (mimg, _, _) in enumerate(frames(a.video, a.width, a.height, mm, a.fps, False, a.threads, a.ffmpeg)):
            if i >= len(clean):
                break
            t, dets = times[i], clean[i]
            if tracker is None:
                warm.append((t, mimg, dets))
                if len(warm) >= 40 or sum(len(w[2]) for w in warm) >= 120:
                    tracker = Tracker(roster, estimate_icon_size([w[1] for w in warm], [w[2] for w in warm], tpls))
                    for (wt, wimg, wd) in warm:
                        tracker.update(wt, wimg, wd)
                    warm = []
            else:
                tracker.update(t, mimg, dets)
            if i % 20 == 0:
                progress(50 + 45 * i / expected)
        if tracker is None and warm:
            tracker = Tracker(roster, estimate_icon_size([w[1] for w in warm], [w[2] for w in warm], tpls))
            for (wt, wimg, wd) in warm:
                tracker.update(wt, wimg, wd)

    if tracker:
        tracker.finish()
    tracks = {k: clean_track(v) for k, v in tracker.tracks.items()} if tracker else {}
    result = {
        "version": VERSION,
        "fps": a.fps,
        "frames": len(times),
        "iconSize": tracker.d if tracker else None,
        "tracks": tracks,
        "teams": None if tracker else teams,
        "hp": [[round(t, 2), v] for t, v in zip(times, hp) if v is not None] if hp_info.get("ok") else None,
        "selfCam": [[round(t, 2), round(p[0], 4), round(p[1], 4), p[3]] for t, p in zip(times, self_cam) if p is not None],
        "stats": {
            "detections": n_det,
            "perFrame": round(n_det / max(1, len(times)), 2),
            "staticSpots": len(spots),
            "staticDropped": n_det - sum(len(d) for d in clean),
            "cameraSelf": round(cam_self / max(1, len(times)), 3),
            "cameraLocked": locked,
            "selfFromCamera": round(filled / max(1, len(times)), 3),
            "cameraBox": {"size": [round(box_size[0] / camera.LINE, 3), round(box_size[1] / camera.LINE, 3)] if box_size else None,
                          "found": round(sum(b is not None for b in cam_boxes) / max(1, len(times)), 3)},
            "selfBar": {"fullPx": full, "found": round(sum(p is not None for p in self_cam) / max(1, len(times)), 3)},
            "roster": len(roster),
            "coverage": {k: round(len(v) / max(1, len(times)), 3) for k, v in tracks.items()},
            "hud": hp_info,
        },
    }
    json.dump(result, open(a.out, "w"), separators=(",", ":"))
    print(json.dumps({"version": VERSION, "frames": len(times), "stats": result["stats"]}))
    progress(100)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # message lisible pour le worker
        print(f"ERROR {type(e).__name__}: {e}", file=sys.stderr)
        sys.exit(2)
