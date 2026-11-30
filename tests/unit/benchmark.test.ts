import { describe, expect, it } from "vitest";
import { compareToBench, metaRows, perfOf, type BenchRow } from "@/lib/riot/meta";
import { fakeRanked } from "../fixtures/metaMatch";

/** Seau simulé à partir de valeurs (sommes et sommes des carrés). */
function bucket(values: { cs: number; gold: number; dmg: number; vision: number; kp: number; deaths: number }[]): BenchRow {
  const b = { games: values.length } as BenchRow;
  for (const st of ["cs", "gold", "dmg", "vision", "kp", "deaths"] as const) {
    b[`${st}Sum`] = values.reduce((a, v) => a + v[st], 0);
    b[`${st}Sq`] = values.reduce((a, v) => a + v[st] * v[st], 0);
  }
  return b;
}

describe("toi contre ton rang", () => {
  it("statistiques par minute et participation aux kills", () => {
    const p = perfOf({ kills: 4, deaths: 3, assists: 6, totalMinionsKilled: 200, neutralMinionsKilled: 10, goldEarned: 12000, totalDamageDealtToChampions: 24000, visionScore: 30 }, 20, 30);
    expect(p).toEqual({ cs: 7, gold: 400, dmg: 800, vision: 1, kp: 0.5, deaths: 3 });
    expect(perfOf({ kills: 0, deaths: 0, assists: 0 }, 0, 0)).toBeNull();
  });

  it("une partie classée donne 10 lignes de performance ; pas l'ARAM", () => {
    const m = fakeRanked("EUW1_1", true);
    expect(metaRows(m)!.perf).toHaveLength(10);
    expect(metaRows(m, "ARAM")!.perf).toBeUndefined();
  });

  it("comparaison : moyenne, mieux ou moins bien, position estimée, morts « moins c'est mieux »", () => {
    const vals = Array.from({ length: 100 }, (_, i) => ({ cs: 5 + (i % 5), gold: 380, dmg: 600 + i, vision: 0.8, kp: 0.5, deaths: 4 + (i % 3) }));
    const rows = compareToBench({ cs: 9, gold: 380, dmg: 500, vision: 1.2, kp: 0.5, deaths: 2 }, bucket(vals));
    const by = Object.fromEntries(rows.map((r) => [r.stat, r]));
    expect(by.cs!.avg).toBe(7);
    expect(by.cs!.better).toBe(true);
    expect(by.cs!.beats).toBeGreaterThan(90);
    expect(by.dmg!.better).toBe(false);
    expect(by.dmg!.beats).toBeLessThan(10);
    expect(by.deaths!.better).toBe(true); // 2 morts contre 5 en moyenne
    expect(by.deaths!.beats).toBeGreaterThan(90);
    expect(by.vision!.beats).toBeNull(); // aucune dispersion : pas de position inventée
    expect(by.kp!.display).toEqual({ me: "50 %", avg: "50 %" });
  });

  it("rien sous 30 parties", () => {
    expect(compareToBench({ cs: 9, gold: 380, dmg: 500, vision: 1, kp: 0.5, deaths: 2 }, bucket([{ cs: 5, gold: 300, dmg: 500, vision: 1, kp: 0.5, deaths: 3 }]))).toEqual([]);
    expect(compareToBench({ cs: 9, gold: 380, dmg: 500, vision: 1, kp: 0.5, deaths: 2 }, null)).toEqual([]);
  });
});
