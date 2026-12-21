// Score de décision et « rejoue ta mort autrement » : chaque mort est notée sur 10 d'après les faits mesurés
// (timeline Riot), et rejouée sur la minimap avec l'alternative : reculer au moment de la décision.
// Fonctions pures, testées.
import { type CompactTimeline, type DeathFacts, type Pos, FOUNTAIN, deathFacts, dist, isDeadAt, myDeaths, positionAt } from "@/lib/riot/timelineFacts";
import type { MoveKey } from "@/lib/coaching/moves";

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
  /** Plusieurs façons de rejouer la scène, la plus sûre d'abord (chacune avec son trajet et son explication). */
  options: DeathOption[];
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
  const options = deathOptions(ct, me.pid, f, times, mine.points, tracks.filter((t) => t.side === "enemy"));
  return { t: death.t, decisionT: f.decision.t, deathPos: death.pos, safePoint: f.safePoint, times, tracks, alternative, options, score: decisionScore(f), killer: f.killer };
}

/** Toutes les morts d'un joueur dans une partie, avec leur score de décision et leur rejeu. */
export function matchDecisions(ct: CompactTimeline, puuid: string) {
  const replays = myDeaths(ct, puuid).map((d) => deathReplay(ct, puuid, d)).filter((r): r is DeathReplay => !!r);
  const avg = replays.length ? Math.round((replays.reduce((s, r) => s + r.score.score, 0) / replays.length) * 10) / 10 : null;
  return { average: avg, deaths: replays };
}

// ───────────── Plusieurs options pour rejouer la mort ─────────────

/** Tours de la Faille (positions standard, unités de jeu) : équipe → [nom, position], de l'extérieur vers la base. */
const TOWERS: Record<number, { name: string; pos: Pos }[]> = {
  100: [
    { name: "ta tour extérieure du haut", pos: { x: 981, y: 10441 } }, { name: "ta tour intérieure du haut", pos: { x: 1512, y: 6699 } }, { name: "ta tour d'inhibiteur du haut", pos: { x: 1169, y: 4287 } },
    { name: "ta tour extérieure du milieu", pos: { x: 5846, y: 6396 } }, { name: "ta tour intérieure du milieu", pos: { x: 5048, y: 4812 } }, { name: "ta tour d'inhibiteur du milieu", pos: { x: 3651, y: 3696 } },
    { name: "ta tour extérieure du bas", pos: { x: 10504, y: 1029 } }, { name: "ta tour intérieure du bas", pos: { x: 6919, y: 1483 } }, { name: "ta tour d'inhibiteur du bas", pos: { x: 4281, y: 1253 } },
  ],
  200: [
    { name: "ta tour extérieure du haut", pos: { x: 4318, y: 13875 } }, { name: "ta tour intérieure du haut", pos: { x: 7943, y: 13411 } }, { name: "ta tour d'inhibiteur du haut", pos: { x: 10481, y: 13650 } },
    { name: "ta tour extérieure du milieu", pos: { x: 8955, y: 8510 } }, { name: "ta tour intérieure du milieu", pos: { x: 9767, y: 10113 } }, { name: "ta tour d'inhibiteur du milieu", pos: { x: 11134, y: 11207 } },
    { name: "ta tour extérieure du bas", pos: { x: 13866, y: 4505 } }, { name: "ta tour intérieure du bas", pos: { x: 13327, y: 8226 } }, { name: "ta tour d'inhibiteur du bas", pos: { x: 13624, y: 10572 } },
  ],
};

const SPEED = 345; // unités/s : vitesse de déplacement moyenne d'un champion
const SAFE_GAP = 900; // au-delà, un ennemi ne peut plus t'atteindre sans saut ni Flash
const RECALL_MS = 8000;

export type DeathOption = {
  move: MoveKey;
  title: string;
  /** Résultat mesuré contre les trajets réels des ennemis : « safe » = jamais à portée. */
  outcome: "safe" | "risky";
  /** Distance minimale avec un ennemi après la décision, en unités (trajets réels des ennemis). */
  closest: number;
  path: Pos[];
  target: Pos;
  /** Ce qu'il fallait faire, étape par étape, avec les horaires de la partie. */
  steps: string[];
  why: string;
  risk: string;
};

const mm = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const n = (x: number) => Math.round(x).toLocaleString("fr-FR");

