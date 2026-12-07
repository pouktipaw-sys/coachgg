// Entraînement : exercices personnalisés vérifiés automatiquement, défis de la semaine, détection du tilt,
// niveaux de progression, duel entre amis. Fonctions pures, testées ; le serveur leur passe les parties réelles.
import type { CompactTimeline } from "@/lib/riot/timelineFacts";

/** Faits mesurés sur UNE partie, du point de vue d'un joueur (null = donnée indisponible). */
export type MatchFacts = {
  at: Date;
  win: boolean;
  role: string | null;
  durationMin: number;
  deaths: number;
  deathsBefore10: number | null;
  csAt10: number | null;
  csPerMin: number | null;
  firstWardSec: number | null;
  wardsBefore10: number | null;
  controlWards: number | null;
  visionPerMin: number | null;
  score: number | null; // note CoachGG /10
};

export function matchFacts(input: {
  at: Date;
  win: boolean;
  role: string | null;
  durationSec: number;
  puuid: string | null;
  timeline: CompactTimeline | null;
  stats: { deaths: number; creepScore: number | null; visionScore: number | null; controlWardsBought: number | null } | null;
  score: number | null;
}): MatchFacts {
  const min = Math.max(1, input.durationSec / 60);
  const tl = input.timeline;
  const pid = tl && input.puuid ? tl.participants.find((p) => p.puuid === input.puuid)?.pid ?? null : null;
  const f10 = tl?.frames.find((f) => f.t >= 600_000 && f.t < 660_000) ?? null;
  const myWards = tl && pid ? tl.wards.filter((w) => w.pid === pid) : null;
  return {
    at: input.at,
    win: input.win,
    role: input.role,
    durationMin: Math.round(min),
    deaths: input.stats?.deaths ?? 0,
    deathsBefore10: tl && pid ? tl.kills.filter((k) => k.victim === pid && k.t < 600_000).length : null,
    csAt10: f10 && pid && f10.cs?.[String(pid)] != null ? f10.cs[String(pid)]! : null,
    csPerMin: input.stats?.creepScore != null ? Math.round((input.stats.creepScore / min) * 10) / 10 : null,
    firstWardSec: myWards ? (myWards.length ? Math.round(myWards[0]!.t / 1000) : null) : null,
    wardsBefore10: myWards ? myWards.filter((w) => w.t < 600_000).length : null,
    controlWards: input.stats?.controlWardsBought ?? null,
    visionPerMin: input.stats?.visionScore != null ? Math.round((input.stats.visionScore / min) * 100) / 100 : null,
    score: input.score,
  };
}

// ───────────────────────── Exercices ─────────────────────────

export type Exercise = {
  id: string;
  title: string;
  why: string;
  /** null = ne s'applique pas à cette partie (donnée absente, rôle non concerné). */
  check: (f: MatchFacts) => boolean | null;
  /** Écart à la cible sur les parties récentes (0 = rien à travailler, plus c'est grand plus c'est prioritaire). */
  gap: (fs: MatchFacts[]) => number;
};

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const isSupport = (f: MatchFacts) => f.role === "UTILITY" || f.role === "SUPPORT";
const isJungle = (f: MatchFacts) => f.role === "JUNGLE";
const csTarget10 = (f: MatchFacts) => (isJungle(f) ? 55 : 70);

