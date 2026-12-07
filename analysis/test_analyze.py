"""Tests des fonctions pures de l'analyseur : python -m unittest discover -s analysis"""
import unittest

import cv2
import numpy as np

from analyze import Series, camera_shift, detect_fights, detect_grey, drop_alive, hp_bars, own_excess, own_motion, find_minimap, frame_features, frame_saturation, grey_onset, minimap_rise, segments


def ser(sat, spread=None, contrast=None, luma=None):
    """Série d'analyse à partir de mesures par image (valeurs neutres pour ce qui n'est pas donné)."""
    sat = np.asarray(sat, float)
    n = len(sat)
    full = lambda v, d: np.full(n, d) if v is None else np.asarray(v, float)  # noqa: E731
    return Series(sat, full(spread, np.nan), full(contrast, 1.0), full(luma, 100.0), np.zeros(n), None, [])


class Segments(unittest.TestCase):
    def test_merge_and_min_length(self):
        m = np.array([0, 1, 1, 0, 1, 1, 0, 0, 0, 1, 0], bool)
        self.assertEqual(segments(m, min_len=3), [(1, 5)])  # trou de 1 fusionné
        self.assertEqual(segments(m, min_len=1, max_gap=0), [(1, 2), (4, 5), (9, 9)])


class Grey(unittest.TestCase):
    def test_detects_desaturated_segment(self):
        sat = np.full(60, 120.0)
        sat[20:34] = 10.0  # 7 s à 2 i/s
        found, base, warn, _ = detect_grey(ser(sat), fps=2)
        self.assertEqual(warn, [])
        self.assertEqual(len(found), 1)
        self.assertEqual((found[0]["startIdx"], found[0]["endIdx"]), (20, 33))
        self.assertEqual(found[0]["confidence"], "MEDIUM")

    def test_short_dip_ignored(self):
        sat = np.full(60, 120.0)
        sat[10:13] = 10.0  # 1,5 s
        self.assertEqual(detect_grey(ser(sat), fps=2)[0], [])

    def test_overlay_in_colour_does_not_hide_death_screen(self):
        # Écran de mort grisé, mais webcam et chat du streamer restés en couleur (≈ 30 % de l'image).
        colour = np.zeros((100, 160, 3), np.uint8); colour[:] = (40, 160, 60)
        grey = np.full((100, 160, 3), 90, np.uint8)
        grey[0:45, 0:55] = (30, 60, 230); grey[60:100, 100:160] = (200, 40, 160)
        ratio = frame_saturation(grey) / frame_saturation(colour)
        self.assertLess(ratio, 0.1)  # la moyenne, elle, restait au-dessus de 0,3

    def test_short_clip_death_kept(self):
        sat = np.full(60, 98.0)
        sat[18:24] = 24.0  # 3 s d'écran grisé dans un clip coupé
        sat[56:60] = 22.0  # 2 s à la toute fin de la vidéo
        found = detect_grey(ser(sat), fps=2)[0]
        self.assertEqual([(g["startIdx"], g["endIdx"]) for g in found], [(18, 23), (56, 59)])

    def test_real_clip_profile(self):
        # Valeurs mesurées sur un vrai clip de stream (2 i/s) : morts à 9 s et 28 s (coupée par la fin).
        sat = np.array([100, 100, 100, 97, 95, 96, 94, 94, 90, 85, 80, 77, 72, 72, 76, 75, 82, 87, 26, 26, 32, 38, 38, 40, 50, 61, 71,
                        115, 112, 108, 106, 102, 100, 101, 100, 99, 103, 103, 102, 102, 102, 102, 102, 104, 103, 92, 103, 103, 99, 101,
                        105, 102, 101, 102, 102, 94, 26, 28, 30], float)
        found = detect_grey(ser(sat), fps=2)[0]
        self.assertEqual([(g["startIdx"], g["endIdx"]) for g in found], [(18, 23), (56, 58)])

    def test_dim_scene_without_deep_grey_ignored(self):
        sat = np.full(60, 100.0)
        sat[20:30] = 42.0  # scène sombre : sous 45 % mais jamais sous 35 %
        self.assertEqual(detect_grey(ser(sat), fps=2)[0], [])

    def test_tinted_death_screen(self):
        # Écran de mort teinté (filtre bleu/sépia) : la saturation reste à 60 %, mais toutes les couleurs deviennent la même.
        sat = np.full(80, 100.0); spread = np.full(80, 0.05)
        sat[30:44] = 60.0; spread[30:44] = 0.004
        found = detect_grey(ser(sat, spread), fps=2)[0]
        self.assertEqual([(g["startIdx"], g["endIdx"]) for g in found], [(30, 43)])

    def test_uniform_panel_is_not_a_death(self):
        # Panneau uni (boutique, chargement) : couleurs perdues mais plus aucun relief dans l'image.
        sat = np.full(80, 100.0); contrast = np.full(80, 1.0)
        sat[30:44] = 10.0; contrast[30:44] = 0.2
        self.assertEqual(detect_grey(ser(sat, contrast=contrast), fps=2)[0], [])

    def test_black_screen_is_not_a_death(self):
        sat = np.full(80, 100.0); luma = np.full(80, 100.0)
        sat[30:44] = 0.0; luma[30:44] = 2.0
        self.assertEqual(detect_grey(ser(sat, luma=luma), fps=2)[0], [])

    def test_death_filling_most_of_the_video(self):
        # Référence locale (centile 80) : juste même si la mort occupe 70 % de la vidéo.
        sat = np.full(100, 100.0)
        sat[10:80] = 8.0
        found = detect_grey(ser(sat), fps=2)[0]
        self.assertEqual([(g["startIdx"], g["endIdx"]) for g in found], [(10, 79)])

    def test_short_death_uses_fine_duration(self):
        sat = np.full(80, 100.0)
        sat[40:43] = 8.0  # 1,5 s à 2 i/s : mesurée finement
        found = detect_grey(ser(sat), fps=2, measure=lambda a, b, r: (1.3, 20.1))[0]
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["fineStartSec"], 20.1)
        self.assertEqual(detect_grey(ser(sat), fps=2, measure=lambda a, b, r: (0.5, 20.1))[0], [])  # éclair de 0,5 s
        self.assertEqual(detect_grey(ser(sat), fps=2, measure=lambda a, b, r: None)[0], [])

    def test_partial_grey_needs_sharp_onset(self):
        slow = np.full(80, 100.0)
        slow[24:30] = np.linspace(90, 40, 6); slow[30:44] = 30.0  # glissement lent vers une zone terne (30 %)
        self.assertEqual(detect_grey(ser(slow), fps=2)[0], [])
        sharp = np.full(80, 100.0)
        sharp[30:44] = 30.0  # même niveau, mais chute nette : écran de mort partiel
        self.assertEqual(len(detect_grey(ser(sharp), fps=2)[0]), 1)

    def test_features_tint_and_brightness(self):
        rng = np.random.default_rng(1)
        game = rng.integers(30, 220, (90, 160, 3)).astype(np.uint8)
        grey = np.repeat(game.mean(axis=2, keepdims=True), 3, axis=2)
        tinted = np.clip(grey * np.array([1.3, 1.0, 0.6]), 0, 255).astype(np.uint8)  # gris teinté uniformément
        darker = (game * 0.4).astype(np.uint8)
        sat0, spread0, c0, _ = frame_features(game)
        sat1, spread1, _, _ = frame_features(tinted)
        sat2, spread2, c2, _ = frame_features(darker)
        self.assertLess(spread1, 0.15 * spread0)      # teinte uniforme : plus de couleurs différentes
        self.assertGreater(sat1, 0.3 * sat0)          # ... alors que la saturation, elle, reste haute
        self.assertGreater(spread2, 0.8 * spread0)    # assombrir ne change pas les couleurs
        self.assertGreater(c2, 0.7 * c0)              # ... ni le relief relatif

    def test_disabled_on_greyish_video(self):
        found, _, warn, _ = detect_grey(ser(np.full(40, 10.0)), fps=2)
        self.assertEqual(found, [])
        self.assertTrue(warn)


