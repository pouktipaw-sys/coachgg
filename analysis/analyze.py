#!/usr/bin/env python3
"""CoachGG — analyse vidéo assistée (version auto-0.2.0).

Mesure uniquement des signaux VISIBLES dans l'image ; n'interprète pas le jeu :

  1. Perte des couleurs de la vue de jeu -> « écran grisé » (dans LoL : écran de mort).
     Deux mesures complémentaires, chacune rapportée à la référence LOCALE de la vidéo (±60 s) :
       • saturation médiane (insensible à la luminosité) ;
       • dispersion des chromaticités r/(r+g+b), g/(r+g+b) (insensible à une TEINTE uniforme :
         un écran de mort bleuté, sépia ou rougi par un filtre reste « sans couleurs différentes »).
     Garde-fou : le relief de l'image (contraste local) doit rester ; un panneau uni (boutique,
     tableau des scores) ou un écran noir ne passe pas. Durée mesurée finement (12 i/s) pour les
     morts courtes ou coupées par le montage.
  2. Intensité de mouvement           -> séquences de forte activité (engagement probable
                                         OU simple déplacement de caméra : non distinguable).
  3. Marqueurs rouges sur la minimap  -> uniquement si la zone minimap est déclarée ;
                                         mesurés AVANT l'événement (jamais après).

Pas de lecture mémoire, pas de modèle entraîné, aucune donnée externe.

Entrée  : chemin vidéo + paramètres (voir --help).
Sortie  : JSON sur stdout. Progression sur stderr : « PROGRESS <0-100> ».
Fichiers: planches de contexte JPEG dans --out.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from dataclasses import dataclass

import cv2
import numpy as np

VERSION = "auto-0.4.0"

# Paramètres des règles (figés pour cette version).
GAME_REGION = (0.05, 0.05, 0.90, 0.67)  # x, y, w, h normalisés : exclut l'interface du bas
GREY_RATIO = 0.35        # couleurs < 35 % de la référence locale => image grisée (au moins une fois dans le segment)
GREY_DEEP = 0.25         # entre 0,25 et 0,35 (gris partiel) : preuves supplémentaires exigées
GREY_EXTEND_RATIO = 0.45 # bornes du segment : < 45 % (l'écran de mort s'éclaircit vers la réapparition)
GREY_MIN_SEC = 2.0       # au milieu de la vidéo : 2 s mesurées à la cadence d'analyse...
GREY_SHORT_SEC = 1.0     # ... ou 1 s mesurée finement (montage qui coupe la mort) ; un éclair gris < 1 s ne compte pas
GREY_EDGE_SEC = 0.8      # coupé par le début ou la fin de la vidéo : 0,8 s suffisent
REF_HALF_SEC = 60.0      # référence locale : ±60 s (une mort de fin de partie dure jusqu'à ~70 s)
REF_PCT = 80             # centile de la référence : reste juste tant que la mort occupe < 80 % de la fenêtre
TEXTURE_KEEP = 0.45      # contraste local gardé (écran de mort ≈ 0,8-1 ; boutique, tableau, noir < 0,4)
MIN_LUMA = 14.0          # image quasi noire : rien à lire
MIN_SAT_REF = 4.0        # en dessous, la saturation n'est plus une mesure utilisable (vidéo noir et blanc)
MIN_SPREAD_REF = 0.004   # idem pour la dispersion des chromaticités
SHORT_FPS = 12.0
MAX_DEATHS = 30          # une partie entière peut compter plus de 12 morts
RED_RISE_MIN = 0.01      # +1 % de la surface de la minimap
SHEET_FRAMES = 8
SAMPLE_WIDTH = 320


def log_progress(p: float) -> None:
    print(f"PROGRESS {int(max(0, min(100, p)))}", file=sys.stderr, flush=True)


# ───────────────────────── fonctions pures (testées) ─────────────────────────

def segments(mask: np.ndarray, min_len: int, max_gap: int = 1) -> list[tuple[int, int]]:
    """Segments [début, fin] (indices inclus) où mask est vrai, en fusionnant les trous <= max_gap."""
    segs: list[list[int]] = []
    for i, v in enumerate(mask):
        if not v:
            continue
        if segs and i - segs[-1][1] <= max_gap + 1:
            segs[-1][1] = i
        else:
            segs.append([i, i])
    return [(a, b) for a, b in segs if b - a + 1 >= min_len]


def smooth(x: np.ndarray, k: int = 3) -> np.ndarray:
    if len(x) < k:
        return x.astype(float)
    return np.convolve(x, np.ones(k) / k, mode="same")


def red_mask(bgr: np.ndarray) -> np.ndarray:
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    return ((h < 10) | (h > 170)) & (s > 120) & (v > 90)


def frame_saturation(game_bgr: np.ndarray) -> float:
    """Saturation MÉDIANE de la zone de jeu : insensible aux incrustations restées en couleur
    (webcam, chat, alertes de stream) qui faussent la moyenne pendant l'écran de mort."""
    return float(np.median(cv2.cvtColor(game_bgr, cv2.COLOR_BGR2HSV)[..., 1]))


def frame_features(game_bgr: np.ndarray) -> tuple[float, float, float, float]:
    """(saturation, dispersion des chromaticités, contraste local, luminance) de la zone de jeu.
    Toutes robustes aux incrustations (webcam, chat) qui couvrent moins de la moitié de la zone."""
    sat = float(np.median(cv2.cvtColor(game_bgr, cv2.COLOR_BGR2HSV)[..., 1]))
    f = game_bgr.astype(np.float32)
    tot = f.sum(axis=2)
    ok = tot > 75  # pixels trop sombres : chromaticité = bruit
    spread = float("nan")
    if ok.mean() >= 0.15:
        r = f[..., 2][ok] / tot[ok]
        g = f[..., 1][ok] / tot[ok]
        spread = float(np.median(np.abs(r - np.median(r))) + np.median(np.abs(g - np.median(g))))
    gray = tot / 3
    luma = float(np.median(gray))
    grad = float(np.median(np.abs(np.diff(gray, axis=1))) + np.median(np.abs(np.diff(gray, axis=0))) + 0.5 * (np.abs(np.diff(gray, axis=1)).mean() + np.abs(np.diff(gray, axis=0)).mean()))
    return sat, spread, grad / (luma + 12), luma


def rolling_ref(x: np.ndarray, fps: float, q: float, half_sec: float = REF_HALF_SEC) -> np.ndarray:
    """Référence locale : centile q sur ±half_sec (calculé toutes les 2 s puis interpolé)."""
    n = len(x)
    if n == 0:
        return x.astype(float)
    half = max(1, int(round(half_sec * fps)))
    step = max(1, int(round(2 * fps)))
    idx = list(range(0, n, step)) + ([n - 1] if (n - 1) % step else [])
    vals = []
    for i in idx:
        w = x[max(0, i - half) : i + half + 1]
        w = w[np.isfinite(w)]
        vals.append(float(np.percentile(w, q)) if len(w) else np.nan)
    vals = np.array(vals)
    if not np.isfinite(vals).any():
        return np.full(n, np.nan)
    good = np.isfinite(vals)
    return np.interp(np.arange(n), np.array(idx)[good], vals[good])


@dataclass
class Refs:
    sat: np.ndarray
    spread: np.ndarray
    contrast: np.ndarray


