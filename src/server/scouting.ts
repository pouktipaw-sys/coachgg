// Rapport de scouting d'une équipe adverse : à partir de Riot ID publics, champions joués, forme récente, rôles,
// et pour le jungler ses habitudes (camp de départ, premier gank, côté, carte de chaleur des premières minutes).
// • Données publiques de Riot uniquement, comme les sites de statistiques.
// • Parties et timelines mises en cache (RiotMatchCache) : un second rapport sur les mêmes joueurs coûte peu de requêtes.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db";
import { HttpError, notFound } from "./errors";
import { teamMembership } from "./permissions";
import { rateLimit } from "./rateLimit";
import { type RiotClient, type RiotMatch, RiotApiError, riotClient } from "./riot/client";
import { cachedMatch, checkPlatform, parseRiotId, pool, rowFromMatch } from "./riot/explorer";
import { ddChampions } from "./riot/ddragon";
import { userLimits } from "./plans";
import { isOptedOut } from "./riot/optOut";
import { byChampion, byRole, summarize } from "@/lib/riot/insights";
import { compactTimeline, type CompactTimeline } from "@/lib/riot/timelineFacts";
import { jungleGame, jungleProfile, type JungleProfile } from "@/lib/riot/proStats";

const SR_QUEUES = new Set([400, 420, 430, 440, 490, 700]); // Faille : normales, classées, Clash
const MATCHES_PER_PLAYER = 15;
const JUNGLE_TIMELINES = 8;

export const scoutSchema = z.object({
  name: z.string().trim().min(1).max(60),
  platform: z.string().max(5),
  riotIds: z.array(z.string().trim().max(40)).min(1).max(5),
  teamId: z.string().nullish(),
});

export type ScoutPlayer = {
  riotId: string;
  error?: string;
  rank?: { queue: string; tier: string; division: string; lp: number; wins: number; losses: number }[];
  games?: number;
  summary?: ReturnType<typeof summarize>;
  mainRole?: string | null;
  roles?: { name: string; games: number }[];
  champions?: { name: string; games: number; wins: number; winrate: number | null; kda: number | null }[];
  form?: { win: boolean; champion: string; role: string | null; date: string; kda: string }[];
  jungle?: JungleProfile | null;
};
export type ScoutData = { players: ScoutPlayer[]; threats: { player: string; champion: string; games: number; winrate: number | null }[]; generatedAt: string };

async function cachedTimeline(c: RiotClient, m: RiotMatch): Promise<CompactTimeline | null> {
  const key = `${m.metadata.matchId}#tl`;
  const hit = await prisma.riotMatchCache.findUnique({ where: { riotMatchId: key } });
  if (hit) return hit.data as unknown as CompactTimeline;
  const tl = await c.timeline(m.metadata.matchId).catch(() => null);
  if (!tl) return null;
  const ct = compactTimeline(tl as unknown as Parameters<typeof compactTimeline>[0], m.info.participants.map((p) => ({ puuid: p.puuid, teamId: p.teamId, champion: p.championName, role: p.teamPosition || null })));
  await prisma.riotMatchCache.upsert({ where: { riotMatchId: key }, update: {}, create: { riotMatchId: key, data: ct as unknown as Prisma.InputJsonValue } });
  return ct;
}

async function scoutPlayer(c: RiotClient, riotId: string, platform: string): Promise<ScoutPlayer> {
  let name: { gameName: string; tagLine: string };
  try {
    name = parseRiotId(riotId);
  } catch {
    return { riotId, error: "Format attendu : Pseudo#TAG." };
  }
  try {
    const acc = await c.accountByRiotId(name.gameName, name.tagLine, platform);
    if (await isOptedOut(acc.puuid)) return { riotId, error: "Ce joueur a demandé à ne pas être analysé." };
    return await scoutPuuid(c, acc.puuid, `${acc.gameName}#${acc.tagLine}`, platform);
  } catch (e) {
    if (e instanceof RiotApiError && e.status === 404) return { riotId, error: "Joueur introuvable sur ce serveur." };
    if (e instanceof RiotApiError) return { riotId, error: e.message };
    throw e;
  }
}

