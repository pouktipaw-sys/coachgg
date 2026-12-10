// « Wrapped » : le bilan de l'année d'un joueur, calculé uniquement sur ses vraies parties importées.
// Fonctions pures (testées) : la page n'affiche que ce qui est mesuré, et masque un écran sans données suffisantes.
import { matchDecisions } from "@/lib/decisions";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";

export type WrappedGame = {
  matchId: string;
  date: Date;
  win: boolean;
  champion: string;
  role: string | null;
  durationSec: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number | null;
  vision: number | null;
  /** Note CoachGG /10 de la partie (null si non notée). */
  score: number | null;
  /** Composantes de la note (clé → note /10), pour l'objectif de l'année suivante. */
  components: Record<string, number>;
  allies: string[];
  puuid: string | null;
  timeline: CompactTimeline | null;
};

export type PlayerType = { key: string; name: string; line: string };
export type Wrapped = {
  year: number;
  games: number;
  hours: number;
  wins: number;
  winrate: number;
  bestStreak: number;
  topMonth: { month: number; games: number } | null;
  champions: { name: string; games: number; wins: number; kda: number }[];
  bestGame: { matchId: string; champion: string; kda: string; score: number | null; date: Date } | null;
  worstDeath: { matchId: string; champion: string; at: string; killer: string | null; score: number; fix: string | null } | null;
  duo: { name: string; games: number; wins: number } | null;
  type: PlayerType;
  focus: string | null;
};

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const monthName = (m: number) => MONTHS[m] ?? "";
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const kdaOf = (k: number, d: number, a: number) => (k + a) / Math.max(1, d);

/** Profil de joueur d'après les moyennes de l'année (règles simples, seuils de la littérature des coachs). */
export function playerType(g: WrappedGame[]): PlayerType {
  const n = Math.max(1, g.length);
  const avg = (f: (x: WrappedGame) => number) => g.reduce((s, x) => s + f(x), 0) / n;
  const minutes = (x: WrappedGame) => Math.max(1, x.durationSec / 60);
  const withVision = g.filter((x) => x.vision != null);
  const withCs = g.filter((x) => x.cs != null && x.role !== "UTILITY" && x.role !== "JUNGLE");
  const visionMin = withVision.length ? withVision.reduce((s, x) => s + x.vision! / minutes(x), 0) / withVision.length : 0;
  const csMin = withCs.length ? withCs.reduce((s, x) => s + x.cs! / minutes(x), 0) / withCs.length : 0;
  const k = avg((x) => x.kills), d = avg((x) => x.deaths), a = avg((x) => x.assists);
  const f1 = (x: number) => x.toFixed(1).replace(".", ",");
  if (visionMin >= 1.6) return { key: "vision", name: "Le roi de la vision", line: `${f1(visionMin)} de score de vision par minute : la carte s'éclaire quand tu passes.` };
  if (k >= 7.5) return { key: "carry", name: "Le carry", line: `${f1(k)} éliminations par partie : c'est toi qui finis le travail.` };
  if (csMin >= 7.5) return { key: "farm", name: "Le farmeur", line: `${f1(csMin)} sbires par minute : chaque pièce d'or compte.` };
  if (a >= 10) return { key: "team", name: "Le joueur d'équipe", line: `${f1(a)} assistances par partie : tu es dans tous les bons coups.` };
  if (d <= 4 && g.length >= 5) return { key: "safe", name: "L'intouchable", line: `${f1(d)} morts par partie : ils ont du mal à t'attraper.` };
  if (d >= 7) return { key: "fearless", name: "Le sans-peur", line: `${f1(d)} morts par partie : tu tentes tout. 2027 sera l'année du sang-froid.` };
  return { key: "balanced", name: "Le polyvalent", line: `${f1(k)} / ${f1(d)} / ${f1(a)} en moyenne : un peu de tout, bien dosé.` };
}

const FOCUS: Record<string, string> = {
  resources: "Mieux farmer : vise +1 sbire par minute, c'est environ 1 000 or de plus par partie.",
  participation: "Être là au bon moment : rejoins plus souvent les combats de ton équipe.",
  damage: "Peser plus dans les combats : plus de dégâts sur les champions adverses.",
  risk: "Mourir moins : avant d'avancer, compte les ennemis visibles sur la minimap.",
  vision: "Plus de vision : une balise de contrôle à chaque retour, et ta balise posée avant d'entrer en zone sombre.",
  objectives: "Jouer les objectifs : sois là une minute avant chaque dragon et Nashor.",
};