def colour_score(sat, spread, sat_ref, spread_ref):
    """Couleurs restantes (1 = normal, 0 = gris) : la plus basse des deux mesures utilisables."""
    sat, spread = np.asarray(sat, float), np.asarray(spread, float)
    rs = np.where(np.asarray(sat_ref) >= MIN_SAT_REF, sat / np.maximum(sat_ref, 1e-6), np.nan)
    rc = np.where(np.asarray(spread_ref) >= MIN_SPREAD_REF, spread / np.maximum(spread_ref, 1e-9), np.nan)
    both = np.stack([rs, rc])
    out = np.full(rs.shape, np.nan)
    has = np.isfinite(both).any(axis=0)
    out[has] = np.nanmin(both[:, has], axis=0)
    return out


def grey_masks(score, contrast, luma, contrast_ref):
    """(strict, souple) : couleurs perdues ET relief gardé ET image lisible."""
    tex = np.asarray(contrast) / np.maximum(np.asarray(contrast_ref), 1e-6)
    keep = (tex >= TEXTURE_KEEP) & (np.asarray(luma) >= MIN_LUMA) & np.isfinite(score)
    sc = np.nan_to_num(score, nan=1.0)
    return (sc < GREY_RATIO) & keep, (sc < GREY_EXTEND_RATIO) & keep


def detect_grey(s: "Series", fps: float, measure=None) -> tuple[list[dict], float, list[str], Refs]:
    """Écrans grisés. measure(a, b, refs) -> (durée fine en s, début fin en s) | None, pour les segments courts."""
    warnings: list[str] = []
    n = len(s.sat)
    refs = Refs(rolling_ref(s.sat, fps, REF_PCT), rolling_ref(s.spread, fps, REF_PCT), rolling_ref(s.contrast, fps, 50))
    baseline = float(np.median(s.sat)) if n else 0.0
    if n and not ((refs.sat >= MIN_SAT_REF) | (refs.spread >= MIN_SPREAD_REF)).any():
        warnings.append("Vidéo sans couleurs (noir et blanc ?) : détection d'écran grisé impossible.")
        return [], baseline, warnings, refs
    if n and np.median(refs.sat) < 25:
        warnings.append("Vidéo peu colorée : écrans grisés mesurés par rapport à ses propres couleurs (précision moindre).")
    score = colour_score(s.sat, s.spread, refs.sat, refs.spread)
    strict, low = grey_masks(score, s.contrast, s.luma, refs.contrast)
    full_min = max(1, int(round(GREY_MIN_SEC * fps)))
    out = []
    for a, b in segments(low, 1):
        seg = score[a : b + 1]
        if not strict[a : b + 1].any():
            continue
        edge = a == 0 or b >= n - 1 - max(1, int(round(0.5 * fps)))
        dur = (b - a + 1) / fps
        fine = None
        if not (b - a + 1 >= full_min + 1 or (edge and dur >= 1.5)):
            # Court : on mesure la vraie durée à 12 i/s (un éclair gris de 0,5 s ne doit pas passer).
            fine = measure(a, b, refs) if measure else None
            if fine is None:
                continue
            if fine[0] < (GREY_EDGE_SEC if edge else GREY_SHORT_SEC):
                continue
            dur = fine[0]
        ratio = float(np.nanmean(seg))
        depth = float(np.nanmin(seg))
        pre = score[max(0, a - int(round(1.0 * fps))) : a]
        sharp = bool(len(pre) and np.nanmax(np.nan_to_num(pre, nan=0)) >= 0.75)  # couleurs normales moins d'1 s avant : chute nette
        if depth >= GREY_DEEP and not ((sharp or a == 0) and (dur >= 3 or edge)):
            continue  # gris partiel : seulement sur chute nette et assez longue (pas une zone terne traversée)
        out.append({
            "startIdx": a, "endIdx": b, "fineStartSec": fine[1] if fine else None,
            "saturationRatio": round(ratio, 3), "durationSec": round(dur, 1),
            "depth": round(depth, 3), "sharpOnset": sharp,
            "confidence": "MEDIUM" if dur >= 5 and depth <= 0.25 and (sharp or a == 0) else "LOW",
        })
    if len(out) > MAX_DEATHS:
        warnings.append(f"Plus de {MAX_DEATHS} écrans grisés : seuls les {MAX_DEATHS} plus nets sont gardés.")
        out = sorted(sorted(out, key=lambda g: g["depth"])[:MAX_DEATHS], key=lambda g: g["startIdx"])
    return out, baseline, warnings, refs


REFINE_FPS = 60.0  # pas de 17 ms (images dupliquées si la vidéo est en 30 i/s : précision = 1 image)


ALIVE_HP = 0.25        # vie médiane lue sur l'interface pendant un « écran grisé » au-delà de laquelle tu es en vie


def drop_alive(greys: list[dict], hp: np.ndarray | None) -> tuple[list[dict], int]:
    """Écarte les écrans grisés pendant lesquels ta barre de vie (interface) reste remplie : mort, elle est vide.
    Cas réel : retour à la base (sol de pierre grise de la fontaine, boutique ouverte) pris pour un écran de mort.
    Sans lecture fiable de la barre (interface non standard, peu d'images lisibles), rien n'est écarté."""
    if hp is None:
        return greys, 0
    kept = []
    for g in greys:
        seg = hp[g["startIdx"] + 1 : g["endIdx"] + 1]
        known = seg[np.isfinite(seg)]
        if len(known) >= max(2, 0.4 * len(seg)) and float(np.median(known)) >= ALIVE_HP:
            continue
        kept.append(g)
    return kept, len(greys) - len(kept)


def first_grey_index(sats: list[float], threshold: float) -> int | None:
    """Premier échantillon sous le seuil de saturation, suivi d'au moins 2 autres (évite un flash isolé)."""
    for i in range(len(sats)):
        window = sats[i : i + 3]
        if len(window) == 3 and all(x < threshold for x in window):
            return i
    return None


def grey_onset(sats: list[float], i: int) -> int:
    """Instant réel de la mort à partir du premier échantillon « gris » i :
    • chute brutale d'une image à l'autre → c'est le début (on ne remonte pas) ;
    • fondu progressif → on remonte la baisse, image par image, jusqu'au niveau d'avant ;
    • jamais à travers un palier (> 4 images identiques) ni plus de 0,66 s en arrière.
    Calé sur le banc d'essai (fondus) ET sur un vrai clip (petite baisse de décor 0,5 s avant la mort)."""
    ref = max(sats[max(0, i - 40) : max(1, i)])
    k = j = i
    plateau = 0
    while j > 0 and i - j < 40:
        prev, cur = sats[j - 1], sats[j]
        if prev - cur > 0.4 * ref:
            break  # chute brutale : l'image courante est le début
        if prev > cur + 0.5:
            if prev >= ref * 0.94:
                break  # niveau d'avant la mort atteint
            k = j - 1
            plateau = 0
        elif abs(prev - cur) <= 0.5:
            plateau += 1  # image dupliquée (vidéo en 30 i/s lue à 60) ou palier
            if plateau > 4:
                break
        else:
            break  # la saturation remonte en arrière : pas un fondu
        j -= 1
    return k


