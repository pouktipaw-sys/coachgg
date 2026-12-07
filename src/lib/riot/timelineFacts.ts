// Faits mesurés à partir de la timeline MATCH-V5 (fonctions pures, testées).
// La timeline donne : positions de chaque joueur une fois par minute, chaque kill avec sa
// position exacte, le tueur et les assistants, les objectifs, les balises posées.
// Les positions entre deux minutes sont INTERPOLÉES : elles sont signalées comme estimées.

import { phaseOf } from "@/lib/coaching/bible";
import { choosePlays, playsAdvice, type Play } from "@/lib/coaching/plays";

export const MAP_SIZE = { x: 14870, y: 14980 }; // Faille de l'invocateur, unités de jeu
export type Pos = { x: number; y: number };
export const FOUNTAIN: Record<number, Pos> = { 100: { x: 400, y: 400 }, 200: { x: 14400, y: 14400 } };

/** v2 : sbires tués par minute (cs), achats d'objets (buys) et rôle de chaque joueur. */
export const COMPACT_VERSION = 2;
export type CompactTimeline = {
  v: 1 | 2;
  participants: { pid: number; puuid: string; teamId: number; champion: string; role?: string | null }[];
  frames: { t: number; pos: Record<string, Pos>; gold: Record<string, number>; level?: Record<string, number>; cur?: Record<string, number>; cs?: Record<string, number>; xp?: Record<string, number> }[];
  kills: { t: number; pos: Pos; killer: number; victim: number; assists: number[] }[];
  objectives: { t: number; kind: "DRAGON" | "BARON" | "HERALD" | "GRUBS" | "ATAKHAN" | "TOWER" | "INHIBITOR" | "OTHER"; team: number }[];
  wards: { t: number; pid: number }[];
  buys?: { t: number; pid: number }[];
};

type RawEvent = {
  type: string;
  timestamp: number;
  position?: Pos;
  killerId?: number;
  victimId?: number;
  assistingParticipantIds?: number[];
  monsterType?: string;
  buildingType?: string;
  teamId?: number;
  killerTeamId?: number;
  creatorId?: number;
  participantId?: number;
};
type RawTimeline = {
  metadata: { participants: string[] };
  info: { frames: { timestamp: number; events: RawEvent[]; participantFrames?: Record<string, { position?: Pos; totalGold?: number; level?: number; currentGold?: number; minionsKilled?: number; jungleMinionsKilled?: number; xp?: number }> }[] };
};

const MONSTERS: Record<string, CompactTimeline["objectives"][number]["kind"]> = {
  DRAGON: "DRAGON", BARON_NASHOR: "BARON", RIFTHERALD: "HERALD", HORDE: "GRUBS", ATAKHAN: "ATAKHAN",
};

/** Réduit la timeline brute aux informations utiles à l'analyse (quelques dizaines de Ko). */
export function compactTimeline(t: RawTimeline, players: { puuid: string; teamId: number; champion: string; role?: string | null }[]): CompactTimeline {
  const participants = t.metadata.participants.map((puuid, i) => {
    const p = players.find((x) => x.puuid === puuid);
    return { pid: i + 1, puuid, teamId: p?.teamId ?? (i < 5 ? 100 : 200), champion: p?.champion ?? `Joueur ${i + 1}`, role: p?.role ?? null };
  });
  const teamOf = (pid: number) => participants.find((p) => p.pid === pid)?.teamId ?? 0;
  const out: CompactTimeline = { v: 2, participants, frames: [], kills: [], objectives: [], wards: [], buys: [] };
  for (const f of t.info.frames) {
    const pos: Record<string, Pos> = {};
    const gold: Record<string, number> = {};
    const level: Record<string, number> = {};
    const cur: Record<string, number> = {};
    const cs: Record<string, number> = {};
    const xp: Record<string, number> = {};
    for (const [pid, pf] of Object.entries(f.participantFrames ?? {})) {
      if (pf.position) pos[pid] = { x: pf.position.x, y: pf.position.y };
      if (pf.totalGold != null) gold[pid] = pf.totalGold;
      if (pf.level != null) level[pid] = pf.level;
      if (pf.currentGold != null) cur[pid] = pf.currentGold;
      if (pf.minionsKilled != null || pf.jungleMinionsKilled != null) cs[pid] = (pf.minionsKilled ?? 0) + (pf.jungleMinionsKilled ?? 0);
      if (pf.xp != null) xp[pid] = pf.xp;
    }
    out.frames.push({ t: f.timestamp, pos, gold, level, cur, cs, ...(Object.keys(xp).length ? { xp } : {}) });
    for (const e of f.events) {
      if (e.type === "CHAMPION_KILL" && e.position && e.victimId)
        out.kills.push({ t: e.timestamp, pos: e.position, killer: e.killerId ?? 0, victim: e.victimId, assists: e.assistingParticipantIds ?? [] });
      else if (e.type === "ELITE_MONSTER_KILL")
        out.objectives.push({ t: e.timestamp, kind: MONSTERS[e.monsterType ?? ""] ?? "OTHER", team: e.killerTeamId ?? teamOf(e.killerId ?? 0) });
      else if (e.type === "BUILDING_KILL")
        // teamId = équipe PROPRIÉTAIRE du bâtiment détruit → l'objectif profite à l'autre équipe.
        out.objectives.push({ t: e.timestamp, kind: e.buildingType === "INHIBITOR_BUILDING" ? "INHIBITOR" : "TOWER", team: e.teamId === 100 ? 200 : 100 });
      else if (e.type === "WARD_PLACED" && e.creatorId) out.wards.push({ t: e.timestamp, pid: e.creatorId });
      else if (e.type === "ITEM_PURCHASED" && e.participantId) out.buys!.push({ t: e.timestamp, pid: e.participantId });
    }
  }
  return out;
}

