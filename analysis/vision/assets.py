"""Images officielles Riot (Data Dragon) mises en cache localement : minimap de la Faille et icônes des champions.

    python analysis/vision/assets.py [dossier]     (télécharge tout, ~3 Mo ; dossier par défaut : analysis/vision/.cache)

Utilisé pour générer les images d'entraînement (synth_minimap.py) et le banc d'essai. Les images ne sont pas
versionnées dans le dépôt (propriété de Riot Games) : elles sont téléchargées à la demande.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.request

DDRAGON = "https://ddragon.leagueoflegends.com"
HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DIR = os.path.join(HERE, ".cache")


def _get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "coachgg-analysis"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def fetch_all(out_dir: str = DEFAULT_DIR) -> dict:
    """Télécharge (si absent) la minimap et toutes les icônes ; renvoie {version, map, champions: {id: chemin}}."""
    os.makedirs(os.path.join(out_dir, "champions"), exist_ok=True)
    index_path = os.path.join(out_dir, "index.json")
    if os.path.exists(index_path):
        idx = json.load(open(index_path))
        if all(os.path.exists(p) for p in [idx["map"], *idx["champions"].values()]):
            return idx
    version = json.loads(_get(f"{DDRAGON}/api/versions.json"))[0]
    champs = json.loads(_get(f"{DDRAGON}/cdn/{version}/data/en_US/champion.json"))["data"]
    map_path = os.path.join(out_dir, "map11.png")
    if not os.path.exists(map_path):
        open(map_path, "wb").write(_get(f"{DDRAGON}/cdn/{version}/img/map/map11.png"))
    paths = {}
    for c in champs.values():
        p = os.path.join(out_dir, "champions", f"{c['key']}.png")
        if not os.path.exists(p):
            open(p, "wb").write(_get(f"{DDRAGON}/cdn/{version}/img/champion/{c['image']['full']}"))
        paths[c["key"]] = p
    idx = {
        "version": version, "map": map_path, "champions": paths,
        "names": {c["key"]: c["name"] for c in champs.values()},
        # Riot renvoie championName = identifiant Data Dragon (« MonkeyKing ») : correspondance vers la clé numérique.
        "byId": {**{c["name"].lower(): c["key"] for c in champs.values()}, **{c["id"].lower(): c["key"] for c in champs.values()}},
    }
    json.dump(idx, open(index_path, "w"))
    return idx


if __name__ == "__main__":
    i = fetch_all(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_DIR)
    print(f"Data Dragon {i['version']} : minimap + {len(i['champions'])} icônes")
