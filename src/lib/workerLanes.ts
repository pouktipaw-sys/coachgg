// Files du worker : rendre une vidéo lisible n'attend jamais derrière une analyse de 10 minutes, ni derrière l'import
// d'un long historique Riot (des centaines de parties, ralenties par le quota de Riot).
import type { JobType } from "@prisma/client";

export const STATS_JOBS: JobType[] = ["META_CRAWL"];
export const VIDEO_JOBS: JobType[] = ["PROCESS_RECORDING"];
export const SYNC_JOBS: JobType[] = ["RIOT_SYNC"];
/** Imports Riot menés de front : un gros historique ne bloque pas la petite mise à jour des autres joueurs. */
export const SYNC_LANES = 3;
/** Tâches qui ont leur propre file : les files d'analyse ne les prennent pas. */
export const QUICK_JOBS: JobType[] = [...VIDEO_JOBS, ...SYNC_JOBS];

/**
 * Analyses et montages menés de front : une par tranche de 3 cœurs et de 4 Go de mémoire (1 au minimum, 8 au plus).
 * WORKER_ANALYSES impose un nombre précis.
 */
export function analysisLanes(cpus: number, memBytes: number, override?: string) {
  const o = Number(override);
  if (Number.isInteger(o) && o >= 1) return Math.min(o, 16);
  return Math.max(1, Math.min(8, Math.floor(cpus / 3), Math.floor(memBytes / 4e9)));
}
