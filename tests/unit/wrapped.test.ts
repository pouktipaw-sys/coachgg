import { describe, expect, it } from "vitest";
import { computeWrapped, playerType, type WrappedGame } from "@/lib/wrapped";

const game = (over: Partial<WrappedGame>): WrappedGame => ({
  matchId: "m", date: new Date(2026, 5, 1), win: true, champion: "Ahri", role: "MIDDLE", durationSec: 1800, kills: 5, deaths: 5, assists: 5,
  cs: 200, vision: 20, score: null, components: {}, allies: [], puuid: null, timeline: null, ...over,
});

describe("Wrapped", () => {
  it("bilan de l'année : parties, heures, série, mois, champions, duo", () => {
    const gs = [
      game({ matchId: "a", date: new Date(2026, 2, 1), win: true, allies: ["Lea"] }),
      game({ matchId: "b", date: new Date(2026, 2, 2), win: true, allies: ["Lea"] }),
      game({ matchId: "c", date: new Date(2026, 2, 3), win: true, champion: "Zed", kills: 15, deaths: 1, allies: ["Lea"] }),
      game({ matchId: "d", date: new Date(2026, 6, 3), win: false, champion: "Zed" }),
      game({ matchId: "old", date: new Date(2025, 6, 3), win: false }),
    ];
    const w = computeWrapped(2026, gs)!;
    expect(w).toMatchObject({ year: 2026, games: 4, hours: 2, wins: 3, winrate: 75, bestStreak: 3, topMonth: { month: 2, games: 3 } });
    expect(w.champions.map((c) => c.name)).toEqual(["Ahri", "Zed"]);
    expect(w.bestGame).toMatchObject({ matchId: "c", champion: "Zed", kda: "15/1/5" });
    expect(w.duo).toEqual({ name: "Lea", games: 3, wins: 3 });
    expect(w.worstDeath).toBeNull();
    expect(computeWrapped(2024, gs)).toBeNull();
  });
  it("meilleure partie par la note CoachGG quand elle existe ; objectif = composante la plus faible", () => {
    const gs = Array.from({ length: 6 }, (_, k) => game({ matchId: `g${k}`, score: k, components: { vision: 3, resources: 7 } }));
    const w = computeWrapped(2026, gs)!;
    expect(w.bestGame!.matchId).toBe("g5");
    expect(w.focus).toContain("vision");
  });
  it("profil de joueur", () => {
    expect(playerType([game({ vision: 60 })]).name).toBe("Le roi de la vision");
    expect(playerType([game({ kills: 10 })]).name).toBe("Le carry");
    expect(playerType([game({ deaths: 9 })]).name).toBe("Le sans-peur");
    expect(playerType([game({})]).name).toBe("Le polyvalent");
  });
});
