#!/usr/bin/env python3
"""Contrôle qualité d'une vidéo, d'une image ou d'un dossier d'images.

    python controle.py film.mp4 [planche.png]

Affiche les mesures et enregistre une planche où les zones cachées par TikTok sont voilées.
Les mesures signalent des endroits à regarder ; elles ne jugent pas la beauté. Dépend de numpy, pillow et ffmpeg.
"""
import glob
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw

SMALL = 270  # largeur d'analyse
SAFE = (120 / 1080, 240 / 1920, 120 / 1080, 660 / 1920)  # gauche, haut, droite, bas


def run(*cmd):
    return subprocess.run(cmd, capture_output=True, text=True, check=True)


def load(src, tmp):
    """Images réduites (flottants 0-1) et description du fichier."""
    info = {}
    if os.path.isdir(src):
        files = sorted(glob.glob(f"{src}/*.png") + glob.glob(f"{src}/*.jpg"))
    elif src.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
        files = [src]
    else:
        info = json.loads(run("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", src).stdout)
        run("ffmpeg", "-v", "error", "-i", src, "-vf", f"scale={SMALL}:-2", "-fps_mode", "passthrough", f"{tmp}/%06d.png")
        files = sorted(glob.glob(f"{tmp}/*.png"))
    if not files:
        sys.exit(f"Aucune image dans {src}")
    frames = []
    for f in files:
        im = Image.open(f)
        size = im.size
        im = im.convert("RGB")
        im = im.resize((SMALL, max(1, round(SMALL * im.height / im.width))), Image.BOX)
        frames.append(np.asarray(im, np.float32) / 255)
    return np.stack(frames), info, size


def audio(src):
    err = run("ffmpeg", "-hide_banner", "-nostats", "-i", src, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-").stderr
    tail = err[err.rfind("Summary:"):]
    return float(re.search(r"I:\s+(\S+) LUFS", tail)[1]), float(re.search(r"Peak:\s+(\S+) dBFS", tail)[1])


def sheet(frames, out):
    n = len(frames)
    pick = [round(i * (n - 1) / 11) for i in range(12)] if n > 12 else range(n)
    h, w = frames.shape[1:3]
    cols = min(6, len(pick))
    rows = -(-len(pick) // cols)
    page = Image.new("RGB", (cols * (w + 8), rows * (h + 24)), "#222")
    for k, i in enumerate(pick):
        im = Image.fromarray((frames[i] * 255).round().astype(np.uint8))
        if h > w:
            veil = Image.new("L", im.size, 110)
            ImageDraw.Draw(veil).rectangle((w * SAFE[0], h * SAFE[1], w * (1 - SAFE[2]), h * (1 - SAFE[3])), fill=0)
            im.paste((200, 30, 60), mask=veil)
        x, y = k % cols * (w + 8), k // cols * (h + 24)
        page.paste(im, (x, y + 18))
        ImageDraw.Draw(page).text((x + 4, y + 3), f"image {i + 1}", fill="white")
    page.save(out)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.splitext(src.rstrip("/"))[0] + "-controle.png"
    with tempfile.TemporaryDirectory() as tmp:
        frames, info, size = load(src, tmp)
    notes = []
    video = next((s for s in info.get("streams", []) if s["codec_type"] == "video"), None)
    if video:
        size = (video["width"], video["height"])
        print(f"Fichier : {size[0]}×{size[1]}, {video['r_frame_rate']} i/s, {float(info['format']['duration']):.2f} s, "
              f"{int(info['format']['bit_rate']) / 1e6:.1f} Mbit/s, {video['codec_name']} {video.get('pix_fmt')}")
    else:
        print(f"Images : {len(frames)}, {size[0]}×{size[1]}")
    if size[0] * 16 != size[1] * 9:
        notes.append("le format n'est pas 9:16")
    elif size[0] < 1080:
        notes.append("définition sous 1080×1920")

    luma = frames @ np.array([.2126, .7152, .0722], np.float32)
    black, white = (luma < .02).mean((1, 2)), (luma > .98).mean((1, 2))
    p5, p50, p95 = np.percentile(luma, (5, 50, 95))
    print(f"Lumière (0-1) : ombres {p5:.2f}, milieu {p50:.2f}, hautes {p95:.2f}")
    print(f"Noirs bouchés : {black.mean():.1%} en moyenne, {black.max():.1%} au pire (image {black.argmax() + 1})")
    print(f"Blancs brûlés : {white.mean():.1%} en moyenne, {white.max():.1%} au pire (image {white.argmax() + 1})")
    dark = (luma < .1).mean((1, 2))
    print(f"Zones très sombres : {dark.mean():.0%} de l'image en moyenne")
    if dark.max() > .4:
        notes.append("grande zone très sombre : lisible sur un téléphone en plein jour ?")
    h, w = luma.shape[1:]
    if h > w:
        bands = [luma[:, h * k // 3:h * (k + 1) // 3].mean((1, 2)) for k in range(3)]
        print("Lumière par tiers : haut {:.2f}, milieu {:.2f}, bas {:.2f}".format(*(b.mean() for b in bands)))
        brighter = bands[0] > bands[1] * 1.3
        if brighter.any():
            notes.append(f"le haut de l'image est plus clair que le milieu ({brighter.mean():.0%} des images) : le fond vole-t-il l'attention ?")
    if black.max() > .25:
        notes.append("beaucoup de noir sans détail : vérifier que c'est voulu")
    if white.max() > .03:
        notes.append("hautes lumières brûlées")
    if p95 - p5 < .35:
        notes.append("image peu contrastée")

    if len(frames) > 2:
        still = np.abs(np.diff(luma, axis=0)).mean((1, 2)) < 1e-4
        mean = luma.mean((1, 2))
        jump = np.abs(mean[1:-1] - (mean[:-2] + mean[2:]) / 2)
        worst = np.argsort(jump)[::-1][:3]
        print(f"Images figées : {still.sum()} sur {len(frames)}")
        print("Plus forts sauts de lumière : " + ", ".join(f"image {i + 2} ({jump[i]:.3f})" for i in worst))
        if still.any():
            notes.append(f"image figée après l'image {int(still.argmax()) + 1}")
        if jump.max() > .01:
            notes.append(f"saut de lumière à l'image {int(worst[0]) + 2} : coupe voulue ou scintillement ?")

    if video:
        if any(s["codec_type"] == "audio" for s in info["streams"]):
            lufs, peak = audio(src)
            print(f"Son : {lufs:.1f} LUFS, crête {peak:.1f} dBTP")
            if abs(lufs + 14) > 1.5:
                notes.append("volume loin de −14 LUFS")
            if peak > -1:
                notes.append("crête au-dessus de −1 dBTP")
        else:
            notes.append("aucun son")
    sheet(frames, out)
    print(f"Planche : {out}")
    print("À regarder :\n" + "\n".join(f"  - {n}" for n in notes) if notes else "Aucune alerte mesurée. Regarder quand même.")


if __name__ == "__main__":
    main()
