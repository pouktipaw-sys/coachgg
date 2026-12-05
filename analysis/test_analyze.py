"""Tests des fonctions pures de l'analyseur : python -m unittest discover -s analysis"""
import unittest

import numpy as np

from analyze import Series, detect_activity, detect_grey, find_minimap, frame_features, frame_saturation, grey_onset, minimap_rise, segments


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


class Activity(unittest.TestCase):
    def test_peak_and_exclusion(self):
        m = np.full(80, 2.0)
        m[30:40] = 20.0
        m[60:70] = 15.0
        acts, _ = detect_activity(m, fps=2, exclude=[(55, 75)])
        self.assertEqual(len(acts), 1)
        self.assertTrue(28 <= acts[0]["startIdx"] <= 31)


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
