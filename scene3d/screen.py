"""Dessine l'écran CoachGG animé (PNG) affiché par le moniteur de la scène. Univers original : aucun élément de Riot."""
import math, os, sys
from multiprocessing import Pool
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

W, H = 1920, 1080
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "build", "screen")
BG, PANEL, LINE = (8, 8, 18), (17, 16, 34), (48, 35, 75)
TEXT, MUTED = (245, 242, 255), (167, 160, 189)
VIOLET, MAGENTA, CYAN, RED, GREEN = (146, 46, 255), (211, 74, 255), (89, 213, 255), (248, 113, 113), (52, 211, 153)


def font(size, w="Bold"):
    return ImageFont.truetype(f"/usr/share/fonts/opentype/inter/Inter-{w}.otf", size)


def ease(t, a, b):
    x = min(1, max(0, (t - a) / (b - a)))
    return x * x * (3 - 2 * x)


def partial(pts, k):
    """Début d'une polyligne, jusqu'à la fraction k de sa longueur."""
    d = [math.dist(a, b) for a, b in zip(pts, pts[1:])]
    left, out = sum(d) * k, [pts[0]]
    for a, b, l in zip(pts, pts[1:], d):
        if left <= 0:
            break
        f = min(1, left / l)
        out.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
        left -= l
    return out


def smooth(pts, n=16):
    p = [pts[0], *pts, pts[-1]]
    out = []
    for i in range(1, len(p) - 2):
        for s in range(n):
            t = s / n
            out.append(tuple(.5 * (2 * p[i][c] + (p[i + 1][c] - p[i - 1][c]) * t
                                   + (2 * p[i - 1][c] - 5 * p[i][c] + 4 * p[i + 1][c] - p[i + 2][c]) * t * t
                                   + (3 * p[i][c] - p[i - 1][c] - 3 * p[i + 1][c] + p[i + 2][c]) * t ** 3) for c in (0, 1)))
    return out + [pts[-1]]


def frame(t):
    im = Image.new("RGB", (W, H), BG)
    glow = Image.new("RGB", (W, H))
    d, g = ImageDraw.Draw(im), ImageDraw.Draw(glow)

    def both(kind, *a, **k):
        getattr(d, kind)(*a, **k)
        getattr(g, kind)(*a, **k)

    def panel(x, y, w, h):
        d.rounded_rectangle((x, y, x + w, y + h), 26, fill=PANEL, outline=LINE, width=2)

    hexa = lambda cx, cy, r: [(cx + r * math.sin(a * math.pi / 3), cy - r * math.cos(a * math.pi / 3)) for a in range(6)]
    both("polygon", hexa(92, 82, 44), fill=VIOLET)
    both("polygon", hexa(92, 82, 36), fill=(18, 13, 36))
    both("line", [(72, 96), (86, 76), (96, 89), (111, 69)], fill=MAGENTA, width=7, joint="curve")
    both("ellipse", (105, 63, 117, 75), fill=CYAN)
    d.text((154, 54), "Coach", font=font(46), fill=TEXT)
    d.text((154 + d.textlength("Coach", font(46)), 54), "GG", font=font(46), fill=MAGENTA)
    d.text((W - 60, 82), "Analyse terminée", font=font(32, "SemiBold"), fill=GREEN, anchor="rm")

    # Carte tactique schématique
    panel(50, 160, 860, 860)
    x0, y0, s = 90, 200, 780
    d.rounded_rectangle((x0, y0, x0 + s, y0 + s), 18, fill=(13, 20, 34))
    P = lambda u, v: (x0 + u * s, y0 + v * s)
    for path in ([(.08, .92), (.08, .08), (.92, .08)], [(.08, .92), (.92, .92), (.92, .08)], [(.1, .9), (.9, .1)]):
        d.line([P(*p) for p in path], fill=(30, 44, 70), width=34, joint="curve")
    d.line([P(.14, .14), P(.86, .86)], fill=(20, 58, 88), width=46)
    for u, v in ((.3, .36), (.42, .22), (.24, .56), (.64, .3), (.72, .52), (.56, .72), (.38, .74), (.78, .66)):
        x, y = P(u, v)
        d.regular_polygon((x, y, 38), 6, rotation=u * 90, fill=(22, 34, 52))
    k = ease(t, 0, .35)
    bad = smooth([P(.14, .84), P(.3, .68), P(.44, .6), P(.6, .62), P(.7, .46)])
    both("line", partial(bad, k), fill=RED, width=9, joint="curve")
    if k >= 1:
        x, y = bad[-1]
        r = 60 + 14 * math.sin(t * 20)
        both("ellipse", (x - r, y - r, x + r, y + r), outline=RED, width=5)
        for a in (1, -1):
            both("line", (x - 20, y - 20 * a, x + 20, y + 20 * a), fill=RED, width=10)
    k2 = ease(t, .4, .8)
    if k2 > 0:
        good = partial(smooth([P(.44, .6), P(.4, .42), P(.5, .26), P(.68, .14)]), k2)
        both("line", good, fill=CYAN, width=11, joint="curve")
        x, y = good[-1]
        both("ellipse", (x - 19, y - 19, x + 19, y + 19), fill=CYAN)

    # Erreur n°1
    panel(950, 160, 920, 400)
    d.text((1000, 200), "TON ERREUR N°1", font=font(32), fill=RED)
    d.text((1000, 255), "Tu avances", font=font(84), fill=TEXT)
    d.text((1000, 350), "sans vision", font=font(84), fill=TEXT)
    d.text((1000, 480), "Voici le chemin à prendre.", font=font(38, "Medium"), fill=CYAN)

    # Progression
    panel(950, 600, 920, 420)
    d.text((1000, 632), "Ta progression", font=font(36, "SemiBold"), fill=MUTED)
    for i in range(4):
        d.line((1000, 730 + i * 75, 1820, 730 + i * 75), fill=(34, 28, 56), width=2)
    ys = (.12, .2, .15, .34, .3, .5, .58, .55, .78, .92)
    curve = partial(smooth([(1000 + i * 820 / 9, 965 - y * 250) for i, y in enumerate(ys)]), ease(t, .15, .9) or .001)
    both("line", curve, fill=MAGENTA, width=10, joint="curve")
    x, y = curve[-1]
    both("ellipse", (x - 16, y - 16, x + 16, y + 16), fill=CYAN)

    halo = glow.filter(ImageFilter.GaussianBlur(16))
    return ImageChops.add(im, halo)


def save(a):
    i, n = a
    frame(i / (n - 1)).save(f"{OUT}/{i + 1:04d}.png", compress_level=2)


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 120
    os.makedirs(OUT, exist_ok=True)
    with Pool() as p:
        p.map(save, [(i, n) for i in range(n)])
