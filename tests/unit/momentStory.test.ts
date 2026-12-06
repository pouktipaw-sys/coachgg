import { describe, expect, it } from "vitest";
import { snapshots, trackOutputSchema, type RosterEntry, type TrackOutput } from "@/lib/analysis/tracking";
import { buildStory, ENGAGE_R, hpDrop, hpSeries, measureDeath, readInstant, readMoment, refineDecision, refineFromHp, selfReliable, storyOf } from "@/lib/analysis/momentStory";

const roster: RosterEntry[] = [
  { champion: "Ahri", team: "ally", self: true },
  ...["Vi", "Garen", "Jinx", "Lulu"].map((c) => ({ champion: c, team: "ally" as const, self: false })),
  ...["Zed", "Lee Sin", "Darius", "Kai'Sa", "Nami"].map((c) => ({ champion: c, team: "enemy" as const, self: false })),
];

/** 40 s à 4 i/s. Ahri avance chez l'ennemi ; Zed caché dans le brouillard de 5 à 23,5 s puis surgit à côté d'elle.
 *  Kai'Sa et Nami ne sont plus vues après 10 s. Lulu, l'alliée la plus proche, reste loin. Mort à 26 s. */
function game(): TrackOutput {
  const fps = 4;
  const tracks: Record<string, number[][]> = Object.fromEntries(roster.map((r) => [r.champion, []]));
  for (let i = 0; i < 40 * fps; i++) {
    const t = i / fps;
    const me = { x: 0.6, y: 0.4 };
    tracks.Ahri!.push([t, me.x, me.y, 0.9, 0.6]);
    tracks.Lulu!.push([t, 0.4, 0.62, 0.9, 0.6]);
    tracks.Garen!.push([t, 0.1, 0.12, 0.9, 0.6]);
    if (t < 5 || t >= 23.5) tracks.Zed!.push([t, t >= 23.5 ? 0.66 : 0.8, t >= 23.5 ? 0.36 : 0.2, 0.9, 0.5]);
    tracks.Darius!.push([t, 0.15, 0.05, 0.9, 0.5]);
    tracks["Lee Sin"]!.push([t, 0.3, 0.1, 0.9, 0.5]);
    if (t < 10) {
      tracks["Kai'Sa"]!.push([t, 0.9, 0.3, 0.9, 0.5]);
      tracks.Nami!.push([t, 0.92, 0.32, 0.9, 0.5]);
    }
  }
  return trackOutputSchema.parse({
    version: "track-0.1.0", fps, frames: 40 * fps, iconSize: 0.08, tracks, teams: null,
    hp: Array.from({ length: 40 * fps }, (_, i) => [i / fps, i / fps > 20 ? 0.3 : 0.9]),
    stats: { detections: 0, perFrame: 0, roster: 10, coverage: {}, hud: { ok: true } },
  });
}