/** Analyse d'un joueur connu par son PUUID (partie en cours : pas de recherche de compte). */
export async function scoutPuuid(c: RiotClient, puuid: string, riotId: string, platform: string, opts: { matches?: number; timelines?: number; forceJungle?: boolean } = {}): Promise<ScoutPlayer> {
  const [entries, ids] = await Promise.all([c.leagueEntries(puuid, platform).catch(() => []), c.matchIds(puuid, platform, Math.min(25, (opts.matches ?? MATCHES_PER_PLAYER) + 10))]);
  const matches = (await pool(ids, 3, (id) => cachedMatch(c, id).catch(() => null))).filter((m): m is RiotMatch => !!m && SR_QUEUES.has(m.info.queueId)).slice(0, opts.matches ?? MATCHES_PER_PLAYER);
  const rows = matches.map((m) => ({ m, row: rowFromMatch(m, puuid) })).filter((x): x is { m: RiotMatch; row: NonNullable<ReturnType<typeof rowFromMatch>> } => !!x.row);
  const games = rows.map((x) => x.row);
  const roles = byRole(games);
  const mainRole = roles[0]?.name ?? null;
  let jungle: JungleProfile | null = null;
  const jgl = rows.filter((x) => x.row.role === "JUNGLE").slice(0, opts.timelines ?? JUNGLE_TIMELINES);
  if (jgl.length >= 2 && (opts.forceJungle || mainRole === "JUNGLE" || jgl.length >= 3)) {
    const parsed = await pool(jgl, 2, async ({ m, row }) => {
      const ct = await cachedTimeline(c, m);
      const pid = ct?.participants.find((p) => p.puuid === puuid)?.pid;
      return ct && pid ? jungleGame(ct, pid, row.win) : null;
    });
    const ok = parsed.filter((x): x is NonNullable<typeof x> => !!x);
    if (ok.length) jungle = jungleProfile(ok);
  }
  return {
    riotId,
    rank: entries.filter((e) => e.queueType === "RANKED_SOLO_5x5" || e.queueType === "RANKED_FLEX_SR").map((e) => ({ queue: e.queueType, tier: e.tier, division: e.rank, lp: e.leaguePoints, wins: e.wins, losses: e.losses })),
    games: games.length,
    summary: summarize(games),
    mainRole,
    roles: roles.map((r) => ({ name: r.name, games: r.games })),
    champions: byChampion(games).slice(0, 6).map((x) => ({ name: x.name, games: x.games, wins: x.wins, winrate: x.winrate, kda: x.kda })),
    form: games.slice(0, 10).map((g) => ({ win: g.win, champion: g.championName, role: g.role ?? null, date: (g.date as Date).toISOString(), kda: `${g.kills}/${g.deaths}/${g.assists}` })),
    jungle,
  };
}

/** Champions « de confort » de l'équipe : beaucoup joués et gagnants (candidats au bannissement). */
export function threatsOf(players: ScoutPlayer[]): ScoutData["threats"] {
  return players
    .flatMap((p) => (p.champions ?? []).filter((c) => c.games >= 2).map((c) => ({ player: p.riotId, champion: c.name, games: c.games, winrate: c.winrate, score: c.games * (((c.wins + 2) / (c.games + 4)) - 0.35) })))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ score: _s, ...x }) => x);
}

export async function createScoutReport(userId: string, raw: unknown, opts: { client?: RiotClient } = {}) {
  const input = scoutSchema.parse(raw);
  const platform = checkPlatform(input.platform);
  const ids = [...new Set(input.riotIds.map((s) => s.trim()).filter(Boolean))];
  if (!ids.length) throw new HttpError(400, "bad_request", "Ajoute au moins un Riot ID.");
  if (input.teamId && !(await teamMembership(userId, input.teamId))) throw notFound("Groupe");
  if (!(await rateLimit(`scout:${userId}`, (await userLimits(userId)).scoutReportsPerHour, 3600_000))) throw new HttpError(429, "rate_limited", "Trop de rapports récents, réessaie dans un moment.");
  let c: RiotClient;
  try {
    c = opts.client ?? riotClient();
  } catch {
    throw new HttpError(503, "riot_not_configured", "Clé API Riot non configurée sur le serveur : scouting impossible.");
  }
  const players: ScoutPlayer[] = [];
  for (const id of ids) players.push(await scoutPlayer(c, id, platform)); // un joueur à la fois : quotas Riot
  const data: ScoutData = { players, threats: threatsOf(players), generatedAt: new Date().toISOString() };
  return prisma.scoutReport.create({ data: { userId, teamId: input.teamId ?? null, name: input.name, platform, riotIds: ids, data: data as unknown as Prisma.InputJsonValue } });
}

