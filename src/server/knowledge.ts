// Hub « Connaissance » : patchs (changements mesurés sur les données officielles), nouveaux champions et frise
// chronologique de tous les champions.
// • Un rapport de patch compare deux versions complètes de Data Dragon (≈ 4 fichiers lourds) : il est calculé une
//   seule fois puis conservé (AppState) — les données d'une version publiée ne changent plus.
// • Un champion absent de la table historique (sorti récemment) est daté par recherche dichotomique du premier
//   patch qui le contient, résultat conservé lui aussi.
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { ddChampions, ddChampionsAt, ddChampionsFullAt, ddItemsAt, ddVersions } from "./riot/ddragon";
import { approxPatchDate, championHistory, patchLabel, type RegionKey } from "@/lib/knowledge/champions";
import { championChangeList, itemChanges, verdict, type Change, type ItemChange, type Verdict } from "@/lib/riot/patchDiff";

const REPORT_FORMAT = 2; // à incrémenter si la forme du rapport change (les anciens sont recalculés)

async function stateGet<T>(key: string): Promise<T | null> {
  const row = await prisma.appState.findUnique({ where: { key } }).catch(() => null);
  return (row?.value as T | undefined) ?? null;
}
async function stateSet(key: string, value: unknown) {
  await prisma.appState
    .upsert({ where: { key }, update: { value: value as Prisma.InputJsonValue }, create: { key, value: value as Prisma.InputJsonValue } })
    .catch(() => undefined);
}

/** Patchs publiés, du plus récent au plus ancien, un par numéro de patch (dernier correctif). */
export async function patchVersions(): Promise<string[]> {
  const all = (await ddVersions()).filter((v) => /^\d+\.\d+\.\d+$/.test(v));
  const seen = new Set<string>();
  return all.filter((v) => (seen.has(patchLabel(v)) ? false : (seen.add(patchLabel(v)), true)));
}

export type ChampionPatchChange = { id: string; name: string; title: string; image: string; verdict: Verdict; changes: Change[] };
export type PatchReport = {
  format: number;
  version: string;
  previous: string | null;
  date: string | null;
  newChampions: { id: string; name: string; title: string; image: string }[];
  champions: ChampionPatchChange[];
  items: ItemChange[];
  counts: { buff: number; nerf: number; adjust: number };
};

const inFlight = new Map<string, Promise<PatchReport>>();

export async function patchReport(version: string): Promise<PatchReport> {
  const versions = await patchVersions();
  const idx = versions.indexOf(version);
  if (idx < 0) throw new Error("Patch inconnu.");
  const previous = versions[idx + 1] ?? null;
  const key = `knowledge.patch:${version}`;
  const stored = await stateGet<PatchReport>(key);
  if (stored?.format === REPORT_FORMAT) return stored;
  const running = inFlight.get(version);
  if (running) return running;
  const job = (async () => {
    const [after, afterItems, before, beforeItems] = await Promise.all([
      ddChampionsFullAt(version),
      ddItemsAt(version),
      previous ? ddChampionsFullAt(previous) : Promise.resolve(null),
      previous ? ddItemsAt(previous) : Promise.resolve(null),
    ]);
    const newChampions: PatchReport["newChampions"] = [];
    const champions: ChampionPatchChange[] = [];
    for (const [id, c] of Object.entries(after)) {
      const old = before?.[id];
      if (before && !old) {
        newChampions.push({ id, name: c.name, title: c.title, image: c.image.full });
        continue;
      }
      if (!old) continue;
      const changes = championChangeList(old, c);
      if (changes.length) champions.push({ id, name: c.name, title: c.title, image: c.image.full, verdict: verdict(changes), changes });
    }
    const order: Record<Verdict, number> = { buff: 0, nerf: 1, adjust: 2 };
    champions.sort((a, b) => order[a.verdict] - order[b.verdict] || a.name.localeCompare(b.name, "fr"));
    const items = beforeItems ? itemChanges(beforeItems, afterItems) : [];
    items.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, "fr"));
    const report: PatchReport = {
      format: REPORT_FORMAT,
      version,
      previous,
      date: approxPatchDate(version),
      newChampions,
      champions,
      items,
      counts: {
        buff: champions.filter((c) => c.verdict === "buff").length,
        nerf: champions.filter((c) => c.verdict === "nerf").length,
        adjust: champions.filter((c) => c.verdict === "adjust").length,
      },
    };
    await stateSet(key, report);
    return report;
  })().finally(() => inFlight.delete(version));
  inFlight.set(version, job);
  return job;
}

/** Premier patch de Data Dragon qui contient ce champion (recherche dichotomique, résultat conservé). */
export async function firstVersionOf(id: string): Promise<string | null> {
  const key = `knowledge.first:${id}`;
  const stored = await stateGet<{ version: string | null }>(key);
  if (stored) return stored.version;
  const versions = (await ddVersions()).filter((v) => /^\d+\.\d+\.\d+$/.test(v)); // du plus récent au plus ancien
  const has = async (i: number) => !!(await ddChampionsAt(versions[i]!))[id];
  if (!versions.length || !(await has(0))) return null;
  // Invariant : présent à lo, absent au-delà de hi (ou hi = fin de liste).
  let lo = 0;
  let hi = versions.length - 1;
  if (await has(hi)) {
    await stateSet(key, { version: versions[hi]! });
    return versions[hi]!;
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (await has(mid)) lo = mid;
    else hi = mid;
  }
  await stateSet(key, { version: versions[lo]! });
  return versions[lo]!;
}

export type TimelineChampion = {
  id: string;
  name: string;
  title: string;
  tags: string[];
  blurb: string;
  image: string;
  released: string | null;
  approximate: boolean; // date déduite du patch d'apparition
  patch: string | null;
  year: number | null;
  region: RegionKey | null;
};

/** Tous les champions actuels, datés et rattachés à leur région, du plus ancien au plus récent. */
export async function championTimeline(): Promise<TimelineChampion[]> {
  const champs = await ddChampions();
  const rows = await Promise.all(
    champs.map(async (c): Promise<TimelineChampion> => {
      const h = championHistory(c.id);
      let released = h.released;
      let patch: string | null = null;
      let approximate = false;
      if (!released) {
        patch = await firstVersionOf(c.id).catch(() => null);
        released = patch ? approxPatchDate(patch) : null;
        approximate = !!released;
      }
      return {
        id: c.id, name: c.name, title: c.title, tags: c.tags, blurb: c.blurb, image: c.image.full,
        released, approximate, patch: patch ? patchLabel(patch) : null, year: released ? Number(released.slice(0, 4)) : null, region: h.region,
      };
    }),
  );
  return rows.sort((a, b) => (a.released ?? "9999").localeCompare(b.released ?? "9999") || a.name.localeCompare(b.name, "fr"));
}

/** Changements d'un champion au dernier patch (pour le coach et la fiche champion). Null si indisponible. */
export async function latestChangesFor(championId: string) {
  const versions = await patchVersions();
  if (!versions[0]) return null;
  const r = await patchReport(versions[0]);
  const isNew = r.newChampions.some((c) => c.id === championId);
  return { version: patchLabel(r.version), previous: r.previous ? patchLabel(r.previous) : null, isNew, change: r.champions.find((c) => c.id === championId) ?? null };
}
