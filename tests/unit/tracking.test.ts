import { describe, expect, it } from "vitest";
import { danger, deathVision, trackingBrief, progressOf, retreatPoint, riskyMoments, riskyProposal, snapshots, trackedTrails, trackOutputSchema, type RosterEntry, type TrackOutput } from "@/lib/analysis/tracking";
import { inferSide } from "@/server/analysis/job";
import { momentChips } from "@/lib/analysis/chips";
import { recommendationInputSchema } from "@/lib/annotations/schema";

const roster: RosterEntry[] = [
  { champion: "Ahri", team: "ally", self: true },
  ...["Vi", "Garen", "Jinx", "Lulu"].map((c) => ({ champion: c, team: "ally" as const, self: false })),
  ...["Zed", "Lee Sin", "Darius", "Kai'Sa", "Nami"].map((c) => ({ champion: c, team: "enemy" as const, self: false })),
];

/** 60 s à 4 i/s. Ahri (équipe bleue) reste mid ; de 20 à 30 s elle avance chez l'ennemi où Zed et Lee Sin l'attendent. */
function game(opts: { hp?: (t: number) => number; enemiesSeen?: (c: string, t: number) => boolean } = {}): TrackOutput {
  const tracks: Record<string, number[][]> = {};
  const fps = 4;
  for (const r of roster) tracks[r.champion] = [];
  for (let i = 0; i < 60 * fps; i++) {
    const t = i / fps;
    const deep = t >= 20 && t < 30;
    const me = deep ? { x: 0.66, y: 0.34 } : { x: 0.5, y: 0.5 };
    tracks.Ahri!.push([t, me.x, me.y, 0.9, 0.6]);
    tracks.Jinx!.push([t, 0.85, 0.9, 0.9, 0.6]);
    tracks.Garen!.push([t, 0.1, 0.12, 0.9, 0.6]);
    const enemyPos: Record<string, { x: number; y: number }> = {
      Zed: deep ? { x: 0.7, y: 0.3 } : { x: 0.7, y: 0.2 },
      "Lee Sin": deep ? { x: 0.62, y: 0.3 } : { x: 0.8, y: 0.4 },
      Darius: { x: 0.15, y: 0.05 },
      "Kai'Sa": { x: 0.93, y: 0.8 },
      Nami: { x: 0.95, y: 0.78 },
    };
    for (const [c, p] of Object.entries(enemyPos)) {
      if (opts.enemiesSeen ? opts.enemiesSeen(c, t) : true) tracks[c]!.push([t, p.x, p.y, 0.9, 0.5]);
    }
  }
  return trackOutputSchema.parse({
    version: "track-0.1.0", fps, frames: 60 * fps, iconSize: 0.08, tracks, teams: null,
    hp: opts.hp ? Array.from({ length: 60 * fps }, (_, i) => [i / fps, opts.hp!(i / fps)]) : null,
    stats: { detections: 0, perFrame: 0, roster: 10, coverage: {}, hud: { ok: !!opts.hp } },
  });
}

