// Worker de traitements longs (processus séparé du serveur web).
// Lancement : npm run worker
import os from "node:os";
import type { AnalysisJob } from "@prisma/client";
import { prisma } from "../server/db";
import { PermanentJobError, claimNextJob, completeJob, failJob, interruptedTooOften, releaseJobs, startHeartbeat } from "../server/jobs";
import { QUICK_JOBS, STATS_JOBS, SYNC_JOBS, SYNC_LANES, VIDEO_JOBS, analysisLanes } from "../lib/workerLanes";
import { trimLocalVideos } from "../server/video/space";
import { markRecordingFailed, processRecording } from "../server/video/process";
import { purgeExpiredRecordings } from "../server/retention";
import { storage } from "../server/storage";
import { offsiteBackups } from "../server/backups";
import { reportError } from "../server/errorReports";
import { env } from "../lib/env";
import { sendWeeklyReviews } from "../server/progress";
import { exportClip, markExportFailed } from "../server/clipExport";
import { analyzeRecording, autoRequestAnalysis } from "../server/analysis/job";
import { runRiotSync } from "../server/riot/import";
import { markRecapFailed, renderRecap } from "../server/recap";
import { runMetaCrawl, scheduleMetaCrawls } from "../server/meta";
import { checkNewPatch } from "../server/patchNotes";

const workerId = `${os.hostname()}:${process.pid}`;
let stopping = false;

export async function runJob(job: AnalysisJob) {
  const t0 = Date.now();
  const stopHeartbeat = startHeartbeat(job);
  try {
    if (interruptedTooOften(job)) throw new PermanentJobError("Traitement interrompu plusieurs fois : vidéo trop lourde pour ce serveur ?");
    let result: unknown;
    let status: "SUCCEEDED" | "PARTIAL" | "NEEDS_REVIEW" = "SUCCEEDED";
    switch (job.type) {
      case "PROCESS_RECORDING":
        result = await processRecording(job);
        if (job.recordingId) await autoRequestAnalysis(job.recordingId).catch(() => {});
        break;
      case "ANALYZE_RECORDING": {
        const r = await analyzeRecording(job);
        result = r.result;
        status = r.status;
        break;
      }
      case "EXPORT_CLIP":
        result = await exportClip(job);
        break;
      case "RENDER_RECAP":
        result = await renderRecap(job);
        break;
      case "RIOT_SYNC":
        result = await runRiotSync(job);
        break;
      case "META_CRAWL":
        result = await runMetaCrawl(job);
        break;
      default:
        throw new Error(`Type de tâche non pris en charge : ${job.type}`);
    }
    await completeJob(job, (result ?? {}) as object, status);
    log(job, `terminé en ${Date.now() - t0} ms`);
  } catch (e) {
    const outcome = await failJob(job, e).catch(() => "failed" as const);
    log(job, `${outcome} : ${e instanceof Error ? e.message : String(e)}`);
    const clipId = (job.payload as { clipId?: string } | null)?.clipId;
    if (outcome !== "retry" && job.type === "EXPORT_CLIP" && clipId) {
      await markExportFailed(clipId, e instanceof Error ? e.message : "Échec du rendu.");
    }
    if (outcome !== "retry" && job.type === "RENDER_RECAP" && job.recordingId) {
      await markRecapFailed(job.recordingId, e instanceof Error ? e.message : "Échec du montage.");
    }
    if (outcome === "failed" && job.type === "PROCESS_RECORDING" && job.recordingId) {
      await markRecordingFailed(job.recordingId, e instanceof Error ? e.message : "Échec du traitement.");
    }
  } finally {
    stopHeartbeat();
  }
}

function log(job: AnalysisJob, msg: string) {
  console.log(`[worker] ${job.type} ${job.id} (essai ${job.attempts}/${job.maxAttempts}) ${msg}`);
}

/** Traite les tâches disponibles puis rend la main (utilisé aussi par les tests). */
export async function drain(max = 100, filter: Parameters<typeof claimNextJob>[1] = {}) {
  let n = 0;
  while (n < max) {
    const job = await claimNextJob(workerId, filter);
    if (!job) break;
    await runJob(job);
    n++;
  }
  return n;
}

