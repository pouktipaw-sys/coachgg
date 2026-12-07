// Limiteur de débit. Deux stockages :
// • « postgres » (par défaut en production) : partagé entre toutes les instances du site et le worker. Fenêtre
//   glissante approchée par deux compteurs (fenêtre en cours + précédente pondérée), une seule requête SQL par appel.
// • « memory » (développement, tests, ou RATE_LIMIT_STORE=memory) : fenêtre glissante exacte, propre au processus.
// Si la base est injoignable, on retombe sur la mémoire (mieux qu'aucune limite, sans bloquer le site).
import { prisma } from "./db";

const buckets = new Map<string, number[]>();

/** Fenêtre glissante exacte en mémoire. */
export function memoryRateLimit(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) {
    buckets.set(key, arr);
    return false;
  }
  arr.push(now);
  buckets.set(key, arr);
  return true;
}

/**
 * Estimation de la fenêtre glissante à partir des compteurs de la fenêtre fixe en cours et de la précédente :
 * précédente × (part de la fenêtre précédente encore couverte) + en cours. `current` inclut la requête du moment.
 */
export function slidingEstimate(prev: number, current: number, now: number, windowMs: number): number {
  const elapsed = (now % windowMs) / windowMs;
  return prev * (1 - elapsed) + current;
}

export function rateLimitStore(env: Record<string, string | undefined> = process.env): "postgres" | "memory" {
  const v = env.RATE_LIMIT_STORE?.trim().toLowerCase();
  if (v === "postgres" || v === "memory") return v;
  return env.NODE_ENV === "production" ? "postgres" : "memory";
}

let lastCleanup = 0;
async function postgresRateLimit(key: string, max: number, windowMs: number, now = Date.now()): Promise<boolean> {
  const start = new Date(now - (now % windowMs));
  const prevStart = new Date(start.getTime() - windowMs);
  const rows = await prisma.$queryRaw<{ cur: number; prev: number }[]>`
    WITH cur AS (
      INSERT INTO "RateLimitHit" ("key", "windowStart", "count") VALUES (${key}, ${start}, 1)
      ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimitHit"."count" + 1
      RETURNING "count"
    )
    SELECT (SELECT "count" FROM cur)::int AS cur,
           COALESCE((SELECT "count" FROM "RateLimitHit" WHERE "key" = ${key} AND "windowStart" = ${prevStart}), 0)::int AS prev`;
  const r = rows[0] ?? { cur: 1, prev: 0 };
  // Ménage : au plus une fois par minute et par processus, les fenêtres de plus d'un jour.
  if (now - lastCleanup > 60_000) {
    lastCleanup = now;
    prisma.$executeRaw`DELETE FROM "RateLimitHit" WHERE "windowStart" < ${new Date(now - 86_400_000)}`.catch(() => {});
  }
  // La requête refusée est comptée aussi : un client qui insiste reste bloqué jusqu'à ce qu'il ralentisse.
  return slidingEstimate(r.prev, r.cur, now, windowMs) <= max;
}

/** Vrai si l'action est permise (et la compte) ; faux au-delà de `max` actions sur `windowMs`. */
export async function rateLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  if (process.env.DISABLE_RATE_LIMIT === "1") return true;
  if (rateLimitStore() === "postgres") {
    try {
      return await postgresRateLimit(key, max, windowMs);
    } catch {
      /* base injoignable : limite locale */
    }
  }
  return memoryRateLimit(key, max, windowMs);
}

export function resetRateLimits() {
  buckets.clear();
}

export const __test = { postgresRateLimit };
