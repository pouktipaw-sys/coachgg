"""Repérage de « toi » caméra libre : cadre de caméra sur la minimap + ta barre de vie verte à l'écran.
python -m unittest discover -s analysis"""
import os
import sys
import unittest

import cv2
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "vision"))
import camera  # noqa: E402

GROUND = (40, 60, 30)


def minimap(x0, y0, w=74, h=42, logo=True):
    """Minimap 256×256 : fond, quelques taches (icônes), un logo d'incrustation fixe, et le cadre blanc de la caméra."""
    img = np.full((256, 256, 3), GROUND, np.uint8)
    cv2.circle(img, (60, 200), 9, (30, 30, 200), -1)
    cv2.circle(img, (200, 50), 9, (200, 120, 30), -1)
    if logo:
        cv2.rectangle(img, (5, 5), (60, 30), (230, 230, 230), 1)  # bord fixe d'une incrustation : ne doit pas compter
    cv2.rectangle(img, (x0, y0), (x0 + w, y0 + h), (235, 235, 235), 2)
    return img


class CameraBox(unittest.TestCase):
    def test_taille_fixe_et_suivi_meme_coupe_par_le_bord(self):
        xs = [20 + 4 * i for i in range(45)]  # le cadre traverse la carte et sort à droite
        bits = [camera.line_bits(minimap(x, 110)) for x in xs]
        static = camera.static_mask(bits)
        size = camera.estimate_box_size([camera.clean_map(b, static) for b in bits])
        self.assertIsNotNone(size)
        self.assertAlmostEqual(size[0] / camera.LINE, 74 / 256, delta=0.03)
        self.assertAlmostEqual(size[1] / camera.LINE, 42 / 256, delta=0.03)
        boxes = camera.track_boxes(bits, static, size)
        found = [(x, b) for x, b in zip(xs, boxes) if b]
        self.assertGreater(len(found), 0.8 * len(xs))
        for x, b in found:
            self.assertAlmostEqual(b[0], x / 256, delta=0.03)
            self.assertAlmostEqual(b[1], 110 / 256, delta=0.03)
        self.assertTrue(any(x + 74 > 256 for x, _ in found), "cadre coupé par le bord suivi")

    def test_bord_fixe_ecarte(self):
        bits = [camera.line_bits(minimap(30 + 3 * i, 120)) for i in range(30)]
        static = camera.static_mask(bits)
        self.assertTrue(static[3, 10] or static[2, 10] or static[3, 12], "bord du logo fixe marqué comme immobile")
        self.assertFalse(static[60, 80], "le fond n'est pas immobile")

    def test_pas_de_cadre(self):
        bits = [camera.line_bits(np.full((256, 256, 3), GROUND, np.uint8)) for _ in range(10)]
        static = camera.static_mask(bits)
        self.assertIsNone(camera.estimate_box_size([camera.clean_map(b, static) for b in bits]))
        self.assertEqual(camera.track_boxes(bits, static, None), [None] * 10)


def view_with_bars(bars):
    img = np.full((720, 1280, 3), (60, 70, 50), np.uint8)
    for (x, y, w, color) in bars:
        cv2.rectangle(img, (x - 2, y - 4), (x + 100, y + 6), (10, 10, 10), -1)  # cadre sombre
        cv2.rectangle(img, (x, y), (x + w - 1, y + 2), color, -1)
    return img


class Bar(unittest.TestCase):
    GREEN, BLUE, RED = (40, 210, 60), (230, 150, 40), (40, 40, 220)

    def test_seule_la_barre_verte_est_candidate(self):
        img = view_with_bars([(600, 300, 90, self.GREEN), (200, 200, 90, self.BLUE), (900, 400, 90, self.RED)])
        c = camera.bar_candidates(img, [])
        self.assertEqual(len(c), 1)
        self.assertAlmostEqual(c[0][0], 600, delta=2)
        self.assertAlmostEqual(c[0][2], 90, delta=3)
        self.assertEqual(camera.bar_candidates(img, [(550, 250, 750, 350)]), [])  # zone exclue (interface)

    def test_longueur_validee_par_la_vie(self):
        hp = [1.0] * 10
        cands = [[(600, 300, 90, 3)]] * 10
        full = camera.bar_full_width(cands, hp)
        self.assertAlmostEqual(full, 90, delta=0.5)
        self.assertIsNone(camera.bar_full_width(cands[:3], hp[:3]))
        two = [(100, 100, 88, 3), (600, 300, 45, 3)]  # un sbire allié plein, toi à 50 %
        self.assertEqual(camera.pick_bar(two, 0.5, full)[0], 600)
        self.assertEqual(camera.pick_bar(two, 0.97, full)[0], 100)
        self.assertIsNone(camera.pick_bar(two, 0.05, full))  # barre presque vide : illisible
        self.assertIsNone(camera.pick_bar([(1, 1, 20, 3)], 0.9, full))

    def test_position_sur_la_minimap_et_recalage(self):
        box = (0.30, 0.40, 0.29, 0.16)
        full = 90.0
        p = camera.self_on_minimap(box, (640 - 45, 360 - 50, 90, 3), full)  # barre au-dessus du centre de l'écran
        self.assertAlmostEqual(p[0], 0.30 + 0.5 * 0.29, delta=0.005)
        self.assertAlmostEqual(p[1], 0.40 + (310 + 50.4) / 720 * 0.16, delta=0.005)
        dets = [(p[0] + 0.02, p[1], "enemy", 0.7), (0.9, 0.9, "ally", 0.8)]
        self.assertEqual(camera.snap_to_icon(p, dets)[:2], dets[0][:2])
        self.assertIsNone(camera.snap_to_icon(p, [(0.9, 0.9, "ally", 0.8)]))

    def test_camera_verrouillee_jugee_sur_la_barre(self):
        self.assertTrue(camera.locked_from_bars([(0.5, 0.46)] * 20 + [(0.8, 0.2)] * 3))
        self.assertFalse(camera.locked_from_bars([(0.2 + 0.03 * i, 0.5) for i in range(20)]))
        self.assertFalse(camera.locked_from_bars([]))


if __name__ == "__main__":
    unittest.main()