// Temps de mort de base par niveau (secondes, avant 15 min) — approximation pour savoir qui était en vie.
const DEATH_TIMER = [6, 6, 8, 8, 10, 12, 16, 21, 26, 32.5, 35, 37.5, 40, 42.5, 45, 47.5, 50, 52.5];

/** Niveau d'un joueur à l'instant t (dernière minute connue). */
export function levelAt(ct: CompactTimeline, pid: number, t: number) {
  let lvl = 1;
  for (const f of ct.frames) if (f.t <= t && f.level?.[String(pid)]) lvl = f.level[String(pid)]!;
  return lvl;
}

/** Durée de mort estimée (ms) : barème par niveau, allongé en fin de partie. */
export function deathTimerMs(ct: CompactTimeline, pid: number, t: number) {
  const base = DEATH_TIMER[Math.min(17, Math.max(0, levelAt(ct, pid, t) - 1))]!;
  const minutes = t / 60_000;
  const scaling = minutes <= 15 ? 1 : Math.min(1.5, 1 + (minutes - 15) * 0.02);
  return Math.round(base * scaling * 1000);
}

/** Le joueur était-il mort à l'instant t (tué et pas encore réapparu) ? */
export function isDeadAt(ct: CompactTimeline, pid: number, t: number) {
  return ct.kills.some((k) => k.victim === pid && k.t <= t && t < k.t + deathTimerMs(ct, pid, k.t));
}

type Anchor = { t: number; pos: Pos; exact: boolean };
const anchorCache = new WeakMap<CompactTimeline, Map<number, Anchor[]>>();

/**
 * Points de repère d'un joueur : sa position chaque minute, plus chaque kill auquel il participe
 * (victime : position exacte ; tueur et assistants : à proximité du lieu du kill).
 */
export function anchors(ct: CompactTimeline, pid: number): Anchor[] {
  let byPid = anchorCache.get(ct);
  if (!byPid) anchorCache.set(ct, (byPid = new Map()));
  const cached = byPid.get(pid);
  if (cached) return cached;
  const key = String(pid);
  const list: Anchor[] = ct.frames.filter((f) => f.pos[key]).map((f) => ({ t: f.t, pos: f.pos[key]!, exact: true }));
  const team = ct.participants.find((p) => p.pid === pid)?.teamId ?? 100;
  for (const k of ct.kills) {
    if (k.victim === pid) {
      list.push({ t: k.t, pos: k.pos, exact: true });
      // Réapparition : le joueur repart de sa fontaine, pas du lieu de sa mort.
      list.push({ t: k.t + deathTimerMs(ct, pid, k.t), pos: FOUNTAIN[team] ?? FOUNTAIN[100]!, exact: true });
    }
    else if (k.killer === pid || k.assists.includes(pid)) list.push({ t: k.t, pos: k.pos, exact: false });
  }
  list.sort((a, b) => a.t - b.t);
  byPid.set(pid, list);
  return list;
}

/**
 * Position estimée d'un joueur à l'instant t : interpolation entre ses deux repères les plus proches
 * (minute de la timeline ou kill auquel il a participé). Après sa mort, il est à sa fontaine.
 */
export function positionAt(ct: CompactTimeline, pid: number, t: number): Pos | null {
  const list = anchors(ct, pid);
  if (!list.length) return null;
  if (isDeadAt(ct, pid, t)) {
    const team = ct.participants.find((p) => p.pid === pid)?.teamId ?? 100;
    const death = [...ct.kills].reverse().find((k) => k.victim === pid && k.t <= t);
    if (death && t > death.t + 2000) return FOUNTAIN[team] ?? FOUNTAIN[100]!;
  }
  let before = list[0]!;
  for (const a of list) if (a.t <= t) before = a;
  const after = list.find((a) => a.t > t);
  if (!after || after === before || t <= before.t) return before.pos;
  const k = (t - before.t) / (after.t - before.t);
  return { x: before.pos.x + (after.pos.x - before.pos.x) * k, y: before.pos.y + (after.pos.y - before.pos.y) * k };
}

/** Écart (ms) entre t et le repère le plus proche : mesure la fiabilité d'une position estimée. */
export function anchorGapMs(ct: CompactTimeline, pid: number, t: number) {
  const list = anchors(ct, pid);
  return list.length ? Math.min(...list.map((a) => Math.abs(a.t - t))) : Infinity;
}

export const dist = (a: Pos, b: Pos) => Math.round(Math.hypot(a.x - b.x, a.y - b.y));
/** Coordonnées de jeu → position normalisée sur la minimap (origine en haut à gauche). */
export const toMinimap = (p: Pos) => ({ x: Math.min(1, Math.max(0, p.x / MAP_SIZE.x)), y: Math.min(1, Math.max(0, 1 - p.y / MAP_SIZE.y)) });
/** Moitié de carte : au-delà de la diagonale de la rivière (côté adverse). */
export const inEnemyHalf = (p: Pos, team: number) => (team === 100 ? p.x + p.y > 15000 : p.x + p.y < 14700);

