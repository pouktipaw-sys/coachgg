import { env } from "@/lib/env";
// Statistiques « méta » : collecte de parties classées publiques (tâche META_CRAWL) et lecture des agrégats
// (tier list, build d'un champion, contres, aide à la sélection).
// • Active dès qu'une clé Riot est configurée (EUW1 par défaut) ; META_CRAWL_PLATFORMS="OFF" pour la couper.
//   Elle tourne dans sa propre boucle du worker : l'analyse vidéo n'attend jamais.
// • Clé de développement (100 requêtes / 2 min) : environ 1 000 parties par heure, soit ~20 000 par jour.
//   Clé « Production » (demande à Riot) : même code, des centaines de milliers par jour (META_CRAWL_MATCHES_PER_RUN).
import type { AnalysisJob } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { enqueueJob, setJobProgress } from "./jobs";
import { RiotApiError, type RiotClient, type RiotMatch, riotClient } from "./riot/client";
import { META_MODES, META_TIERS, type MetaMode, bucketKeys, metaPatchKey, metaRows, parseMetaKey, patchOfKey, laneRows, tierList, timelineChoices, type MetaRows } from "@/lib/riot/meta";
import { ddItems, isFinishedItem } from "./riot/ddragon";

const RANKED_SOLO = 420;

export function metaConfig() {
  const raw = (process.env.META_CRAWL_PLATFORMS ?? "").trim().toUpperCase();
  const platforms = raw === "OFF" || raw === "NONE" || raw === "0" ? [] : (raw || "EUW1").split(",").map((s) => s.trim()).filter(Boolean);
  const modes = (process.env.META_CRAWL_MODES ?? "RANKED").split(",").map((s) => s.trim().toUpperCase()).filter((m): m is MetaMode => m in META_MODES);
  const tiers = (process.env.META_CRAWL_TIERS ?? "ALL").split(",").map((s) => s.trim().toUpperCase()).filter((t) => (META_TIERS as readonly string[]).includes(t));
  return {
    platforms,
    perRun: Math.max(10, Math.min(100_000, Number(process.env.META_CRAWL_MATCHES_PER_RUN) || 300)),
    modes: modes.length ? modes : (["RANKED"] as MetaMode[]),
    // Rangs dont on collecte les parties (seaux « par rang ») : « IRON,…,CHALLENGER » ou « ALL » pour tous.
    tiers: process.env.META_CRAWL_TIERS?.trim().toUpperCase() === "ALL" ? [...META_TIERS] : tiers.length ? tiers : [...META_TIERS],
    // Timeline (ordre des sorts et des objets) : une requête de plus par partie. META_CRAWL_TIMELINES=0 pour s'en passer.
    timelines: process.env.META_CRAWL_TIMELINES !== "0",
    // Fréquence des collectes (minutes) : 20 par défaut (une collecte de 300 parties dure ~13 min avec une clé de
    // développement) ; plus court avec une clé de production.
    everyMin: Math.max(5, Math.min(1440, Number(process.env.META_CRAWL_EVERY_MIN) || 20)),
  };
}

export type MetaEntry = { id: string; rows: MetaRows; tier: string | null };

/** Ajoute les lignes d'une partie aux agrégats. */
export const applyMetaRows = (riotMatchId: string, platform: string, r: MetaRows, tier: string | null = null) => applyMetaBatch([{ id: riotMatchId, rows: r, tier }], platform);

/**
 * Ajoute plusieurs parties aux agrégats : une requête par table pour tout le lot (la base regroupe et additionne),
 * quel que soit le nombre de parties. Idempotent : une partie déjà comptée ne l'est pas deux fois.
 */
