// Opposition d'un joueur (souvent non inscrit) au traitement de ses parties publiques : son identifiant Riot (PUUID)
// est exclu de la collecte méta, de l'explorateur et du scouting, et les données déjà conservées sont supprimées.
// Liste stockée dans AppState (clé « riotOptOut ») ; ajout par l'administrateur : npm run riot:optout -- "Pseudo#TAG" EUW1
import { prisma } from "../db";

const KEY = "riotOptOut";
type Entry = { puuid: string; riotId: string | null; at: string };
let cache: { at: number; set: Set<string> } | null = null;

/** PUUID exclus (mémorisés 5 minutes). */
export async function optedOut(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < 300_000) return cache.set;
  const row = await prisma.appState.findUnique({ where: { key: KEY } }).catch(() => null);
  const list = (row?.value as { entries?: Entry[] } | null)?.entries ?? [];
  cache = { at: Date.now(), set: new Set(list.map((e) => e.puuid)) };
  return cache.set;
}

export async function isOptedOut(puuid: string): Promise<boolean> {
  return (await optedOut()).has(puuid);
}

/** Enregistre l'opposition et supprime les fiches joueur et les rapports de scouting qui le visent. */
export async function addOptOut(puuid: string, riotId: string | null) {
  const row = await prisma.appState.findUnique({ where: { key: KEY } });
  const entries = ((row?.value as { entries?: Entry[] } | null)?.entries ?? []).filter((e) => e.puuid !== puuid);
  entries.push({ puuid, riotId, at: new Date().toISOString() });
  await prisma.appState.upsert({ where: { key: KEY }, update: { value: { entries } }, create: { key: KEY, value: { entries } } });
  cache = null;
  const players = await prisma.metaPlayerChampion.deleteMany({ where: { puuid } });
  let reports = 0;
  if (riotId) {
    const all = await prisma.scoutReport.findMany({ select: { id: true, riotIds: true } });
    const ids = all.filter((r) => r.riotIds.some((x) => x.trim().toLowerCase() === riotId.toLowerCase())).map((r) => r.id);
    reports = (await prisma.scoutReport.deleteMany({ where: { id: { in: ids } } })).count;
  }
  return { players: players.count, reports };
}

export function resetOptOutCache() {
  cache = null;
}