def textured(h=180, w=320, seed=0):
    """Décor de carte : taches floues, comme un sol texturé (assez de détails pour suivre la caméra)."""
    rng = np.random.default_rng(seed)
    big = cv2.GaussianBlur(rng.uniform(0, 255, (h * 2, w * 2)).astype(np.float32), (0, 0), 4)
    return cv2.normalize(big, None, 20, 230, cv2.NORM_MINMAX)


class OwnMotion(unittest.TestCase):
    def test_camera_pan_is_not_motion(self):
        world = textured()
        prev, cur = world[40:220, 60:380], world[44:224, 73:393]  # caméra : le décor glisse de -13 px, -4 px
        own, cam, cells = own_motion(prev, cur)
        self.assertLess(own, 0.01)
        self.assertAlmostEqual(cam, np.hypot(13, 4) / 320, delta=0.01)
        self.assertEqual(len(cells), 32)

    def test_static_overlay_and_own_motion(self):
        world = textured()
        prev, cur = world[40:220, 60:380].copy(), world[44:224, 73:393].copy()
        for img in (prev, cur):
            img[80:100, 150:170] = 250  # ton champion, fixe au centre de l'écran (caméra verrouillée)
            img[5:60, 5:80] = 200       # webcam fixe en haut à gauche
            img[20:50, 20:60] = 40
        cur[70:110, 110:200] = 255 - cur[70:110, 110:200]  # quelque chose bouge vraiment au centre (combat, sorts)
        own, cam, _ = own_motion(prev, cur)
        self.assertAlmostEqual(cam, np.hypot(13, 4) / 320, delta=0.01)  # la webcam fixe ne fait pas croire à une caméra immobile
        self.assertGreater(own, 0.02)
        self.assertLess(own, 0.08)

    def test_camera_jump_is_ignored(self):
        own, cam, cells = own_motion(textured(seed=1)[:180, :320], textured(seed=2)[:180, :320])
        self.assertTrue(np.isnan(own))
        self.assertIsNone(cells)

    def test_too_fast_camera_is_ignored(self):
        world = textured()
        self.assertIsNone(camera_shift(world[40:220, 60:380], world[40:220, 230:550]))  # moitié d'écran en 0,5 s

    def test_usual_motion_per_zone_cancels(self):
        n = 40
        cells = np.zeros((n, 32))
        cells[:, 0] = 0.6          # webcam animée : bouge tout le temps, au même endroit
        cells[20:25, 10:14] = 0.5  # combat
        cells[30] = np.nan         # image ignorée
        ex = own_excess(cells)
        self.assertLess(ex[5], 1e-6)
        self.assertGreater(ex[22], 0.05)
        self.assertTrue(np.isnan(ex[30]))