/** Une file : prend ses tâches l'une après l'autre, attend `idleMs` quand il n'y en a pas. */
async function lane(name: string, filter: Parameters<typeof claimNextJob>[1], idleMs: number) {
  while (!stopping) {
    const n = await drain(1, filter).catch((e) => {
      console.error(`[worker] erreur (${name}) :`, e instanceof Error ? e.message : e);
      void reportError("worker", e, { path: name });
      return 0;
    });
    if (n === 0) await new Promise((r) => setTimeout(r, idleMs));
  }
}

/** Arrêt demandé (mise à jour, redémarrage) : tâches rendues à la file, reprises aussitôt par le prochain worker. */
async function shutdown() {
  if (stopping) return;
  stopping = true;
  const n = await releaseJobs(workerId).catch(() => 0);
  console.log(`[worker] arrêt${n ? ` : ${n} tâche(s) rendue(s) à la file` : ""}`);
  process.exit(0);
}

async function main() {
  console.log(`[worker] démarré (${workerId})`);
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
  let lastPurge = 0;
  let lastMetaSchedule = 0;
  // Files séparées : la collecte des statistiques (longue, limitée par le quota Riot) et les analyses ne retardent
  // jamais une vidéo à rendre lisible ni un import de parties.
  const heavy = analysisLanes(os.availableParallelism(), os.totalmem(), process.env.WORKER_ANALYSES);
  console.log(`[worker] ${heavy} analyse(s) de front`);
  void lane("collecte des statistiques", { only: STATS_JOBS }, 5000);
  void lane("vidéos à rendre lisibles", { only: VIDEO_JOBS }, 1500);
  for (let i = 0; i < SYNC_LANES; i++) void lane("import Riot", { only: SYNC_JOBS }, 1500);
  for (let i = 0; i < heavy; i++) void lane("analyse", { except: [...STATS_JOBS, ...QUICK_JOBS] }, 1500);
  while (!stopping) {
    if (Date.now() - lastPurge > 900_000) {
      lastPurge = Date.now();
      await purgeExpiredRecordings()
        .then((n) => n && console.log(`[worker] conservation : ${n} vidéo(s) purgée(s)`))
        .catch((e) => console.error("[worker] purge échouée :", e instanceof Error ? e.message : e));
      await checkNewPatch()
        .then(async (r) => {
          if (!r.changed) return;
          console.log(`[worker] nouveau patch ${r.version} : ${r.notified} joueur(s) prévenu(s)`);
          await scheduleMetaCrawls(new Date(), { rush: r.version }); // statistiques du nouveau patch au plus vite
        })
        .catch(() => {}); // données du jeu injoignables : on réessaie au passage suivant
      // Stockage externe : copies locales anciennes effacées (elles restent dans le stockage externe).
      if (env.s3)
        await storage()
          .trimCache(env.storageCacheDays * 86400_000)
          .then((r) => r.files && console.log(`[worker] cache disque : ${r.files} fichier(s), ${(r.bytes / 1e9).toFixed(2)} Go libérés`))
          .catch((e) => console.error("[worker] nettoyage du cache échoué :", e instanceof Error ? e.message : e));
      // Disque du serveur presque plein : vidéos les plus anciennes retirées, analyses gardées.
      await trimLocalVideos()
        .then((n) => n && console.log(`[worker] place : ${n} ancienne(s) vidéo(s) retirée(s)`))
        .catch((e) => console.error("[worker] ménage des vidéos échoué :", e instanceof Error ? e.message : e));
      // Sauvegardes de la base : copie hors du serveur (stockage externe).
      await offsiteBackups()
        .then((r) => (r.uploaded || r.pruned) && console.log(`[worker] sauvegardes : ${r.uploaded} copiée(s) hors du serveur, ${r.pruned} ancienne(s) supprimée(s)`))
        .catch((e) => console.error("[worker] copie des sauvegardes échouée :", e instanceof Error ? e.message : e));
      await sendWeeklyReviews()
        .then((n) => n && console.log(`[worker] bilans hebdomadaires : ${n} notification(s)`))
        .catch((e) => console.error("[worker] bilans hebdomadaires échoués :", e instanceof Error ? e.message : e));
    }
    if (Date.now() - lastMetaSchedule > 60_000) {
      lastMetaSchedule = Date.now(); // créneaux de META_CRAWL_EVERY_MIN minutes, vérifiés chaque minute
      await scheduleMetaCrawls().catch(() => {});
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}

if (process.argv[1] && /worker[\\/]index\.ts$/.test(process.argv[1])) {
  void main();
}
