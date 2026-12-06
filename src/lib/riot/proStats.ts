// Statistiques « compétitives » mesurées sur la timeline compacte (fonctions pures, testées) :
// • phase de voie : or, sbires, expérience à une minute donnée et écart avec l'adversaire direct ;
// • habitudes d'un jungler : camp de départ, côté, premier gank (heure, voie, issue), positions des premières minutes ;
// • agrégats d'une série de parties.
// Les positions de la timeline sont relevées une fois par minute : les habitudes sont des tendances, pas un traçage exact.
import type { CompactTimeline, Pos } from "./timelineFacts";

export const LANE_MINUTES = [5, 10, 15, 20] as const;
export type LaneMinute = (typeof LANE_MINUTES)[number];

export type LaneSnapshot = { minute: number; gold: number; cs: number; xp: number | null; goldDiff: number | null; csDiff: number | null; xpDiff: number | null };

const frameAt = (ct: CompactTimeline, minute: number) => ct.frames.find((f) => Math.abs(f.t - minute * 60_000) <= 30_000);

/** Or, sbires, expérience d'un joueur à `minute`, et écarts avec l'adversaire de même rôle. null si la partie est plus courte. */
export function laneSnapshot(ct: CompactTimeline, pid: number, minute: number): LaneSnapshot | null {
  const f = frameAt(ct, minute);
  const me = ct.participants.find((p) => p.pid === pid);
  if (!f || !me) return null;
  const k = String(pid);
  if (f.gold[k] == null) return null;
  const opp = me.role ? ct.participants.find((p) => p.teamId !== me.teamId && p.role === me.role) : undefined;
  const o = opp ? String(opp.pid) : null;
  const diff = (r?: Record<string, number>) => (o && r?.[k] != null && r?.[o] != null ? r[k]! - r[o]! : null);
  return { minute, gold: f.gold[k]!, cs: f.cs?.[k] ?? 0, xp: f.xp?.[k] ?? null, goldDiff: diff(f.gold), csDiff: diff(f.cs), xpDiff: diff(f.xp) };
}

// ───────────── Carte ─────────────

export type Lane = "TOP" | "MID" | "BOT" | "JUNGLE";

/** Zone de la Faille : voie du haut (bord gauche et haut), du bas (bord droit et bas), du milieu (diagonale), sinon jungle/rivière (bases comprises). */
export function laneOf(p: Pos): Lane {
  if ((p.x < 4300 && p.y < 4300) || (p.x > 10600 && p.y > 10600)) return "JUNGLE"; // bases : ni voie ni jungle utile
  // Bandes étroites : les camps proches des voies (gromp, raptors, krugs) restent de la jungle.
  if (p.x < 1900 || p.y > 13000) return "TOP";
  if (p.x > 12900 || p.y < 1900) return "BOT";
  if (Math.abs(p.x - p.y) < 1000 && p.x > 3500 && p.x < 11400) return "MID";
  return "JUNGLE";
}

/**
 * Camp de départ d'après la position à 1 min 30 environ (relevé de la 2e minute) :
 * côté « haut » de la carte si y > x (au-dessus de la diagonale bas-gauche → haut-droite).
 * Équipe bleue : buff bleu en haut, buff rouge en bas ; équipe rouge : l'inverse.
 */
export function startCamp(teamId: number, p: Pos): { side: "TOP" | "BOT"; buff: "BLUE" | "RED" } {
  const side = p.y > p.x ? "TOP" : "BOT";
  const buff = teamId === 100 ? (side === "TOP" ? "BLUE" : "RED") : side === "TOP" ? "RED" : "BLUE";
  return { side, buff };
}

export type JungleGame = {
  start: { side: "TOP" | "BOT"; buff: "BLUE" | "RED" } | null;
  firstGank: { t: number; lane: Exclude<Lane, "JUNGLE">; outcome: "KILL" | "DEATH" } | null;
  firstLaneVisit: { t: number; lane: Exclude<Lane, "JUNGLE"> } | null;
  path: Pos[]; // positions minute 1 à 8 (carte de chaleur)
  win: boolean | null;
  champion: string;
  teamId: number;
};

