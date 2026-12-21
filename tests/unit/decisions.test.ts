import { describe, expect, it } from "vitest";
import { decisionScore, deathReplay, matchDecisions } from "@/lib/decisions";
import { duoReport } from "@/lib/duo";
import { twinGaps } from "@/lib/twin";
import type { CompactTimeline, DeathFacts } from "@/lib/riot/timelineFacts";
import type { BenchComparison } from "@/lib/riot/meta";

const facts = (over: Partial<DeathFacts>): DeathFacts => ({
  t: 600_000, pos: { x: 9000, y: 9000 }, killer: "Zed", enemiesInvolved: 1, enemies: [], alliesNear: [], nearestAlly: null, wardsLast3min: 1,
  enemyHalf: false, tradedBack: false, objectiveLost: null, goldDiff: 0, safePoint: { x: 7000, y: 7000 }, levels: { me: 8, enemies: 8 },
  unspentGold: 300, deathTimerSec: 20, objectivesUp: [], decision: { t: 597_000, basis: "approach", enemy: "Zed", distance: 1200 }, ...over,
});

describe("score de décision", () => {
  it("seul contre 3, sans balise chez l'adversaire, objectif perdu : erreur", () => {
    const s = decisionScore(facts({ enemiesInvolved: 3, enemyHalf: true, wardsLast3min: 0, objectiveLost: { kind: "DRAGON", label: "le dragon", after: 20 } }));
    expect(s.verdict).toBe("erreur");
    expect(s.score).toBe(0);
    expect(s.factors.map((f) => f.label)).toEqual(["Seul contre 3", "Moitié adverse sans balise", "Objectif perdu juste après"]);
  });
  it("échange en combat à nombre égal : bonne décision", () => {
    const s = decisionScore(facts({ enemiesInvolved: 2, tradedBack: true, alliesNear: [{ champion: "Jinx", distance: 800, pos: { x: 0, y: 0 } }, { champion: "Leona", distance: 600, pos: { x: 0, y: 0 } }] }));
    expect(s.verdict).toBe("bonne");
    expect(s.score).toBe(10);
  });
  it("mort sans facteur particulier : 6/10", () => expect(decisionScore(facts({})).score).toBe(6));
});

// Timeline simulée : toi (pid 1, équipe bleue) avances vers le milieu ; Zed (pid 6) arrive et te tue à 10:00.
const tl: CompactTimeline = {
  v: 2,
  participants: [{ pid: 1, puuid: "me", teamId: 100, champion: "Ahri" }, { pid: 6, puuid: "zed", teamId: 200, champion: "Zed" }, { pid: 2, puuid: "mate", teamId: 100, champion: "Jinx" }],
  frames: [
    { t: 540_000, pos: { "1": { x: 6000, y: 6000 }, "6": { x: 11000, y: 11000 }, "2": { x: 12000, y: 2000 } }, gold: {} },
    { t: 600_000, pos: { "1": { x: 7400, y: 7400 }, "6": { x: 7500, y: 7500 }, "2": { x: 12000, y: 2000 } }, gold: {} },
    { t: 660_000, pos: { "1": { x: 400, y: 400 }, "6": { x: 7500, y: 7500 }, "2": { x: 12000, y: 2000 } }, gold: {} },
  ],
  kills: [{ t: 600_000, pos: { x: 7400, y: 7400 }, killer: 6, victim: 1, assists: [] }],
  objectives: [],
  wards: [],
};