const NEAR = 2500; // unités : distance à laquelle un allié peut intervenir dans un combat
const OBJ_FR: Record<string, string> = { DRAGON: "le dragon", BARON: "le Nashor", HERALD: "le Héraut", GRUBS: "les larves", ATAKHAN: "Atakhan", TOWER: "une tour", INHIBITOR: "un inhibiteur", OTHER: "un objectif" };

export type DeathFacts = {
  t: number;
  pos: Pos;
  killer: string | null;
  enemiesInvolved: number;
  enemies: { champion: string; pos: Pos | null }[];
  alliesNear: { champion: string; distance: number; pos: Pos }[];
  nearestAlly: { champion: string; distance: number; pos?: Pos } | null;
  /** Ton équipe (100 = bleue, 200 = rouge) et ton rôle (timeline v2) : choisissent les coups conseillés. */
  teamId?: number;
  role?: string | null;
  wardsLast3min: number;
  enemyHalf: boolean;
  tradedBack: boolean;
  objectiveLost: { kind: string; label: string; after: number } | null;
  goldDiff: number | null;
  safePoint: Pos;
  /** Niveaux : le tien et la moyenne des ennemis impliqués (dernière minute connue). */
  levels: { me: number; enemies: number | null };
  /** Or non dépensé à la dernière minute connue avant la mort (null si inconnu). */
  unspentGold: number | null;
  /** Durée estimée de la mort (s) : ce qu'elle a coûté en temps hors de la carte. */
  deathTimerSec: number;
  /** Dragon / Nashor disponibles ou sur le point de l'être (dans les 60 s) au moment de la mort. */
  objectivesUp: { kind: "DRAGON" | "BARON"; label: string; inSec: number }[];
  /** Dernier moment pour reculer : quand le premier ennemi impliqué arrive à portée (temps de jeu). */
  decision: { t: number; basis: "approach" | "already_close" | "default"; enemy: string | null; distance: number | null };
};

const DANGER_RANGE = 1400; // unités : portée d'engagement typique (sorts, sauts)

/**
 * Instant de décision mesuré : premier moment (dans les 10 s avant la mort) où un ennemi impliqué arrive
 * à moins de 1 400 unités, moins 1 s de réaction. Borné à [mort − 8 s ; mort − 1,5 s].
 * Sans approche mesurable (positions trop incertaines), 2,5 s avant la mort.
 */
export function decisionPoint(ct: CompactTimeline, mePid: number, death: CompactTimeline["kills"][number], enemyPids: number[]): DeathFacts["decision"] {
  const champ = (pid: number) => ct.participants.find((p) => p.pid === pid)?.champion ?? null;
  const first = Math.max(0, death.t - 10_000);
  for (let t = first; t <= death.t - 500; t += 250) {
    const me = positionAt(ct, mePid, t);
    if (!me) continue;
    let best: { pid: number; d: number } | null = null;
    for (const pid of enemyPids) {
      const p = positionAt(ct, pid, t);
      if (!p) continue;
      const d = dist(me, p);
      if (!best || d < best.d) best = { pid, d };
    }
    if (best && best.d <= DANGER_RANGE) {
      // Déjà à portée au début de la fenêtre : le danger durait depuis plus longtemps.
      if (t === first) return { t: Math.max(0, death.t - 8000), basis: "already_close", enemy: champ(best.pid), distance: best.d };
      const dt = Math.min(death.t - 1500, Math.max(death.t - 8000, t - 1000));
      return { t: dt, basis: "approach", enemy: champ(best.pid), distance: best.d };
    }
  }
  return { t: death.t - 2500, basis: "default", enemy: null, distance: null };
}

export function myDeaths(ct: CompactTimeline, puuid: string) {
  const me = ct.participants.find((p) => p.puuid === puuid);
  return me ? ct.kills.filter((k) => k.victim === me.pid) : [];
}