class HpBars(unittest.TestCase):
    def bar(self, img, x, y, color, w=108, h=12, level=True):
        """Barre de champion comme dans LoL : cadre sombre, remplissage, fine barre de mana dessous, case du niveau à gauche."""
        cv2.rectangle(img, (x - 2, y - 2), (x + w + 1, y + h + 6), (12, 12, 12), -1)
        cv2.rectangle(img, (x, y), (x + int(w * 0.7), y + h - 1), color, -1)
        cv2.rectangle(img, (x, y + h + 1), (x + w - 1, y + h + 4), (200, 120, 40), -1)  # mana
        if level:
            cv2.rectangle(img, (x - 26, y - 4), (x - 3, y + h + 8), (14, 14, 18), -1)
            cv2.putText(img, "9", (x - 20, y + h + 2), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (230, 230, 230), 1)

    def test_champions_not_minions(self):
        img = np.full((1080, 1920, 3), 70, np.uint8)
        self.bar(img, 900, 500, (40, 40, 210))   # ennemi
        self.bar(img, 1000, 560, (220, 140, 40))  # allié
        self.bar(img, 600, 400, (30, 200, 230))   # toi (jaune)
        cv2.rectangle(img, (298, 298), (338, 303), (12, 12, 12), -1)
        cv2.rectangle(img, (300, 300), (336, 302), (40, 40, 210), -1)  # sbire : trop fin
        self.bar(img, 1300, 200, (40, 40, 210), level=False)  # monstre / décor : pas de case du niveau
        cv2.rectangle(img, (1500, 800), (1640, 830), (40, 40, 210), -1)  # décor rouge sans cadre sombre
        e, a, close = hp_bars(img, 1080)
        self.assertEqual((len(e), len(a)), (1, 2))
        self.assertLess(close, 0.1)

    def test_ally_portraits_ignored(self):
        img = np.full((720, 1152, 3), 70, np.uint8)  # zone de jeu
        self.bar(img, 1060, 640, (60, 190, 40), w=60, h=8)  # barre d'un portrait d'allié (interface à droite)
        self.assertEqual(hp_bars(img, 1080)[:2], ([], []))


