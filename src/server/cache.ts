// Cache mémoire (par processus) à durée de vie courte : évite de refaire les mêmes appels coûteux (API Riot,
// calculs lourds) à chaque visite. Les appels simultanés pour la même clé sont regroupés en un seul.
// Taille bornée : les entrées les plus anciennes sont retirées au-delà de MAX_ENTRIES.
const MAX_ENTRIES = 5000;
const store = new Map<string, { at: number; ttl: number; value: Promise<unknown> }>();

export async function memo<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as Promise<T>;
  const value = load().catch((e) => {
    store.delete(key); // une erreur n'est jamais mise en cache
    throw e;
  });
  store.delete(key);
  store.set(key, { at: Date.now(), ttl: ttlMs, value });
  if (store.size > MAX_ENTRIES) for (const k of store.keys()) {
    store.delete(k);
    if (store.size <= MAX_ENTRIES) break;
  }
  return value;
}

/** Oublie les entrées dont la clé commence par ce préfixe (ex. après une modification). */
export function forget(prefix: string) {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}

export const cacheSize = () => store.size;
