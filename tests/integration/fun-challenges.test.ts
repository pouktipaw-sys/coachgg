// Défis entre amis : réservés aux amis acceptés, un seul envoi de score, notifications des deux côtés.
import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { answerChallenge, createChallenges, getChallenge, listChallenges } from "@/server/funChallenges";
import { makeUser } from "./helpers";

describe("défis entre amis", () => {
  it("envoi aux amis seulement → relevé une fois → résultat notifié", async () => {
    const ana = await makeUser("Ana");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    await prisma.friendship.create({ data: { requesterId: ana.id, addresseeId: bob.id, status: "ACCEPTED" } });

    await expect(createChallenges(ana.id, { game: "culture", seed: 42, score: 7, friendIds: [eve.id] })).rejects.toMatchObject({ status: 400 });
    expect(await createChallenges(ana.id, { game: "culture", seed: 42, score: 7, friendIds: [bob.id, eve.id] })).toEqual({ sent: 1 });
    await expect(createChallenges(ana.id, { game: "culture", seed: 42, score: 11, friendIds: [bob.id] })).rejects.toThrow();

    const note = await prisma.notification.findFirstOrThrow({ where: { userId: bob.id, type: "fun_challenge" } });
    const id = note.link!.split("defi=")[1]!;
    expect((await getChallenge(bob.id, id)).seed).toBe(42);
    expect((await getChallenge(ana.id, id)).seed).toBeNull(); // le créateur ne reçoit pas la graine
    await expect(getChallenge(eve.id, id)).rejects.toMatchObject({ status: 404 });
    expect((await listChallenges(bob.id)).toPlay).toHaveLength(1);

    await expect(answerChallenge(ana.id, id, { score: 9 })).rejects.toMatchObject({ status: 404 }); // pas son défi
    await expect(answerChallenge(bob.id, id, { score: 99 })).rejects.toThrow();
    expect(await answerChallenge(bob.id, id, { score: 9 })).toMatchObject({ result: "win", creatorScore: 7, opponentScore: 9 });
    await expect(answerChallenge(bob.id, id, { score: 10 })).rejects.toMatchObject({ status: 409 });

    expect((await getChallenge(bob.id, id)).seed).toBeNull();
    const res = await prisma.notification.findFirstOrThrow({ where: { userId: ana.id, type: "fun_challenge_result" } });
    expect(res.title).toContain("Bob a battu");
    expect((await listChallenges(bob.id)).toPlay).toHaveLength(0);
    expect((await listChallenges(ana.id)).recent[0]).toMatchObject({ mine: true, opponentScore: 9 });
  });
});
