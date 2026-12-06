import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { competitiveSummary, dashboardModeOf, gettingStarted } from "@/server/dashboard";
import { makeUser } from "./helpers";

describe("tableau de bord adapté", () => {
  it("mode choisi, sinon déduit du niveau d'explication", () => {
    expect(dashboardModeOf({ dashboardMode: "COMPETITIVE", explanationLevel: "BEGINNER" })).toBe("COMPETITIVE");
    expect(dashboardModeOf({ dashboardMode: null, explanationLevel: "ADVANCED" })).toBe("COMPETITIVE");
    expect(dashboardModeOf({ explanationLevel: "INTERMEDIATE" })).toBe("PROGRESS");
    expect(dashboardModeOf(null)).toBe("PROGRESS");
  });

  it("étapes de démarrage mesurées sur les vraies données", async () => {
    const ana = await makeUser("Ana");
    let g = await gettingStarted(ana.id);
    expect(g.done).toBe(0);
    expect(g.steps.map((s) => s.key)).toEqual(["riot", "match", "profile", "pc", "coach"]);
    await prisma.gameIdentity.create({ data: { userId: ana.id, gameName: "Ana", tagLine: "EUW", platform: "EUW1" } });
    await prisma.playerProfile.update({ where: { userId: ana.id }, data: { onboardingCompletedAt: new Date() } });
    await prisma.coachThread.create({ data: { userId: ana.id, title: "x" } });
    g = await gettingStarted(ana.id);
    expect(g.steps.filter((s) => s.done).map((s) => s.key)).toEqual(["riot", "profile", "coach"]);
    expect((await competitiveSummary(ana.id))).toMatchObject({ notes: 0, reports: [], scrims: { games: 0 }, overlay: false, teams: 0 });
  });
});
