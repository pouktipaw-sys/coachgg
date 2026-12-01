// Comparaison avec le haut niveau : tes chiffres de phase de voie (or, sbires, expérience, écarts avec ton adversaire
// direct) à 5, 10, 15 et 20 min, face aux moyennes des parties classées collectées au rang choisi, même champion,
// même rôle. Comparaison chiffrée uniquement, sans conseil.
import { prisma } from "./db";
import { ensureTimelineFacts } from "./riot/import";
import { ddChampions, findChampion, normChamp } from "./riot/ddragon";
import { META_TIERS, parseMetaKey, patchOfKey } from "@/lib/riot/meta";
import { LANE_MINUTES, averageSnapshots, laneSnapshot, leadLossWindow, type LaneAverage, type LaneSnapshot } from "@/lib/riot/proStats";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";

export const BENCH_TIERS = ["CHALLENGER", "GRANDMASTER", "MASTER", "ALL"] as const;
const RECENT_PATCHES = 3;

/** Moyennes de référence (3 derniers patchs collectés) pour un champion et un rôle, au rang donné. */
export async function referenceLane(championId: number, role: string, tier: string): Promise<{ patches: string[]; rows: (LaneAverage | null)[] }> {
  const rows = await prisma.metaLaneStat.findMany({ where: { championId, role } });
  const mine = rows.filter((r) => {
    const k = parseMetaKey(r.patch);
    return k.mode === "RANKED" && k.platform === "ALL" && k.tier === tier;
  });
  const patches = [...new Set(mine.map((r) => patchOfKey(r.patch)))].sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).slice(0, RECENT_PATCHES);
  const kept = mine.filter((r) => patches.includes(patchOfKey(r.patch)));
  return {
    patches,
    rows: LANE_MINUTES.map((minute) => {
      const l = kept.filter((r) => r.minute === minute);
      const games = l.reduce((a, r) => a + r.games, 0);
      if (!games) return null;
      const avg = (f: (r: (typeof l)[number]) => number) => Math.round(l.reduce((a, r) => a + f(r), 0) / games);
      return { minute, games, gold: avg((r) => r.gold), cs: avg((r) => r.cs), xp: avg((r) => r.xp), goldDiff: avg((r) => r.goldDiff), csDiff: avg((r) => r.csDiff), xpDiff: avg((r) => r.xpDiff) };
    }),
  };
}

/** Tes champions et rôles disponibles (parties importées de Riot), du plus joué au moins joué. */
export async function benchmarkChoices(userId: string) {
  const rows = await prisma.matchParticipant.groupBy({
    by: ["championName", "role"],
    where: { userId, role: { not: null }, puuid: { not: null }, match: { isDemo: false, riotMatchId: { not: null }, gameMode: { in: ["RANKED_SOLO", "RANKED_FLEX", "NORMAL"] } } },
    _count: { _all: true },
  });
  return rows.map((r) => ({ champion: r.championName, role: r.role!, games: r._count._all })).sort((a, b) => b.games - a.games);
}

/** Tes moyennes sur tes 20 dernières parties sur ce champion à ce rôle (timelines récupérées si besoin). */
export async function myLane(userId: string, champion: string, role: string) {
  const parts = await prisma.matchParticipant.findMany({
    where: { userId, role: role as never, puuid: { not: null }, match: { isDemo: false, riotMatchId: { not: null } } },
    include: { match: { select: { id: true, timelineFacts: true, gameStartAt: true, createdAt: true } } },
    orderBy: [{ match: { gameStartAt: "desc" } }],
    take: 200,
  });
  const mine = parts.filter((p) => normChamp(p.championName) === normChamp(champion)).slice(0, 20);
  const snaps: LaneSnapshot[] = [];
  const games: { matchId: string; date: Date; win: boolean; at15: LaneSnapshot | null }[] = [];
  for (const p of mine) {
    let ct = p.match.timelineFacts as unknown as CompactTimeline | null;
    if (!ct) ct = await ensureTimelineFacts(p.match.id).catch(() => null);
    const pid = ct?.participants.find((x) => x.puuid === p.puuid)?.pid;
    if (!ct || !pid) continue;
    const s = LANE_MINUTES.map((m) => laneSnapshot(ct!, pid, m)).filter((x): x is LaneSnapshot => !!x);
    snaps.push(...s);
    games.push({ matchId: p.match.id, date: p.match.gameStartAt ?? p.match.createdAt, win: p.win, at15: s.find((x) => x.minute === 15) ?? null });
  }
  return { games, rows: LANE_MINUTES.map((m) => averageSnapshots(snaps, m)) };
}

export async function benchmark(userId: string, champion: string, role: string, tierIn?: string) {
  const tier = (BENCH_TIERS as readonly string[]).includes(tierIn ?? "") ? tierIn! : "CHALLENGER";
  const c = findChampion(await ddChampions(), champion);
  const [me, ref] = await Promise.all([myLane(userId, champion, role), c ? referenceLane(Number(c.key), role, tier) : Promise.resolve({ patches: [], rows: LANE_MINUTES.map(() => null) })]);
  return { champion: c?.name ?? champion, championId: c?.id ?? null, role, tier, me, ref, loss: leadLossWindow(me.rows, ref.rows) };
}

export const tierAvailable = (t: string) => (META_TIERS as readonly string[]).includes(t) || t === "ALL";
