#!/usr/bin/env python3
"""CoachGG — suivi des champions sur la minimap + lecture de la barre de vie (version track-0.1.0, expérimental).

    track.py --video v.mp4 --width W --height H --duration-ms D --minimap x,y,w,h --out tracks.json
             [--roster roster.json] [--fps 4] [--assets dossier] [--model fichier.onnx] [--no-hud]

roster.json : [{"champion": "Ahri", "team": "ally"|"enemy", "self": true|false}] (les 10 joueurs de la partie).
Sans roster : positions par équipe seulement (toi / alliés / ennemis), sans nom de champion.

Sortie (--out) : {"version", "fps", "iconSize", "tracks": {champion: [[t_s, x, y, score, ressemblance], ...]},
                  "teams": {"self"|"ally"|"enemy": [[t_s, x, y, score], ...]} (sans roster), "hp": [[t_s, 0..1], ...] | null,
                  "stats": {...}}
x, y : position sur la minimap (0..1, origine en haut à gauche). Progression sur stderr : « PROGRESS <0-100> ».
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "vision"))
from minimap_track import INPUT, Detector, Tracker, clean_track, estimate_icon_size, load_icon  # noqa: E402

VERSION = "track-0.1.0"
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
    masks = [green_mask(h) for h in huds]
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


# ───────────────────────────── décodage ─────────────────────────────

def frames(video: str, width: int, height: int, mm: tuple, fps: float, hud: bool, threads: int, ffmpeg: str):
    """Images de la minimap (256×256) et de l'interface du bas (512×128), lues en une seule passe FFmpeg."""
    mx, my, mw, mh = mm
    cx, cy, cw, ch = int(mx * width), int(my * height), max(8, int(mw * width)), max(8, int(mh * height))
    cw, ch = min(cw, width - cx), min(ch, height - cy)
    hx, hy, hw, hh = hud_box(width, height)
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
        yield f[:INPUT, :INPUT].copy(), (f[INPUT:].copy() if hud else None)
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
    warm: list[tuple[float, np.ndarray, list]] = []
    tracker: Tracker | None = None
    teams: dict[str, list] = {"self": [], "ally": [], "enemy": []}
    huds: list[np.ndarray] = []
    times: list[float] = []
    n_det = 0
    for i, (mimg, himg) in enumerate(frames(a.video, a.width, a.height, mm, a.fps, not a.no_hud, a.threads, a.ffmpeg)):
        t = i / a.fps
        times.append(t)
        if himg is not None:
            huds.append(himg)
        dets = det(mimg)
        n_det += len(dets)
        for (x, y, team, s) in dets:
            teams[team].append([round(t, 2), round(x, 4), round(y, 4), round(s, 2)])
        if roster:
            if tracker is None:
                warm.append((t, mimg, dets))
                if len(warm) >= 40 or sum(len(w[2]) for w in warm) >= 120:
                    from minimap_track import template  # noqa: E402
                    tpls = {r["key"]: template(r["icon"]) for r in roster}
                    d = estimate_icon_size([w[1] for w in warm], [w[2] for w in warm], tpls)
                    tracker = Tracker(roster, d)
                    for (wt, wimg, wd) in warm:
                        tracker.update(wt, wimg, wd)
                    warm = []
            else:
                tracker.update(t, mimg, dets)
        if i % 20 == 0:
            progress(2 + 93 * i / expected)
    if roster and tracker is None and warm:
        from minimap_track import template  # noqa: E402
        tpls = {r["key"]: template(r["icon"]) for r in roster}
        tracker = Tracker(roster, estimate_icon_size([w[1] for w in warm], [w[2] for w in warm], tpls))
        for (wt, wimg, wd) in warm:
            tracker.update(wt, wimg, wd)

    hp, hp_info = hp_series(huds) if huds else ([], {"ok": False, "reason": "lecture de l'interface désactivée"})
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
        "stats": {
            "detections": n_det,
            "perFrame": round(n_det / max(1, len(times)), 2),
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