def fight_series(own, enemies, allies, close):
    n = len(own)
    s = ser(np.full(n, 100.0))
    s.own, s.cam = np.asarray(own, float), np.full(n, 0.03)
    s.enemies, s.allies, s.close = np.asarray(enemies), np.asarray(allies), np.asarray(close, float)
    return s


class Fights(unittest.TestCase):
    def test_fight_needs_own_motion_and_engagement(self):
        n = 120
        own = np.full(n, 0.01)
        own[30:46] = 0.06   # combat : ennemi et allié proches
        own[70:90] = 0.06   # même mouvement, aucun champion proche (sorts sur des sbires)
        enemies, allies, close = np.zeros(n, int), np.ones(n, int), np.full(n, np.nan)
        enemies[30:46], close[30:46] = 2, 0.1
        enemies[100:115], close[100:115] = 1, 0.12  # ennemi calme à côté : pas de mouvement → pas de combat
        fights, info = detect_fights(fight_series(own, enemies, allies, close), 2.0, [])
        self.assertEqual(len(fights), 1)
        self.assertTrue(28 <= fights[0]["startIdx"] <= 31 and 44 <= fights[0]["endIdx"] <= 47)
        self.assertEqual(fights[0]["confidence"], "MEDIUM")
        self.assertEqual(fights[0]["enemiesMax"], 2)

    def test_camera_cuts_and_exclusion(self):
        n = 80
        own = np.full(n, 0.01)
        own[10:30:2] = np.nan  # sauts de caméra répétés : ignorés, pas un combat (un seul ennemi : pas de repli « barres »)
        own[50:62] = 0.08
        e, a, c = np.ones(n, int), np.ones(n, int), np.full(n, 0.1)
        fights, info = detect_fights(fight_series(own, e, a, c), 2.0, [(45, 70)])  # juste avant une mort : déjà couvert
        self.assertEqual(fights, [])
        self.assertEqual(info["cameraCuts"], 10)

    def test_untrackable_camera_falls_back_on_bars(self):
        n = 60
        own = np.full(n, 0.01)
        own[20:34] = np.nan  # caméra qui balaie trop vite : mouvement non mesurable
        e, a, c = np.zeros(n, int), np.ones(n, int), np.full(n, np.nan)
        e[22:32], c[22:32] = 3, 0.06  # mais trois ennemis mêlés à un allié pendant 5 s
        fights, _ = detect_fights(fight_series(own, e, a, c), 2.0, [])
        self.assertEqual(len(fights), 1)
        self.assertEqual(fights[0]["confidence"], "LOW")
        self.assertGreater(fights[0]["blindShare"], 0.5)


class Minimap(unittest.TestCase):
    def test_rise_and_centroid_before_event(self):
        masks = [np.zeros((20, 20), bool) for _ in range(60)]
        for i in range(40, 50):
            masks[i][2:5, 15:18] = True  # nouveaux marqueurs en haut à droite
        red = np.array([m.mean() for m in masks])
        r = minimap_rise(red, masks, start=50, ctx=20)
        self.assertGreater(r["rise"], 0.01)
        self.assertAlmostEqual(r["centroid"]["x"], 16 / 20, places=2)
        self.assertAlmostEqual(r["centroid"]["y"], 3 / 20, places=2)
        self.assertLess(r["peakIdx"], 50)  # jamais après l'événement


if __name__ == "__main__":
    unittest.main()


class TestRefineGreyStart(unittest.TestCase):
    def test_first_index_ignores_isolated_flash(self):
        from analyze import first_grey_index
        self.assertEqual(first_grey_index([90, 20, 90, 90, 20, 20, 20, 20], 30), 4)
        self.assertIsNone(first_grey_index([90, 90, 20, 20], 30))


