"""Minimaps synthétiques étiquetées pour entraîner le détecteur de champions (et pour le banc d'essai).

Une image = un fond (minimap officielle retouchée OU texture peinte procédurale, pour ne pas dépendre d'un seul style),
du brouillard de guerre, des tours, des sbires, des balises, des camps, des signaux (pings), le cadre de la caméra,
des morceaux de bordure, et 0 à 10 icônes de champions rondes (portrait Data Dragon + anneau : or = toi, bleu = allié,
rouge = ennemi), parfois superposées. Puis dégradations d'une vraie vidéo : basse résolution, flou, compression JPEG.

    python analysis/vision/synth_minimap.py <dossier> [n]     (aperçu : n images + labels.json)
"""
from __future__ import annotations

import json
import math
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from assets import fetch_all  # noqa: E402

TEAMS = ("self", "ally", "enemy")
RING = {"self": (60, 205, 245), "ally": (235, 150, 55), "enemy": (55, 55, 225)}  # BGR
_cache: dict = {}


def load_assets():
    if "idx" not in _cache:
        idx = fetch_all()
        _cache["idx"] = idx
        _cache["map"] = cv2.imread(idx["map"], cv2.IMREAD_COLOR)
        _cache["icons"] = {k: cv2.imread(p, cv2.IMREAD_COLOR) for k, p in idx["champions"].items()}
        _cache["keys"] = sorted(_cache["icons"])
    return _cache


def jitter_color(rng, c, amt=25):
    return tuple(int(np.clip(v + rng.integers(-amt, amt + 1), 0, 255)) for v in c)


