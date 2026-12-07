import { describe, expect, it } from "vitest";
import { compareWeeks, seasonStart, seasonWeeks, weekOf } from "@/lib/season";

const d = (s: string) => new Date(`${s}T20:00:00Z`);
const g = (date: string, win: boolean, o: Partial<{ champion: string; role: string; deaths: number; csMin: number }> = {}) => ({ date: d(date), win, champion: "Ahri", role: "MIDDLE", deaths: 4, csMin: 7.5, score: 6, ...o });

describe("saison classée", () => {
  it("début de saison et semaines (lundi)", () => {
    expect(seasonStart(d("2026-12-02")).toISOString().slice(0, 10)).toBe("2026-01-08");
    expect(seasonStart(d("2026-01-03")).toISOString().slice(0, 10)).toBe("2025-01-08");
    expect(weekOf(d("2026-12-02")).toISOString().slice(0, 10)).toBe("2026-11-30");
  });

  it("semaines avec LP, et ce qui change entre la meilleure et la pire", () => {
    const good = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"].map((x, i) => g(x, i !== 2));
    const bad = ["2026-11-09", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"].map((x, i) =>
      g(x, i === 0, { champion: ["Yasuo", "Zed", "Akali", "Yone", "Sylas", "Ahri"][i]!, role: i < 4 ? "TOP" : "MIDDLE", deaths: 8, csMin: 6.4 }));
    const snaps = [{ at: d("2026-11-01"), tier: "GOLD", division: "II", lp: 20 }, { at: d("2026-11-08"), tier: "GOLD", division: "I", lp: 15 }, { at: d("2026-11-15"), tier: "GOLD", division: "II", lp: 40 }];
    const weeks = seasonWeeks([...good, ...bad], snaps, d("2026-12-02"));
    expect(weeks.map((w) => [w.games, w.winrate, w.lpDelta])).toEqual([[5, 80, 95], [6, 17, -75]]);
    const c = compareWeeks(weeks)!;
    expect(c.best.start.toISOString().slice(0, 10)).toBe("2026-11-02");
    expect(c.changes).toEqual([
      "Rôle : surtout au milieu quand ça montait, en haut quand ça descendait.",
      "Vivier plus resserré : 1 champion joué la bonne semaine contre 6 la mauvaise.",
      "Morts : 4 par partie contre 8.",
      "Farm : 7,5 sbires/min contre 6,4.",
    ]);
    expect(compareWeeks(weeks.slice(0, 1))).toBeNull();
  });
});
