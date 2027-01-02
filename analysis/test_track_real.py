"""Suivi sur de vraies parties : bâtiments fixes écartés, rectangle de caméra, « toi » retrouvé, barre de vie coupée par le texte."""
import os
import sys
import time
import unittest

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "vision"))
from track import HUD_H, HUD_W, camera_box, camera_locked, drop_static, hp_series, self_from_camera, static_spots  # noqa: E402


class Static(unittest.TestCase):
    def test_tourelle_fixe_ecartee_champion_garde(self):
        frames = []
        for i in range(100):
            t = i / 100
            dets = [(0.9, 0.12, "enemy", 0.8),  # tourelle : toujours là, ne bouge pas
                    (0.2 + 0.5 * t, 0.7 - 0.4 * t, "self", 0.9)]  # champion qui traverse la carte
            if i % 3:
                dets.append((0.95 + 0.002 * (i % 2), 0.2, "enemy", 0.6))  # inhibiteur, détecté 2 fois sur 3, tremble d'un pixel
            frames.append(dets)
        spots = static_spots(frames)
        self.assertEqual(len(spots), 2)
        kept = drop_static(frames[50], spots)
        self.assertEqual([d[2] for d in kept], ["self"])

    def test_laner_qui_bouge_peu_garde(self):
        rng = np.random.default_rng(1)
        frames = [[(0.5 + rng.normal(0, 0.02), 0.5 + rng.normal(0, 0.02), "enemy", 0.8)] for _ in range(100)]
        self.assertEqual(static_spots(frames), [])


def minimap_with_box(x0, y0, w, h, cover=False):
    img = np.full((256, 256, 3), (40, 60, 30), np.uint8)
    cv2.rectangle(img, (x0, y0), (x0 + w, y0 + h), (235, 235, 235), 1)
    if cover:  # une icône posée sur le bord du haut
        cv2.circle(img, (x0 + w // 2, y0), 9, (60, 60, 200), -1)
    return img


class Camera(unittest.TestCase):
    def test_rectangle_trouve(self):
        b = camera_box(minimap_with_box(90, 100, 68, 38))
        self.assertIsNotNone(b)
        self.assertAlmostEqual(b[0], 90 / 256, delta=0.01)
        self.assertAlmostEqual(b[2], 68 / 256, delta=0.01)

    def test_rectangle_partiellement_masque(self):
        self.assertIsNotNone(camera_box(minimap_with_box(90, 100, 68, 38, cover=True)))

    def test_pas_de_rectangle(self):
        self.assertIsNone(camera_box(np.full((256, 256, 3), (40, 60, 30), np.uint8)))

    def test_grande_zone_blanche_rapide(self):
        # Vraie vidéo d'ARAM : le chemin clair de la carte bloquait l'analyse pendant plus de 20 minutes.
        m = np.full((256, 256, 3), 40, np.uint8)
        m[20:100, 165:] = (225, 190, 215)
        m[200:] = 210
        t0 = time.perf_counter()
        for _ in range(3):
            camera_box(m)
        self.assertLess(time.perf_counter() - t0, 3)

    def test_toi_au_centre_meme_classe_ennemi(self):
        box = (0.35, 0.4, 0.27, 0.15)
        dets = [(0.49, 0.47, "enemy", 0.7), (0.58, 0.44, "enemy", 0.8), (0.1, 0.9, "ally", 0.9)]
        self.assertEqual(self_from_camera(dets, box)[:2], (0.49, 0.47))
        self.assertIsNone(self_from_camera([(0.1, 0.9, "ally", 0.9)], box))

    def test_camera_verrouillee(self):
        box = (0.35, 0.4, 0.27, 0.15)
        centred = [(0.486, 0.476, "self", 0.9)] * 10
        self.assertTrue(camera_locked(centred, [box] * 10))
        off = [(0.56, 0.5, "self", 0.9)] * 10
        self.assertFalse(camera_locked(off, [box] * 10))


class HpWithText(unittest.TestCase):
    def test_barre_coupee_par_le_texte(self):
        huds = []
        for k in range(30):
            img = np.zeros((HUD_H, HUD_W, 3), np.uint8)
            frac = 1.0 if k < 5 else 0.5
            cv2.rectangle(img, (100, 60), (100 + int(200 * frac), 63), (40, 200, 40), -1)
            cv2.rectangle(img, (100 + int(100 * frac) - 8, 58), (100 + int(100 * frac) + 8, 65), (255, 255, 255), -1)  # « 872 / 1202 »
            huds.append(img)
        hp, info = hp_series(huds)
        self.assertTrue(info["ok"], info)
        self.assertAlmostEqual(hp[0], 1.0, delta=0.02)
        self.assertAlmostEqual(hp[20], 0.5, delta=0.03)


if __name__ == "__main__":
    unittest.main()