/** Bilan de l'année à partir des parties de cette année (ordre indifférent). */
export function computeWrapped(year: number, all: WrappedGame[]): Wrapped | null {
  const g = all.filter((x) => x.date.getFullYear() === year).sort((a, b) => a.date.getTime() - b.date.getTime());
  if (!g.length) return null;
  const wins = g.filter((x) => x.win).length;
  let streak = 0, best = 0;
  for (const x of g) { streak = x.win ? streak + 1 : 0; best = Math.max(best, streak); }
  const byMonth = new Map<number, number>();
  for (const x of g) byMonth.set(x.date.getMonth(), (byMonth.get(x.date.getMonth()) ?? 0) + 1);
  const topMonthEntry = [...byMonth.entries()].sort((a, b) => b[1] - a[1])[0];

  const champs = new Map<string, WrappedGame[]>();
  for (const x of g) champs.set(x.champion, [...(champs.get(x.champion) ?? []), x]);
  const champions = [...champs.entries()]
    .map(([name, l]) => ({ name, games: l.length, wins: l.filter((x) => x.win).length, kda: Math.round((l.reduce((s, x) => s + kdaOf(x.kills, x.deaths, x.assists), 0) / l.length) * 10) / 10 }))
    .sort((a, b) => b.games - a.games || b.wins - a.wins)
    .slice(0, 3);

  // Meilleure partie : la meilleure note CoachGG, sinon le meilleur KDA parmi les victoires.
  const scored = g.filter((x) => x.score != null);
  const bestG = scored.length
    ? [...scored].sort((a, b) => b.score! - a.score! || kdaOf(b.kills, b.deaths, b.assists) - kdaOf(a.kills, a.deaths, a.assists))[0]!
    : [...g].sort((a, b) => Number(b.win) - Number(a.win) || kdaOf(b.kills, b.deaths, b.assists) - kdaOf(a.kills, a.deaths, a.assists))[0]!;

  // Pire mort : la décision la moins bien notée parmi les parties dont la timeline est connue.
  let worst: Wrapped["worstDeath"] = null;
  for (const x of g) {
    if (!x.timeline || !x.puuid) continue;
    for (const d of matchDecisions(x.timeline, x.puuid).deaths) {
      if (!worst || d.score.score < worst.score)
        worst = { matchId: x.matchId, champion: x.champion, at: mmss(d.t), killer: d.killer, score: d.score.score, fix: d.options[0]?.title ?? null };
    }
  }

  // Duo : l'allié avec qui tu as le plus joué (3 parties minimum).
  const mates = new Map<string, { games: number; wins: number }>();
  for (const x of g) for (const m of new Set(x.allies)) {
    const v = mates.get(m) ?? { games: 0, wins: 0 };
    v.games++; if (x.win) v.wins++;
    mates.set(m, v);
  }
  const duoE = [...mates.entries()].filter(([, v]) => v.games >= 3).sort((a, b) => b[1].games - a[1].games || b[1].wins - a[1].wins)[0];

  // Objectif de l'an prochain : la composante de la note la plus faible en moyenne (au moins 5 parties notées).
  const comp = new Map<string, number[]>();
  for (const x of g) for (const [k, v] of Object.entries(x.components)) comp.set(k, [...(comp.get(k) ?? []), v]);
  const weakest = [...comp.entries()].filter(([k, v]) => v.length >= 5 && FOCUS[k]).map(([k, v]) => ({ k, avg: v.reduce((s, y) => s + y, 0) / v.length })).sort((a, b) => a.avg - b.avg)[0];

  return {
    year,
    games: g.length,
    hours: Math.round(g.reduce((s, x) => s + x.durationSec, 0) / 3600),
    wins,
    winrate: Math.round((wins / g.length) * 100),
    bestStreak: best,
    topMonth: topMonthEntry ? { month: topMonthEntry[0], games: topMonthEntry[1] } : null,
    champions,
    bestGame: { matchId: bestG.matchId, champion: bestG.champion, kda: `${bestG.kills}/${bestG.deaths}/${bestG.assists}`, score: bestG.score, date: bestG.date },
    worstDeath: worst,
    duo: duoE ? { name: duoE[0], games: duoE[1].games, wins: duoE[1].wins } : null,
    type: playerType(g),
    focus: weakest ? FOCUS[weakest.k]! : null,
  };
}
