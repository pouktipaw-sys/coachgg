"""Mesure le suivi des champions et la lecture de la vie sur les vidéos « suivi » du banc d'essai (labels.json → tracking).

    python analysis/bench/run_track_bench.py <dossier> [--model fichier.onnx] [--out rapport.json]

Par vidéo : part des positions visibles retrouvées (rappel), part attribuée au BON champion (identification),
erreur de position (% de la largeur de la minimap), erreur sur la vie (points de %).
"""
import json
import math
import os
import subprocess
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TRACK = os.path.join(HERE, "..", "track.py")
TOL = 0.035  # 3,5 % de la minimap ≈ une demi-icône


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", path], capture_output=True, text=True).stdout
    j = json.loads(out)
    return j["streams"][0]["width"], j["streams"][0]["height"], float(j["format"]["duration"])


def nearest(points, t):
    if not points:
        return None
    ts = np.array([p[0] for p in points])
    i = int(np.argmin(np.abs(ts - t)))
    return points[i] if abs(points[i][0] - t) <= 0.13 else None


def main():
    d = sys.argv[1]
    model = sys.argv[sys.argv.index("--model") + 1] if "--model" in sys.argv else None
    out_path = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else None
    labels = json.load(open(os.path.join(d, "labels.json")))
    rows = []
    tot = {"visible": 0, "found": 0, "right": 0, "errs": [], "hp_errs": [], "false": 0, "outputs": 0}
    for name, lab in labels.items():
        trk = lab.get("tracking")
        if not trk:
            continue
        path = os.path.join(d, name)
        w, h, dur = probe(path)
        mm = lab["minimap"]
        with tempfile.TemporaryDirectory() as tmp:
            roster = os.path.join(tmp, "roster.json")
            json.dump(trk["roster"], open(roster, "w"))
            res_path = os.path.join(tmp, "tracks.json")
            cmd = [sys.executable, TRACK, "--video", path, "--width", str(w), "--height", str(h), "--duration-ms", str(int(dur * 1000)),
                   "--minimap", ",".join(str(mm[k]) for k in "xywh"), "--roster", roster, "--out", res_path, "--fps", "4"]
            if model:
                cmd += ["--model", model]
            r = subprocess.run(cmd, capture_output=True, text=True)
            if r.returncode != 0:
                print("ÉCHEC", name, r.stderr[-400:])
                continue
            res = json.load(open(res_path))
        visible = found = right = false = outputs = 0
        errs = []
        # Pour chaque instant analysé (4 i/s) et chaque champion visible : retrouvé (par n'importe quelle piste) et bien nommé ?
        all_out = [(c, p) for c, pts in res["tracks"].items() for p in pts]
        times = sorted({round(p[0], 2) for _, p in all_out}) or [round(k / 4, 2) for k in range(int(dur * 4))]
        for t in [k / 4 for k in range(int(dur * 4))]:
            outs_t = [(c, p) for c, p in all_out if abs(p[0] - t) < 0.01]
            outputs += len(outs_t)
            matched = set()
            for champ, pts in trk["tracks"].items():
                g = nearest(pts, t)
                if not g or not g[3]:
                    continue
                visible += 1
                own = res["tracks"].get(champ)
                mine = nearest(own, t) if own else None
                if mine and abs(mine[0] - t) < 0.01 and math.hypot(mine[1] - g[1], mine[2] - g[2]) <= TOL:
                    right += 1
                    found += 1
                    errs.append(math.hypot(mine[1] - g[1], mine[2] - g[2]))
                    matched.add(champ)
                elif any(math.hypot(p[1] - g[1], p[2] - g[2]) <= TOL for _, p in outs_t):
                    found += 1
            # Sorties placées loin de tout champion visible : fausses alertes.
            for c, p in outs_t:
                if not any((g := nearest(pts, t)) and g[3] and math.hypot(p[1] - g[1], p[2] - g[2]) <= TOL for pts in trk["tracks"].values()):
                    false += 1
        hp_errs = []
        if res.get("hp"):
            for t, v in res["hp"]:
                g = nearest(trk["hp"], t)
                if g:
                    hp_errs.append(abs(v - g[1]))
        row = {
            "vidéo": name, "rappel": round(found / max(1, visible), 3), "identification": round(right / max(1, visible), 3),
            "fausses_positions": round(false / max(1, outputs), 3),
            "erreur_position_pct": round(100 * float(np.mean(errs)), 2) if errs else None,
            "vie_erreur_pts": round(100 * float(np.mean(hp_errs)), 1) if hp_errs else None,
            "taille_icônes": res.get("iconSize"), "hud": res["stats"]["hud"].get("ok"),
        }
        rows.append(row)
        print(json.dumps(row, ensure_ascii=False), flush=True)
        tot["visible"] += visible
        tot["found"] += found
        tot["right"] += right
        tot["false"] += false
        tot["outputs"] += outputs
        tot["errs"] += errs
        tot["hp_errs"] += hp_errs
    summary = {
        "rappel": round(tot["found"] / max(1, tot["visible"]), 3),
        "identification": round(tot["right"] / max(1, tot["visible"]), 3),
        "fausses_positions": round(tot["false"] / max(1, tot["outputs"]), 3),
        "erreur_position_pct": round(100 * float(np.mean(tot["errs"])), 2) if tot["errs"] else None,
        "vie_erreur_pts": round(100 * float(np.mean(tot["hp_errs"])), 1) if tot["hp_errs"] else None,
        "positions_vérifiées": tot["visible"],
    }
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    if out_path:
        json.dump({"résumé": summary, "vidéos": rows}, open(out_path, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
