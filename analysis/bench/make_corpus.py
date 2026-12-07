"""Banc d'essai de l'analyse vidéo : génère des vidéos de type LoL avec leurs « bonnes réponses ».

    python analysis/bench/make_corpus.py <dossier>   (Python de .venv-analysis, FFmpeg requis)

Chaque vidéo : carte texturée qui défile (caméra), champions, interface du bas, minimap carrée à cadre doré avec
points bleus/rouges, et selon le scénario : écrans de mort (le jeu se grise en ~0,3 s, l'interface et la minimap
restent en couleur, comme dans LoL), webcam et chat de streamer, compression forte, 60 i/s, ultra-large, minimap à
gauche, et des PIÈGES qui ne sont pas des morts : scène sombre, tableau des scores (Tab), boutique ouverte, fondu au noir.
Toutes : sbires et barres de vie, toi au centre (caméra verrouillée), un allié et un ennemi qui se promènent.
Combats (scénarios 39+) : ennemis et alliés mêlés, sorts, projectiles, vie qui baisse ; pièges : caméra rapide, sauts de
caméra, ennemi proche mais calme, farm aux sorts sans ennemi.
labels.json : morts (temps vidéo, s), combats, zone minimap exacte, pièges.
"""
import json
import math
import os
import subprocess
import sys

import cv2
import numpy as np

RNG = np.random.default_rng(7)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "vision"))


def walk(rng, dur: float, start=None, speed=(0.02, 0.045)):
    """Trajet d'un champion : suite de points de passage, vitesse réaliste (fraction de la carte par seconde)."""
    pts = [np.array(start if start is not None else rng.uniform(0.08, 0.92, 2))]
    times = [0.0]
    while times[-1] < dur:
        nxt = np.clip(pts[-1] + rng.normal(0, 0.18, 2), 0.05, 0.95)
        times.append(times[-1] + float(np.linalg.norm(nxt - pts[-1])) / rng.uniform(*speed) + rng.uniform(0, 2))
        pts.append(nxt)
    return np.array(times), np.array(pts)


def at(path, t):
    times, pts = path
    return np.array([np.interp(t, times, pts[:, 0]), np.interp(t, times, pts[:, 1])])


def tracking_setup(sc):
    """10 champions (toi, 4 alliés, 5 ennemis) avec trajets, périodes cachées par le brouillard (ennemis) et barre de vie."""
    from synth_minimap import load_assets, official_bg  # noqa: E402
    a = load_assets()
    r = np.random.default_rng(sc["seed"] * 31)
    keys = [str(k) for k in r.choice(a["keys"], 10, replace=False)]
    teams = ["self"] + ["ally"] * 4 + ["enemy"] * 5
    paths = [walk(r, sc["dur"] + 1) for _ in teams]
    hidden = []
    for team in teams:
        h = []
        if team == "enemy":
            t = r.uniform(0, 10)
            while t < sc["dur"]:
                ln = r.uniform(4, 14)
                h.append((t, t + ln))
                t += ln + r.uniform(5, 15)
        hidden.append(h)
    return {"assets": a, "keys": keys, "teams": teams, "paths": paths, "hidden": hidden, "rng": r, "icon_d": sc.get("icon_d", 0.08),
            "bg": official_bg(r, 512)}


def hp_at(sc, t):
    """Vie (0..1) : baisses pendant les échanges, 0 pendant la mort, remontée à la base."""
    for a, b in sc.get("deaths", []):
        if a <= t < b:
            return 0.0
        if a - 6 <= t < a:
            return max(0.05, (a - t) / 6 * 0.6)
    return float(np.clip(0.75 + 0.25 * math.sin(t * 0.35 + sc["seed"]), 0.2, 1.0))


