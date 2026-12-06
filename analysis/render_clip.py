#!/usr/bin/env python3
"""CoachGG — export d'un clip avec ses corrections incrustées.

Reproduit le parcours du lecteur de coaching dans un MP4 :
contexte → ralenti → pause à la décision (l'alternative se dessine, explication
affichée) → conséquence. Mêmes règles de dessin que le lecteur web :
couleur + forme + libellé pour chaque style, apparition progressive, fondu de sortie.

Entrée : fichier JSON (voir build_spec côté serveur). Sortie : MP4 H.264.
Progression sur stderr : « PROGRESS <0-100> ».
"""
from __future__ import annotations

import json
import math
import re
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

OUT_W = 1280
# Les polices de la marque n'ont pas « ≈ » ni « → » : remplacés partout (dessin et mesure) pour éviter les carrés vides.
_SUBST = {"≈": "~", "→": "›"}


def _safe_text(t):
    return "".join(_SUBST.get(c, c) for c in t) if isinstance(t, str) else t


_orig_text, _orig_len, _orig_bbox = ImageDraw.ImageDraw.text, ImageDraw.ImageDraw.textlength, ImageDraw.ImageDraw.textbbox
ImageDraw.ImageDraw.text = lambda self, xy, text, *a, **k: _orig_text(self, xy, _safe_text(text), *a, **k)  # type: ignore[method-assign]
ImageDraw.ImageDraw.textlength = lambda self, text, *a, **k: _orig_len(self, _safe_text(text), *a, **k)  # type: ignore[method-assign]
ImageDraw.ImageDraw.textbbox = lambda self, xy, text, *a, **k: _orig_bbox(self, xy, _safe_text(text), *a, **k)  # type: ignore[method-assign]

FPS = 30
FREEZE_SEC = 5.0
ALT_DRAW_SEC = 1.8

COLORS = {
    # Mêmes couleurs que le navigateur (src/lib/annotations/schema.ts, STYLE_META) :
    # toi = doré, ennemis = rouge, alliés = bleu, bonne option = vert.
    "actual": (251, 191, 36),
    "alternative": (52, 211, 153),
    "danger": (255, 138, 76),
    "ally": (96, 165, 250),
    "enemy": (248, 113, 113),
    "neutral": (229, 231, 235),
}
STYLE_LABEL = {
    "actual": "Toi (trajet réel)",
    "alternative": "Alternative (proposition)",
    "danger": "Zone dangereuse",
    "ally": "Allié",
    "enemy": "Ennemi visible",
    "neutral": "Repère",
}


def font(size: int, bold: bool = False):
    # Polices de la marque (Chakra Petch en gras, Inter sinon), comme les cartes et le site ; repli système.
    if not os.environ.get("RENDER_FONT"):
        try:
            from motion_cards import fnt  # noqa: E402
            f = fnt(size, "display", 600) if bold else fnt(size, "body", 400)
            if getattr(f, "path", "") and "fontsource" in str(getattr(f, "path", "")):
                return f
        except Exception:
            pass
    candidates = (
        os.environ.get("RENDER_FONT", ""),
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
    )
    for p in candidates:
        if p and os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def progress(msg: float):
    print(f"PROGRESS {int(max(0, min(100, msg)))}", file=sys.stderr, flush=True)


# ───────────────────────── géométrie (identique au lecteur) ─────────────────────────

def draw_progress(a: dict, t: float, draw_ms: float = 1500) -> float:
    if t < a["startMs"]:
        return 0.0
    d = max(1.0, min(draw_ms, (a["endMs"] - a["startMs"]) * 0.6))
    return min(1.0, (t - a["startMs"]) / d)


def timed_progress(g: dict, t: float) -> float:
    """Trajet horodaté (reconstitution d'après la timeline) : fraction parcourue à l'instant t."""
    pts, times = g.get("points", []), g.get("times", [])
    if len(pts) < 2 or len(times) != len(pts):
        return 1.0
    if t <= times[0]:
        return 0.0
    if t >= times[-1]:
        return 1.0
    seg = [math.dist((pts[i]["x"], pts[i]["y"]), (pts[i - 1]["x"], pts[i - 1]["y"])) for i in range(1, len(pts))]
    total = sum(seg) or 1.0
    done = 0.0
    for i in range(1, len(pts)):
        if t <= times[i]:
            k = (t - times[i - 1]) / max(1, times[i] - times[i - 1])
            return (done + seg[i - 1] * k) / total
        done += seg[i - 1]
    return 1.0


TRACK_GAP_MS = 1500   # plus de 1,5 s sans position : champion non vu (brouillard, icône cachée)
TRAIL_TAIL_MS = 3000  # traînée vive : les 3 dernières secondes


def timed_state(g: dict, t: float):
    """Avancement, début de la traînée vive, champion hors de vue ? (identique au lecteur : geometry.ts timedState)."""
    prog = timed_progress(g, t)
    tail = timed_progress(g, t - TRAIL_TAIL_MS)
    times = g.get("times", [])
    hidden = False
    if len(times) >= 2 and t > times[0]:
        nxt = next((i for i, x in enumerate(times) if x >= t), None)
        hidden = (t - times[-1] > TRACK_GAP_MS) if nxt is None else (nxt > 0 and times[nxt] > t and times[nxt] - times[nxt - 1] > TRACK_GAP_MS)
    return prog, tail, hidden


def length_fractions(pts) -> list[float]:
    seg = [math.dist(pts[i - 1], pts[i]) for i in range(1, len(pts))]
    total = sum(seg) or 1.0
    out, acc = [0.0], 0.0
    for s_ in seg:
        acc += s_
        out.append(acc / total)
    return out


def sub_polyline(pts, f0: float, f1: float):
    if len(pts) < 2 or f1 <= f0:
        return []
    fr = length_fractions(pts)
    a, _ = point_along(pts, f0)
    b, _ = point_along(pts, f1)
    return [a] + [p for p, f in zip(pts, fr) if f0 < f < f1] + [b]


def fade(a: dict, t: float, fade_ms: float = 300) -> float:
    if t < a["startMs"] or t > a["endMs"]:
        return 0.0
    left = a["endMs"] - t
    return 1.0 if left >= fade_ms else max(0.0, left / fade_ms)


def point_along(pts, f):
    if len(pts) == 1 or f <= 0:
        return pts[0], [pts[0]]
    total = sum(math.dist(pts[i - 1], pts[i]) for i in range(1, len(pts)))
    target = min(1.0, f) * total
    out = [pts[0]]
    for i in range(1, len(pts)):
        a, b = pts[i - 1], pts[i]
        seg = math.dist(a, b)
        if target <= seg:
            k = 0 if seg == 0 else target / seg
            p = (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)
            out.append(p)
            return p, out
        target -= seg
        out.append(b)
    return pts[-1], out


class Space:
    def __init__(self, w: int, h: int, minimap):
        self.w, self.h, self.mm = w, h, minimap

    def rect(self, space: str):
        if space == "MINIMAP" and self.mm:
            m = self.mm
            return (m["x"] * self.w, m["y"] * self.h, m["w"] * self.w, m["h"] * self.h)
        return (0.0, 0.0, float(self.w), float(self.h))

    def pt(self, p, space):
        x, y, w, h = self.rect(space)
        return (x + p["x"] * w, y + p["y"] * h)

    def r(self, r, space):
        return r * self.rect(space)[2]


class InsetSpace(Space):
    """Minimap agrandie : l'espace MINIMAP est projeté dans l'encart (x, y, côté)."""

    zoomed = True

    def __init__(self, w: int, h: int, minimap, inset):
        super().__init__(w, h, minimap)
        self.inset = inset

    def rect(self, space: str):
        if space == "MINIMAP":
            return self.inset
        return super().rect(space)


