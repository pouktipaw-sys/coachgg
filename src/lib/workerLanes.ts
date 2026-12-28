// Files du worker : les tâches courtes (vidéo lisible, import Riot) n'attendent jamais derrière une analyse de 10 minutes.
import type { JobType } from "@prisma/client";

export const STATS_JOBS: JobType[] = ["META_CRAWL"];
export const QUICK_JOBS: JobType[] = ["PROCESS_RECORDING", "RIOT_SYNC"];

/**
 * Analyses et montages menés de front : une par tranche de 3 cœurs et de 4 Go de mémoire (1 au minimum, 8 au plus).
 * WORKER_ANALYSES impose un nombre précis.
 */
export function analysisLanes(cpus: number, memBytes: number, override?: string) {
  const o = Number(override);
  if (Number.isInteger(o) && o >= 1) return Math.min(o, 16);
  return Math.max(1, Math.min(8, Math.floor(cpus / 3), Math.floor(memBytes / 4e9)));
}
