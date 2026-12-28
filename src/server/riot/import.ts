// Import de matchs via l'API Riot pour l'identité déclarée de l'utilisateur.
// • Import ponctuel (bouton) : quelques parties récentes.
// • Synchronisation de l'historique (tâche de fond RIOT_SYNC) : complète à l'ajout du Riot ID,
//   puis incrémentale (s'arrête à la première partie déjà connue).
import { randomUUID } from "node:crypto";
import type { AnalysisJob, GameIdentity, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { badRequest, notFound } from "../errors";
import { PermanentJobError, claimNextJob, completeJob, enqueueJob, failJob, retryJob, setJobProgress } from "../jobs";
import { notify } from "../notifications";
import { afterMatchSaved } from "../matches/service";
import { notifyPostGame } from "../postgame";
import { env } from "@/lib/env";
import { COMPACT_VERSION, compactTimeline, type CompactTimeline } from "@/lib/riot/timelineFacts";
import { CUSTOM_QUEUE, RANKED_QUEUES, RiotApiError, RiotNotConfiguredError, convertRiotMatch, participantTimeline, riotClient, type RiotClient } from "./client";

export type ImportStatus = "imported" | "already" | "linked" | "skipped";

async function primaryIdentity(userId: string) {
  const identity = await prisma.gameIdentity.findFirst({ where: { userId, provider: "riot", isPrimary: true } });
  if (!identity) throw badRequest("Ajoutez d'abord votre Riot ID dans les paramètres.");
  return identity;
}

async function ensurePuuid(identity: GameIdentity, client: RiotClient) {
  if (identity.puuid) return identity.puuid;
  const acc = await client.accountByRiotId(identity.gameName, identity.tagLine, identity.platform);
  await prisma.gameIdentity.update({ where: { id: identity.id }, data: { puuid: acc.puuid } });
  return acc.puuid;
}

/** Marque « partie personnalisée, à ne pas importer » (aucune donnée de la partie). */
const customKey = (id: string) => `${id}#custom`;

/** Importe (ou lie) une partie. `withTimeline` : évolution minute par minute (un appel de plus). */
async function importOne(userId: string, puuid: string, riotMatchId: string, client: RiotClient, withTimeline = true): Promise<ImportStatus> {
  const existing = await prisma.match.findUnique({ where: { riotMatchId }, include: { participants: true } });
  if (existing) {
    // Match déjà importé (par un ami) : on lie simplement le participant à ce compte.
    const mine = existing.participants.find((p) => p.puuid === puuid);
    if (mine && !mine.userId) {
      await prisma.matchParticipant.update({ where: { id: mine.id }, data: { userId } });
      await afterMatchSaved(existing.id);
      await notifyPostGame(userId, existing.id).catch(() => false); // partie récente : bilan d'après-partie
      return "linked";
    }
    return "already";
  }
  const raw = await client.match(riotMatchId);
  if (raw.info.queueId === CUSTOM_QUEUE) {
    // Jamais importée (règle Riot, voir CUSTOM_QUEUE) ; seul l'identifiant est retenu, pour ne pas la redemander à chaque passage.
    await prisma.riotMatchCache.upsert({ where: { riotMatchId: customKey(riotMatchId) }, update: {}, create: { riotMatchId: customKey(riotMatchId), data: {} } });
    return "skipped";
  }
  const m = convertRiotMatch(raw);
  // Comptes CoachGG liés par PUUID (renseigné uniquement après résolution Riot).
  const puuids = m.participants.map((p) => p.puuid);
  const known = await prisma.gameIdentity.findMany({ where: { puuid: { in: puuids } }, select: { puuid: true, userId: true } });
  // Insertions groupées (3 requêtes au lieu d'une vingtaine) : un historique complet compte des centaines de parties.
  const withIds = m.participants.map((p) => ({ id: randomUUID(), p }));
  const [created] = await prisma.$transaction([prisma.match.create({
    data: {
      source: "RIOT_API",
      riotMatchId: m.riotMatchId,
      platform: m.platform,
      queueId: m.queueId,
      gameMode: m.gameMode,
      gameStartAt: m.gameStartAt,
      durationSec: m.durationSec,
      gameVersion: m.gameVersion,
      createdById: userId,
      teamStats: m.teamStats as Prisma.InputJsonValue,
      participants: {
        createMany: {
          data: withIds.map(({ id, p }) => ({
            id,
            puuid: p.puuid,
            userId: p.puuid === puuid ? userId : known.find((k) => k.puuid === p.puuid)?.userId ?? null,
            riotGameName: p.riotGameName,
            riotTagLine: p.riotTagLine,
            championName: p.championName,
            role: p.role,
            teamSide: p.teamSide,
            win: p.win,
          })),
        },
      },
    },
  }), prisma.matchStatistics.createMany({ data: withIds.map(({ id, p }) => ({ participantId: id, ...p.stats })) })]);
  // Évolution minute par minute (or, CS, achats) : facultative, l'import reste valide sans elle.
  if (withTimeline) {
    try {
      const tl = await client.timeline(m.riotMatchId);
      await saveTimelineFacts(created.id, tl, m.participants);
      const parts = await prisma.matchParticipant.findMany({ where: { matchId: created.id }, select: { id: true, puuid: true } });
      for (const p of parts) {
        const series = p.puuid ? participantTimeline(tl, p.puuid) : null;
        if (series) await prisma.matchStatistics.updateMany({ where: { participantId: p.id }, data: { timeline: series } });
      }
    } catch {
      /* timeline indisponible */
    }
  }
  await afterMatchSaved(created.id);
  await notifyPostGame(userId, created.id).catch(() => false); // partie récente : bilan d'après-partie
  return "imported";
}

async function saveTimelineFacts(matchId: string, tl: unknown, players: { puuid: string; teamSide: number; championName: string; role?: string | null }[]) {
  const ct = compactTimeline(tl as Parameters<typeof compactTimeline>[0], players.map((p) => ({ puuid: p.puuid, teamId: p.teamSide, champion: p.championName, role: p.role ?? null })));
  await prisma.match.update({ where: { id: matchId }, data: { timelineFacts: ct as unknown as Prisma.InputJsonValue } });
  return ct;
}

/**
 * Timeline compacte d'un match importé de Riot : stockée, sinon récupérée à la demande
 * (matchs importés avant cette fonctionnalité). null si indisponible (pas de clé, match saisi…).
 */
export async function ensureTimelineFacts(matchId: string, client?: RiotClient): Promise<CompactTimeline | null> {
  const match = await prisma.match.findUnique({ where: { id: matchId }, include: { participants: { select: { puuid: true, teamSide: true, championName: true, role: true } } } });
  if (!match?.riotMatchId) return null;
  const stored = match.timelineFacts as unknown as CompactTimeline | null;
  // Ancienne version stockée (sans sbires ni achats) : on la remplace si la clé Riot permet de la récupérer.
  if (stored && (stored.v ?? 1) >= COMPACT_VERSION) return stored;
  if (!client && !env.riotApiKey) return stored;
  try {
    const tl = await (client ?? riotClient()).timeline(match.riotMatchId);
    return await saveTimelineFacts(match.id, tl, match.participants.filter((p): p is typeof p & { puuid: string } => !!p.puuid));
  } catch {
    return stored;
  }
}

export async function importRecentMatches(userId: string, count = 5, client: RiotClient = riotClient()) {
  const identity = await primaryIdentity(userId);
  const puuid = await ensurePuuid(identity, client);
  const ids = await client.matchIds(puuid, identity.platform, count);
  const results: { riotMatchId: string; status: ImportStatus }[] = [];
  for (const riotMatchId of ids) results.push({ riotMatchId, status: await importOne(userId, puuid, riotMatchId, client) });
  return results;
}

// ───────────── Synchronisation de l'historique (tâche de fond) ─────────────

export type SyncMode = "full" | "incremental";
const PAGE = 100;
const TIMELINE_RECENT = 20; // timeline uniquement pour les parties les plus récentes (quota Riot)
export const INCREMENTAL_EVERY_MS = 15 * 60_000;

export const syncKey = (identityId: string) => `riot-sync:${identityId}`;

/** Met en file la synchronisation de l'historique d'un compte Riot (une tâche par compte). */
export async function requestRiotSync(userId: string, mode: SyncMode = "full", identityId?: string) {
  const identity = identityId
    ? await prisma.gameIdentity.findFirst({ where: { id: identityId, userId } })
    : await prisma.gameIdentity.findFirst({ where: { userId, provider: "riot", isPrimary: true } });
  if (!identity) throw badRequest("Ajoutez d'abord votre Riot ID dans les paramètres.");
  const payload = { userId, mode, identityId: identity.id };
  const job = await enqueueJob({ type: "RIOT_SYNC", idempotencyKey: syncKey(identity.id), payload, maxAttempts: 3 });
  if (job.status === "RUNNING" || job.status === "PENDING") return job;
  await prisma.analysisJob.update({ where: { id: job.id }, data: { payload } });
  return retryJob(job.id);
}

/**
 * Appelé à l'ouverture du tableau de bord / de l'historique : première synchronisation complète,
 * puis mise à jour incrémentale au plus toutes les 15 minutes. Sans clé Riot : rien.
 */
export async function autoSyncIfDue(userId: string) {
  if (!env.riotApiKey) return [];
  const identities = await prisma.gameIdentity.findMany({ where: { userId, provider: "riot" } });
  const jobs = [];
  for (const identity of identities) {
    if (identity.historySyncedAt && Date.now() - identity.historySyncedAt.getTime() < INCREMENTAL_EVERY_MS) continue;
    const job = await prisma.analysisJob.findUnique({ where: { idempotencyKey: syncKey(identity.id) } });
    if (job && (job.status === "PENDING" || job.status === "RUNNING")) {
      jobs.push(job);
      continue;
    }
    // Pas de nouvelle tentative en boucle après un échec récent (clé expirée, etc.).
    if (job?.status === "FAILED" && job.finishedAt && Date.now() - job.finishedAt.getTime() < INCREMENTAL_EVERY_MS) continue;
    // Historique importé avec une limite plus basse qu'aujourd'hui (ex. 200 parties) : on va chercher les plus anciennes.
    const last = job?.result as { scanned?: number; max?: number } | null;
    const capped = !!last?.max && last.max < env.riotHistoryMax;
    jobs.push(await requestRiotSync(userId, identity.historySyncedAt && !capped ? "incremental" : "full", identity.id));
  }
  return jobs;
}

/** État de synchronisation de chaque compte Riot de l'utilisateur. */
export async function syncStatuses(userId: string) {
  const identities = await prisma.gameIdentity.findMany({ where: { userId, provider: "riot" }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] });
  const jobs = await prisma.analysisJob.findMany({
    where: { idempotencyKey: { in: identities.map((i) => syncKey(i.id)) } },
    select: { idempotencyKey: true, status: true, progress: true, error: true, result: true },
  });
  const games = await Promise.all(identities.map((i) => (i.puuid ? prisma.matchParticipant.count({ where: { userId, puuid: i.puuid } }) : 0)));
  return identities.map((i, n) => {
    const j = jobs.find((x) => x.idempotencyKey === syncKey(i.id));
    return { identityId: i.id, riotId: `${i.gameName}#${i.tagLine}`, primary: i.isPrimary, games: games[n]!, job: j ? { status: j.status, progress: j.progress, error: j.error, result: j.result } : null };
  });
}