export function deathFacts(ct: CompactTimeline, puuid: string, death: CompactTimeline["kills"][number]): DeathFacts {
  const me = ct.participants.find((p) => p.puuid === puuid)!;
  const champ = (pid: number) => ct.participants.find((p) => p.pid === pid)?.champion ?? "?";
  const enemyIds = [death.killer, ...death.assists].filter((pid) => pid > 0 && ct.participants.find((p) => p.pid === pid)?.teamId !== me.teamId);
  const allies = ct.participants.filter((p) => p.teamId === me.teamId && p.pid !== me.pid);
  // Un allié mort à ce moment (ou tué dans les 3 s) n'était pas là pour aider : on ne le compte pas comme proche.
  const deadAround = new Set(allies.filter((a) => isDeadAt(ct, a.pid, death.t) || ct.kills.some((k) => k.victim === a.pid && k.t >= death.t - 3000 && k.t <= death.t + 3000)).map((a) => a.pid));
  const allyDist = allies
    .map((a) => ({ a, p: positionAt(ct, a.pid, death.t) }))
    .filter((x): x is { a: (typeof allies)[number]; p: Pos } => !!x.p)
    .map((x) => ({ champion: x.a.champion, distance: dist(x.p, death.pos), pos: x.p, pid: x.a.pid }));
  const nearest = [...allyDist].sort((a, b) => a.distance - b.distance)[0] ?? null;
  const objective = ct.objectives.find((o) => o.team !== me.teamId && o.t > death.t && o.t - death.t <= 60_000) ?? null;
  const frame = [...ct.frames].reverse().find((f) => f.t <= death.t);
  const goldOf = (team: number) => ct.participants.filter((p) => p.teamId === team).reduce((s, p) => s + (frame?.gold[String(p.pid)] ?? 0), 0);
  const fountain = FOUNTAIN[me.teamId] ?? FOUNTAIN[100]!;
  const len = dist(death.pos, fountain) || 1;
  const step = Math.min(2500, len);
  return {
    t: death.t,
    pos: death.pos,
    killer: death.killer > 0 ? champ(death.killer) : null,
    enemiesInvolved: Math.max(1, enemyIds.length),
    enemies: enemyIds.map((pid) => ({ champion: champ(pid), pos: positionAt(ct, pid, death.t) })),
    alliesNear: allyDist.filter((a) => a.distance <= NEAR && !deadAround.has(a.pid)).map(({ champion, distance, pos }) => ({ champion, distance, pos })),
    nearestAlly: nearest ? { champion: nearest.champion, distance: nearest.distance, pos: nearest.pos } : null,
    teamId: me.teamId,
    role: me.role ?? null,
    wardsLast3min: ct.wards.filter((w) => w.pid === me.pid && w.t <= death.t && death.t - w.t <= 180_000).length,
    enemyHalf: inEnemyHalf(death.pos, me.teamId),
    tradedBack: death.killer > 0 && ct.kills.some((k) => k.victim === death.killer && k.t >= death.t && k.t - death.t <= 15_000),
    objectiveLost: objective ? { kind: objective.kind, label: OBJ_FR[objective.kind] ?? "un objectif", after: Math.round((objective.t - death.t) / 1000) } : null,
    goldDiff: frame ? goldOf(me.teamId) - goldOf(me.teamId === 100 ? 200 : 100) : null,
    safePoint: { x: death.pos.x + ((fountain.x - death.pos.x) / len) * step, y: death.pos.y + ((fountain.y - death.pos.y) / len) * step },
    decision: decisionPoint(ct, me.pid, death, enemyIds),
    levels: {
      me: levelAt(ct, me.pid, death.t),
      enemies: enemyIds.length ? Math.round((enemyIds.reduce((s, pid) => s + levelAt(ct, pid, death.t), 0) / enemyIds.length) * 10) / 10 : null,
    },
    unspentGold: frame?.cur?.[String(me.pid)] ?? null,
    deathTimerSec: Math.round(deathTimerMs(ct, me.pid, death.t) / 1000),
    objectivesUp: objectiveTimers(ct, death.t),
  };
}

// Apparitions (temps de jeu) : dragon à 5:00 puis 5 min après chaque prise ; Nashor à 20:00 puis 6 min après.
const SPAWN = { DRAGON: { first: 5 * 60_000, respawn: 5 * 60_000 }, BARON: { first: 20 * 60_000, respawn: 6 * 60_000 } } as const;

/** Objectifs majeurs disponibles (inSec ≤ 0) ou qui apparaissent dans la minute, à l'instant t. */
export function objectiveTimers(ct: CompactTimeline, t: number): DeathFacts["objectivesUp"] {
  const out: DeathFacts["objectivesUp"] = [];
  for (const kind of ["DRAGON", "BARON"] as const) {
    const last = [...ct.objectives].reverse().find((o) => o.kind === kind && o.t <= t);
    const spawn = last ? last.t + SPAWN[kind].respawn : SPAWN[kind].first;
    const inSec = Math.round((spawn - t) / 1000);
    if (inSec <= 60) out.push({ kind, label: kind === "DRAGON" ? "le dragon" : "le Nashor", inSec });
  }
  return out;
}

const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

export type DeathDiagnosis = {
  kind: "MISTAKE" | "INTERESTING";
  category: "POSITIONING" | "VISION" | "ROTATIONS" | "ENGAGEMENT" | "RESOURCES";
  /** Facteurs aggravants mesurés, en plus de la cause principale. */
  factors: string[];
  title: string;
  observations: string[];
  interpretation: string;
  alternative: { label: string; conditions: string; limits: string } | null;
  advice: string;
  /** Coups nommés à faire à la place (lexique de Liamsi), du principal au plan B. */
  plays: Play[];
};

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
/** Coups nommés pour une mort : choisis par les facteurs mesurés, le rôle et la phase de jeu. */
const PRIMARY: Record<DeathDiagnosis["category"], string> = {
  ROTATIONS: "objective_lost",
  VISION: "blind",
  POSITIONING: "isolated",
  ENGAGEMENT: "outnumbered",
  RESOURCES: "gold",
};
export function deathPlays(f: DeathFacts, category?: DeathDiagnosis["category"]): Play[] {
  const role = ROLES.find((r) => r === f.role?.toUpperCase()) ?? null;
  return choosePlays({ flags: deathFlags(f), role, phase: phaseOf(f.t), primary: category ? PRIMARY[category] : null });
}

/** Diagnostic expliqué d'une mort, fondé uniquement sur les faits mesurés de la timeline (+ coups nommés). */
export function diagnoseDeath(f: DeathFacts): DeathDiagnosis {
  const base = diagnoseBase(f);
  // Un échange (ton tueur meurt aussi) n'est pas une erreur à corriger : pas de coup « à la place ».
  const plays = f.tradedBack && !f.objectiveLost ? [] : deathPlays(f, base.category);
  return { ...base, plays, advice: withPlays(base.advice, plays) };
}

