// Analyse de l'adversaire de voie (écran de chargement) : ses habitudes sur ses dernières parties publiques,
// puis un plan de jeu en 3 phrases. Fonctions pures, testées ; données publiques de Riot (MATCH-V5).

export type ScoutRow = {
  win: boolean;
  championName: string;
  role: string | null;
  kills: number;
  deaths: number;
  assists: number;
  cs: number | null;
  durationSec: number;
  firstBlood: boolean;
  soloKills: number | null;
  at: Date;
};

export type Scouting = {
  games: number;
  mainRole: string | null;
  winrate: number | null;
  onChampion: { champion: string; games: number; winrate: number | null };
  kda: number | null;
  deathsAvg: number | null;
  csMin: number | null;
  firstBloodRate: number | null;
  soloKillsAvg: number | null;
  streak: { kind: "win" | "loss"; count: number } | null;
  traits: string[];
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const fr = (x: number) => String(r1(x)).replace(".", ",");

export function scoutPlayer(rowsIn: ScoutRow[], champion: string): Scouting {
  const rows = [...rowsIn].sort((a, b) => b.at.getTime() - a.at.getTime());
  const n = rows.length;
  const roles = new Map<string, number>();
  for (const r of rows) if (r.role) roles.set(r.role, (roles.get(r.role) ?? 0) + 1);
  const mainRole = [...roles.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const onChamp = rows.filter((r) => r.championName.toLowerCase() === champion.toLowerCase());
  const sum = (f: (r: ScoutRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const deaths = sum((r) => r.deaths);
  const csRows = rows.filter((r) => r.cs != null && r.durationSec > 0);
  const soloRows = rows.filter((r) => r.soloKills != null);
  let streak: Scouting["streak"] = null;
  if (n) {
    let c = 0;
    for (const r of rows) {
      if (r.win !== rows[0]!.win) break;
      c++;
    }
    if (c >= 2) streak = { kind: rows[0]!.win ? "win" : "loss", count: c };
  }
  const s: Scouting = {
    games: n,
    mainRole,
    winrate: n ? Math.round((rows.filter((r) => r.win).length / n) * 100) : null,
    onChampion: { champion, games: onChamp.length, winrate: onChamp.length ? Math.round((onChamp.filter((r) => r.win).length / onChamp.length) * 100) : null },
    kda: n ? r1((sum((r) => r.kills) + sum((r) => r.assists)) / Math.max(1, deaths)) : null,
    deathsAvg: n ? r1(deaths / n) : null,
    csMin: csRows.length ? r1(csRows.reduce((a, r) => a + r.cs! / (r.durationSec / 60), 0) / csRows.length) : null,
    firstBloodRate: n ? Math.round((rows.filter((r) => r.firstBlood).length / n) * 100) : null,
    soloKillsAvg: soloRows.length ? r1(soloRows.reduce((a, r) => a + r.soloKills!, 0) / soloRows.length) : null,
    streak,
    traits: [],
  };
  s.traits = traitsOf(s);
  return s;
}

/** Habitudes lisibles (seulement quand l'échantillon le permet). */
export function traitsOf(s: Scouting): string[] {
  const t: string[] = [];
  if (s.games < 3) return t;
  if (s.onChampion.games === 0) t.push(`Peu d'expérience récente sur ${s.onChampion.champion} (aucune de ses ${s.games} dernières parties).`);
  else if (s.onChampion.games >= Math.max(4, s.games / 2)) t.push(`Spécialiste : ${s.onChampion.games} de ses ${s.games} dernières parties sur ${s.onChampion.champion}${s.onChampion.winrate != null ? ` (${s.onChampion.winrate} % de victoires)` : ""}.`);
  if ((s.firstBloodRate ?? 0) >= 30) t.push(`Agressif tôt : participe au premier sang dans ${s.firstBloodRate} % de ses parties.`);
  if ((s.soloKillsAvg ?? 0) >= 2) t.push(`Cherche le duel : ${fr(s.soloKillsAvg!)} éliminations en solo par partie.`);
  if ((s.deathsAvg ?? 0) >= 7) t.push(`Prend des risques : ${fr(s.deathsAvg!)} morts par partie en moyenne.`);
  else if ((s.deathsAvg ?? 99) <= 3.5) t.push(`Joue prudent : seulement ${fr(s.deathsAvg!)} morts par partie.`);
  if (s.csMin != null && s.csMin < 5.5 && s.mainRole !== "UTILITY" && s.mainRole !== "JUNGLE") t.push(`Farme peu : ${fr(s.csMin)} sbires par minute.`);
  if (s.streak?.kind === "loss" && s.streak.count >= 3) t.push(`Sur une série de ${s.streak.count} défaites : il peut être tendu.`);
  if (s.streak?.kind === "win" && s.streak.count >= 3) t.push(`Sur une série de ${s.streak.count} victoires : en confiance.`);
  return t;
}

/** Plan de jeu en 3 phrases : début de partie, ce qu'il faut exploiter, ce qu'il faut éviter. */
export function gamePlan(me: { champion: string }, opp: (Scouting & { champion: string }) | null): string[] {
  if (!opp || opp.games < 3) return [`Joue ton début de partie habituel sur ${me.champion} : vision avant 2:30, pas de mort avant 10 minutes.`, "Garde un œil sur la minimap avant chaque échange.", "Prépare le premier dragon avec ton jungler."];
  const plan: string[] = [];
  if ((opp.firstBloodRate ?? 0) >= 30 || (opp.soloKillsAvg ?? 0) >= 2) plan.push(`${opp.champion} attaque tôt : joue les niveaux 1 à 3 en sécurité, sous tes sbires, et pose une balise avant 3:00.`);
  else plan.push(`${opp.champion} joue plutôt passif tôt : prends l'avantage aux sbires et pousse ta vague pour arriver le premier aux escarmouches.`);
  if (opp.onChampion.games === 0) plan.push(`Il a peu joué ${opp.champion} récemment : force des échanges courts au niveau 2, il connaît moins ses limites.`);
  else if ((opp.deathsAvg ?? 0) >= 7) plan.push(`Il meurt souvent (${fr(opp.deathsAvg!)} par partie) : appelle ton jungler dès qu'il avance trop.`);
  else if (opp.csMin != null && opp.csMin < 5.5) plan.push("Il farme peu : un avantage aux sbires suffit à prendre de l'avance, sans risque.");
  else plan.push(`Il est solide sur ${opp.champion} : joue pour ton équipe, rejoins les combats d'objectifs plutôt que forcer le duel.`);
  if (opp.streak?.kind === "loss" && opp.streak.count >= 3) plan.push("Il enchaîne les défaites : un bon début de partie peut le faire craquer, reste calme et constant.");
  else plan.push("Après ta première base, joue autour du dragon ou du héraut avec ton jungler.");
  return plan.slice(0, 3);
}
