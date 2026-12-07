// Worker de traitements longs (processus séparé du serveur web).
// Lancement : npm run worker
import os from "node:os";
import type { AnalysisJob } from "@prisma/client";
import { prisma } from "../server/db";
import { claimNextJob, completeJob, failJob } from "../server/jobs";
import { markRecordingFailed, processRecording } from "../server/video/process";
import { purgeExpiredRecordings, purgePublicRiotData } from "../server/retention";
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
  try {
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

/** Boucle dédiée aux collectes de statistiques « méta ». */
async function statsLoop() {
  while (!stopping) {
    const n = await drain(1, { only: ["META_CRAWL"] }).catch((e) => {
      console.error("[worker] erreur de collecte :", e instanceof Error ? e.message : e);
      return 0;
    });
    if (n === 0) await new Promise((r) => setTimeout(r, 5000));
  }
}

async function main() {
  console.log(`[worker] démarré (${workerId})`);
  // Le bucket des vidéos doit rester privé : avertissement bruyant sinon (vérifié une fois au démarrage).
  if (env.s3) {
    const { S3Client } = await import("../server/storage/s3");
    const sample = await prisma.recording.findFirst({ where: { playbackKey: { not: null } }, select: { playbackKey: true }, orderBy: { createdAt: "desc" } }).catch(() => null);
    new S3Client(env.s3)
      .publicAccess(sample?.playbackKey ?? undefined)
      .then((issues) => issues.length && console.error(`[worker] ⚠ STOCKAGE PUBLIC : ${issues.join(" ; ")}. Rends le bucket privé immédiatement.`))
      .catch(() => {});
  }
  process.on("SIGINT", () => (stopping = true));
  process.on("SIGTERM", () => (stopping = true));
  let lastPurge = 0;
  let lastMetaSchedule = 0;
  const stats = statsLoop();
  while (!stopping) {
    if (Date.now() - lastPurge > 3600_000) {
      lastPurge = Date.now();
      await purgeExpiredRecordings()
        .then((n) => n && console.log(`[worker] conservation : ${n} vidéo(s) purgée(s)`))
        .catch((e) => console.error("[worker] purge échouée :", e instanceof Error ? e.message : e));
      await purgePublicRiotData()
        .then((r) => (r.matches || r.players) && console.log(`[worker] données Riot publiques : ${r.matches} partie(s) en cache, ${r.players} fiche(s) joueur purgées`))
        .catch((e) => console.error("[worker] purge des données Riot échouée :", e instanceof Error ? e.message : e));
      await checkNewPatch()
        .then(async (r) => {
          if (!r.changed) return;
          console.log(`[worker] nouveau patch ${r.version} : ${r.notified} joueur(s) prévenu(s)`);
          await scheduleMetaCrawls(new Date(), { rush: r.version }); // statistiques du nouveau patch au plus vite
        })
        .catch(() => {}); // données du jeu injoignables : on réessaie à l'heure suivante
      // Stockage externe : copies locales anciennes effacées (elles restent dans le stockage externe).
      if (env.s3)
        await storage()
          .trimCache(env.storageCacheDays * 86400_000)
          .then((r) => r.files && console.log(`[worker] cache disque : ${r.files} fichier(s), ${(r.bytes / 1e9).toFixed(2)} Go libérés`))
          .catch((e) => console.error("[worker] nettoyage du cache échoué :", e instanceof Error ? e.message : e));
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
    // La collecte des statistiques (longue, limitée par le quota Riot) a sa propre boucle : elle ne retarde jamais
    // l'analyse d'une vidéo.
    const n = await drain(10, { except: ["META_CRAWL"] }).catch((e) => {
      console.error("[worker] erreur de boucle :", e instanceof Error ? e.message : e);
      void reportError("worker", e, { path: "boucle du worker" });
      return 0;
    });
    if (n === 0) await new Promise((r) => setTimeout(r, 1500));
  }
  await stats;
  await prisma.$disconnect();
  console.log("[worker] arrêté");
}

if (process.argv[1] && /worker[\\/]index\.ts$/.test(process.argv[1])) {
  void main();
}