def window_features(video: str, width: int, height: int, t0: float, dur: float, fps: float, ffmpeg: str) -> list[tuple[float, float, float, float]]:
    """Caractéristiques de la zone de jeu sur [t0, t0 + dur], à fps images/s."""
    w = SAMPLE_WIDTH
    h = int(round(w * height / width / 2) * 2)
    cmd = [ffmpeg, "-v", "error", "-nostdin", "-ss", f"{t0:.3f}", "-i", video, "-t", f"{dur:.3f}",
           "-vf", f"fps={fps},scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    try:
        raw = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=120).stdout
    except Exception:
        return []
    gx, gy, gw, gh = GAME_REGION
    gsl = (slice(int(gy * h), int((gy + gh) * h)), slice(int(gx * w), int((gx + gw) * w)))
    fb = w * h * 3
    return [frame_features(np.frombuffer(raw[k * fb : (k + 1) * fb], np.uint8).reshape(h, w, 3)[gsl]) for k in range(len(raw) // fb)]


def window_scores(feats, ref_sat: float, ref_spread: float, ref_contrast: float):
    """Couleurs restantes par image, mises à 0..100, et masques strict / souple (mêmes règles que la détection)."""
    if not feats:
        return np.array([]), np.array([], bool), np.array([], bool)
    a = np.array(feats, float)
    sc = colour_score(a[:, 0], a[:, 1], ref_sat, ref_spread)
    strict, low = grey_masks(sc, a[:, 2], a[:, 3], ref_contrast)
    return np.nan_to_num(sc, nan=1.0) * 100, strict, low


def measure_grey(video: str, width: int, height: int, fps_s: float, a: int, b: int, refs: Refs, ffmpeg: str):
    """Durée réelle d'un écran grisé court, mesurée à 12 i/s : (durée en s, début en s) ou None."""
    t0 = max(0.0, a / fps_s - 1.0)
    feats = window_features(video, width, height, t0, (b + 1) / fps_s - t0 + 1.0, SHORT_FPS, ffmpeg)
    _, strict, low = window_scores(feats, float(refs.sat[a]), float(refs.spread[a]), float(refs.contrast[a]))
    best = None
    for x, y in segments(low, 1, max_gap=1):
        if strict[x : y + 1].any() and (best is None or y - x > best[1] - best[0]):
            best = (x, y)
    if best is None:
        return None
    return (best[1] - best[0] + 1) / SHORT_FPS, t0 + best[0] / SHORT_FPS


def refine_grey_start(video: str, width: int, height: int, start_s: float, ref: tuple[float, float, float], ffmpeg: str) -> float | None:
    """Affine le début d'un écran grisé : 1,6 s autour de la détection, à 60 images/s, puis début de la baisse."""
    t0 = max(0.0, start_s - 1.0)
    sc, _, low = window_scores(window_features(video, width, height, t0, 1.6, REFINE_FPS, ffmpeg), *ref)
    i = first_grey_index([0.0 if v else 100.0 for v in low], 50.0)
    return None if i is None else t0 + grey_onset(list(sc), i) / REFINE_FPS


# ───────────────────────────── combats ─────────────────────────────
# Un simple mouvement de caméra fait glisser TOUTE l'image : on mesure ce glissement (corrélation de phase), on le
# retire, et on ne garde que ce qui bouge par soi-même (sorts, champions, projectiles). Les barres de vie au-dessus
# des champions disent qui est là : rouge = ennemi, bleu = allié, vert = toi. Combat = ennemis et alliés mêlés + action.
BAR_WIDTH = 960          # résolution de lecture des barres de vie
OWN_DIFF = 22            # écart de gris (0-255) au-delà duquel un pixel « bouge par lui-même »
MAX_PAN = 0.22           # glissement de caméra cherché : ±22 % de l'image entre deux images analysées (0,5 s)
PATCH_MIN_STD = 6.0      # morceau de décor assez détaillé pour être suivi
PATCH_MIN_SCORE = 0.5    # ressemblance minimale (corrélation normalisée) d'un morceau retrouvé
OWN_GRID = (4, 8)        # zones de l'écran (lignes, colonnes) pour le niveau de mouvement habituel
CAMERA_WIDTH = 480       # largeur de l'image où l'on cherche le glissement de caméra
CAMERA_SUPPORT = 0.6     # ressemblance minimale (médiane des blocs) pour accepter un glissement
                         # (banc : glissement juste ≥ 0,91 dans 95 % des cas ; faux : médiane 0,2)
MATCH_BLOCK = 24         # taille des blocs de vérification (image de 480 px)
MATCH_MIN_VAR = 9.0      # bloc assez détaillé (variance) pour compter
CUT_SHARE = 0.45         # part de l'image différente même caméra retirée au-delà : saut de caméra → ignoré
                         # (banc : combat ≤ 0,34 ; saut de caméra ≥ 0,55)
OWN_FLOOR = 0.015         # normale minimale du mouvement propre inhabituel (1,5 % de l'image ; combat : 3-10 %)
FIGHT_MOTION = 1.8       # mouvement propre ≥ 1,8 × la normale de la vidéo …
FIGHT_CLOSE = 0.30       # … avec un ennemi à moins de 30 % de la largeur d'un allié
FIGHT_MOTION_ALONE = 3.0 # sans barres de vie lisibles : mouvement propre ≥ 3 × la normale ET ennemi visible
FIGHT_MIN_SEC = 2.0
FIGHT_BARS_SEC = 3       # caméra non suivie : barres de vie mêlées pendant au moins 3 s
FIGHT_CLOSE_BLIND = 0.15 # ... à moins de 15 % de la largeur
FIGHT_GAP_SEC = 2.0
HP_HIT = 0.06            # ta vie (interface) baisse d'au moins 6 % …
HP_HIT_SEC = 3.0         # … en 3 s, avec un champion ennemi au contact pendant la perte : tu es dans un combat
                         # (vraies parties : le mouvement de l'image ne suffit pas, la caméra bouge sans arrêt)
HP_HIT_OWN = 0.01        # … et de l'action à l'écran : ≥ 1 % de l'image bouge par elle-même (vrais combats : 2-8 %)
MAX_FIGHTS = 15


def shift_match(prev: np.ndarray, cur: np.ndarray, dx: float, dy: float) -> float:
    """Ressemblance une fois le glissement (dx, dy) retiré : corrélation normalisée calculée bloc par bloc sur le
    pourtour de l'image (centre exclu : combats, ton champion), puis MÉDIANE des blocs. Webcam, chat, minimap, interface
    ou un combat au bord ne sont qu'une minorité de blocs : c'est le décor de la carte qui décide. -1 si illisible."""
    h, w = cur.shape
    B = MATCH_BLOCK
    warped = cv2.warpAffine(prev, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h), flags=cv2.INTER_LINEAR)
    ex, ey = int(np.ceil(abs(dx))) + 1, int(np.ceil(abs(dy))) + 1
    nby, nbx = h // B, w // B
    a = cur[: nby * B, : nbx * B].reshape(nby, B, nbx, B).transpose(0, 2, 1, 3).reshape(nby, nbx, -1)
    b = warped[: nby * B, : nbx * B].reshape(nby, B, nbx, B).transpose(0, 2, 1, 3).reshape(nby, nbx, -1)
    yy, xx = np.mgrid[0:nby, 0:nbx]
    y0, x0 = yy * B, xx * B
    inside = (y0 >= ey) & (y0 + B <= h - ey) & (x0 >= ex) & (x0 + B <= w - ex)
    cy, cx = (y0 + B / 2) / h, (x0 + B / 2) / w
    centre = (cy > 0.2) & (cy < 0.8) & (cx > 0.2) & (cx < 0.8)
    a = a - a.mean(axis=2, keepdims=True)
    b = b - b.mean(axis=2, keepdims=True)
    va, vb = (a * a).mean(axis=2), (b * b).mean(axis=2)
    ok = inside & ~centre & (va > MATCH_MIN_VAR) & (vb > MATCH_MIN_VAR)
    if ok.sum() < 6:
        return -1.0
    ncc = (a * b).mean(axis=2)[ok] / np.sqrt(va[ok] * vb[ok])
    return float(np.median(ncc))


def camera_shift(prev: np.ndarray, cur: np.ndarray, prior: tuple[float, float] | None = None) -> tuple[float, float] | None:
    """Glissement de la caméra entre deux images (pixels), ou None si on ne peut pas le retrouver de façon sûre.
    Propositions : chacun de 10 morceaux du décor répartis sur les bords (grille 4 × 3 sans les 2 du centre) propose son
    meilleur décalage (±22 % de l'image), plus « caméra immobile » et le glissement de l'image précédente. Vérification :
    on garde la proposition qui fait le mieux coïncider le POURTOUR de l'image, bloc par bloc (shift_match). En dessous
    de CAMERA_SUPPORT, aucune ne colle : caméra trop rapide, saut, changement de scène."""
    h, w = cur.shape
    mx, my = int(w * MAX_PAN), int(h * MAX_PAN)
    pw, ph = int(w * 0.16), int(h * 0.2)
    cands: list[tuple[float, float]] = [(0.0, 0.0)] + ([prior] if prior is not None else [])
    for j, y in enumerate(np.linspace(2, h - ph - 2, 3).astype(int)):
        for i, x in enumerate(np.linspace(2, w - pw - 2, 4).astype(int)):
            if j == 1 and i in (1, 2):
                continue
            patch = prev[y : y + ph, x : x + pw]
            if float(patch.std()) < PATCH_MIN_STD:
                continue  # morceau uni (eau, mur) : rien à suivre
            ax0, ay0 = max(0, x - mx), max(0, y - my)
            area = cur[ay0 : min(h, y + ph + my), ax0 : min(w, x + pw + mx)]
            res = cv2.matchTemplate(area, patch, cv2.TM_CCOEFF_NORMED)
            _, score, _, (bx, by) = cv2.minMaxLoc(res)
            if score < PATCH_MIN_SCORE:
                continue
            fx = fy = 0.0
            if 0 < bx < res.shape[1] - 1:
                l, c, r = res[by, bx - 1], res[by, bx], res[by, bx + 1]
                den = 2 * c - l - r
                fx = float(np.clip(0.5 * (r - l) / den, -0.5, 0.5)) if den > 0 else 0.0
            if 0 < by < res.shape[0] - 1:
                u, c, d = res[by - 1, bx], res[by, bx], res[by + 1, bx]
                den = 2 * c - u - d
                fy = float(np.clip(0.5 * (d - u) / den, -0.5, 0.5)) if den > 0 else 0.0
            cands.append((ax0 + bx + fx - x, ay0 + by + fy - y))
    scores = [shift_match(prev, cur, *c) for c in cands]
    k = int(np.argmax(scores))
    return cands[k] if scores[k] >= CAMERA_SUPPORT else None


LAST_SHIFT: list = [None]  # dernier glissement retrouvé (sert de proposition pour l'image suivante)


def own_motion(prev: np.ndarray, cur: np.ndarray, prev_hi: np.ndarray | None = None, cur_hi: np.ndarray | None = None,
               prior: tuple[float, float] | None = None) -> tuple[float, float, np.ndarray | None]:
    """(part de l'image qui bouge par elle-même, vitesse de la caméra). NaN si la caméra a sauté.
    Pixel par pixel, le plus petit écart entre « caméra retirée » et « sans retirer » : la carte qui défile (caméra)
    et les incrustations fixes (webcam, chat, ton champion) ne comptent pas ; seul ce qui bouge vraiment compte."""
    h, w = cur.shape
    LAST_SHIFT[0] = None
    # Glissement cherché sur l'image la plus détaillée disponible (le décor de la carte est fin), puis ramené à l'échelle.
    if prev_hi is not None and cur_hi is not None:
        k = w / cur_hi.shape[1]
        shift = camera_shift(prev_hi, cur_hi, None if prior is None else (prior[0] / k, prior[1] / k))
        if shift is not None:
            shift = (shift[0] * k, shift[1] * k)
    else:
        shift = camera_shift(prev, cur, prior)
    if shift is None:
        return float("nan"), float("nan"), None  # caméra impossible à retirer : image ignorée (pas comptée comme mouvement)
    dx, dy = shift
    LAST_SHIFT[0] = shift
    cam = float(np.hypot(dx, dy) / w)
    warped = cv2.warpAffine(prev, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    ex, ey = int(np.ceil(abs(dx))) + 2, int(np.ceil(abs(dy))) + 2
    moved = (np.abs(cur - warped) > OWN_DIFF)[ey : h - ey, ex : w - ex]
    still = (np.abs(cur - prev) > OWN_DIFF)[ey : h - ey, ex : w - ex]
    if moved.size < 0.1 * w * h:
        return float("nan"), cam, None
    # Saut de caméra (clic minimap, barre espace) ou changement de scène : presque tout l'écran diffère, avec ou sans
    # glissement. Un combat, lui, ne change qu'une partie de l'image.
    if float(np.mean(moved)) > CUT_SHARE:
        return float("nan"), cam, None
    own = np.zeros((h, w), bool)
    own[ey : h - ey, ex : w - ex] = moved & still
    gy, gx = OWN_GRID
    cells = own[: h // gy * gy, : w // gx * gx].reshape(gy, h // gy, gx, w // gx).mean(axis=(1, 3)).ravel()
    return float(np.mean(moved & still)), cam, cells


def own_excess(cells: np.ndarray) -> np.ndarray:
    """Mouvement propre INHABITUEL par image : pour chaque zone de l'écran (grille OWN_GRID), la part au-dessus du niveau
    habituel de cette zone sur la vidéo (médiane), moyennée sur l'écran. Ce qui bouge tout le temps au même endroit
    — webcam, chat animé, eau, bruit de compression — s'annule ; un combat ressort. NaN : image ignorée."""
    if cells.ndim != 2 or len(cells) == 0:
        return np.zeros(len(cells))
    ok = np.isfinite(cells).all(axis=1)
    if not ok.any():
        return np.full(len(cells), np.nan)
    med = np.median(cells[ok], axis=0)
    out = np.clip(cells - med, 0, None).mean(axis=1)
    out[~ok] = np.nan
    return out


HUD_PORTRAITS = (0.85, 0.74)  # portraits des alliés (interface fixe, à droite) : x, y minimaux dans la zone de jeu


def hp_bars(game_bgr: np.ndarray, frame_h: int) -> tuple[list, list, float]:
    """Barres de vie de CHAMPIONS (pas les sbires ni les monstres), calées sur de vraies parties (720p compressé) :
    remplissage plein et régulier, 4 à 9 px de haut en 540p (la fine barre de mana dessous est écartée), et surtout la
    **case du niveau** : un carré sombre collé à gauche de la barre, que seuls les champions ont. Rouge = ennemi ;
    bleu = allié ; jaune (ou vert selon les réglages) = toi. Renvoie (ennemis, alliés + toi) en positions normalisées,
    et la plus petite distance ennemi-allié (NaN si pas les deux)."""
    sc = frame_h / 540
    hsv = cv2.cvtColor(game_bgr, cv2.COLOR_BGR2HSV)
    hh, ss, vv = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    masks = {
        "enemy": (ss >= 75) & (vv >= 75) & ((hh <= 10) | (hh >= 170)),
        "ally": (ss >= 75) & (vv >= 85) & (hh >= 92) & (hh <= 120),
        "self": (ss >= 90) & (vv >= 110) & (((hh >= 16) & (hh <= 34)) | ((hh >= 40) & (hh <= 80))),
    }
    dark = vv < 70
    gh, gw = hh.shape
    out: dict[str, list] = {"enemy": [], "ally": [], "self": []}
    hmin, hmax = 3.6 * sc, 9.0 * sc
    bridge = np.ones((1, max(3, int(round(4 * sc)))), np.uint8)  # referme les graduations de la barre (tous les 100 PV)
    for side, m in masks.items():
        n, _, stats, cent = cv2.connectedComponentsWithStats(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, bridge), connectivity=4)
        for k in range(1, n):
            x, y, bw, bh, area = stats[k]
            if not (hmin <= bh <= hmax and bw >= max(11 * sc, 1.3 * bh) and bw <= 80 * sc and area >= 0.55 * bw * bh):
                continue
            cx, cy = float(cent[k][0]) / gw, float(cent[k][1]) / gh
            if cx > HUD_PORTRAITS[0] and cy > HUD_PORTRAITS[1]:
                continue
            raw = m[y : y + bh, x : x + bw]
            if raw.mean() < 0.65 or raw[bh // 2].mean() < 0.8:
                continue  # texte du chat, effets de sorts : remplissage irrégulier
            bx0, bx1 = int(x - 15 * sc), int(x - 1)
            by0, by1 = int(y - 2 * sc), int(y + bh + 4 * sc)
            if bx0 < 0 or by0 < 0 or by1 > gh:
                continue
            if (dark[by0:by1, bx0:bx1].mean(axis=0) >= 0.6).sum() < 5 * sc:
                continue  # pas de case du niveau : sbire, monstre, décor
            out[side].append((cx, cy))
    allies = out["ally"] + out["self"]
    close = float("nan")
    if out["enemy"] and allies:
        close = min(float(np.hypot(e[0] - a[0], (e[1] - a[1]) * gh / gw)) for e in out["enemy"] for a in allies)
    return out["enemy"], allies, close


def detect_fights(s: "Series", fps: float, exclude: list[tuple[int, int]]) -> tuple[list[dict], dict]:
    """Combats : mouvement propre (caméra retirée) au-dessus de la normale, avec ennemis et alliés mêlés.
    Sans barres de vie lisibles dans la vidéo : mouvement propre très élevé et ennemi visible (confiance faible)."""
    n = len(s.sat)
    info = {"ownMedian": 0.0, "barsSeen": 0.0, "cameraCuts": 0}
    if s.own is None or n < 3:
        return [], info
    own = s.own.copy()
    finite = np.isfinite(own)
    info["cameraCuts"] = int((~finite).sum())
    if finite.sum() < 3:
        return [], info
    med = float(np.median(own[finite]))
    base = max(med, OWN_FLOOR)  # vidéo très calme : plancher (bruit de compression, petits mouvements)
    info["ownMedian"] = round(med, 4)
    ratio = np.where(finite, own / base, 0.0)
    ratio = np.convolve(ratio, np.ones(3) / 3, mode="same") if n >= 3 else ratio  # lisse 1,5 s
    seen = float(np.mean((s.enemies > 0) | (s.allies > 0)))
    info["barsSeen"] = round(seen, 3)
    bars_ok = seen >= 0.05
    close = np.nan_to_num(s.close, nan=9.0)
    engaged = close <= FIGHT_CLOSE
    # Garde l'information « ennemi proche » 1 s de part et d'autre (barre cachée par un sort, une image floue).
    k = max(1, int(round(fps)))
    engaged_d = np.array([engaged[max(0, i - k) : i + k + 1].any() for i in range(n)])
    enemy_d = np.array([(s.enemies[max(0, i - k) : i + k + 1] > 0).any() for i in range(n)])
    strong = engaged_d & (ratio >= FIGHT_MOTION)
    weak = (ratio >= FIGHT_MOTION_ALONE) & (enemy_d if bars_ok else True)
    # Caméra impossible à retirer (balayage très rapide) : on ne mesure pas le mouvement ; seules des barres de vie
    # clairement mêlées (≥ 2 ennemis et un allié au contact) pendant ≥ 3 s font un combat, en confiance faible.
    blind = ~finite
    tight = (s.enemies >= 2) & (s.allies >= 1) & (close <= FIGHT_CLOSE_BLIND)
    bars_only = np.zeros(n, bool)
    for a, b in segments(blind & tight, max(1, int(round(FIGHT_BARS_SEC * fps))), max_gap=k):
        bars_only[a : b + 1] = True
    # Tu prends des dégâts d'un champion : ta vie baisse alors qu'un ennemi est à l'écran (les monstres et les sbires
    # n'ont pas de case du niveau, ils ne comptent pas comme ennemis). Signal fiable même quand la caméra bouge.
    hit = np.zeros(n, bool)
    if s.hp is not None:
        hp = s.hp.copy()
        ok = np.isfinite(hp)
        if ok.sum() >= 3:
            hp = np.interp(np.arange(n), np.nonzero(ok)[0], hp[ok])
            lag = max(1, int(round(HP_HIT_SEC * fps)))
            k2 = max(1, int(round(2 * fps)))  # fenêtre de l'action à l'écran
            # Ennemi au contact (≤ 30 % de la largeur de toi ou d'un allié, ± 1 s) DÈS LE DÉBUT de la perte : un ennemi
            # qui passe au loin, ou qui n'arrive qu'après (tourelle, monstre, sort lointain), ne fait pas un combat.
            enemy_near = np.zeros(n, bool)
            enemy_near[lag:] = engaged_d[: n - lag]
            # De l'action à l'écran (sorts, coups) ; mouvement non mesurable (caméra trop rapide) : on ne refuse pas.
            def action(i: int) -> bool:
                w = s.own[max(0, i - k2) : i + k2 + 1]
                w = w[np.isfinite(w)]
                return len(w) == 0 or float(w.mean()) >= HP_HIT_OWN
            for i in range(lag, n):
                if hp[i - lag] - hp[i] >= HP_HIT and enemy_near[i] and action(i):
                    hit[i - lag : i + 1] = True
    hot = strong | weak | bars_only | hit
    for a, b in exclude:
        hot[max(0, a) : b + 1] = False
    out = []
    for a, b in segments(hot, max(1, int(round(FIGHT_MIN_SEC * fps))), max_gap=max(1, int(round(FIGHT_GAP_SEC * fps)))):
        st = strong[a : b + 1].mean()
        out.append({
            "startIdx": a, "endIdx": b,
            "motionMean": round(float(np.mean(ratio[a : b + 1])), 2),
            "ratioToMedian": round(float(np.mean(ratio[a : b + 1])), 2),
            "enemiesMax": int(s.enemies[a : b + 1].max()), "alliesMax": int(s.allies[a : b + 1].max()),
            "engagedShare": round(float(engaged[a : b + 1].mean()), 2),
            "cameraSpeed": round(float(np.nanmean(s.cam[a : b + 1])), 3) if np.isfinite(s.cam[a : b + 1]).any() else 0.0,
            "strongShare": round(float(st), 2),
            "blindShare": round(float(blind[a : b + 1].mean()), 2),
            "hitShare": round(float(hit[a : b + 1].mean()), 2),
            "confidence": "MEDIUM" if (st >= 0.5 or hit[a : b + 1].any()) and (b - a + 1) / fps >= 3 else "LOW",
        })
    out.sort(key=lambda e: -e["motionMean"] * (1 + e["strongShare"]))
    return sorted(out[:MAX_FIGHTS], key=lambda e: e["startIdx"]), info


def minimap_rise(red: np.ndarray, masks: list[np.ndarray], start: int, ctx: int) -> dict | None:
    """Hausse des marqueurs rouges sur la minimap dans [start-ctx, start[ par rapport aux 20 s d'avant."""
    a = max(0, start - ctx)
    if a >= start:
        return None
    base_from = max(0, a - 2 * ctx)
    base = float(np.median(red[base_from:a])) if a > base_from else float(red[a])
    window = smooth(red[a:start]) if start - a >= 3 else red[a:start]
    j = int(np.argmax(window))
    peak = float(window[j])
    rise = peak - base
    out = {"baseline": round(base, 4), "peak": round(peak, 4), "rise": round(rise, 4), "peakIdx": a + j, "centroid": None}
    if rise >= RED_RISE_MIN and base_from < a:
        ref = np.median(np.stack(masks[base_from:a]).astype(np.uint8), axis=0) > 0.5
        new = masks[a + j] & ~ref
        ys, xs = np.nonzero(new)
        if len(xs) >= 3:
            hgt, wid = new.shape
            out["centroid"] = {"x": round(float(xs.mean()) / wid, 4), "y": round(float(ys.mean()) / hgt, 4)}
    return out


# ───────────────────────────── extraction ─────────────────────────────

@dataclass
class Series:
    sat: np.ndarray
    spread: np.ndarray
    contrast: np.ndarray
    luma: np.ndarray
    motion: np.ndarray
    red: np.ndarray | None
    masks: list[np.ndarray]
    own: np.ndarray | None = None       # part de l'image qui bouge PAR ELLE-MÊME (caméra retirée) ; NaN = saut de caméra
    cam: np.ndarray | None = None       # vitesse de la caméra (fraction de la largeur par image analysée)
    enemies: np.ndarray | None = None   # barres de vie de champions ennemis visibles
    allies: np.ndarray | None = None    # barres de vie de champions alliés (et la tienne) visibles
    close: np.ndarray | None = None     # distance mini ennemi-allié (fraction de la largeur), NaN si pas les deux
    hp: np.ndarray | None = None        # ta vie (0..1) lue sur la barre de l'interface ; NaN = illisible


def sample_video(video: str, width: int, height: int, fps: float, minimap, duration_s: float, threads: int, ffmpeg: str) -> Series:
    w = SAMPLE_WIDTH
    h = int(round(w * height / width / 2) * 2)
    # Lecture en 960 px (barres de vie lisibles), réduite en 320 px pour les autres mesures.
    W = min(BAR_WIDTH, width - width % 2)
    Hh = int(round(W * height / width / 2) * 2)
    cmd = [ffmpeg, "-v", "error", "-nostdin", "-threads", str(threads), "-i", video,
           "-vf", f"fps={fps},scale={W}:{Hh}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    gx, gy, gw, gh = GAME_REGION
    gsl = (slice(int(gy * h), int((gy + gh) * h)), slice(int(gx * w), int((gx + gw) * w)))
    msl = None
    if minimap:
        mx, my, mw, mh = minimap
        msl = (slice(int(my * h), max(int(my * h) + 1, int((my + mh) * h))), slice(int(mx * w), max(int(mx * w) + 1, int((mx + mw) * w))))
    feats, motions, reds, masks = [], [], [], []
    owns, cams, enemies, allies, closes, cells_l = [], [], [], [], [], []
    gsl_big = (slice(int(gy * Hh), int((gy + gh) * Hh)), slice(int(gx * W), int((gx + gw) * W)))
    from track import HUD_H, HUD_W, hp_series, hud_box  # lecture de la barre de vie de l'interface (même code que le suivi)
    hx, hy, hw_, hh_ = hud_box(W, Hh)
    huds: list[np.ndarray] = []
    prev = None
    prev_f = prev_hi = None
    hi_w = min(CAMERA_WIDTH, W)
    frame_bytes = W * Hh * 3
    expected = max(1, int(duration_s * fps))
    n = 0
    assert proc.stdout is not None
    while True:
        buf = proc.stdout.read(frame_bytes)
        if len(buf) < frame_bytes:
            break
        big = np.frombuffer(buf, np.uint8).reshape(Hh, W, 3)
        frame = big if (W, Hh) == (w, h) else cv2.resize(big, (w, h), interpolation=cv2.INTER_AREA)
        game = frame[gsl]
        feats.append(frame_features(game))
        gray = cv2.cvtColor(game, cv2.COLOR_BGR2GRAY).astype(np.int16)
        motions.append(0.0 if prev is None else float(np.abs(gray - prev).mean()))
        prev = gray
        gf = gray.astype(np.float32)
        gb = big[gsl_big]
        hi = cv2.cvtColor(gb if hi_w == W else cv2.resize(gb, (int(gb.shape[1] * hi_w / W), int(gb.shape[0] * hi_w / W)), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
        if prev_f is None:
            owns.append(0.0)
            cams.append(0.0)
            cells_l.append(np.zeros(OWN_GRID[0] * OWN_GRID[1]))
        else:
            o, c, cl_ = own_motion(prev_f, gf, prev_hi, hi, LAST_SHIFT[0])
            owns.append(o)
            cams.append(c)
            cells_l.append(cl_ if cl_ is not None else np.full(OWN_GRID[0] * OWN_GRID[1], np.nan))
        prev_f, prev_hi = gf, hi
        e, al, cl = hp_bars(big[gsl_big], Hh)
        huds.append(cv2.resize(big[hy : hy + hh_, hx : hx + hw_], (HUD_W, HUD_H), interpolation=cv2.INTER_AREA))
        enemies.append(len(e))
        allies.append(len(al))
        closes.append(cl)
        if msl is not None:
            mk = red_mask(frame[msl])
            masks.append(mk)
            reds.append(float(mk.mean()))
        n += 1
        if n % 20 == 0:
            log_progress(5 + 75 * n / expected)
    proc.wait()
    if n == 0:
        raise RuntimeError("Aucune image décodée.")
    f = np.array(feats, float)
    hp_vals, hp_info = hp_series(huds)
    hp = np.array([np.nan if v is None else v for v in hp_vals], float) if hp_info.get("ok") else None
    return Series(f[:, 0], f[:, 1], f[:, 2], f[:, 3], np.array(motions), np.array(reds) if msl is not None else None, masks,
                  own_excess(np.array(cells_l, float)), np.array(cams, float), np.array(enemies), np.array(allies), np.array(closes, float), hp)


MM_FRAMES = 7          # images réparties dans la vidéo pour repérer la minimap
MM_WIDTH = 960         # résolution de travail (précision ~0,1 % de la largeur)
MM_MIN_CONF = 0.62     # persistance minimale du cadre (banc d'essai : vraies minimaps ≥ 0,65 ; mire de test 0,56)
MM_SQUARE_TOL = 0.03   # une minimap est carrée en pixels (banc : ≤ 2 % d'écart ; faux positif : 4,5 %)


def edge_persistence(frames: list[np.ndarray]) -> np.ndarray:
    """Part des images où chaque pixel est un bord : ~1 pour l'interface fixe (cadre de la minimap), faible pour le jeu qui bouge."""
    acc = None
    for f in frames:
        g = cv2.GaussianBlur(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (3, 3), 0)
        e = (cv2.Canny(g, 40, 120) > 0).astype(np.float32)
        e = cv2.dilate(e, np.ones((2, 2), np.uint8))  # tolère 1 px de compression
        acc = e if acc is None else acc + e
    return acc / max(1, len(frames))


def find_minimap(pers: np.ndarray) -> dict | None:
    """Plus forte persistance moyenne sur les 4 côtés d'un CARRÉ (en pixels) collé à un coin bas de l'image."""
    h, w = pers.shape
    row_cum = np.concatenate([np.zeros((h, 1), np.float32), np.cumsum(pers, axis=1)], axis=1)  # sommes par ligne
    col_cum = np.concatenate([np.zeros((1, w), np.float32), np.cumsum(pers, axis=0)], axis=0)  # sommes par colonne

    def hline(y, x0, x1):
        return (row_cum[y, x1] - row_cum[y, x0]) / max(1, x1 - x0)

    def vline(x, y0, y1):
        return (col_cum[y1, x] - col_cum[y0, x]) / max(1, y1 - y0)

    best = None
    for side in ("right", "left"):
        for s in range(int(h * 0.14), int(h * 0.46)):
            for mb in range(0, int(h * 0.05) + 1):
                y0 = h - mb - s
                if y0 < 0:
                    continue
                for mr in range(0, int(w * 0.03) + 1):
                    x0 = w - mr - s if side == "right" else mr
                    x1 = x0 + s - 1
                    y1 = y0 + s - 1
                    if x0 < 0 or x1 >= w:
                        continue
                    # côtés : on prend le meilleur de la ligne et de sa voisine intérieure (épaisseur du cadre)
                    top = max(hline(y0, x0, x1), hline(min(y0 + 1, h - 1), x0, x1))
                    bottom = max(hline(y1, x0, x1), hline(max(y1 - 1, 0), x0, x1))
                    left = max(vline(x0, y0, y1), vline(min(x0 + 1, w - 1), y0, y1))
                    right = max(vline(x1, y0, y1), vline(max(x1 - 1, 0), y0, y1))
                    score = (top + left + min(bottom, right) * 0.5 + max(bottom, right) * 0.5) / 3.0
                    score = min(score, 3 * min(top, left))  # le haut ET le côté intérieur doivent être nets
                    if best is None or score > best[0]:
                        best = (score, x0, y0, s)
    if best is None or best[0] < MM_MIN_CONF:
        return None
    score, x0, y0, s = best
    return {"x": x0 / w, "y": y0 / h, "w": s / w, "h": s / h, "confidence": round(float(score), 3)}


def detect_minimap(video: str, width: int, height: int, duration_s: float, ffmpeg: str) -> dict | None:
    """Zone de la minimap détectée automatiquement (None si aucun cadre net : à régler à la main)."""
    w = MM_WIDTH
    h = int(round(w * height / width / 2) * 2)
    frames = []
    for k in range(MM_FRAMES):
        t = duration_s * (0.08 + 0.84 * k / max(1, MM_FRAMES - 1))
        cmd = [ffmpeg, "-v", "error", "-nostdin", "-ss", f"{t:.2f}", "-i", video, "-frames:v", "1", "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
        try:
            raw = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=60).stdout
        except Exception:
            continue
        if len(raw) == w * h * 3:
            frames.append(np.frombuffer(raw, np.uint8).reshape(h, w, 3))
    if len(frames) < 3:
        return None
    # Recherche sur une image réduite de moitié (rapide), puis affinage au pixel autour du résultat.
    pers = edge_persistence(frames)
    small = cv2.resize(pers, (w // 2, h // 2), interpolation=cv2.INTER_AREA)
    coarse = find_minimap(small)
    if not coarse:
        return None
    fine = refine_minimap(pers, coarse)
    g = fine or coarse
    ratio = (g["w"] * w) / max(1e-6, g["h"] * h)
    if abs(ratio - 1) > MM_SQUARE_TOL:
        return None  # pas carré : grille ou élément d'interface, pas une minimap
    return g


def refine_minimap(pers: np.ndarray, g: dict) -> dict | None:
    """Affinage au pixel près, côté par côté : le cadre a deux bords (extérieur et intérieur) ; pour chaque côté, on prend
    le CENTRE du trait du cadre le plus à l'extérieur, dans un voisinage de ±8 px (comme une zone réglée à la main)."""
    h, w = pers.shape
    x0c, y0c, s = int(round(g["x"] * w)), int(round(g["y"] * h)), int(round(g["h"] * h))
    x1c, y1c = x0c + s - 1, y0c + s - 1
    span_x = (max(0, x0c + s // 8), min(w, x1c - s // 8))  # partie centrale des côtés (évite les coins arrondis)
    span_y = (max(0, y0c + s // 8), min(h, y1c - s // 8))

    def best_line(score, lo, hi, outward_low: bool):
        vals = [(k, score(k)) for k in range(max(0, lo), min(hi, (h if score is row else w) - 1) + 1)]
        if not vals:
            return None
        top = max(v for _, v in vals)
        # Groupes de lignes nettes contiguës (un bord du trait = un groupe), du plus extérieur au plus intérieur.
        strong = sorted((k for k, v in vals if v >= 0.35 * top), reverse=not outward_low)
        groups: list[list[int]] = []
        for k in strong:
            if groups and abs(k - groups[-1][-1]) <= 1:
                groups[-1].append(k)
            else:
                groups.append([k])
        centre = lambda grp: sum(grp) / len(grp)  # noqa: E731
        outer = centre(groups[0])
        # Le trait du cadre a un bord extérieur et un bord intérieur : on prend le milieu des deux.
        inner = next((centre(g) for g in groups[1:] if 2 <= abs(centre(g) - outer) <= 10), None)
        return int(round((outer + inner) / 2)) if inner is not None else int(round(outer))

    def row(y):
        return float(pers[y, span_x[0]:span_x[1]].mean()) if span_x[1] > span_x[0] else 0.0

    def col(x):
        return float(pers[span_y[0]:span_y[1], x].mean()) if span_y[1] > span_y[0] else 0.0

    top = best_line(row, y0c - 8, y0c + 8, True)
    bottom = best_line(row, y1c - 8, y1c + 8, False)
    left = best_line(col, x0c - 8, x0c + 8, True)
    right = best_line(col, x1c - 8, x1c + 8, False)
    if None in (top, bottom, left, right) or bottom <= top or right <= left:
        return None
    return {"x": left / w, "y": top / h, "w": (right - left + 1) / w, "h": (bottom - top + 1) / h, "confidence": g["confidence"]}


def contact_sheet(video: str, t_from: float, t_to: float, out_path: str, ffmpeg: str) -> bool:
    """Planche de 8 images entre t_from et t_to (contexte AVANT l'événement), horodatées en relatif."""
    tiles = []
    times = np.linspace(t_from, t_to, SHEET_FRAMES)
    for t in times:
        r = subprocess.run([ffmpeg, "-v", "error", "-nostdin", "-ss", f"{max(0, t):.2f}", "-i", video, "-frames:v", "1",
                            "-vf", "scale=320:-2", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, timeout=30)
        img = cv2.imdecode(np.frombuffer(r.stdout, np.uint8), cv2.IMREAD_COLOR) if r.stdout else None
        if img is None:
            return False
        d = t - t_to
        label = "evenement" if abs(d) < 0.05 else f"{d:.1f} s".replace(".", ",")
        cv2.rectangle(img, (0, 0), (92, 22), (10, 13, 20), -1)
        cv2.putText(img, label, (5, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
        tiles.append(img)
    hmin = min(t.shape[0] for t in tiles)
    tiles = [t[:hmin] for t in tiles]
    rows = [np.hstack(tiles[i : i + 4]) for i in range(0, len(tiles), 4)]
    return bool(cv2.imwrite(out_path, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 82]))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--width", type=int, required=True)
    ap.add_argument("--height", type=int, required=True)
    ap.add_argument("--duration-ms", type=int, required=True)
    ap.add_argument("--fps", type=float, default=2.0)
    ap.add_argument("--context-sec", type=float, default=10.0)
    ap.add_argument("--minimap", default="", help="x,y,w,h normalisés")
    ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--ffmpeg", default="ffmpeg")
    a = ap.parse_args()
    cv2.setNumThreads(a.threads)
    os.makedirs(a.out, exist_ok=True)

    minimap = tuple(float(v) for v in a.minimap.split(",")) if a.minimap else None
    duration_s = a.duration_ms / 1000
    log_progress(1)
    # Minimap détectée automatiquement (cadre fixe dans un coin bas) : utilisée si aucune zone n'a été réglée.
    minimap_guess = detect_minimap(a.video, a.width, a.height, duration_s, a.ffmpeg)
    minimap_source = "manual" if minimap else None
    if minimap is None and minimap_guess:
        minimap = (minimap_guess["x"], minimap_guess["y"], minimap_guess["w"], minimap_guess["h"])
        minimap_source = "auto"
    log_progress(2)
    s = sample_video(a.video, a.width, a.height, a.fps, minimap, duration_s, a.threads, a.ffmpeg)
    fps = a.fps
    ms = lambda i: int(round(i * 1000 / fps))  # noqa: E731
    ctx = max(1, int(round(a.context_sec * fps)))

    warnings: list[str] = []
    if minimap is None:
        warnings.append("Zone minimap non définie et non détectée automatiquement : signaux minimap non analysés.")
    greys, sat_base, w1, refs = detect_grey(s, fps, lambda a0, b0, r: measure_grey(a.video, a.width, a.height, fps, a0, b0, r, a.ffmpeg))
    warnings += w1
    greys, alive = drop_alive(greys, s.hp)
    motion_med = float(np.median(smooth(s.motion))) if len(s.motion) >= 3 else 0.0
    # Combats : mouvement propre (caméra retirée) + ennemis et alliés mêlés — un simple mouvement de caméra ne compte pas.
    acts, fight_info = detect_fights(s, fps, [(g["startIdx"] - ctx, g["endIdx"]) for g in greys])
    log_progress(82)

    events = []
    total = max(1, len(greys) + len(acts))
    for k, g in enumerate(greys):
        a0 = max(0, g["startIdx"] - ctx)
        pre = s.motion[a0 : g["startIdx"]]
        i0 = g["startIdx"]
        refined = refine_grey_start(a.video, a.width, a.height, (g["fineStartSec"] if g["fineStartSec"] is not None else i0 / fps), (float(refs.sat[i0]), float(refs.spread[i0]), float(refs.contrast[i0])), a.ffmpeg)
        coarse = int(round(g["fineStartSec"] * 1000)) if g["fineStartSec"] is not None else ms(i0)
        start_ms = int(round(refined * 1000)) if refined is not None and abs(refined * 1000 - coarse) <= 1200 else coarse
        ev = {
            "type": "grey_screen",
            "startMs": start_ms,
            "endMs": ms(g["endIdx"] + 1),
            "confidence": g["confidence"],
            "metrics": {"saturationRatio": g["saturationRatio"], "durationSec": g["durationSec"], "colourDepth": g["depth"], "sharpOnset": 1 if g["sharpOnset"] else 0},
            "context": {
                "fromMs": ms(a0),
                "toMs": ms(g["startIdx"]),
                "motionMean": round(float(pre.mean()), 2) if len(pre) else None,
                "motionRatioToMedian": round(float(pre.mean()) / max(motion_med, 1e-6), 2) if len(pre) else None,
                "minimap": None,
            },
            "sheet": None,
        }
        if s.red is not None:
            r = minimap_rise(s.red, s.masks, g["startIdx"], ctx)
            if r:
                r["peakMs"] = ms(r.pop("peakIdx"))
                ev["context"]["minimap"] = r
        sheet = os.path.join(a.out, f"sheet_{k}.jpg")
        if contact_sheet(a.video, ev["context"]["fromMs"] / 1000, ev["startMs"] / 1000, sheet, a.ffmpeg):
            ev["sheet"] = os.path.basename(sheet)
        events.append(ev)
        log_progress(82 + 16 * (k + 1) / total)
    for k, e in enumerate(acts):
        ev = {
            "type": "high_activity",
            "startMs": ms(e["startIdx"]),
            "endMs": ms(e["endIdx"] + 1),
            "confidence": e["confidence"],
            "metrics": {"fight": 1, "ratioToMedian": e["ratioToMedian"], "enemiesMax": e["enemiesMax"], "alliesMax": e["alliesMax"],
                        "engagedShare": e["engagedShare"], "strongShare": e["strongShare"], "cameraSpeed": e["cameraSpeed"],
                        "blindShare": e["blindShare"], "hitShare": e["hitShare"]},
            "context": {"fromMs": ms(max(0, e["startIdx"] - ctx)), "toMs": ms(e["startIdx"]), "minimap": None},
            "sheet": None,
        }
        sheet = os.path.join(a.out, f"act_{k}.jpg")
        if contact_sheet(a.video, ev["context"]["fromMs"] / 1000, ev["startMs"] / 1000, sheet, a.ffmpeg):
            ev["sheet"] = os.path.basename(sheet)
        events.append(ev)
        log_progress(82 + 16 * (len(greys) + k + 1) / total)

    events.sort(key=lambda e: e["startMs"])
    json.dump({
        "version": VERSION,
        "sampling": {"fps": fps, "frames": int(len(s.sat)), "width": SAMPLE_WIDTH},
        "baselines": {"saturation": round(sat_base, 2), "motionMedian": round(motion_med, 3), "minimap": minimap is not None,
                      "ownMotionMedian": fight_info["ownMedian"], "hpBarsSeen": fight_info["barsSeen"],
                      "hudHp": s.hp is not None, "greyWhileAlive": alive, "cameraCuts": fight_info["cameraCuts"]},
        "minimapGuess": minimap_guess,
        "minimapSource": minimap_source,
        "events": events,
        "warnings": warnings,
    }, sys.stdout)
    log_progress(100)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # message lisible pour le worker
        print(f"ERROR {type(e).__name__}: {e}", file=sys.stderr)
        sys.exit(2)
