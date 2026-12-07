// Habitudes sur plusieurs parties et vérification d'un objectif partie par partie.
import { describe, expect, it } from "vitest";
import { HABITS, HABIT_STREAK_TO_ACHIEVE, checkHabitGoal, computeHabits, goalCheckSentence, type AnalyzedGame } from "@/lib/analysis/habits";

const game = (i: number, moments: string[][]): AnalyzedGame => ({ recordingId: `r${i}`, title: `Partie ${i}`, at: new Date(2026, 0, 30 - i), moments });

describe("computeHabits", () => {
  it("ne conclut rien avant 3 parties analysées", () => {
    expect(computeHabits([game(0, [["isolated"]]), game(1, [["isolated"]])])).toEqual([]);
  });

  it("repère une erreur qui revient d'une partie à l'autre, pas une erreur d'une seule partie", () => {
    const games = [
      game(0, [["isolated"], ["blind"]]),
      game(1, [["isolated", "blind"]]),
      game(2, [["gold"], ["gold"], ["gold"]]), // 3 fois, mais dans une seule partie
      game(3, [["isolated"]]),
    ];
    const habits = computeHabits(games);
    expect(habits.map((h) => h.flag)).toEqual(["isolated", "blind"]);
    expect(habits[0]).toMatchObject({ games: 4, gamesWith: 3, total: 3 });
    expect(habits[0]!.text).toContain("3 de tes 4");
  });

  it("classe par coût et limite à 3", () => {
    const all = ["isolated", "blind", "level", "gold", "cs_drop"];
    const games = Array.from({ length: 5 }, (_, i) => game(i, all.map((f) => [f])));
    const habits = computeHabits(games);
    expect(habits).toHaveLength(3);
    // Mêmes fréquences : le poids départage (mort isolée avant périodes sans sbires).
    expect(habits[0]!.flag).toBe("isolated");
    expect(habits.map((h) => h.flag)).not.toContain("cs_drop");
  });

  it("indique la tendance : récentes contre précédentes", () => {
    const better = [game(0, []), game(1, []), game(2, [["blind"]]), game(3, [["blind"], ["blind"]]), game(4, [["blind"]]), game(5, [["blind"]])];
    expect(computeHabits(better)[0]).toMatchObject({ flag: "blind", trend: "better" });
    const worse = [...better].reverse().map((g, i) => ({ ...g, recordingId: `w${i}` }));
    expect(computeHabits(worse)[0]!.trend).toBe("worse");
  });
});

describe("checkHabitGoal", () => {
  it("tient l'objectif quand le nombre ne dépasse pas la cible, et compte la série récente", () => {
    const games = [game(0, []), game(1, [["outnumbered"]]), game(2, [["outnumbered"], ["outnumbered"]]), game(3, [])];
    const r = checkHabitGoal("outnumbered", 1, games);
    expect(r.checks.map((c) => c.met)).toEqual([true, true, false, true]);
    expect(r.met).toBe(3);
    expect(r.streak).toBe(2);
    expect(r.achieved).toBe(false);
  });

  it(`déclare l'objectif atteint après ${HABIT_STREAK_TO_ACHIEVE} parties tenues d'affilée`, () => {
    const games = Array.from({ length: HABIT_STREAK_TO_ACHIEVE }, (_, i) => game(i, [["gold"]]));
    expect(checkHabitGoal("isolated", 0, games).achieved).toBe(true);
    expect(checkHabitGoal("gold", 0, games).achieved).toBe(false);
  });

  it("formule le résultat de la partie", () => {
    const def = HABITS.isolated!;
    expect(goalCheckSentence(def, { recordingId: "r", title: "", at: new Date(), count: 0, met: true }, 3)).toContain("3 parties d'affilée");
    expect(goalCheckSentence(def, { recordingId: "r", title: "", at: new Date(), count: 2, met: false }, 0)).toContain("2 morts seul");
  });
});