describe("rejoue ta mort autrement", () => {
  it("trajets, instant de décision et alternative qui recule vers la base", () => {
    const r = deathReplay(tl, "me", tl.kills[0]!)!;
    expect(r.times.at(-1)).toBe(600_000);
    expect(r.times[1]! - r.times[0]!).toBe(500);
    expect(r.tracks.map((t) => t.side)).toEqual(["me", "enemy"]);
    expect(r.decisionT).toBeLessThan(600_000);
    const k0 = r.times.findIndex((t) => t >= r.decisionT);
    const me = r.tracks[0]!.points;
    // Avant la décision : même trajet ; après : l'alternative se rapproche de la base (0,0) au lieu d'avancer.
    expect(r.alternative[k0]).toEqual(me[k0]);
    expect(r.alternative.at(-1)!.x).toBeLessThan(me[k0]!.x);
    expect(me.at(-1)!.x).toBeGreaterThan(r.alternative.at(-1)!.x);
  });
  it("plusieurs options, mesurées contre les trajets réels des ennemis", () => {
    const r = deathReplay(tl, "me", tl.kills[0]!)!;
    expect(r.options.length).toBeGreaterThanOrEqual(2);
    const moves = r.options.map((o) => o.move);
    expect(moves).toContain("retreat");
    expect(moves).toContain("regroup");
    const retreat = r.options.find((o) => o.move === "retreat")!;
    expect(retreat.title).toMatch(/^Reculer sous ta tour/);
    expect(retreat.path).toHaveLength(r.times.length);
    expect(retreat.steps[0]).toContain("Zed");
    expect(retreat.steps.join(" ")).toMatch(/\d+:\d{2}/);
    expect(r.options.find((o) => o.move === "regroup")!.title).toBe("Te regrouper avec Jinx");
  });
  it("rentrer acheter proposé avec beaucoup d'or en poche", () => {
    const rich = { ...tl, frames: tl.frames.map((f) => ({ ...f, cur: { "1": 2000 } })) };
    const r = deathReplay(rich, "me", rich.kills[0]!)!;
    expect(r.options.map((o) => o.move)).toContain("recall");
  });
  it("ne propose pas de reculer sous une tour déjà détruite", () => {
    const base = deathReplay(tl, "me", tl.kills[0]!)!.options.find((o) => o.move === "retreat")!;
    expect(base.title).toBe("Reculer sous ta tour extérieure du milieu");
    const gone: CompactTimeline = { ...tl, objectives: [{ t: 300_000, kind: "TOWER", team: 200, pos: { x: 5846, y: 6396 } }] };
    const r = deathReplay(gone, "me", gone.kills[0]!)!.options.find((o) => o.move === "retreat")!;
    expect(r.title).not.toContain("extérieure du milieu");
  });
  it("à 3 ennemis ou plus : jouer à l'opposé", () => {
    const three: CompactTimeline = {
      ...tl,
      participants: [...tl.participants, { pid: 7, puuid: "e2", teamId: 200, champion: "Lux" }, { pid: 8, puuid: "e3", teamId: 200, champion: "Vi" }],
      frames: tl.frames.map((f) => ({ ...f, pos: { ...f.pos, "7": f.pos["6"]!, "8": f.pos["6"]! } })),
      kills: [{ ...tl.kills[0]!, assists: [7, 8] }],
    };
    const r = deathReplay(three, "me", three.kills[0]!)!;
    const all = r.options.map((o) => o.move);
    expect(all.length).toBeLessThanOrEqual(3);
    expect(all).toContain("opposite");
    expect(r.options.find((o) => o.move === "opposite")!.steps.join(" ")).toContain("3 ennemis");
  });
  it("objectif perdu juste après : attendre l'équipe", () => {
    const obj: CompactTimeline = { ...tl, objectives: [{ t: 620_000, kind: "DRAGON", team: 200 }] };
    const r = deathReplay(obj, "me", obj.kills[0]!)!;
    const w = r.options.find((o) => o.move === "wait")!;
    expect(w.title).toBe("Attendre ton équipe avant le dragon");
    expect(r.options[0]!.move).toMatch(/regroup|wait|retreat/);
  });
  it("toutes les morts de la partie avec la moyenne", () => {
    const m = matchDecisions(tl, "me");
    expect(m.deaths).toHaveLength(1);
    expect(m.average).toBe(m.deaths[0]!.score.score);
    expect(matchDecisions(tl, "inconnu").deaths).toEqual([]);
  });
});

describe("coach de duo", () => {
  const duoTl: CompactTimeline = {
    ...tl,
    frames: tl.frames.map((f) => ({ ...f, pos: { ...f.pos, "2": f.pos["1"]! } })),
    kills: [
      { t: 300_000, pos: { x: 1, y: 1 }, killer: 1, victim: 6, assists: [2] },
      { t: 600_000, pos: { x: 7400, y: 7400 }, killer: 6, victim: 1, assists: [] },
      { t: 605_000, pos: { x: 7400, y: 7400 }, killer: 6, victim: 2, assists: [] },
    ],
  };
  it("éliminations à deux, morts à deux, conseils", () => {
    const g = { win: true, timeline: duoTl, puuidA: "me", puuidB: "mate", championA: "Ahri", championB: "Jinx", roleA: "BOTTOM", roleB: "UTILITY" };
    const r = duoReport([g, { ...g, win: false }], { a: "Moi", b: "Lea" });
    expect(r).toMatchObject({ games: 2, wins: 1, winrate: 50, analysed: 2, jointKills: 2, doubleDeaths: 2, farDeathsA: 0 });
    expect(r.advice[0]).toContain("Vous mourez souvent ensemble");
    expect(r.bestPairs).toEqual([{ champions: "Ahri + Jinx", games: 2, wins: 1 }]);
  });
  it("sans timeline : conseil d'import", () => {
    const r = duoReport([{ win: true, timeline: null, puuidA: "a", puuidB: "b", championA: "A", championB: "B", roleA: null, roleB: null }], { a: "A", b: "B" });
    expect(r.advice[0]).toContain("Pas encore de timeline");
  });
});

describe("jumeau Challenger", () => {
  const row = (stat: BenchComparison["stat"], me: number, avg: number, better: boolean): BenchComparison => ({ stat, label: stat === "cs" ? "Sbires/min" : stat === "vision" ? "Vision/min" : "Morts", me, avg, better, beats: null, display: { me: String(me), avg: String(avg) } });
  it("plus gros écarts en objectifs concrets, puis le point fort", () => {
    const g = twinGaps([row("cs", 6, 9, false), row("deaths", 7, 4, false), row("vision", 1.2, 1, true)]);
    expect(g[0]).toBe("Morts : 7,0 contre 4,0 : c'est l'écart qui coûte le plus d'or et de temps.");
    expect(g[1]).toBe("Sbires : 6,0/min contre 9,0/min, soit environ 75 sbires de plus sur 25 minutes.");
    expect(g[2]).toContain("Point fort");
  });
});
