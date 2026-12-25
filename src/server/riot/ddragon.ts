// Données officielles du jeu (Data Dragon de Riot, publiques, sans clé) : champions, sorts, objets, runes,
// sorts d'invocateur, en français. Mises en cache en mémoire (12 h) : une seule requête par fichier.
// Les visuels (icônes) sont servis par le CDN de Riot, conformément à son usage public pour les applications tierces.

const CDN = "https://ddragon.leagueoflegends.com";
const TTL_MS = 12 * 3600_000;
type Fetcher = (url: string) => Promise<Response>;
let fetcher: Fetcher = (url) => fetch(url, { signal: AbortSignal.timeout(10_000) });
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

/** Tests : remplace l'accès réseau et vide le cache. */
export function setDdragonFetcher(f: Fetcher | null) {
  fetcher = f ?? ((url) => fetch(url, { signal: AbortSignal.timeout(10_000) }));
  cache.clear();
}

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as Promise<T>;
  const value = load().catch((e) => {
    cache.delete(key); // une erreur ne reste pas en cache
    throw e;
  });
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function getJson<T>(path: string): Promise<T> {
  const r = await fetcher(`${CDN}${path}`);
  if (!r.ok) throw new Error(`Données du jeu indisponibles (${r.status}).`);
  return (await r.json()) as T;
}

export const ddVersions = () => cached("versions", () => getJson<string[]>("/api/versions.json"));
export const ddVersion = () => cached("version", async () => (await ddVersions())[0]!);

/** Données complètes d'une version précise (tous les champions avec sorts et statistiques) : non mises en cache (gros fichier). */
export async function ddChampionsFullAt(version: string) {
  if (!/^[0-9.]+$/.test(version)) throw new Error("Version inconnue.");
  return (await getJson<{ data: Record<string, DdChampionDetail & { spells: (DdSpell & { tooltip?: string; effectBurn?: (string | null)[] })[] }> }>(`/cdn/${version}/data/fr_FR/championFull.json`)).data;
}

/** Liste légère des champions d'une version précise (mise en cache : les anciennes versions ne changent plus). */
export const ddChampionsAt = (version: string) =>
  cached(`champions@${version}`, async () => {
    if (!/^[0-9.]+$/.test(version)) throw new Error("Version inconnue.");
    return (await getJson<{ data: Record<string, DdChampion> }>(`/cdn/${version}/data/fr_FR/champion.json`)).data;
  });

export async function ddItemsAt(version: string) {
  if (!/^[0-9.]+$/.test(version)) throw new Error("Version inconnue.");
  return (await getJson<{ data: Record<string, DdItem & { stats?: Record<string, number> }> }>(`/cdn/${version}/data/fr_FR/item.json`)).data;
}

export type DdChampion = { id: string; key: string; name: string; title: string; tags: string[]; blurb: string; image: { full: string }; info?: { attack: number; defense: number; magic: number; difficulty: number } };
export type DdSpell = { id: string; name: string; description: string; cooldownBurn?: string; costBurn?: string; rangeBurn?: string; image: { full: string } };
export type DdChampionDetail = DdChampion & {
  lore: string;
  allytips: string[];
  enemytips: string[];
  passive: { name: string; description: string; image: { full: string } };
  spells: DdSpell[];
  info: { attack: number; defense: number; magic: number; difficulty: number };
  stats?: Record<string, number>;
};
export type DdItem = { name: string; plaintext?: string; gold: { total: number; purchasable: boolean }; tags: string[]; into?: string[]; from?: string[]; depth?: number; image: { full: string }; maps?: Record<string, boolean> };
export type DdRuneTree = { id: number; key: string; icon: string; name: string; slots: { runes: { id: number; key: string; icon: string; name: string; shortDesc: string }[] }[] };

export const ddChampions = () =>
  cached("champions", async () => {
    const v = await ddVersion();
    const j = await getJson<{ data: Record<string, DdChampion> }>(`/cdn/${v}/data/fr_FR/champion.json`);
    return Object.values(j.data).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  });

export const ddChampionDetail = (id: string, version?: string) =>
  cached(`champion:${id}:${version ?? "current"}`, async () => {
    if (!/^[A-Za-z]+$/.test(id)) throw new Error("Champion inconnu.");
    if (version && !/^[0-9.]+$/.test(version)) throw new Error("Version inconnue.");
    const v = version ?? (await ddVersion());
    const j = await getJson<{ data: Record<string, DdChampionDetail> }>(`/cdn/${v}/data/fr_FR/champion/${id}.json`);
    return j.data[id]!;
  });