export async function runRiotSync(job: AnalysisJob, client?: RiotClient, opts: { deadline?: number } = {}) {
  try {
    return await syncHistory(job, client, opts.deadline);
  } catch (e) {
    // Clé absente/refusée, Riot ID introuvable : inutile de réessayer automatiquement.
    if (e instanceof RiotNotConfiguredError) throw new PermanentJobError(e.message);
    if (e instanceof RiotApiError && [400, 401, 403, 404].includes(e.status)) throw new PermanentJobError(e.message);
    throw e;
  }
}

async function syncHistory(job: AnalysisJob, client?: RiotClient, deadline?: number) {
  const { userId, mode, identityId } = job.payload as { userId: string; mode: SyncMode; identityId?: string };
  const max = env.riotHistoryMax;
  const identity = identityId ? await prisma.gameIdentity.findFirst({ where: { id: identityId, userId } }) : await primaryIdentity(userId);
  if (!identity) throw new PermanentJobError("Compte Riot retiré.");
  const c = client ?? riotClient(undefined, { maxRetries: 6, maxWaitSec: 120 });
  const puuid = await ensurePuuid(identity, c);
  // Rang tout de suite (un seul appel) : sans attendre la fin d'un long import d'historique.
  await refreshRank(userId, identity.id, c).catch(() => null);
  const counts = { imported: 0, linked: 0, already: 0, skipped: 0 };
  const state = (seen: number, total: number | null) => ({ mode, ...counts, scanned: seen, total, max });
  let seen = 0;
  let total: number | null = null;
  try {
    // 1. Liste des parties : tout l'historique (complet), ou jusqu'à retrouver une page déjà connue (incrémental).
    const ids: string[] = [];
    const known = new Map<string, boolean>(); // partie en base → déjà reliée à un compte CoachGG
    for (let start = 0; start < max; start += PAGE) {
      const page = (await c.matchIds(puuid, identity.platform, Math.min(PAGE, max - start), start)).slice(0, max - start);
      ids.push(...page);
      const rows = page.length
        ? await prisma.matchParticipant.findMany({ where: { puuid, match: { riotMatchId: { in: page } } }, select: { userId: true, match: { select: { riotMatchId: true } } } })
        : [];
      for (const r of rows) known.set(r.match.riotMatchId!, !!r.userId);
      const customs = page.length ? await prisma.riotMatchCache.findMany({ where: { riotMatchId: { in: page.map(customKey) } }, select: { riotMatchId: true } }) : [];
      for (const r of customs) known.set(r.riotMatchId.replace("#custom", ""), true);
      if (page.length < PAGE || (mode === "incremental" && known.has(page[page.length - 1]!))) break;
    }
    total = ids.length;
    await prisma.analysisJob.update({ where: { id: job.id }, data: { result: state(0, total) } }); // avancement affiché : « x sur total »

    // 2. Import des parties manquantes, de la plus récente à la plus ancienne.
    for (const [i, id] of ids.entries()) {
      if (known.get(id)) {
        counts.already++;
        seen++;
        continue; // déjà importée : ni appel à Riot ni requête à la base
      }
      // Hébergement sans worker (Vercel) : on rend la main avant la limite de durée, la suite reprend au prochain passage.
      if (deadline && Date.now() > deadline) return { ...state(seen, total), partial: true as const, retryInMs: 0 };
      try {
        counts[await importOne(userId, puuid, id, c, i < TIMELINE_RECENT)]++;
      } catch (e) {
        // Une seule partie illisible (supprimée chez Riot, format inattendu) ne doit pas arrêter tout l'historique.
        // Clé refusée, quota ou panne de Riot : on s'arrête (reprise plus tard), sauf dernière tentative d'une panne.
        const status = e instanceof RiotApiError ? e.status : 0;
        if ([401, 403, 429].includes(status) || (status >= 500 && job.attempts < job.maxAttempts)) throw e;
        counts.skipped++;
        console.error(`[riot] partie ${id} ignorée :`, e instanceof Error ? e.message : e);
      }
      seen++;
      await setJobProgress(job.id, (seen / total) * 100);
    }
  } catch (e) {
    // Quota Riot plein et pas le temps d'attendre : ce n'est pas un échec, l'import reprend où il en est.
    if (deadline && e instanceof RiotApiError && e.status === 429) return { ...state(seen, total), partial: true as const, retryInMs: e.retryAfterMs ?? 60_000 };
    throw e;
  }
  await prisma.gameIdentity.update({ where: { id: identity.id }, data: { historySyncedAt: new Date() } });
  const added = counts.imported + counts.linked;
  if (added > 0)
    await notify(userId, {
      type: "riot_sync",
      title: mode === "full" ? "Historique Riot importé" : "Nouvelles parties importées",
      body: `${identity.gameName}#${identity.tagLine} : ${added} partie(s) ajoutée(s) à votre historique.`,
      link: "/app/matches",
    });
  return state(seen, total);
}

