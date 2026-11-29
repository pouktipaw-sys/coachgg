"""Entraîne le détecteur de champions sur la minimap (modèle maison, ~0,2 M paramètres) et l'exporte en ONNX.

    python analysis/vision/train_minimap.py [--steps 6000] [--out analysis/vision/models/minimap_champs.onnx]

Dépendance d'entraînement uniquement : PyTorch (analysis/requirements-train.txt). L'analyse, elle, lit le fichier ONNX
avec OpenCV (cv2.dnn) : aucune dépendance en plus chez l'utilisateur, tourne sur un processeur ordinaire.

Principe (« CenterNet » miniature) : pour chaque case de 4×4 px, probabilité qu'un centre d'icône s'y trouve, pour
chacune des 3 équipes (toi, allié, ennemi), + décalage du centre à l'intérieur de la case.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from synth_minimap import TEAMS, load_assets, render  # noqa: E402
from minimap_track import decode  # noqa: E402  (même décodage qu'à l'analyse)

S = 256
STRIDE = 4
G = S // STRIDE
MIN_VISIBLE = 0.35


def cbr(i, o, s=1):
    return nn.Sequential(nn.Conv2d(i, o, 3, s, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))


class MinimapNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.s1 = nn.Sequential(cbr(3, 16, 2), cbr(16, 24))           # 128
        self.s2 = nn.Sequential(cbr(24, 32, 2), cbr(32, 32))          # 64
        self.s3 = nn.Sequential(cbr(32, 64, 2), cbr(64, 64))          # 32
        self.s4 = nn.Sequential(cbr(64, 96, 2), cbr(96, 96), cbr(96, 96))  # 16
        self.u3 = cbr(96 + 64, 64)
        self.u2 = cbr(64 + 32, 48)
        self.heat = nn.Sequential(cbr(48, 32), nn.Conv2d(32, 3, 1))
        self.off = nn.Sequential(cbr(48, 32), nn.Conv2d(32, 2, 1))
        self.heat[-1].bias.data.fill_(-2.2)

    def forward(self, x):
        a = self.s1(x)
        b = self.s2(a)
        c = self.s3(b)
        d = self.s4(c)
        u = self.u3(torch.cat([F.interpolate(d, scale_factor=2.0, mode="nearest"), c], 1))
        u = self.u2(torch.cat([F.interpolate(u, scale_factor=2.0, mode="nearest"), b], 1))
        return torch.cat([torch.sigmoid(self.heat(u)), self.off(u)], 1)  # [B, 5, 64, 64]


def targets(labels):
    heat = np.zeros((3, G, G), np.float32)
    off = np.zeros((2, G, G), np.float32)
    msk = np.zeros((G, G), np.float32)
    yy, xx = np.mgrid[0:G, 0:G]
    for l in labels:
        if l["visible"] < MIN_VISIBLE:
            continue
        cx, cy = l["x"] * G, l["y"] * G
        ix, iy = min(G - 1, int(cx)), min(G - 1, int(cy))
        sigma = max(0.7, l["d"] * G / 6)
        g = np.exp(-((xx - ix) ** 2 + (yy - iy) ** 2) / (2 * sigma ** 2))
        t = TEAMS.index(l["team"])
        heat[t] = np.maximum(heat[t], g)
        heat[t, iy, ix] = 1.0
        off[:, iy, ix] = (cx - ix, cy - iy)
        msk[iy, ix] = 1.0
    return heat, off, msk


def to_tensor(img):
    return torch.from_numpy(img[..., ::-1].astype(np.float32).transpose(2, 0, 1).copy() / 255.0)


class Synth(torch.utils.data.IterableDataset):
    def __init__(self, seed):
        self.seed = seed

    def __iter__(self):
        info = torch.utils.data.get_worker_info()
        rng = np.random.default_rng(self.seed + (info.id if info else 0) * 9973 + int(time.time()))
        load_assets()
        while True:
            img, lab = render(rng, S)
            h, o, m = targets(lab)
            yield to_tensor(img), torch.from_numpy(h), torch.from_numpy(o), torch.from_numpy(m)


def focal(pred, gt):
    pred = pred.clamp(1e-4, 1 - 1e-4)
    pos = gt.eq(1).float()
    neg = 1 - pos
    pl = torch.log(pred) * (1 - pred) ** 2 * pos
    nl = torch.log(1 - pred) * pred ** 2 * (1 - gt) ** 4 * neg
    n = pos.sum().clamp(min=1)
    return -(pl.sum() + nl.sum()) / n


def evaluate(model, n=400, seed=12345):
    """Précision / rappel (centre à moins d'un demi-diamètre d'icône), équipe correcte, erreur de position (% de la carte)."""
    model.eval()
    rng = np.random.default_rng(seed)
    tp = fp = fn = team_ok = 0
    errs = []
    with torch.no_grad():
        for _ in range(n):
            img, lab = render(rng, S)
            out = model(to_tensor(img)[None])[0].numpy()
            dets = decode(out)
            truth = [l for l in lab if l["visible"] >= MIN_VISIBLE]
            used = set()
            for l in truth:
                best = None
                for k, (x, y, t, s) in enumerate(dets):
                    if k in used:
                        continue
                    dist = math.hypot(x - l["x"], y - l["y"])
                    if dist <= l["d"] / 2 and (best is None or dist < best[0]):
                        best = (dist, k, t)
                if best:
                    used.add(best[1])
                    tp += 1
                    team_ok += best[2] == l["team"]
                    errs.append(best[0])
                else:
                    fn += 1
            fp += len(dets) - len(used)
    model.train()
    return {
        "précision": round(tp / max(1, tp + fp), 4), "rappel": round(tp / max(1, tp + fn), 4),
        "équipe_correcte": round(team_ok / max(1, tp), 4), "erreur_position_pct": round(100 * float(np.mean(errs)) if errs else 0, 3),
        "icônes": tp + fn,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--steps", type=int, default=6000)
    ap.add_argument("--batch", type=int, default=24)
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--out", default=os.path.join(HERE, "models", "minimap_champs.onnx"))
    ap.add_argument("--resume", default="")
    a = ap.parse_args()
    torch.set_num_threads(max(1, (os.cpu_count() or 4) - a.workers + 1))
    torch.manual_seed(0)
    model = MinimapNet()
    if a.resume:
        model.load_state_dict(torch.load(a.resume))
    print("paramètres :", sum(p.numel() for p in model.parameters()), flush=True)
    dl = torch.utils.data.DataLoader(Synth(1), batch_size=a.batch, num_workers=a.workers, persistent_workers=a.workers > 0)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=a.steps, pct_start=0.1)
    ckpt = a.out.replace(".onnx", ".pt")
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    t0 = time.time()
    run = 0.0
    for step, (x, h, o, m) in enumerate(dl, 1):
        y = model(x)
        lh = focal(y[:, :3], h)
        lo = (F.l1_loss(y[:, 3:5], o, reduction="none").sum(1) * m).sum() / m.sum().clamp(min=1)
        loss = lh + lo
        opt.zero_grad()
        loss.backward()
        opt.step()
        sched.step()
        run = 0.98 * run + 0.02 * float(loss) if step > 1 else float(loss)
        if step % 100 == 0:
            print(f"pas {step}/{a.steps}  perte {run:.3f}  {time.time() - t0:.0f} s", flush=True)
        if step % 1000 == 0 or step == a.steps:
            torch.save(model.state_dict(), ckpt)
            print("éval :", json.dumps(evaluate(model, 150), ensure_ascii=False), flush=True)
        if step >= a.steps:
            break
    model.eval()
    final = evaluate(model, 500)
    print("éval finale :", json.dumps(final, ensure_ascii=False), flush=True)
    torch.onnx.export(model, torch.zeros(1, 3, S, S), a.out, input_names=["image"], output_names=["out"], opset_version=13, dynamo=False)
    json.dump({"input": S, "stride": STRIDE, "teams": TEAMS, "eval_synthetique": final, "steps": a.steps}, open(a.out.replace(".onnx", ".json"), "w"), ensure_ascii=False, indent=1)
    print("exporté :", a.out, flush=True)


if __name__ == "__main__":
    main()
