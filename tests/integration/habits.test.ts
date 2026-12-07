// Habitudes sur plusieurs parties et objectif vérifié automatiquement après chaque partie analysée.
import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { checkGoalAfterGame, createHabitGoal, userHabits } from "@/server/habits";
import { goalProgress } from "@/server/goals";
import { HABIT_STREAK_TO_ACHIEVE } from "@/lib/analysis/habits";
import { makeUser } from "./helpers";

let n = 0;
/** Partie analysée (bilan établi) dont chaque moment porte les facteurs donnés. */
async function analyzedGame(ownerId: string, capturedAt: Date, moments: string[][], opts: { rejected?: boolean } = {}) {
  const rec = await prisma.recording.create({
    data: {
      ownerId,
      title: `Partie ${++n}`,
      originalFilename: "p.mp4",
      declaredMime: "video/mp4",
      sizeBytes: 1n,
      originalKey: `k${n}`,
      status: "READY",
      capturedAt,
      gameReport: { summary: "", patterns: [], priorities: [], nextGameGoal: "", source: "rules", moments: moments.length, deaths: 0, generatedAt: capturedAt.toISOString() },
    },
  });
  for (const [i, flags] of moments.entries())
    await prisma.recommendation.create({
      data: {
        recordingId: rec.id,
        kind: "DEATH",
        category: "POSITIONING",
        title: "Mort",
        contextStartMs: i * 1000,
        slowdownStartMs: i * 1000,
        decisionMs: i * 1000,
        endMs: i * 1000 + 500,
        interpretation: "",
        alternatives: [],
        confidence: "MEDIUM",
        confidenceReason: "",
        advice: "",
        provenance: "AUTOMATIC",
        status: opts.rejected ? "REJECTED" : "DRAFT",
        autoEvidence: { flags },
      },
    });
  return rec;
}

const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000);

describe("habitudes sur plusieurs parties", () => {
  it("repère les erreurs qui reviennent et ignore les moments rejetés", async () => {
    const u = await makeUser("Habit");
    await analyzedGame(u.id, daysAgo(4), [["isolated"], ["gold"]]);
    await analyzedGame(u.id, daysAgo(3), [["isolated", "blind"]]);
    await analyzedGame(u.id, daysAgo(2), [["isolated"]]);
    await analyzedGame(u.id, daysAgo(1), [["gold"]], { rejected: true }); // revue : rejeté
    const r = await userHabits(u.id);
    expect(r.games).toBe(4);
    expect(r.habits[0]).toMatchObject({ flag: "isolated", gamesWith: 3 });
    expect(r.habits.map((h) => h.flag)).not.toContain("gold");
  });

  it("un seul objectif d'habitude à la fois, vérifié partie par partie, atteint après une série", async () => {
    const u = await makeUser("Goal");
    const first = await createHabitGoal(u.id, "blind");
    const goal = await createHabitGoal(u.id, "isolated");
    expect((await prisma.goal.findUnique({ where: { id: first.id } }))!.status).toBe("ABANDONED");
    expect(await createHabitGoal(u.id, "isolated")).toMatchObject({ id: goal.id }); // pas de doublon

    // Partie jouée avant l'objectif : ne compte pas.
    const old = await analyzedGame(u.id, daysAgo(2), [["isolated"]]);
    expect(await checkGoalAfterGame(u.id, old.id)).toBeNull();

    const miss = await analyzedGame(u.id, new Date(Date.now() + 1000), [["isolated"], ["isolated"]]);
    const c1 = await checkGoalAfterGame(u.id, miss.id);
    expect(c1).toMatchObject({ met: false, count: 2, target: 0, streak: 0, achieved: false });
    const notes = await prisma.notification.findMany({ where: { userId: u.id } });
    expect(notes.map((x) => x.title)).toContain("Objectif pas tenu");

    let last = c1;
    for (let i = 0; i < HABIT_STREAK_TO_ACHIEVE; i++) {
      const g = await analyzedGame(u.id, new Date(Date.now() + 2000 + i * 1000), [["gold"]]);
      last = await checkGoalAfterGame(u.id, g.id, { notify: false });
    }
    expect(last).toMatchObject({ met: true, streak: HABIT_STREAK_TO_ACHIEVE, achieved: true });
    const done = await prisma.goal.findUniqueOrThrow({ where: { id: goal.id } });
    expect(done.status).toBe("ACHIEVED");
    expect(await goalProgress(done)).toMatchObject({ matches: HABIT_STREAK_TO_ACHIEVE + 1, met: HABIT_STREAK_TO_ACHIEVE });
    expect((await prisma.notification.findMany({ where: { userId: u.id } })).map((x) => x.type)).toContain("goal_achieved");
  });
});
