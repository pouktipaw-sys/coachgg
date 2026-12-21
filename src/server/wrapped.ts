// Wrapped de l'année : récupère les parties réelles du joueur et calcule le bilan (src/lib/wrapped.ts).
import { prisma } from "./db";
import { ddChampions, findChampion } from "./riot/ddragon";
import { CURRENT_SCORE_CONFIG } from "@/lib/scoring/config";
import { computeWrapped, type WrappedGame } from "@/lib/wrapped";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";

type RankEntry = { queue: string; tier: string; division?: string; rank?: string; lp?: number; leaguePoints?: number; wins?: number; losses?: number };

export async function wrappedFor(userId: string, year = new Date().getFullYear()) {
  const from = new Date(year, 0, 1), to = new Date(year + 1, 0, 1);
  const parts = await prisma.matchParticipant.findMany({
    where: { userId, match: { isDemo: false, gameStartAt: { gte: from, lt: to } } },
    include: {
      statistics: { select: { kills: true, deaths: true, assists: true, creepScore: true, visionScore: true } },
      scores: { where: { scoreVersionId: CURRENT_SCORE_CONFIG.version }, select: { overall: true, components: true } },
      match: { select: { id: true, gameStartAt: true, durationSec: true, timelineFacts: true, participants: { select: { teamSide: true, puuid: true, riotGameName: true, userId: true } } } },
    },
  });
  const games: WrappedGame[] = parts.map((p) => {
    const sc = p.scores[0];
    const comps = Array.isArray(sc?.components) ? (sc!.components as { key: string; score: number | null; available: boolean }[]) : [];
    return {
      matchId: p.match.id,
      date: p.match.gameStartAt!,
      win: p.win,
      champion: p.championName,
      role: p.role,
      durationSec: p.match.durationSec,
      kills: p.statistics?.kills ?? 0,
      deaths: p.statistics?.deaths ?? 0,
      assists: p.statistics?.assists ?? 0,
      cs: p.statistics?.creepScore ?? null,
      vision: p.statistics?.visionScore ?? null,
      score: sc?.overall ?? null,
      components: Object.fromEntries(comps.filter((c) => c.available && c.score != null).map((c) => [c.key, c.score!])),
      allies: p.match.participants.filter((o) => o.teamSide === p.teamSide && o.puuid !== p.puuid && o.userId !== userId && o.riotGameName).map((o) => o.riotGameName!),
      puuid: p.puuid,
      timeline: (p.match.timelineFacts as unknown as CompactTimeline | null) ?? null,
    };
  });
  const w = computeWrapped(year, games);
  if (!w) return null;

  // Rang : actuel (compte principal) et premier relevé de l'année s'il est plus ancien.
  const identity = await prisma.gameIdentity.findFirst({ where: { userId }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { id: true, gameName: true, tagLine: true, rank: true } });
  const ranks = Array.isArray(identity?.rank) ? (identity!.rank as RankEntry[]) : [];
  const solo = ranks.find((r) => r.queue === "RANKED_SOLO_5x5") ?? ranks[0] ?? null;
  const first = identity ? await prisma.rankSnapshot.findFirst({ where: { identityId: identity.id, queue: solo?.queue ?? "RANKED_SOLO_5x5", at: { gte: from, lt: to } }, orderBy: { at: "asc" } }) : null;
  const now = solo ? { tier: solo.tier, division: solo.division ?? solo.rank ?? "", lp: solo.lp ?? solo.leaguePoints ?? 0, wins: solo.wins ?? null, losses: solo.losses ?? null } : null;
  const start = first && now && (first.tier !== now.tier || first.division !== now.division || first.lp !== now.lp) ? { tier: first.tier, division: first.division, lp: first.lp, at: first.at } : null;

  // Fonds : splash du champion le plus joué et de la meilleure partie (Data Dragon).
  const champs = await ddChampions().catch(() => []);
  const splash = (name: string) => {
    const c = findChampion(champs, name);
    return c ? `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.id}_0.jpg` : null;
  };
  return {
    ...w,
    player: identity ? `${identity.gameName}#${identity.tagLine}` : null,
    rank: now ? { now, start } : null,
    splash: { top: w.champions[0] ? splash(w.champions[0].name) : null, best: w.bestGame ? splash(w.bestGame.champion) : null, worst: w.worstDeath ? splash(w.worstDeath.champion) : null },
  };
}
export type WrappedView = NonNullable<Awaited<ReturnType<typeof wrappedFor>>>;
