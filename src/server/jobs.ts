// File de tâches persistante sur PostgreSQL (FOR UPDATE SKIP LOCKED).
// Pas de Redis/broker supplémentaire en V1 : une seule dépendance d'infra.
import type { AnalysisJob, JobType } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";

/** Une tâche en cours donne signe de vie toutes les 30 s (startHeartbeat) ; sans nouvelles, son worker est mort et elle est reprise. */
export const STALE_LOCK_MS = 3 * 60 * 1000;
const HEARTBEAT_MS = 30_000;
/** Au-delà, la tâche fait elle-même tomber le worker (mémoire épuisée…) : abandonnée au lieu d'être relancée sans fin. */
const MAX_INTERRUPTIONS = 2;

/** Idempotent : une même clé ne crée qu'une seule tâche. */
export async function enqueueJob(input: {
  type: JobType;
  idempotencyKey: string;
  recordingId?: string;
  matchId?: string;
  payload?: Prisma.InputJsonValue;
  maxAttempts?: number;
}): Promise<AnalysisJob> {
  return prisma.analysisJob.upsert({
    where: { idempotencyKey: input.idempotencyKey },
    update: {},
    create: {
      type: input.type,
      idempotencyKey: input.idempotencyKey,
      recordingId: input.recordingId,
      matchId: input.matchId,
      payload: input.payload,
      maxAttempts: input.maxAttempts ?? 3,
    },
  });
}

/**
 * Réserve atomiquement la prochaine tâche exécutable (ou une tâche abandonnée).
 * Les colonnes sont des « timestamp » sans fuseau écrits en UTC par Prisma : l'heure SQL
 * est donc prise en UTC explicitement (PostgreSQL sous Windows est souvent réglé sur
 * l'heure locale, ce qui décalait les durées d'une heure).
 */
