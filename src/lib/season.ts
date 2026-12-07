// Saison classée : semaines de la saison (parties, victoires, LP gagnés ou perdus, habitudes) et comparaison entre la
// meilleure et la pire semaine, pour voir ce qui a changé quand tu as monté ou descendu. Fonctions pures, testées.
import { ladderPoints } from "./riot/ladder";

export type SeasonGame = { date: Date; win: boolean; champion: string; role: string | null; deaths: number | null; csMin: number | null; score: number | null };
export type Snap = { at: Date; tier: string; division: string; lp: number };

/** Début de la saison en cours : 8 janvier (premier patch de l'année), ou l'an dernier si on est avant. */
export function seasonStart(now = new Date()) {
  const y = now.getUTCFullYear();
  const start = new Date(Date.UTC(y, 0, 8));
  return now >= start ? start : new Date(Date.UTC(y - 1, 0, 8));
}

/** Lundi 00:00 UTC de la semaine d'une date. */
export function weekOf(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x;
}

const avg = (v: (number | null)[]) => {
  const n = v.filter((x): x is number => x != null);
  return n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 10) / 10 : null;
};

export type Week = {
  start: Date;
  games: number;
  wins: number;
  winrate: number;
  lpDelta: number | null; // points de classement gagnés (relevés de rang), toutes divisions confondues
  topChampions: { name: string; games: number }[];
  mainRole: string | null;
  mainRoleShare: number;
  champions: number; // nombre de champions différents
  championNames: string[];
  deaths: number | null;
  csMin: number | null;
  score: number | null;
};

/** Points de classement à une date : dernier relevé avant, sinon null. */
function ladderAt(snaps: Snap[], at: Date) {
  let v: number | null = null;
  for (const s of snaps) if (s.at <= at) v = ladderPoints(s.tier, s.division, s.lp);
  return v;
}

export function seasonWeeks(games: SeasonGame[], snaps: Snap[], now = new Date()): Week[] {
  const start = seasonStart(now);
  const by = new Map<number, SeasonGame[]>();
  for (const g of games) if (g.date >= start) by.set(weekOf(g.date).getTime(), [...(by.get(weekOf(g.date).getTime()) ?? []), g]);
  const sorted = [...snaps].sort((a, b) => a.at.getTime() - b.at.getTime());
  return [...by.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, list]) => {
      const ws = new Date(t);
      const we = new Date(t + 7 * 86400_000);
      const before = ladderAt(sorted, ws);
      const after = ladderAt(sorted, we);
      const champs = new Map<string, number>();
      const roles = new Map<string, number>();
      for (const g of list) {
        champs.set(g.champion, (champs.get(g.champion) ?? 0) + 1);
        if (g.role) roles.set(g.role, (roles.get(g.role) ?? 0) + 1);
      }
      const topRole = [...roles.entries()].sort((a, b) => b[1] - a[1])[0];
      const wins = list.filter((g) => g.win).length;
      return {
        start: ws,
        games: list.length,
        wins,
        winrate: Math.round((wins / list.length) * 100),
        lpDelta: before != null && after != null && after !== before ? after - before : before != null && after != null ? 0 : null,
        topChampions: [...champs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => ({ name, games: n })),
        mainRole: topRole?.[0] ?? null,
        mainRoleShare: topRole ? Math.round((topRole[1] / list.length) * 100) : 0,
        champions: champs.size,
        championNames: [...champs.keys()],
        deaths: avg(list.map((g) => g.deaths)),
        csMin: avg(list.map((g) => g.csMin)),
        score: avg(list.map((g) => g.score)),
      };
    });
}

const fr = (n: number) => String(n).replace(".", ",");
const ROLE_FR: Record<string, string> = { TOP: "en haut", JUNGLE: "en jungle", MIDDLE: "au milieu", BOTTOM: "en tireur", UTILITY: "en soutien" };

/**
 * Meilleure et pire semaine (au moins `minGames` parties ; LP si connus, sinon taux de victoire) et ce qui les distingue.
 * Constats factuels uniquement : un changement simultané n'est pas forcément la cause.
 */
export function compareWeeks(weeks: Week[], minGames = 4) {
  const ok = weeks.filter((w) => w.games >= minGames);
  if (ok.length < 2) return null;
  const key = (w: Week) => (ok.every((x) => x.lpDelta != null) ? w.lpDelta! : w.winrate);
  const best = [...ok].sort((a, b) => key(b) - key(a))[0]!;
  const worst = [...ok].sort((a, b) => key(a) - key(b))[0]!;
  if (best === worst || key(best) === key(worst)) return null;
  const changes: string[] = [];
  if (best.mainRole !== worst.mainRole && best.mainRole && worst.mainRole) changes.push(`Rôle : surtout ${ROLE_FR[best.mainRole] ?? best.mainRole} quand ça montait, ${ROLE_FR[worst.mainRole] ?? worst.mainRole} quand ça descendait.`);
  else if (Math.abs(best.mainRoleShare - worst.mainRoleShare) >= 25) changes.push(`Régularité au rôle principal : ${best.mainRoleShare} % des parties (bonne semaine) contre ${worst.mainRoleShare} % (mauvaise).`);
  if (best.champions + 2 <= worst.champions) changes.push(`Vivier plus resserré : ${best.champions} champion${best.champions > 1 ? "s" : ""} joué${best.champions > 1 ? "s" : ""} la bonne semaine contre ${worst.champions} la mauvaise.`);
  const bestTop = best.topChampions[0]?.name;
  if (bestTop && !worst.championNames.includes(bestTop)) changes.push(`${bestTop}, ton champion de la bonne semaine, est absent de la mauvaise.`);
  if (best.deaths != null && worst.deaths != null && worst.deaths - best.deaths >= 1) changes.push(`Morts : ${fr(best.deaths)} par partie contre ${fr(worst.deaths)}.`);
  if (best.csMin != null && worst.csMin != null && best.csMin - worst.csMin >= 0.5) changes.push(`Farm : ${fr(best.csMin)} sbires/min contre ${fr(worst.csMin)}.`);
  if (worst.games >= best.games * 2) changes.push(`Volume : ${worst.games} parties la mauvaise semaine contre ${best.games} — les longues séries fatiguent.`);
  return { best, worst, changes };
}
