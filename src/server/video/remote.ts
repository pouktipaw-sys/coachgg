// Traitement vidéo sans serveur permanent : une machine temporaire (Vercel Sandbox) démarre quand une vidéo attend,
// installe FFmpeg et l'analyse, vide la file, puis s'éteint. Rien à payer : au-delà du quota gratuit du mois,
// Vercel refuse le démarrage (pas de facture) et la vidéo reste en attente.
import type { JobType } from "@prisma/client";
import { prisma } from "../db";
import { env } from "@/lib/env";
import { STALE_LOCK_MS } from "../jobs";
import { directUpload } from "./uploads";

export const VIDEO_JOBS: JobType[] = ["PROCESS_RECORDING", "ANALYZE_RECORDING", "EXPORT_CLIP", "RENDER_RECAP"];
const TAG = { role: "coachgg-video" };
const PASS = ["DATABASE_URL", "BLOB_READ_WRITE_TOKEN", "RIOT_API_KEY", "ANTHROPIC_API_KEY", "SMTP_URL", "MAIL_FROM", "BLOB_KEEP_BYTES"] as const;
export const REMOTE_BUSY = "La machine d'analyse gratuite n'est pas disponible (limite du mois probablement atteinte). Ta vidéo reste en attente et repartira toute seule.";

/** Une tâche vidéo attend-elle une machine (en attente, ou abandonnée par une machine disparue) ? */
export async function videoJobWaiting(recordingId?: string) {
  return prisma.analysisJob.findFirst({
    where: {
      type: { in: VIDEO_JOBS },
      cancelRequested: false,
      ...(recordingId ? { recordingId } : {}),
      OR: [{ status: "PENDING" }, { status: "RUNNING", lockedAt: { lt: new Date(Date.now() - STALE_LOCK_MS) } }],
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, type: true, error: true },
  });
}

let starting = 0;
/** Démarre une machine si une tâche vidéo attend et qu'aucune ne tourne. À appeler dans after(). Sans effet ailleurs que sur Vercel. */
export async function kickVideoWorker() {
  if (!directUpload() || Date.now() - starting < 20_000) return;
  starting = Date.now();
  try {
    if (!(await videoJobWaiting())) return;
    const { Sandbox } = await import("@vercel/sandbox");
    const page = await Sandbox.list({ tags: TAG, limit: 10 });
    if (page.sandboxes.some((s) => s.status === "running" || s.status === "pending")) return; // elle prendra la tâche
    const box = await Sandbox.create({
      name: `coachgg-video-${Date.now()}`,
      persistent: false,
      region: "cdg1",
      failoverRegions: ["fra1", "dub1"],
      resources: { vcpus: 4 },
      timeout: 45 * 60_000,
      tags: TAG,
      source: {
        type: "git",
        url: `https://github.com/${process.env.VERCEL_GIT_REPO_OWNER ?? "pouktipaw-sys"}/${process.env.VERCEL_GIT_REPO_SLUG ?? "coachgg"}.git`,
        revision: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_GIT_COMMIT_REF,
        depth: 1,
      },
    });
    await box.runCommand({
      cmd: "bash",
      args: ["-c", 'cd "$(dirname "$(find /vercel -maxdepth 3 -path "*/deploy/video-worker.sh" -print -quit)")/.." && bash deploy/video-worker.sh'],
      detached: true,
      env: {
        ...Object.fromEntries(PASS.flatMap((k) => (process.env[k] ? [[k, process.env[k]!]] : []))),
        APP_URL: env.appUrl,
        STORAGE_DIR: "/tmp/coachgg-storage",
        FFMPEG_THREADS: "4",
      },
    });
    console.log(`[video] machine démarrée : ${box.name}`);
  } catch (e) {
    console.error("[video] démarrage impossible :", e instanceof Error ? e.message : e);
    await prisma.analysisJob.updateMany({ where: { type: { in: VIDEO_JOBS }, status: "PENDING" }, data: { error: REMOTE_BUSY } });
  }
}
