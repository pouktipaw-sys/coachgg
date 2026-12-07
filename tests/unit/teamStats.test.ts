import { describe, expect, it } from "vitest";
import { teamObjectiveStats } from "@/lib/teamStats";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";

const ct = (o: { fbOurs: boolean; dragons: [number, number][]; earlyDeaths?: number }): CompactTimeline => ({
  v: 2,
  participants: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((pid) => ({ pid, puuid: `p${pid}`, teamId: pid <= 5 ? 100 : 200, champion: "x" })),
  frames: [],
  kills: [
    { t: 120_000, pos: { x: 0, y: 0 }, killer: o.fbOurs ? 1 : 6, victim: o.fbOurs ? 6 : 1, assists: [] },
    ...Array.from({ length: o.earlyDeaths ?? 0 }, (_, i) => ({ t: 300_000 + i, pos: { x: 0, y: 0 }, killer: 7, victim: 2, assists: [] })),
  ],
  objectives: o.dragons.map(([t, team]) => ({ t, kind: "DRAGON" as const, team })),
  wards: [],
});
const game = (win: boolean, c: CompactTimeline, present = 3) => ({ ourSide: 100, win, durationSec: 1800, ct: c, vision: 30, present });

describe("stats d'équipe", () => {
  it("premiers objectifs, contrôle des dragons, morts avant 15 min, constats", () => {
    const s = teamObjectiveStats([
      game(true, ct({ fbOurs: false, dragons: [[300_000, 100], [900_000, 100]] })),
      game(true, ct({ fbOurs: false, dragons: [[300_000, 100]] }), 5),
      game(false, ct({ fbOurs: false, dragons: [[300_000, 200], [900_000, 200], [1_400_000, 200]], earlyDeaths: 9 })),
      game(false, ct({ fbOurs: true, dragons: [[300_000, 200], [800_000, 200]], earlyDeaths: 9 })),
    ]);
    expect(s).toMatchObject({ games: 4, winrate: 50, withTimeline: 4 });
    expect(s.first.dragon).toEqual({ pct: 50, winWhen: 100, winWhenNot: 0, games: 4 });
    expect(s.first.blood.pct).toBe(25);
    expect(s.perGame).toMatchObject({ dragons: 0.8, dragonsAgainst: 1.3 });
    expect(s.deathsBefore15).toBe(5.3); // (1 + 1 + 10 + 9) / 4
    expect(s.visionPerMin).toBe(1);
    expect(s.bySize).toEqual([{ present: 3, games: 3, wins: 1, winrate: 33 }, { present: 5, games: 1, wins: 1, winrate: 100 }]);
    expect(s.insights).toEqual([
      "Le premier dragon pèse lourd : 100 % de victoires quand vous l'avez, 0 % sinon.",
      "Vous concédez souvent le premier sang (75 % des parties) : attention aux invasions et aux niveaux 2.",
    ]);
    expect(teamObjectiveStats([]).games).toBe(0);
  });
});
