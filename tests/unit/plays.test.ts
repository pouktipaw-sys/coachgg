import { describe, expect, it } from "vitest";
import { PLAYS, choosePlays, playById, playLine, playsAdvice, playsText } from "@/lib/coaching/plays";
import { FOUNTAINS, PITS, playRoutes, playTarget, retreatTower } from "@/lib/coaching/playPaths";
import { withPlays } from "@/lib/riot/timelineFacts";
import { withPlayAlternatives } from "@/lib/analysis/timelineProposals";

describe("lexique des coups", () => {
  it("ids uniques, textes complets et sous les limites du schéma", () => {
    expect(new Set(PLAYS.map((p) => p.id)).size).toBe(PLAYS.length);
    for (const p of PLAYS) {
      for (const k of ["name", "definition", "when", "how", "gain", "limit"] as const) expect(p[k].length).toBeGreaterThan(5);
      expect(`${p.name} — ${p.definition}`.length).toBeLessThanOrEqual(400);
      expect(p.when.length).toBeLessThanOrEqual(400);
      expect(p.limit.length).toBeLessThanOrEqual(400);
      expect(Object.keys(p.fixes).length).toBeGreaterThan(0);
    }
    expect(playById("freeze")?.family).toBe("vague");
    expect(playById("nope")).toBeUndefined();
  });

  it("choisit selon les facteurs mesurés, sans doublon famille+trajet", () => {
    const iso = choosePlays({ flags: ["isolated", "blind"], phase: "early" });
    expect(iso.length).toBeGreaterThan(0);
    expect(iso.length).toBeLessThanOrEqual(3);
    const keys = iso.map((p) => `${p.family}/${p.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    const obj = choosePlays({ flags: ["objective_lost"] });
    expect(obj.map((p) => p.id)).toContain("setup-objective");
    expect(choosePlays({ flags: [] })).toEqual([]);
    expect(choosePlays({ flags: ["gold"] }, 1)).toHaveLength(1);
  });

  it("respecte le rôle et la phase", () => {
    for (const role of ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const)
      for (const p of choosePlays({ flags: ["absent_fight", "outnumbered", "isolated", "cs_drop"], role }, 5))
        expect(!p.roles || p.roles.includes(role)).toBe(true);
  });

  it("phrases : nom du coup, plan B, lexique complet", () => {
    const [a, b] = [playById("freeze")!, playById("crash")!];
    expect(playsAdvice([a, b])).toBe(`Le coup à faire : ${a.name}. Ou bien : ${b.name}.`);
    expect(playsAdvice([])).toBe("");
    expect(playLine(a)).toContain("Afin que");
    expect(playsText()).toContain(`[${a.id}]`);
  });

  it("withPlays tient dans 300 caractères (le plan B saute d'abord)", () => {
    const [a, b] = [playById("freeze")!, playById("crash")!];
    expect(withPlays("Court.", [a, b])).toContain("Ou bien");
    const long = "x".repeat(300 - playsAdvice([a]).length - 1);
    const txt = withPlays(long, [a, b]);
    expect(txt.length).toBeLessThanOrEqual(300);
    expect(txt).toContain(a.name);
    expect(txt).not.toContain("Ou bien");
    expect(withPlays("y".repeat(299), [a])).toBe("y".repeat(299));
  });

  it("le coup principal passe en tête des alternatives", () => {
    const gen = [{ label: "générique", conditions: "c", limits: "l" }];
    const alts = withPlayAlternatives(gen, [playById("freeze")!, playById("crash")!]);
    expect(alts[0]!.label).toContain(playById("freeze")!.name);
    expect(alts[1]!.label).toBe("générique");
    expect(alts[2]!.label).toContain(playById("crash")!.name);
    expect(withPlayAlternatives(gen, [])).toEqual(gen);
  });
});

describe("trajets des coups", () => {
  const d = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  it("recule vers une tour alliée plus proche de la base", () => {
    const pos = { x: 7000, y: 7000 };
    const t = retreatTower(pos, 100);
    expect(d(t, FOUNTAINS[100])).toBeLessThan(d(pos, FOUNTAINS[100]));
    const t2 = retreatTower(pos, 200);
    expect(d(t2, FOUNTAINS[200])).toBeLessThan(d(pos, FOUNTAINS[200]));
    expect(retreatTower({ x: 500, y: 500 }, 100)).toEqual(FOUNTAINS[100]);
  });
  it("destinations par type de trajet", () => {
    const ctx = { pos: { x: 7000, y: 7000 }, team: 100 as const, allies: [{ x: 7100, y: 7000 }, { x: 4000, y: 4000 }], objective: PITS.DRAGON };
    expect(playTarget("fountain", ctx)).toEqual(FOUNTAINS[100]);
    expect(playTarget("objective", ctx)).toEqual(PITS.DRAGON);
    expect(playTarget("ally", ctx)).toEqual({ x: 4000, y: 4000 });
    expect(playTarget("hold", ctx)).toBeNull();
    expect(playTarget("objective", { ...ctx, objective: null })).toBeNull();
  });
  it("un trajet par destination distincte", () => {
    const ctx = { pos: { x: 7000, y: 7000 }, team: 100 as const };
    const plays = PLAYS.filter((p) => p.path === "fountain").slice(0, 2).concat(PLAYS.filter((p) => p.path === "hold").slice(0, 1));
    const r = playRoutes(plays, ctx);
    expect(r).toHaveLength(1);
    expect(r[0]!.to).toEqual(FOUNTAINS[100]);
  });
});

describe("flèches nommées", () => {
  it("routeLabel prend le coup du bon trajet, sinon le texte générique", async () => {
    const { routeLabel } = await import("@/lib/coaching/plays");
    const tower = PLAYS.find((p) => p.path === "tower")!;
    const hold = PLAYS.find((p) => p.path === "hold")!;
    expect(routeLabel([hold, tower], ["tower"], "Repli")).toBe(tower.name.slice(0, 40));
    expect(routeLabel([hold], ["tower"], "Repli")).toBe("Repli");
  });
});
