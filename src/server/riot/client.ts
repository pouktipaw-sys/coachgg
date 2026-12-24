// Client minimal de l'API officielle Riot Games (ACCOUNT-V1, MATCH-V5).
// • Clé côté serveur uniquement (RIOT_API_KEY), jamais exposée au navigateur.
// • Données publiques de match : aucune connexion au compte Riot du joueur,
//   aucun mot de passe Riot, aucune lecture mémoire du client de jeu.
// • Une clé « development » expire toutes les 24 h et est limitée en débit ;
//   un produit public nécessite une clé « production » approuvée par Riot.
// Documentation : https://developer.riotgames.com/apis
import { env } from "@/lib/env";
import { memo } from "../cache";

export const PLATFORMS = ["EUW1", "EUN1", "NA1", "KR", "JP1", "BR1", "LA1", "LA2", "OC1", "TR1", "RU", "ME1", "SG2", "TW2", "VN2"] as const;
export type Platform = (typeof PLATFORMS)[number];

export function regionalRoute(platform: string): "europe" | "americas" | "asia" | "sea" {
  switch (platform.toUpperCase()) {
    case "NA1":
    case "BR1":
    case "LA1":
    case "LA2":
      return "americas";
    case "KR":
    case "JP1":
      return "asia";
    case "OC1":
    case "SG2":
    case "TW2":
    case "VN2":
      return "sea";
    default:
      return "europe";
  }
}

/** ACCOUNT-V1 n'est pas servi sur « sea » : on utilise « asia ». */
const accountRoute = (platform: string) => (regionalRoute(platform) === "sea" ? "asia" : regionalRoute(platform));

export class RiotApiError extends Error {
  /** retryAfterMs : attente demandée quand le quota Riot est plein (429). */
  constructor(public status: number, message: string, public retryAfterMs?: number) {
    super(message);
  }
}
export class RiotNotConfiguredError extends Error {
  constructor() {
    super("Intégration Riot non configurée (RIOT_API_KEY absente).");
  }
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Limiteur de débit partagé par clé : Riot renvoie ses quotas dans les en-têtes (X-App-Rate-Limit « 20:1,100:120 »
 * et X-App-Rate-Limit-Count « 3:1,41:120 »). Quand une fenêtre est pleine, les requêtes suivantes attendent sa fin,
 * au lieu de déclencher des 429. Fonctionne pareil avec une clé de développement ou de production.
 */
const pauseUntil = new Map<string, number>();
export function rateLimitPause(limits: string | null, counts: string | null): number {
  if (!limits || !counts) return 0;
  const used = new Map(counts.split(",").map((c) => { const [n, w] = c.split(":").map(Number); return [w, n] as const; }));
  let pause = 0;
  for (const l of limits.split(",")) {
    const [max, win] = l.split(":").map(Number);
    if (!max || !win) continue;
    if ((used.get(win) ?? 0) >= max) pause = Math.max(pause, win * 1000);
  }
  return pause;
}

export class RiotClient {
  /** maxWaitSec : attente maximale respectée sur un 429 (tâches de fond : jusqu'à 2 min). */
  constructor(private key: string, private fetcher: FetchLike = fetch, private maxRetries = 2, private maxWaitSec = 10, private deadline?: number) {}

  /** Hébergement à durée limitée (Vercel) : plutôt que d'être coupé pendant l'attente du quota, on rend la main (429). */
  private assertCanWait(ms: number) {
    if (this.deadline && Date.now() + ms > this.deadline) throw new RiotApiError(429, "Limite de requêtes Riot atteinte, réessayez plus tard.", ms);
  }

  /**
   * Durée de cache des réponses par type d'appel (production uniquement : un client de test, avec son propre accès
   * réseau simulé, n'est jamais mis en cache). Les parties terminées sont déjà conservées en base (RiotMatchCache).
   */
  private ttlFor(url: string) {
    if (this.fetcher !== fetch) return 0;
    if (url.includes("/spectator/")) return 20_000;
    if (url.includes("/league/v4/entries/")) return 5 * 60_000;
    if (url.includes("/matches/by-puuid/")) return 2 * 60_000;
    if (url.includes("/champion-masteries/")) return 30 * 60_000;
    if (url.includes("/accounts/")) return 24 * 3600_000;
    if (/leagues\/by-queue|league-exp/.test(url)) return 10 * 60_000;
    return 0;
  }