class TestChipRows(unittest.TestCase):
    def test_wraps_chips_to_panel_width(self):
        from PIL import Image, ImageDraw
        from render_clip import chip_rows, font
        d = ImageDraw.Draw(Image.new("RGB", (10, 10)))
        chips = [{"text": "1 contre 2", "tone": "bad"}, {"text": "Niv. 7 vs 9", "tone": "bad"}, {"text": "1 850 or en poche", "tone": "warn"}]
        rows = chip_rows(d, chips, font(13), 10_000)
        self.assertEqual(len(rows), 1)
        rows = chip_rows(d, chips, font(13), 120)
        self.assertEqual([len(r) for r in rows], [1, 1, 1])
        self.assertEqual(rows[0][0][1], (248, 113, 113))


class Onset(unittest.TestCase):
    def test_gradual_fade_goes_back_to_start(self):
        sats = [100.0] * 20 + [100 - 8 * k for k in range(1, 10)] + [26.0] * 10  # fondu sur 9 images
        i = next(k for k, v in enumerate(sats) if v < 45)
        self.assertEqual(grey_onset(sats, i), 20)

    def test_sudden_drop_after_unrelated_dip(self):
        # Vrai clip : petite baisse de décor (106 -> 94) 0,5 s avant, puis chute brutale (94 -> 26) : début = la chute.
        sats = [106.0] * 20 + [94.0] * 32 + [26.0] * 10
        self.assertEqual(grey_onset(sats, 52), 52)


class Minimap(unittest.TestCase):
    def test_finds_persistent_square_in_corner(self):
        import numpy as np
        pers = np.zeros((270, 480), np.float32)
        x0, y0, s = 480 - 72 - 3, 270 - 72 - 3, 72
        pers[y0, x0:x0 + s] = pers[y0 + s - 1, x0:x0 + s] = 1
        pers[y0:y0 + s, x0] = pers[y0:y0 + s, x0 + s - 1] = 1
        pers[200:210, 100:300] = 0.3  # interface qui bouge un peu
        g = find_minimap(pers)
        self.assertIsNotNone(g)
        self.assertAlmostEqual(g["x"] * 480, x0, delta=1)
        self.assertAlmostEqual(g["h"] * 270, s, delta=1)

    def test_nothing_when_no_frame(self):
        import numpy as np
        self.assertIsNone(find_minimap(np.random.default_rng(1).random((270, 480)).astype(np.float32) * 0.2))


class HudHp(unittest.TestCase):
    def test_grey_while_alive_is_not_a_death(self):
        sat = np.full(60, 120.0)
        sat[20:34] = 10.0
        greys = detect_grey(ser(sat), fps=2)[0]
        self.assertEqual(len(greys), 1)
        base = np.full(60, 0.9)  # retour à la base : la barre de vie reste pleine
        self.assertEqual(drop_alive(greys, base), ([], 1))
        dead = base.copy()
        dead[20:34] = 0.0        # mort : barre vide
        self.assertEqual(len(drop_alive(greys, dead)[0]), 1)
        self.assertEqual(len(drop_alive(greys, None)[0]), 1)  # interface illisible : rien n'est écarté

    def test_hp_loss_with_enemy_is_a_fight(self):
        n = 120
        s = fight_series(np.full(n, 0.03), np.zeros(n), np.ones(n), np.full(n, np.nan))
        s.enemies[40:50] = 1
        s.close[40:50] = 0.1      # au contact
        s.hp = np.full(n, 0.9)
        s.hp[44:] = 0.75          # 15 % de vie perdus en 1 s, ennemi à l'écran
        found = detect_fights(s, 2.0, [])[0]
        self.assertEqual(len(found), 1)
        self.assertLessEqual(found[0]["startIdx"], 44)
        s.close[:] = 0.6          # ennemi visible mais loin pendant la perte (tourelle, sort lointain) : pas un combat
        self.assertEqual(detect_fights(s, 2.0, [])[0], [])
        s.enemies[:] = 0          # même perte sans champion ennemi (tourelle, monstre) : pas un combat
        self.assertEqual(detect_fights(s, 2.0, [])[0], [])