/** Trajet à vitesse normale vers une cible (fixe ou mobile), à partir de l'instant de décision ; pause éventuelle à l'arrivée. */
function walk(times: number[], k0: number, start: Pos, target: (k: number) => Pos, stopAt = 0): Pos[] {
  const out: Pos[] = [];
  let p = start;
  for (let k = 0; k < times.length; k++) {
    if (k <= k0) { out.push(start); continue; }
    const dt = (times[k]! - times[k - 1]!) / 1000;
    const tg = target(k);
    const d = Math.hypot(tg.x - p.x, tg.y - p.y);
    const step = Math.min(Math.max(0, d - stopAt), dt * SPEED);
    p = d > 0 ? { x: p.x + ((tg.x - p.x) / d) * step, y: p.y + ((tg.y - p.y) / d) * step } : p;
    out.push(p);
  }
  return out;
}

/**
 * Rejoue la mort de plusieurs façons (reculer sous une tour, se regrouper, rentrer acheter, baliser) et mesure
 * chacune contre les trajets RÉELS des ennemis impliqués : une option est « sûre » si aucun ennemi ne passe à moins de
 * 900 unités de toi. Limite assumée : les ennemis auraient pu te suivre autrement ; positions estimées entre deux minutes.
 */
export function deathOptions(ct: CompactTimeline, mePid: number, f: DeathFacts, times: number[], mine: Pos[], enemies: ReplayTrack[]): DeathOption[] {
  const me = ct.participants.find((p) => p.pid === mePid)!;
  const k0 = Math.max(0, times.findIndex((t) => t >= f.decision.t));
  const start = mine[k0] ?? f.pos;
  const fountain = FOUNTAIN[me.teamId] ?? FOUNTAIN[100]!;
  const enemyNames = enemies.map((e) => e.label);
  const who = enemyNames.length > 1 ? `${enemyNames.slice(0, -1).join(", ")} et ${enemyNames.at(-1)}` : enemyNames[0] ?? f.killer ?? "l'ennemi";
  const first = f.decision.enemy ?? enemyNames[0] ?? f.killer ?? "le premier ennemi";
  const seen = `${mm(f.decision.t)} : ${first} arrive${f.decision.distance ? ` à ${n(f.decision.distance)} unités de toi` : " près de toi"}${f.enemiesInvolved > 1 ? ` (${f.enemiesInvolved} ennemis viennent au total)` : ""}.`;
  const closest = (path: Pos[]) => {
    let best = Infinity;
    for (let k = k0 + 1; k < times.length; k++) for (const e of enemies) best = Math.min(best, dist(path[k]!, e.points[k]!));
    return Number.isFinite(best) ? Math.round(best) : 99_999;
  };
  const opts: (DeathOption & { prio: number })[] = [];

  // 1. Reculer sous la tour alliée la plus proche qui est plus près de ta base que toi.
  const homeD = dist(start, fountain);
  // Tours encore debout à l'instant de la décision (un bâtiment détruit porte sa position depuis la version 3).
  const lost = ct.objectives.filter((o) => o.kind === "TOWER" && o.team !== me.teamId && o.t <= f.decision.t && o.pos);
  const standing = (TOWERS[me.teamId] ?? []).filter((t) => !lost.some((o) => dist(o.pos!, t.pos) < 800));
  const tower = standing.filter((t) => dist(t.pos, fountain) < homeD).sort((a, b) => dist(a.pos, start) - dist(b.pos, start))[0];
  const towerPos = tower?.pos ?? fountain;
  const towerName = tower?.name ?? "ta base";
  {
    const path = walk(times, k0, start, () => towerPos, 350);
    const c = closest(path);
    const sec = Math.round(dist(start, towerPos) / SPEED);
    opts.push({
      move: "retreat", prio: 1, title: `Reculer sous ${towerName}`, outcome: c >= SAFE_GAP ? "safe" : "risky", closest: c, path, target: towerPos,
      steps: [
        seen,
        `Clic droit tout de suite derrière toi, vers ${towerName} (${n(dist(start, towerPos))} unités, environ ${sec} s de marche).`,
        `Ne te retourne pas pour un dernier coup : chaque seconde perdue rapproche ${first}.`,
        c >= SAFE_GAP ? `Au moment où ${who} arrive${enemyNames.length > 1 ? "nt" : ""} sur ta position, tu es déjà à ${n(c)} unités : hors de portée.` : `Même en reculant, ${first} passe à ${n(c)} unités de toi : garde Flash ou ton sort de fuite pour la fin du trajet.`,
      ],
      why: `Sous ta tour, chaque coup de tour sur un ennemi fait +50 % de dégâts au tir suivant : ${who} doi${enemyNames.length > 1 ? "vent" : "t"} plonger et perdre beaucoup de vie pour te tuer. ${f.alliesNear.length ? "" : "Aucun allié ne pouvait venir t'aider là où tu es mort. "}`.trim(),
      risk: "Tu perds la vague en cours et un peu d'expérience, mais une mort coûte bien plus (or donné, temps mort, pression).",
    });
  }

  // 2. Se regrouper avec l'allié vivant le plus proche au moment de la décision.
  const allies = ct.participants
    .filter((p) => p.teamId === me.teamId && p.pid !== mePid && !isDeadAt(ct, p.pid, f.decision.t))
    .map((p) => ({ p, at: positionAt(ct, p.pid, f.decision.t) }))
    .filter((x): x is { p: (typeof x)["p"]; at: Pos } => !!x.at)
    .sort((a, b) => dist(a.at, start) - dist(b.at, start));
  const mate = allies[0];
  if (mate && dist(mate.at, start) <= 8000) {
    const track = times.map((t) => positionAt(ct, mate.p.pid, t) ?? mate.at);
    const path = walk(times, k0, start, (k) => track[k]!, 300);
    const c = closest(path);
    const d0 = dist(mate.at, start);
    opts.push({
      move: "regroup", prio: f.objectiveLost ? 0 : 2, title: `Te regrouper avec ${mate.p.champion}`, outcome: c >= SAFE_GAP ? "safe" : "risky", closest: c, path, target: track.at(-1)!,
      steps: [
        seen,
        `${mate.p.champion} est à ${n(d0)} unités (environ ${Math.round(d0 / SPEED)} s) : marche vers ${mate.p.champion} plutôt que de rester seul${f.enemiesInvolved > 1 ? ` face à ${f.enemiesInvolved}` : ""}.`,
        `Ping « en route » pour que ${mate.p.champion} t'attende ou vienne vers toi.`,
        `Une fois à deux, ${f.enemiesInvolved > 2 ? "reculez ensemble : vous restez en infériorité" : "vous pouvez accepter le combat ou reculer ensemble"}.`,
      ],
      why: `À deux, ${first} ne peut plus te tuer seul${f.enemiesInvolved > 1 ? ` ; et ${f.enemiesInvolved} contre 2 coûte beaucoup moins cher que ${f.enemiesInvolved} contre 1` : ""}.${f.objectivesUp.length ? ` ${f.objectivesUp[0]!.label[0]!.toUpperCase()}${f.objectivesUp[0]!.label.slice(1)} ${f.objectivesUp[0]!.inSec <= 0 ? "était disponible" : `apparaissait dans ${f.objectivesUp[0]!.inSec} s`} : ton équipe avait besoin de toi vivant.` : ""}`,
      risk: `Si ${mate.p.champion} est loin ou occupé, tu traverses une zone sans vision : regarde la minimap avant de partir.`,
    });
  }

  // 3. Rentrer acheter : avec beaucoup d'or en poche, s'éloigner puis lancer le retour (8 s immobile).
  if (f.unspentGold != null && f.unspentGold >= 1100) {
    const away = { x: start.x + (fountain.x - start.x) * 0.25, y: start.y + (fountain.y - start.y) * 0.25 };
    const back = walk(times, k0, start, () => away);
    const c = closest(back);
    opts.push({
      move: "recall", prio: f.unspentGold >= 1500 ? 0 : 3, title: `Rentrer acheter (${n(f.unspentGold)} or en poche)`, outcome: c >= SAFE_GAP + 300 ? "safe" : "risky", closest: c, path: back, target: away,
      steps: [
        `Avant ${mm(f.decision.t)}, tu avais ${n(f.unspentGold)} or non dépensé.`,
        `Recule de ${n(dist(start, away))} unités vers ta base, dans un coin sans ennemi visible, puis lance le retour (touche B, ${RECALL_MS / 1000} s).`,
        `Achète ton prochain composant (${f.unspentGold >= 1300 ? "un gros composant" : "un composant"}) et reviens plus fort.`,
      ],
      why: `Te battre avec ${n(f.unspentGold)} or en poche, c'est jouer avec un objet de moins que ce que ta partie t'a donné.`,
      risk: "Rentrer fait perdre une vague ou deux : fais-le après avoir poussé ta vague si possible.",
    });
  }

  // 4. Baliser avant d'entrer dans la zone adverse.
  if (f.enemyHalf && f.wardsLast3min === 0) {
    const path = walk(times, k0, start, () => towerPos, 350);
    const c = closest(path);
    opts.push({
      move: "ward", prio: 2, title: "Baliser avant d'avancer", outcome: c >= SAFE_GAP ? "safe" : "risky", closest: c, path, target: towerPos,
      steps: [
        `Tu es entré dans la moitié adverse sans poser de balise dans les 3 minutes avant ${mm(f.t)}.`,
        `Pose ta balise devant toi, dans le buisson ou l'entrée de jungle par où ${first} est arrivé.`,
        `Tu vois ${first} arriver quelques secondes plus tôt : recule vers ${towerName} dès qu'il apparaît.`,
      ],
      why: `Sans vision, ${who} te voi${enemyNames.length > 1 ? "ent" : "t"} avant que tu les voies : c'est toi qui subis le combat.`,
      risk: "Une balise peut être détruite : achète aussi une balise de contrôle à chaque retour.",
    });
  }

  // 5. Jouer à l'opposé : quand 3 ennemis ou plus viennent sur toi, va prendre de l'avance sur la voie la plus éloignée.
  if (f.enemiesInvolved >= 3) {
    const lanes = [
      { name: "la voie du haut", pos: me.teamId === 100 ? { x: 1500, y: 11500 } : { x: 3500, y: 13500 } },
      { name: "la voie du milieu", pos: me.teamId === 100 ? { x: 6000, y: 6000 } : { x: 8800, y: 8800 } },
      { name: "la voie du bas", pos: me.teamId === 100 ? { x: 11500, y: 1500 } : { x: 13500, y: 3500 } },
    ];
    const lane = lanes.sort((a, b) => dist(b.pos, f.pos) - dist(a.pos, f.pos))[0]!;
    const path = walk(times, k0, start, () => lane.pos);
    const c = closest(path);
    opts.push({
      move: "opposite", prio: 1, title: `Jouer à l'opposé, sur ${lane.name}`, outcome: c >= SAFE_GAP ? "safe" : "risky", closest: c, path, target: lane.pos,
      steps: [
        seen,
        `${f.enemiesInvolved} ennemis sont de ton côté de la carte : ils ne peuvent pas être ailleurs en même temps.`,
        `Pars vers ${lane.name} (${n(dist(start, lane.pos))} unités) : pousse la vague, prends les sbires, et la tour si elle est faible.`,
        "Pingue à ton équipe de reculer pendant que tu prends l'avance de l'autre côté.",
      ],
      why: `À ${f.enemiesInvolved} contre toi, tu ne gagnes rien en restant. De l'autre côté de la carte, personne ne peut t'arrêter : c'est de l'or et une tour gratuits.`,
      risk: "Ton équipe doit reculer aussi, sinon elle se bat en infériorité sans toi.",
    });
  }

  // 6. Attendre l'équipe : un objectif approche et des alliés arrivent — tiens une position sûre au lieu d'avancer.
  if (f.objectiveLost && mate && f.alliesNear.length === 0) {
    const hold = { x: start.x + (fountain.x - start.x) * 0.15, y: start.y + (fountain.y - start.y) * 0.15 };
    const path = walk(times, k0, start, () => hold);
    const c = closest(path);
    const obj = f.objectiveLost.label;
    opts.push({
      move: "wait", prio: 1, title: `Attendre ton équipe avant ${obj}`, outcome: c >= SAFE_GAP ? "safe" : "risky", closest: c, path, target: hold,
      steps: [
        seen,
        `Recule de ${n(dist(start, hold))} unités et arrête-toi là, dans un endroit déjà balisé si possible.`,
        `Attends que ${mate.p.champion} et ton équipe arrivent avant de toucher à ${obj}.`,
        "Tous ensemble, prenez le combat ou l'objectif à nombre égal.",
      ],
      why: `Seul avant ${obj}, ta mort offre l'objectif à l'adversaire. Vivant et groupé, c'est vous qui choisissez le combat.`,
      risk: "L'adversaire peut commencer l'objectif pendant que tu attends : garde un œil dessus.",
    });
  }

  return opts
    // Pertinence d'abord (priorité selon la situation), une option risquée compte 1,5 rang de moins.
    .sort((a, b) => a.prio + (a.outcome === "risky" ? 1.5 : 0) - (b.prio + (b.outcome === "risky" ? 1.5 : 0)) || b.closest - a.closest)
    .slice(0, 3)
    .map(({ prio: _p, ...o }) => o);
}
