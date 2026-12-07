// Politique de conservation : purge des vidéos plus anciennes que le délai choisi
// par l'utilisateur (PlayerProfile.retentionDays). Exécutée par le worker.
import { prisma } from "./db";
import { storage, recordingPrefix } from "./storage";

export async function purgeExpiredRecordings(now = new Date()) {
  const profiles = await prisma.playerProfile.findMany({ where: { retentionDays: { not: null } }, select: { userId: true, retentionDays: true } });
  let deleted = 0;
  for (const p of profiles) {
    const cutoff = new Date(now.getTime() - p.retentionDays! * 86400_000);
    const old = await prisma.recording.findMany({ where: { ownerId: p.userId, createdAt: { lt: cutoff } }, select: { id: true, ownerId: true } });
    for (const r of old) {
      await prisma.analysisJob.updateMany({ where: { recordingId: r.id, status: { in: ["PENDING", "RUNNING"] } }, data: { cancelRequested: true } });
      await storage().deletePrefix(recordingPrefix(r.ownerId, r.id));
      await prisma.recording.delete({ where: { id: r.id } });
      deleted++;
    }
  }
  // Envois abandonnés depuis plus de 7 jours : libère l'espace disque.
  const stale = await prisma.recording.findMany({
    where: { status: "UPLOADING", updatedAt: { lt: new Date(now.getTime() - 7 * 86400_000) } },
    select: { id: true, ownerId: true },
  });
  for (const r of stale) {
    await storage().deletePrefix(recordingPrefix(r.ownerId, r.id));
    await prisma.recording.delete({ where: { id: r.id } });
    deleted++;
  }
  return deleted;
}

/** Données publiques de joueurs (souvent non inscrits) récupérées chez Riot : conservées le temps utile seulement. */
export const PUBLIC_DATA_RETENTION = { matchCacheDays: 30, playerChampionDays: 180 } as const;

/**
 * Purge les parties mises en cache (explorateur, scouting : 30 jours, re-téléchargées si besoin) et les fiches
 * « joueur × champion » de la collecte méta sans partie depuis 180 jours. Les statistiques agrégées (sans identité)
 * sont conservées.
 */
export async function purgePublicRiotData(now = new Date()) {
  const day = 86400_000;
  const cache = await prisma.riotMatchCache.deleteMany({ where: { fetchedAt: { lt: new Date(now.getTime() - PUBLIC_DATA_RETENTION.matchCacheDays * day) } } });
  const players = await prisma.metaPlayerChampion.deleteMany({ where: { lastPlayed: { lt: new Date(now.getTime() - PUBLIC_DATA_RETENTION.playerChampionDays * day) } } });
  return { matches: cache.count, players: players.count };
}
