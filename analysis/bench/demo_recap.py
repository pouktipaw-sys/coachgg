"""Récap de démonstration sur une vidéo du banc d'essai (pour travailler le montage et le motion design).

    python analysis/bench/demo_recap.py <dossier_banc> <sortie.mp4> [--frames dossier] [--liamsi] [--vertical]

Utilise 25-suivi-webcam.mp4 et le vrai suivi (track.py) : même structure que la récap de l'appli (src/server/recap.ts),
carte d'intro, chapitre, extrait annoté (ralenti, pause, schéma, conseil), carte de bilan.
Avec --frames : extrait des images clés pour la revue visuelle.
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
FOOT = "CoachGG · récap · Démo banc d'essai"


def main():
    d, out = sys.argv[1], sys.argv[2]
    frames_dir = sys.argv[sys.argv.index("--frames") + 1] if "--frames" in sys.argv else None
    lab = json.load(open(os.path.join(d, "labels.json")))["25-suivi-webcam.mp4"]
    video = os.path.join(d, "25-suivi-webcam.mp4")
    mm = lab["minimap"]
    tmp = tempfile.mkdtemp()
    roster = os.path.join(tmp, "roster.json")
    json.dump(lab["tracking"]["roster"], open(roster, "w"))
    tj = os.path.join(tmp, "tracks.json")
    subprocess.run([sys.executable, os.path.join(ROOT, "track.py"), "--video", video, "--width", "1920", "--height", "1080", "--duration-ms", "40000",
                    "--minimap", ",".join(str(mm[k]) for k in "xywh"), "--roster", roster, "--out", tj], check=True, capture_output=True)
    tr = json.load(open(tj))
    me = next(r["champion"] for r in lab["tracking"]["roster"] if r["self"])
    enemies = [r["champion"] for r in lab["tracking"]["roster"] if r["team"] == "enemy"]

    def trail(c, style, label, t0, t1):
        pts = [p for p in tr["tracks"][c] if t0 <= p[0] <= t1]
        return {"type": "path", "style": style, "space": "MINIMAP", "startMs": int(pts[0][0] * 1000), "endMs": int(t1 * 1000) + 3000, "label": label,
                "geometry": {"points": [{"x": p[1], "y": p[2]} for p in pts], "times": [int(p[0] * 1000) for p in pts]}, "recommendationId": "m1"}

    at = lambda c, t: min(tr["tracks"][c], key=lambda p: abs(p[0] - t))  # noqa: E731
    p = at(me, 9)
    enemy_near = sorted(enemies, key=lambda c: (at(c, 9)[1] - p[1]) ** 2 + (at(c, 9)[2] - p[2]) ** 2)[:2]
    safe = {"x": round(p[1] - 0.1, 3), "y": round(p[2] + 0.1, 3)}
    anns = [
        trail(me, "actual", "Toi (trajet suivi)", 1, 10),
        *[trail(c, "enemy", c, 1, 10) for c in enemy_near],
        {"type": "zone", "style": "danger", "space": "MINIMAP", "startMs": 6500, "endMs": 14000, "label": "Zone dangereuse", "geometry": {"center": {"x": p[1], "y": p[2]}, "r": 0.1}, "recommendationId": "m1"},
        *[{"type": "highlight", "style": "enemy", "space": "MINIMAP", "startMs": 6500, "endMs": 14000, "label": c, "geometry": {"at": {"x": at(c, 9)[1], "y": at(c, 9)[2]}, "r": 0.035}, "recommendationId": "m1"} for c in enemy_near],
        {"type": "arrow", "style": "alternative", "space": "MINIMAP", "startMs": 7500, "endMs": 14000, "label": "Repli conseillé", "geometry": {"from": {"x": p[1], "y": p[2]}, "to": safe}, "recommendationId": "m1"},
        {"type": "path", "style": "alternative", "space": "FRAME", "startMs": 7500, "endMs": 14000, "label": "Recule derrière la vague", "geometry": {"points": [{"x": 0.5, "y": 0.5}, {"x": 0.42, "y": 0.58}, {"x": 0.33, "y": 0.66}]}, "recommendationId": "m1"},
        {"type": "click", "style": "alternative", "space": "FRAME", "startMs": 7500, "endMs": 14000, "label": "Clic droit ici", "geometry": {"at": {"x": 0.33, "y": 0.66}}, "recommendationId": "m1"},
    ]
    moment = {
        "id": "m1", "title": "Mort isolée : 1 contre 2 sans vision", "contextStartMs": 2000, "slowdownStartMs": 6000, "decisionMs": 8000, "endMs": 14000,
        "slowdownRate": 0.5,
        "observations": ["2 ennemis à portée d'engagement pour aucun allié.", f"{enemy_near[0]} arrivé par le nord-est 2 s avant.", "Vie lue à l'écran : 34 %."],
        "observation": "",
        "chips": [{"text": "1 contre 2", "tone": "bad"}, {"text": "Niv. 7 vs 8,5", "tone": "warn"}, {"text": "Sans balise", "tone": "bad"}, {"text": "34 % de vie", "tone": "bad"}],
        "alternative": "Reculer derrière ta vague (si les ennemis disparus ne sont pas revus)",
        "advice": "Quand 2 ennemis ont disparu de la minimap, recule d'un cran avant d'avancer.",
        "confidence": "Moyenne", "origin": "Faits mesurés (timeline Riot) + suivi minimap",
    }
    # Leçon en 4 temps calculée par le vrai code de l'appli (momentStory.ts) sur le suivi : décision recalée, mesures.
    death_ms = 11000
    inp = os.path.join(tmp, "story-in.json")
    json.dump({"kind": "MISTAKE", "observations": moment["observations"], "interpretation": "Tu avançais seul alors que des ennemis manquaient sur la minimap.",
               "alternative": {"label": "Reculer derrière ta vague", "conditions": "tant que les ennemis disparus ne sont pas revus"}, "advice": moment["advice"],
               "evidence": {"type": "riot_death", "facts": {"deathTimerSec": 28, "objectiveLost": {"label": "le dragon", "after": 40}}}}, open(inp, "w"))
    npx = "npx.cmd" if os.name == "nt" else "npx"
    st = json.loads(subprocess.run([npx, "tsx", os.path.join(ROOT, "..", "scripts", "story-demo.ts"), tj, roster, str(death_ms), inp],
                                   check=True, capture_output=True, text=True, cwd=os.path.join(ROOT, "..")).stdout)
    print("décision", st["decisionMs"], "recalée" if st["refined"] else "par défaut", json.dumps(st["story"]["beats"], ensure_ascii=False, indent=1))
    moment.update({"decisionMs": st["decisionMs"], "slowdownStartMs": max(2000, st["decisionMs"] - 2000), "story": st["story"]})
    for a in anns:
        if a["style"] == "alternative":
            a["startMs"] = st["decisionMs"]
    items = [
        {"mode": "card", "seconds": 5, "title": "Ranked Ahri — mid", "subtitle": "3 moments à revoir · faits mesurés par la timeline Riot",
         "stats": [{"label": "Champion", "value": "Ahri", "color": [240, 240, 250]}, {"label": "Résultat", "value": "Défaite", "color": [248, 113, 113]},
                   {"label": "K / D / A", "value": "4 / 7 / 6", "color": [89, 213, 255]}, {"label": "Durée", "value": "31 min", "color": [240, 240, 250]}],
         "sections": [{"label": "Les erreurs les plus coûteuses", "color": [248, 113, 113], "lines": ["08:12 — Mort isolée : 1 contre 2 sans vision", "17:40 — Placement risqué sans mort : 3 ennemis disparus"]},
                      {"label": "Au programme", "lines": ["1. 08:12 — Mort isolée : 1 contre 2 sans vision", "2. 17:40 — Placement risqué sans mort", "3. 24:03 — Dragon perdu pendant ton retour"]}],
         "footer": FOOT},
        {"mode": "card", "layout": "chapter", "seconds": 2.5, "title": "Moment 1/3", "subtitle": "Décision à revoir · 08:12 en jeu", "headline": moment["title"],
         "color": [211, 74, 255], "index": 0, "count": 3, "footer": FOOT},
        {"video": video, "startMs": 2000, "endMs": 14000, "minimap": mm, "footer": f"CoachGG · Moment 1/3 · {moment['title']}", "annotations": anns, "moments": [moment]},
        {"mode": "card", "layout": "report", "seconds": 9, "title": "Bilan de la partie", "subtitle": "Établi à partir des moments détectés",
         "summary": "3 moments à revoir, dont 1 mort évitable et 1 placement risqué sans mort. Erreur qui revient : avancer sans savoir où sont les ennemis.",
         "priorities": [{"title": "Placement", "drill": "Regarde la minimap toutes les 5 s quand tu avances : compte les ennemis visibles avant chaque pas."},
                        {"title": "Vision", "drill": "Pose une balise avant d'entrer dans la jungle adverse, jamais après."},
                        {"title": "Ressources", "drill": "Rentre dès que tu as l'or d'un objet complet et que ta vague est poussée."}],
         "goal": "Moins de 3 morts isolées dans la prochaine partie.",
         "sections": [{"label": "En bref", "lines": ["3 moments à revoir, dont 1 mort évitable et 1 placement risqué sans mort. Erreur qui revient : avancer sans savoir où sont les ennemis."]},
                      {"label": "3 priorités", "color": [251, 191, 36], "lines": ["Placement : regarde la minimap toutes les 5 s en avançant.", "Vision : pose une balise avant d'entrer dans la jungle adverse.", "Ressources : rentre dès que tu as l'or d'un objet."]},
                      {"label": "Objectif pour la prochaine partie", "color": [52, 211, 153], "lines": ["Moins de 3 morts isolées."]}],
         "footer": FOOT},
    ]
    spec = {"mode": "recap", "out": out, "width": 1920, "height": 1080, "items": items}
    sp = os.path.join(tmp, "spec.json")
    json.dump(spec, open(sp, "w"))
    if "--spec-out" in sys.argv:  # spec seule (mise au point du montage : liamsi/montage/render.mjs --stills)
        json.dump(spec, open(sys.argv[sys.argv.index("--spec-out") + 1], "w"))
        return
    if "--vertical" in sys.argv:
        spec["format"] = "vertical"
        json.dump(spec, open(sp, "w"))
    # --liamsi : nouveau moteur de montage (liamsi/montage/render.mjs) au lieu de l'ancien rendu Python.
    cmd = ["node", os.path.join(ROOT, "..", "liamsi", "montage", "render.mjs"), sp] if "--liamsi" in sys.argv else [sys.executable, os.path.join(ROOT, "render_clip.py"), sp]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        print(r.stderr[-800:])
        sys.exit(1)
    print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else "ok")
    if frames_dir:
        os.makedirs(frames_dir, exist_ok=True)
        for t in (0.4, 1.0, 4.0, 5.3, 6.0, 7.2, 9.0, 12.0, 15.0, 18.0, 21.0, 25.0, 28.0, 30.5, 33.0, 37.0):
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", out, "-frames:v", "1", os.path.join(frames_dir, f"t{t:05.1f}.png")])


if __name__ == "__main__":
    main()