  private get<T>(url: string): Promise<T> {
    const ttl = this.ttlFor(url);
    return ttl ? memo(`riot:${url}`, ttl, () => this.fetchJson<T>(url)) : this.fetchJson<T>(url);
  }

  private async fetchJson<T>(url: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const wait = (pauseUntil.get(this.key) ?? 0) - Date.now();
      if (wait > 0) this.assertCanWait(wait);
      if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, this.maxWaitSec * 1000)));
      let res: Response;
      try {
        res = await this.fetcher(url, { headers: { "X-Riot-Token": this.key }, signal: AbortSignal.timeout(10_000) });
      } catch {
        throw new RiotApiError(503, "Service Riot injoignable.");
      }
      const pause = rateLimitPause(res.headers.get("x-app-rate-limit"), res.headers.get("x-app-rate-limit-count"));
      if (pause) pauseUntil.set(this.key, Math.max(pauseUntil.get(this.key) ?? 0, Date.now() + pause));
      if (res.ok) return (await res.json()) as T;
      if (res.status === 429 && attempt < this.maxRetries) {
        const wait = Math.min(this.maxWaitSec, Number(res.headers.get("retry-after") ?? 1));
        this.assertCanWait(wait * 1000);
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      const msg: Record<number, string> = {
        401: "Clé Riot manquante ou invalide.",
        403: "Clé Riot refusée ou expirée (les clés de développement expirent après 24 h).",
        404: "Introuvable côté Riot.",
        429: "Limite de requêtes Riot atteinte, réessayez plus tard.",
      };
      throw new RiotApiError(res.status, msg[res.status] ?? `Erreur API Riot (${res.status}).`);
    }
  }

  accountByRiotId(gameName: string, tagLine: string, platform: string) {
    return this.get<{ puuid: string; gameName: string; tagLine: string }>(
      `https://${accountRoute(platform)}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
    );
  }

  /** Identifiants de matchs, du plus récent au plus ancien (pagination : start, count ≤ 100). */
  matchIds(puuid: string, platform: string, count = 10, start = 0, opts: { queue?: number } = {}) {
    return this.get<string[]>(
      `https://${regionalRoute(platform)}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids?start=${Math.max(0, start)}&count=${Math.min(100, Math.max(1, count))}${opts.queue ? `&queue=${opts.queue}` : ""}`,
    );
  }

  match(matchId: string) {
    const platform = matchId.split("_")[0] ?? "EUW1";
    return this.get<RiotMatch>(`https://${regionalRoute(platform)}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(matchId)}`);
  }

  /** LEAGUE-V4 : rang du joueur (servi par l'hôte du serveur de jeu, ex. euw1). */
  leagueEntries(puuid: string, platform: string) {
    return this.get<RiotLeagueEntry[]>(`https://${platform.toLowerCase()}.api.riotgames.com/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`);
  }

  /** LEAGUE-V4 : ligue Challenger, Grand maître ou Maître d'un serveur (classement). */
  apexLeague(tier: "challenger" | "grandmaster" | "master", queue: string, platform: string) {
    return this.get<{ entries: { puuid: string; leaguePoints: number; wins: number; losses: number; hotStreak?: boolean; veteran?: boolean; freshBlood?: boolean; inactive?: boolean }[] }>(
      `https://${platform.toLowerCase()}.api.riotgames.com/lol/league/v4/${tier}leagues/by-queue/${encodeURIComponent(queue)}`,
    );
  }

  /** LEAGUE-EXP-V4 : joueurs d'un rang et d'une division (page de 205 joueurs environ). */
  leagueExp(tier: string, division: string, page: number, platform: string, queue = "RANKED_SOLO_5x5") {
    return this.get<{ puuid: string; tier: string; rank: string; leaguePoints: number }[]>(
      `https://${platform.toLowerCase()}.api.riotgames.com/lol/league-exp/v4/entries/${encodeURIComponent(queue)}/${encodeURIComponent(tier)}/${encodeURIComponent(division)}?page=${Math.max(1, page)}`,
    );
  }

  /** ACCOUNT-V1 : Riot ID à partir du PUUID. */
  accountByPuuid(puuid: string, platform: string) {
    return this.get<{ puuid: string; gameName?: string; tagLine?: string }>(`https://${accountRoute(platform)}.api.riotgames.com/riot/account/v1/accounts/by-puuid/${encodeURIComponent(puuid)}`);
  }

  /** SPECTATOR-V5 : partie en cours du joueur, ou null s'il n'est pas en partie (404). */
  async activeGame(puuid: string, platform: string): Promise<RiotActiveGame | null> {
    try {
      return await this.get<RiotActiveGame>(`https://${platform.toLowerCase()}.api.riotgames.com/lol/spectator/v5/active-games/by-summoner/${encodeURIComponent(puuid)}`);
    } catch (e) {
      if (e instanceof RiotApiError && e.status === 404) return null;
      throw e;
    }
  }

  /** CHAMPION-MASTERY-V4 : maîtrise d'un champion (null si jamais joué). */
  async championMastery(puuid: string, platform: string, championId: number): Promise<RiotMastery | null> {
    try {
      return await this.get<RiotMastery>(`https://${platform.toLowerCase()}.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(puuid)}/by-champion/${championId}`);
    } catch (e) {
      if (e instanceof RiotApiError && e.status === 404) return null;
      throw e;
    }
  }

  /** CHAMPION-MASTERY-V4 : champions les plus joués. */
  topMasteries(puuid: string, platform: string, count = 5) {
    return this.get<RiotMastery[]>(`https://${platform.toLowerCase()}.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(puuid)}/top?count=${Math.min(20, Math.max(1, count))}`);
  }

  /** MATCH-V5 timeline : événements horodatés (ms depuis le début de la partie). */
  timeline(matchId: string) {
    const platform = matchId.split("_")[0] ?? "EUW1";
    return this.get<RiotTimeline>(`https://${regionalRoute(platform)}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(matchId)}/timeline`);
  }
}

