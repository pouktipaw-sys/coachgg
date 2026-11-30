"""Cartes animées de la récap (intro, chapitre, bilan) aux couleurs de CoachGG — motion design.

Chaque carte est composée d'éléments pré-dessinés (« sprites ») qui entrent l'un après l'autre (montée + fondu,
balayage, remplissage), sur un fond sombre avec halos violet / cyan et grille légère, comme le site.
Polices de la marque auto-hébergées (node_modules/@fontsource : Chakra Petch pour les titres, Inter pour le texte),
repli sur DejaVu si elles sont absentes. Rendu image par image (30 i/s), fondu d'entrée et de sortie.
"""
from __future__ import annotations

import math
import os
import re
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
FS = os.path.join(ROOT, "node_modules", "@fontsource")
FSV = os.path.join(ROOT, "node_modules", "@fontsource-variable")

BG = (8, 8, 18)
SURFACE = (20, 20, 38)
BORDER = (52, 50, 84)
TEXT = (240, 240, 250)
MUTED = (150, 156, 180)
VIOLET = (146, 46, 255)
MAGENTA = (211, 74, 255)
CYAN = (89, 213, 255)
GOLD = (251, 191, 36)
GREEN = (52, 211, 153)
RED = (248, 113, 113)

_fonts: dict = {}
_SAFE = {"≈": "~", "→": "›", "←": "‹", "⇒": "›", "✓": "·", "≥": ">=", "≤": "<="}


def safe(text: str) -> str:
    """Caractères absents des polices de la marque remplacés (évite les carrés vides)."""
    return "".join(_SAFE.get(c, c) for c in text or "")


def fnt(size: int, kind: str = "body", weight: int = 400):
    key = (size, kind, weight)
    if key in _fonts:
        return _fonts[key]
    f = None
    try:
        if kind == "display":
            w = 700 if weight >= 650 else 600 if weight >= 550 else 500
            p = os.path.join(FS, "chakra-petch", "files", f"chakra-petch-latin-{w}-normal.woff")
            f = ImageFont.truetype(p, size)
        else:
            # Inter variable : seule la graisse par défaut (400) garde des espacements exacts dans Pillow ;
            # le gras passe par Chakra Petch (kind="display").
            f = ImageFont.truetype(os.path.join(FSV, "inter", "files", "inter-latin-wght-normal.woff2"), size)
    except Exception:
        dv = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if weight >= 600 or kind == "display" else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
        f = ImageFont.truetype(dv, size) if os.path.exists(dv) else ImageFont.load_default()
    _fonts[key] = f
    return f