/** Ajoute « Le coup à faire : … » au conseil sans dépasser 300 caractères (le plan B saute d'abord). */
export function withPlays(advice: string, plays: Play[]): string {
  for (const list of [plays.slice(0, 2), plays.slice(0, 1)]) {
    if (!list.length) break;
    const txt = `${advice} ${playsAdvice(list)}`;
    if (txt.length <= 300) return txt;
  }
  return advice;
}

function diagnoseBase(f: DeathFacts): Omit<DeathDiagnosis, "plays"> {
  const at = mmss(f.t);
  const n = (x: number) => x.toLocaleString("fr-FR");
  const obs: string[] = [];
  obs.push(
    `${at} (jeu) : tué${f.killer ? ` par ${f.killer}` : ""}${f.enemiesInvolved > 1 ? `, ${f.enemiesInvolved} ennemis impliqués (${f.enemies.map((e) => e.champion).join(", ")})` : ""}.`,
  );
  obs.push(
    f.alliesNear.length
      ? `Alliés à portée (moins de 2 500 unités, positions estimées) : ${f.alliesNear.map((a) => `${a.champion} à ${n(a.distance)}`).join(", ")}.`
      : `Aucun allié à portée${f.nearestAlly ? ` : le plus proche, ${f.nearestAlly.champion}, était à environ ${n(f.nearestAlly.distance)} unités (position estimée)` : ""}.`,
  );
  if (f.decision.basis === "approach")
    obs.push(`${mmss(f.decision.t + 1000)} : ${f.decision.enemy} arrive à moins de 1 400 unités (positions estimées) — c'était le dernier moment pour reculer.`);
  else if (f.decision.basis === "already_close")
    obs.push(`${f.decision.enemy} était déjà à moins de 1 400 unités plus de 10 s avant la mort (positions estimées) : la position était dangereuse depuis longtemps.`);
  const levelGap = f.levels.enemies != null ? Math.round((f.levels.enemies - f.levels.me) * 10) / 10 : 0;
  if (f.levels.enemies != null) obs.push(`Niveau ${f.levels.me} contre ${String(f.levels.enemies).replace(".", ",")} en moyenne pour les ennemis impliqués${levelGap >= 1 ? ` (${String(levelGap).replace(".", ",")} de retard)` : ""}.`);
  obs.push(f.wardsLast3min ? `${f.wardsLast3min} balise(s) posée(s) par toi dans les 3 minutes avant.` : "Aucune balise posée par toi dans les 3 minutes avant.");
  if (f.unspentGold != null && f.unspentGold >= 1200) obs.push(`${n(f.unspentGold)} or non dépensé à la dernière minute avant la mort : un retour à la base t'aurait donné un objet.`);
  if (f.enemyHalf) obs.push("Mort dans la moitié adverse de la carte.");
  for (const o of f.objectivesUp) obs.push(o.inSec <= 0 ? `${o.label[0]!.toUpperCase()}${o.label.slice(1)} était disponible.` : `${o.label[0]!.toUpperCase()}${o.label.slice(1)} apparaissait dans ${o.inSec} s.`);
  if (f.objectiveLost) obs.push(`L'équipe adverse prend ${f.objectiveLost.label} ${f.objectiveLost.after} s après ta mort.`);
  if (f.tradedBack) obs.push(`${f.killer} meurt à son tour dans les 15 secondes : échange.`);
  if (f.deathTimerSec >= 25) obs.push(`Mort coûteuse : environ ${f.deathTimerSec} s hors de la carte.`);
  if (f.goldDiff != null) obs.push(`Écart d'or de ton équipe à ce moment : ${f.goldDiff >= 0 ? "+" : ""}${n(f.goldDiff)}.`);

  const isolated = f.alliesNear.length === 0 && f.enemiesInvolved >= 2;
  const outnumbered = f.alliesNear.length > 0 && f.enemiesInvolved > f.alliesNear.length + 1;
  const blind = f.enemyHalf && f.wardsLast3min === 0;
  const underLevel = levelGap >= 2;
  const richDeath = f.unspentGold != null && f.unspentGold >= 1500;

  // Facteurs aggravants (en plus de la cause principale retenue ci-dessous).
  const all: { key: string; text: string }[] = [];
  if (isolated) all.push({ key: "isolated", text: `isolé face à ${f.enemiesInvolved} ennemis` });
  if (underLevel) all.push({ key: "level", text: `${String(levelGap).replace(".", ",")} niveaux de retard` });
  if (blind) all.push({ key: "blind", text: "sans balise dans la moitié adverse" });
  if (outnumbered) all.push({ key: "outnumbered", text: `en infériorité (${f.alliesNear.length + 1} contre ${f.enemiesInvolved})` });
  if (richDeath) all.push({ key: "gold", text: `${n(f.unspentGold!)} or en poche` });
  if (f.objectivesUp.length && !f.objectiveLost) all.push({ key: "objective", text: `${f.objectivesUp[0]!.label} ${f.objectivesUp[0]!.inSec <= 0 ? "disponible" : "bientôt là"}` });
  const factorsExcept = (k: string) => all.filter((x) => x.key !== k).map((x) => x.text);
  const withFactors = (txt: string, k: string) => {
    const f2 = factorsExcept(k);
    return f2.length ? `${txt} Facteurs aggravants : ${f2.join(", ")}.` : txt;
  };

  if (f.tradedBack && !f.objectiveLost)
    return {
      kind: "INTERESTING", category: "ENGAGEMENT", title: `Échange à ${at} : mort, mais ${f.killer} tombe aussi`, factors: factorsExcept("trade"),
      observations: obs, interpretation: "Mort suivie de celle de ton adversaire : un échange, pas forcément une erreur. Vérifie s'il était favorable (or, objectif, temps de réapparition).",
      alternative: null, advice: "Avant un échange, vérifie que tu y gagnes : un objectif à prendre ou un adversaire plus important que toi.",
    };
  if (f.objectiveLost)
    return {
      kind: "MISTAKE", category: "ROTATIONS", title: `Mort ${f.objectiveLost.after} s avant que l'ennemi prenne ${f.objectiveLost.label}`, factors: factorsExcept("objective"),
      observations: obs, interpretation: withFactors(`Ta mort a laissé ton équipe en infériorité numérique juste avant ${f.objectiveLost.label} : c'est souvent là que la partie bascule.`, "objective"),
      alternative: { label: `Rester en vie et en groupe avant ${f.objectiveLost.label}`, conditions: "dans la minute qui précède l'apparition ou la prise d'un objectif", limits: "l'objectif aurait pu être perdu quand même si l'ennemi avait l'avantage" },
      advice: "Une minute avant un objectif, joue la sécurité : pas d'avancée seul, regroupe-toi et prépare la vision autour.",
    };
  if (underLevel && !isolated)
    return {
      kind: "MISTAKE", category: "ENGAGEMENT", title: `Combat engagé avec ${String(levelGap).replace(".", ",")} niveaux de retard à ${at}`, factors: factorsExcept("level"),
      observations: obs, interpretation: withFactors(`Les ennemis impliqués avaient en moyenne ${String(levelGap).replace(".", ",")} niveaux d'avance : un sort de plus et plus de statistiques, le combat était perdu d'avance sans gros avantage.`, "level"),
      alternative: { label: "Éviter le combat et rattraper l'écart (farm, expérience)", conditions: "quand tu as 2 niveaux ou plus de retard sur ton adversaire", limits: "un allié en avance peut compenser l'écart" },
      advice: "Avant un duel, compare les niveaux (au-dessus des barres de vie) : avec 2 niveaux de retard, ne prends pas le combat.",
    };
  if (isolated)
    return {
      kind: "MISTAKE", category: "POSITIONING", title: `Mort isolé face à ${f.enemiesInvolved} ennemis à ${at}`, factors: factorsExcept("isolated"),
      observations: obs, interpretation: withFactors(`Aucun allié ne pouvait t'aider${f.nearestAlly ? ` (le plus proche à ~${n(f.nearestAlly.distance)} unités)` : ""} alors que ${f.enemiesInvolved} ennemis sont venus : la position était perdue avant le combat.`, "isolated"),
      alternative: { label: "Reculer vers ton équipe ou ta tour avant le combat", conditions: blind ? "surtout sans vision dans cette zone" : "quand plusieurs ennemis ne sont pas visibles sur la minimap", limits: "positions des alliés estimées" },
      advice: blind ? "Ne t'avance pas dans la moitié adverse sans balise ni allié à portée : recule dès que 2 ennemis manquent sur la minimap." : "Quand tu es seul, compte les ennemis visibles sur la minimap : s'il en manque 2, recule vers ton équipe.",
    };
  if (blind)
    return {
      kind: "MISTAKE", category: "VISION", title: `Mort sans vision dans le camp adverse à ${at}`, factors: factorsExcept("blind"),
      observations: obs, interpretation: withFactors("Tu étais dans la moitié adverse sans avoir posé de balise : les ennemis te voyaient avant que tu les voies.", "blind"),
      alternative: { label: "Poser une balise avant d'entrer dans la zone", conditions: "quand tu traverses la rivière ou entres dans la jungle adverse", limits: "la balise n'empêche pas tout, mais elle te prévient" },
      advice: "Pose ta balise AVANT d'entrer dans une zone sombre, et achète une balise de contrôle à chaque retour.",
    };
  if (outnumbered)
    return {
      kind: "MISTAKE", category: "ENGAGEMENT", title: `Combat en infériorité à ${at} (${f.alliesNear.length + 1} contre ${f.enemiesInvolved})`, factors: factorsExcept("outnumbered"),
      observations: obs, interpretation: withFactors("Ton équipe s'est battue en nombre inférieur : sauf grosse avance, ce combat était difficile à gagner.", "outnumbered"),
      alternative: { label: "Attendre le regroupement avant d'engager", conditions: "quand un ou plusieurs alliés sont encore en chemin", limits: "positions estimées" },
      advice: "Avant d'engager, compte : vous devez être au moins autant que l'ennemi, ou avoir un gros avantage.",
    };
  if (richDeath)
    return {
      kind: "MISTAKE", category: "RESOURCES", title: `Mort avec ${n(f.unspentGold!)} or non dépensé à ${at}`, factors: factorsExcept("gold"),
      observations: obs, interpretation: withFactors("Tu te battais sans avoir converti ton or en objets : tu étais plus faible que ce que ta partie permettait.", "gold"),
      alternative: { label: "Rentrer acheter avant de te battre", conditions: "dès que tu as de quoi acheter un composant important (environ 1 300 or ou plus)", limits: "rentrer coûte aussi du temps et des sbires" },
      advice: "Avec plus de 1 300 or en poche, cherche le bon moment pour rentrer (vague poussée, ennemi absent) avant le prochain combat.",
    };
  return {
    kind: "INTERESTING", category: "POSITIONING", title: `Mort à ${at}${f.killer ? ` contre ${f.killer}` : ""}`, factors: all.map((x) => x.text),
    observations: obs, interpretation: all.length ? `Pas de cause unique évidente. Points à surveiller : ${all.map((x) => x.text).join(", ")}.` : "Aucun schéma d'erreur évident dans les données : revois la vidéo pour juger le placement et le timing.",
    alternative: null, advice: "Revois les 10 secondes avant la mort : où étaient tes alliés, et quelle information te manquait ?",
  };
}

