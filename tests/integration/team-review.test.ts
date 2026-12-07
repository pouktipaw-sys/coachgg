import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { activeWatch, addComment, deleteComment, listComments, startWatch, updateWatch, watchState } from "@/server/teamReview";
import { createTeam } from "@/server/teams/service";
import { makeUser } from "./helpers";

async function video(ownerId: string) {
  return prisma.recording.create({ data: { ownerId, title: "Scrim", originalFilename: "x.mp4", declaredMime: "", sizeBytes: 1n, originalKey: "k", status: "READY" } });
}

describe("relecture en équipe", () => {
  it("commentaires : visibles avec le partage, propriétaire prévenu, suppression par l'auteur ou le propriétaire", async () => {
    const ana = await makeUser("Ana");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const rec = await video(ana.id);
    await expect(addComment(bob.id, rec.id, { atMs: 1000, text: "x" })).rejects.toMatchObject({ status: 404 }); // pas de partage
    const team = await createTeam(ana.id, { name: "Duo" });
    await prisma.teamMembership.create({ data: { teamId: team.id, userId: bob.id } });
    await prisma.sharePermission.create({ data: { recordingId: rec.id, grantedById: ana.id, granteeTeamId: team.id } });
    const c = await addComment(bob.id, rec.id, { atMs: 754_000, text: "Ici on aurait dû reculer." });
    await addComment(ana.id, rec.id, { atMs: 60_000, text: "Bon début." });
    expect((await listComments(bob.id, rec.id)).map((x) => x.atMs)).toEqual([60_000, 754_000]);
    const n = await prisma.notification.findFirstOrThrow({ where: { userId: ana.id, type: "video_comment" } });
    expect(n).toMatchObject({ title: "Bob a commenté ta vidéo à 12:34", link: `/app/videos/${rec.id}?t=754000` });
    expect(await prisma.notification.count({ where: { userId: bob.id } })).toBe(0); // pas prévenu de ses propres commentaires… ni de ceux d'Ana
    await expect(listComments(eve.id, rec.id)).rejects.toMatchObject({ status: 404 });
    await expect(deleteComment(eve.id, c.id)).rejects.toMatchObject({ status: 404 });
    await deleteComment(ana.id, c.id); // propriétaire de la vidéo
    expect(await listComments(ana.id, rec.id)).toHaveLength(1);
  });

  it("relecture pilotée : seul le pilote contrôle, position extrapolée pour les spectateurs, séance visible", async () => {
    const ana = await makeUser("Ana");
    const bob = await makeUser("Bob");
    const rec = await video(ana.id);
    const team = await createTeam(ana.id, { name: "Duo" });
    await prisma.teamMembership.create({ data: { teamId: team.id, userId: bob.id } });
    await prisma.sharePermission.create({ data: { recordingId: rec.id, grantedById: ana.id, granteeTeamId: team.id } });
    const s = await startWatch(ana.id, rec.id);
    expect(await activeWatch(bob.id, rec.id)).toMatchObject({ id: s.id, leader: "Ana", mine: false });
    await updateWatch(ana.id, s.id, { playing: true, positionMs: 60_000, rate: 1 });
    await expect(updateWatch(bob.id, s.id, { playing: false, positionMs: 0, rate: 1 })).rejects.toMatchObject({ status: 403 });
    const updated = await prisma.watchSession.findUniqueOrThrow({ where: { id: s.id } });
    const st = await watchState(bob.id, s.id, new Date(updated.updatedAt.getTime() + 2000));
    expect(st).toMatchObject({ playing: true, positionMs: 62_000, leader: "Ana", ended: false });
    const later = await watchState(bob.id, s.id, new Date(updated.updatedAt.getTime() + 31 * 60_000));
    expect(later).toMatchObject({ ended: true, playing: false });
    const eve = await makeUser("Eve");
    await expect(watchState(eve.id, s.id)).rejects.toMatchObject({ status: 404 });
  });
});