/** Habitudes d'un jungler sur une partie. */
export function jungleGame(ct: CompactTimeline, pid: number, win: boolean | null = null): JungleGame {
  const me = ct.participants.find((p) => p.pid === pid)!;
  const k = String(pid);
  const posAt = (min: number) => frameAt(ct, min)?.pos[k] ?? null;
  const p2 = posAt(2) ?? posAt(1);
  const start = p2 ? startCamp(me.teamId, p2) : null;
  // Premier gank : premier kill avant 10 min, en voie, où le jungler est tueur, assistant ou victime.
  let firstGank: JungleGame["firstGank"] = null;
  for (const kill of [...ct.kills].sort((a, b) => a.t - b.t)) {
    if (kill.t > 10 * 60_000) break;
    const involved = kill.killer === pid || kill.assists.includes(pid) || kill.victim === pid;
    const lane = laneOf(kill.pos);
    if (!involved || lane === "JUNGLE") continue;
    firstGank = { t: kill.t, lane, outcome: kill.victim === pid ? "DEATH" : "KILL" };
    break;
  }
  // Première visite d'une voie (relevés minute 3 à 9) : présence même sans kill.
  let firstLaneVisit: JungleGame["firstLaneVisit"] = null;
  for (let m = 3; m <= 9; m++) {
    const p = posAt(m);
    if (!p) continue;
    const lane = laneOf(p);
    if (lane !== "JUNGLE") {
      firstLaneVisit = { t: m * 60_000, lane };
      break;
    }
  }
  const path = [1, 2, 3, 4, 5, 6, 7, 8].map(posAt).filter((p): p is Pos => !!p);
  return { start, firstGank, firstLaneVisit, path, win, champion: me.champion, teamId: me.teamId };
}

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

export type JungleProfile = {
  games: number;
  startBuff: { BLUE: number; RED: number };
  startSide: { TOP: number; BOT: number };
  gankLane: { TOP: number; MID: number; BOT: number };
  gankGames: number;
  avgFirstGankSec: number | null;
  gankSuccess: number | null; // % de premiers ganks gagnés (kill plutôt que mort)
  visitLane: { TOP: number; MID: number; BOT: number };
  heat: Pos[]; // toutes les positions minute 1 à 8, ramenées du point de vue de l'équipe bleue
  summary: string[];
};

/** Pour comparer les parties jouées des deux côtés, on ramène les positions du côté rouge en symétrie (point de vue bleu). */
export const toBlueSide = (p: Pos, teamId: number): Pos => (teamId === 200 ? { x: 14870 - p.x, y: 14980 - p.y } : p);
const LANE_FR = { TOP: "le haut", MID: "le milieu", BOT: "le bas" } as const;

export function jungleProfile(games: JungleGame[]): JungleProfile {
  const n = games.length;
  const starts = games.filter((g) => g.start);
  const ganks = games.filter((g) => g.firstGank);
  const visits = games.filter((g) => g.firstLaneVisit);
  const count = <T extends string>(list: T[], keys: readonly T[]) => Object.fromEntries(keys.map((k) => [k, pct(list.filter((x) => x === k).length, list.length)])) as Record<T, number>;
  const startBuff = count(starts.map((g) => g.start!.buff), ["BLUE", "RED"] as const);
  const startSide = count(starts.map((g) => g.start!.side), ["TOP", "BOT"] as const);
  const gankLane = count(ganks.map((g) => g.firstGank!.lane), ["TOP", "MID", "BOT"] as const);
  const visitLane = count(visits.map((g) => g.firstLaneVisit!.lane), ["TOP", "MID", "BOT"] as const);
  const avgFirstGankSec = ganks.length ? Math.round(ganks.reduce((a, g) => a + g.firstGank!.t, 0) / ganks.length / 1000) : null;
  const gankSuccess = ganks.length ? pct(ganks.filter((g) => g.firstGank!.outcome === "KILL").length, ganks.length) : null;
  const top = <T extends string>(r: Record<T, number>) => (Object.entries(r) as [T, number][]).sort((a, b) => b[1] - a[1])[0]!;
  const summary: string[] = [];
  if (starts.length) {
    const [buff, v] = top(startBuff);
    summary.push(`Commence ${buff === "BLUE" ? "au buff bleu" : "au buff rouge"} dans ${v} % des parties (${starts.length} analysées).`);
  }
  if (ganks.length) {
    const [lane, v] = top(gankLane);
    const mm = Math.floor(avgFirstGankSec! / 60);
    const ss = String(avgFirstGankSec! % 60).padStart(2, "0");
    summary.push(`Premier gank vers ${mm}:${ss} en moyenne, ${v} % du temps sur ${LANE_FR[lane]} ; ${gankSuccess} % réussis.`);
  } else if (n) summary.push("Aucun kill en voie avant 10 min dans les parties analysées : jungler plutôt farmeur.");
  if (visits.length) {
    const [lane, v] = top(visitLane);
    summary.push(`Première apparition en voie : ${LANE_FR[lane]} (${v} %).`);
  }
  return { games: n, startBuff, startSide, gankLane, gankGames: ganks.length, avgFirstGankSec, gankSuccess, visitLane, heat: games.flatMap((g) => g.path.map((p) => toBlueSide(p, g.teamId))), summary };
}

// ───────────── Comparaison avec le haut niveau ─────────────

export type LaneAverage = { minute: number; games: number; gold: number; cs: number; xp: number | null; goldDiff: number | null; csDiff: number | null; xpDiff: number | null };