export async function applyMetaBatch(entries: MetaEntry[], platform: string) {
  if (!entries.length) return;
  const PERF = ["cs", "gold", "dmg", "vision", "kp", "deaths"] as const;
  await prisma.$transaction(
    async (tx) => {
      const ids = JSON.stringify(entries.map((e) => ({ id: e.id, patch: e.rows.patch })));
      const inserted = new Set(
        (
          await tx.$queryRaw<{ id: string }[]>`INSERT INTO "MetaMatch" ("riotMatchId","platform","patch")
            SELECT x.id, ${platform}, x.patch FROM jsonb_to_recordset(${ids}::jsonb) AS x(id text, patch text) ORDER BY x.id
            ON CONFLICT DO NOTHING RETURNING "riotMatchId" AS id`
        ).map((x) => x.id),
      );
      const news = [...new Map(entries.filter((e) => inserted.has(e.id)).map((e) => [e.id, e])).values()];
      if (!news.length) return;
      // Seaux : tous rangs et serveurs, ce serveur, ce rang, ce rang sur ce serveur.
      const spread = <T extends object>(f: (r: MetaRows) => T[]) => news.flatMap((e) => bucketKeys(e.rows.patch, e.tier, platform).flatMap((patch) => f(e.rows).map((x) => ({ ...x, patch }))));
      /** Additionne `sums` par clé. Noms de tables et de colonnes fixes (jamais une donnée reçue) ; valeurs en paramètre. */
      const add = async (table: string, keys: [string, string][], sums: [string, string][], rows: object[]) => {
        if (!rows.length) return;
        const q = (c: string) => `"${c}"`;
        const k = keys.map(([c]) => q(c)).join(",");
        await tx.$executeRawUnsafe(
          `INSERT INTO "${table}" (${k},${sums.map(([c]) => q(c)).join(",")})
           SELECT ${k},${sums.map(([c]) => `SUM(${q(c)})`).join(",")} FROM jsonb_to_recordset($1::jsonb) AS x(${[...keys, ...sums].map(([c, t]) => `${q(c)} ${t}`).join(",")})
           GROUP BY ${k} ORDER BY ${k}
           ON CONFLICT (${k}) DO UPDATE SET ${sums.map(([c]) => `${q(c)} = "${table}".${q(c)} + EXCLUDED.${q(c)}`).join(", ")}`,
          JSON.stringify(rows),
        );
      };
      const PATCH: [string, string] = ["patch", "text"];
      const CHAMP: [string, string][] = [PATCH, ["championId", "int"], ["role", "text"]];
      const GW: [string, string][] = [["games", "int"], ["wins", "int"]];
      const gw = <T extends { win: boolean }>(x: T) => ({ ...x, games: 1, wins: x.win ? 1 : 0 });
      await add("MetaPatch", [PATCH], [["games", "int"]], spread(() => [{ games: 1 }]));
      await add("MetaChampionStat", CHAMP, GW, spread((r) => r.champs.map(gw)));
      await add("MetaBan", [PATCH, ["championId", "int"]], [["bans", "int"]], spread((r) => r.bans.map((championId) => ({ championId, bans: 1 }))));
      await add("MetaItemStat", [...CHAMP, ["itemId", "int"]], GW, spread((r) => r.items.map(gw)));
      await add("MetaRunePage", [...CHAMP, ["pageKey", "text"]], GW, spread((r) => r.runes.map(gw)));
      await add("MetaChoice", [...CHAMP, ["kind", "text"], ["key", "text"]], GW, spread((r) => r.choices.map(gw)));
      await add("MetaMatchup", [...CHAMP, ["opponentId", "int"]], GW, spread((r) => r.matchups.map(gw)));
      await add(
        "MetaLaneStat",
        [...CHAMP, ["minute", "int"]],
        (["games", "gold", "cs", "xp", "goldDiff", "csDiff", "xpDiff"] as const).map((c) => [c, "int"]),
        spread((r) => (r.lanes ?? []).map((x) => ({ ...x, games: 1 }))),
      );
      // Moyennes de performance : par champion, et tous champions du rôle (championId 0), dans chaque seau.
      await add(
        "MetaBenchmark",
        [PATCH, ["role", "text"], ["championId", "int"]],
        [["games", "int"], ...PERF.flatMap((c): [string, string][] => [[`${c}Sum`, "float8"], [`${c}Sq`, "float8"]])],
        spread((r) =>
          (r.perf ?? []).flatMap((x) =>
            [x.championId, 0].map((championId) => ({ role: x.role, championId, games: 1, ...Object.fromEntries(PERF.flatMap((c) => [[`${c}Sum`, x[c]], [`${c}Sq`, x[c] * x[c]]])) })),
          ),
        ),
      );
      const players = JSON.stringify(news.flatMap((e) => e.rows.players.map(gw)));
      await tx.$executeRaw`INSERT INTO "MetaPlayerChampion" ("puuid","championId","platform","riotId","games","wins","lastPlayed")
        SELECT x.puuid, x."championId", ${platform}, MAX(x."riotId"), SUM(x.games), SUM(x.wins), now()
        FROM jsonb_to_recordset(${players}::jsonb) AS x(puuid text, "championId" int, "riotId" text, games int, wins int)
        GROUP BY x.puuid, x."championId" ORDER BY x.puuid, x."championId"
        ON CONFLICT ("puuid","championId") DO UPDATE SET "games" = "MetaPlayerChampion"."games" + EXCLUDED."games", "wins" = "MetaPlayerChampion"."wins" + EXCLUDED."wins", "riotId" = COALESCE(EXCLUDED."riotId", "MetaPlayerChampion"."riotId"), "lastPlayed" = now()`;
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}

const shuffle = <T,>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
};

/** Joueurs d'un rang : ligues Challenger/Grand maître/Maître, sinon une division et une page au hasard. */
async function seedsFor(client: RiotClient, platform: string, tier: string, onError: (e: unknown) => void = () => {}): Promise<string[]> {
  if (tier === "CHALLENGER" || tier === "GRANDMASTER" || tier === "MASTER") {
    const l = await client.apexLeague(tier.toLowerCase() as "challenger", "RANKED_SOLO_5x5", platform).catch((e) => (onError(e), { entries: [] }));
    return l.entries.map((e) => e.puuid);
  }
  const div = ["I", "II", "III", "IV"][Math.floor(Math.random() * 4)]!;
  const page = 1 + Math.floor(Math.random() * 3);
  return (await client.leagueExp(tier, div, page, platform).catch((e) => (onError(e), []))).map((e) => e.puuid);
}

/**
 * Collecte : joueurs de chaque rang demandé, leurs dernières parties de chaque mode (classée solo/duo, ARAM, Arena),
 * jusqu'à `max` parties nouvelles au total, réparties entre rangs et modes. Une partie est rangée dans le seau du rang
 * du joueur par lequel on l'a trouvée (approximation habituelle des sites de statistiques). Parties déjà comptées
 * ignorées sans requête. Avec `timelines`, une requête de plus par partie (ordre des sorts et des objets).
 */
export async function crawlMeta(platform: string, max: number, client: RiotClient, opts: { modes?: MetaMode[]; timelines?: boolean; tiers?: string[]; onProgress?: (added: number) => Promise<void>; deadline?: number; shouldStop?: () => Promise<boolean> } = {}) {
  const modes = opts.modes?.length ? opts.modes : (["RANKED"] as MetaMode[]);
  const tiers = opts.tiers?.length ? opts.tiers : ["CHALLENGER", "GRANDMASTER"];
  const items = opts.timelines ? await ddItems().catch(() => null) : null;
  const finished = (id: number) => (items ? isFinishedItem(items[String(id)]) : false);
  let added = 0;
  let skipped = 0;
  let requests = 0;
  let seedCount = 0;
  const per = Math.max(1, Math.ceil(max / (modes.length * tiers.length)));
  const byMode: Record<string, number> = {};
  const byTier: Record<string, number> = {};
  // Durée limitée (Vercel) : arrêt à l'échéance, ou dès que Riot refuse (quota plein, clé expirée), au lieu d'insister.
  let stopped = false;
  const onError = (e: unknown) => {
    if (opts.deadline && e instanceof RiotApiError && [401, 403, 429].includes(e.status)) stopped = true;
  };
  const over = () => (stopped ||= !!opts.deadline && Date.now() > opts.deadline);
  const seen = new Set<string>();
  const buffer: MetaEntry[] = [];
  const flush = async () => {
    await applyMetaBatch(buffer.splice(0), platform);
    if (await opts.shouldStop?.()) stopped = true;
  };
  for (const tier of tiers) {
    const seeds = over() ? [] : shuffle(await seedsFor(client, platform, tier, onError));
    requests++;
    seedCount += seeds.length;
    for (const mode of modes) {
      let n = 0;
      for (const puuid of seeds) {
        if (n >= per || added >= max || over()) break;
        const ids = await client.matchIds(puuid, platform, 20, 0, { queue: META_MODES[mode] }).catch((e) => (onError(e), [] as string[]));
        requests++;
        if (!ids.length) continue;
        const known = new Set((await prisma.metaMatch.findMany({ where: { riotMatchId: { in: ids } }, select: { riotMatchId: true } })).map((m) => m.riotMatchId));
        for (const id of ids) {
          if (n >= per || added >= max || over()) break;
          if (known.has(id) || seen.has(id)) continue;
          seen.add(id);
          let m: RiotMatch;
          try {
            m = await client.match(id);
            requests++;
          } catch (e) {
            onError(e);
            continue;
          }
          const rows = m.info.queueId === META_MODES[mode] ? metaRows(m, mode) : null;
          if (!rows) {
            skipped++;
            continue;
          }
          if (opts.timelines && items) {
            const tl = await client.timeline(id).catch(() => null);
            requests++;
            if (tl) {
              rows.choices.push(...timelineChoices(tl, m, mode, finished));
              if (mode === "RANKED") rows.lanes = laneRows(tl, m);
            }
          }
          buffer.push({ id, rows, tier });
          if (buffer.length >= 20) await flush();
          added++;
          if (opts.onProgress && added % 20 === 0) await opts.onProgress(added); // garde le verrou de la tâche
          n++;
          byMode[mode] = (byMode[mode] ?? 0) + 1;
          byTier[tier] = (byTier[tier] ?? 0) + 1;
        }
      }
    }
  }
  await flush();
  return { platform, added, skipped, seeds: seedCount, requests, byMode, byTier };
}

/** Tâche de fond (worker). */
export async function runMetaCrawl(job: AnalysisJob) {
  const p = (job.payload ?? {}) as { platform?: string; max?: number };
  const cfg = metaConfig();
  // Le limiteur suit les quotas de Riot : attentes jusqu'à 2 min au lieu d'erreurs 429.
  const c = riotClient(undefined, { maxRetries: 6, maxWaitSec: 120 });
  const max = p.max ?? cfg.perRun;
  return crawlMeta(p.platform ?? "EUW1", max, c, { modes: cfg.modes, timelines: cfg.timelines, tiers: cfg.tiers, onProgress: (n) => setJobProgress(job.id, (n / max) * 100) });
}

const INLINE_KEY = "meta:inline";
const INLINE_PAUSE_MS = 2 * 60_000;

/**
 * Hébergement sans worker (Vercel) : la collecte avance pendant les visites, une seule à la fois, et laisse la place
 * dès qu'un joueur attend l'import de ses parties (même quota Riot).
 */
export async function runMetaCrawlInline(budgetMs = 230_000, opts: { bootstrap?: boolean } = {}) {
  const cfg = metaConfig();
  if (!process.env.VERCEL || !env.riotApiKey || !cfg.platforms.length) return null;
  const syncWaiting = async () => (await prisma.analysisJob.count({ where: { type: "RIOT_SYNC", status: { in: ["PENDING", "RUNNING"] } } })) > 0;
  // Premières statistiques (page méta encore vide) : on partage le quota avec les imports au lieu de les laisser passer,
  // sinon un long historique bloquerait la page pour tout le monde.
  const starting = !!opts.bootstrap && ((await prisma.metaPatch.aggregate({ _max: { games: true } }))._max.games ?? 0) < 200;
  if (!starting && (await syncWaiting())) return null;
  const now = Date.now();
  const lock = () =>
    prisma.analysisJob.updateMany({
      where: {
        idempotencyKey: INLINE_KEY,
        OR: [{ status: "RUNNING", lockedAt: { lt: new Date(now - 5 * 60_000) } }, { status: { not: "RUNNING" }, OR: [{ finishedAt: null }, { finishedAt: { lt: new Date(now - INLINE_PAUSE_MS) } }] }],
      },
      data: { status: "RUNNING", lockedAt: new Date(), lockedBy: "inline", startedAt: new Date(), error: null },
    });
  if (!(await lock()).count) {
    if (await prisma.analysisJob.findUnique({ where: { idempotencyKey: INLINE_KEY }, select: { id: true } })) return null; // en cours, ou trop récente
    await enqueueJob({ type: "META_CRAWL", idempotencyKey: INLINE_KEY, payload: { platform: cfg.platforms[0]!, max: cfg.perRun }, maxAttempts: 1 });
    if (!(await lock()).count) return null;
  }
  const deadline = Date.now() + budgetMs;
  const end = (data: Prisma.AnalysisJobUpdateManyMutationInput) =>
    prisma.analysisJob.updateMany({ where: { idempotencyKey: INLINE_KEY }, data: { ...data, finishedAt: new Date(), lockedAt: null, lockedBy: null } });
  try {
    const client = riotClient(undefined, { maxRetries: 3, maxWaitSec: 125, deadline });
    const platform = shuffle(cfg.platforms)[0]!;
    // Sans timeline (une requête de moins par partie) ; rangs dans un ordre au hasard, la collecte pouvant s'arrêter avant la fin.
    const r = await crawlMeta(platform, cfg.perRun, client, { modes: cfg.modes, tiers: shuffle(cfg.tiers), timelines: false, deadline, shouldStop: starting ? undefined : syncWaiting });
    console.log(`[meta] ${r.added} partie(s) ajoutée(s), ${r.skipped} écartée(s), ${r.requests} requête(s)`);
    await end({ status: "SUCCEEDED", result: r, progress: 100 });
    return r;
  } catch (e) {
    console.error("[meta] collecte échouée :", e instanceof Error ? e.message : e);
    await end({ status: "FAILED", error: (e instanceof Error ? e.message : String(e)).slice(0, 500) });
    return null;
  }
}

/**
 * Planifie une collecte par serveur configuré, toutes les `META_CRAWL_EVERY_MIN` minutes (clé d'idempotence par créneau).
 * `rush` : nouveau patch détecté → collecte immédiate supplémentaire, pour des statistiques à jour au plus vite.
 */
export async function scheduleMetaCrawls(now = new Date(), opts: { rush?: string } = {}) {
  const { platforms, perRun, everyMin } = metaConfig();
  if (!platforms.length || !env.riotApiKey) return 0;
  const slot = Math.floor(now.getTime() / (everyMin * 60_000));
  for (const platform of platforms)
    await enqueueJob({ type: "META_CRAWL", idempotencyKey: opts.rush ? `meta:${platform}:patch:${opts.rush}` : `meta:${platform}:${everyMin}:${slot}`, payload: { platform, max: perRun }, maxAttempts: 1 });
  return platforms.length;
}

// ───────────── Lecture ─────────────

/** Seau le plus récent (mode, rang, serveur) qui a assez de parties, sinon le plus récent tout court. Clé de stockage. */
export async function currentPatch(min = 200, mode: MetaMode = "RANKED", tier = "ALL", platform = "ALL") {
  const patches = (await prisma.metaPatch.findMany()).filter((p) => {
    const k = parseMetaKey(p.patch);
    return k.mode === mode && k.tier === tier && k.platform === platform;
  });
  if (!patches.length) return null;
  const byVersion = patches.sort((a, b) => patchOfKey(b.patch).localeCompare(patchOfKey(a.patch), undefined, { numeric: true }));
  return (byVersion.find((p) => p.games >= min) ?? byVersion[0]!).patch;
}

/**
 * Vue d'ensemble d'un seau. Juste après un patch, le nouveau a encore peu de parties : on affiche le précédent
 * (plus fiable) et `newer` signale le nouveau patch en cours de collecte.
 */
export async function metaOverview(patchIn?: string, mode: MetaMode = "RANKED", tier = "ALL", platform = "ALL") {
  const key = patchIn ? metaPatchKey(patchIn, mode, tier, platform) : await currentPatch(200, mode, tier, platform);
  if (!key) return null;
  const all = (await prisma.metaPatch.findMany()).filter((x) => {
    const k = parseMetaKey(x.patch);
    return k.mode === mode && k.tier === tier && k.platform === platform;
  });
  const sorted = all.sort((a, b) => patchOfKey(b.patch).localeCompare(patchOfKey(a.patch), undefined, { numeric: true }));
  const games = all.find((x) => x.patch === key)?.games ?? 0;
  const newest = sorted[0];
  return {
    key, patch: patchOfKey(key), mode, tier, platform, games,
    newer: newest && newest.patch !== key ? { patch: patchOfKey(newest.patch), games: newest.games } : null,
    patches: sorted.map((x) => ({ patch: patchOfKey(x.patch), games: x.games })),
  };
}

export async function metaTierList(patch: string, role?: string) {
  const games = (await prisma.metaPatch.findUnique({ where: { patch } }))?.games ?? 0;
  const [stats, bans] = await Promise.all([
    prisma.metaChampionStat.findMany({ where: { patch, ...(role ? { role } : {}) } }),
    prisma.metaBan.findMany({ where: { patch } }),
  ]);
  // Seuil d'échantillon : au moins 20 parties, et 0,3 % des parties du patch quand il y en a beaucoup.
  const minGames = Math.max(20, Math.round(games * 0.003));
  return { games, minGames, rows: tierList(stats, games, new Map(bans.map((b) => [b.championId, b.bans])), minGames) };
}

/** Build « méta » d'un champion à un rôle : rôle principal si absent, objets, runes, sorts, ordre des sorts et des objets, contres. */
export async function metaBuild(championId: number, roleIn?: string, patchIn?: string, mode: MetaMode = "RANKED", bucket: { tier?: string; platform?: string } = {}) {
  const patch = patchIn ?? (await currentPatch(200, mode, bucket.tier ?? "ALL", bucket.platform ?? "ALL"));
  if (!patch) return null;
  const roles = await prisma.metaChampionStat.findMany({ where: { patch, championId }, orderBy: { games: "desc" } });
  if (!roles.length) return null;
  const role = roleIn && roles.some((r) => r.role === roleIn) ? roleIn : roles[0]!.role;
  const stat = roles.find((r) => r.role === role)!;
  const [items, runes, matchups, choices] = await Promise.all([
    prisma.metaItemStat.findMany({ where: { patch, championId, role }, orderBy: { games: "desc" }, take: 40 }),
    prisma.metaRunePage.findMany({ where: { patch, championId, role }, orderBy: { games: "desc" }, take: 5 }),
    prisma.metaMatchup.findMany({ where: { patch, championId, role, games: { gte: 5 } } }),
    prisma.metaChoice.findMany({ where: { patch, championId, role }, orderBy: { games: "desc" } }),
  ]);
  const choice = (kind: string) =>
    choices.filter((c) => c.kind === kind).slice(0, 3).map((c) => ({ key: c.key, games: c.games, winrate: Math.round((c.wins / c.games) * 1000) / 10, pickrate: Math.round((c.games / stat.games) * 100) }));
  const wr = (w: number, g: number) => Math.round((w / g) * 1000) / 10;
  const mu = matchups.map((m) => ({ opponentId: m.opponentId, games: m.games, winrate: wr(m.wins, m.games) }));
  return {
    patch, role, roles: roles.map((r) => ({ role: r.role, games: r.games })),
    games: stat.games, winrate: wr(stat.wins, stat.games),
    items: items.map((i) => ({ itemId: i.itemId, games: i.games, winrate: wr(i.wins, i.games), pickrate: Math.round((i.games / stat.games) * 100) })),
    runes: runes.map((r) => ({ pageKey: r.pageKey, games: r.games, winrate: wr(r.wins, r.games), pickrate: Math.round((r.games / stat.games) * 100) })),
    spells: choice("spells"),
    skills: choice("skills"),
    core: choice("core"),
    strongAgainst: [...mu].sort((a, b) => b.winrate - a.winrate).slice(0, 5),
    weakAgainst: [...mu].sort((a, b) => a.winrate - b.winrate).slice(0, 5),
  };
}

/**
 * Aide à la sélection : pour ton rôle, les meilleurs choix contre l'adversaire de voie (si connu) et dans la méta,
 * et les bannissements les plus rentables (taux de victoire × popularité). Champions déjà pris exclus.
 */
export async function draftAdvice(input: { role: string; enemyLaner?: number | null; taken: number[]; patch?: string }) {
  const patch = input.patch ?? (await currentPatch());
  if (!patch) return null;
  const tl = await metaTierList(patch);
  const taken = new Set(input.taken);
  const pool = tl.rows.filter((r) => r.role === input.role && !taken.has(r.championId));
  let counters: { championId: number; games: number; winrate: number }[] = [];
  if (input.enemyLaner) {
    const mu = await prisma.metaMatchup.findMany({ where: { patch, role: input.role, opponentId: input.enemyLaner, games: { gte: 8 } } });
    counters = mu
      .filter((m) => !taken.has(m.championId))
      .map((m) => ({ championId: m.championId, games: m.games, winrate: Math.round((m.wins / m.games) * 1000) / 10 }))
      .sort((a, b) => b.winrate - a.winrate)
      .slice(0, 6);
  }
  const bans = [...tl.rows]
    .filter((r) => !taken.has(r.championId))
    .sort((a, b) => (b.winrate - 50) * b.pickrate - (a.winrate - 50) * a.pickrate)
    .filter((r, i, all) => all.findIndex((x) => x.championId === r.championId) === i)
    .slice(0, 5);
  return { patch, games: tl.games, counters, best: pool.slice(0, 6), bans };
}

/** Meilleurs joueurs d'un champion (parties classées collectées) : au moins 5 parties, taux ajusté à l'échantillon. */
export async function championLeaders(championId: number, opts: { platform?: string; take?: number } = {}) {
  const rows = await prisma.metaPlayerChampion.findMany({ where: { championId, games: { gte: 5 }, ...(opts.platform ? { platform: opts.platform } : {}) }, take: 500 });
  return rows
    .map((r) => ({ puuid: r.puuid, riotId: r.riotId, platform: r.platform, games: r.games, wins: r.wins, winrate: Math.round((r.wins / r.games) * 1000) / 10, score: (r.wins + 5) / (r.games + 10) }))
    .sort((a, b) => b.score - a.score || b.games - a.games)
    .slice(0, opts.take ?? 20);
}

const pct = (w: number, g: number) => Math.round((w / g) * 1000) / 10;

/** Build contre un adversaire précis (même rôle) : résultat du matchup, page de runes et ordre des objets les plus joués. */
export async function metaVersus(championId: number, role: string, opponentId: number, patch: string) {
  const [mu, choices] = await Promise.all([
    prisma.metaMatchup.findUnique({ where: { patch_championId_role_opponentId: { patch, championId, role, opponentId } } }),
    prisma.metaChoice.findMany({ where: { patch, championId, role, kind: { in: [`rune@${opponentId}`, `core@${opponentId}`] } }, orderBy: { games: "desc" } }),
  ]);
  if (!mu) return null;
  const top = (kind: string) => {
    const c = choices.find((x) => x.kind === kind);
    return c ? { key: c.key, games: c.games, winrate: pct(c.wins, c.games) } : null;
  };
  return { opponentId, games: mu.games, winrate: pct(mu.wins, mu.games), runes: top(`rune@${opponentId}`), core: top(`core@${opponentId}`) };
}

/** Synergies : pour chaque rôle allié, les champions avec qui ce champion gagne le plus (≥ 5 parties, taux ajusté). */
export async function metaSynergies(championId: number, role: string, patch: string) {
  const rows = await prisma.metaChoice.findMany({ where: { patch, championId, role, kind: { startsWith: "ally:" }, games: { gte: 5 } } });
  const byRole = new Map<string, { allyId: number; games: number; winrate: number; score: number }[]>();
  for (const r of rows) {
    const allyRole = r.kind.slice(5);
    byRole.set(allyRole, [...(byRole.get(allyRole) ?? []), { allyId: Number(r.key), games: r.games, winrate: pct(r.wins, r.games), score: (r.wins + 10) / (r.games + 20) }]);
  }
  return [...byRole.entries()].map(([allyRole, list]) => ({ role: allyRole, best: list.sort((a, b) => b.score - a.score).slice(0, 3) }));
}

/**
 * Moyennes de comparaison pour une partie : le seau le plus précis qui a assez de parties
 * (champion à ton rang → rôle à ton rang → champion tous rangs → rôle tous rangs), patch courant puis précédent.
 */
export async function metaBenchmark(opts: { role: string; championId: number | null; tier: string | null; patch?: string; minGames?: number; tierOnly?: boolean }) {
  const min = opts.minGames ?? 30;
  // Les deux derniers patchs (classée, tous rangs et serveurs) : le plus récent d'abord, le précédent s'il manque de parties.
  const patches = opts.patch
    ? [opts.patch]
    : (await prisma.metaPatch.findMany())
        .map((p) => p.patch)
        .filter((k) => { const m = parseMetaKey(k); return m.mode === "RANKED" && m.tier === "ALL" && m.platform === "ALL"; })
        .sort((a, b) => patchOfKey(b).localeCompare(patchOfKey(a), undefined, { numeric: true }))
        .slice(0, 2);
  for (const base of patches) {
    const tierKey = opts.tier ? bucketKeys(base, opts.tier, "ALL").find((k) => k.includes("~T:")) ?? null : null;
    const tries: { key: string; championId: number; scope: string }[] = [
      ...(tierKey && opts.championId ? [{ key: tierKey, championId: opts.championId, scope: "champion_tier" }] : []),
      ...(tierKey ? [{ key: tierKey, championId: 0, scope: "role_tier" }] : []),
      // tierOnly (jumeau Challenger) : uniquement les seaux de ce rang, jamais « tous rangs ».
      ...(opts.tierOnly ? [] : [...(opts.championId ? [{ key: base, championId: opts.championId, scope: "champion" }] : []), { key: base, championId: 0, scope: "role" }]),
    ];
    for (const t of tries) {
      const b = await prisma.metaBenchmark.findUnique({ where: { patch_role_championId: { patch: t.key, role: opts.role, championId: t.championId } } });
      if (b && b.games >= min) return { ...b, scope: t.scope, base };
    }
  }
  return null;
}
