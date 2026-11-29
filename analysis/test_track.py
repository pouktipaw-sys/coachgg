"""Tests des fonctions pures du suivi (vision) : python -m unittest discover -s analysis"""
import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "vision"))
from minimap_track import G, clean_track, decode, link, name_pieces  # noqa: E402
from render_clip import timed_state  # noqa: E402
from track import HUD_H, HUD_W, hp_series  # noqa: E402


class Decode(unittest.TestCase):
    def test_peaks_offsets_and_team(self):
        out = np.zeros((5, G, G), np.float32)
        out[2, 10, 20] = 0.9  # ennemi
        out[3, 10, 20], out[4, 10, 20] = 0.5, 0.25
        out[0, 40, 5] = 0.6  # toi
        out[1, 40, 6] = 0.3  # sous le seuil
        dets = decode(out)
        self.assertEqual(len(dets), 2)
        x, y, team, s = dets[0]
        self.assertEqual(team, "enemy")
        self.assertAlmostEqual(x, 20.5 / G, places=5)
        self.assertAlmostEqual(y, 10.25 / G, places=5)
        self.assertEqual(dets[1][2], "self")


def obs(t, x, y, sims):
    return {"t": t, "x": x, "y": y, "team": "enemy", "score": 0.9, "sims": sims}


class Naming(unittest.TestCase):
    def test_pieces_named_whole_and_never_twice_at_once(self):
        # Deux ennemis qui se croisent pas : A à gauche, B à droite ; une image où A ressemble à B.
        o = []
        for k in range(20):
            t = k * 0.25
            o.append(obs(t, 0.2, 0.5, {"A": 0.6, "B": 0.1 if k != 7 else 0.7}))
            o.append(obs(t, 0.8, 0.5, {"A": 0.1, "B": 0.6}))
        pieces = link(o)
        self.assertEqual(len(pieces), 2)
        named = dict((c, p) for c, p in name_pieces(pieces, ["A", "B"]))
        self.assertTrue(all(p["x"] == 0.2 for p in named["A"]))
        self.assertTrue(all(p["x"] == 0.8 for p in named["B"]))

    def test_gap_breaks_piece(self):
        o = [obs(0, 0.5, 0.5, {"A": 0.5}), obs(0.25, 0.5, 0.5, {"A": 0.5}), obs(5, 0.5, 0.5, {"A": 0.5})]
        self.assertEqual(len(link(o)), 2)

    def test_clean_removes_isolated_jump(self):
        pts = [[0, 0.5, 0.5], [0.25, 0.5, 0.51], [0.5, 0.9, 0.1], [0.75, 0.5, 0.52], [1.0, 0.5, 0.53]]
        self.assertEqual([p[1] for p in clean_track(pts)], [0.5, 0.5, 0.5, 0.5])


class Hp(unittest.TestCase):
    def hud(self, hp, grass=True):
        img = np.zeros((HUD_H, HUD_W, 3), np.uint8)
        if grass:
            img[:30] = (40, 160, 60)  # décor vert au-dessus de l'interface : ne doit pas être pris pour la barre
        img[90:100, 100:100 + int(300 * hp)] = (60, 190, 40)
        return img

    def test_reads_bar_ignoring_grass(self):
        values = [1.0, 0.8, 0.5, 0.25, 1.0, 0.6] * 5
        hp, info = hp_series([self.hud(v) for v in values])
        self.assertTrue(info["ok"])
        for got, want in zip(hp, values):
            self.assertAlmostEqual(got, want, delta=0.02)

    def test_no_bar(self):
        hp, info = hp_series([np.zeros((HUD_H, HUD_W, 3), np.uint8)] * 10)
        self.assertFalse(info["ok"])


class TimedState(unittest.TestCase):
    def test_hidden_during_gap(self):
        g = {"points": [{"x": 0, "y": 0}, {"x": 0.1, "y": 0}, {"x": 0.2, "y": 0}], "times": [0, 250, 5000]}
        self.assertFalse(timed_state(g, 200)[2])
        self.assertTrue(timed_state(g, 2000)[2])  # 4,75 s sans position : non vu
        prog, tail, hidden = timed_state(g, 5000)
        self.assertEqual(prog, 1.0)
        self.assertFalse(hidden)


if __name__ == "__main__":
    unittest.main()