def ease_out(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return 1 - (1 - x) ** 3


# ───────────────────────────── fond ─────────────────────────────

def background(w: int, h: int, accent=VIOLET) -> Image.Image:
    """Fond sombre, deux halos (couleur d'accent en haut à gauche, cyan en bas à droite), grille légère, vignette."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    img = np.zeros((h, w, 3), np.float32) + np.array(BG, np.float32)

    def glow(cx, cy, r, col, k):
        d = np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * r * r)))[..., None]
        return d * np.array(col, np.float32) * k

    img += glow(w * 0.12, h * 0.05, w * 0.32, accent, 0.30)
    img += glow(w * 0.92, h * 0.98, w * 0.30, CYAN, 0.16)
    step = max(24, w // 32)
    grid = ((xx % step) < 1) | ((yy % step) < 1)
    img[grid] += 6
    vig = 1 - 0.35 * (((xx / w - 0.5) ** 2 + (yy / h - 0.5) ** 2) * 2)
    img *= vig[..., None]
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), "RGB")


# ───────────────────────────── sprites ─────────────────────────────

class Sprite:
    def __init__(self, img: Image.Image, x: float, y: float, t_in: float, fx: str = "rise", dur: float = 0.45):
        self.img, self.x, self.y, self.t_in, self.fx, self.dur = img, x, y, t_in, fx, dur


def text_sprite(text: str, f, color, max_w: int | None = None, line_h: float = 1.25, tracking: int = 0) -> Image.Image:
    text = safe(text)
    lines = wrap_lines(text, f, max_w) if max_w else [text]
    asc, desc = f.getmetrics()
    lh = int((asc + desc) * line_h)
    w = int(max(width_of(l, f, tracking) for l in lines)) + 4 if lines else 1
    img = Image.new("RGBA", (max(1, w), max(1, lh * len(lines))), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, l in enumerate(lines):
        if tracking:
            x = 0
            for ch in l:
                d.text((x, i * lh), ch, font=f, fill=color + (255,))
                x += d.textlength(ch, font=f) + tracking
        else:
            d.text((0, i * lh), l, font=f, fill=color + (255,))
    return img


def width_of(s: str, f, tracking: int = 0) -> float:
    d = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    return d.textlength(s, font=f) + tracking * max(0, len(s) - 1)


def wrap_lines(text: str, f, max_w: int) -> list[str]:
    words, lines, cur = text.split(), [], ""
    for w_ in words:
        t = f"{cur} {w_}".strip()
        if width_of(t, f) <= max_w or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w_
    if cur:
        lines.append(cur)
    return lines


def panel(w: int, h: int, edge=None, fill=SURFACE, radius: int = 12, glow_col=None) -> Image.Image:
    pad = 14 if glow_col else 0
    img = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
    if glow_col:
        g = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(g).rounded_rectangle([pad, pad, pad + w, pad + h], radius=radius, fill=glow_col + (110,))
        img = Image.alpha_composite(img, g.filter(ImageFilter.GaussianBlur(10)))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([pad, pad, pad + w - 1, pad + h - 1], radius=radius, fill=fill + (235,), outline=BORDER + (255,), width=1)
    if edge:
        d.rounded_rectangle([pad, pad, pad + 5, pad + h - 1], radius=3, fill=edge + (255,))
    return img


def pill(text: str, f, bg, fg=BG, padx: int = 12, pady: int = 6) -> Image.Image:
    text = safe(text)
    tw = int(width_of(text, f))
    asc, desc = f.getmetrics()
    img = Image.new("RGBA", (tw + 2 * padx, asc + desc + 2 * pady), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, img.width - 1, img.height - 1], radius=img.height // 2, fill=bg + (255,))
    d.text((padx, pady), text, font=f, fill=fg + (255,))
    return img


def glow_text(text: str, f, color, blur: int = 14) -> Image.Image:
    t = text_sprite(text, f, color)
    pad = blur * 2
    img = Image.new("RGBA", (t.width + 2 * pad, t.height + 2 * pad), (0, 0, 0, 0))
    halo = Image.new("RGBA", img.size, (0, 0, 0, 0))
    halo.paste(t, (pad, pad), t)
    halo = halo.filter(ImageFilter.GaussianBlur(blur))
    img = Image.alpha_composite(img, halo)
    img = Image.alpha_composite(img, halo)
    white = text_sprite(text, f, TEXT)
    img.paste(white, (pad, pad), white)
    return img


def brand(s: float) -> Image.Image:
    """Logo : hexagone dégradé + « COACHGG »."""
    f = fnt(int(20 * s), "display", 700)
    r = int(13 * s)
    tw = int(width_of("COACHGG", f, 2))
    img = Image.new("RGBA", (2 * r + 10 + tw, 2 * r + 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    hexa = [(r + r * math.cos(math.radians(60 * k + 30)), r + 1 + r * math.sin(math.radians(60 * k + 30))) for k in range(6)]
    d.polygon(hexa, fill=VIOLET + (255,), outline=MAGENTA + (255,))
    d.polygon([(r - r * 0.35, r + 1 - r * 0.4), (r + r * 0.45, r + 1), (r - r * 0.35, r + 1 + r * 0.4)], fill=TEXT + (255,))
    t = text_sprite("COACHGG", f, TEXT, tracking=2)
    img.paste(t, (2 * r + 10, (img.height - t.height) // 2 - 1), t)
    return img


# ───────────────────────────── cartes ─────────────────────────────

ROW_RE = re.compile(r"^(?:(\d+)\.\s+)?(\d{1,2}:\d{2})\s+—\s+(.*)$")


def intro_sprites(spec: dict, W: int, H: int, s: float) -> list[Sprite]:
    out: list[Sprite] = []
    m = int(64 * s)
    out.append(Sprite(brand(s), m, int(30 * s), 0.0, "fade"))
    eyebrow = pill("RÉCAP DE LA PARTIE" if spec.get("kind") != "report" else "BILAN", fnt(int(13 * s), "display", 700), CYAN)
    out.append(Sprite(eyebrow, W - m - eyebrow.width, int(30 * s), 0.05, "fade"))
    y = int(96 * s)
    title = text_sprite(spec.get("title", ""), fnt(int(44 * s), "display", 700), TEXT, W - 2 * m)
    out.append(Sprite(title, m, y, 0.12))
    y += title.height + int(4 * s)
    if spec.get("subtitle"):
        sub = text_sprite(spec["subtitle"], fnt(int(19 * s), "body", 400), MUTED, W - 2 * m)
        out.append(Sprite(sub, m, y, 0.25))
        y += sub.height + int(20 * s)
    t = 0.4
    stats = spec.get("stats") or []
    if stats:
        n = len(stats)
        gap = int(14 * s)
        tw = min(int(220 * s), (W - 2 * m - gap * (n - 1)) // n)
        th = int(88 * s)
        for i, st in enumerate(stats):
            tile = panel(tw, th, edge=tuple(st.get("color", VIOLET)))
            d = ImageDraw.Draw(tile)
            d.text((int(18 * s), int(14 * s)), safe(st["label"]).upper(), font=fnt(int(12 * s), "display", 600), fill=MUTED + (255,))
            vf = fnt(int(32 * s), "display", 700)
            val = safe(str(st["value"]))
            while width_of(val, vf) > tw - 30 * s and vf.size > 14:
                vf = fnt(vf.size - 2, "display", 700)
            d.text((int(18 * s), int(36 * s)), val, font=vf, fill=tuple(st.get("color", TEXT)) + (255,))
            out.append(Sprite(tile, m + i * (tw + gap), y, t + 0.08 * i, "pop"))
        y += th + int(24 * s)
        t += 0.08 * n + 0.15
    for sec in spec.get("sections", []):
        if y > H - 90 * s:
            break
        col = tuple(sec.get("color", (196, 139, 255)))
        lab = text_sprite(sec.get("label", "").upper(), fnt(int(14 * s), "display", 700), col, tracking=1)
        out.append(Sprite(lab, m, y, t, "fade"))
        y += lab.height + int(8 * s)
        t += 0.06
        for item in sec.get("lines", []):
            if y > H - 80 * s:
                break
            mm = ROW_RE.match(item)
            bf = fnt(int(18 * s), "body", 400)
            row_w = W - 2 * m
            text_x = int(22 * s)
            badge = None
            if mm:
                num, tm, rest = mm.groups()
                badge = pill(tm, fnt(int(14 * s), "display", 700), col, BG, padx=int(9 * s), pady=int(3 * s))
                text_x = int(22 * s) + badge.width + int(12 * s) + (int(30 * s) if num else 0)
                txt = rest
            else:
                num, txt = None, item
            lines = wrap_lines(safe(txt), bf, row_w - text_x - int(18 * s))[:2]
            asc, desc = bf.getmetrics()
            lh = asc + desc + int(4 * s)
            rh = max(int(40 * s), lh * len(lines) + int(14 * s))
            row = panel(row_w, rh, edge=col)
            d = ImageDraw.Draw(row)
            cx = int(22 * s)
            if num:
                r_ = int(12 * s)
                d.ellipse([cx, rh // 2 - r_, cx + 2 * r_, rh // 2 + r_], outline=col + (255,), width=2)
                nf = fnt(int(14 * s), "display", 700)
                d.text((cx + r_ - width_of(num, nf) / 2, rh // 2 - r_ + int(3 * s)), num, font=nf, fill=TEXT + (255,))
                cx += int(30 * s)
            if badge:
                row.paste(badge, (cx, (rh - badge.height) // 2), badge)
            for k, l in enumerate(lines):
                d.text((text_x, (rh - lh * len(lines)) // 2 + k * lh), l, font=bf, fill=TEXT + (255,))
            out.append(Sprite(row, m, y, t))
            y += rh + int(8 * s)
            t += 0.07
        y += int(10 * s)
    return out


def chapter_sprites(spec: dict, W: int, H: int, s: float) -> list[Sprite]:
    col = tuple(spec.get("color", GOLD))
    out = [Sprite(brand(s), int(64 * s), int(30 * s), 0.0, "fade")]
    title = spec.get("title", "")  # « Moment 2/5 » ou « Moments 2–3/5 »
    mt = re.match(r"^(Moments?)\s+(.*)$", title)
    eyebrow, number = (mt.group(1).upper(), mt.group(2)) if mt else ("", title)
    cy = int(H * 0.40)
    if eyebrow:
        e = text_sprite(eyebrow, fnt(int(22 * s), "display", 700), CYAN, tracking=6)
        out.append(Sprite(e, (W - e.width) / 2, cy - int(150 * s), 0.05, "fade"))
    big = glow_text(number, fnt(int(120 * s), "display", 700), col, blur=int(16 * s))
    out.append(Sprite(big, (W - big.width) / 2, cy - int(130 * s), 0.1, "pop", 0.5))
    kind = pill(spec.get("subtitle", "").upper(), fnt(int(15 * s), "display", 700), col, BG, padx=int(14 * s), pady=int(6 * s))
    out.append(Sprite(kind, (W - kind.width) / 2, cy + int(42 * s), 0.35))
    head = text_sprite(spec.get("headline", ""), fnt(int(30 * s), "display", 600), TEXT, int(W * 0.72), 1.2)
    # centré ligne par ligne
    lines = wrap_lines(safe(spec.get("headline", "")), fnt(int(30 * s), "display", 600), int(W * 0.72))[:3]
    y = cy + int(98 * s)
    for k, l in enumerate(lines):
        sp = text_sprite(l, fnt(int(30 * s), "display", 600), TEXT)
        out.append(Sprite(sp, (W - sp.width) / 2, y, 0.5 + 0.08 * k))
        y += sp.height + int(4 * s)
    del head
    return out


def report_sprites(spec: dict, W: int, H: int, s: float) -> list[Sprite]:
    m = int(64 * s)
    out = [Sprite(brand(s), m, int(30 * s), 0.0, "fade")]
    eb = pill("BILAN DE LA PARTIE", fnt(int(13 * s), "display", 700), GOLD)
    out.append(Sprite(eb, W - m - eb.width, int(30 * s), 0.05, "fade"))
    y = int(92 * s)
    title = text_sprite(spec.get("title", "Bilan de la partie"), fnt(int(42 * s), "display", 700), TEXT, W - 2 * m)
    out.append(Sprite(title, m, y, 0.12))
    y += title.height
    if spec.get("subtitle"):
        sub = text_sprite(spec["subtitle"], fnt(int(17 * s), "body", 400), MUTED, W - 2 * m)
        out.append(Sprite(sub, m, y, 0.22))
        y += sub.height + int(18 * s)
    if spec.get("summary"):
        bf = fnt(int(19 * s), "body", 400)
        lines = wrap_lines(safe(spec["summary"]), bf, W - 2 * m - int(50 * s))[:4]
        asc, desc = bf.getmetrics()
        lh = asc + desc + int(5 * s)
        ph = lh * len(lines) + int(28 * s)
        p = panel(W - 2 * m, ph, edge=VIOLET)
        d = ImageDraw.Draw(p)
        for k, l in enumerate(lines):
            d.text((int(26 * s), int(14 * s) + k * lh), l, font=bf, fill=TEXT + (255,))
        out.append(Sprite(p, m, y, 0.35))
        y += ph + int(22 * s)
    pr = spec.get("priorities") or []
    if pr:
        lab = text_sprite("3 PRIORITÉS POUR PROGRESSER" if len(pr) == 3 else "PRIORITÉS", fnt(int(14 * s), "display", 700), GOLD, tracking=1)
        out.append(Sprite(lab, m, y, 0.55, "fade"))
        y += lab.height + int(10 * s)
        n = len(pr)
        gap = int(16 * s)
        cw = (W - 2 * m - gap * (n - 1)) // n
        tf, df = fnt(int(19 * s), "display", 700), fnt(int(15 * s), "body", 400)
        def needed(p_):
            tl = len(wrap_lines(safe(p_.get("title", "")), tf, cw - int(70 * s))[:2])
            dl = len(wrap_lines(safe(p_.get("drill", "")), df, cw - int(32 * s)))
            a_, d_ = df.getmetrics()
            return int(16 * s) + max(int(40 * s), tl * int(24 * s)) + int(6 * s) + dl * (a_ + d_ + int(3 * s)) + int(16 * s)
        ch = int(min(H - y - 130 * s, max(needed(p_) for p_ in pr)))
        for i, p_ in enumerate(pr):
            card = panel(cw, ch, glow_col=GOLD if i == 0 else None)
            pad = 14 if i == 0 else 0
            d = ImageDraw.Draw(card)
            r_ = int(16 * s)
            d.ellipse([pad + int(16 * s), pad + int(16 * s), pad + int(16 * s) + 2 * r_, pad + int(16 * s) + 2 * r_], fill=GOLD + (255,))
            nf = fnt(int(18 * s), "display", 700)
            d.text((pad + int(16 * s) + r_ - width_of(str(i + 1), nf) / 2, pad + int(16 * s) + int(5 * s)), str(i + 1), font=nf, fill=BG + (255,))
            yy = pad + int(16 * s)
            for l in wrap_lines(safe(p_.get("title", "")), tf, cw - int(70 * s))[:2]:
                d.text((pad + int(60 * s), yy), l, font=tf, fill=TEXT + (255,))
                yy += int(24 * s)
            yy = max(yy, pad + int(56 * s)) + int(6 * s)
            asc, desc = df.getmetrics()
            for l in wrap_lines(safe(p_.get("drill", "")), df, cw - int(32 * s)):
                if yy + asc + desc > pad + ch - int(10 * s):
                    break
                d.text((pad + int(16 * s), yy), l, font=df, fill=MUTED + (255,))
                yy += asc + desc + int(3 * s)
            out.append(Sprite(card, m + i * (cw + gap) - pad, y - pad, 0.7 + 0.15 * i, "pop"))
        y += ch + int(20 * s)
    if spec.get("goal"):
        gf = fnt(int(19 * s), "display", 600)
        gl = wrap_lines(safe(spec["goal"]), gf, W - 2 * m - int(200 * s))[:2]
        asc, desc = gf.getmetrics()
        gh = max(int(56 * s), (asc + desc + 4) * len(gl) + int(20 * s))
        g = panel(W - 2 * m, gh, edge=GREEN, fill=(14, 34, 30))
        d = ImageDraw.Draw(g)
        cx, cy, r_ = int(34 * s), gh // 2, int(13 * s)
        for k, rr in enumerate((r_, int(r_ * 0.62), int(r_ * 0.25))):  # cible
            d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=GREEN + (255,), width=2) if k < 2 else d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=GREEN + (255,))
        d.text((int(60 * s), int(9 * s)), "OBJECTIF PROCHAINE PARTIE", font=fnt(int(11 * s), "display", 700), fill=GREEN + (255,))
        for k, l in enumerate(gl):
            d.text((int(60 * s), int(24 * s) + k * (asc + desc + 4)), l, font=gf, fill=TEXT + (255,))
        out.append(Sprite(g, m, min(y, H - gh - int(46 * s)), 1.2))
    return out


def compose(bg: Image.Image, sprites: list[Sprite], t: float) -> Image.Image:
    frame = bg.copy()
    for sp in sprites:
        k = (t - sp.t_in) / sp.dur
        if k <= 0:
            continue
        e = ease_out(k)
        img = sp.img
        x, y = sp.x, sp.y
        if sp.fx == "rise":
            y += (1 - e) * 18
        elif sp.fx == "pop" and e < 1:
            sc = 0.92 + 0.08 * e
            img = img.resize((max(1, int(img.width * sc)), max(1, int(img.height * sc))), Image.BILINEAR)
            x += (sp.img.width - img.width) / 2
            y += (sp.img.height - img.height) / 2
        if e < 1:
            a = img.getchannel("A").point(lambda v, e=e: int(v * e))
            img = img.copy()
            img.putalpha(a)
        frame.paste(img, (int(round(x)), int(round(y))), img)
    return frame


def render_animated_card(spec: dict, out_w: int, out_h: int, footer_fn=None):
    """Encode une carte animée (même format que les extraits : concaténable)."""
    s = out_w / 1280
    layout = spec.get("layout")
    col = tuple(spec.get("color", VIOLET)) if layout == "chapter" else (GOLD if layout == "report" else VIOLET)
    bg = background(out_w, out_h, col if layout == "chapter" else VIOLET)
    sprites = chapter_sprites(spec, out_w, out_h, s) if layout == "chapter" else report_sprites(spec, out_w, out_h, s) if layout == "report" else intro_sprites(spec, out_w, out_h, s)
    fps = 30
    seconds = float(spec.get("seconds", 4))
    frames = int(seconds * fps)
    n, k = int(spec.get("count", 0)), int(spec.get("index", 0))
    ffmpeg = spec.get("ffmpeg", "ffmpeg")
    enc = subprocess.Popen(
        [ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{out_w}x{out_h}", "-r", str(fps), "-i", "-",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", spec["out"]],
        stdin=subprocess.PIPE, stderr=subprocess.DEVNULL,
    )
    footer_layer = None
    if spec.get("footer") and footer_fn:
        footer_layer = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
        footer_fn(footer_layer, spec["footer"])
    assert enc.stdin is not None
    for i in range(frames):
        t = i / fps
        img = compose(bg, sprites, t)
        d = ImageDraw.Draw(img)
        # Barre d'accent qui se déploie en haut ; pour un chapitre, barre de progression segmentée en bas.
        bw = int(out_w * ease_out(t / 0.6))
        d.rectangle([0, 0, bw, max(2, int(4 * s))], fill=col)
        if layout == "chapter" and n > 1:
            gap = int(8 * s)
            sw = (int(out_w * 0.5) - gap * (n - 1)) / n
            x0 = (out_w - int(out_w * 0.5)) / 2
            yy = out_h - int(64 * s)
            for j in range(n):
                xa = x0 + j * (sw + gap)
                d.rounded_rectangle([xa, yy, xa + sw, yy + int(6 * s)], radius=3, fill=(44, 44, 70))
                fill = 1.0 if j < k else ease_out(t / max(0.5, seconds - 0.4)) if j == k else 0.0
                if fill > 0:
                    d.rounded_rectangle([xa, yy, xa + sw * fill, yy + int(6 * s)], radius=3, fill=col)
        if footer_layer is not None:
            img = Image.alpha_composite(img.convert("RGBA"), footer_layer).convert("RGB")
        # Raccords en mouvement dans la récap (seamIn / seamOut) ; carte seule : fondu.
        s_in, s_out = spec.get("seamIn"), spec.get("seamOut")
        if s_in and t < SEAM_SEC:
            img = seam(img, s_in, "in", t / SEAM_SEC)
        elif s_out and seconds - t < SEAM_SEC:
            img = seam(img, s_out, "out", 1 - (seconds - t) / SEAM_SEC)
        elif not s_in and not s_out:
            fade = min(1.0, t / 0.25, (seconds - t) / 0.3)
            if fade < 1:
                img = Image.blend(Image.new("RGB", img.size, BG), img, max(0.0, fade))
        enc.stdin.write(img.tobytes())
    enc.stdin.close()
    enc.wait()
    if enc.returncode != 0:
        raise RuntimeError("Encodage de la carte échoué.")
    cues = [("chime", 1.35)] if layout == "report" and spec.get("goal") else []  # objectif de la prochaine partie
    return {"frames": frames, "durationSec": round(frames / fps, 2), "width": out_w, "height": out_h, "cues": cues}


# ───────────────── raccords (doctrine de Kenzo : « la loi du vecteur ») ─────────────────
# Un seul sens dominant pour le film (vers la GAUCHE = « la suite ») ; la scène qui sort accélère (puissance 4),
# la suivante entre dans le même sens à la même vitesse (décélération), coupe en plein mouvement : jamais de fondu.
# Sens réservés : ZOOM (on s'enfonce dans le même moment : chapitre → extrait), HAUT (la conclusion s'élève : bilan).
SEAM_SEC = 0.27


def ease_in4(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return x ** 4


def seam(img: Image.Image, mode: str, phase: str, k: float, bg=BG) -> Image.Image:
    """Image d'un raccord. phase « out » : k de 0 (début de la sortie) à 1 (coupe) ; « in » : k de 0 (coupe) à 1 (posé)."""
    if not mode or k >= 1 and phase == "in" or k <= 0 and phase == "out":
        return img
    W, H = img.size
    # Sortie : distance parcourue (accélération) ; entrée : distance restante (décélération), vitesses égales à la coupe.
    e = ease_in4(k) if phase == "out" else (1 - k) ** 4
    canvas = Image.new("RGB", (W, H), bg)
    if mode == "zoom":
        # Caméra qui avance : la sortie grossit (1 → 1,3), l'entrée arrive de plus loin (0,82 → 1), même sens.
        sc = 1 + 0.3 * e if phase == "out" else 1 - 0.18 * e
        w, h = max(1, int(W * sc)), max(1, int(H * sc))
        z = img.resize((w, h), Image.BILINEAR)
        canvas.paste(z, ((W - w) // 2, (H - h) // 2))
        return canvas
    dist = (0.32 * W) if mode == "left" else (0.32 * H)
    off = -dist * e if phase == "out" else dist * e
    # Petit flou de mouvement : deux positions mélangées le long du déplacement.
    trail = 0.18 * dist * e
    frames = []
    for d in (off, off + (trail if phase == "out" else -trail)):
        c = canvas.copy()
        c.paste(img, (int(d), 0) if mode == "left" else (0, int(-d if phase == "out" else d)))
        frames.append(c)
    return Image.blend(frames[0], frames[1], 0.35)


def karaoke(layer: Image.Image, text: str, t: float, s: float = 1.0, wps: float = 3.2):
    """Sous-titre karaoké de Kenzo (rail en bas) : le mot dit est blanc et souligné, les suivants grisés, les passés blanc cassé."""
    words = safe(text).split()
    if not words:
        return
    W, H = layer.size
    f = fnt(int(26 * s), "display", 700)
    d = ImageDraw.Draw(layer)
    cur = int(t * wps)
    # Fenêtre de 9 mots maximum autour du mot courant (une ligne lisible).
    start = max(0, min(cur - 3, len(words) - 9))
    shown = words[start:start + 9]
    space = width_of(" ", f)
    total = sum(width_of(w_, f) for w_ in shown) + space * (len(shown) - 1)
    x = (W - total) / 2
    y = H - int(118 * s)
    pad = int(14 * s)
    d.rounded_rectangle([x - pad, y - pad // 2, x + total + pad, y + f.size + pad], radius=int(12 * s), fill=(8, 8, 18, 200))
    for i, w_ in enumerate(shown):
        gi = start + i
        col = (255, 255, 255) if gi == cur else (230, 228, 240) if gi < cur else (118, 118, 140)
        d.text((x, y), w_, font=f, fill=col + (255,))
        ww = width_of(w_, f)
        if gi == cur:
            d.rounded_rectangle([x, y + f.size + int(5 * s), x + ww, y + f.size + int(9 * s)], radius=2, fill=MAGENTA + (255,))
        x += ww + space
