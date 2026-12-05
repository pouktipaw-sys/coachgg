// Score de décision et « rejoue ta mort autrement » : chaque mort est notée sur 10 d'après les faits mesurés
// (timeline Riot), et rejouée sur la minimap avec l'alternative : reculer au moment de la décision.
// Fonctions pures, testées.
import { type CompactTimeline, type DeathFacts, type Pos, deathFacts, myDeaths, positionAt } from "@/lib/riot/timelineFacts";

export type DecisionFactor = { label: string; points: number };
export type DecisionScore = { score: number; verdict: "bonne" | "discutable" | "erreur"; factors: DecisionFactor[] };

/** Note /10 d'une décision qui a mené à une mort : on part de 6 et on applique les facteurs mesurés. */
export function decisionScore(f: DeathFacts): DecisionScore {
  const factors: DecisionFactor[] = [];
  const add = (cond: boolean, label: string, points: number) => cond && factors.push({ label, points });
  const levelGap = f.levels.enemies != null ? f.levels.enemies - f.levels.me : 0;
  add(f.alliesNear.length === 0 && f.enemiesInvolved >= 2, `Seul contre ${f.enemiesInvolved}`, -3);
  add(f.alliesNear.length > 0 && f.enemiesInvolved > f.alliesNear.length + 1, "En infériorité numérique", -2);
  add(levelGap >= 2, `${Math.round(levelGap)} niveaux de retard`, -1.5);
  add(f.enemyHalf && f.wardsLast3min === 0, "Moitié adverse sans balise", -1.5);
  add(f.decision.basis === "already_close", "Ennemi à portée depuis plus de 10 s", -1);
  add(f.unspentGold != null && f.unspentGold >= 1500, "Trop d'or non dépensé (retour à la base raté)", -1);
  add(!!f.objectiveLost, "Objectif perdu juste après", -1.5);
  add(f.deathTimerSec >= 35, "Mort longue en fin de partie", -1);
  add(f.tradedBack, "Échange : ton tueur meurt aussi", 2.5);
  add(f.alliesNear.length >= f.enemiesInvolved && f.enemiesInvolved >= 2, "Combat à nombre égal, alliés présents", 1.5);
  add(f.objectivesUp.some((o) => o.inSec <= 0) && f.alliesNear.length >= 2, "Combat autour d'un objectif disponible", 1);
  const score = Math.max(0, Math.min(10, Math.round((6 + factors.reduce((s, x) => s + x.points, 0)) * 10) / 10));
  return { score, verdict: score >= 6.5 ? "bonne" : score >= 4 ? "discutable" : "erreur", factors };
}

export type ReplayTrack = { label: string; side: "me" | "enemy" | "ally"; points: Pos[] };
export type DeathReplay = {
  t: number;
  decisionT: number;
  deathPos: Pos;
  safePoint: Pos;
  times: number[];
  tracks: ReplayTrack[];
  /** Ton trajet alternatif : de ta position à l'instant de la décision vers le point sûr, à la même vitesse de jeu. */
  alternative: Pos[];
  score: DecisionScore;
  killer: string | null;
};

const STEP_MS = 500;

/** Données d'animation d'une mort : 6 s avant la décision jusqu'à la mort, toutes les 0,5 s. */
export function deathReplay(ct: CompactTimeline, puuid: string, death: CompactTimeline["kills"][number]): DeathReplay | null {
  const me = ct.participants.find((p) => p.puuid === puuid);
  if (!me) return null;
  const f = deathFacts(ct, puuid, death);
  const from = Math.max(0, f.decision.t - 6000);
  const times: number[] = [];
  for (let t = from; t <= death.t; t += STEP_MS) times.push(t);
  if (times.at(-1) !== death.t) times.push(death.t);
  const enemyPids = [death.killer, ...death.assists].filter((pid) => pid > 0 && ct.participants.find((p) => p.pid === pid)?.teamId !== me.teamId);
  const track = (pid: number, side: ReplayTrack["side"]): ReplayTrack | null => {
    const pts = times.map((t) => positionAt(ct, pid, t));
    if (pts.some((p) => !p)) return null;
    return { label: ct.participants.find((p) => p.pid === pid)?.champion ?? "?", side, points: pts as Pos[] };
  };
  const allies = ct.participants.filter((p) => p.teamId === me.teamId && p.pid !== me.pid && f.alliesNear.some((a) => a.champion === p.champion));
  const tracks = [track(me.pid, "me"), ...enemyPids.map((pid) => track(pid, "enemy")), ...allies.map((a) => track(a.pid, "ally"))].filter((x): x is ReplayTrack => !!x);
  const mine = tracks.find((t) => t.side === "me");
  if (!mine) return null;
  // Alternative : à partir de l'instant de la décision, recul en ligne droite vers le point sûr (vitesse ~350 unités/s).
  const k0 = Math.max(0, times.findIndex((t) => t >= f.decision.t));
  const start = mine.points[k0]!;
  const alternative = times.map((t, k) => {
    if (k <= k0) return mine.points[k]!;
    const dx = f.safePoint.x - start.x;
    const dy = f.safePoint.y - start.y;
    const len = Math.hypot(dx, dy) || 1;
    const moved = Math.min(len, ((t - times[k0]!) / 1000) * 350);
    return { x: start.x + (dx / len) * moved, y: start.y + (dy / len) * moved };
  });
  return { t: death.t, decisionT: f.decision.t, deathPos: death.pos, safePoint: f.safePoint, times, tracks, alternative, score: decisionScore(f), killer: f.killer };
}

/** Toutes les morts d'un joueur dans une partie, avec leur score de décision et leur rejeu. */
export function matchDecisions(ct: CompactTimeline, puuid: string) {
  const replays = myDeaths(ct, puuid).map((d) => deathReplay(ct, puuid, d)).filter((r): r is DeathReplay => !!r);
  const avg = replays.length ? Math.round((replays.reduce((s, r) => s + r.score.score, 0) / replays.length) * 10) / 10 : null;
  return { average: avg, deaths: replays };
}
