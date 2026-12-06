import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const plan = require("../../liamsi/montage/plan.cjs");
const geo = require("../../liamsi/montage/geometry.cjs");

const moment = {
  id: "m1",
  title: "Mort isolée",
  contextStartMs: 2000,
  slowdownStartMs: 6000,
  decisionMs: 8000,
  endMs: 14000,
  slowdownRate: 0.5,
  advice: "Recule d'un cran avant d'avancer.",
  alternative: "Reculer derrière ta vague",
};
const clip = { video: "x.mp4", startMs: 2000, endMs: 14000, moments: [moment], annotations: [] };

describe("Liamsi — plan de montage", () => {
  it("ralentit avant la décision, met en pause puis montre la conséquence", () => {
    const p = plan.planClip(clip);
    const phases = [...new Set(p.frames.map((f: { phase: string }) => f.phase))];
    expect(phases).toEqual(["context", "slow", "freeze", "consequence"]);
    // ~2 s de ralenti ×0,5 = ~4 s à l'écran ; 4 s de contexte, ~6 s de conséquence, plus la pause (rampes comprises).
    const fz = plan.freezeSeconds(moment);
    expect(Math.abs(p.seconds - (4 + 4 + fz + 6))).toBeLessThan(0.8);
    // la pause montre toujours l'instant de la décision
    expect(p.frames.filter((f: { phase: string }) => f.phase === "freeze").every((f: { src: number }) => f.src === 8000)).toBe(true);
  });

  it("piste son : jeu normal, ralenti feutré, silence pendant la pause, de même durée que l'image", () => {
    const p = plan.planClip(clip);
    const kinds = p.audio.map((a: { kind: string }) => a.kind).filter((k: string, i: number, all: string[]) => k !== all[i - 1]);
    expect(kinds).toEqual(["normal", "slow", "silence", "slow", "normal"]); // relance douce après la pause
    const total = p.audio.reduce((s: number, a: { sec: number }) => s + a.sec, 0);
    expect(total).toBeCloseTo(p.seconds, 2);
  });

  it("rampe de vitesse : on freine en entrant dans le ralenti, encore avant la décision, puis on relance", () => {
    const r = (t: number) => plan.rateAt([moment], t).rate;
    expect(r(5999)).toBe(1);
    expect(r(6000)).toBeCloseTo(1, 5); // pas de saut brutal
    expect(r(6250)).toBeGreaterThan(0.5);
    expect(r(6250)).toBeLessThan(1);
    expect(r(7000)).toBeCloseTo(0.5, 5);
    expect(r(7990)).toBeLessThan(0.3); // virgule dramatique juste avant la pause
    expect(r(8000)).toBeCloseTo(0.5, 5); // reprise depuis le ralenti…
    expect(r(8300)).toBeGreaterThan(0.5);
    expect(r(9000)).toBe(1); // …jusqu'à la vitesse normale
    const p = plan.planClip(clip);
    const rates = p.frames.filter((f: { phase: string }) => f.phase !== "freeze").map((f: { rate: number }) => f.rate);
    for (let i = 1; i < rates.length; i++) if (p.frames[i].phase === p.frames[i - 1].phase) expect(Math.abs(rates[i] - rates[i - 1])).toBeLessThan(0.08);
  });

  it("la pause laisse le temps de lire : plus longue avec un long conseil, bornée", () => {
    expect(plan.freezeSeconds({ advice: "", alternative: "" })).toBe(5);
    const long = { advice: Array(40).fill("mot").join(" "), alternative: "x" };
    expect(plan.freezeSeconds(long)).toBe(11);
  });

  it("karaoké : un mot après l'autre, dans la fenêtre demandée, plus long sur la ponctuation", () => {
    const w = plan.karaokeTimes("Recule, puis avance", 2, 5);
    expect(w.map((x: { word: string }) => x.word)).toEqual(["Recule,", "puis", "avance"]);
    expect(w[0].s).toBe(2);
    expect(w[2].e).toBeCloseTo(5, 2);
    expect(w[0].e - w[0].s).toBeGreaterThan(w[1].e - w[1].s);
  });

  it("taille de sortie : 1920 de large au plus, jamais au-dessus de la source ; vertical 1080 × 1920", () => {
    expect(plan.outSize(3840, 2160)).toMatchObject({ w: 1920, h: 1080, designW: 1920 });
    expect(plan.outSize(1280, 720)).toMatchObject({ w: 1280, h: 720, designW: 1920, designH: 1080 });
    expect(plan.outSize(1920, 1080, "vertical")).toMatchObject({ w: 1080, h: 1920 });
  });

  it("récap : parties enchaînées sans trou, bruitages aux temps forts", () => {
    const r = plan.planRecap([{ mode: "card", seconds: 5, title: "Intro" }, { mode: "card", layout: "chapter", seconds: 2.5 }, clip, { mode: "card", layout: "report", seconds: 9 }]);
    expect(r.parts.map((p: { kind: string }) => p.kind)).toEqual(["intro", "chapter", "clip", "report"]);
    for (let i = 1; i < r.parts.length; i++) expect(r.parts[i].start).toBeCloseTo(r.parts[i - 1].start + r.parts[i - 1].frames / 30, 5);
    const clipPart = r.parts[2];
    expect(clipPart.cues.map((c: { sfx: string }) => c.sfx)).toEqual(["whoosh", "swish", "hit", "click"]);
    // zoom choc : la poussée puis l'impact, calés sur la pause, et le panneau seulement après la virgule dramatique
    const first = clipPart.clip.frames.findIndex((f: { phase: string }) => f.phase === "freeze");
    expect(clipPart.cues[1].t).toBeCloseTo(clipPart.start + first / 30 + plan.CRASH.pre, 5);
    expect(clipPart.cues[2].t).toBeCloseTo(clipPart.start + first / 30 + plan.CRASH.impact, 5);
    expect(plan.CRASH.panel - plan.CRASH.impact).toBeGreaterThanOrEqual(0.3);
    expect(r.parts[3].seconds).toBeCloseTo(9 + 2.2, 5); // signature de fin
    const rp = plan.planRecap([{ mode: "card", layout: "report", seconds: 9, priorities: [{}, {}, {}] }]);
    expect(rp.parts[0].cues.filter((c: { sfx: string }) => c.sfx === "daf-tak")).toHaveLength(3); // un coup par priorité
  });
});

describe("Liamsi — géométrie des annotations (identique au lecteur)", () => {
  const g = { points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], times: [0, 1000, 4000] };
  it("trajet horodaté : avancement, et champion « non vu » après un trou de suivi", () => {
    expect(geo.timedProgress(g, 500)).toBeCloseTo(0.25, 5);
    expect(geo.timedProgress(g, 2500)).toBeCloseTo(0.75, 5);
    expect(geo.timedState(g, 2500).hidden).toBe(true); // 3 s entre deux positions
    expect(geo.timedState(g, 500).hidden).toBe(false);
  });
  it("dessin progressif et fondu de sortie", () => {
    const a = { startMs: 1000, endMs: 5000 };
    expect(geo.drawProgress(a, 500)).toBe(0);
    expect(geo.drawProgress(a, 1750)).toBeCloseTo(0.5, 5);
    expect(geo.fade(a, 4850)).toBeCloseTo(0.5, 5);
    expect(geo.fade(a, 6000)).toBe(0);
  });
  it("point le long d'une polyligne", () => {
    const { p } = geo.pointAlong([[0, 0], [10, 0], [10, 10]], 0.75);
    expect(p[0]).toBeCloseTo(10, 5);
    expect(p[1]).toBeCloseTo(5, 5);
  });
});