describe("lecture précise du moment", () => {
  it("mesure les ennemis vus, sortis du brouillard et disparus", () => {
    const r = readMoment(game(), roster, 24_500)!;
    expect(r.me).toEqual({ x: 0.6, y: 0.4 });
    const zed = r.enemies.find((e) => e.name === "Zed")!;
    expect(zed.inRange).toBe(true);
    expect(zed.fromFog).toBe(true);
    expect(zed.units).toBe(1100); // √(0,06² + 0,04²) × 14 900 ≈ 1 074 → 1 100
    expect(zed.dir).toBe("au nord-est");
    expect(r.missing.map((m) => m.name).sort()).toEqual(["Kai'Sa", "Nami"]);
    expect(r.missing[0]!.unseenSec).toBe(15);
    expect(r.nearestAlly?.name).toBe("Lulu");
    expect(r.count).toEqual({ allies: 1, enemies: 1 });
    expect(r.hp).toBe(0.3);
  });

  it("recale la décision sur l'entrée de l'ennemi à portée (à l'image près)", () => {
    const d = refineDecision(game(), roster, 26_000)!;
    expect(d.basis).toBe("tracked_entry");
    expect(d.entryMs).toBe(23_500);
    expect(d.decisionMs).toBe(23_000);
    expect(d.enemy).toBe("Zed");
    expect(d.fromFog).toBe(true);
  });

  it("ne recale rien si aucun ennemi n'est vu à portée avant la mort", () => {
    expect(refineDecision(game(), roster, 15_000)).toBeNull();
  });

  it("écrit une leçon en 4 temps fondée sur les mesures", () => {
    const tr = game();
    const read = readMoment(tr, roster, 23_750);
    const s0 = buildStory({
      kind: "MISTAKE",
      observations: ["06:12 (jeu) : tué par Zed."],
      alternative: { label: "Reculer vers ta tour", conditions: "quand 2 ennemis manquent" },
      advice: "Compte les ennemis visibles avant d'avancer",
      decisionMs: 23_000,
      eventMs: 26_000,
      evidence: { type: "riot_death", facts: { deathTimerSec: 28, objectiveLost: { label: "le dragon", after: 40 } } },
      read,
    });
    expect(s0.beats.every((b) => !/\d \d{3}|\d (unités|s|%)\b/.test(b.text))).toBe(true); // jamais coupé en fin de ligne
    const s = { ...s0, beats: s0.beats.map((b) => ({ ...b, text: b.text.replace(/\u00a0/g, " ") })) };
    expect(s.beats.map((b) => b.key)).toEqual(["see", "threat", "fix", "rule"]);
    expect(s.beats[0]!.text).toMatch(/Zed sort du brouillard au nord-est/);
    expect(s.beats[0]!.text).toMatch(/Kai'Sa et Nami ne sont plus sur la minimap depuis 14 s/);
    expect(s.beats[1]!.text).toMatch(/1 ennemi à portée d'engagement .* 1 contre 1/);
    expect(s.beats[1]!.text).toMatch(/Lulu, est à 4 400 unités : trop loin/);
    expect(s.beats[1]!.text).toMatch(/30 % de vie/);
    expect(s.beats[2]!.text).toBe("Reculer vers ta tour — quand 2 ennemis manquent.");
    expect(s.beats[3]!.text).toBe("Compte les ennemis visibles avant d'avancer.");
    expect(s.consequence).toBe("Mort · 28 s hors de la carte · le dragon perdu 40 s après");
    expect(s.reactionSec).toBe(3);
    expect(s.measures!.rangeR).toBeCloseTo(ENGAGE_R, 3);
    expect(s.measures!.missing).toHaveLength(2);
  });

  it("sans suivi : leçon reconstruite à partir des faits de la timeline ou des observations", () => {
    const s = storyOf({
      kind: "MISTAKE", decisionMs: 5000, endMs: 9000, advice: "Pose ta balise avant d'entrer", interpretation: "Tu étais seul. Les ennemis te voyaient.",
      alternatives: [{ label: "poser une balise" }],
      autoEvidence: { type: "riot_death", deathVideoMs: 7500, facts: { enemiesInvolved: 3, alliesNear: [], nearestAlly: { champion: "Vi", distance: 4120 }, levels: { me: 8, enemies: 10 }, deathTimerSec: 30 } },
      observations: [{ text: "08:10 (jeu) : tué par Zed, 3 ennemis impliqués (Zed, Vi, Nami)." }, { text: "Aucune balise posée." }],
    });
    for (const b of s.beats) b.text = b.text.replace(/\u00a0/g, " ");
    expect(s.beats[1]!.text).toMatch(/^1 contre 3 : tu es en infériorité\. Ton allié le plus proche, Vi, est à ~4 100 unités/);
    expect(s.beats[1]!.text).toMatch(/2 niveaux de retard/);
    expect(s.beats[2]!.text).toBe("Poser une balise.");
    expect(s.measures).toBeNull();
    expect(s.reactionSec).toBe(2.5);
  });

  it("reprend la leçon enregistrée par l'analyse", () => {
    const saved = buildStory({ kind: "MISTAKE", observations: ["a"], alternative: null, advice: "b", decisionMs: 0 });
    expect(storyOf({ kind: "MISTAKE", decisionMs: 0, endMs: 1, advice: "x", alternatives: [], autoEvidence: { story: saved }, observations: [] })).toBe(saved);
  });
});

describe("décision recalée dans le moment", () => {
  it("déplace ralenti, pause et flèche de repli, et remplace l'observation estimée", async () => {
    const { applyRefinedDecision } = await import("@/server/analysis/job");
    const p = {
      recommendation: { contextStartMs: 16_000, slowdownStartMs: 21_500, decisionMs: 23_500, endMs: 29_000, observations: ["06:10 : Zed arrive à moins de 1 400 unités — c'était le dernier moment pour reculer.", "Aucune balise."] },
      annotations: [{ type: "arrow", style: "alternative", startMs: 23_500 }],
      evidence: { type: "riot_death" },
    } as unknown as Parameters<typeof applyRefinedDecision>[0];
    const ref = refineDecision(game(), roster, 26_000);
    applyRefinedDecision(p, ref, 26_000);
    expect(p.recommendation.decisionMs).toBe(23_000);
    expect(p.recommendation.slowdownStartMs).toBe(21_000);
    expect(p.annotations[0]!.startMs).toBe(23_000);
    expect(p.recommendation.observations[0]).toMatch(/^Mesuré sur la minimap : Zed entre à portée d'engagement \(1.100 unités\) en sortant du brouillard 2,5 s avant la mort/);
    expect(p.recommendation.observations).toHaveLength(2);
    expect((p.evidence as { refined?: unknown }).refined).toEqual(ref);
  });
});

/** Même partie, mais la vie fond de 1 à 0 entre 20 et 30 s, et la position de « toi » peut sauter. */
function hpGame(jumpy = false): TrackOutput {
  const g = game();
  const hp = g.hp!.map(([t]) => [t, t < 20 ? 1 : t >= 30 ? 0 : Math.max(0, 1 - (t - 20) / 10)] as [number, number]);
  const ahri = jumpy ? g.tracks.Ahri!.map((p, i) => [p[0]!, i % 4 < 2 ? 0.2 : 0.8, p[2]!, p[3]!, p[4]!]) : g.tracks.Ahri!;
  return trackOutputSchema.parse({ ...g, hp, tracks: { ...g.tracks, Ahri: ahri } });
}

describe("recalage par la vie et fiabilité de la position", () => {
  it("lit la chute de vie jusqu'à la mort", () => {
    const h = hpDrop(hpGame(), 30_500)!;
    expect(h.deathMs).toBe(30_000);
    expect(h.fromHp).toBe(1);
    expect(h.fromMs).toBeLessThanOrEqual(20_250);
    expect(h.halfMs).toBe(25_250); // premier instant strictement sous 50 %
    expect(refineFromHp(h)!.decisionMs).toBe(25_250);
    expect(refineFromHp(h)!.basis).toBe("hp_drop");
    // Courbe complète gardée pour le graphe : chaque image lue, de 2 s avant le combat jusqu'à la mort.
    const s = h.series!;
    expect(s.length).toBeGreaterThan(10);
    expect(s[0]![0]).toBeLessThanOrEqual(h.fromMs - 1000);
    expect(s.at(-1)).toEqual([30_000, 0]);
    expect(s.some(([t, v]) => t > 25_000 && t < 28_000 && v > 0.1 && v < 0.5)).toBe(true);
    for (let i = 1; i < s.length; i++) expect(s[i]![0]).toBeGreaterThan(s[i - 1]![0]);
  });

  it("allège une longue courbe de vie sans perdre la mort", () => {
    const g = hpGame();
    const dense = trackOutputSchema.parse({ ...g, hp: Array.from({ length: 400 }, (_, i) => [i * 0.1, i < 300 ? 1 - i / 300 : 0]) });
    const s = hpSeries(dense, 0, 40_000, 60);
    expect(s.length).toBeLessThanOrEqual(61);
    expect(s.at(-1)![0]).toBe(39_900);
    expect(Math.min(...s.map(([, v]) => v))).toBe(0);
  });

  it("ne trouve aucune chute sans mort visible dans la barre de vie", () => {
    expect(hpDrop(game(), 26_000)).toBeNull();
  });

  it("juge la position de « toi » fiable quand elle est stable, pas quand elle saute", () => {
    expect(selfReliable(hpGame(), roster, 16_000, 26_000)).toBe(true);
    expect(selfReliable(hpGame(true), roster, 16_000, 26_000)).toBe(false);
  });

  it("préfère la minimap quand elle est fiable, sinon la vie", () => {
    const ok = measureDeath(hpGame(), roster, 30_500);
    expect(ok.deathMs).toBe(30_000);
    expect(ok.refined?.basis).not.toBe("hp_drop");
    const bad = measureDeath(hpGame(true), roster, 30_500);
    expect(bad.refined?.basis).toBe("hp_drop");
    expect(bad.refined?.decisionMs).toBe(25_250);
  });
});

/** Sans roster (équipes seulement), caméra libre : ta position vient du cadre de caméra + ta barre verte (selfCam).
 *  Le détecteur prend ton portrait pour un ennemi (à 0,005 de toi). Deux ennemis arrivent à 5 s ; ta vie tient
 *  jusqu'à 20 s puis fond ; mort à 30 s. */
function freeCamGame(withCam = true): TrackOutput {
  const fps = 4;
  const n = 34 * fps;
  const T = Array.from({ length: n }, (_, i) => i / fps);
  const me = { x: 0.7, y: 0.8 };
  return trackOutputSchema.parse({
    version: "track-0.2.0", fps, frames: n, iconSize: 0.08, tracks: {},
    teams: {
      self: [],
      ally: T.map((t) => [t, 0.1, 0.2, 0.8]),
      enemy: T.flatMap((t) => [[t, me.x + 0.005, me.y, 0.7], ...(t >= 5 ? [[t, me.x + 0.04, me.y - 0.02, 0.8], [t, me.x + 0.06, me.y, 0.8]] : []), [t, 0.2, 0.1, 0.8]]),
    },
    selfCam: withCam ? T.filter((_, i) => i % 3 !== 2).map((t) => [t, me.x, me.y, 0.6]) : undefined,
    hp: T.map((t) => [t, t < 20 ? 1 : t >= 30 ? 0 : 1 - (t - 20) / 10]),
    stats: { detections: 0, perFrame: 0, roster: 0, coverage: {}, hud: { ok: true } },
  });
}

describe("caméra libre : ta position par le cadre de caméra et ta barre de vie", () => {
  it("place « toi » grâce à selfCam et retire ton portrait des ennemis", () => {
    const r = readMoment(freeCamGame(), [], 25_000)!;
    expect(r.me.x).toBeCloseTo(0.7, 2);
    expect(r.me.y).toBeCloseTo(0.8, 2);
    expect(r.enemies.filter((e) => e.inRange)).toHaveLength(2);
    expect(r.enemies.every((e) => e.units > 100)).toBe(true);
    expect(r.hp).toBe(0.5);
  });

  it("snapshots : selfCam devient « toi », sans doublon chez les ennemis", () => {
    const snaps = snapshots(freeCamGame(), [], 1);
    const s = snaps.find((x) => x.t === 25)!;
    expect(s.me).toBeTruthy();
    expect(s.me!.x).toBeCloseTo(0.7, 2);
    expect(s.enemies.some((e) => Math.hypot(e.x - 0.705, e.y - 0.8) < 0.003)).toBe(false);
  });

  it("ennemis à portée depuis longtemps : la décision devient le passage sous 50 %, lu à cet instant", () => {
    const { deathMs, refined } = measureDeath(freeCamGame(), [], 31_000);
    expect(deathMs).toBe(30_000);
    expect(refined!.basis).toBe("tracked_then_hp");
    expect(refined!.decisionMs).toBe(25_250);
    expect(refined!.entryMs).toBeLessThan(deathMs - 8000);
    expect(readInstant(refined)).toBe(25_250);
    expect(refined!.hp!.series!.length).toBeGreaterThan(10);
  });

  it("readInstant : l'entrée de l'ennemi pour les autres bases", () => {
    expect(readInstant(null)).toBeNull();
    expect(readInstant({ basis: "tracked_entry", entryMs: 23_500, decisionMs: 23_000 })).toBe(23_500);
  });
});