export function averageSnapshots(snaps: LaneSnapshot[], minute: number): LaneAverage | null {
  const s = snaps.filter((x) => x.minute === minute);
  if (!s.length) return null;
  const avg = (f: (x: LaneSnapshot) => number | null) => {
    const v = s.map(f).filter((x): x is number => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  return { minute, games: s.length, gold: avg((x) => x.gold)!, cs: avg((x) => x.cs)!, xp: avg((x) => x.xp), goldDiff: avg((x) => x.goldDiff), csDiff: avg((x) => x.csDiff), xpDiff: avg((x) => x.xpDiff) };
}

/**
 * Moment où l'avance se perd : premier intervalle où l'écart d'or avec l'adversaire (toi) décroche de plus de
 * `threshold` par rapport à la référence haut niveau, comparé à l'intervalle précédent. null si rien de net.
 */
export function leadLossWindow(mine: (LaneAverage | null)[], ref: (LaneAverage | null)[], threshold = 250): { from: number; to: number; drop: number } | null {
  let prevGap: number | null = 0;
  let prevMinute = 0;
  for (let i = 0; i < mine.length; i++) {
    const m = mine[i];
    const r = ref[i];
    if (!m || m.goldDiff == null) continue;
    const gap = m.goldDiff - (r?.goldDiff ?? 0); // écart « toi vs haut niveau » sur l'avance d'or
    if (prevGap != null && prevGap - gap > threshold) return { from: prevMinute, to: m.minute, drop: Math.round(prevGap - gap) };
    prevGap = gap;
    prevMinute = m.minute;
  }
  return null;
}

// ───────────── Scrims ─────────────

export type ScrimStats = { durationMin?: number; kills?: number; deaths?: number; firstBlood?: boolean; firstTower?: boolean; firstDragon?: boolean; dragons?: number; oppDragons?: number; barons?: number; heralds?: number; grubs?: number; towers?: number; oppTowers?: number };
export type ScrimRow = { side: string; result: string; ourPicks: string[]; theirPicks: string[]; ourBans: string[]; theirBans: string[]; stats: ScrimStats; opponent: string };

export function scrimSummary(rows: ScrimRow[]) {
  const n = rows.length;
  const wins = rows.filter((r) => r.result === "WIN").length;
  const side = (s: string) => {
    const l = rows.filter((r) => r.side === s);
    return { games: l.length, wins: l.filter((r) => r.result === "WIN").length, winrate: l.length ? pct(l.filter((r) => r.result === "WIN").length, l.length) : null };
  };
  const rate = (f: (s: ScrimStats) => boolean | undefined) => {
    const l = rows.filter((r) => f(r.stats) != null);
    return l.length ? { pct: pct(l.filter((r) => f(r.stats)).length, l.length), winWhen: (() => { const w = l.filter((r) => f(r.stats)); return w.length ? pct(w.filter((r) => r.result === "WIN").length, w.length) : null; })() } : null;
  };
  const avg = (f: (s: ScrimStats) => number | undefined) => {
    const v = rows.map((r) => f(r.stats)).filter((x): x is number => typeof x === "number");
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  };
  const champCount = (pick: (r: ScrimRow) => string[], withResult = true) => {
    const m = new Map<string, { games: number; wins: number }>();
    for (const r of rows) for (const c of pick(r).filter(Boolean)) {
      const s = m.get(c) ?? { games: 0, wins: 0 };
      s.games++;
      if (withResult && r.result === "WIN") s.wins++;
      m.set(c, s);
    }
    return [...m.entries()].map(([champion, s]) => ({ champion, ...s, winrate: pct(s.wins, s.games) })).sort((a, b) => b.games - a.games || b.winrate - a.winrate);
  };
  const opponents = new Map<string, { games: number; wins: number }>();
  for (const r of rows) {
    const s = opponents.get(r.opponent) ?? { games: 0, wins: 0 };
    s.games++;
    if (r.result === "WIN") s.wins++;
    opponents.set(r.opponent, s);
  }
  return {
    games: n,
    wins,
    winrate: n ? pct(wins, n) : null,
    blue: side("BLUE"),
    red: side("RED"),
    firstBlood: rate((s) => s.firstBlood),
    firstTower: rate((s) => s.firstTower),
    firstDragon: rate((s) => s.firstDragon),
    avgDragons: avg((s) => s.dragons),
    avgBarons: avg((s) => s.barons),
    avgTowers: avg((s) => s.towers),
    avgDuration: avg((s) => s.durationMin),
    ourPicks: champCount((r) => r.ourPicks),
    theirPicks: champCount((r) => r.theirPicks, false),
    bansAgainstUs: champCount((r) => r.theirBans, false),
    opponents: [...opponents.entries()].map(([name, s]) => ({ name, ...s, winrate: pct(s.wins, s.games) })).sort((a, b) => b.games - a.games),
  };
}