describe("suivi des champions : danger et placement risqué", () => {
  it("avancée dans la moitié ennemie selon le côté", () => {
    expect(progressOf({ x: 0.05, y: 0.95 }, 100)).toBeCloseTo(0.05, 2);
    expect(progressOf({ x: 0.05, y: 0.95 }, 200)).toBeCloseTo(0.95, 2);
    expect(progressOf({ x: 0.5, y: 0.5 }, 100)).toBeCloseTo(0.5, 2);
  });

  it("instantanés : positions vues, ennemis non vus depuis plus de 8 s", () => {
    const tr = game({ enemiesSeen: (c, t) => !(["Darius", "Kai'Sa", "Nami"].includes(c) && t > 5) });
    const s = snapshots(tr, roster).find((x) => x.t === 25)!;
    expect(s.me).toMatchObject({ x: 0.66, y: 0.34 });
    expect(s.enemies.map((e) => e.name).sort()).toEqual(["Lee Sin", "Zed"]);
    expect(s.missing).toBe(3);
    expect(s.missingNames).toEqual(["Darius", "Kai'Sa", "Nami"]);
  });

  it("danger : faible au milieu sans ennemi, élevé avancé en infériorité", () => {
    const snaps = snapshots(game(), roster);
    const calm = danger(snaps.find((s) => s.t === 10)!, 100)!;
    const hot = danger(snaps.find((s) => s.t === 25)!, 100)!;
    expect(calm.score).toBeLessThan(0.3);
    expect(hot.enemiesNear).toBe(2);
    expect(hot.alliesNear).toBe(0);
    expect(hot.score).toBeGreaterThan(0.62);
    expect(hot.reasons[0]).toMatch(/2 ennemis à portée d'engagement pour aucun allié/);
  });

  it("vie basse au contact : raison explicite", () => {
    const snaps = snapshots(game({ hp: (t) => (t > 20 && t < 30 ? 0.22 : 0.9) }), roster);
    const d = danger(snaps.find((s) => s.t === 25)!, 100)!;
    expect(d.hp).toBeCloseTo(0.22, 2);
    expect(d.reasons.join(" ")).toMatch(/vie à 22 % avec un ennemi au contact/);
  });

  it("un seul moment risqué, pas pendant une mort déjà analysée", () => {
    const snaps = snapshots(game(), roster);
    const found = riskyMoments(snaps, 100, []);
    expect(found).toHaveLength(1);
    expect(found[0]!.startT).toBeGreaterThanOrEqual(20);
    expect(found[0]!.endT).toBeLessThan(31);
    // Mort 5 s après : moment couvert par l'analyse de la mort, pas de doublon.
    expect(riskyMoments(snaps, 100, [32])).toHaveLength(0);
  });

  it("côté rouge : la même position n'est pas « avancée »", () => {
    const snaps = snapshots(game(), roster);
    // Pour l'équipe rouge, (0,66 ; 0,34) est chez soi : moins de raisons liées à l'avancée, toujours en infériorité.
    const d = danger(snaps.find((s) => s.t === 25)!, 200)!;
    expect(d.depth).toBeLessThan(0);
  });

  it("proposition : valide, schéma (zone, toi, ennemis, repli, trajets), confiance basse, pastilles", () => {
    const tr = game();
    const snaps = snapshots(tr, roster);
    const m = riskyMoments(snaps, 100, [])[0]!;
    const trails = trackedTrails(tr, [{ champion: "Ahri", style: "actual", label: "Toi (trajet suivi)" }, { champion: "Zed", style: "enemy", label: "Zed" }], m.startT * 1000 - 8000, m.endT * 1000);
    expect(trails).toHaveLength(2);
    expect(trails[0]!.times[0]).toBeGreaterThanOrEqual(m.startT * 1000 - 8000);
    const p = riskyProposal(m, { durationMs: 60_000, side: 100, trails })!;
    expect(recommendationInputSchema.safeParse(p.recommendation).success).toBe(true);
    expect(p.recommendation.kind).toBe("MISTAKE");
    expect(p.recommendation.category).toBe("POSITIONING");
    expect(p.recommendation.confidence).toBe("LOW");
    expect(p.recommendation.title).toMatch(/Placement risqué sans mort/);
    const types = p.annotations.map((a) => `${a.type}:${a.style}`);
    expect(types).toEqual(expect.arrayContaining(["zone:danger", "highlight:actual", "highlight:enemy", "arrow:alternative", "path:actual", "path:enemy"]));
    const arrow = p.annotations.find((a) => a.type === "arrow")!.geometry as { to: { x: number; y: number } };
    expect(progressOf(arrow.to, 100)).toBeLessThan(progressOf(m.me, 100)); // le repli recule vers ta base
    expect(momentChips(p.evidence).map((c) => c.text)).toEqual(expect.arrayContaining(["1 contre 2", "Sans mort"]));
  });

  it("résumé pour l'IA : distance et direction des ennemis, une ligne par seconde", () => {
    const lines = trackingBrief(snapshots(game(), roster), 29, 3);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^−3 s : toi en \(0\.66 ; 0\.34\)/);
    expect(lines[0]).toMatch(/Lee Sin à 800 unités au nord-ouest/);
    expect(lines[0]).toMatch(/Zed à 800 unités au nord-est/);
    expect(lines[0]).toMatch(/aucun allié à portée/);
  });

  it("repli : 15 % de la carte vers ta base", () => {
    const r = retreatPoint({ x: 0.66, y: 0.34 }, 100);
    expect(Math.hypot(r.x - 0.66, r.y - 0.34)).toBeCloseTo(0.15, 2);
    expect(r.x).toBeLessThan(0.66);
  });

  it("ce que le suivi a vu avant une mort", () => {
    const snaps = snapshots(game(), roster);
    const facts = deathVision(snaps, 29, 100);
    expect(facts[0]).toMatch(/2 ennemi\(s\) visible\(s\) à portée, 0 allié\(s\) à portée/);
  });

  it("sans partie liée : positions par équipe et côté déduit de la base", () => {
    const self = Array.from({ length: 20 }, (_, i) => [i, i < 6 ? 0.04 : 0.5, i < 6 ? 0.96 : 0.5, 0.9]);
    const o = trackOutputSchema.parse({ version: "track-0.1.0", fps: 1, frames: 20, iconSize: null, tracks: {}, teams: { self, ally: [], enemy: [[10, 0.52, 0.5, 0.8], [10, 0.55, 0.48, 0.8]] }, hp: null, stats: { detections: 0, perFrame: 0, roster: 0, coverage: {}, hud: {} } });
    expect(inferSide(o)).toBe(100);
    const s = snapshots(o, []).find((x) => x.t === 10)!;
    expect(s.enemies).toHaveLength(2);
    expect(s.missing).toBe(3);
  });
});

import { gapSegments, subPolyline, timedState } from "@/lib/annotations/geometry";

describe("animation des trajets suivis", () => {
  const pts = [{ x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.2, y: 0 }, { x: 0.3, y: 0 }];
  const times = [0, 250, 5000, 5250];

  it("passages non vus et état « hors de vue »", () => {
    expect([...gapSegments(times)]).toEqual([2]);
    expect(timedState(pts, times, 200).hidden).toBe(false);
    expect(timedState(pts, times, 3000).hidden).toBe(true);
    expect(timedState(pts, times, 5000).hidden).toBe(false);
    expect(timedState(pts, times, 9000).hidden).toBe(true); // plus aucune position depuis 3,75 s
  });

  it("traînée vive : les 3 dernières secondes", () => {
    const s = timedState(pts, times, 5250);
    expect(s.progress).toBe(1);
    expect(s.tail).toBeGreaterThan(0.33);
    const part = subPolyline(pts, 0.5, 1);
    expect(part[0]).toEqual({ x: 0.15, y: 0 });
    expect(part.at(-1)).toEqual({ x: 0.3, y: 0 });
  });
});
