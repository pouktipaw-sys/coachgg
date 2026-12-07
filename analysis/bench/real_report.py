"""Rapport d'analyse de vraies vidéos, léger, à partager pour calibrer la détection (sans envoyer les vidéos).

    python analysis/bench/real_report.py <dossier de vidéos> [--fps 2]

Pour chaque vidéo du dossier, écrit dans <dossier>/rapport/<nom>/ :
  • report.json   : écrans grisés détectés (début, fin, durée, profondeur, confiance), alertes,
                    et la courbe des couleurs seconde par seconde (pour repérer les morts manquées) ;
  • timeline.png  : la courbe « couleurs restantes » sur toute la vidéo, détections en rouge ;
  • mort_k.jpg    : planche de 8 images de -6 s à +2 s autour de chaque détection ;
  • doute_k.jpg   : même planche pour les creux NON détectés (couleurs < 60 %), pour vérifier ;
  • combat_k.jpg  : planche autour de chaque combat détecté (mouvement propre caméra retirée + champions au contact) ;
  • camera_k.jpg  : les moments où la caméra bouge le plus SANS combat détecté (vérifier qu'aucun combat n'est manqué).
Puis <dossier>/rapport.zip avec le tout (quelques Mo). Les vidéos ne sont jamais copiées.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time

import cv2
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import analyze as A  # noqa: E402

A.log_progress = lambda p: None  # pas de lignes « PROGRESS » : une ligne par vidéo suffit

VIDEO_EXT = (".mp4", ".mkv", ".mov", ".webm", ".avi")
DOUBT = 0.6
MAX_DOUBTS = 12
MAX_CAMERA = 6


def probe(path: str, ffprobe: str):
    out = subprocess.run([ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:format=duration", "-of", "json", path],
                         capture_output=True, text=True).stdout
    j = json.loads(out)
    s = j["streams"][0]
    num, den = (s.get("r_frame_rate") or "0/1").split("/")
    return int(s["width"]), int(s["height"]), float(j["format"]["duration"]), round(float(num) / max(1.0, float(den)), 2)


def sheet(video: str, t_center: float, out: str, ffmpeg: str) -> bool:
    """8 images de t-6 s à t+2 s, horodatées en temps de vidéo."""
    tiles = []
    for t in np.linspace(t_center - 6, t_center + 2, 8):
        r = subprocess.run([ffmpeg, "-v", "error", "-nostdin", "-ss", f"{max(0.0, t):.2f}", "-i", video, "-frames:v", "1",
                            "-vf", "scale=400:-2", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, timeout=60)
        img = cv2.imdecode(np.frombuffer(r.stdout, np.uint8), cv2.IMREAD_COLOR) if r.stdout else None
        if img is None:
            continue
        m, s = divmod(max(0.0, t), 60)
        cv2.rectangle(img, (0, 0), (120, 22), (10, 13, 20), -1)
        cv2.putText(img, f"{int(m):02d}:{s:05.2f}", (5, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
        tiles.append(img)
    if len(tiles) < 4:
        return False
    h = min(t.shape[0] for t in tiles)
    w = min(t.shape[1] for t in tiles)
    tiles = [t[:h, :w] for t in tiles] + [np.zeros((h, w, 3), np.uint8)] * (8 - len(tiles))
    grid = np.vstack([np.hstack(tiles[0:4]), np.hstack(tiles[4:8])])
    return bool(cv2.imwrite(out, grid, [cv2.IMWRITE_JPEG_QUALITY, 72]))


def timeline_png(score: np.ndarray, fps: float, greys: list[dict], out: str) -> None:
    W, H, pad = 1800, 300, 40
    img = np.full((H, W, 3), 18, np.uint8)
    n = len(score)
    x = lambda i: int(pad + (W - 2 * pad) * i / max(1, n - 1))  # noqa: E731
    y = lambda v: int(H - pad - (H - 2 * pad) * min(1.3, max(0.0, v)) / 1.3)  # noqa: E731
    for g in greys:
        cv2.rectangle(img, (x(g["startIdx"]), pad), (x(g["endIdx"]), H - pad), (40, 40, 140), -1)
    for v, c in ((1.0, (70, 70, 70)), (A.GREY_EXTEND_RATIO, (60, 110, 160)), (A.GREY_RATIO, (60, 60, 200))):
        cv2.line(img, (pad, y(v)), (W - pad, y(v)), c, 1)
    pts = np.array([[x(i), y(0 if not np.isfinite(v) else v)] for i, v in enumerate(score)], np.int32)
    cv2.polylines(img, [pts], False, (120, 220, 120), 1, cv2.LINE_AA)
    total = n / fps
    step = 60 if total > 600 else 10
    for t in range(0, int(total) + 1, step):
        xx = x(t * fps)
        cv2.line(img, (xx, H - pad), (xx, H - pad + 5), (160, 160, 160), 1)
        cv2.putText(img, f"{t // 60}:{t % 60:02d}", (xx - 14, H - pad + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.35, (160, 160, 160), 1, cv2.LINE_AA)
    cv2.putText(img, "couleurs restantes (1 = normal) ; rouge = mort detectee ; lignes : 45 % et 35 %", (pad, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (220, 220, 220), 1, cv2.LINE_AA)
    cv2.imwrite(out, img)


def per_second(x: np.ndarray, fps: float, fn=np.nanmin) -> list:
    k = max(1, int(round(fps)))
    out = []
    for i in range(0, len(x), k):
        w = x[i : i + k]
        w = w[np.isfinite(w)]
        out.append(round(float(fn(w)), 3) if len(w) else None)
    return out


def one(video: str, out_dir: str, fps: float, ffmpeg: str, ffprobe: str) -> dict:
    t0 = time.time()
    w, h, dur, vfps = probe(video, ffprobe)
    s = A.sample_video(video, w, h, fps, None, dur, 2, ffmpeg)
    greys, sat_base, warnings, refs = A.detect_grey(s, fps, lambda a, b, r: A.measure_grey(video, w, h, fps, a, b, r, ffmpeg))
    raw_greys = greys
    greys, _ = A.drop_alive(greys, s.hp)
    score = A.colour_score(s.sat, s.spread, refs.sat, refs.spread)
    tex = s.contrast / np.maximum(refs.contrast, 1e-6)
    events = []
    for k, g in enumerate(greys):
        i0 = g["startIdx"]
        ref = A.refine_grey_start(video, w, h, g["fineStartSec"] if g["fineStartSec"] is not None else i0 / fps, (float(refs.sat[i0]), float(refs.spread[i0]), float(refs.contrast[i0])), ffmpeg)
        coarse = g["fineStartSec"] if g["fineStartSec"] is not None else i0 / fps
        start = ref if ref is not None and abs(ref - coarse) <= 1.2 else coarse
        ev = {"debutSec": round(start, 2), "finSec": round((g["endIdx"] + 1) / fps, 2), "dureeSec": g["durationSec"], "profondeur": g["depth"],
              "couleursMoyennes": g["saturationRatio"], "chuteNette": g["sharpOnset"], "confiance": g["confidence"]}
        if sheet(video, start, os.path.join(out_dir, f"mort_{k}.jpg"), ffmpeg):
            ev["planche"] = f"mort_{k}.jpg"
        events.append(ev)
    # Creux non détectés : minimums locaux sous 60 %, hors détections, au moins 0,5 s.
    covered = np.zeros(len(score), bool)
    for g in raw_greys:
        covered[max(0, g["startIdx"] - int(3 * fps)) : g["endIdx"] + int(3 * fps)] = True
    dips = []
    for a, b in A.segments((np.nan_to_num(score, nan=1.0) < DOUBT) & ~covered, 1):
        seg = score[a : b + 1]
        dips.append({"debutSec": round(a / fps, 1), "finSec": round((b + 1) / fps, 1), "min": round(float(np.nanmin(seg)), 3),
                     "relief": round(float(np.nanmedian(tex[a : b + 1])), 2), "luminosite": round(float(np.median(s.luma[a : b + 1])), 1)})
    dips.sort(key=lambda d: d["min"])
    for k, d in enumerate(dips[:MAX_DOUBTS]):
        if sheet(video, d["debutSec"], os.path.join(out_dir, f"doute_{k}.jpg"), ffmpeg):
            d["planche"] = f"doute_{k}.jpg"
    # Combats : détectés, et contrôle inverse (caméra rapide sans combat détecté).
    fights, finfo = A.detect_fights(s, fps, [(g["startIdx"] - int(10 * fps), g["endIdx"]) for g in greys])
    combats = []
    for k, f in enumerate(fights):
        c = {"debutSec": round(f["startIdx"] / fps, 1), "finSec": round((f["endIdx"] + 1) / fps, 1), "confiance": f["confidence"],
             "mouvementPropre": f["ratioToMedian"], "ennemisMax": f["enemiesMax"], "alliesMax": f["alliesMax"],
             "contact": f["engagedShare"], "vitesseCamera": f["cameraSpeed"]}
        if sheet(video, c["debutSec"] + 4, os.path.join(out_dir, f"combat_{k}.jpg"), ffmpeg):
            c["planche"] = f"combat_{k}.jpg"
        combats.append(c)
    cam = np.nan_to_num(s.cam, nan=0.0)
    busy = np.zeros(len(cam), bool)
    for f in fights:
        busy[max(0, f["startIdx"] - int(4 * fps)) : f["endIdx"] + int(4 * fps)] = True
    cams = []
    for i in np.argsort(-cam):
        if len(cams) >= MAX_CAMERA or cam[i] < 0.02:
            break
        if busy[i]:
            continue
        busy[max(0, i - int(8 * fps)) : i + int(8 * fps)] = True
        c = {"sec": round(i / fps, 1), "vitesseCamera": round(float(cam[i]), 3), "mouvementPropre": None if not np.isfinite(s.own[i]) else round(float(s.own[i]), 4),
             "ennemis": int(s.enemies[i]), "allies": int(s.allies[i])}
        if sheet(video, c["sec"] + 4, os.path.join(out_dir, f"camera_{len(cams)}.jpg"), ffmpeg):
            c["planche"] = f"camera_{len(cams)}.jpg"
        cams.append(c)
    timeline_png(score, fps, greys, os.path.join(out_dir, "timeline.png"))
    rep = {
        "version": A.VERSION, "video": os.path.basename(video), "largeur": w, "hauteur": h, "dureeSec": round(dur, 1), "imagesParSec": vfps,
        "analyseImagesParSec": fps, "tempsAnalyseSec": round(time.time() - t0, 1), "alertes": warnings,
        "morts": events, "creuxNonDetectes": dips,
        "grisEnVie": [{"debutSec": round(g["startIdx"] / fps, 1), "finSec": round((g["endIdx"] + 1) / fps, 1)} for g in raw_greys if g not in greys],
        "vieInterface": s.hp is not None,
        "combats": combats, "cameraRapideSansCombat": cams, "combatsInfo": finfo,
        "parSeconde": {
            "couleursMin": per_second(score, fps),
            "saturation": per_second(s.sat / np.maximum(refs.sat, 1e-6), fps, np.nanmedian),
            "dispersion": per_second(s.spread / np.maximum(refs.spread, 1e-9), fps, np.nanmedian),
            "relief": per_second(tex, fps, np.nanmedian),
            "luminosite": per_second(s.luma, fps, np.nanmedian),
            "mouvementPropre": per_second(s.own, fps, np.nanmax),
            "vitesseCamera": per_second(s.cam, fps, np.nanmax),
            "ennemis": per_second(s.enemies.astype(float), fps, np.nanmax),
            "allies": per_second(s.allies.astype(float), fps, np.nanmax),
        },
    }
    with open(os.path.join(out_dir, "report.json"), "w", encoding="utf-8") as f:
        json.dump(rep, f, ensure_ascii=False)
    return rep


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    folder = sys.argv[1]
    fps = float(sys.argv[sys.argv.index("--fps") + 1]) if "--fps" in sys.argv else 2.0
    ffmpeg = shutil.which("ffmpeg") or "ffmpeg"
    ffprobe = shutil.which("ffprobe") or "ffprobe"
    root = os.path.join(folder, "rapport")
    os.makedirs(root, exist_ok=True)
    videos = sorted(f for f in os.listdir(folder) if f.lower().endswith(VIDEO_EXT))
    if not videos:
        print("Aucune vidéo dans", folder)
        return 1
    for name in videos:
        out_dir = os.path.join(root, os.path.splitext(name)[0])
        os.makedirs(out_dir, exist_ok=True)
        print(f"→ {name} …", flush=True)
        try:
            rep = one(os.path.join(folder, name), out_dir, fps, ffmpeg, ffprobe)
            print(f"  {len(rep['morts'])} mort(s), {len(rep['combats'])} combat(s) détecté(s), {len(rep['creuxNonDetectes'])} creux à vérifier, {rep['tempsAnalyseSec']} s", flush=True)
        except Exception as e:  # une vidéo illisible ne bloque pas les autres
            print(f"  ÉCHEC : {type(e).__name__}: {e}", flush=True)
            with open(os.path.join(out_dir, "erreur.txt"), "w", encoding="utf-8") as f:
                f.write(f"{type(e).__name__}: {e}")
    zip_path = shutil.make_archive(os.path.join(folder, "rapport"), "zip", root)
    print(f"\nRapport prêt : {zip_path} ({os.path.getsize(zip_path) / 1e6:.1f} Mo) — c'est ce fichier à envoyer (pas les vidéos).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
