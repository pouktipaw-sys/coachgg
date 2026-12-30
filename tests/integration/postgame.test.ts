import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { buildPostGame, latestPostGame, notifyPostGame, postGameText } from "@/server/postgame";
import { afterMatchSaved } from "@/server/matches/service";
import { makeUser } from "./helpers";

async function game(userId: string, endedMinutesAgo: number, win = true) {
  const m = await prisma.match.create({
    data: {
      source: "RIOT_API", riotMatchId: `EUW1_${Math.random().toString(36).slice(2)}`, gameMode: "RANKED_SOLO", durationSec: 1800,
      gameStartAt: new Date(Date.now() - (endedMinutesAgo + 30) * 60_000),
      participants: { create: [{ userId, championName: "Ahri", role: "MIDDLE", teamSide: 100, win, statistics: { create: { kills: 9, deaths: 2, assists: 7, creepScore: 260, visionScore: 30, damageToChampions: 28000, goldEarned: 13000 } } }] },
    },
  });
  await afterMatchSaved(m.id);
  return m;
}

describe("bilan d'après-partie", () => {
  it("partie récente : une notification, une seule ; contenu ; historique ancien jamais notifié", async () => {
    const ana = await makeUser("Ana");
    const m = await game(ana.id, 5);
    expect(await notifyPostGame(ana.id, m.id)).toBe(true);
    expect(await notifyPostGame(ana.id, m.id)).toBe(false); // déjà envoyée
    const n = await prisma.notification.findFirstOrThrow({ where: { userId: ana.id, type: "postgame" } });
    expect(n.title).toMatch(/^Bilan — Ahri · Victoire/);
    expect(n.body).toContain("9/2/7 en 30 min.");
    expect(n.link).toBe(`/app/matches/${m.id}#bilan`);
    const old = await game(ana.id, 60 * 24 * 3);
    expect(await notifyPostGame(ana.id, old.id)).toBe(false); // synchronisation de l'historique

    const b = await buildPostGame(ana.id, m.id);
    expect(b).toMatchObject({ champion: "Ahri", win: true, kda: "9/2/7", recording: null, links: { match: `/app/matches/${m.id}`, video: null } });
    expect(postGameText(b).body).not.toContain("vidéo");
    expect((await latestPostGame(ana.id))?.matchId).toBe(m.id);
    await expect(buildPostGame((await makeUser("Eve")).id, m.id)).rejects.toMatchObject({ status: 404 });
  });

  it("avec vidéo : moments clés et lien vers la vidéo", async () => {
    const ana = await makeUser("Ana");
    const m = await game(ana.id, 3, false);
    const rec = await prisma.recording.create({ data: { ownerId: ana.id, matchId: m.id, title: "Partie", originalFilename: "x.mp4", declaredMime: "", sizeBytes: 1n, originalKey: "k", status: "READY", gameStartOffsetMs: 10_000 } });
    await prisma.recommendation.create({ data: { recordingId: rec.id, kind: "MISTAKE", category: "POSITIONING", title: "Mort sans vision", contextStartMs: 70_000, slowdownStartMs: 75_000, decisionMs: 85_000, endMs: 90_000, interpretation: "", alternatives: [], advice: "", confidence: "MEDIUM", confidenceReason: "x", status: "PUBLISHED", provenance: "MANUAL" } });
    const b = await buildPostGame(ana.id, m.id);
    expect(b.recording).toMatchObject({ id: rec.id, moments: [{ title: "Mort sans vision", at: "1:15" }] });
    expect(b.links.video).toBe(`/app/videos/${rec.id}`);
    expect(postGameText(b).body).toContain("🎬");
    // Erreur n°1 : le moment de la vidéo, dès qu'il a un conseil (temps de jeu, instant où ouvrir la vidéo).
    expect(b.mistake?.source).not.toBe("video");
    await prisma.recommendation.updateMany({ where: { recordingId: rec.id }, data: { advice: "Pose une balise avant d'avancer." } });
    expect((await buildPostGame(ana.id, m.id)).mistake).toMatchObject({ source: "video", title: "Mort sans vision", clock: "1:15", videoMs: 70_000, toConfirm: false });
  });
});
