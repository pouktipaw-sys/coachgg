// Défis ciblés : proposés à partir des faiblesses mesurées, vérifiés automatiquement après chaque partie
// (import Riot ou saisie), notifiés quand ils sont réussis ou manqués.
import { z } from "zod";
import { prisma } from "./db";
import { forget, memo } from "./cache";
import { badRequest, notFound } from "./errors";
import { notify } from "./notifications";
import { CHALLENGE_INFO, isMet, measure, proposeChallenge, verdictOf, type ChallengeKind, type ChallengeResult, type GameMeasure } from "@/lib/challenges";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";

const KINDS = Object.keys(CHALLENGE_INFO) as ChallengeKind[];

/** CS à 10 minutes d'un joueur d'après la timeline compacte (null si absente). */
function csAt10(ct: CompactTimeline | null, puuid: string | null): number | null {
  if (!ct || !puuid) return null;
  const pid = ct.participants.find((p) => p.puuid === puuid)?.pid;
  const f = ct.frames.find((x) => Math.abs(x.t - 600_000) <= 30_000);
  return pid && f?.cs?.[String(pid)] != null ? f.cs[String(pid)]! : null;
}

async function participantMeasure(p: { puuid: string | null; role: string | null; statistics: { deaths: number; creepScore: number | null; visionScore: number | null } | null; match: { durationSec: number; timelineFacts: unknown } }): Promise<GameMeasure> {
  return {
    deaths: p.statistics?.deaths ?? null,
    cs: p.statistics?.creepScore ?? null,
    vision: p.statistics?.visionScore ?? null,
    durationSec: p.match.durationSec,
    csAt10: csAt10(p.match.timelineFacts as CompactTimeline | null, p.puuid),
    role: p.role,
  };
}

/** Mesures des 10 dernières parties (Faille, hors démo). */
export async function recentMeasures(userId: string) {
  const parts = await prisma.matchParticipant.findMany({
    where: { userId, match: { isDemo: false, gameMode: { notIn: ["ARAM", "ARENA"] } } },
    include: { statistics: { select: { deaths: true, creepScore: true, visionScore: true } }, match: { select: { durationSec: true, timelineFacts: true, gameStartAt: true, createdAt: true } } },
    orderBy: [{ match: { gameStartAt: "desc" } }, { createdAt: "desc" }],
    take: 10,
  });
  return Promise.all(parts.map(participantMeasure));
}

/** Défi proposé (calcul sur 10 parties et leurs chronologies : gardé 1 min). */
export async function suggestChallenge(userId: string) {
  return memo(`challenge-suggest:${userId}`, 60_000, async () => proposeChallenge(await recentMeasures(userId)));
}

export async function activeChallenge(userId: string) {
  return prisma.challenge.findFirst({ where: { userId, status: "ACTIVE" }, orderBy: { createdAt: "desc" } });
}

const startSchema = z.object({ kind: z.enum(KINDS as [ChallengeKind, ...ChallengeKind[]]).optional(), target: z.number().min(0).max(200).optional(), games: z.number().int().min(1).max(10).optional() });

/** Démarre un défi (proposé, ou choisi) ; un seul actif à la fois (l'ancien est annulé). */
export async function startChallenge(userId: string, raw: unknown) {
  const input = startSchema.parse(raw ?? {});
  let kind = input.kind;
  let target = input.target;
  let reason = "Défi choisi par toi.";
  if (!kind || target == null) {
    const s = await suggestChallenge(userId);
    if (!s) throw badRequest("Pas assez de parties mesurées pour proposer un défi (au moins 3), ou aucune faiblesse nette : bravo.");
    kind = s.kind;
    target = s.target;
    reason = s.reason;
  }
  await prisma.challenge.updateMany({ where: { userId, status: "ACTIVE" }, data: { status: "CANCELLED", closedAt: new Date() } });
  forget(`challenge-suggest:${userId}`);
  return prisma.challenge.create({ data: { userId, kind, target, reason, games: input.games ?? 3 } });
}

export async function cancelChallenge(userId: string, id: string) {
  const c = await prisma.challenge.findUnique({ where: { id } });
  if (!c || c.userId !== userId) throw notFound("Défi");
  await prisma.challenge.update({ where: { id }, data: { status: "CANCELLED", closedAt: new Date() } });
}

export const challengeLabel = (c: { kind: string; target: number }) => CHALLENGE_INFO[c.kind as ChallengeKind]?.label(c.target) ?? c.kind;

/** Après l'enregistrement d'une partie : met à jour les défis actifs de ses joueurs. */
export async function evaluateChallengesForMatch(matchId: string) {
  const parts = await prisma.matchParticipant.findMany({
    where: { matchId, userId: { not: null }, match: { isDemo: false } },
    include: { statistics: { select: { deaths: true, creepScore: true, visionScore: true } }, match: { select: { durationSec: true, timelineFacts: true, gameStartAt: true, createdAt: true, gameMode: true } } },
  });
  let updated = 0;
  for (const p of parts) forget(`challenge-suggest:${p.userId}`); // nouvelle partie : proposition à recalculer
  for (const p of parts) {
    if (p.match.gameMode === "ARAM" || p.match.gameMode === "ARENA") continue;
    const c = await activeChallenge(p.userId!);
    const playedAt = p.match.gameStartAt ?? p.match.createdAt;
    if (!c || playedAt < c.createdAt) continue; // partie jouée avant le défi
    const results = (c.results as ChallengeResult[]) ?? [];
    if (results.some((r) => r.matchId === matchId) || results.length >= c.games) continue;
    const value = measure(c.kind as ChallengeKind, await participantMeasure(p));
    if (value == null) continue;
    const next = [...results, { matchId, value, met: isMet(c.kind as ChallengeKind, value, c.target) }];
    const status = verdictOf(next, c.games);
    await prisma.challenge.update({ where: { id: c.id }, data: { results: next, status, ...(status !== "ACTIVE" ? { closedAt: new Date() } : {}) } });
    updated++;
    forget(`challenge-suggest:${p.userId}`);
    if (status !== "ACTIVE") {
      const met = next.filter((r) => r.met).length;
      await notify(p.userId!, {
        type: "challenge",
        title: status === "SUCCEEDED" ? `🎯 Défi réussi : ${challengeLabel(c)}` : `Défi manqué : ${challengeLabel(c)}`,
        body: `${met} partie(s) sur ${next.length} dans l'objectif.${status === "SUCCEEDED" ? " Un nouveau défi t'attend sur le tableau de bord." : " Réessaie, ou choisis un objectif plus proche."}`,
        link: "/app#defi",
      });
    }
  }
  return updated;
}

/** Résultat du défi pour une partie (bilan d'après-partie). */
export async function challengeForMatch(userId: string, matchId: string) {
  const list = await prisma.challenge.findMany({ where: { userId, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 5 });
  for (const c of list) {
    const results = c.results as ChallengeResult[];
    const r = results.find((x) => x.matchId === matchId);
    if (r) return { label: challengeLabel(c), value: r.value, met: r.met, done: results.length, games: c.games, status: c.status };
  }
  return null;
}