/** Partage équitable : à attente égale, passe d'abord la vidéo du joueur qui en a fait analyser le moins ces 3 dernières heures. */
/** `only` / `except` : file de tâches dédiée (ex. la collecte des statistiques tourne à part de l'analyse vidéo). */
export async function claimNextJob(workerId: string, filter: { only?: JobType[]; except?: JobType[] } = {}): Promise<AnalysisJob | null> {
  const only = filter.only?.length ? Prisma.sql`AND j.type::text IN (${Prisma.join(filter.only)})` : Prisma.empty;
  const except = filter.except?.length ? Prisma.sql`AND j.type::text NOT IN (${Prisma.join(filter.except)})` : Prisma.empty;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "AnalysisJob" AS target SET
      status = 'RUNNING', "lockedAt" = (now() AT TIME ZONE 'UTC'), "lockedBy" = ${workerId},
      attempts = attempts + 1, "startedAt" = (now() AT TIME ZONE 'UTC'), "updatedAt" = (now() AT TIME ZONE 'UTC'), error = NULL
    WHERE target.id = (
      SELECT j.id FROM "AnalysisJob" j LEFT JOIN "Recording" r ON r.id = j."recordingId"
      WHERE j."cancelRequested" = false ${only} ${except} AND (
        (j.status = 'PENDING' AND j."runAfter" <= (now() AT TIME ZONE 'UTC'))
        OR (j.status = 'RUNNING' AND j."lockedAt" < (now() AT TIME ZONE 'UTC') - (${STALE_LOCK_MS} * interval '1 millisecond'))
      )
      ORDER BY (
        SELECT count(DISTINCT o."recordingId") FROM "AnalysisJob" o JOIN "Recording" ro ON ro.id = o."recordingId"
        WHERE ro."ownerId" = r."ownerId" AND o."recordingId" <> j."recordingId" AND o.type = 'ANALYZE_RECORDING'
          AND o."startedAt" > (now() AT TIME ZONE 'UTC') - interval '3 hours'
      ) ASC, j."runAfter" ASC, j."createdAt" ASC
      FOR UPDATE OF j SKIP LOCKED
      LIMIT 1
    )
    RETURNING target.id`;
  const id = rows[0]?.id;
  return id ? prisma.analysisJob.findUnique({ where: { id } }) : null;
}

export class PermanentJobError extends Error {}
export class JobCancelledError extends Error {}

export async function completeJob(job: AnalysisJob, result: Prisma.InputJsonValue, status: "SUCCEEDED" | "PARTIAL" | "NEEDS_REVIEW" = "SUCCEEDED") {
  const startedAt = job.startedAt ?? new Date();
  await prisma.analysisJob.update({
    where: { id: job.id },
    data: {
      status,
      result,
      progress: 100,
      finishedAt: new Date(),
      processingMs: Date.now() - startedAt.getTime(),
      lockedAt: null,
      lockedBy: null,
    },
  });
}

/** Signe de vie d'une tâche en cours. Renvoie la fonction qui l'arrête. */
export function startHeartbeat(job: AnalysisJob) {
  const t = setInterval(() => {
    prisma.analysisJob.updateMany({ where: { id: job.id, status: "RUNNING", lockedBy: job.lockedBy }, data: { lockedAt: new Date() } }).catch(() => {});
  }, HEARTBEAT_MS);
  t.unref();
  return () => clearInterval(t);
}

/** Worker disparu plusieurs fois de suite sur la même tâche. */
export function interruptedTooOften(job: AnalysisJob) {
  return job.attempts > job.maxAttempts + MAX_INTERRUPTIONS;
}

/** Arrêt propre (mise à jour du site) : les tâches en cours sont rendues tout de suite, sans compter d'essai. */
export async function releaseJobs(workerId: string) {
  const r = await prisma.analysisJob.updateMany({
    where: { lockedBy: workerId, status: "RUNNING" },
    data: { status: "PENDING", lockedAt: null, lockedBy: null, runAfter: new Date(), attempts: { decrement: 1 }, progress: 0 },
  });
  return r.count;
}

/** Nombre d'analyses et de montages qui passent avant celle-ci (en cours, ou en attente depuis plus longtemps). */
export function queueAhead(job: { id: string; runAfter: Date }) {
  return prisma.analysisJob.count({
    where: {
      id: { not: job.id },
      type: { in: ["ANALYZE_RECORDING", "RENDER_RECAP", "EXPORT_CLIP"] },
      cancelRequested: false,
      OR: [{ status: "RUNNING" }, { status: "PENDING", runAfter: { lt: job.runAfter } }],
    },
  });
}

/** Échec : nouvelle tentative avec backoff exponentiel, sauf erreur permanente. */
export async function failJob(job: AnalysisJob, err: unknown): Promise<"retry" | "failed" | "cancelled"> {
  const message = err instanceof Error ? err.message : String(err);
  const startedAt = job.startedAt ?? new Date();
  const base = { lockedAt: null, lockedBy: null, error: message.slice(0, 2000), processingMs: Date.now() - startedAt.getTime() };
  if (err instanceof JobCancelledError) {
    await prisma.analysisJob.update({ where: { id: job.id }, data: { ...base, status: "CANCELLED", finishedAt: new Date() } });
    return "cancelled";
  }
  const permanent = err instanceof PermanentJobError;
  if (!permanent && job.attempts < job.maxAttempts) {
    const delayMs = Math.min(10 * 60_000, 5_000 * 2 ** (job.attempts - 1));
    await prisma.analysisJob.update({
      where: { id: job.id },
      data: { ...base, status: "PENDING", runAfter: new Date(Date.now() + delayMs) },
    });
    return "retry";
  }
  await prisma.analysisJob.update({ where: { id: job.id }, data: { ...base, status: "FAILED", finishedAt: new Date() } });
  return "failed";
}

/** Relance manuelle d'une tâche échouée (bouton « Réessayer »). */
export async function retryJob(jobId: string) {
  return prisma.analysisJob.update({
    where: { id: jobId },
    data: { status: "PENDING", attempts: 0, runAfter: new Date(), error: null, cancelRequested: false, progress: 0 },
  });
}

export async function setJobProgress(jobId: string, progress: number) {
  const job = await prisma.analysisJob.update({
    where: { id: jobId },
    data: { progress: Math.max(0, Math.min(99, Math.round(progress))), lockedAt: new Date() },
    select: { cancelRequested: true },
  });
  if (job.cancelRequested) throw new JobCancelledError("Traitement annulé par l'utilisateur.");
}