// ───────────── Mauvais moments sans mort : combats perdus, objectifs ratés ─────────────

const PITS: Record<string, Pos> = { DRAGON: { x: 9866, y: 4414 }, BARON: { x: 5007, y: 10471 }, HERALD: { x: 5007, y: 10471 }, GRUBS: { x: 5007, y: 10471 } };

export type TeamFight = { start: number; end: number; center: Pos; kills: CompactTimeline["kills"]; allyLosses: number; enemyLosses: number };

/** Regroupe les kills proches dans le temps (≤ 15 s d'écart) et l'espace (≤ 3 500 unités) : 3 kills ou plus = combat. */
export function teamFights(ct: CompactTimeline, teamId: number): TeamFight[] {
  const fights: TeamFight[] = [];
  let cur: CompactTimeline["kills"] = [];
  const flush = () => {
    if (cur.length >= 3) {
      const center = { x: cur.reduce((s, k) => s + k.pos.x, 0) / cur.length, y: cur.reduce((s, k) => s + k.pos.y, 0) / cur.length };
      const teamOf = (pid: number) => ct.participants.find((p) => p.pid === pid)?.teamId;
      const allyLosses = cur.filter((k) => teamOf(k.victim) === teamId).length;
      fights.push({ start: cur[0]!.t, end: cur.at(-1)!.t, center, kills: cur, allyLosses, enemyLosses: cur.length - allyLosses });
    }
    cur = [];
  };
  for (const k of [...ct.kills].sort((a, b) => a.t - b.t)) {
    const last = cur.at(-1);
    if (last && (k.t - last.t > 15_000 || dist(k.pos, last.pos) > 3500)) flush();
    cur.push(k);
  }
  flush();
  return fights;
}

