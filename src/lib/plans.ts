// Offres et limites d'utilisation. Aucun paiement intégré : l'offre PREMIUM est attribuée par un administrateur
// (ex. testeurs, membres d'une équipe partenaire). Un prestataire de paiement pourra plus tard simplement définir
// l'offre et sa date de fin — après accord de Riot Games sur la monétisation (politique des développeurs).
export type Plan = "FREE" | "PREMIUM";

const num = (name: string, def: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 && process.env[name] !== "" && process.env[name] != null ? v : def;
};

export type Limits = { aiMonthlyUsd: number | null; storageBytes: number; scoutReportsPerHour: number };

/** Limites de chaque offre (réglables par variables d'environnement). null = illimité. */
export function planLimits(plan: Plan): Limits {
  const freeAi = num("COACH_MONTHLY_BUDGET_USD", 0);
  const freeStorage = num("USER_STORAGE_QUOTA_BYTES", 20 * 1024 ** 3);
  if (plan === "PREMIUM")
    return {
      aiMonthlyUsd: num("PREMIUM_COACH_MONTHLY_BUDGET_USD", freeAi ? freeAi * 5 : 0) || null,
      storageBytes: num("PREMIUM_STORAGE_QUOTA_BYTES", freeStorage * 5),
      scoutReportsPerHour: num("PREMIUM_SCOUT_REPORTS_PER_HOUR", 40),
    };
  return { aiMonthlyUsd: freeAi || null, storageBytes: freeStorage, scoutReportsPerHour: num("SCOUT_REPORTS_PER_HOUR", 10) };
}

/** Offre en vigueur (une offre PREMIUM expirée redevient FREE). */
export function effectivePlan(u: { plan?: string | null; planUntil?: Date | null } | null, now = new Date()): Plan {
  if (u?.plan === "PREMIUM" && (!u.planUntil || u.planUntil > now)) return "PREMIUM";
  return "FREE";
}

export const PLAN_LABELS: Record<Plan, string> = { FREE: "Gratuite", PREMIUM: "Premium" };
