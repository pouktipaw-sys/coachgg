import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { activeChallenge, startChallenge, suggestChallenge } from "@/server/challenges";
import { createManualMatch } from "@/server/matches/service";
import { buildPostGame } from "@/server/postgame";
import { makeUser } from "./helpers";

const game = (deaths: number) => ({
  durationSec: 1800,
  gameMode: "NORMAL" as const,
  participants: [{ isMe: true, riotGameName: null, riotTagLine: null, championName: "Ahri", role: "MIDDLE" as const, teamSide: 100 as const, win: deaths < 6, kills: 5, deaths, assists: 6, creepScore: 230, damageToChampions: 20000, damageToObjectives: 3000, visionScore: 25 }],
  teamTotals: { "100": { kills: 20, damageToChampions: 80000, damageToObjectives: 20000 } },
});

describe("défis ciblés (bout en bout)", () => {
  it("proposé d'après les parties, vérifié après chaque nouvelle partie, notifié, visible dans le bilan", async () => {
    const ana = await makeUser("Ana");
    for (const d of [9, 8, 9]) await createManualMatch(ana.id, game(d));
    expect(await suggestChallenge(ana.id)).toMatchObject({ kind: "deaths_max", target: 7 });
    const c = await startChallenge(ana.id, {});
    expect(c).toMatchObject({ kind: "deaths_max", target: 7, games: 3, status: "ACTIVE" });
    const m1 = await createManualMatch(ana.id, game(5)); // atteint
    await createManualMatch(ana.id, game(9)); // manqué
    expect(((await activeChallenge(ana.id))!.results as unknown[]).length).toBe(2);
    const m3 = await createManualMatch(ana.id, game(6)); // atteint → 2/3 : réussi
    const done = await prisma.challenge.findUniqueOrThrow({ where: { id: c.id } });
    expect(done.status).toBe("SUCCEEDED");
    expect(done.results).toEqual([expect.objectContaining({ value: 5, met: true }), expect.objectContaining({ value: 9, met: false }), expect.objectContaining({ value: 6, met: true })]);
    expect((await prisma.notification.findFirstOrThrow({ where: { userId: ana.id, type: "challenge" } })).title).toBe("🎯 Défi réussi : 7 morts maximum");
    expect((await buildPostGame(ana.id, (m3 as { id: string }).id ?? m3)).challenge).toMatchObject({ met: true, done: 3, status: "SUCCEEDED" });
    expect((await buildPostGame(ana.id, (m1 as { id: string }).id ?? m1)).challenge).toMatchObject({ value: 5, done: 3 });
    // Un nouveau défi annule l'ancien s'il était encore actif ; défi choisi à la main
    await startChallenge(ana.id, { kind: "cs_per_min", target: 8 });
    await startChallenge(ana.id, { kind: "vision_per_min", target: 1 });
    expect(await prisma.challenge.count({ where: { userId: ana.id, status: "ACTIVE" } })).toBe(1);
  });
});
