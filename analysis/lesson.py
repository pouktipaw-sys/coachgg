"""Pause pédagogique de la récap : la leçon en 4 temps (motion design).

Pendant la pause sur la décision, au lieu d'un bloc de texte qui apparaît d'un coup :
  • projecteur : le jeu se désature et s'assombrit, la minimap agrandie et les schémas restent vifs ;
  • carte d'étapes (droite) : ① CE QUE TU VOIS ② LE DANGER ③ LA BONNE OPTION ④ À RETENIR — une étape à la fois,
    entrée glissée, mots révélés au rythme de lecture, étapes passées cochées dans la barre de progression ;
  • la bonne option (flèche, trajet conseillé) ne se dessine qu'à l'étape ③ : on pose le problème avant la réponse ;
  • compte à rebours pendant le ralenti (« décision dans 1,4 s ») et impact à la conséquence (« MORT · 28 s hors de la carte »).

Données : moment["story"] (src/lib/analysis/momentStory.ts). Sans leçon, le rendu garde l'ancien panneau.
"""
from __future__ import annotations

import math

from PIL import Image, ImageDraw, ImageEnhance

from motion_cards import BG, CYAN, GOLD, GREEN, MUTED, RED, TEXT, ease_out, fnt, safe, width_of, wrap_lines

BEAT_COLOR = {"see": CYAN, "threat": RED, "fix": GREEN, "rule": GOLD}
BEAT_SHORT = {"see": "Vois", "threat": "Danger", "fix": "Option", "rule": "Retiens"}
INTRO_SEC = 0.55   # zoom + projecteur avant la première étape
OUTRO_SEC = 0.35
WORDS_PER_SEC = 4.4  # rythme de lecture d'un sous-titre court
REVEAL_WPS = 14.0    # vitesse d'apparition des mots (bien plus rapide que la lecture)


