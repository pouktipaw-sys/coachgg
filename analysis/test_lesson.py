"""Tests de la pause pédagogique (leçon en 4 temps) de la récap."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image  # noqa: E402

import lesson  # noqa: E402

STORY = {"beats": [
    {"key": "see", "label": "Ce que tu vois", "text": "Zed sort du brouillard au nord-est, à 1 100 unités de toi."},
    {"key": "threat", "label": "Le danger", "text": "1 contre 2 à portée d'engagement."},
    {"key": "fix", "label": "La bonne option", "text": "Reculer vers ta tour."},
    {"key": "rule", "label": "À retenir", "text": "Compte les ennemis visibles avant d'avancer."},
], "measures": None, "consequence": "Mort · 28 s hors de la carte", "eventMs": 26000}


class LessonTest(unittest.TestCase):
    def test_plan_enchaine_les_etapes(self):
        plan = lesson.beat_plan(STORY)
        self.assertEqual([b["key"] for b in plan], ["see", "threat", "fix", "rule"])
        self.assertAlmostEqual(plan[0]["t0"], lesson.INTRO_SEC)
        for a, b in zip(plan, plan[1:]):
            self.assertAlmostEqual(a["t1"], b["t0"])
        self.assertGreaterEqual(plan[2]["t1"] - plan[2]["t0"], 2.9)  # la flèche a le temps de se dessiner
        self.assertLess(lesson.pause_seconds(STORY, 5.0), 17)
        self.assertEqual(lesson.pause_seconds(None, 5.0), 5.0)

    def test_etape_active(self):
        plan = lesson.beat_plan(STORY)
        self.assertEqual(lesson.active(plan, 0.1)[0], -1)
        self.assertEqual(lesson.active(plan, plan[1]["t0"] + 0.1)[0], 1)
        self.assertEqual(lesson.active(plan, 99)[0], 3)

    def test_nombres_insecables(self):
        self.assertIn("1 100 unités", lesson.split_words(STORY["beats"][0]["text"]))

    def test_rendu_sans_erreur(self):
        layer = Image.new("RGBA", (1280, 720), (0, 0, 0, 0))
        plan = lesson.beat_plan(STORY)
        for e in (0.0, 0.3, plan[1]["t0"] + 0.05, plan[3]["t1"]):
            box = lesson.lesson_card(layer, {"title": "Mort isolée", "chips": [{"text": "1 contre 2", "tone": "bad"}], "confidence": "Moyenne"}, plan, e, 1.0, {"bad": (248, 113, 113)})
            self.assertLessEqual(box[2], 1280 + 400)
        lesson.countdown_chip(layer, 1.4, 1.0, 58)
        lesson.event_slam(layer, STORY["consequence"], 0.5, 1.0)
        img = lesson.spotlight(lesson.camera_zoom(Image.new("RGB", (1280, 720), (40, 160, 60)), 1.0), 1.0)
        self.assertLess(sum(img.getpixel((640, 360))), 40 + 160 + 60)  # assombri et désaturé
        self.assertGreater(layer.getchannel("A").getbbox()[2], 0)


if __name__ == "__main__":
    unittest.main()
