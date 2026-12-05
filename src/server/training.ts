// Entraînement : rassemble les parties réelles d'un joueur et applique les règles de src/lib/training.ts.
import { prisma } from "./db";
import { CURRENT_SCORE_CONFIG } from "@/lib/scoring/config";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";
import { levelOf, matchFacts, tiltCheck, weeklyImprovement, weeklyPlan, xpOf, type MatchFacts } from "@/lib/training";
import { friendIds } from "./riot/explorer";

/** Parties réelles (hors démo) d'un ou plusieurs joueurs, les plus récentes d'abord. */
export async function factsFor(userIds: string[], take = 60): Promise<Map<string, MatchFacts[]>> {
  const parts = await prisma.matchParticipant.findMany({
    where: { userId: { in: userIds }, match: { isDemo: false } },
    orderBy: { match: { gameStartAt: "desc" } },
    take: take * userIds.length,
    select: {
      userId: true,
      puuid: true,
      role: true,
      win: true,
      statistics: { select: { deaths: true, creepScore: true, visionScore: true, controlWardsBought: true } },
      scores: { where: { scoreVersionId: CURRENT_SCORE_CONFIG.version }, select: { overall: true } },
      match: { select: { gameStartAt: true, createdAt: true, durationSec: true, timelineFacts: true } },
    },
  });
  const out = new Map<string, MatchFacts[]>(userIds.map((id) => [id, []]));
  for (const p of parts) {
    const list = out.get(p.userId!);
    if (!list || list.length >= take) continue;
    list.push(
      matchFacts({
        at: p.match.gameStartAt ?? p.match.createdAt,
        win: p.win,
        role: p.role,
        durationSec: p.match.durationSec,
        puuid: p.puuid,
        timeline: (p.match.timelineFacts as unknown as CompactTimeline | null) ?? null,
        stats: p.statistics,
        score: p.scores[0]?.overall ?? null,
      }),
    );
  }
  return out;
}

export async function trainingOverview(userId: string, now = new Date()) {
  const facts = (await factsFor([userId], 80)).get(userId) ?? [];
  const plan = weeklyPlan(facts, now);
  const tilt = tiltCheck(facts, now);
  const [games, wins, goalsAchieved, quiz] = await Promise.all([
    prisma.matchParticipant.count({ where: { userId, match: { isDemo: false } } }),
    prisma.matchParticipant.count({ where: { userId, win: true, match: { isDemo: false } } }),
    prisma.goal.count({ where: { ownerId: userId, status: "ACHIEVED" } }),
    prisma.appState.findUnique({ where: { key: `quiz:${userId}` } }),
  ]);
  const quizCorrect = (quiz?.value as { correct?: number } | null)?.correct ?? 0;
  // Exercices réussis : semaine en cours (les semaines passées comptent dans l'historique des parties, pas ici).
  const exercisesDone = plan.exercises.filter((e) => e.done).length;
  const level = levelOf(xpOf({ games, wins, exercisesDone, goalsAchieved, quizCorrect }));
  return { plan, tilt, level, quizCorrect };
}

/** Duel de la semaine : toi et tes amis, classés par progression de la note moyenne. */
export async function weeklyDuel(userId: string, now = new Date()) {
  const ids = [userId, ...(await friendIds(userId))].slice(0, 30);
  const [facts, users] = await Promise.all([factsFor(ids, 40), prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })]);
  return users
    .map((u) => ({ userId: u.id, name: u.displayName, isMe: u.id === userId, ...weeklyImprovement(facts.get(u.id) ?? [], now) }))
    .sort((a, b) => (b.delta ?? -99) - (a.delta ?? -99) || b.games - a.games);
}