def ease_io(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return 0.5 - 0.5 * math.cos(math.pi * x)


def back_out(x: float) -> float:
    """Léger dépassement puis retour (entrée « qui claque »)."""
    x = max(0.0, min(1.0, x))
    c = 1.70158
    return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2


def split_words(text: str) -> list[str]:
    """Mots séparés par des espaces ordinaires seulement : « 10 700 unités » (insécables) reste d'un bloc."""
    return [w for w in text.split(" ") if w]


def wrap_keep(text: str, f, max_w: int) -> list[str]:
    lines, cur = [], ""
    for w_ in split_words(text):
        t = f"{cur} {w_}".strip()
        if width_of(t, f) <= max_w or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w_
    if cur:
        lines.append(cur)
    return lines


def beat_plan(story: dict | None) -> list[dict]:
    """Découpage de la pause : [{key, label, text, t0, t1}] (secondes depuis le début de la pause)."""
    if not story or not story.get("beats"):
        return []
    t = INTRO_SEC
    out = []
    for b in story["beats"]:
        words = len(split_words(b.get("text") or ""))
        dur = max(2.2, min(4.0, 0.9 + words / WORDS_PER_SEC))
        if b.get("key") == "fix":
            dur = max(dur, 2.9)  # la flèche conseillée se dessine pendant l'étape
        out.append({**b, "t0": t, "t1": t + dur})
        t += dur
    return out


def pause_seconds(story: dict | None, default: float) -> float:
    plan = beat_plan(story)
    return plan[-1]["t1"] + OUTRO_SEC if plan else default


def active(plan: list[dict], e: float):
    """(index de l'étape en cours, temps écoulé dans l'étape) ; (-1, e) pendant l'intro."""
    for i, b in enumerate(plan):
        if e < b["t1"] or i == len(plan) - 1:
            return (i, e - b["t0"]) if e >= b["t0"] else (-1, e)
    return -1, e


def beat_start(plan: list[dict], key: str) -> float | None:
    return next((b["t0"] for b in plan if b["key"] == key), None)


# ───────────────────────────── image du jeu ─────────────────────────────

def spotlight(img: Image.Image, k: float) -> Image.Image:
    """Projecteur : désature (−65 %) et assombrit (−42 %) le jeu, progressivement (k de 0 à 1)."""
    if k <= 0.001:
        return img
    k = ease_out(k)
    out = ImageEnhance.Color(img).enhance(1 - 0.65 * k)
    return ImageEnhance.Brightness(out).enhance(1 - 0.42 * k)


_SPOT_CACHE: dict = {}


def spotlight_cached(img: Image.Image, k: float) -> Image.Image:
    """Projecteur mis en cache par image source : en pleine intensité (k ≥ 1), calculé une seule fois."""
    if k < 1:
        return spotlight(img, k)
    key = id(img)
    hit = _SPOT_CACHE.get(key)
    if hit is None or hit[0] is not img:
        _SPOT_CACHE.clear()
        hit = _SPOT_CACHE[key] = (img, spotlight(img, 1.0))
    return hit[1]


def camera_zoom(img: Image.Image, e: float, focus=(0.5, 0.5)) -> Image.Image:
    """Coup de zoom (Kenzo) puis lente poussée continue (Ken Burns) vers le point d'intérêt (ton champion au centre)."""
    z = 1 + 0.07 * ease_out(e / 0.6) + 0.006 * max(0.0, e - 0.6)
    if z <= 1.001:
        return img
    w, h = img.size
    # Seule la zone visible est agrandie (resize avec box) : même cadrage qu'agrandir puis rogner, ~z² fois moins de calcul.
    vw, vh = w / z, h / z
    x0 = min(max(0.0, focus[0] * w - vw / 2), w - vw)
    y0 = min(max(0.0, focus[1] * h - vh / 2), h - vh)
    return img.resize((w, h), Image.BILINEAR, box=(x0, y0, x0 + vw, y0 + vh))


# ───────────────────────────── carte d'étapes ─────────────────────────────

def _lerp(a, b, k):
    return tuple(int(x + (y - x) * k) for x, y in zip(a, b))


CARD_BG = (10, 10, 22)


def _stepper(d: ImageDraw.ImageDraw, plan, idx, x, y, w, s, k_beat):
    """Barre de progression : 4 pastilles reliées ; passées = cochées, en cours = pleine et agrandie."""
    n = len(plan)
    r = int(11 * s)
    gap = (w - 2 * r) / max(1, n - 1)
    f = fnt(int(11 * s), "display", 700)
    for i in range(n - 1):
        x1, x2 = x + r + i * gap, x + r + (i + 1) * gap
        d.line([(x1 + r, y), (x2 - r, y)], fill=(52, 50, 84, 255), width=max(1, int(2 * s)))
        if i < idx:
            d.line([(x1 + r, y), (x2 - r, y)], fill=BEAT_COLOR[plan[i]["key"]] + (255,), width=max(1, int(2 * s)))
        elif i == idx:  # le trait vers l'étape suivante se remplit pendant l'étape
            xe = x1 + r + (x2 - x1 - 2 * r) * k_beat
            d.line([(x1 + r, y), (xe, y)], fill=BEAT_COLOR[plan[i]["key"]] + (255,), width=max(1, int(2 * s)))
    for i, b in enumerate(plan):
        cx = x + r + i * gap
        col = BEAT_COLOR[b["key"]]
        rr = r * (1.18 if i == idx else 1.0)
        if i < idx:
            d.ellipse([cx - rr, y - rr, cx + rr, y + rr], fill=col + (255,))
            d.line([cx - rr * 0.45, y, cx - rr * 0.1, y + rr * 0.38, cx + rr * 0.5, y - rr * 0.4], fill=BG + (255,), width=max(2, int(2.5 * s)))
        elif i == idx:
            d.ellipse([cx - rr - 4 * s, y - rr - 4 * s, cx + rr + 4 * s, y + rr + 4 * s], outline=col + (120,), width=max(1, int(2 * s)))
            d.ellipse([cx - rr, y - rr, cx + rr, y + rr], fill=col + (255,))
            t = str(i + 1)
            d.text((cx - width_of(t, f) / 2, y - f.size * 0.62), t, font=f, fill=BG + (255,))
        else:
            d.ellipse([cx - rr, y - rr, cx + rr, y + rr], fill=CARD_BG + (255,), outline=(70, 68, 104, 255), width=max(1, int(2 * s)))
            t = str(i + 1)
            d.text((cx - width_of(t, f) / 2, y - f.size * 0.62), t, font=f, fill=MUTED + (255,))
        lab = BEAT_SHORT.get(b["key"], "")
        fl = fnt(int(10 * s), "display", 600)
        d.text((cx - width_of(lab.upper(), fl) / 2, y + r + 5 * s), lab.upper(), font=fl, fill=(col if i <= idx else (100, 104, 130)) + (255,))


_CARD_CACHE: dict = {}


def lesson_card(layer: Image.Image, moment: dict, plan: list[dict], e: float, s: float, chip_tone: dict):
    """Carte d'étapes à droite de l'image (entrée glissée, étape en cours en grand, mots révélés un à un)."""
    W, H = layer.size
    idx, be = active(plan, e)
    card, pw, ph = _card_image(moment, plan, idx, be, W, s, chip_tone)
    # Entrée de la carte (glisse depuis la droite) puis petit rebond à chaque changement d'étape.
    k_card = back_out(e / 0.5)
    x0 = W - pw - int(24 * s) + int((1 - k_card) * (pw * 0.6))
    if idx >= 0 and be < 0.18:
        x0 += int((1 - ease_out(be / 0.18)) * 10 * s)
    y0 = int(70 * s)
    if e < 0.5:
        a = max(0.0, min(1.0, e / 0.3))
        card = card.copy()
        card.putalpha(card.getchannel("A").point(lambda v: int(v * a)))
    layer.alpha_composite(card, (max(0, x0), y0))
    return (x0, y0, x0 + pw, y0 + ph)


def _card_image(moment: dict, plan: list[dict], idx: int, be: float, W: int, s: float, chip_tone: dict):
    """Image de la carte, mise en cache : une fois les animations de l'étape terminées (sourcil, mots révélés),
    seule la barre de progression bouge (redessinée à part) : la carte n'est plus redessinée à chaque image."""
    beat0 = plan[max(0, idx)]
    nwords = sum(len(split_words(ln)) for ln in [beat0["text"]])
    k_beat = 0.0 if idx < 0 else min(1.0, be / max(0.1, beat0["t1"] - beat0["t0"]))
    shown = be * REVEAL_WPS
    # Clé sur le contenu (les dictionnaires sont reconstruits à chaque image).
    content = (moment.get("title"), moment.get("origin"), moment.get("confidence"),
               tuple((c.get("text"), c.get("tone")) for c in (moment.get("chips") or [])),
               tuple((b["key"], b["text"], b["t0"], b["t1"]) for b in plan))
    key = (content, idx, W, s,
           1.0 if be >= 0.35 else round(be, 3),
           "done" if shown >= nwords + 1 else round(shown, 3))
    hit = _CARD_CACHE.get(key)
    if not hit:
        if len(_CARD_CACHE) > 400:
            _CARD_CACHE.clear()
        hit = _CARD_CACHE[key] = _draw_card(moment, plan, idx, be, W, s, chip_tone)
    card, pw, ph, (sx, sy, sw) = hit
    # La barre de progression avance à chaque image : dessinée sur une copie de la carte en cache.
    card = card.copy()
    _stepper(ImageDraw.Draw(card), plan, idx, sx, sy, sw, s, k_beat)
    return card, pw, ph


def _draw_card(moment: dict, plan: list[dict], idx: int, be: float, W: int, s: float, chip_tone: dict):
    pw = int(min(520 * s, W * 0.42))
    pad = int(18 * s)
    inner = pw - 2 * pad
    f_title = fnt(int(19 * s), "display", 700)
    f_chip = fnt(int(12 * s), "body")
    f_eyebrow = fnt(int(13 * s), "display", 700)
    f_big = fnt(int(23 * s), "display", 600)
    f_small = fnt(int(12 * s), "body")
    title_lines = wrap_lines(safe(moment.get("title", "")), f_title, inner)[:2]
    # Pastilles (faits chiffrés) sous le titre.
    chips, row, used = [], [], 0
    for c in (moment.get("chips") or [])[:6]:
        tw = width_of(safe(c["text"]), f_chip) + 18 * s
        if row and used + tw > inner:
            chips.append(row)
            row, used = [], 0
        row.append((safe(c["text"]), chip_tone.get(c.get("tone"), CYAN), tw))
        used += tw + 6 * s
    if row:
        chips.append(row)
    chips = chips[:2]
    beat = plan[max(0, idx)]
    text_lines = wrap_keep(safe(beat["text"]), f_big, inner)[:6]
    lh_big = int(f_big.size * 1.32)
    head_h = len(title_lines) * int(f_title.size * 1.25) + len(chips) * int(28 * s) + int(10 * s)
    step_h = int(52 * s)
    body_h = int(26 * s) + max(3, len(text_lines)) * lh_big + int(14 * s)
    foot_h = int(22 * s)
    ph = pad + head_h + step_h + body_h + foot_h
    card = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    col = BEAT_COLOR[beat["key"]] if idx >= 0 else (146, 46, 255)
    d.rounded_rectangle([0, 0, pw - 1, ph - 1], radius=int(14 * s), fill=CARD_BG + (238,), outline=_lerp((52, 50, 84), col, 0.55) + (255,), width=max(1, int(2 * s)))
    d.rounded_rectangle([0, int(14 * s), int(5 * s), ph - int(14 * s)], radius=int(3 * s), fill=col + (255,))
    y = pad
    for ln in title_lines:
        d.text((pad, y), ln, font=f_title, fill=TEXT + (255,))
        y += int(f_title.size * 1.25)
    for r_ in chips:
        x = pad
        for text, c, tw in r_:
            bgc = _lerp(CARD_BG, c, 0.26)
            d.rounded_rectangle([x, y + 2 * s, x + tw, y + 24 * s], radius=int(11 * s), fill=bgc + (255,), outline=c + (255,), width=1)
            d.text((x + 9 * s, y + 5 * s), text, font=f_chip, fill=(255, 255, 255, 255))
            x += tw + 6 * s
        y += int(28 * s)
    y += int(10 * s)
    stepper_at = (pad, y + int(12 * s), inner)
    y += step_h
    if idx >= 0:
        # Étape en cours : sourcil coloré, puis texte en grand, mots révélés un à un (fondu depuis le fond de la carte).
        k_in = ease_out(be / 0.35)
        eyebrow = f"{idx + 1} · {beat['label'].upper()}"
        d.text((pad + int((1 - k_in) * 24 * s), y), eyebrow, font=f_eyebrow, fill=_lerp(CARD_BG, col, k_in) + (255,))
        y += int(26 * s)
        shown = be * REVEAL_WPS
        wi = 0
        for ln in text_lines:
            x = pad
            for w_ in split_words(ln):
                k = max(0.0, min(1.0, shown - wi))
                d.text((x, y + int((1 - ease_out(k)) * 6 * s)), w_, font=f_big, fill=_lerp(CARD_BG, (255, 255, 255) if beat["key"] != "fix" else (160, 240, 205), k) + (255,))
                x += width_of(w_ + " ", f_big)
                wi += 1
            y += lh_big
    foot = moment.get("origin") or ""
    conf = moment.get("confidence")
    ft = f"{conf} · {foot}" if conf and foot else (foot or (f"Confiance {conf}" if conf else ""))
    if ft:
        lines = wrap_lines(safe(ft), f_small, inner)
        d.text((pad, ph - foot_h - 2 * s), lines[0] + ("…" if len(lines) > 1 else ""), font=f_small, fill=MUTED + (255,))
    return card, pw, ph, stepper_at


# ───────────────────────────── temps forts ─────────────────────────────

def countdown_chip(layer: Image.Image, seconds_left: float, s: float, y: int):
    """Pendant le ralenti : « Décision dans 1,4 s » (anneau qui se vide), sous le bandeau."""
    if seconds_left <= 0:
        return
    d = ImageDraw.Draw(layer)
    f = fnt(int(15 * s), "display", 700)
    txt = f"DÉCISION DANS {seconds_left:.1f} S".replace(".", ",")
    tw = width_of(txt, f)
    x = int(16 * s)
    h = int(30 * s)
    d.rounded_rectangle([x, y, x + tw + h + 22 * s, y + h], radius=h // 2, fill=(8, 8, 18, 220), outline=GOLD + (200,), width=1)
    r = h / 2 - 5 * s
    cx, cy = x + h / 2 + 2 * s, y + h / 2
    k = max(0.0, min(1.0, seconds_left / 2.0))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(70, 68, 104, 255), width=max(2, int(3 * s)))
    d.arc([cx - r, cy - r, cx + r, cy + r], start=-90, end=-90 + 360 * k, fill=GOLD + (255,), width=max(2, int(3 * s)))
    d.text((x + h + 10 * s, y + (h - f.size) / 2 - 2 * s), txt, font=f, fill=TEXT + (255,))


def event_flash(img: Image.Image, k: float) -> Image.Image:
    """Flash rouge bref à l'instant de la conséquence (k : secondes depuis l'impact)."""
    if k < 0 or k > 0.35:
        return img
    a = 0.38 * (1 - k / 0.35)
    return Image.blend(img, Image.new("RGB", img.size, (255, 60, 70)), a)


def event_slam(layer: Image.Image, text: str, k: float, s: float):
    """Titre d'impact centré (« MORT · 28 s hors de la carte ») : arrive en claquant, tient, puis s'efface."""
    if not text or k < 0 or k > 2.2:
        return
    W, H = layer.size
    parts = safe(text).split(" · ")
    head, rest = parts[0].upper(), " · ".join(parts[1:])
    f1 = fnt(int(40 * s), "display", 700)
    f2 = fnt(int(18 * s), "display", 600)
    sc = 0.7 + 0.3 * back_out(k / 0.28)
    alpha = 1.0 if k < 1.8 else max(0.0, 1 - (k - 1.8) / 0.4)
    w1, w2 = width_of(head, f1), (width_of(rest, f2) if rest else 0)
    bw = int(max(w1, w2) + 60 * s)
    bh = int(f1.size * 1.3 + (f2.size * 1.6 if rest else 0) + 26 * s)
    box = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    d = ImageDraw.Draw(box)
    d.rounded_rectangle([0, 0, bw - 1, bh - 1], radius=int(14 * s), fill=(20, 6, 12, 228), outline=RED + (255,), width=max(2, int(2 * s)))
    d.text(((bw - w1) / 2, 12 * s), head, font=f1, fill=RED + (255,))
    if rest:
        d.text(((bw - w2) / 2, 12 * s + f1.size * 1.3), rest, font=f2, fill=TEXT + (255,))
    box = box.resize((max(1, int(bw * sc)), max(1, int(bh * sc))), Image.BICUBIC)
    if alpha < 1:
        box.putalpha(box.getchannel("A").point(lambda v: int(v * alpha)))
    layer.alpha_composite(box, ((W - box.width) // 2, int(H * 0.2)))


__all__ = ["beat_plan", "pause_seconds", "active", "beat_start", "spotlight", "camera_zoom", "lesson_card", "countdown_chip", "event_flash", "event_slam", "BEAT_COLOR", "ease_io", "back_out"]