export type RiotTimeline = {
  metadata: { matchId: string; participants: string[] };
  info: {
    frames: {
      timestamp: number;
      events: { type: string; timestamp: number; victimId?: number; killerId?: number; participantId?: number; itemId?: number; skillSlot?: number; levelUpType?: string }[];
      participantFrames?: Record<string, { totalGold?: number; minionsKilled?: number; jungleMinionsKilled?: number; level?: number }>;
    }[];
  };
};

export type RiotActiveGame = {
  gameId: number;
  gameMode: string;
  gameQueueConfigId?: number;
  gameStartTime: number; // ms epoch (0 pendant le chargement)
  gameLength: number; // s
  platformId: string;
  participants: { puuid: string | null; riotId?: string; championId: number; teamId: number; spell1Id: number; spell2Id: number; perks?: { perkIds: number[]; perkStyle: number; perkSubStyle: number }; bot?: boolean }[];
  bannedChampions?: { championId: number; teamId: number; pickTurn: number }[];
};

export type RiotMastery = { championId: number; championLevel: number; championPoints: number; lastPlayTime?: number };

export type RiotLeagueEntry = { queueType: string; tier: string; rank: string; leaguePoints: number; wins: number; losses: number };

/** Évolution d'un joueur (or, CS cumulés par minute) et achats, à partir de la timeline. */
export function participantTimeline(t: RiotTimeline, puuid: string) {
  const pid = t.metadata.participants.indexOf(puuid) + 1;
  if (pid <= 0) return null;
  const gold: number[] = [];
  const cs: number[] = [];
  for (const f of t.info.frames) {
    const pf = f.participantFrames?.[String(pid)];
    if (!pf) continue;
    gold.push(pf.totalGold ?? 0);
    cs.push((pf.minionsKilled ?? 0) + (pf.jungleMinionsKilled ?? 0));
  }
  const purchases = t.info.frames
    .flatMap((f) => f.events)
    .filter((e) => e.type === "ITEM_PURCHASED" && e.participantId === pid && e.itemId)
    .map((e) => ({ t: e.timestamp, itemId: e.itemId! }));
  return { source: "riot_timeline", gold, cs, purchases };
}

export const RANKED_QUEUES: Record<string, string> = { RANKED_SOLO_5x5: "Classée solo/duo", RANKED_FLEX_SR: "Classée flexible" };

export function riotClient(fetcher?: FetchLike, opts: { maxRetries?: number; maxWaitSec?: number; deadline?: number } = {}): RiotClient {
  const key = env.riotApiKey;
  if (!key) throw new RiotNotConfiguredError();
  return new RiotClient(key, fetcher, opts.maxRetries ?? 2, opts.maxWaitSec ?? 10, opts.deadline);
}

// ───────────── Types (sous-ensemble utilisé) et conversion ─────────────

