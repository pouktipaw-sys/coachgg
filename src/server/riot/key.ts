// Clé Riot collée sur le site (page « Clé Riot ») : gardée en base, prioritaire sur RIOT_API_KEY.
// La clé de développement Riot expire toutes les 24 h : la changer ici évite de toucher au serveur.
import { setRiotKeyOverride } from "@/lib/env";
import { prisma } from "@/server/db";

let ensured = false;
async function ensureTable() {
  if (ensured) return;
  await prisma.$executeRawUnsafe(
    'CREATE TABLE IF NOT EXISTS "AppSecret" ("name" TEXT PRIMARY KEY, "value" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)',
  );
  ensured = true;
}

let lastLoad = 0;
/** Recharge la clé enregistrée (au plus toutes les 30 s). Sans effet si la base ne répond pas. */
export async function loadRiotKey(force = false) {
  if (!force && Date.now() - lastLoad < 30_000) return;
  lastLoad = Date.now();
  try {
    await ensureTable();
    const rows = await prisma.$queryRawUnsafe<{ value: string; updatedAt: Date }[]>(
      'SELECT "value", "updatedAt" FROM "AppSecret" WHERE "name" = $1',
      "riot_api_key",
    );
    setRiotKeyOverride(rows[0]?.value ?? null);
    return rows[0]?.updatedAt ?? null;
  } catch {
    return null;
  }
}

export async function riotKeyUpdatedAt(): Promise<Date | null> {
  try {
    await ensureTable();
    const rows = await prisma.$queryRawUnsafe<{ updatedAt: Date }[]>('SELECT "updatedAt" FROM "AppSecret" WHERE "name" = $1', "riot_api_key");
    return rows[0]?.updatedAt ?? null;
  } catch {
    return null;
  }
}

export type KeyCheck = "ok" | "invalid" | "unreachable";

/** Vérifie la clé auprès de Riot (compte public quelconque). */
export async function checkRiotKey(key: string, fetcher: typeof fetch = fetch): Promise<KeyCheck> {
  try {
    const res = await fetcher("https://europe.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Agurin/EUW", {
      headers: { "X-Riot-Token": key },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 403) return "invalid";
    return res.ok || res.status === 404 || res.status === 429 ? "ok" : "unreachable";
  } catch {
    return "unreachable";
  }
}

export async function saveRiotKey(key: string) {
  const value = key.trim();
  await ensureTable();
  await prisma.$executeRawUnsafe(
    'INSERT INTO "AppSecret" ("name", "value", "updatedAt") VALUES ($1, $2, CURRENT_TIMESTAMP) ON CONFLICT ("name") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = CURRENT_TIMESTAMP',
    "riot_api_key",
    value,
  );
  setRiotKeyOverride(value);
  lastLoad = Date.now();
}

/** Qui peut changer la clé : un administrateur, ou n'importe quel compte sur le site de test (aperçu Vercel protégé). */
export function canEditRiotKey(user: { role: string }) {
  return user.role === "ADMIN" || process.env.VERCEL_ENV === "preview";
}
