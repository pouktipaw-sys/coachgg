// Habitudes sur plusieurs parties et objectif « une seule chose à tenir », vérifié après chaque partie analysée.
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { badRequest } from "./errors";
import { notify } from "./notifications";
import {
  HABITS,
  checkHabitGoal,
  computeHabits,
  goalCheckSentence,
  type AnalyzedGame,
} from "@/lib/analysis/habits";

/** Nombre de parties analysées prises en compte pour repérer les habitudes. */
export const HABIT_WINDOW = 10;

export type HabitMetric = { key: "habit"; flag: string; target: number };

export function isHabitMetric(m: unknown): m is HabitMetric {
  return !!m && typeof m === "object" && (m as { key?: unknown }).key === "habit" && typeof (m as { flag?: unknown }).flag === "string";
}

const gameDate = (r: { capturedAt: Date | null; createdAt: Date }) => r.capturedAt ?? r.createdAt;

/** Parties analysées (bilan établi) d'un joueur, de la plus récente à la plus ancienne. */
export async function analyzedGames(userId: string, opts: { take?: number; since?: Date; until?: Date } = {}): Promise<AnalyzedGame[]> {
  const date: Prisma.DateTimeFilter = {};
  if (opts.since) date.gte = opts.since;
  if (opts.until) date.lte = opts.until;
  const dated = opts.since || opts.until;
  const recs = await prisma.recording.findMany({
    where: {
      ownerId: userId,
      isDemo: false,
      gameReport: { not: Prisma.AnyNull },
      ...(dated ? { OR: [{ capturedAt: date }, { capturedAt: null, createdAt: date }] } : {}),
    },
    orderBy: [{ capturedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: opts.take ?? HABIT_WINDOW,
    select: {
      id: true,
      title: true,
      capturedAt: true,
      createdAt: true,
      recommendations: { where: { status: { not: "REJECTED" } }, select: { autoEvidence: true } },
    },
  });
  return recs
    .map((r) => ({
      recordingId: r.id,
      title: r.title,
      at: gameDate(r),
      moments: r.recommendations.map((m) => (m.autoEvidence as { flags?: string[] } | null)?.flags ?? []),
    }))
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

export async function userHabits(userId: string) {
  const games = await analyzedGames(userId);
  return { games: games.length, habits: computeHabits(games) };
}

/** Progrès d'un objectif d'habitude : parties analysées depuis son début, tenue ou non. */
export async function habitGoalProgress(goal: { ownerId: string | null; metric: unknown; periodStart: Date; periodEnd: Date | null }) {
  if (!goal.ownerId || !isHabitMetric(goal.metric)) return null;
  const games = await analyzedGames(goal.ownerId, { since: goal.periodStart, until: goal.periodEnd ?? undefined, take: 50 });
  return checkHabitGoal(goal.metric.flag, goal.metric.target, games);
}

/**
 * Prendre une habitude comme objectif. Un seul objectif d'habitude actif à la fois :
 * le précédent est clos (« remplacé »), pour ne garder qu'une chose à surveiller en partie.
 */
export async function createHabitGoal(userId: string, flag: string) {
  const def = HABITS[flag];
  if (!def) throw badRequest("Habitude inconnue.");
  const active = await prisma.goal.findMany({ where: { ownerId: userId, status: "ACTIVE" }, select: { id: true, metric: true } });
  const previous = active.filter((g) => isHabitMetric(g.metric));
  const same = previous.find((g) => (g.metric as HabitMetric).flag === flag);
  if (same) return prisma.goal.findUniqueOrThrow({ where: { id: same.id } });
  return prisma.$transaction(async (tx) => {
    if (previous.length)
      await tx.goal.updateMany({
        where: { id: { in: previous.map((g) => g.id) } },
        data: { status: "ABANDONED", review: `Remplacé par l'objectif « ${def.goal} ».` },
      });
    return tx.goal.create({
      data: {
        ownerId: userId,
        title: def.goal,
        reason: `Habitude repérée sur tes dernières parties : ${def.label.toLowerCase()}.`,
        expectedBehavior: def.howTo,
        metric: { key: "habit", flag, target: def.target } satisfies HabitMetric,
        periodEnd: new Date(Date.now() + 30 * 86400_000),
      },
    });
  });
}

export type GoalCheck = { goalId: string; title: string; met: boolean; count: number; target: number; streak: number; achieved: boolean; sentence: string };

/**
 * Après l'analyse d'une partie : vérifie l'objectif d'habitude actif sur cette partie, notifie le joueur,
 * et déclare l'objectif atteint après plusieurs parties tenues d'affilée. Sans objectif d'habitude actif : null.
 */
export async function checkGoalAfterGame(userId: string, recordingId: string, opts: { notify?: boolean } = {}): Promise<GoalCheck | null> {
  const shouldNotify = opts.notify ?? true;
  const goal = (await prisma.goal.findMany({ where: { ownerId: userId, status: "ACTIVE" }, orderBy: { createdAt: "desc" } })).find((g) =>
    isHabitMetric(g.metric),
  );
  if (!goal) return null;
  const metric = goal.metric as HabitMetric;
  const def = HABITS[metric.flag];
  if (!def) return null;
  const rec = await prisma.recording.findUnique({ where: { id: recordingId }, select: { capturedAt: true, createdAt: true, isDemo: true } });
  // Une partie jouée avant l'objectif (ou une démonstration) ne compte pas.
  if (!rec || rec.isDemo || gameDate(rec) < goal.periodStart) return null;
  const progress = await habitGoalProgress(goal);
  const check = progress?.checks.find((c) => c.recordingId === recordingId);
  if (!progress || !check) return null;
  const sentence = goalCheckSentence(def, check, progress.streak);
  const result: GoalCheck = {
    goalId: goal.id,
    title: goal.title,
    met: check.met,
    count: check.count,
    target: metric.target,
    streak: progress.streak,
    achieved: progress.achieved,
    sentence,
  };
  if (progress.achieved) {
    await prisma.goal.update({
      where: { id: goal.id },
      data: { status: "ACHIEVED", review: `Tenu ${progress.streak} parties d'affilée (vérifié automatiquement).` },
    });
    await notify(userId, {
      type: "goal_achieved",
      title: "Objectif atteint 🎯",
      body: `« ${goal.title} » tenu ${progress.streak} parties d'affilée. Choisis ta prochaine habitude à corriger.`,
      link: "/app/goals",
    });
  } else if (shouldNotify) {
    await notify(userId, {
      type: "goal_check",
      title: check.met ? "Objectif tenu ✓" : "Objectif pas tenu",
      body: `« ${goal.title} » — ${sentence}`,
      link: `/app/videos/${recordingId}#recap`,
    });
  }
  return result;
}