export type RiotParticipant = {
  puuid: string;
  riotIdGameName?: string;
  riotIdTagline?: string;
  championName: string;
  teamPosition?: string;
  teamId: number;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  totalMinionsKilled?: number;
  neutralMinionsKilled?: number;
  goldEarned?: number;
  totalDamageDealtToChampions?: number;
  damageDealtToObjectives?: number;
  visionScore?: number;
  wardsPlaced?: number;
  wardsKilled?: number;
  visionWardsBoughtInGame?: number;
  item0?: number;
  item1?: number;
  item2?: number;
  item3?: number;
  item4?: number;
  item5?: number;
  item6?: number;
  championId?: number;
  summoner1Id?: number;
  summoner2Id?: number;
  placement?: number; // Arena : place finale (1 à 8)
  firstBloodKill?: boolean;
  firstBloodAssist?: boolean;
  challenges?: { soloKills?: number };
  perks?: { styles: { style: number; selections: { perk: number }[] }[]; statPerks?: { offense: number; flex: number; defense: number } };
};

export type RiotMatch = {
  metadata: { matchId: string };
  info: {
    gameCreation: number;
    gameStartTimestamp?: number;
    gameDuration: number;
    gameEndTimestamp?: number;
    gameVersion: string;
    queueId: number;
    platformId: string;
    participants: RiotParticipant[];
    teams?: { teamId: number; win?: boolean; bans?: { championId: number; pickTurn: number }[] }[];
  };
};

const QUEUES: Record<number, string> = { 420: "RANKED_SOLO", 440: "RANKED_FLEX", 400: "NORMAL", 430: "NORMAL", 490: "NORMAL", 450: "ARAM", 1700: "ARENA", 1710: "ARENA", 900: "URF", 1900: "URF", 0: "CUSTOM" };
const POSITIONS = new Set(["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]);

export function convertRiotMatch(m: RiotMatch) {
  const i = m.info;
  // Avant le patch 11.20, gameDuration était en millisecondes (pas de gameEndTimestamp).
  const durationSec = i.gameEndTimestamp ? i.gameDuration : Math.round(i.gameDuration / 1000);
  const teamStats: Record<string, { kills: number; damageToChampions: number; damageToObjectives: number; complete: boolean }> = {};
  for (const side of [100, 200]) {
    const ps = i.participants.filter((p) => p.teamId === side);
    teamStats[String(side)] = {
      kills: ps.reduce((a, p) => a + p.kills, 0),
      damageToChampions: ps.reduce((a, p) => a + (p.totalDamageDealtToChampions ?? 0), 0),
      damageToObjectives: ps.reduce((a, p) => a + (p.damageDealtToObjectives ?? 0), 0),
      complete: ps.length === 5,
    };
  }
  return {
    riotMatchId: m.metadata.matchId,
    platform: i.platformId,
    queueId: i.queueId,
    gameMode: QUEUES[i.queueId] ?? "OTHER",
    gameStartAt: new Date(i.gameStartTimestamp ?? i.gameCreation),
    durationSec,
    gameVersion: i.gameVersion,
    teamStats,
    participants: i.participants.map((p) => ({
      puuid: p.puuid,
      riotGameName: p.riotIdGameName ?? null,
      riotTagLine: p.riotIdTagline ?? null,
      championName: p.championName,
      role: p.teamPosition && POSITIONS.has(p.teamPosition) ? (p.teamPosition as "TOP") : null,
      teamSide: p.teamId,
      win: p.win,
      stats: {
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        creepScore: p.totalMinionsKilled != null ? p.totalMinionsKilled + (p.neutralMinionsKilled ?? 0) : null,
        goldEarned: p.goldEarned ?? null,
        damageToChampions: p.totalDamageDealtToChampions ?? null,
        damageToObjectives: p.damageDealtToObjectives ?? null,
        visionScore: p.visionScore ?? null,
        wardsPlaced: p.wardsPlaced ?? null,
        wardsKilled: p.wardsKilled ?? null,
        controlWardsBought: p.visionWardsBoughtInGame ?? null,
        items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6].filter((x): x is number => !!x),
        runes: runesOf(p) ?? undefined,
      },
    })),
  };
}

/** Runes d'un participant : rune clé, arbre principal et secondaire (identifiants Riot), ou null. */
export function runesOf(p: Pick<RiotParticipant, "perks">) {
  const [primary, secondary] = p.perks?.styles ?? [];
  const keystone = primary?.selections?.[0]?.perk;
  return keystone ? { keystone, primaryStyle: primary!.style, subStyle: secondary?.style ?? null } : null;
}