/** Met à jour le rang (LEAGUE-V4) de l'identité Riot de l'utilisateur. */
export async function refreshRank(userId: string, identityId: string, client: RiotClient = riotClient()) {
  const identity = await prisma.gameIdentity.findFirst({ where: { id: identityId, userId } });
  if (!identity) throw notFound("Identité");
  let puuid = identity.puuid;
  if (!puuid) {
    puuid = (await client.accountByRiotId(identity.gameName, identity.tagLine, identity.platform)).puuid;
  }
  const entries = await client.leagueEntries(puuid, identity.platform);
  const rank = entries
    .filter((e) => RANKED_QUEUES[e.queueType])
    .map((e) => ({ queue: e.queueType, label: RANKED_QUEUES[e.queueType], tier: e.tier, division: e.rank, lp: e.leaguePoints, wins: e.wins, losses: e.losses }));
  // Suivi des LP : une photo par file quand le rang a changé depuis la dernière.
  for (const r of rank) {
    const last = await prisma.rankSnapshot.findFirst({ where: { identityId: identity.id, queue: r.queue }, orderBy: { at: "desc" } });
    if (!last || last.tier !== r.tier || last.division !== r.division || last.lp !== r.lp || last.wins !== r.wins || last.losses !== r.losses)
      await prisma.rankSnapshot.create({ data: { identityId: identity.id, queue: r.queue, tier: r.tier, division: r.division, lp: r.lp, wins: r.wins, losses: r.losses } });
  }
  return prisma.gameIdentity.update({ where: { id: identity.id }, data: { puuid, rank, rankFetchedAt: new Date() } });
}