export type Absence = {
  kind: "FIGHT" | "OBJECTIVE";
  t: number; // début du combat ou prise de l'objectif
  where: Pos;
  myPos: Pos;
  distance: number;
  title: string;
  observations: string[];
  advice: string;
  estimated: boolean; // position du joueur estimée loin d'un repère (> 30 s)
  /** Heure de départ nécessaire pour arriver à temps (temps de jeu) et durée du trajet estimée. */
  departT: number;
  travelSec: number;
};

const MOVE_SPEED = 380; // unités/s : vitesse moyenne avec bottes

/** Trajet estimé et heure de départ pour être sur place à l'instant t (marge de 3 s ; 6 à 25 s avant). */
export function departure(distance: number, t: number) {
  const travelSec = Math.round(distance / MOVE_SPEED);
  return { travelSec, departT: Math.max(0, t - Math.min(25_000, Math.max(6000, travelSec * 1000 + 3000))) };
}

/**
 * Moments où le joueur, en vie, était loin pendant que son équipe perdait un combat ou un objectif.
 * Seuils prudents : combat perdu d'au moins 2 morts d'écart ou objectif majeur, joueur à plus de 5 000 unités.
 */
export function absences(ct: CompactTimeline, puuid: string): Absence[] {
  const me = ct.participants.find((p) => p.puuid === puuid);
  if (!me) return [];
  const out: Absence[] = [];
  const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
  const involved = (f: TeamFight) => f.kills.some((k) => k.victim === me.pid || k.killer === me.pid || k.assists.includes(me.pid));
  for (const f of teamFights(ct, me.teamId)) {
    if (f.allyLosses - f.enemyLosses < 2 || involved(f) || isDeadAt(ct, me.pid, f.start)) continue;
    const myPos = positionAt(ct, me.pid, f.start);
    if (!myPos) continue;
    const d = dist(myPos, f.center);
    if (d < 5000) continue;
    const dep = departure(d, f.start);
    out.push({
      kind: "FIGHT", t: f.start, where: f.center, myPos, distance: d, estimated: anchorGapMs(ct, me.pid, f.start) > 30_000, ...dep,
      title: `Absent du combat perdu à ${mmss(f.start)} (${f.enemyLosses}–${f.allyLosses})`,
      observations: [
        `${mmss(f.start)} : ton équipe perd un combat, ${f.allyLosses} mort(s) contre ${f.enemyLosses} chez l'ennemi.`,
        `Tu étais en vie, à environ ${d} unités du combat (position estimée).`,
        `Trajet d'environ ${dep.travelSec} s : pour arriver à temps, il fallait partir vers ${mmss(dep.departT)}.`,
      ],
      advice: "Quand ton équipe se regroupe ou qu'un objectif approche, rejoins-la : un combat se perd souvent à 4 contre 5.",
    });
  }
  for (const o of ct.objectives) {
    const pit = PITS[o.kind];
    if (!pit || o.team === me.teamId || isDeadAt(ct, me.pid, o.t)) continue;
    if (out.some((a) => Math.abs(a.t - o.t) <= 30_000)) continue; // déjà couvert par un combat perdu
    const myPos = positionAt(ct, me.pid, o.t);
    if (!myPos) continue;
    const d = dist(myPos, pit);
    if (d < 6000) continue;
    const label = { DRAGON: "le dragon", BARON: "le Nashor", HERALD: "le Héraut", GRUBS: "les larves" }[o.kind as "DRAGON"];
    const dep = departure(d, o.t);
    out.push({
      kind: "OBJECTIVE", t: o.t, where: pit, myPos, distance: d, estimated: anchorGapMs(ct, me.pid, o.t) > 30_000, ...dep,
      title: `${label[0]!.toUpperCase()}${label.slice(1)} pris par l'ennemi pendant que tu étais loin (${mmss(o.t)})`,
      observations: [
        `${mmss(o.t)} : l'équipe adverse prend ${label}.`,
        `Tu étais en vie, à environ ${d} unités (position estimée).`,
        `Trajet d'environ ${dep.travelSec} s : pour arriver à temps, il fallait partir vers ${mmss(dep.departT)}.`,
      ],
      advice: `Une minute avant ${label}, pousse ta vague puis rapproche-toi : être là suffit souvent à empêcher l'ennemi de le prendre.`,
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

export type Trail = { style: "actual" | "enemy" | "ally"; label: string; points: Pos[]; times: number[] };

/**
 * Trajets estimés (positions interpolées, 4 par seconde) des joueurs d'un moment, en coordonnées
 * minimap et en temps vidéo (temps de jeu + décalage). Points identiques consécutifs fusionnés.
 */
export function trails(ct: CompactTimeline, list: { pid: number; style: Trail["style"]; label: string }[], fromGameMs: number, toGameMs: number, offsetMs: number): Trail[] {
  const out: Trail[] = [];
  const from = Math.max(0, fromGameMs);
  for (const p of list) {
    const points: Pos[] = [];
    const times: number[] = [];
    for (let t = from; t <= toGameMs; t += 250) { // 4 points par seconde : trajet fluide et horodaté finement
      if (isDeadAt(ct, p.pid, t) && t > from) break; // trajet arrêté à la mort
      const pos = positionAt(ct, p.pid, t);
      if (!pos) continue;
      const m = toMinimap(pos);
      const last = points.at(-1);
      if (last && Math.abs(last.x - m.x) < 0.002 && Math.abs(last.y - m.y) < 0.002) continue;
      points.push({ x: Math.round(m.x * 1000) / 1000, y: Math.round(m.y * 1000) / 1000 });
      times.push(t + offsetMs);
    }
    // Au plus 120 points, en gardant la FIN du trajet (la plus proche du moment analysé).
    if (points.length >= 2) out.push({ style: p.style, label: p.label, points: points.slice(-120), times: times.slice(-120) });
  }
  return out;
}

/** Joueurs à suivre pour une mort : toi, les ennemis impliqués, les alliés à portée. */
export function deathTrailPlayers(ct: CompactTimeline, puuid: string, death: CompactTimeline["kills"][number], facts: DeathFacts) {
  const me = ct.participants.find((p) => p.puuid === puuid)!;
  const byChamp = (c: string) => ct.participants.find((p) => p.champion === c);
  const enemies = [death.killer, ...death.assists].filter((pid) => pid > 0 && ct.participants.find((x) => x.pid === pid)?.teamId !== me.teamId);
  return [
    { pid: me.pid, style: "actual" as const, label: "Toi (trajet estimé)" },
    ...enemies.map((pid) => ({ pid, style: "enemy" as const, label: ct.participants.find((x) => x.pid === pid)!.champion })),
    ...facts.alliesNear.map((a) => byChamp(a.champion)).filter((x): x is NonNullable<typeof x> => !!x).map((x) => ({ pid: x.pid, style: "ally" as const, label: x.champion })),
  ];
}

export type DeathFlag = "isolated" | "level" | "blind" | "outnumbered" | "gold" | "objective_lost" | "trade";

/** Facteurs mesurés d'une mort (clés stables), pour repérer les erreurs qui se répètent dans une partie. */
export function deathFlags(f: DeathFacts): DeathFlag[] {
  const levelGap = f.levels.enemies != null ? f.levels.enemies - f.levels.me : 0;
  const flags: DeathFlag[] = [];
  if (f.alliesNear.length === 0 && f.enemiesInvolved >= 2) flags.push("isolated");
  if (levelGap >= 2) flags.push("level");
  if (f.enemyHalf && f.wardsLast3min === 0) flags.push("blind");
  if (f.alliesNear.length > 0 && f.enemiesInvolved > f.alliesNear.length + 1) flags.push("outnumbered");
  if (f.unspentGold != null && f.unspentGold >= 1500) flags.push("gold");
  if (f.objectiveLost) flags.push("objective_lost");
  if (f.tradedBack) flags.push("trade");
  return flags;
}