export const ddItems = () =>
  cached("items", async () => {
    const v = await ddVersion();
    return (await getJson<{ data: Record<string, DdItem> }>(`/cdn/${v}/data/fr_FR/item.json`)).data;
  });

export const ddRunes = () =>
  cached("runes", async () => {
    const v = await ddVersion();
    return getJson<DdRuneTree[]>(`/cdn/${v}/data/fr_FR/runesReforged.json`);
  });

export const ddSummonerSpells = () =>
  cached("summoners", async () => {
    const v = await ddVersion();
    const j = await getJson<{ data: Record<string, { key: string; name: string; image: { full: string } }> }>(`/cdn/${v}/data/fr_FR/summoner.json`);
    return Object.fromEntries(Object.values(j.data).map((s) => [s.key, { name: s.name, image: s.image.full }]));
  });

/** Sorts d'invocateur de la Faille (mode CLASSIC) avec leur temps de recharge officiel du patch actuel. */
export const ddSummonerCooldowns = () =>
  cached("summoners-cd", async () => {
    const v = await ddVersion();
    const j = await getJson<{ data: Record<string, { id: string; name: string; cooldownBurn: string; modes?: string[] }> }>(`/cdn/${v}/data/fr_FR/summoner.json`);
    return {
      version: v,
      spells: Object.values(j.data)
        .filter((s) => !s.modes || s.modes.includes("CLASSIC"))
        .map((s) => ({ id: s.id, name: s.name, cooldown: s.cooldownBurn })),
    };
  });

/** Normalise un nom de champion (« Kai'Sa », « kaisa », « MonkeyKing »/« Wukong ») pour comparer. */
export const normChamp = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Retrouve un champion par identifiant interne, nom affiché ou numéro. */
export function findChampion(list: DdChampion[], q: string | number): DdChampion | undefined {
  const s = String(q);
  const n = normChamp(s);
  return list.find((c) => c.key === s || normChamp(c.id) === n || normChamp(c.name) === n);
}

/** Texte des descriptions Data Dragon (balises de mise en forme) → texte lisible. */
export function ddText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Objet « fini » (légendaire ou bottes évoluées) : sert à identifier un build, en ignorant composants et consommables. */
export function isFinishedItem(it: DdItem | undefined) {
  if (!it || !it.gold.purchasable) return false;
  if (it.tags.includes("Consumable") || it.tags.includes("Trinket")) return false;
  if (it.tags.includes("Boots")) return (it.depth ?? 1) >= 2 && !(it.into?.length);
  return !(it.into?.length) && it.gold.total >= 2000;
}

export const img = {
  champion: (v: string, file: string) => `${CDN}/cdn/${v}/img/champion/${file}`,
  passive: (v: string, file: string) => `${CDN}/cdn/${v}/img/passive/${file}`,
  spell: (v: string, file: string) => `${CDN}/cdn/${v}/img/spell/${file}`,
  splash: (id: string, num = 0) => `${CDN}/cdn/img/champion/splash/${id}_${num}.jpg`,
  /** Même illustration, cadrée sur le champion (1280×720). */
  centered: (id: string, num = 0) => `${CDN}/cdn/img/champion/centered/${id}_${num}.jpg`,
  loading: (id: string, num = 0) => `${CDN}/cdn/img/champion/loading/${id}_${num}.jpg`,
  item: (v: string, id: string | number) => `${CDN}/cdn/${v}/img/item/${id}.png`,
  rune: (icon: string) => `${CDN}/cdn/img/${icon}`,
};

export type ChampionIconInfo = { file: string; name: string };
export type ChampionIcons = { version: string | null; find: (name: string) => ChampionIconInfo | null };

/** Icônes des champions pour l'affichage (listes de parties) : jamais bloquant, repli sur les initiales hors ligne. */
export async function championIcons(): Promise<ChampionIcons> {
  try {
    const [version, list] = await Promise.all([ddVersion(), ddChampions()]);
    const map = new Map<string, ChampionIconInfo>();
    for (const c of list) {
      const info = { file: c.image.full, name: c.name };
      map.set(normChamp(c.id), info);
      map.set(normChamp(c.name), info);
      map.set(c.key, info);
    }
    return { version, find: (name) => map.get(normChamp(name)) ?? map.get(name) ?? null };
  } catch {
    return { version: null, find: () => null };
  }
}