export const EXERCISES: Exercise[] = [
  {
    id: "no-early-death",
    title: "0 mort avant 10 minutes",
    why: "Une mort en début de partie coûte la vague, l'expérience et souvent un objectif.",
    check: (f) => (f.deathsBefore10 == null ? null : f.deathsBefore10 === 0),
    gap: (fs) => avg(fs.map((f) => f.deathsBefore10)) ?? 0,
  },
  {
    id: "cs-at-10",
    title: "Au moins 70 sbires à 10 minutes (55 en jungle)",
    why: "Les sbires sont ta source d'or la plus sûre : 15 sbires = un gros composant d'objet.",
    check: (f) => (f.csAt10 == null || isSupport(f) ? null : f.csAt10 >= csTarget10(f)),
    gap: (fs) => {
      const g = fs.filter((f) => !isSupport(f) && f.csAt10 != null).map((f) => Math.max(0, csTarget10(f) - f.csAt10!) / 10);
      return g.length ? g.reduce((a, b) => a + b, 0) / g.length : 0;
    },
  },
  {
    id: "first-ward",
    title: "Première balise posée avant 2:30",
    why: "Depuis le patch 26.01, les camps apparaissent à 0:55 : le premier passage du jungler adverse arrive entre 1:45 et 2:45. La balise doit être là avant.",
    check: (f) => (f.wardsBefore10 == null ? null : f.firstWardSec != null && f.firstWardSec <= 150),
    gap: (fs) => {
      const g = fs.filter((f) => f.wardsBefore10 != null).map((f) => (f.firstWardSec == null ? 2 : Math.max(0, f.firstWardSec - 150) / 60));
      return g.length ? g.reduce((a, b) => a + b, 0) / g.length : 0;
    },
  },
  {
    id: "control-ward",
    title: "Acheter au moins 2 balises de contrôle",
    why: "Une balise de contrôle (75 PO) révèle et bloque la vision adverse autour des objectifs.",
    check: (f) => (f.controlWards == null ? null : f.controlWards >= 2),
    gap: (fs) => Math.max(0, 2 - (avg(fs.map((f) => f.controlWards)) ?? 2)),
  },
  {
    id: "few-deaths",
    title: "5 morts maximum sur la partie",
    why: "Chaque mort donne de l'or à l'adversaire et te retire de la carte.",
    check: (f) => f.deaths <= 5,
    gap: (fs) => Math.max(0, ((avg(fs.map((f) => f.deaths)) ?? 0) - 5) / 2),
  },
  {
    id: "vision",
    title: "Score de vision ≥ 1 par minute (1,5 en support)",
    why: "La vision gagne les combats avant qu'ils commencent.",
    check: (f) => (f.visionPerMin == null ? null : f.visionPerMin >= (isSupport(f) ? 1.5 : 1)),
    gap: (fs) => {
      const g = fs.filter((f) => f.visionPerMin != null).map((f) => Math.max(0, (isSupport(f) ? 1.5 : 1) - f.visionPerMin!) * 2);
      return g.length ? g.reduce((a, b) => a + b, 0) / g.length : 0;
    },
  },
];

/** Les 3 exercices les plus utiles d'après les parties récentes (au moins 3 parties). */
export function pickExercises(recent: MatchFacts[], take = 3): Exercise[] {
  if (recent.length < 3) return [];
  return EXERCISES.map((e) => ({ e, gap: e.gap(recent) }))
    .filter((x) => x.gap > 0.15)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, take)
    .map((x) => x.e);
}

export const SUCCESSES_TO_COMPLETE = 3;

export type ExerciseProgress = { id: string; title: string; why: string; attempts: number; successes: number; done: boolean; last: (boolean | null)[] };

export function exerciseProgress(ex: Exercise[], since: MatchFacts[]): ExerciseProgress[] {
  return ex.map((e) => {
    const results = since.map((f) => e.check(f));
    const tried = results.filter((r): r is boolean => r != null);
    const successes = tried.filter(Boolean).length;
    return { id: e.id, title: e.title, why: e.why, attempts: tried.length, successes, done: successes >= SUCCESSES_TO_COMPLETE, last: results.slice(-5) };
  });
}

/** Début de la semaine (lundi 00:00 UTC). */
export function weekStart(now: Date) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d;
}

/**
 * Défis de la semaine : exercices choisis sur les 20 parties AVANT lundi (ils ne changent pas pendant la semaine),
 * vérifiés sur les parties jouées depuis lundi.
 */
export function weeklyPlan(all: MatchFacts[], now: Date) {
  const start = weekStart(now);
  const before = all.filter((f) => f.at < start).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 20);
  const since = all.filter((f) => f.at >= start).sort((a, b) => a.at.getTime() - b.at.getTime());
  // Pas assez d'historique avant lundi : on prend les parties les plus récentes.
  const basis = before.length >= 3 ? before : [...all].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 20);
  const ex = pickExercises(basis);
  return { weekStart: start, games: since.length, exercises: exerciseProgress(ex, since) };
}

// ───────────────────────── Tilt ─────────────────────────