/** Durée de vie maximale d'une fonction Vercel (maxDuration des pages) : au-delà, une tâche « en cours » est morte. */
const INLINE_MAX_MS = 5 * 60_000;

/**
 * Hébergement sans worker (Vercel) : la synchronisation avance par tranches pendant les visites (after()),
 * dans la limite de durée d'une requête. Sur le serveur (docker compose), c'est le worker qui s'en charge.
 * Renvoie false s'il n'y avait rien à faire.
 */
export async function runRiotSyncInline(budgetMs = 230_000): Promise<boolean> {
  if (!process.env.VERCEL || !env.riotApiKey) return false;
  // Fonction coupée en plein import : on libère la tâche sans attendre le délai général (15 min).
  await prisma.analysisJob.updateMany({
    where: { type: "RIOT_SYNC", status: "RUNNING", lockedBy: { startsWith: "inline:" }, lockedAt: { lt: new Date(Date.now() - INLINE_MAX_MS) } },
    data: { status: "PENDING", lockedAt: null, lockedBy: null, runAfter: new Date(), attempts: 0 },
  });
  const job = await claimNextJob(`inline:${process.pid}`, { only: ["RIOT_SYNC"] });
  if (!job) return false;
  const deadline = Date.now() + budgetMs;
  try {
    const r = await runRiotSync(job, riotClient(undefined, { maxRetries: 6, maxWaitSec: 125, deadline }), { deadline });
    console.log(`[riot] import : ${r.imported} ajoutée(s), ${r.scanned}/${r.total ?? "?"} vues${"partial" in r ? ", à suivre" : ""}`);
    if ("partial" in r) {
      const { retryInMs, ...result } = r;
      await prisma.analysisJob.update({
        where: { id: job.id },
        data: { status: "PENDING", result, lockedAt: null, lockedBy: null, runAfter: new Date(Date.now() + retryInMs), attempts: { decrement: 1 } },
      });
    } else await completeJob(job, r);
  } catch (e) {
    console.error("[riot] import interrompu :", e instanceof Error ? e.message : e);
    await failJob(job, e).catch(() => {});
  }
  return true;
}
