import { describe, expect, it } from "vitest";
import { approxPatchDate, championHistory, ERAS, KNOWN_CHAMPIONS, patchLabel, patchSeason, REGIONS } from "@/lib/knowledge/champions";
import { championChangeList, itemChanges, trend, verdict } from "@/lib/riot/patchDiff";
import { CHAMPIONS, normalizeChampion } from "@/lib/champions";

const spell = (name: string, cd: string, cost = "50", range = "600", extra: Record<string, unknown> = {}) => ({ name, cooldownBurn: cd, costBurn: cost, rangeBurn: range, ...extra });

describe("diff de patch : sens des changements", () => {
  it("tendance d'une série : hausse, baisse, mixte, longueurs différentes", () => {
    expect(trend("10/9/8", "9/8/7")).toBe(-1);
    expect(trend("10", "11")).toBe(1);
    expect(trend("10/9/8", "11/9/7")).toBe(0);
    expect(trend("45/50/55/60/65", "45")).toBe(-1); // coût unique 45 : baisse aux rangs supérieurs
    expect(trend("abc", "1")).toBe(0);
  });

  it("champion : récupération plus courte = renforcement, PV en baisse = affaiblissement, verdicts", () => {
    const before = { name: "Ahri", stats: { hp: 590, armor: 21 }, spells: [spell("Orbe", "7"), spell("Feu", "9")] };
    const buffed = { ...before, spells: [spell("Orbe", "6"), spell("Feu", "9")] };
    const nerfed = { ...before, stats: { hp: 570, armor: 21 } };
    const mixed = { ...before, stats: { hp: 610, armor: 18 } };
    expect(championChangeList(before, buffed)).toEqual([{ text: "Q (Orbe) : récupération 7 → 6 s", dir: 1 }]);
    expect(verdict(championChangeList(before, buffed))).toBe("buff");
    expect(verdict(championChangeList(before, nerfed))).toBe("nerf");
    expect(verdict(championChangeList(before, mixed))).toBe("adjust");
    expect(championChangeList(before, before)).toEqual([]);
  });

  it("coût plus élevé = affaiblissement ; portée plus grande = renforcement ; texte seul = neutre", () => {
    const a = { name: "X", spells: [spell("A", "10", "50", "600", { tooltip: "t1" }), spell("B", "10", "50", "600", { tooltip: "t1" })] };
    const b = { name: "X", spells: [spell("A", "10", "60", "650", { tooltip: "t1" }), spell("B", "10", "50", "600", { tooltip: "t2" })] };
    const c = championChangeList(a, b);
    expect(c).toContainEqual({ text: "Q (A) : coût 50 → 60", dir: -1 });
    expect(c).toContainEqual({ text: "Q (A) : portée 600 → 650", dir: 1 });
    expect(c).toContainEqual({ text: "W (B) : description du sort modifiée", dir: 0 });
  });

  it("objets : nouveau, retiré, prix et statistiques ; hors Faille ignorés", () => {
    const it = (name: string, gold: number, stats: Record<string, number> = {}, maps = { "11": true }) => ({ name, gold: { total: gold, purchasable: true }, stats, maps, tags: [] });
    const before = { "1": it("Lame", 3000, { FlatPhysicalDamageMod: 40 }), "2": it("Bouclier", 2500), "3": it("ARAM", 1000, {}, { "11": false }) };
    const after = { "1": it("Lame", 2900, { FlatPhysicalDamageMod: 45 }), "4": it("Nouveauté", 3100), "3": it("ARAM", 900, {}, { "11": false }) };
    const c = itemChanges(before, after);
    expect(c.find((x) => x.name === "Lame")?.changes).toEqual([
      { text: "Prix : 3000 → 2900 PO", dir: 1 },
      { text: "Dégâts d'attaque : 40 → 45", dir: 1 },
    ]);
    expect(c.find((x) => x.name === "Nouveauté")?.kind).toBe("new");
    expect(c.find((x) => x.name === "Bouclier")?.kind).toBe("removed");
    expect(c.some((x) => x.name === "ARAM")).toBe(false);
  });
});

describe("histoire des champions", () => {
  it("chaque champion connu de l'application a une région, et une date sauf les plus récents", () => {
    for (const name of CHAMPIONS) {
      const id = KNOWN_CHAMPIONS.find((k) => normalizeChampion(k) === normalizeChampion(name)) ?? { Wukong: "MonkeyKing", "Nunu & Willump": "Nunu", "Renata Glasc": "Renata" }[name as string];
      expect(id, name).toBeTruthy();
      const h = championHistory(id!);
      expect(h.region, name).not.toBeNull();
      expect(h.released, name).toMatch(/^20\d\d-\d\d-\d\d$/);
    }
    expect(championHistory("Locke")).toEqual({ released: null, region: "demacia" }); // daté automatiquement
    expect(championHistory("Inconnu")).toEqual({ released: null, region: null });
    for (const k of KNOWN_CHAMPIONS) expect(REGIONS[championHistory(k).region!], k).toBeDefined();
  });

  it("dates de patch approximatives à partir de 2024 ; libellés", () => {
    expect(approxPatchDate("15.1.1")).toBe("2025-01-08");
    expect(approxPatchDate("15.23.1")).toBe("2025-11-12"); // Zaahen : sorti le 19 novembre 2025
    expect(approxPatchDate("13.10.1")).toBeNull();
    expect(patchLabel("16.23.1")).toBe("16.23");
    expect(patchSeason("16.2.1")).toBe("Saison 2026");
    expect(ERAS[0]!.from).toBe(2009);
  });
});
