// Défis ciblés (fonctions pures, testées) : choix du défi à partir des faiblesses mesurées sur les dernières parties,
// mesure d'une partie, verdict. Les cibles sont atteignables : un pas au-delà de la moyenne actuelle, pas un idéal.
export type ChallengeKind = "deaths_max" | "cs_per_min" | "vision_per_min" | "cs_at_10";

export type GameMeasure = { deaths: number | null; cs: number | null; durationSec: number; vision: number | null; csAt10: number | null; role: string | null };

export const CHALLENGE_INFO: Record<ChallengeKind, { label: (t: number) => string; unit: string; higherIsBetter: boolean; tip: string }> = {
  deaths_max: { label: (t) => `${t} morts maximum`, unit: "morts", higherIsBetter: false, tip: "Avant chaque action risquée : où est le jungler adverse ? Sans réponse, recule d'un pas." },
  cs_per_min: { label: (t) => `${fr(t)} sbires par minute`, unit: "CS/min", higherIsBetter: true, tip: "Ne quitte la voie qu'après avoir poussé ta vague, et reviens chercher les vagues sur les côtés." },
  vision_per_min: { label: (t) => `${fr(t)} de score de vision par minute`, unit: "vision/min", higherIsBetter: true, tip: "Achète une balise de contrôle à chaque retour et utilise ton trinket dès qu'il est rechargé." },
  cs_at_10: { label: (t) => `${t} sbires à 10 minutes`, unit: "CS à 10 min", higherIsBetter: true, tip: "Les 10 premières minutes : chaque dernier coup compte plus qu'un échange inutile." },
};

const fr = (n: number) => String(n).replace(".", ",");
const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const SUPPORT = "UTILITY";

/** Valeur d'une partie pour un type de défi (null si non mesurable). */
export function measure(kind: ChallengeKind, g: GameMeasure): number | null {
  const min = g.durationSec / 60;
  if (min < 10) return null; // partie écourtée : ne compte pas
  switch (kind) {
    case "deaths_max": return g.deaths;
    case "cs_per_min": return g.cs != null ? Math.round((g.cs / min) * 10) / 10 : null;
    case "vision_per_min": return g.vision != null ? Math.round((g.vision / min) * 100) / 100 : null;
    case "cs_at_10": return g.csAt10;
  }
}

export const isMet = (kind: ChallengeKind, value: number, target: number) => (CHALLENGE_INFO[kind].higherIsBetter ? value >= target : value <= target);

/**
 * Défi proposé : la faiblesse la plus marquée par rapport à des repères simples (au moins 3 parties mesurées).
 * Repères : morts ≤ 5, sbires/min ≥ 7 (hors soutien), vision/min ≥ 1,2 (soutien) ou 0,7, sbires à 10 min ≥ 70.
 */
export function proposeChallenge(games: GameMeasure[]): { kind: ChallengeKind; target: number; reason: string } | null {
  const recent = games.filter((g) => g.durationSec >= 600).slice(0, 10);
  if (recent.length < 3) return null;
  const support = recent.filter((g) => g.role === SUPPORT).length > recent.length / 2;
  const cands: { kind: ChallengeKind; gap: number; target: number; reason: string }[] = [];
  const deaths = avg(recent.map((g) => g.deaths).filter((x): x is number => x != null));
  if (deaths != null && deaths > 5) cands.push({ kind: "deaths_max", gap: (deaths - 5) / 5, target: Math.max(3, Math.floor(deaths - 1)), reason: `${fr(Math.round(deaths * 10) / 10)} morts par partie en moyenne sur tes ${recent.length} dernières parties.` });
  if (!support) {
    const cs = avg(recent.map((g) => measure("cs_per_min", g)).filter((x): x is number => x != null));
    if (cs != null && cs < 7) cands.push({ kind: "cs_per_min", gap: (7 - cs) / 7, target: Math.min(8, Math.round((cs + 0.7) * 2) / 2), reason: `${fr(Math.round(cs * 10) / 10)} sbires par minute en moyenne.` });
    const c10 = avg(recent.map((g) => g.csAt10).filter((x): x is number => x != null));
    if (c10 != null && c10 < 70) cands.push({ kind: "cs_at_10", gap: (70 - c10) / 70, target: Math.min(80, Math.round((c10 + 8) / 5) * 5), reason: `${Math.round(c10)} sbires à 10 minutes en moyenne.` });
  }
  const visRef = support ? 1.2 : 0.7;
  const vis = avg(recent.map((g) => measure("vision_per_min", g)).filter((x): x is number => x != null));
  if (vis != null && vis < visRef) cands.push({ kind: "vision_per_min", gap: (visRef - vis) / visRef, target: Math.round(Math.min(visRef, vis + 0.25) * 10) / 10, reason: `${fr(Math.round(vis * 100) / 100)} de score de vision par minute en moyenne.` });
  const best = cands.sort((a, b) => b.gap - a.gap)[0];
  return best ? { kind: best.kind, target: best.target, reason: best.reason } : null;
}

export type ChallengeResult = { matchId: string; value: number; met: boolean };

/** Verdict : réussi si l'objectif est atteint dans au moins 2 parties sur 3 (majorité). */
export function verdictOf(results: ChallengeResult[], games: number): "ACTIVE" | "SUCCEEDED" | "FAILED" {
  const met = results.filter((r) => r.met).length;
  const needed = Math.floor(games / 2) + 1;
  if (met >= needed) return "SUCCEEDED";
  if (results.length - met > games - needed) return "FAILED";
  return results.length >= games ? (met >= needed ? "SUCCEEDED" : "FAILED") : "ACTIVE";
}