def texture(w: int, h: int, seed: int) -> np.ndarray:
    """Carte : grandes taches vert/brun/bleu (saturation moyenne, comme la Faille), chemins plus clairs."""
    r = np.random.default_rng(seed)
    small = r.random((h // 40 + 2, w // 40 + 2, 3)).astype(np.float32)
    big = cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)
    base = np.stack([40 + 50 * big[..., 0], 90 + 70 * big[..., 1], 60 + 40 * big[..., 2]], -1)  # BGR verdâtre
    water = big[..., 2] > 0.75
    base[water] = (150, 110, 50)
    noise = r.normal(0, 8, (h, w, 3))
    img = np.clip(base + noise, 0, 255).astype(np.uint8)
    for _ in range(6):  # chemins
        x0, y0, x1, y1 = (int(v) for v in r.integers(0, [w, h, w, h]))
        cv2.line(img, (x0, y0), (x1, y1), (120, 150, 160), 18)
    return img


def grey(img: np.ndarray, k: float) -> np.ndarray:
    """Désature (k = 0 couleur, 1 gris) et assombrit légèrement, comme l'écran de mort."""
    g = cv2.cvtColor(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
    out = img.astype(np.float32) * (1 - k) + g.astype(np.float32) * k
    return np.clip(out * (1 - 0.15 * k), 0, 255).astype(np.uint8)


TINTS = {"bleue": (190, 120, 50), "sepia": (60, 110, 160), "rouge": (50, 50, 170)}  # BGR


def death_look(img: np.ndarray, k: float, style: str) -> np.ndarray:
    """Écran de mort selon le rendu : gris (jeu), teinté (filtre de stream, ReShade, mode daltonien d'un overlay),
    partiel (enregistrement qui garde un peu de couleur)."""
    if style == "partiel":
        return grey(img, 0.7 * k)
    out = grey(img, k)
    if style in TINTS:
        tint = np.array(TINTS[style], np.float32)
        lum = out.astype(np.float32).mean(axis=2, keepdims=True) / 255
        out = np.clip(out.astype(np.float32) * (1 - 0.45 * k) + tint * lum * 1.6 * 0.45 * k, 0, 255).astype(np.uint8)
    return out


def grade(img: np.ndarray, sc: dict) -> np.ndarray:
    """Étalonnage de toute la vidéo (filtre de stream, capture délavée, teinte chaude)."""
    if "global_sat" in sc:
        g = cv2.cvtColor(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR).astype(np.float32)
        img = np.clip(g + (img.astype(np.float32) - g) * sc["global_sat"], 0, 255).astype(np.uint8)
    if "global_tint" in sc:
        img = np.clip(img.astype(np.float32) * np.array(sc["global_tint"], np.float32), 0, 255).astype(np.uint8)
    return img


def in_windows(t: float, wins) -> tuple | None:
    for w in wins or []:
        if w[0] <= t < w[1]:
            return w
    return None


def camera(t: float, sc: dict, W: int, H: int) -> tuple[int, int]:
    """Caméra : dérive lente ; pièges « caméra rapide » (panoramiques), « sauts » (clic minimap, barre espace)."""
    cx = 1.5 * W + 0.7 * W * math.sin(t * 0.13 + sc["seed"])
    cy = 1.5 * H + 0.7 * H * math.cos(t * 0.11 + sc["seed"])
    if in_windows(t, sc.get("pans")):
        cx += 0.55 * W * math.sin(t * 2 * math.pi / 3.5)
        cy += 0.45 * H * math.cos(t * 2 * math.pi / 4.2)
    j = in_windows(t, sc.get("jumps"))
    if j:
        k = int((t - j[0]) / 1.5)
        r = np.random.default_rng(sc["seed"] * 1000 + k)
        cx, cy = r.uniform(0.6 * W, 2.4 * W), r.uniform(0.6 * H, 2.4 * H)
    return int(np.clip(cx, W / 2 + 1, 2.5 * W - 1)), int(np.clip(cy, H / 2 + 1, 2.5 * H - 1))


def hp_bar(frame, x: int, y: int, color, frac: float, champion: bool = True, k: float = 1.0) -> None:
    """Barre de vie au-dessus d'une unité : cadre noir, partie vide sombre, remplissage coloré (comme dans LoL).
    Champion : ~108 × 9 px en 1080p ; sbire : ~36 × 3 px."""
    bw, bh = (round(36 * k), round(3 * k)) if champion else (round(12 * k), max(1, round(k)))  # k : échelle (rendu > 640 px)
    x0, y0 = int(x - bw / 2), int(y)
    cv2.rectangle(frame, (x0 - 1, y0 - 1), (x0 + bw, y0 + bh), (12, 12, 12), -1)
    if champion:  # case du niveau, collée à gauche (seuls les champions l'ont)
        side = max(3, round(bh * 2.2))
        cv2.rectangle(frame, (x0 - side - 1, y0 - 1), (x0 - 2, y0 + side - 2), (14, 14, 18), -1)
    fill = max(1, int(bw * min(1.0, max(0.0, frac))))
    cv2.rectangle(frame, (x0, y0), (x0 + fill - 1, y0 + bh - 1), color, -1)


RED, BLUE, GREEN = (40, 40, 210), (220, 140, 40), (40, 190, 60)  # BGR : ennemi, allié, toi
VFX = [(60, 230, 255), (255, 255, 120), (255, 90, 230), (255, 255, 255), (40, 160, 255), (120, 255, 120)]


def draw_entities(frame, t: float, i: int, sc: dict, cx: int, cy: int, W: int, H: int) -> None:
    """Sbires (voie), champions alliés et ennemis (coordonnées de la carte), toi au centre (caméra verrouillée),
    et selon le scénario : combats (ennemis et alliés mêlés, sorts, projectiles, vie qui baisse), ennemi proche mais
    calme, farm aux sorts sans ennemi."""
    s = sc["seed"]
    to_screen = lambda wx, wy: (int(wx - cx + W / 2), int(wy - cy + H / 2))  # noqa: E731
    on = lambda p: -40 < p[0] < W + 40 and -40 < p[1] < H + 40  # noqa: E731
    r_ch = H // 30
    sk = H / 360  # tailles (barres, sorts) proportionnelles à la résolution du rendu, comme dans le jeu
    # Voie : 10 sbires qui avancent et reculent le long d'une diagonale de la carte.
    for j in range(10):
        u = 0.15 + 0.07 * j + 0.05 * math.sin(t * 0.4 + j)
        wx, wy = 0.5 * W + u * 2 * W, 2.5 * H - u * 2 * H
        p = to_screen(wx, wy)
        if on(p):
            col = RED if j >= 5 else BLUE
            cv2.circle(frame, p, max(4, int(4 * sk)), tuple(int(c * 0.8) for c in col), -1)
            hp_bar(frame, p[0], p[1] - int(9 * sk), col, 0.4 + 0.6 * (0.5 + 0.5 * math.sin(t + j)), champion=False, k=sk)
    fight = in_windows(t, sc.get("fights"))
    calm = in_windows(t, sc.get("calm"))
    farm = in_windows(t, sc.get("farm"))
    champs = []  # (x, y, couleur, vie)
    if fight:
        f = (t - fight[0]) / max(0.1, fight[1] - fight[0])
        for k, (col, ph) in enumerate([(RED, 0.0), (RED, 2.1), (RED, 4.0), (BLUE, 1.3)][: 3 + s % 2]):
            x = W / 2 + 0.17 * W * math.cos(t * (2.6 + 0.3 * k) + ph + s) + 0.04 * W * math.sin(t * 9 + k)
            y = H / 2 + 0.13 * H * math.sin(t * (3.1 + 0.2 * k) + ph) + 0.03 * H * math.cos(t * 11 + k)
            champs.append((int(x), int(y), col, 1 - 0.8 * f * (0.6 + 0.4 * ((k + s) % 2))))
    else:
        # Un allié et un ennemi qui se promènent sur la carte (visibles par moments, rarement proches).
        for col, ph in ((BLUE, 1.0), (RED, 3.0)):
            wx = 1.5 * W + 1.2 * W * math.sin(t * 0.05 + ph + s)
            wy = 1.5 * H + 1.2 * H * math.cos(t * 0.04 + 2 * ph + s)
            if farm and col == RED:
                continue
            champs.append((*to_screen(wx, wy), col, 0.8))
        if calm:  # ennemi juste à côté, qui ne fait rien (repositionnement, attente)
            champs.append((int(W / 2 + 0.11 * W + 0.02 * W * math.sin(t * 0.7)), int(H / 2 - 0.05 * H), RED, 0.9))
    for x, y, col, hp in champs:
        if on((x, y)):
            cv2.circle(frame, (x, y), r_ch, tuple(int(c * 0.85) for c in col), -1)
            hp_bar(frame, x, y - r_ch - int(8 * sk), col, hp, k=sk)
    cv2.circle(frame, (W // 2, H // 2), r_ch, (40, 150, 60), -1)  # toi
    hp_bar(frame, W // 2, H // 2 - r_ch - int(8 * sk), GREEN, 0.85 - (0.5 * (t - fight[0]) / max(0.1, fight[1] - fight[0]) if fight else 0), k=sk)
    if fight or farm:
        # Sorts : cercles qui grandissent, éclairs, projectiles — renouvelés plusieurs fois par seconde.
        rr = np.random.default_rng(s * 100_000 + int(t * 6))
        n = 7 if fight else 5
        for k in range(n):
            ph = (t * 6) % 1
            if fight:
                ox, oy = W / 2 + rr.uniform(-0.25, 0.25) * W, H / 2 + rr.uniform(-0.2, 0.2) * H
            else:  # sur les sbires de la voie
                u = rr.uniform(0.15, 0.85)
                ox, oy = to_screen(0.5 * W + u * 2 * W, 2.5 * H - u * 2 * H)
            col = VFX[int(rr.integers(len(VFX)))]
            rad = int((4 + ph * rr.uniform(10, 30)) * sk)
            cv2.circle(frame, (int(ox), int(oy)), rad, col, max(1, int(rr.integers(1, 4) * sk)) if rr.random() < 0.6 else -1)
        if fight:
            for x, y, col, _ in champs:  # projectiles vers toi
                a = (t * 5 + x) % 1
                px, py = int(x + (W / 2 - x) * a), int(y + (H / 2 - y) * a)
                cv2.line(frame, (px, py), (int(px + 8 * sk * math.cos(t * 13)), int(py + 8 * sk * math.sin(t * 13))), (200, 255, 255), max(2, int(2 * sk)))


def render(path: str, sc: dict) -> dict:
    W, H = sc["internal"]
    fps, dur = sc["fps"], sc["dur"]
    world = texture(W * 3, H * 3, sc["seed"])
    mm_frac = sc.get("mm_size", 0.26)
    side = int(mm_frac * H)
    mx = W - side - 4 if sc.get("mm_side", "right") == "right" else 4
    my = H - side - 4
    minimap_tex = cv2.resize(world, (side, side), interpolation=cv2.INTER_AREA)
    minimap_tex = (minimap_tex * 0.7).astype(np.uint8)
    trk = tracking_setup(sc) if sc.get("track") else None
    truth = {k: [] for k in trk["keys"]} if trk else None
    hp_truth = []
    champs = [(RNG.uniform(0, 1), RNG.uniform(0, 1), RNG.uniform(0.2, 1.2), RNG.uniform(0, 6.28), i < 5) for i in range(10)]
    deaths = sc.get("deaths", [])
    traps = sc.get("traps", [])
    proc = subprocess.Popen(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
         "-vf", f"scale={sc['out'][0]}:{sc['out'][1]}:flags=bicubic", "-c:v", "libx264", "-preset", "veryfast", "-crf", str(sc.get("crf", 23)),
         "-pix_fmt", "yuv420p", path],
        stdin=subprocess.PIPE,
    )
    n = int(dur * fps)
    for i in range(n):
        t = i / fps
        # Caméra : centre qui se promène dans la carte (3W × 3H), cadre toujours entièrement dedans.
        cx, cy = camera(t, sc, W, H)
        frame = world[cy - H // 2: cy - H // 2 + H, cx - W // 2: cx - W // 2 + W].copy()
        draw_entities(frame, t, i, sc, cx, cy, W, H)
        # Écran de mort : le jeu (pas l'interface) se grise en 0,3 s, puis se recolore au retour.
        k = 0.0
        for (a, b) in deaths:
            if a <= t < b:
                k = max(k, min(1.0, (t - a) / 0.3)) * (0.92 if t - a > 0.3 else 1)
        if k:
            frame = death_look(frame, k, sc.get("death_style", "gris"))
        for tr in traps:
            if tr["from"] <= t < tr["to"]:
                kind = tr["kind"]
                if kind == "dark":  # scène sombre (brouillard, nuit) : couleurs conservées, image plus sombre
                    frame = (frame * 0.35).astype(np.uint8)
                elif kind == "scoreboard":  # tableau des scores (Tab) : grand panneau sombre semi-transparent
                    x0, y0, x1, y1 = int(W * 0.15), int(H * 0.12), int(W * 0.85), int(H * 0.78)
                    panel = frame[y0:y1, x0:x1].astype(np.float32) * 0.25 + np.array((30, 28, 26), np.float32)
                    frame[y0:y1, x0:x1] = np.clip(panel, 0, 255).astype(np.uint8)
                    for r_ in range(10):
                        yy = y0 + 20 + r_ * (y1 - y0 - 40) // 10
                        cv2.rectangle(frame, (x0 + 20, yy), (x0 + 60, yy + 18), (200, 120, 60) if r_ < 5 else (60, 60, 200), -1)
                elif kind == "shop":  # boutique : panneau brun-doré avec icônes colorées
                    x0, y0, x1, y1 = int(W * 0.1), int(H * 0.08), int(W * 0.75), int(H * 0.75)
                    frame[y0:y1, x0:x1] = (40, 55, 70)
                    for q in range(24):
                        xx, yy = x0 + 20 + (q % 8) * 50, y0 + 30 + (q // 8) * 60
                        cv2.rectangle(frame, (xx, yy), (xx + 36, yy + 36), tuple(int(v) for v in RNG.integers(40, 255, 3)), -1)
                elif kind == "black":  # fondu au noir (chargement, coupure)
                    frame[:] = 0
                elif kind == "terne":  # zone terne (rivière, brouillard) : couleurs à moitié
                    frame = grey(frame, 0.5)
                elif kind == "flash":  # éclair gris très bref (effet de sort, coupure de montage)
                    frame = grey(frame, 1.0)
        # Interface du bas (reste en couleur, même mort)
        hud_y = int(H * 0.86)
        cv2.rectangle(frame, (int(W * 0.3), hud_y), (int(W * 0.7), H), (35, 30, 25), -1)
        for q in range(6):
            cv2.rectangle(frame, (int(W * 0.32) + q * (H // 14), hud_y + 8), (int(W * 0.32) + q * (H // 14) + H // 18, hud_y + 8 + H // 18), (40 + q * 30, 160, 220 - q * 25), -1)
        # Minimap : cadre doré, carte assombrie, points des champions
        if trk:
            from synth_minimap import render as render_mm  # noqa: E402
            vis = []
            for k, team, path, hid in zip(trk["keys"], trk["teams"], trk["paths"], trk["hidden"]):
                x, y = at(path, t)
                shown = not any(a0 <= t < a1 for a0, a1 in hid)
                if i % max(1, int(fps // 10)) == 0:
                    truth[k].append([round(t, 3), round(float(x), 4), round(float(y), 4), shown])
                if shown:
                    vis.append({"x": float(x), "y": float(y), "team": team, "champ": k})
            mm_img, _ = render_mm(trk["rng"], side, champions=vis, background=trk["bg"], icon_d=trk["icon_d"], degrade_img=False)
            frame[my:my + side, mx:mx + side] = mm_img
            # Barre de vie (verte) et de mana (bleue) dans l'interface, sur fond sombre.
            hp = hp_at(sc, t)
            bx0, bx1, by = int(W * 0.36), int(W * 0.64), int(H * 0.95)
            bh = max(3, H // 70)
            cv2.rectangle(frame, (bx0, by), (bx1, by + bh), (15, 15, 15), -1)
            cv2.rectangle(frame, (bx0, by), (bx0 + int((bx1 - bx0) * hp), by + bh), (60, 190, 40), -1)
            cv2.rectangle(frame, (bx0, by + bh + 2), (bx0 + int((bx1 - bx0) * 0.7), by + 2 * bh + 2), (200, 120, 30), -1)
            if i % max(1, int(fps // 10)) == 0:
                hp_truth.append([round(t, 3), round(hp, 3)])
        else:
            frame[my:my + side, mx:mx + side] = minimap_tex
        cv2.rectangle(frame, (mx, my), (mx + side - 1, my + side - 1), (70, 160, 200), max(2, side // 60))
        for (px, py, sp, ph, blue) in ([] if trk else champs):
            x = mx + int(side * (0.1 + 0.8 * (0.5 + 0.5 * math.sin(t * sp * 0.3 + ph))))
            y = my + int(side * (0.1 + 0.8 * (0.5 + 0.5 * math.cos(t * sp * 0.3 + ph))))
            cv2.circle(frame, (x, y), max(2, side // 40), (230, 140, 40) if blue else (40, 40, 230), -1)
        if sc.get("webcam"):  # webcam de streamer, très colorée, en haut à gauche
            wx, wy, ww, wh = int(W * 0.02), int(H * 0.04), int(W * 0.24), int(H * 0.27)
            hue = int((t * 40) % 180)
            cam = np.full((wh, ww, 3), (hue, 200, 220), np.uint8)
            frame[wy:wy + wh, wx:wx + ww] = cv2.cvtColor(cam, cv2.COLOR_HSV2BGR)
            cv2.circle(frame, (wx + ww // 2, wy + wh // 2), wh // 3, (90, 140, 230), -1)
        if sc.get("chat"):  # chat de stream, colonne de lignes colorées
            for q in range(12):
                yy = int(H * 0.35) + q * 14
                cv2.rectangle(frame, (6, yy), (6 + int(W * 0.18), yy + 8), (200, 80 + (q * 37) % 150, 255 - q * 15), -1)
        frame = grade(frame, sc)
        proc.stdin.write(frame.tobytes())
    proc.stdin.close()
    proc.wait()
    # Zone minimap en coordonnées normalisées de la vidéo produite (mise à l'échelle uniforme)
    mm = {"x": mx / W, "y": my / H, "w": side / W, "h": side / H}
    if trk:
        names = trk["assets"]["idx"]["names"]
        roster = [{"champion": names[k], "team": "ally" if tm != "enemy" else "enemy", "self": tm == "self"} for k, tm in zip(trk["keys"], trk["teams"])]
        return mm, {"roster": roster, "tracks": {names[k]: v for k, v in truth.items()}, "hp": hp_truth}
    return mm, None


SCENARIOS = [
    {"name": "00-test-court", "dur": 20, "out": (1280, 720), "deaths": [(8, 15)]},  # utilisé par les tests de l'appli
    {"name": "01-base-1080p", "deaths": [(14, 22), (41, 50)]},
    {"name": "02-720p", "out": (1280, 720), "deaths": [(10, 17)]},
    {"name": "03-1440p", "out": (2560, 1440), "deaths": [(20, 28)]},
    {"name": "04-60fps", "fps": 60, "dur": 40, "deaths": [(12, 19)]},
    {"name": "05-compression-forte", "crf": 36, "deaths": [(15, 23), (38, 46)]},
    {"name": "06-webcam-chat", "webcam": True, "chat": True, "deaths": [(9, 12.2), (28, 29.5)], "dur": 30},  # comme ton clip de stream
    {"name": "07-mort-courte-2s", "deaths": [(20, 22.2)]},
    {"name": "08-mort-coupee-fin", "dur": 40, "deaths": [(38.2, 45)]},
    {"name": "09-morts-rapprochees", "deaths": [(10, 16), (21, 28), (33, 40)]},
    {"name": "10-ultra-large", "internal": (1120, 480), "out": (2560, 1080), "deaths": [(16, 24)]},
    {"name": "11-minimap-gauche", "mm_side": "left", "deaths": [(18, 25)]},
    {"name": "12-petite-minimap", "mm_size": 0.20, "deaths": [(25, 31)]},
    {"name": "13-grande-minimap", "mm_size": 0.34, "deaths": [(12, 20)]},
    {"name": "14-piege-scene-sombre", "traps": [{"kind": "dark", "from": 10, "to": 18}]},
    {"name": "15-piege-tableau-scores", "traps": [{"kind": "scoreboard", "from": 12, "to": 16}], "deaths": [(30, 37)]},
    {"name": "16-piege-boutique", "traps": [{"kind": "shop", "from": 8, "to": 15}], "deaths": [(33, 40)]},
    {"name": "17-piege-fondu-noir", "traps": [{"kind": "black", "from": 20, "to": 21.2}], "deaths": [(35, 42)]},
    {"name": "18-aucune-mort", "deaths": []},
    {"name": "19-webcam-compression", "webcam": True, "crf": 34, "deaths": [(15, 21)]},
    {"name": "20-60fps-webcam-chat", "fps": 60, "dur": 35, "webcam": True, "chat": True, "deaths": [(8, 13), (24, 30)]},
    # Suivi des champions (minimap avec vraies icônes, 10 joueurs qui se déplacent, ennemis cachés par moments) + vie.
    {"name": "21-suivi-1080p", "track": True, "internal": (1280, 720), "dur": 40, "deaths": [(25, 31)]},
    {"name": "22-suivi-720p-compresse", "track": True, "internal": (1280, 720), "out": (1280, 720), "crf": 32, "dur": 40, "deaths": [(15, 20)]},
    {"name": "23-suivi-petites-icones", "track": True, "internal": (1280, 720), "icon_d": 0.062, "dur": 40},
    {"name": "24-suivi-grandes-icones-1440p", "track": True, "internal": (1280, 720), "out": (2560, 1440), "icon_d": 0.098, "dur": 40, "deaths": [(30, 36)]},
    {"name": "25-suivi-webcam", "track": True, "internal": (1280, 720), "webcam": True, "chat": True, "dur": 40, "deaths": [(10, 16)]},
    # Couleur et durée de l'écran de mort : tout ce qui n'est pas « gris standard, 6 s au milieu de la vidéo ».
    {"name": "26-mort-teintee-bleue", "death_style": "bleue", "deaths": [(12, 20), (35, 41)]},
    {"name": "27-mort-sepia", "death_style": "sepia", "deaths": [(20, 27)]},
    {"name": "28-mort-teintee-rouge-webcam", "death_style": "rouge", "webcam": True, "chat": True, "deaths": [(14, 19)], "dur": 35},
    {"name": "29-mort-partielle", "death_style": "partiel", "deaths": [(18, 26)]},
    {"name": "30-video-delavee", "global_sat": 0.35, "deaths": [(15, 22), (40, 47)]},
    {"name": "31-teinte-chaude-globale", "global_tint": (0.75, 0.95, 1.25), "deaths": [(14, 21)]},
    {"name": "32-mort-au-debut", "deaths": [(0, 5), (30, 37)]},
    {"name": "33-mort-tres-courte-fin", "dur": 40, "deaths": [(38.8, 45)]},
    {"name": "34-mort-courte-1s5", "deaths": [(25, 26.5)]},
    {"name": "35-mort-majoritaire", "dur": 50, "deaths": [(5, 40)]},
    {"name": "36-piege-zone-terne", "traps": [{"kind": "terne", "from": 10, "to": 19}], "deaths": [(35, 42)]},
    {"name": "37-piege-flash-gris", "traps": [{"kind": "flash", "from": 12, "to": 12.6}, {"kind": "flash", "from": 30, "to": 30.4}]},
    {"name": "38-delavee-compressee-courte", "global_sat": 0.45, "crf": 35, "deaths": [(20, 22.5)]},
    # Combats contre simples mouvements de caméra : ce qui bouge « tout seul », barres de vie ennemies et alliées mêlées.
    {"name": "39-combat-simple", "fights": [(20, 28)]},
    {"name": "40-combat-webcam-compression", "webcam": True, "chat": True, "crf": 34, "fights": [(12, 19), (36, 42)]},
    {"name": "41-combat-camera-qui-bouge", "fights": [(18, 25)], "pans": [(14, 30)]},
    {"name": "42-combat-1440p-60fps", "out": (2560, 1440), "fps": 60, "dur": 40, "fights": [(15, 22)]},
    {"name": "43-combat-720p-court", "out": (1280, 720), "fights": [(30, 33)]},
    {"name": "44-piege-camera-rapide", "pans": [(8, 40)]},
    {"name": "45-piege-sauts-camera", "jumps": [(10, 35)]},
    {"name": "46-piege-ennemi-calme", "calm": [(12, 32)]},
    {"name": "47-piege-farm-aux-sorts", "farm": [(10, 30)]},
    {"name": "48-combat-et-mort", "fights": [(12, 18)], "deaths": [(40, 47)], "pans": [(25, 35)]},
]


def main():
    out_dir = sys.argv[1] if len(sys.argv) > 1 else "bench-corpus"
    only = set(sys.argv[2:])
    os.makedirs(out_dir, exist_ok=True)
    labels = {}
    for i, sc in enumerate(SCENARIOS):
        if only and sc["name"] not in only:
            continue
        if not only and sc["name"].startswith("00-"):
            continue
        sc = {"fps": 30, "dur": 55, "out": (1920, 1080), "internal": (640, 360), "seed": i + 1, **sc}
        if sc["out"][0] >= 2560 and "internal" not in SCENARIOS[i] and not sc.get("track"):
            sc["internal"] = (960, 540)
        sc["deaths"] = [(a, min(b, sc["dur"])) for a, b in sc.get("deaths", [])]
        path = os.path.join(out_dir, f"{sc['name']}.mp4")
        mm, trk = render(path, sc)
        labels[f"{sc['name']}.mp4"] = {"deaths": [a for a, _ in sc["deaths"]], "minimap": mm, "traps": sc.get("traps", []),
                                       "fights": [list(f) for f in sc.get("fights", [])],
                                       "fightTraps": {k: [list(w) for w in sc[k]] for k in ("pans", "jumps", "calm", "farm") if sc.get(k)},
                                       **({"tracking": trk} if trk else {})}
        print("✓", sc["name"], flush=True)
    with open(os.path.join(out_dir, "labels.json"), "w") as f:
        json.dump(labels, f, indent=1)


if __name__ == "__main__":
    main()
