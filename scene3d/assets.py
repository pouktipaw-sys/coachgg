"""Télécharge les ressources CC0 de Poly Haven (modèles glTF, textures PBR, HDRI) dans assets/."""
import hashlib, json, os, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
MODELS = {"desk_lamp_arm_01": "2k", "potted_plant_02": "2k"}
TEXTURES = {"wood_table_001": "4k", "dark_brick_wall": "4k", "grey_plaster_02": "2k", "fabric_pattern_05": "2k", "fabric_leather_02": "2k"}
MAPS = ("Diffuse", "nor_gl", "Rough", "Displacement", "AO")
HDRIS = {"shanghai_bund": "8k"}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"}), timeout=120).read()


def files(asset):
    return json.loads(get(f"https://api.polyhaven.com/files/{asset}"))


def jobs():
    for a, r in MODELS.items():
        g = files(a)["gltf"][r]["gltf"]
        yield f"{a}/{a}.gltf", g
        for p, i in g["include"].items():
            yield f"{a}/{p}", i
    for a, r in TEXTURES.items():
        f = files(a)
        for m in MAPS:
            if m in f:
                yield f"{a}/{m}.jpg", f[m][r]["jpg"]
    for a, r in HDRIS.items():
        yield f"{a}.hdr", files(a)["hdri"][r]["hdr"]


def fetch(job):
    path, info = os.path.join(ROOT, job[0]), job[1]
    if not (os.path.exists(path) and os.path.getsize(path) == info["size"]):
        data = get(info["url"])
        if hashlib.md5(data).hexdigest() != info["md5"]:
            raise RuntimeError(f"somme de contrôle incorrecte : {job[0]}")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)
    return job[0], info["size"]


if __name__ == "__main__":
    with ThreadPoolExecutor(8) as pool:
        for name, size in pool.map(fetch, list(jobs())):
            print(f"{size / 1e6:7.1f} Mo  {name}")
