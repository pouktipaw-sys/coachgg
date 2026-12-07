// Overlay OBS : page publique protégée par un jeton secret (dans l'URL), qui affiche le rang du compte Riot principal,
// les points de ligue gagnés ou perdus pendant la session, le bilan et la forme des dernières parties.
// • La session = les 12 dernières heures.
// • Rang et parties rafraîchis au plus toutes les 3 minutes (quotas Riot), en tâche de fond pendant l'affichage.
import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { notFound } from "./errors";
import { env } from "@/lib/env";
import { importRecentMatches, refreshRank } from "./riot/import";

const SESSION_MS = 12 * 3600_000;
const REFRESH_MS = 3 * 60_000;
const lastRefresh = new Map<string, number>();

const newToken = () => randomBytes(18).toString("base64url");

export async function getOverlay(userId: string) {
  return (await prisma.streamOverlay.findUnique({ where: { userId } })) ?? prisma.streamOverlay.create({ data: { userId, token: newToken() } });
}

export async function regenerateOverlay(userId: string) {
  await getOverlay(userId);
  return prisma.streamOverlay.update({ where: { userId }, data: { token: newToken() } });
}

type Rank = { queue: string; tier: string; division: string; lp: number; wins: number; losses: number };

/** Données affichées par l'overlay. Rafraîchissement Riot déclenché en arrière-plan si les données ont plus de 3 min. */
export async function overlayData(token: string, opts: { refresh?: boolean } = {}) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw notFound("Overlay");
  const o = await prisma.streamOverlay.findUnique({ where: { token }, include: { user: { select: { id: true, displayName: true } } } });
  if (!o) throw notFound("Overlay");
  const userId = o.userId;
  const identity = await prisma.gameIdentity.findFirst({ where: { userId }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] });

  if (opts.refresh !== false && identity && env.riotApiKey && Date.now() - (lastRefresh.get(userId) ?? 0) > REFRESH_MS) {
    lastRefresh.set(userId, Date.now());
    // Sans attendre : l'overlay affiche tout de suite les données connues, les suivantes seront à jour.
    void Promise.allSettled([refreshRank(userId, identity.id), importRecentMatches(userId, 3)]);
  }

  const since = new Date(Date.now() - SESSION_MS);
  const games = await prisma.matchParticipant.findMany({
    where: { userId, match: { isDemo: false, OR: [{ gameStartAt: { gte: since } }, { gameStartAt: null, createdAt: { gte: since } }], gameMode: { in: ["RANKED_SOLO", "RANKED_FLEX", "NORMAL"] } } },
    include: { statistics: { select: { kills: true, deaths: true, assists: true } }, match: { select: { gameStartAt: true, createdAt: true } } },
    orderBy: [{ match: { gameStartAt: "desc" } }],
    take: 30,
  });
  const ranks = ((identity?.rank ?? []) as Rank[]).filter((r) => r.queue === "RANKED_SOLO_5x5" || r.queue === "RANKED_FLEX_SR");
  const solo = ranks.find((r) => r.queue === "RANKED_SOLO_5x5") ?? ranks[0] ?? null;
  // Variation de LP sur la session : première photo du rang avant/au début de la session → rang actuel.
  let lpDelta: number | null = null;
  if (identity && solo) {
    const before = await prisma.rankSnapshot.findFirst({ where: { identityId: identity.id, queue: solo.queue, at: { lte: since } }, orderBy: { at: "desc" } });
    const first = before ?? (await prisma.rankSnapshot.findFirst({ where: { identityId: identity.id, queue: solo.queue, at: { gte: since } }, orderBy: { at: "asc" } }));
    if (first && first.tier === solo.tier && first.division === solo.division) lpDelta = solo.lp - first.lp;
  }
  const k = games.reduce((a, g) => a + (g.statistics?.kills ?? 0), 0);
  const d = games.reduce((a, g) => a + (g.statistics?.deaths ?? 0), 0);
  const a = games.reduce((a2, g) => a2 + (g.statistics?.assists ?? 0), 0);
  return {
    name: identity ? `${identity.gameName}#${identity.tagLine}` : o.user.displayName,
    rank: solo,
    lpDelta,
    session: { games: games.length, wins: games.filter((g) => g.win).length, losses: games.filter((g) => !g.win).length, kda: games.length ? Math.round(((k + a) / Math.max(1, d)) * 100) / 100 : null },
    recent: games.slice(0, 5).map((g) => ({ win: g.win, champion: g.championName, kda: g.statistics ? `${g.statistics.kills}/${g.statistics.deaths}/${g.statistics.assists}` : null })),
    updatedAt: new Date().toISOString(),
  };
}

export type OverlayData = Awaited<ReturnType<typeof overlayData>>;