/** Rapports visibles : les siens et ceux partagés avec ses groupes. */
export async function listScoutReports(userId: string) {
  const teams = (await prisma.teamMembership.findMany({ where: { userId }, select: { teamId: true } })).map((t) => t.teamId);
  return prisma.scoutReport.findMany({
    where: { OR: [{ userId }, { teamId: { in: teams } }] },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, name: true, platform: true, riotIds: true, createdAt: true, userId: true, team: { select: { name: true } } },
  });
}

export async function getScoutReport(userId: string, id: string) {
  const r = await prisma.scoutReport.findUnique({ where: { id }, include: { team: { select: { id: true, name: true } } } });
  if (!r) throw notFound("Rapport");
  if (r.userId !== userId && !(r.teamId && (await teamMembership(userId, r.teamId)))) throw notFound("Rapport");
  return { ...r, data: r.data as unknown as ScoutData };
}

export async function deleteScoutReport(userId: string, id: string) {
  const r = await prisma.scoutReport.findUnique({ where: { id } });
  if (!r || r.userId !== userId) throw notFound("Rapport");
  await prisma.scoutReport.delete({ where: { id } });
}

// ───────────── Partie en cours (écran de chargement) ─────────────

const SMITE = 11;

/**
 * Scouting automatique de la partie en cours : le jungler adverse (celui qui a Châtiment) est analysé (camp de départ,
 * premier gank, carte de chaleur). Un seul rapport par partie, enregistré dans les rapports de l'utilisateur.
 */
export async function scoutLiveGame(userId: string, opts: { client?: RiotClient } = {}) {
  const identity = await prisma.gameIdentity.findFirst({ where: { userId, provider: "riot" }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] });
  if (!identity) throw new HttpError(400, "no_identity", "Associe ton Riot ID dans les paramètres.");
  let c: RiotClient;
  try {
    c = opts.client ?? riotClient();
  } catch {
    throw new HttpError(503, "riot_not_configured", "Clé API Riot non configurée sur le serveur.");
  }
  const puuid = identity.puuid ?? (await c.accountByRiotId(identity.gameName, identity.tagLine, identity.platform)).puuid;
  const g = await c.activeGame(puuid, identity.platform);
  if (!g) return { inGame: false as const };
  const existing = await prisma.scoutReport.findFirst({ where: { userId, createdAt: { gte: new Date(Date.now() - 3 * 3600_000) }, data: { path: ["gameId"], equals: g.gameId } } });
  const me = g.participants.find((p) => p.puuid === puuid);
  const enemies = g.participants.filter((p) => p.teamId !== me?.teamId);
  const jungler = enemies.find((p) => p.spell1Id === SMITE || p.spell2Id === SMITE);
  const champs = await ddChampions().catch(() => []);
  const champName = (id: number) => champs.find((x) => Number(x.key) === id)?.name ?? `#${id}`;
  if (existing) return { inGame: true as const, reportId: existing.id, jungler: (existing.data as unknown as { live: unknown }).live };
  if (!jungler?.puuid) return { inGame: true as const, reportId: null, jungler: null };
  if (!(await rateLimit(`live-scout:${userId}`, 20, 3600_000))) throw new HttpError(429, "rate_limited", "Trop d'analyses de partie récentes.");
  const riotId = jungler.riotId ?? "Jungler adverse";
  const player = await scoutPuuid(c, jungler.puuid, riotId, identity.platform, { matches: 12, timelines: 6, forceJungle: true });
  const live = { riotId, champion: champName(jungler.championId), summary: player.jungle?.summary ?? ["Pas assez de parties récentes en jungle pour dégager des habitudes."], games: player.jungle?.games ?? 0 };
  const data = { players: [player], threats: threatsOf([player]), generatedAt: new Date().toISOString(), gameId: g.gameId, live };
  const r = await prisma.scoutReport.create({ data: { userId, name: `Partie en cours — ${live.champion} en jungle adverse`, platform: identity.platform, riotIds: [riotId], data: data as unknown as Prisma.InputJsonValue } });
  return { inGame: true as const, reportId: r.id, jungler: live };
}