export type TiltState = { level: "ok" | "attention" | "pause"; message: string; evidence: string[] } | null;

/**
 * Session = parties enchaînées (moins de 45 min entre deux) ; la dernière doit dater de moins de 2 h.
 * Attention : 2 défaites d'affilée avec une baisse nette. Pause : 3 défaites d'affilée ou plus.
 */
export function tiltCheck(games: MatchFacts[], now: Date): TiltState {
  const sorted = [...games].sort((a, b) => b.at.getTime() - a.at.getTime());
  if (!sorted.length || now.getTime() - sorted[0]!.at.getTime() > 2 * 3600_000) return null;
  const session: MatchFacts[] = [sorted[0]!];
  for (let i = 1; i < sorted.length; i++) {
    const gapMin = (sorted[i - 1]!.at.getTime() - (sorted[i]!.at.getTime() + sorted[i]!.durationMin * 60_000)) / 60_000;
    if (gapMin > 45) break;
    session.push(sorted[i]!);
  }
  let streak = 0;
  for (const g of session) {
    if (g.win) break;
    streak++;
  }
  const older = sorted.slice(session.length, session.length + 20);
  const base = avg(older.map((g) => g.score));
  const recentScore = avg(session.slice(0, Math.max(1, streak)).map((g) => g.score));
  const baseDeaths = avg(older.map((g) => g.deaths));
  const recentDeaths = avg(session.slice(0, Math.max(1, streak)).map((g) => g.deaths));
  const evidence: string[] = [];
  if (streak >= 2) evidence.push(`${streak} défaites d'affilée dans cette session`);
  if (base != null && recentScore != null && recentScore <= base - 1) evidence.push(`note moyenne ${fr(recentScore)}/10 contre ${fr(base)} d'habitude`);
  if (baseDeaths != null && recentDeaths != null && recentDeaths >= baseDeaths + 2) evidence.push(`${fr(recentDeaths)} morts par partie contre ${fr(baseDeaths)} d'habitude`);
  if (streak >= 3) return { level: "pause", message: "Fais une vraie pause (15 min, de l'eau, loin de l'écran) avant de relancer.", evidence };
  if (streak >= 2 && evidence.length >= 2) return { level: "attention", message: "Tes dernières parties baissent : relance seulement si tu es calme, sinon pause.", evidence };
  return { level: "ok", message: session.length >= 4 ? `${session.length} parties d'affilée : pense à t'aérer.` : "Session sous contrôle.", evidence };
}
const fr = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

// ───────────────────────── Niveaux ─────────────────────────

export const LEVEL_TITLES = ["Recrue", "Sbire", "Éclaireur", "Combattant", "Stratège", "Vétéran", "Capitaine", "Maître tacticien", "Légende", "Mythique"];

export function xpOf(input: { games: number; wins: number; exercisesDone: number; goalsAchieved: number; quizCorrect?: number }) {
  return input.games * 10 + input.wins * 5 + input.exercisesDone * 40 + input.goalsAchieved * 60 + (input.quizCorrect ?? 0) * 2;
}

/** Niveau n à partir de 50·(n−1)² points : rapide au début, plus long ensuite. */
export function levelOf(xp: number) {
  const level = Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
  const cur = 50 * (level - 1) ** 2;
  const next = 50 * level ** 2;
  return { level, title: LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.floor((level - 1) / 3))]!, xp, into: xp - cur, needed: next - cur };
}

// ───────────────────────── Duel entre amis ─────────────────────────

/** Progression de la semaine : note moyenne depuis lundi moins la note moyenne des 4 semaines précédentes (≥ 2 parties). */
export function weeklyImprovement(games: MatchFacts[], now: Date) {
  const start = weekStart(now);
  const before = new Date(start.getTime() - 28 * 86400_000);
  const week = games.filter((g) => g.at >= start && g.score != null);
  const ref = games.filter((g) => g.at < start && g.at >= before && g.score != null);
  const w = avg(week.map((g) => g.score));
  const r = avg(ref.map((g) => g.score));
  if (week.length < 2 || w == null || r == null) return { games: week.length, delta: null as number | null, weekAvg: w };
  return { games: week.length, delta: Math.round((w - r) * 10) / 10, weekAvg: Math.round(w * 10) / 10 };
}