def minimap_inset(img: Image.Image, sp: Space):
    """Découpe la minimap de l'image et l'agrandit (encart à gauche, sous le bandeau)."""
    x, y, w, h = sp.rect("MINIMAP")
    side = int(min(sp.h * 0.56, sp.w * 0.34))
    ix, iy = 18, max(64, (sp.h - side) // 2 + 10)
    crop = img.crop((int(x), int(y), int(x + w), int(y + h))).resize((side, side), Image.LANCZOS)
    return crop, (ix, iy, side), (x, y, w, h)


# ───────────────────────────────── dessin ─────────────────────────────────

def dashed(d: ImageDraw.ImageDraw, pts, color, width, dash=14, gap=9):
    for i in range(1, len(pts)):
        (x1, y1), (x2, y2) = pts[i - 1], pts[i]
        seg = math.dist((x1, y1), (x2, y2))
        n = 0.0
        while n < seg:
            e = min(seg, n + dash)
            k1, k2 = n / seg, e / seg
            d.line([(x1 + (x2 - x1) * k1, y1 + (y2 - y1) * k1), (x1 + (x2 - x1) * k2, y1 + (y2 - y1) * k2)], fill=color, width=width)
            n = e + gap


PLACED: list = []  # étiquettes déjà posées sur l'image en cours (évite les chevauchements)
PATH_NAMES: set = set()
PENDING: list = []  # étiquettes à dessiner en dernier  # noms portés par la tête d'un trajet suivi (pas de doublon d'étiquette)


def tag(d: ImageDraw.ImageDraw, xy, text, color, f, anchor="l"):
    x, y = xy
    bbox = d.textbbox((0, 0), text, font=f)
    w, h = bbox[2] - bbox[0] + 14, bbox[3] - bbox[1] + 10
    if anchor == "m":
        x -= w / 2
    W, H = d.im.size
    clamp = lambda xx, yy: (max(4, min(xx, W - w - 4)), max(h / 2 + 4, min(yy, H - h / 2 - 4)))  # noqa: E731
    free = lambda xx, yy: not any(xx < b[2] and xx + w > b[0] and yy - h / 2 < b[3] and yy + h / 2 > b[1] for b in PLACED)  # noqa: E731
    # Plusieurs places autour du point (droite, au-dessus, gauche, dessous…) : la première libre, jamais hors de l'image.
    cands = [(x, y), (x, y - h - 4), (x - w - 28, y), (x - w - 28, y - h - 4), (x, y + h + 4), (x - w - 28, y + h + 4),
             (x, y - 2 * h - 8), (x, y + 2 * h + 8)]
    for cx, cy in cands:
        cx, cy = clamp(cx, cy)
        if free(cx, cy):
            x, y = cx, cy
            break
    else:
        x, y = clamp(x, y)
        for _ in range(12):  # en dernier recours : vers le bas
            if free(x, y):
                break
            y += h + 2
    PLACED.append((x, y - h / 2, x + w, y + h / 2))
    # Dessinées à la fin de l'image (flush_tags), par-dessus toutes les formes : jamais masquées.
    PENDING.append((d, (x, y - h / 2, x + w, y + h / 2), text, color, f))


def flush_tags():
    for d, (x0, y0, x1, y1), text, color, f in PENDING:
        d.rounded_rectangle([x0, y0, x1, y1], radius=5, fill=(8, 8, 18, 230), outline=color + (255,), width=1)
        d.text((x0 + 7, y0 + 4), text, font=f, fill=(255, 255, 255, 255))
    PENDING.clear()


def arrow_head(d, tip, frm, color, size=12):
    ang = math.atan2(tip[1] - frm[1], tip[0] - frm[0])
    p1 = (tip[0] - size * math.cos(ang - 0.45), tip[1] - size * math.sin(ang - 0.45))
    p2 = (tip[0] - size * math.cos(ang + 0.45), tip[1] - size * math.sin(ang + 0.45))
    d.polygon([tip, p1, p2], fill=color + (255,))


def draw_annotation(layer: Image.Image, a: dict, prog: float, alpha: float, sp: Space, f, clock: float | None = None):
    d = ImageDraw.Draw(layer)
    style, space = a["style"], a.get("space", "FRAME")
    col = COLORS.get(style, (255, 255, 255))
    rgba = col + (int(255 * alpha),)
    small = space == "MINIMAP" and not getattr(sp, "zoomed", False)
    width = 3 if small else 5
    g = a["geometry"]
    label = a.get("label") or (
        "Position conseillée" if a["type"] == "marker" else "Clic conseillé — non observé" if a["type"] == "click" else STYLE_LABEL.get(style, "")
    )
    if a["type"] == "path" and "times" in g and clock is not None:
        draw_timed_path(d, a, g, clock, alpha, sp, space, small, width, col, label, f)
        return
    if a["type"] == "path":
        pts = [sp.pt(p, space) for p in g["points"]]
        head, drawn = point_along(pts, prog)
        if len(drawn) >= 2:
            d.line(drawn, fill=(0, 0, 0, int(120 * alpha)), width=width + 3, joint="curve")
            if style == "alternative":
                dashed(d, drawn, rgba, width)
            else:
                d.line(drawn, fill=rgba, width=width, joint="curve")
        s = 6 if small else 9
        if "times" in g:  # reconstitution : joueur = point plein, nom qui suit la tête du trajet
            if prog > 0:
                d.ellipse([head[0] - s, head[1] - s, head[0] + s, head[1] + s], fill=rgba, outline=(8, 8, 18, int(255 * alpha)), width=2)
                if not small and label:
                    tag(d, (head[0] + 12, head[1] - 12), label, col, f)
            return
        d.ellipse([head[0] - s, head[1] - s, head[0] + s, head[1] + s], fill=(8, 8, 18, int(255 * alpha)), outline=rgba, width=2)
        if style == "actual":  # croix = trajet réel
            d.line([head[0] - s / 2, head[1] - s / 2, head[0] + s / 2, head[1] + s / 2], fill=rgba, width=2)
            d.line([head[0] + s / 2, head[1] - s / 2, head[0] - s / 2, head[1] + s / 2], fill=rgba, width=2)
        else:  # coche = alternative
            d.line([head[0] - s / 2, head[1], head[0] - s / 8, head[1] + s / 2.5, head[0] + s / 1.6, head[1] - s / 2.2], fill=rgba, width=2)
        if prog >= 1 and not small:
            tag(d, (head[0] + 14, head[1] - 16), label, col, f)
    elif a["type"] == "arrow":
        p1, p2 = sp.pt(g["from"], space), sp.pt(g["to"], space)
        tip = (p1[0] + (p2[0] - p1[0]) * prog, p1[1] + (p2[1] - p1[1]) * prog)
        (dashed if style == "alternative" else (lambda dd, pp, c, w: dd.line(pp, fill=c, width=w)))(d, [p1, tip], rgba, width)
        arrow_head(d, tip, p1, col)
        if prog >= 1 and a.get("label"):
            tag(d, (tip[0] + 12, tip[1] - 12), a["label"], col, f)
    elif a["type"] in ("zone", "highlight"):
        c = sp.pt(g["center"] if a["type"] == "zone" else g["at"], space)
        r = sp.r(g["r"], space) * (min(1.0, 0.3 + prog) if a["type"] == "zone" else 1.0)
        box = [c[0] - r, c[1] - r, c[0] + r, c[1] + r]
        if a["type"] == "zone":
            hatch = Image.new("RGBA", layer.size, (0, 0, 0, 0))
            hd = ImageDraw.Draw(hatch)
            step = 10
            for k in range(int(-2 * r), int(2 * r), step):
                hd.line([(c[0] + k - r, c[1] + r), (c[0] + k + r, c[1] - r)], fill=col + (int(140 * alpha),), width=3)
            mask = Image.new("L", layer.size, 0)
            ImageDraw.Draw(mask).ellipse(box, fill=255)
            layer.paste(hatch, (0, 0), mask)
            d.ellipse(box, outline=rgba, width=2)
            if style == "danger" and clock is not None and prog >= 1:  # onde qui pulse vers l'extérieur
                k = (clock % 1200) / 1200
                rr = r * (1 + 0.35 * k)
                d.ellipse([c[0] - rr, c[1] - rr, c[0] + rr, c[1] + rr], outline=col + (int(220 * alpha * (1 - k)),), width=2)
            if style == "danger":  # triangle « ! »
                t = (c[0], c[1] - r)
                d.polygon([(t[0], t[1] - 12), (t[0] + 11, t[1] + 8), (t[0] - 11, t[1] + 8)], fill=(8, 8, 18, 255), outline=rgba)
                d.text((t[0] - 3, t[1] - 7), "!", font=f, fill=rgba)
            if prog >= 1:
                tag(d, (c[0], c[1] + r + 16), label, col, f, anchor="m")
        else:
            d.ellipse(box, outline=col + (int(255 * alpha * prog),), width=3)
            if style == "enemy":
                for ang in (0, 90, 180, 270):
                    rad = math.radians(ang)
                    d.line([(c[0] + (r - 6) * math.sin(rad), c[1] - (r - 6) * math.cos(rad)), (c[0] + (r + 6) * math.sin(rad), c[1] - (r + 6) * math.cos(rad))], fill=rgba, width=3)
            if prog >= 1 and label not in PATH_NAMES:
                tag(d, (c[0], c[1] - r - 16), label, col, f, anchor="m")
    elif a["type"] == "marker":
        p = sp.pt(g["at"], space)
        s = (7 if small else 12) * min(1.0, 0.4 + prog)
        d.polygon([(p[0], p[1] - s), (p[0] + s, p[1]), (p[0], p[1] + s), (p[0] - s, p[1])], fill=col + (int(90 * alpha),), outline=rgba, width=3)
        if prog >= 1:
            tag(d, (p[0] + s + 8, p[1]), label, col, f)
    elif a["type"] == "click":
        p = sp.pt(g["at"], space)
        d.ellipse([p[0] - 14, p[1] - 14, p[0] + 14, p[1] + 14], outline=rgba, width=3)
        d.ellipse([p[0] - 4, p[1] - 4, p[0] + 4, p[1] + 4], fill=rgba)
        cur = [(p[0] + 6, p[1] + 6), (p[0] + 6, p[1] + 22), (p[0] + 10, p[1] + 18), (p[0] + 14, p[1] + 26), (p[0] + 17, p[1] + 24.5), (p[0] + 13, p[1] + 16.5), (p[0] + 19, p[1] + 16.5)]
        d.polygon(cur, fill=(255, 255, 255, int(255 * alpha)), outline=(0, 0, 0, int(255 * alpha)))
        if prog >= 1:
            tag(d, (p[0] + 24, p[1] + 14), (a.get("label") + " (conseillé)") if a.get("label") else label, col, f)
    elif a["type"] == "text":
        p = sp.pt(g["at"], space)
        tag(d, p, a.get("label") or "", col, f)


def draw_timed_path(d, a, g, clock, alpha, sp, space, small, width, col, label, f):
    """Trajet horodaté animé (identique au lecteur) : traînée vive des 3 dernières secondes, ancien trajet estompé,
    passages non vus en pointillés, tête à la position exacte avec le nom ; « ? » si le champion n'est pas visible."""
    prog, tail, hidden = timed_state(g, clock)
    if prog <= 0:
        return
    pts = [sp.pt(p, space) for p in g["points"]]
    fr = length_fractions([(p["x"], p["y"]) for p in g["points"]])
    times = g["times"]
    faded = col + (int(115 * alpha),)
    for i in range(1, len(pts)):
        if fr[i - 1] >= prog:
            break
        piece = sub_polyline(pts, fr[i - 1], min(fr[i], prog)) if fr[i] > fr[i - 1] else []
        if len(piece) < 2:
            continue
        if times[i] - times[i - 1] > TRACK_GAP_MS:
            dashed(d, piece, faded, max(1, width - 1), dash=4, gap=7)
        else:
            d.line(piece, fill=(0, 0, 0, int(80 * alpha)), width=width + 3, joint="curve")
            d.line(piece, fill=faded, width=width, joint="curve")
    if not hidden:
        live = sub_polyline(pts, tail, prog)
        if len(live) >= 2:
            d.line(live, fill=col + (int(255 * alpha),), width=width + 1, joint="curve")
    head, _ = point_along(pts, prog)
    s = 6 if small else 9
    if a["style"] == "actual" and not hidden:  # anneau qui pulse autour de « toi »
        k = (clock % 1200) / 1200
        rr = s * (1.3 + 0.9 * k)
        d.ellipse([head[0] - rr, head[1] - rr, head[0] + rr, head[1] + rr], outline=col + (int(200 * alpha * (1 - k)),), width=2)
    if hidden:
        d.ellipse([head[0] - s, head[1] - s, head[0] + s, head[1] + s], fill=(8, 8, 18, int(200 * alpha)), outline=col + (int(255 * alpha),), width=2)
        d.text((head[0] - 3, head[1] - 8), "?", font=f, fill=col + (int(255 * alpha),))
    else:
        d.ellipse([head[0] - s, head[1] - s, head[0] + s, head[1] + s], fill=col + (int(255 * alpha),), outline=(8, 8, 18, int(255 * alpha)), width=2)
    name = (label or "").replace(" (trajet suivi)", "").replace(" (trajet estimé)", "")
    if name and not small:
        tag(d, (head[0] + 12, head[1] - 12), f"{name} (non vu)" if hidden else name, col, f)


def draw_measures(layer: Image.Image, ms: dict, sp: Space, f, stage: int, be: float, clock: float, alt_arrow: dict | None, fix_e: float | None):
    """Mesures de la leçon sur la minimap agrandie (story.measures), révélées étape par étape :
    stage 0 (ce que tu vois) : ennemis disparus (fantômes « ? » à leur dernière position) et ennemis sortis du brouillard ;
    stage ≥ 1 (le danger)    : portée d'engagement autour de toi, distances aux ennemis à portée, allié le plus proche,
                               rapport de force ; stage ≥ 2 : « toi » rejoue la bonne option le long de la flèche conseillée."""
    d = ImageDraw.Draw(layer)
    P = lambda q: sp.pt(q, "MINIMAP")  # noqa: E731
    side = sp.rect("MINIMAP")[2]
    me = P(ms["me"])
    red, blue, gold, white = COLORS["enemy"], COLORS["ally"], COLORS["actual"], (240, 240, 250)
    dim0 = 1.0 if stage <= 0 else 0.55
    # ① Ennemis disparus : fantôme à la dernière position connue.
    for m in ms.get("missing", []):
        if stage < 0:
            break
        c = P(m)
        a = int(255 * dim0 * min(1.0, (be if stage == 0 else 1) / 0.4))
        r = 12
        dashed(d, [(c[0] + r * math.cos(t), c[1] + r * math.sin(t)) for t in [k * math.pi / 8 for k in range(17)]], red + (a,), 2, dash=5, gap=4)
        d.text((c[0] - 4, c[1] - 9), "?", font=f, fill=red + (a,))
        if stage == 0:
            tag(d, (c[0] + 16, c[1] - 10), f"{m['name']} · non vu {m['unseenSec']} s" if m.get("unseenSec") else f"{m['name']} · jamais vu", red, f)
    # Ennemis sortis du brouillard : double anneau qui pulse.
    for e in ms.get("enemies", []):
        if stage < 0 or not e.get("fromFog"):
            continue
        c = P(e)
        k = (clock % 900) / 900
        for kk in (k, (k + 0.5) % 1):
            rr = 10 + 18 * kk
            d.ellipse([c[0] - rr, c[1] - rr, c[0] + rr, c[1] + rr], outline=red + (int(230 * (1 - kk) * dim0),), width=2)
        if stage == 0:
            tag(d, (c[0] + 18, c[1] + 8), f"{e['name'] or 'Ennemi'} sort du brouillard", red, f)
    if stage < 1:
        return
    # ② Le danger : portée d'engagement, distances, allié le plus proche, rapport de force.
    k_in = 1 - (1 - min(1.0, (be if stage == 1 else 9) / 0.55)) ** 3
    R = ms["rangeR"] * side * (0.25 + 0.75 * k_in)
    hot = ms["count"]["enemies"] > 0
    ring = red if hot else white
    fill = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    ImageDraw.Draw(fill).ellipse([me[0] - R, me[1] - R, me[0] + R, me[1] + R], fill=ring + (46 if hot else 22,))
    layer.alpha_composite(fill)
    pts = [(me[0] + R * math.cos(t), me[1] + R * math.sin(t)) for t in [k * math.pi / 24 for k in range(49)]]
    dashed(d, pts, ring + (235,), 2, dash=8, gap=5)
    if stage == 1 and k_in > 0.9:
        tag(d, (me[0] + R + 6, me[1] - R), "portée ~1 400", ring, f)
    for e in ms.get("enemies", []):
        if not e.get("inRange"):
            continue
        c = P(e)
        tip = (me[0] + (c[0] - me[0]) * k_in, me[1] + (c[1] - me[1]) * k_in)
        d.line([me, tip], fill=red + (240,), width=3)
        if k_in > 0.9:
            tag(d, ((me[0] + c[0]) / 2 + 6, (me[1] + c[1]) / 2 - 10), f"{e['units']:,} u".replace(",", " "), red, f)
    na = ms.get("nearestAlly")
    if na:
        c = P(na)
        tip = (me[0] + (c[0] - me[0]) * k_in, me[1] + (c[1] - me[1]) * k_in)
        dashed(d, [me, tip], blue + (235,), 2, dash=7, gap=6)
        d.ellipse([c[0] - 6, c[1] - 6, c[0] + 6, c[1] + 6], outline=blue + (255,), width=2)
        if k_in > 0.9:
            far = na["units"] > 2500
            tag(d, ((me[0] + c[0]) / 2 + 6, (me[1] + c[1]) / 2 + 6), f"{na['name'] or 'Allié'} · {na['units']:,} u{' — trop loin' if far else ''}".replace(",", " "), blue, f)
    d.ellipse([me[0] - 7, me[1] - 7, me[0] + 7, me[1] + 7], fill=gold + (255,), outline=(8, 8, 18, 255), width=2)
    # Rapport de force en grand, en haut de la minimap agrandie.
    cnt = ms["count"]
    if cnt["enemies"] > 0:
        bad = cnt["enemies"] > cnt["allies"]
        txt = f"{cnt['allies']} CONTRE {cnt['enemies']}"
        bf = font(22, True)
        tw = d.textlength(txt, font=bf)
        x0, y0, sw, _ = sp.rect("MINIMAP")
        bx, by = x0 + (sw - tw) / 2 - 16, y0 + 10 - (1 - k_in) * 14
        d.rounded_rectangle([bx, by, bx + tw + 32, by + 38], radius=19, fill=(8, 8, 18, 235), outline=(red if bad else white) + (255,), width=2)
        d.text((bx + 16, by + 6), txt, font=bf, fill=(red if bad else white) + (255,))
        PLACED.append((bx, by, bx + tw + 32, by + 38))
    # ③ La bonne option : un « toi » fantôme suit la flèche conseillée jusqu'à la zone sûre.
    if stage >= 2 and alt_arrow and fix_e is not None and fix_e > ALT_DRAW_SEC:
        g = alt_arrow["geometry"]
        a_, b_ = P(g["from"]), P(g["to"])
        k = min(1.0, (fix_e - ALT_DRAW_SEC) / 1.1)
        k = k * k * (3 - 2 * k)
        q = (a_[0] + (b_[0] - a_[0]) * k, a_[1] + (b_[1] - a_[1]) * k)
        d.ellipse([q[0] - 8, q[1] - 8, q[0] + 8, q[1] + 8], fill=gold + (150,), outline=COLORS["alternative"] + (255,), width=2)
        if k >= 1:
            tag(d, (q[0] + 14, q[1] - 6), "hors de portée", COLORS["alternative"], f)


def wrap(d, text, f, max_w):
    words, lines, cur = text.split(), [], ""
    for w in words:
        test = (cur + " " + w).strip()
        if d.textlength(test, font=f) <= max_w:
            cur = test
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


CHIP_TONE = {"bad": (248, 113, 113), "warn": (251, 191, 36), "good": (52, 211, 153), "info": (89, 213, 255)}  # = CHIP_COLOR (MomentCard.tsx)


def chip_rows(d, chips, f, max_w):
    """Répartit les pastilles en lignes (largeur max) ; renvoie [[(texte, couleur, largeur)]]."""
    rows, cur, used = [], [], 0
    for c in chips:
        tw = d.textlength(c["text"], font=f) + 18
        if cur and used + tw > max_w:
            rows.append(cur)
            cur, used = [], 0
        cur.append((c["text"], CHIP_TONE.get(c.get("tone"), CHIP_TONE["info"]), tw))
        used += tw + 6
    if cur:
        rows.append(cur)
    return rows


def explanation_panel(layer, m, fonts, w, h):
    d = ImageDraw.Draw(layer)
    pw = min(560, int(w * 0.46))
    x0, y0 = w - pw - 24, 70
    body = fonts["body"]
    inner = pw - 32
    lines = []
    lines.append(("title", m.get("title", "")))
    rows = chip_rows(d, m.get("chips") or [], fonts["small"], inner)
    for r in rows:
        lines.append(("chips", r))
    obs = m.get("observations") or ([m["observation"]] if m.get("observation") else [])
    if obs:
        lines.append(("label", "Observé"))
        for o in obs[:3]:
            for i, l in enumerate(wrap(d, o, body, inner - 16)):
                lines.append(("bullet" if i == 0 else "cont", l))
    if m.get("alternative"):
        lines.append(("label", "Alternative proposée"))
        lines += [("alt", l) for l in wrap(d, m["alternative"], body, inner)]
    if m.get("advice"):
        lines.append(("label", "Conseil"))
        lines += [("body", l) for l in wrap(d, m["advice"], body, inner)]
    if m.get("origin"):
        lines.append(("muted", m["origin"]))
    lines.append(("muted", f"{m.get('confidence', '')} · une alternative est une proposition, pas une certitude"))
    heights = {"title": 30, "chips": 28, "label": 24, "body": 22, "bullet": 22, "cont": 22, "alt": 22, "muted": 20}
    # Panneau trop haut pour l'image : on coupe les dernières lignes d'observation.
    while 24 + sum(heights[k] for k, _ in lines) > h - y0 - 40 and any(k == "cont" for k, _ in lines):
        idx = max(i for i, (k, _) in enumerate(lines) if k == "cont")
        lines.pop(idx)
    ph = 24 + sum(heights[k] for k, _ in lines)
    d.rounded_rectangle([x0, y0, x0 + pw, y0 + ph], radius=12, fill=(8, 8, 18, 230), outline=(146, 46, 255, 255), width=2)
    y = y0 + 14
    for kind, content in lines:
        if kind == "title":
            d.text((x0 + 16, y), content, font=fonts["title"], fill=(255, 255, 255, 255))
        elif kind == "chips":
            cx = x0 + 16
            for text, col, tw in content:
                # Fond opaque (teinte mêlée au fond du panneau) : un fond transparent laisserait voir la vidéo.
                bg = tuple(int(c * 0.28 + p * 0.72) for c, p in zip(col, (8, 8, 18)))
                d.rounded_rectangle([cx, y + 1, cx + tw, y + 23], radius=11, fill=bg + (255,), outline=col + (255,), width=1)
                d.text((cx + 9, y + 4), text, font=fonts["small"], fill=(255, 255, 255, 255))
                cx += tw + 6
        elif kind == "label":
            d.text((x0 + 16, y + 4), content.upper(), font=fonts["small"], fill=(139, 149, 168, 255))
        elif kind == "alt":
            d.text((x0 + 16, y), content, font=body, fill=(52, 211, 153, 255))
        elif kind == "muted":
            d.text((x0 + 16, y + 2), content, font=fonts["small"], fill=(139, 149, 168, 255))
        elif kind == "bullet":
            d.text((x0 + 16, y), "•", font=body, fill=(196, 139, 255, 255))
            d.text((x0 + 32, y), content, font=body, fill=(230, 233, 239, 255))
        elif kind == "cont":
            d.text((x0 + 32, y), content, font=body, fill=(230, 233, 239, 255))
        else:
            d.text((x0 + 16, y), content, font=body, fill=(230, 233, 239, 255))
        y += heights[kind]


# Éléments fixes d'une image à l'autre (bandeau, pied de page, barre de déroulé sans son curseur) :
# dessinés une fois sur un calque transparent, puis simplement superposés (le texte coûte cher à chaque image).
_SPRITES: dict = {}


def _sprite(key, size, draw):
    hit = _SPRITES.get(key)
    if hit is None:
        if len(_SPRITES) > 64:
            _SPRITES.clear()
        im = Image.new("RGBA", size, (0, 0, 0, 0))
        draw(im)
        box = im.getchannel("A").getbbox() or (0, 0, 1, 1)
        hit = _SPRITES[key] = (im.crop(box), box[:2])  # rogné à sa zone utile : superposition bien moins chère
    return hit


def _stamp(layer, key, draw):
    img, at = _sprite(key, layer.size, draw)
    layer.alpha_composite(img, at)


def phase_bar(layer, m, t, fonts, w, h):
    """Barre de déroulé du moment : contexte → ralenti → décision (losange) → conséquence, curseur à t."""
    a, s, dc, e = m["contextStartMs"], m["slowdownStartMs"], m["decisionMs"], m["endMs"]
    if e <= a:
        return
    x0, x1, y = 18, int(w * 0.42), h - 22
    span = x1 - x0
    X = lambda ms: x0 + span * (min(max(ms, a), e) - a) / (e - a)  # noqa: E731
    key = ("phase", a, s, dc, e, layer.size, w, h, fonts["small"].size)
    _stamp(layer, key, lambda im: _phase_static(ImageDraw.Draw(im), a, s, dc, e, X, x0, x1, y, fonts))
    d = ImageDraw.Draw(layer)
    xc = X(t)
    d.line([(xc, y - 12), (xc, y + 10)], fill=(255, 255, 255, 255), width=3)


def _phase_static(d, a, s, dc, e, X, x0, x1, y, fonts):
    d.rounded_rectangle([x0 - 8, y - 26, x1 + 8, y + 12], radius=8, fill=(8, 8, 18, 200))
    for (p0, p1, col, name) in ((a, s, (139, 149, 168), "Contexte"), (s, dc, (196, 139, 255), "Ralenti"), (dc, e, (248, 113, 113), "Conséquence")):
        if p1 <= p0:
            continue
        d.rounded_rectangle([X(p0), y - 3, X(p1), y + 3], radius=3, fill=col + (230,))
        if X(p1) - X(p0) > d.textlength(name, font=fonts["small"]) + 6:
            d.text((X(p0) + 2, y - 22), name, font=fonts["small"], fill=col + (255,))
    xd = X(dc)
    d.polygon([(xd, y - 9), (xd + 7, y), (xd, y + 9), (xd - 7, y)], fill=(251, 191, 36, 255), outline=(8, 8, 18, 255))


def banner(layer, text, f, color=(196, 139, 255)):
    """Bandeau du haut : pastille de phase colorée (CONTEXTE, RALENTI, PAUSE, CONSÉQUENCE) + titre du moment."""
    _stamp(layer, ("banner", text, f.size, color, layer.size), lambda im: _banner(im, text, f, color))


def _banner(layer, text, f, color):
    d = ImageDraw.Draw(layer)
    phase, _, title = text.partition(" — ")
    if not title:
        phase, title = "", text
    pf = font(max(10, f.size - 3), True)
    x, y = 16, 14
    pb = d.textbbox((0, 0), phase.upper(), font=pf) if phase else (0, 0, 0, 0)
    tb = d.textbbox((0, 0), title, font=f)
    h = max(tb[3], pb[3]) + 16
    total = (pb[2] + 22 if phase else 0) + tb[2] + 26
    d.rounded_rectangle([x, y, x + total, y + h], radius=h // 2, fill=(8, 8, 18, 220), outline=color + (160,), width=1)
    cx = x + 6
    if phase:
        d.rounded_rectangle([cx, y + 5, cx + pb[2] + 16, y + h - 5], radius=(h - 10) // 2, fill=color + (255,))
        d.text((cx + 8, y + (h - pb[3]) / 2 - 1), phase.upper(), font=pf, fill=(8, 8, 18, 255))
        cx += pb[2] + 24
    d.text((cx, y + (h - tb[3]) / 2 - 1), title, font=f, fill=(255, 255, 255, 255))


def footer(layer, text, f):
    _stamp(layer, ("footer", text, f.size, layer.size), lambda im: _footer(im, text, f))


def _footer(layer, text, f):
    d = ImageDraw.Draw(layer)
    w, h = layer.size
    bbox = d.textbbox((0, 0), text, font=f)
    d.rounded_rectangle([w - bbox[2] - 34, h - bbox[3] - 26, w - 12, h - 10], radius=6, fill=(8, 8, 18, 190))
    d.text((w - bbox[2] - 23, h - bbox[3] - 20), text, font=f, fill=(170, 179, 197, 255))


# ───────────────────────────────── rendu ─────────────────────────────────

def render(spec: dict):
    out_w, out_h = out_size(spec["width"], spec["height"])
    start, end = spec["startMs"], spec["endMs"]
    sp = Space(out_w, out_h, spec.get("minimap"))
    fonts = {"tag": font(15), "body": font(17), "title": font(20, True), "small": font(13), "banner": font(17, True)}
    ffmpeg = spec.get("ffmpeg", "ffmpeg")
    dec = subprocess.Popen(
        [ffmpeg, "-v", "error", "-nostdin", "-ss", f"{start / 1000:.3f}", "-i", spec["video"], "-t", f"{(end - start) / 1000:.3f}",
         "-vf", f"fps={FPS},scale={out_w}:{out_h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
    )
    enc = subprocess.Popen(
        [ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{out_w}x{out_h}", "-r", str(FPS), "-i", "-",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart", spec["out"]],
        stdin=subprocess.PIPE, stderr=subprocess.DEVNULL,
    )
    anns = spec.get("annotations", [])
    moments = sorted(spec.get("moments", []), key=lambda m: m["decisionMs"])
    frame_bytes = out_w * out_h * 3
    total_src = max(1, int((end - start) / 1000 * FPS))
    seen: set[str] = set()
    n = 0
    written = 0
    cues: list[tuple[str, float]] = []  # bruitages (nom, seconde dans cette partie)
    seam_in, seam_out = spec.get("seamIn"), spec.get("seamOut")
    from motion_cards import SEAM_SEC, ease_out as _ease, karaoke, seam  # noqa: E402
    import lesson  # noqa: E402
    s_ui = out_w / 1280
    plans = {m["id"]: lesson.beat_plan(m.get("story")) for m in moments}

    def emit(img: Image.Image, t: float, freeze=None):
        nonlocal written
        PLACED.clear()
        PENDING.clear()
        src = img
        plan = plans.get(freeze["id"], []) if freeze else []
        stage, be = (lesson.active(plan, freeze["elapsed"]) if plan else (-1, 0.0))
        fix_t0 = lesson.beat_start(plan, "fix") if plan else None
        if freeze:
            e = freeze["elapsed"]
            if plan:
                # Leçon : zoom puis poussée lente, projecteur sur le jeu (désaturé, assombri), schémas vifs par-dessus.
                # (projecteur appliqué avant le zoom : même résultat, et calculé une seule fois une fois à pleine intensité)
                img = lesson.camera_zoom(lesson.spotlight_cached(src, e / 0.5), e)
                for b in plan:  # un déclic à chaque étape, un carillon sur la règle à retenir
                    if abs(e - b["t0"]) < 0.5 / FPS:
                        cues.append(("chime" if b["key"] == "rule" else "click", written / FPS))
            else:
                # Pause sur la décision : petit coup de zoom de caméra (Kenzo), puis immobilité avant l'explication.
                z = 1 + 0.06 * _ease(e / 0.6)
                if z > 1.001:
                    zw, zh = int(out_w * z), int(out_h * z)
                    img = src.resize((zw, zh), Image.BILINEAR).crop(((zw - out_w) // 2, (zh - out_h) // 2, (zw - out_w) // 2 + out_w, (zh - out_h) // 2 + out_h))
                if abs(e - 0.9) < 0.5 / FPS and freeze.get("advice"):
                    cues.append(("click", written / FPS))
            if e == 0:
                cues.append(("hit", written / FPS))
        ev_m = next((m for m in moments if (m.get("story") or {}).get("eventMs") is not None and 0 <= t - m["story"]["eventMs"] <= 2200), None) if not freeze else None
        if ev_m:
            kev = (t - ev_m["story"]["eventMs"]) / 1000
            img = lesson.event_flash(img, kev)
            if kev < 0.5 / FPS * 2 and not any(c[0] == "hit" and abs(c[1] - written / FPS) < 0.5 for c in cues):
                cues.append(("hit", written / FPS))
        active = []
        for a in anns:
            if freeze and a.get("recommendationId") == freeze["id"] and a["startMs"] <= freeze["decisionMs"] + 50 and a["endMs"] >= freeze["decisionMs"] - 50:
                if a["style"] == "alternative" and plan:
                    # On pose le problème avant la réponse : la bonne option se dessine à l'étape « la bonne option ».
                    if fix_t0 is None or freeze["elapsed"] < fix_t0:
                        continue
                    prog = lesson.ease_io((freeze["elapsed"] - fix_t0) / ALT_DRAW_SEC)
                else:
                    prog = lesson.ease_io(freeze["elapsed"] / ALT_DRAW_SEC) if a["style"] == "alternative" else 1.0
                alpha = 1.0
            else:
                alpha = fade(a, t)
                if alpha <= 0:
                    continue
                prog = draw_progress(a, t)
            clock = freeze["decisionMs"] if freeze else t
            if a["type"] == "path" and "times" in a["geometry"]:
                prog = timed_progress(a["geometry"], clock)
            active.append((a, prog, alpha, clock))
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        # Schéma sur la minimap : minimap agrandie en encart, schéma redessiné en grand dessus.
        # Trajets reconstitués d'abord : repères et étiquettes restent lisibles par-dessus.
        active.sort(key=lambda x: 0 if (x[0]["type"] == "path" and "times" in x[0]["geometry"]) else 1)
        mm_active = [x for x in active if x[0].get("space") == "MINIMAP"]
        # Un champion déjà nommé par la tête de son trajet n'est pas étiqueté une 2e fois par son repère.
        PATH_NAMES.clear()
        PATH_NAMES.update((x[0].get("label") or "") for x in active if x[0]["type"] == "path" and "times" in x[0]["geometry"])
        tracked_paths = any("suivi" in (x[0].get("label") or "") for x in mm_active)
        measures = (freeze.get("story") or {}).get("measures") if (freeze and plan) else None
        if sp.mm and (mm_active or measures):
            crop, (ix, iy, side), (mx, my, mw, mh) = minimap_inset(src, sp)
            img = img.copy()
            img.paste(crop, (ix, iy))
            d = ImageDraw.Draw(layer)
            if not freeze:  # pendant le zoom de la pause, la vraie minimap bouge : pas de cadre à côté
                d.rectangle([mx - 2, my - 2, mx + mw + 2, my + mh + 2], outline=(146, 46, 255, 230), width=2)
            d.rounded_rectangle([ix - 3, iy - 3, ix + side + 3, iy + side + 3], radius=6, outline=(196, 139, 255, 255), width=3)
            # Zone réservée (barre de déroulé du bas) : aucune étiquette ne s'y pose.
            PLACED.append((0, out_h - 52, int(out_w * 0.42) + 30, out_h))
            # Légende sous l'encart : titre + couleurs des trajets.
            styles = {x[0]["style"] for x in mm_active if x[0]["type"] == "path" and "times" in x[0]["geometry"]}
            ly0 = iy + side + 8
            lh = 44 if styles else 24
            d.rounded_rectangle([ix - 3, ly0, ix + side + 3, ly0 + lh], radius=6, fill=(8, 8, 18, 225), outline=(196, 139, 255, 120), width=1)
            PLACED.append((ix - 3, ly0, ix + side + 3, ly0 + lh))  # les étiquettes évitent la légende
            d.text((ix + 6, ly0 + 4), "MINIMAP AGRANDIE", font=font(12, True), fill=(196, 139, 255, 255))
            if styles:
                lx = ix + 6 + int(d.textlength("MINIMAP AGRANDIE", font=font(12, True))) + 14
                for st, name, colr in (("actual", "Toi", (251, 191, 36)), ("enemy", "Ennemis", COLORS["enemy"]), ("ally", "Alliés", COLORS["ally"])):
                    if st not in styles:
                        continue
                    d.ellipse([lx, ly0 + 7, lx + 10, ly0 + 17], fill=colr + (255,))
                    d.text((lx + 14, ly0 + 3), name, font=fonts["small"], fill=(230, 233, 239, 255))
                    lx += 26 + int(d.textlength(name, font=fonts["small"]))
                d.text((ix + 6, ly0 + 24), "Trajets lus sur la minimap (suivi CoachGG)" if tracked_paths else "Trajets estimés d'après la timeline Riot", font=fonts["small"], fill=(139, 149, 168, 255))
            inset = InsetSpace(out_w, out_h, sp.mm, (ix, iy, side, side))
            for a, prog, alpha, clock in mm_active:
                draw_annotation(layer, a, prog, alpha, inset, fonts["tag"], clock)
            if measures:
                alt = next((x[0] for x in mm_active if x[0]["type"] == "arrow" and x[0]["style"] == "alternative"), None)
                draw_measures(layer, measures, inset, fonts["tag"], stage if stage >= 0 else -1, be, freeze["elapsed"] * 1000, alt, (freeze["elapsed"] - fix_t0) if fix_t0 is not None else None)
        zoomed = bool(sp.mm and (mm_active or measures))
        for a, prog, alpha, clock in active:
            if zoomed and a.get("space") == "MINIMAP":
                continue  # déjà dessinée en grand dans l'encart ; la vraie minimap est seulement encadrée
            draw_annotation(layer, a, prog, alpha, sp, fonts["tag"], clock)
        flush_tags()
        m = next((m for m in moments if m["contextStartMs"] <= t <= m["endMs"]), None)
        if freeze and plan:
            banner(layer, f"Pause · la leçon — {freeze['title']}", fonts["banner"], (251, 191, 36))
            lesson.lesson_card(layer, freeze, plan, freeze["elapsed"], s_ui, CHIP_TONE)
            phase_bar(layer, freeze, freeze["decisionMs"], fonts, out_w, out_h)
        elif freeze:
            banner(layer, f"Pause · décision — {freeze['title']}", fonts["banner"], (251, 191, 36))
            if freeze["elapsed"] >= 0.6:
                explanation_panel(layer, freeze, fonts, out_w, out_h)
            phase_bar(layer, freeze, freeze["decisionMs"], fonts, out_w, out_h)
            # Conseil en sous-titre karaoké (rail du bas, comme les reels de Kenzo).
            if freeze.get("advice") and freeze["elapsed"] >= 0.9:
                karaoke(layer, freeze["advice"], freeze["elapsed"] - 0.9, s_ui)
        elif m:
            if t < m["slowdownStartMs"]:
                banner(layer, f"Contexte — {m['title']}", fonts["banner"], (89, 213, 255))
            elif t < m["decisionMs"]:
                banner(layer, f"Ralenti ×{str(m['slowdownRate']).replace('.', ',')} — {m['title']}", fonts["banner"], (196, 139, 255))
                # Compte à rebours jusqu'à la décision (en temps de jeu) : le regard se prépare.
                lesson.countdown_chip(layer, (m["decisionMs"] - t) / 1000, s_ui, int(58 * s_ui))
            else:
                banner(layer, f"Conséquence — {m['title']}", fonts["banner"], (248, 113, 113))
            phase_bar(layer, m, t, fonts, out_w, out_h)
        if ev_m:
            lesson.event_slam(layer, ev_m["story"].get("consequence") or "", (t - ev_m["story"]["eventMs"]) / 1000, s_ui)
        footer(layer, spec.get("footer", "CoachGG"), fonts["small"])
        out = Image.alpha_composite(img.convert("RGBA"), layer).convert("RGB")
        # Raccords de la récap (loi du vecteur de Kenzo : même sens, coupe en plein mouvement) ;
        # extrait seul : fondu d'entrée et de sortie.
        seam_frames = SEAM_SEC * FPS
        if seam_in and written < seam_frames:
            out = seam(out, seam_in, "in", written / seam_frames)
        elif seam_out and not freeze and end - t < SEAM_SEC * 1000:
            out = seam(out, seam_out, "out", 1 - (end - t) / (SEAM_SEC * 1000))
        elif not seam_in and not seam_out:
            fk = min(1.0, (written + 1) / 8, (end - t) / 300 if not freeze else 1.0)
            if fk < 1:
                out = Image.blend(Image.new("RGB", out.size, (8, 8, 18)), out, max(0.0, fk))
        enc.stdin.write(out.tobytes())
        written += 1

    assert dec.stdout is not None and enc.stdin is not None
    while True:
        buf = dec.stdout.read(frame_bytes)
        if len(buf) < frame_bytes:
            break
        t = start + n * 1000 / FPS
        img = Image.frombytes("RGB", (out_w, out_h), buf)
        # Pause pédagogique au franchissement de la décision
        for m in moments:
            if m["id"] not in seen and t >= m["decisionMs"] and t - 1000 / FPS < m["decisionMs"]:
                seen.add(m["id"])
                for k in range(int(lesson.pause_seconds(m.get("story"), FREEZE_SEC) * FPS)):
                    emit(img, m["decisionMs"], {**m, "elapsed": k / FPS})
        slow = next((m for m in moments if m["slowdownStartMs"] <= t < m["decisionMs"]), None)
        repeats = max(1, round(1 / slow["slowdownRate"])) if slow else 1
        for _ in range(repeats):
            emit(img, t)
        n += 1
        if n % 15 == 0:
            progress(100 * n / total_src)
    dec.wait()
    enc.stdin.close()
    enc.wait()
    if n == 0 or enc.returncode != 0:
        raise RuntimeError("Rendu impossible (aucune image décodée ou encodage échoué).")
    return {"frames": written, "durationSec": round(written / FPS, 2), "width": out_w, "height": out_h, "cues": cues}


def out_size(src_w: int, src_h: int):
    out_w = min(OUT_W, src_w - src_w % 2)
    return out_w, int(round(out_w * src_h / src_w / 2) * 2)


def render_card(spec: dict):
    """Carte animée (intro, chapitre, bilan) encodée comme les clips : même taille, même format → concaténable.
    RENDER_CARDS=static : ancienne carte fixe (repli)."""
    out_w, out_h = out_size(spec["width"], spec["height"])
    if os.environ.get("RENDER_CARDS") != "static":
        from motion_cards import render_animated_card  # noqa: E402
        return render_animated_card(spec, out_w, out_h, lambda layer, text: footer(layer, text, font(13)))
    img = Image.new("RGB", (out_w, out_h), (11, 14, 21))
    d = ImageDraw.Draw(img)
    scale = out_w / 1280
    if spec.get("layout") == "chapter":
        return encode_still(chapter_card(img, d, spec, out_w, out_h, scale), spec, out_w, out_h)
    f_title, f_sub = font(int(40 * scale) or 20, True), font(int(22 * scale) or 12)
    f_label, f_body = font(int(16 * scale) or 10, True), font(int(22 * scale) or 12)
    d.rectangle([0, 0, out_w, int(6 * scale) or 3], fill=(196, 139, 255))
    x, y = int(70 * scale), int(60 * scale)
    for line in wrap(d, spec.get("title", ""), f_title, out_w - 2 * x):
        d.text((x, y), line, font=f_title, fill=(255, 255, 255))
        y += int(50 * scale)
    if spec.get("subtitle"):
        d.text((x, y), spec["subtitle"], font=f_sub, fill=(139, 149, 168))
        y += int(44 * scale)
    for sec in spec.get("sections", []):
        y += int(14 * scale)
        if y > out_h - 80 * scale:
            break
        d.text((x, y), sec.get("label", "").upper(), font=f_label, fill=tuple(sec.get("color", (196, 139, 255))))
        y += int(28 * scale)
        for item in sec.get("lines", []):
            for i, line in enumerate(wrap(d, item, f_body, out_w - 2 * x - 30)):
                if y > out_h - 70 * scale:
                    break
                numbered = re.match(r"^\d+\. ", item) is not None  # « 1. … » : pas de puce en plus
                prefix = ("" if numbered else "• ") if i == 0 else ("    " if numbered else "   ")
                d.text((x, y), prefix + line, font=f_body, fill=(230, 233, 239))
                y += int(30 * scale)
    return encode_still(img, spec, out_w, out_h)


def chapter_card(img, d, spec, out_w, out_h, scale):
    """Carte de chapitre : « Moment 2/5 » en grand, type coloré, titre du moment, points de progression."""
    color = tuple(spec.get("color", (251, 191, 36)))
    f_big, f_kind, f_title = font(int(64 * scale) or 30, True), font(int(22 * scale) or 12, True), font(int(32 * scale) or 16, True)
    d.rectangle([0, 0, out_w, int(6 * scale) or 3], fill=color)
    cy = int(out_h * 0.36)
    def center(text, f, y, fill):
        w = d.textlength(text, font=f)
        d.text(((out_w - w) / 2, y), text, font=f, fill=fill)
    center(spec.get("title", ""), f_big, cy - int(80 * scale), (255, 255, 255))
    center(spec.get("subtitle", "").upper(), f_kind, cy + int(10 * scale), color)
    y = cy + int(60 * scale)
    for line in wrap(d, spec.get("headline", ""), f_title, out_w - int(240 * scale))[:3]:
        center(line, f_title, y, (230, 233, 239))
        y += int(44 * scale)
    n, k = int(spec.get("count", 0)), int(spec.get("index", 0))
    if n > 1:
        r, gap = int(6 * scale) or 3, int(22 * scale) or 11
        x0 = (out_w - (n - 1) * gap) / 2
        for i in range(n):
            cx, yy = x0 + i * gap, out_h - int(70 * scale)
            d.ellipse([cx - r, yy - r, cx + r, yy + r], fill=color if i == k else (60, 68, 84))
    return img


def encode_still(img, spec, out_w, out_h):
    if spec.get("footer"):
        footer_layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        footer(footer_layer, spec["footer"], font(13))
        img = Image.alpha_composite(img.convert("RGBA"), footer_layer).convert("RGB")
    ffmpeg = spec.get("ffmpeg", "ffmpeg")
    enc = subprocess.Popen(
        [ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{out_w}x{out_h}", "-r", str(FPS), "-i", "-",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart", spec["out"]],
        stdin=subprocess.PIPE, stderr=subprocess.DEVNULL,
    )
    frames = int(spec.get("seconds", 4) * FPS)
    raw = img.tobytes()
    for _ in range(frames):
        enc.stdin.write(raw)
    enc.stdin.close()
    enc.wait()
    if enc.returncode != 0:
        raise RuntimeError("Encodage de la carte échoué.")
    return {"frames": frames, "durationSec": round(frames / FPS, 2), "width": out_w, "height": out_h}


SFX_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sfx")
SFX_PEAK = {"whoosh": 0.24, "swish": 0.36, "hit": 0.13, "click": 0.01, "chime": 0.29}  # pic de chaque son (kit de Kenzo)
SFX_VOL = {"whoosh": 0.22, "swish": 0.26, "hit": 0.38, "click": 0.3, "chime": 0.3}


def seams_for(items: list[dict]):
    """Sens des raccords : vers la gauche (« la suite »), zoom avant d'un chapitre vers son extrait (on s'enfonce dans le
    moment), vers le haut avant le bilan (la conclusion s'élève). L'entrée reprend toujours le sens de la sortie."""
    kinds = ["chapter" if it.get("layout") == "chapter" else "report" if it.get("layout") == "report" else "card" if it.get("mode") == "card" else "clip" for it in items]
    out = []
    for i, k in enumerate(kinds):
        nxt = kinds[i + 1] if i + 1 < len(kinds) else None
        mode_out = None if nxt is None else "zoom" if (k == "chapter" and nxt == "clip") else "up" if nxt == "report" else "left"
        out.append(mode_out)
    return [(out[i - 1] if i else None, out[i]) for i in range(len(kinds))]


def mix_sfx(video: str, cues: list[tuple[str, float]], duration: float, ffmpeg: str, out: str) -> bool:
    """Piste audio de bruitages (doux, rares) calée sur les temps forts ; la vidéo n'est pas réencodée."""
    cues = [(n, t) for n, t in cues if os.path.exists(os.path.join(SFX_DIR, f"{n}.ogg"))]
    if not cues:
        return False
    args = [ffmpeg, "-v", "error", "-y", "-i", video, "-f", "lavfi", "-t", f"{duration:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
    filters, mix = [], ["[1:a]"]
    for k, (n, t) in enumerate(cues):
        args += ["-i", os.path.join(SFX_DIR, f"{n}.ogg")]
        ms = max(0, int(round((t - SFX_PEAK[n]) * 1000)))
        filters.append(f"[{k + 2}:a]aresample=48000,aformat=channel_layouts=stereo,volume={SFX_VOL[n]},adelay={ms}|{ms}[s{k}]")
        mix.append(f"[s{k}]")
    filters.append(f"{''.join(mix)}amix=inputs={len(mix)}:duration=first:normalize=0,alimiter=limit=0.9[a]")
    args += ["-filter_complex", ";".join(filters), "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", out]
    return subprocess.run(args, stderr=subprocess.DEVNULL).returncode == 0


def render_recap(spec: dict):
    """Récap : carte d'intro, chaque moment annoté (ralenti, pause, schéma, conseil), carte de bilan — un seul MP4,
    raccords en mouvement et bruitages aux temps forts (doctrine du monteur Kenzo)."""
    work = os.path.dirname(spec["out"])
    parts, total = [], 0.0
    items = spec.get("items", [])
    cues: list[tuple[str, float]] = []
    for i, (item, (s_in, s_out)) in enumerate(zip(items, seams_for(items))):
        part = os.path.join(work, f"part-{i:03d}.mp4")
        sub = {**item, "out": part, "width": spec["width"], "height": spec["height"], "ffmpeg": spec.get("ffmpeg", "ffmpeg"), "seamIn": s_in, "seamOut": s_out}
        r = render_card(sub) if item.get("mode") == "card" else render(sub)
        if i:  # raccord : souffle au moment de la coupe (zoom et montée : « swish »)
            cues.append(("swish" if s_in in ("zoom", "up") else "whoosh", total))
        cues += [(n, total + t) for n, t in r.get("cues", [])]
        total += r["durationSec"]
        parts.append(part)
        progress(100 * (i + 1) / max(1, len(items)))
    lst = os.path.join(work, "parts.txt")
    with open(lst, "w", encoding="utf-8") as fh:
        for p in parts:
            fh.write("file '" + p.replace("'", "'\\''") + "'\n")
    silent = os.path.join(work, "recap-video.mp4")
    r = subprocess.run([spec.get("ffmpeg", "ffmpeg"), "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", "-movflags", "+faststart", silent],
                       stderr=subprocess.PIPE)
    if r.returncode != 0:
        raise RuntimeError("Assemblage du récap échoué : " + r.stderr.decode(errors="replace")[-300:])
    for p in parts:
        os.remove(p)
    with_sound = spec.get("sfx", True) and mix_sfx(silent, cues, total, spec.get("ffmpeg", "ffmpeg"), spec["out"])
    if with_sound:
        os.remove(silent)
    else:
        os.replace(silent, spec["out"])
    w, h = out_size(spec["width"], spec["height"])
    return {"parts": len(parts), "durationSec": round(total, 2), "width": w, "height": h, "sfx": len(cues) if with_sound else 0}


if __name__ == "__main__":
    try:
        with open(sys.argv[1], encoding="utf-8") as fh:
            spec = json.load(fh)
        mode = spec.get("mode", "clip")
        result = render_recap(spec) if mode == "recap" else render_card(spec) if mode == "card" else render(spec)
        json.dump(result, sys.stdout)
        progress(100)
    except Exception as e:  # message lisible pour le worker
        print(f"ERROR {type(e).__name__}: {e}", file=sys.stderr)
        sys.exit(2)