def procedural_bg(rng, S):
    """Texture « peinte » : herbe/roche vert-brun, rivière bleue en diagonale, voies plus claires."""
    small = rng.random((S // 16 + 2, S // 16 + 2, 3)).astype(np.float32)
    big = cv2.resize(small, (S, S), interpolation=cv2.INTER_CUBIC)
    img = np.stack([40 + 45 * big[..., 0], 75 + 60 * big[..., 1], 55 + 45 * big[..., 2]], -1)
    yy, xx = np.mgrid[0:S, 0:S] / S
    river = np.abs((xx + yy) - 1.0 + 0.05 * np.sin(xx * 12)) < 0.05 + 0.02 * rng.random()
    img[river] = img[river] * 0.4 + np.array((150, 120, 50)) * 0.6
    lane = (rng.integers(150, 200), rng.integers(160, 200), rng.integers(150, 190))
    w = max(3, S // 28)
    m = int(S * 0.1)
    for p0, p1 in [((m, S - m), (S - m, m)), ((m, S - m), (m, m)), ((m, m), (S - m, m)), ((m, S - m), (S - m, S - m)), ((S - m, S - m), (S - m, m))]:
        cv2.line(img, p0, p1, tuple(float(v) for v in lane), w)
    img += rng.normal(0, 6, img.shape)
    return np.clip(img, 0, 255).astype(np.uint8)


def official_bg(rng, S):
    m = load_assets()["map"]
    img = cv2.resize(m, (S, S), interpolation=cv2.INTER_AREA).astype(np.float32)
    hsv = cv2.cvtColor(img.astype(np.uint8), cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[..., 0] = (hsv[..., 0] + rng.integers(-12, 13)) % 180
    hsv[..., 1] *= rng.uniform(0.6, 1.3)
    hsv[..., 2] *= rng.uniform(0.6, 1.15)
    img = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR).astype(np.float32)
    tex = cv2.resize(rng.random((S // 8, S // 8, 1)).astype(np.float32), (S, S))[..., None]
    img = img * (0.8 + 0.4 * tex) + rng.normal(0, 5, img.shape)
    return np.clip(img, 0, 255).astype(np.uint8)


def fog(rng, img):
    """Brouillard de guerre : tout est assombri sauf quelques zones de vision (cercles flous)."""
    S = img.shape[0]
    vis = np.zeros((S, S), np.float32)
    for _ in range(rng.integers(2, 9)):
        cv2.circle(vis, tuple(int(v) for v in rng.integers(0, S, 2)), int(S * rng.uniform(0.06, 0.2)), 1.0, -1)
    vis = cv2.GaussianBlur(vis, (0, 0), S * 0.02)
    k = rng.uniform(0.35, 0.7)
    f = (k + (1 - k) * np.clip(vis, 0, 1))[..., None]
    return np.clip(img * f, 0, 255).astype(np.uint8)


def circle_icon(icon, d):
    """Portrait rond de diamètre d (on enlève le liseré noir des icônes Data Dragon)."""
    h = icon.shape[0]
    c = icon[int(h * 0.06): int(h * 0.94), int(h * 0.06): int(h * 0.94)]
    return cv2.resize(c, (d, d), interpolation=cv2.INTER_AREA)


def paste_champion(img, icon, cx, cy, d, ring, rng):
    """Icône ronde + anneau coloré + fin contour sombre, dessinée à la position (cx, cy) en pixels."""
    S = img.shape[0]
    pad = 3
    D = d + 2 * pad
    tile = np.zeros((D, D, 3), np.uint8)
    mask = np.zeros((D, D), np.float32)
    ring_w = max(1, int(round(d * rng.uniform(0.08, 0.14))))
    inner = d - 2 * ring_w
    if inner < 3:
        return
    tile[pad + ring_w: pad + ring_w + inner, pad + ring_w: pad + ring_w + inner] = circle_icon(icon, inner)
    yy, xx = np.mgrid[0:D, 0:D]
    rr = np.sqrt((xx - (D - 1) / 2) ** 2 + (yy - (D - 1) / 2) ** 2)
    ring_mask = (rr <= d / 2) & (rr > inner / 2)
    tile[ring_mask] = ring
    outline = (rr > d / 2) & (rr <= d / 2 + 1)
    tile[outline] = (15, 15, 15)
    mask[rr <= d / 2 + 1] = 1.0
    mask = cv2.GaussianBlur(mask, (3, 3), 0)
    x0, y0 = int(round(cx - D / 2)), int(round(cy - D / 2))
    xs0, ys0 = max(0, x0), max(0, y0)
    xs1, ys1 = min(S, x0 + D), min(S, y0 + D)
    if xs1 <= xs0 or ys1 <= ys0:
        return
    t = tile[ys0 - y0: ys1 - y0, xs0 - x0: xs1 - x0].astype(np.float32)
    m = mask[ys0 - y0: ys1 - y0, xs0 - x0: xs1 - x0][..., None]
    img[ys0:ys1, xs0:xs1] = (img[ys0:ys1, xs0:xs1] * (1 - m) + t * m).astype(np.uint8)


def distractors(rng, img, champ_d):
    S = img.shape[0]
    # Tours et inhibiteurs : petits blasons bleus/rouges le long des voies.
    for _ in range(rng.integers(4, 16)):
        x, y = (int(v) for v in rng.integers(int(S * 0.05), int(S * 0.95), 2))
        col = jitter_color(rng, RING["ally" if x + y > S else "enemy"], 30)
        s = max(2, int(S * rng.uniform(0.015, 0.03)))
        cv2.rectangle(img, (x - s, y - s), (x + s, y + s), (20, 20, 20), -1)
        cv2.rectangle(img, (x - s + 1, y - s + 1), (x + s - 1, y + s - 1), col, -1)
    # Sbires : petits points.
    for _ in range(rng.integers(0, 45)):
        x, y = (int(v) for v in rng.integers(0, S, 2))
        col = jitter_color(rng, RING["ally"] if rng.random() < 0.5 else RING["enemy"], 30)
        cv2.circle(img, (x, y), max(1, int(S * rng.uniform(0.004, 0.009))), col, -1)
    # Balises (jaunes, roses, rouges) et camps de la jungle (icônes grises/dorées).
    for _ in range(rng.integers(0, 10)):
        x, y = (int(v) for v in rng.integers(0, S, 2))
        s = max(2, int(S * rng.uniform(0.008, 0.018)))
        col = [(40, 220, 240), (180, 80, 230), (50, 50, 220), (200, 200, 200)][rng.integers(0, 4)]
        cv2.fillPoly(img, [np.array([(x, y - s), (x + s, y), (x, y + s), (x - s, y)])], col)
    for _ in range(rng.integers(0, 12)):
        x, y = (int(v) for v in rng.integers(0, S, 2))
        r = max(2, int(S * rng.uniform(0.012, 0.025)))
        cv2.circle(img, (x, y), r, (20, 20, 20), -1)
        cv2.circle(img, (x, y), max(1, r - 1), jitter_color(rng, (90, 170, 200), 40), -1)
    # Objectifs (dragon, Nashor, héraut) : grandes icônes rondes SANS anneau d'équipe, pièges pour le détecteur.
    for _ in range(rng.integers(0, 3)):
        x, y = (int(v) for v in rng.integers(0, S, 2))
        r = int(champ_d * rng.uniform(0.4, 0.6))
        cv2.circle(img, (x, y), r, (25, 25, 25), -1)
        cv2.circle(img, (x, y), max(1, r - 1), jitter_color(rng, (60, 120, 160), 60), -1)
        cv2.circle(img, (x, y), max(1, r // 2), jitter_color(rng, (200, 200, 200), 50), -1)
    # Signaux (pings) : cercles colorés évidés + point central.
    for _ in range(rng.integers(0, 3)):
        x, y = (int(v) for v in rng.integers(0, S, 2))
        r = int(champ_d * rng.uniform(0.5, 0.9))
        col = [(50, 210, 240), (50, 50, 230), (230, 160, 60), (240, 240, 240)][rng.integers(0, 4)]
        cv2.circle(img, (x, y), r, col, max(1, r // 5))
        cv2.circle(img, (x, y), max(1, r // 4), col, -1)


def camera_box(rng, img):
    S = img.shape[0]
    w, h = int(S * rng.uniform(0.18, 0.3)), int(S * rng.uniform(0.12, 0.2))
    x, y = int(rng.integers(-w // 2, S - w // 2)), int(rng.integers(-h // 2, S - h // 2))
    top_in = int(w * rng.uniform(0.0, 0.12))  # légère perspective (trapèze)
    pts = np.array([(x + top_in, y), (x + w - top_in, y), (x + w, y + h), (x, y + h)])
    cv2.polylines(img, [pts], True, (235, 235, 235), 1, cv2.LINE_AA)


def degrade(rng, img):
    S = img.shape[0]
    # Résolution d'origine : une minimap de 140 à 400 px dans la vidéo.
    src = int(rng.uniform(0.55, 1.4) * S)
    if src != S:
        img = cv2.resize(cv2.resize(img, (src, src), interpolation=cv2.INTER_AREA), (S, S), interpolation=cv2.INTER_LINEAR)
    if rng.random() < 0.5:
        img = cv2.GaussianBlur(img, (0, 0), rng.uniform(0.3, 1.0))
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[..., 1] *= rng.uniform(0.75, 1.2)
    hsv[..., 2] *= rng.uniform(0.75, 1.2)
    img = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
    q = int(rng.integers(25, 92))
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, q])
    return cv2.imdecode(buf, cv2.IMREAD_COLOR)


def render(rng: np.random.Generator, S: int = 256, champions: list[dict] | None = None, background: np.ndarray | None = None,
           icon_d: float | None = None, degrade_img: bool = True):
    """Une minimap S×S + étiquettes [{x, y, d, team, champ, visible}] (x, y, d normalisés sur S).
    champions : liste imposée [{x, y, team, champ}] (banc d'essai) ; sinon tirage aléatoire."""
    a = load_assets()
    if background is not None:
        img = cv2.resize(background, (S, S), interpolation=cv2.INTER_AREA)
    else:
        img = official_bg(rng, S) if rng.random() < 0.55 else procedural_bg(rng, S)
        if rng.random() < 0.8:
            img = fog(rng, img)
    d = int(round(S * (icon_d if icon_d else rng.uniform(0.06, 0.1))))  # diamètre des icônes (réglage « taille des icônes » du jeu)
    if background is None:
        distractors(rng, img, d)
        if rng.random() < 0.85:
            camera_box(rng, img)
    if champions is None:
        champions = []
        n_ally, n_enemy = int(rng.integers(0, 5)), int(rng.integers(0, 6))
        keys = rng.choice(a["keys"], 10, replace=False)
        teams = (["self"] if rng.random() < 0.9 else []) + ["ally"] * n_ally + ["enemy"] * n_enemy
        # Regroupements (combats) : une partie des champions autour d'un même point.
        fight = rng.random() < 0.4
        fx, fy = rng.uniform(0.15, 0.85, 2)
        for i, team in enumerate(teams):
            if fight and rng.random() < 0.6:
                x, y = fx + rng.normal(0, 0.05), fy + rng.normal(0, 0.05)
            else:
                x, y = rng.uniform(0.03, 0.97, 2)
            champions.append({"x": float(np.clip(x, 0.02, 0.98)), "y": float(np.clip(y, 0.02, 0.98)), "team": team, "champ": str(keys[i])})
    labels = []
    order = list(range(len(champions)))
    rng.shuffle(order)
    occ = np.zeros((S, S), np.int16) - 1
    for i in order:
        c = champions[i]
        cx, cy = c["x"] * S, c["y"] * S
        ring = jitter_color(rng, RING[c["team"]], 18)
        paste_champion(img, a["icons"][c["champ"]], cx, cy, d, ring, rng)
        cv2.circle(occ, (int(round(cx)), int(round(cy))), d // 2, int(i), -1)
    for i, c in enumerate(champions):
        cx, cy = c["x"] * S, c["y"] * S
        area = np.zeros((S, S), np.uint8)
        cv2.circle(area, (int(round(cx)), int(round(cy))), d // 2, 1, -1)
        tot = int(area.sum())
        vis = float((occ[area > 0] == i).sum()) / max(1, tot)
        labels.append({**c, "d": d / S, "visible": round(vis, 2)})
    # Bordure de la minimap (détection automatique de la zone au pixel près : parfois un peu de cadre ou un peu coupé).
    if background is None and rng.random() < 0.5:
        bw = int(rng.integers(1, 4))
        col = jitter_color(rng, (80, 140, 170), 40)
        for side in rng.choice(4, int(rng.integers(1, 5)), replace=False):
            if side == 0:
                img[:bw] = col
            elif side == 1:
                img[-bw:] = col
            elif side == 2:
                img[:, :bw] = col
            else:
                img[:, -bw:] = col
    return (degrade(rng, img) if degrade_img else img), labels


if __name__ == "__main__":
    out = sys.argv[1]
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 12
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(1)
    labels = {}
    for k in range(n):
        img, lab = render(rng)
        cv2.imwrite(os.path.join(out, f"{k:03d}.jpg"), img)
        labels[f"{k:03d}.jpg"] = lab
    json.dump(labels, open(os.path.join(out, "labels.json"), "w"), indent=1)
    print(f"{n} minimaps dans {out}")
