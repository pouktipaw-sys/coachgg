// Lecture précise d'un moment de coaching (fonctions pures, testées).
//
// 1. readMoment     : ce que la minimap montrait à un instant donné, mesuré sur le suivi (4 i/s) :
//                     ennemis vus (distance en unités, direction, sorti du brouillard il y a X s), alliés,
//                     ennemis disparus (dernière position connue, non vus depuis X s), vie lue à l'écran.
// 2. refineDecision : « dernier moment pour reculer » recalé à l'image près sur le suivi (entrée du premier
//                     ennemi à portée d'engagement), au lieu des positions interpolées minute par minute.
// 3. buildStory     : la leçon en 4 temps jouée pendant la pause de la vidéo récap (et affichée sur le site) :
//                     ① ce que tu vois  ② le danger  ③ la bonne option  ④ à retenir — avec les mesures
//                     à dessiner sur la minimap (portée d'engagement, distances, ennemis disparus).
//
// Garde-fous : un ennemi invisible n'est pas absent (« non vu depuis X s ») ; les distances sont lues sur la
// minimap (expérimental) et arrondies à 100 unités ; aucun fait n'est inventé : sans suivi, la leçon
// reprend les faits mesurés par la timeline Riot ou les observations du moment.
import { direction, type RosterEntry, type TrackOutput } from "./tracking";

export const STORY_VERSION = "story-1.0.0";
/** Largeur de la carte en unités de jeu, ramenée à la minimap (fraction 0..1). */
const MAP_UNITS = 14900;
/** Portée d'engagement typique (sorts + Flash), en unités puis en fraction de minimap. */
export const ENGAGE_UNITS = 1400;
export const ENGAGE_R = ENGAGE_UNITS / MAP_UNITS;
/** Un allié à plus de 2 500 unités ne peut pas intervenir à temps. */
const HELP_UNITS = 2500;
/** Au-delà, un ennemi ne menace pas la décision en cours. */
const NEAR_UNITS = 3500;
const SEEN = 0.6; // position vue il y a moins de 0,6 s = visible maintenant
const GAP = 1.5; // trou de plus de 1,5 s dans un trajet = champion passé dans le brouillard
const MISSING = 8; // non vu depuis 8 s = disparu

type P = { x: number; y: number };
type Pt = readonly number[]; // [t, x, y, score, ...]

export const units = (d: number) => Math.round((d * MAP_UNITS) / 100) * 100;
// Espaces insécables dans les nombres et avant les unités : « 10 700 unités » ne se coupe jamais en fin de ligne.
const fr = (n: number) => n.toLocaleString("fr-FR").replace(/[\u202f\u00a0 ]/g, "\u00a0");
const nb = (t: string) => t.replace(/(\d) (?=\d{3}\b)/g, "$1\u00a0").replace(/(\d) (unités|s\b|%|or\b|niveaux?\b)/g, "$1\u00a0$2");
const sec = (s: number) => (Math.round(s * 10) / 10).toString().replace(".", ",");
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function lastIndexAtOrBefore(pts: Pt[], t: number) {
  let lo = 0;
  let hi = pts.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid]![0]! <= t + 1e-6) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}

function seenAt(pts: Pt[], t: number): P | null {
  const i = lastIndexAtOrBefore(pts, t);
  if (i < 0 || t - pts[i]![0]! > SEEN) return null;
  return { x: pts[i]![1]!, y: pts[i]![2]! };
}

/** Depuis combien de secondes le champion est visible sans interruption (null s'il ne l'est pas). */
function visibleSince(pts: Pt[], t: number): { since: number; fromFog: boolean } | null {
  let i = lastIndexAtOrBefore(pts, t);
  if (i < 0 || t - pts[i]![0]! > SEEN) return null;
  while (i > 0 && pts[i]![0]! - pts[i - 1]![0]! <= GAP) i--;
  // Sorti du brouillard : un trou d'au moins 3 s (ou aucune position) juste avant le début de la séquence visible.
  const fromFog = i === 0 ? pts[0]![0]! > 3 : pts[i]![0]! - pts[i - 1]![0]! >= 3;
  return { since: t - pts[i]![0]!, fromFog };
}

export type ReadEnemy = { name: string | null; x: number; y: number; units: number; inRange: boolean; fromFog: boolean; visibleSec: number; dir: string };
export type ReadAlly = { name: string | null; x: number; y: number; units: number };
export type ReadMissing = { name: string; x: number | null; y: number | null; unseenSec: number | null };
export type MomentRead = {
  atMs: number;
  me: P;
  enemies: ReadEnemy[];
  allies: ReadAlly[];
  missing: ReadMissing[];
  nearestAlly: ReadAlly | null;
  hp: number | null;
  /** Rapport de force à portée d'engagement : toi + alliés à portée d'aide contre ennemis à portée. */
  count: { allies: number; enemies: number };
};

/** Ce que la minimap montrait à l'instant `atMs` (temps vidéo). null si ta position n'est pas suivie. */
export function readMoment(tr: TrackOutput, roster: RosterEntry[], atMs: number): MomentRead | null {
  const t = atMs / 1000;
  const self = roster.find((r) => r.self)?.champion;
  const named = !!self && Object.keys(tr.tracks).length > 0;
  let me: P | null = null;
  const enemies: ReadEnemy[] = [];
  const allies: ReadAlly[] = [];
  const missing: ReadMissing[] = [];
  // Ta barre de vie reportée dans le rectangle de caméra : la mesure la plus sûre de ta position quand elle existe.
  const cam = tr.selfCam?.length ? seenAt(tr.selfCam, t) : null;
  if (named) {
    me = cam ?? seenAt(tr.tracks[self!] ?? [], t);
    if (!me) return null;
    for (const r of roster) {
      if (r.self) continue;
      const pts = tr.tracks[r.champion] ?? [];
      const p = seenAt(pts, t);
      const d = p ? Math.hypot(p.x - me.x, p.y - me.y) : 0;
      if (r.team === "ally") {
        if (p) allies.push({ name: r.champion, x: r3(p.x), y: r3(p.y), units: units(d) });
        continue;
      }
      if (p) {
        const v = visibleSince(pts, t)!;
        enemies.push({ name: r.champion, x: r3(p.x), y: r3(p.y), units: units(d), inRange: d <= ENGAGE_R, fromFog: v.fromFog && v.since <= 3, visibleSec: Math.round(v.since * 10) / 10, dir: direction(p.x - me.x, p.y - me.y) });
      } else {
        const i = lastIndexAtOrBefore(pts, t);
        const unseen = i >= 0 ? t - pts[i]![0]! : null;
        if (unseen == null || unseen >= MISSING)
          missing.push({ name: r.champion, x: i >= 0 ? r3(pts[i]![1]!) : null, y: i >= 0 ? r3(pts[i]![2]!) : null, unseenSec: unseen == null ? null : Math.round(unseen) });
      }
    }
  } else if (tr.teams) {
    const near = (list: number[][]) => {
      const recent = list.filter((p) => p[0]! <= t + 1e-6 && t - p[0]! <= SEEN);
      const tmax = Math.max(-1, ...recent.map((p) => p[0]!));
      return recent.filter((p) => p[0] === tmax).map((p) => ({ x: p[1]!, y: p[2]! }));
    };
    me = cam ?? near(tr.teams.self)[0] ?? null;
    if (!me) return null;
    const own = (p: P) => Math.hypot(p.x - me!.x, p.y - me!.y) < 0.015; // ton icône (souvent classée « ennemi » par le modèle)
    for (const p of near(tr.teams.enemy).filter((q) => !own(q))) {
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      enemies.push({ name: null, x: r3(p.x), y: r3(p.y), units: units(d), inRange: d <= ENGAGE_R, fromFog: false, visibleSec: 0, dir: direction(p.x - me.x, p.y - me.y) });
    }
    for (const p of near(tr.teams.ally).filter((q) => !own(q))) allies.push({ name: null, x: r3(p.x), y: r3(p.y), units: units(Math.hypot(p.x - me.x, p.y - me.y)) });
  } else return null;
  enemies.sort((a, b) => a.units - b.units);
  allies.sort((a, b) => a.units - b.units);
  missing.sort((a, b) => (b.unseenSec ?? 999) - (a.unseenSec ?? 999));
  const h = tr.hp ? tr.hp[lastIndexAtOrBefore(tr.hp, t)] : undefined;
  const hp = h && t - h[0] <= 1.5 ? Math.round(h[1] * 100) / 100 : null;
  return {
    atMs: Math.round(atMs),
    me: { x: r3(me.x), y: r3(me.y) },
    enemies,
    allies,
    missing,
    nearestAlly: allies[0] ?? null,
    hp,
    count: { allies: 1 + allies.filter((a) => a.units <= HELP_UNITS).length, enemies: enemies.filter((e) => e.inRange).length },
  };
}

export type RefinedDecision = {
  decisionMs: number;
  /** tracked_then_hp : ennemis à portée depuis plus de 8 s (vu sur la minimap) ; le dernier moment pour partir est
   *  alors le passage de ta vie sous 50 %. */
  basis: "tracked_entry" | "tracked_already_close" | "hp_drop" | "tracked_then_hp";
  enemy: string | null;
  units: number;
  fromFog: boolean;
  entryMs: number;
  /** Chute de vie fatale lue sur l'interface (basis « hp_drop », et en complément des autres). */
  hp?: HpDrop | null;
};

/**
 * Ta position est-elle fiable entre deux instants ? Vue sur au moins 60 % des images, sans téléportation (une seule tolérée au-delà de 6 s)
 * (saut de plus de 12 % de la carte en moins d'une seconde : impossible même avec Flash, signe d'une icône confondue).
 * Sur une vidéo floue ou une minimap masquée, mieux vaut ne rien dire que dessiner une position fausse.
 */
export function selfReliable(tr: TrackOutput, roster: RosterEntry[], fromMs: number, toMs: number): boolean {
  const step = 1 / tr.fps;
  let n = 0;
  let seen = 0;
  let jumps = 0;
  let prev: { t: number; me: P } | null = null;
  for (let t = fromMs / 1000; t <= toMs / 1000 + 1e-6; t += step) {
    n++;
    const r = readMoment(tr, roster, t * 1000);
    if (!r) continue;
    seen++;
    if (prev && t - prev.t <= 1 && Math.hypot(r.me.x - prev.me.x, r.me.y - prev.me.y) > 0.12) jumps++;
    prev = { t, me: r.me };
  }
  return n > 0 && seen / n >= 0.6 && jumps <= (toMs - fromMs > 6000 ? 1 : 0);
}

export type HpDrop = {
  deathMs: number; fromHp: number; fromMs: number; halfMs: number | null; dropSec: number;
  /** Courbe de vie lue sur l'interface, de 2 s avant le combat à la mort : [ms, 0..1] (au plus ~60 points). */
  series?: [number, number][];
};

/** Courbe de vie entre deux instants, allégée (au plus `max` points, en gardant le minimum de chaque tranche). */
export function hpSeries(tr: TrackOutput, fromMs: number, toMs: number, max = 60): [number, number][] {
  const pts = (tr.hp ?? []).filter(([t]) => t * 1000 >= fromMs - 1 && t * 1000 <= toMs + 1);
  if (pts.length <= max) return pts.map(([t, v]) => [Math.round(t * 1000), Math.round(v * 100) / 100]);
  const out: [number, number][] = [];
  const k = pts.length / max;
  for (let i = 0; i < max; i++) {
    const slice = pts.slice(Math.floor(i * k), Math.floor((i + 1) * k));
    const lo = slice.reduce((a, b) => (b[1] < a[1] ? b : a));
    out.push([Math.round(lo[0] * 1000), Math.round(lo[1] * 100) / 100]);
  }
  const last = pts.at(-1)!;
  if (out.at(-1)![0] !== Math.round(last[0] * 1000)) out.push([Math.round(last[0] * 1000), Math.round(last[1] * 100) / 100]);
  return out;
}

/**
 * Chute de vie fatale lue sur la barre de l'interface, autour d'une mort estimée (écran grisé, timeline) :
 * instant exact de la mort (vie à 0), vie au début de la chute, passage sous 50 %. Ne dépend pas de la minimap :
 * fonctionne quand le suivi est mauvais (vidéo floue, minimap masquée par une incrustation, caméra libre).
 * null si la vie n'est pas lue ou si aucune vraie chute (≥ 35 points) ne précède un passage à 0.
 */
export function hpDrop(tr: TrackOutput, approxDeathMs: number): HpDrop | null {
  const hp = tr.hp ?? [];
  if (hp.length < 8) return null;
  const a = approxDeathMs / 1000;
  const zero = hp.findIndex(([t, v], i) => t >= a - 4 && t <= a + 1.5 && v <= 0.02 && hp.slice(Math.max(0, i - 4 * tr.fps * 3), i).some(([, w]) => w >= 0.15));
  if (zero < 0) return null;
  const deathT = hp[zero]![0];
  // On remonte la chute : tant que la vie était plus haute en arrivant (au bruit près), jusqu'à 15 s.
  let best = zero;
  for (let i = zero - 1; i >= 0 && deathT - hp[i]![0] <= 15; i--) {
    if (hp[i]![1] > hp[best]![1]) best = i;
    if (hp[i]![1] < hp[best]![1] - 0.08) break; // plus bas avant : c'était avant le combat (régénération)
  }
  const fromHp = hp[best]![1];
  if (fromHp < 0.35) return null;
  const half = fromHp >= 0.6 ? hp.slice(best, zero).find(([, v]) => v < 0.5) : undefined;
  const fromMs = Math.round(hp[best]![0] * 1000);
  const deathMs = Math.round(deathT * 1000);
  return {
    deathMs, fromHp: Math.round(fromHp * 100) / 100, fromMs, halfMs: half ? Math.round(half[0] * 1000) : null, dropSec: Math.round((deathT - hp[best]![0]) * 10) / 10,
    series: hpSeries(tr, fromMs - 2000, deathMs),
  };
}

/** Décision recalée sur la chute de vie : passage sous 50 % (ou début de la chute), bornée à [mort − 8 s ; mort − 1,2 s]. */
export function refineFromHp(h: HpDrop | null): RefinedDecision | null {
  if (!h) return null;
  const at = h.halfMs ?? h.fromMs;
  const decisionMs = Math.round(Math.min(h.deathMs - 1200, Math.max(h.deathMs - 8000, at)));
  return { decisionMs, basis: "hp_drop", enemy: null, units: 0, fromFog: false, entryMs: decisionMs, hp: h };
}

/**
 * Meilleure mesure disponible pour une mort : instant exact par la vie (si lue), puis décision par l'entrée d'un
 * ennemi à portée sur la minimap, à défaut par la chute de vie. Renvoie aussi l'instant de mort corrigé.
 */
export function measureDeath(tr: TrackOutput, roster: RosterEntry[], approxDeathMs: number): { deathMs: number; refined: RefinedDecision | null } {
  const h = hpDrop(tr, approxDeathMs);
  const deathMs = h?.deathMs ?? approxDeathMs;
  const tracked = refineDecision(tr, roster, deathMs);
  if (tracked && h && h.halfMs != null && tracked.entryMs < h.deathMs - 8000) {
    // Ennemis à portée depuis longtemps : « reculer à leur arrivée » est déjà loin ; le dernier moment pour partir,
    // c'est quand ta vie passe sous la moitié. On garde la lecture de la minimap à leur arrivée.
    const fromHp = refineFromHp(h)!;
    return { deathMs, refined: { ...tracked, basis: "tracked_then_hp", decisionMs: fromHp.decisionMs, hp: h } };
  }
  return { deathMs, refined: tracked ? { ...tracked, hp: h } : refineFromHp(h) };
}

/**
 * « Dernier moment pour reculer », mesuré sur le suivi : début de la dernière séquence où au moins un ennemi
 * visible est à portée d'engagement de toi (trous ≤ 1,5 s tolérés), dans les 10 s avant la mort ;
 * décision = entrée − 0,5 s (temps de réaction), bornée à [mort − 8 s ; mort − 1,2 s].
 * null si ta position n'est pas suivie ou si aucun ennemi n'est vu à portée dans les 3 dernières secondes.
 */
export function refineDecision(tr: TrackOutput, roster: RosterEntry[], deathMs: number): RefinedDecision | null {
  const death = deathMs / 1000;
  if (!selfReliable(tr, roster, Math.max(0, deathMs - 10_000), deathMs - 250)) return null;
  const step = 1 / tr.fps;
  const from = Math.max(0, death - 15); // un combat long commence parfois plus de 10 s avant la mort
  const samples: { t: number; hit: { name: string | null; d: number; fromFog: boolean } | null; seen: boolean }[] = [];
  for (let t = from; t <= death - 0.25 + 1e-6; t += step) {
    const r = readMoment(tr, roster, t * 1000);
    if (!r) {
      samples.push({ t, hit: null, seen: false });
      continue;
    }
    const e = r.enemies.find((x) => x.inRange);
    samples.push({ t, hit: e ? { name: e.name, d: e.units, fromFog: e.fromFog } : null, seen: true });
  }
  const lastHit = samples.map((s) => !!s.hit).lastIndexOf(true);
  if (lastHit < 0 || death - samples[lastHit]!.t > 3) return null;
  let i = lastHit;
  let gapStart: number | null = null;
  for (let k = lastHit - 1; k >= 0; k--) {
    if (samples[k]!.hit) {
      i = k;
      gapStart = null;
    } else {
      gapStart ??= samples[k]!.t;
      if (samples[i]!.t - samples[k]!.t > GAP) break;
    }
  }
  const entry = samples[i]!;
  const hit = entry.hit!;
  const already = entry.t - from < step * 1.5 && from > 0;
  const decision = already ? death - 8 : Math.min(death - 1.2, Math.max(death - 8, entry.t - 0.5));
  return { decisionMs: Math.round(decision * 1000), basis: already ? "tracked_already_close" : "tracked_entry", enemy: hit.name, units: hit.d, fromFog: hit.fromFog, entryMs: Math.round(entry.t * 1000) };
}

/** Instant où lire la minimap pour la leçon : l'arrivée de l'ennemi (c'est le signal), sauf quand il était là depuis
 *  longtemps (tracked_then_hp) : on montre alors la situation au moment où il fallait partir. */
export function readInstant(refined: Pick<RefinedDecision, "basis" | "entryMs" | "decisionMs"> | null | undefined): number | null {
  if (!refined) return null;
  return refined.basis === "tracked_then_hp" ? refined.decisionMs : refined.entryMs;
}

// ───────────────────────────── la leçon en 4 temps ─────────────────────────────

export type BeatKey = "see" | "threat" | "fix" | "rule";
export type Beat = { key: BeatKey; label: string; text: string };
/** Mesures à dessiner sur la minimap pendant la pause (coordonnées minimap 0..1). */
export type StoryMeasures = {
  me: P;
  rangeR: number;
  enemies: { name: string | null; x: number; y: number; units: number; inRange: boolean; fromFog: boolean }[];
  nearestAlly: { name: string | null; x: number; y: number; units: number } | null;
  missing: { name: string; x: number; y: number; unseenSec: number | null }[];
  count: { allies: number; enemies: number };
  hp: number | null;
};
export type Story = {
  version: string;
  beats: Beat[];
  measures: StoryMeasures | null;
  /** Ce que l'erreur a coûté (joué au moment de la conséquence), ex. « Mort · 28 s hors de la carte ». */
  consequence: string | null;
  /** Instant (temps vidéo) de la conséquence : mort, pic de danger, objectif perdu. */
  eventMs: number | null;
  /** Délai entre la décision et la conséquence (s), affiché pendant le ralenti. */
  reactionSec: number | null;
};

export const BEAT_LABEL: Record<BeatKey, string> = { see: "Ce que tu vois", threat: "Le danger", fix: "La bonne option", rule: "À retenir" };

type TimelineFacts = {
  enemiesInvolved?: number;
  enemies?: string[] | { champion: string }[];
  alliesNear?: { champion: string; distance: number }[];
  nearestAlly?: { champion: string; distance: number } | null;
  levels?: { me: number; enemies: number | null };
  unspentGold?: number | null;
  wardsLast3min?: number;
  enemyHalf?: boolean;
  objectiveLost?: { label: string; after: number } | null;
  deathTimerSec?: number;
  tradedBack?: boolean;
  decision?: { basis: string; enemy: string | null; distance: number | null };
};

export type StoryInput = {
  kind: string;
  observations: string[];
  interpretation?: string | null;
  alternative: { label: string; conditions?: string | null } | null;
  advice: string;
  decisionMs: number;
  eventMs?: number | null;
  /** Preuves automatiques du moment (autoEvidence) : faits timeline, danger suivi… */
  evidence?: unknown;
  read?: MomentRead | null;
  refined?: RefinedDecision | null;
};

const clean = (s: string) =>
  s
    .replace(/^Image \d+\s*:\s*/i, "")
    .replace(/^\d{1,2}:\d{2} \(jeu\) : /, "")
    .replace(/\s*\((positions? estimées?|lecture expérimentale)\)/g, "")
    .trim();
const sentence = (s: string) => {
  const t = s.trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?…]$/.test(t) ? "" : ".") : "";
};
const firstSentence = (s: string) => (s.match(/^.*?[.!?](\s|$)/)?.[0] ?? s).trim();
const list = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`);
const cut = (s: string, n = 190) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");

function seeText(read: MomentRead | null | undefined, refined: RefinedDecision | null | undefined, obs: string[]): string {
  if (read) {
    const parts: string[] = [];
    // Seul un ennemi qui surgit près de toi compte (au-delà de ~3 500 unités, il ne menace pas la décision).
    const fog = read.enemies.find((e) => e.fromFog && e.inRange) ?? read.enemies.find((e) => e.fromFog && e.units <= NEAR_UNITS);
    if (fog) parts.push(`${fog.name ?? "Un ennemi"} sort du brouillard ${fog.dir}, à ${fr(fog.units)} unités de toi : encore invisible ${fog.visibleSec <= 0.5 ? "juste avant" : `il y a ${sec(fog.visibleSec)} s`}.`);
    const miss = read.missing.filter((m) => m.name);
    if (miss.length >= 2) {
      const longest = miss.find((m) => m.unseenSec != null)?.unseenSec;
      parts.push(`${list(miss.slice(0, 3).map((m) => m.name))} ne sont plus sur la minimap${longest ? ` depuis ${longest} s` : ""} : ils peuvent être tout près.`);
    } else if (miss.length === 1 && !fog) parts.push(`${miss[0]!.name} n'est plus visible${miss[0]!.unseenSec ? ` depuis ${miss[0]!.unseenSec} s` : ""}.`);
    const close = read.enemies.filter((e) => e.units <= NEAR_UNITS).slice(0, 5);
    if (!parts.length && close.length) {
      const e = close[0]!;
      const n = close.length;
      parts.push(`Sur la minimap : ${n} ennemi${n > 1 ? "s" : ""} près de toi, le plus proche${e.name ? ` (${e.name})` : ""} à ${fr(e.units)} unités ${e.dir}.`);
    }
    if (!parts.length) parts.push("Aucun ennemi visible sur la minimap autour de toi : l'information te manque.");
    return cut(parts.slice(0, 2).join(" "), 210);
  }
  if (refined?.enemy) return `${refined.enemy} arrive à portée${refined.fromFog ? " en sortant du brouillard" : ""} : c'est le signal pour reculer.`;
  const h = refined?.hp;
  if (h && h.halfMs != null)
    return `Regarde ta barre de vie : ${Math.round(h.fromHp * 100)} % au début du combat, sous la moitié ${sec((h.halfMs - h.fromMs) / 1000)} s plus tard. Le combat tourne mal.`;
  const o = obs.map(clean).find((x) => x && !/^écart d'or|^tué/i.test(x)) ?? obs.map(clean)[0];
  return o ? cut(sentence(o)) : "Revois les secondes avant : où étaient les ennemis, et lesquels ne voyais-tu pas ?";
}

const GENERIC_THREAT = "La position était exposée : un ennemi pouvait engager sans que tu puisses être aidé.";

function threatText(read: MomentRead | null | undefined, facts: TimelineFacts | undefined, ev: { danger?: { enemiesNear: number; alliesNear: number; missing: number; hp: number | null } } | undefined, interp: string | null | undefined, obs: string[]): string {
  if (read && (read.count.enemies > 0 || read.nearestAlly)) {
    const parts: string[] = [];
    const { allies, enemies } = read.count;
    if (enemies > 0) parts.push(`${enemies} ennemi${enemies > 1 ? "s" : ""} à portée d'engagement (~${fr(ENGAGE_UNITS)} unités) : ${allies} contre ${enemies}${enemies > allies ? ", tu es en infériorité" : ""}.`);
    const na = read.nearestAlly;
    if (na && na.units > HELP_UNITS) parts.push(`Ton allié le plus proche${na.name ? `, ${na.name},` : ""} est à ${fr(na.units)} unités : trop loin pour t'aider.`);
    else if (!na) parts.push("Aucun allié visible pour t'aider.");
    if (read.hp != null && read.hp < 0.5) parts.push(`Et tu n'as que ${Math.round(read.hp * 100)} % de vie.`);
    if (parts.length) return cut(parts.join(" "), 220);
  }
  if (facts?.enemiesInvolved) {
    const allies = (facts.alliesNear?.length ?? 0) + 1;
    const parts = [`${allies} contre ${facts.enemiesInvolved}${facts.enemiesInvolved > allies ? " : tu es en infériorité" : ""}.`];
    if (!facts.alliesNear?.length && facts.nearestAlly) parts.push(`Ton allié le plus proche, ${facts.nearestAlly.champion}, est à ~${fr(Math.round(facts.nearestAlly.distance / 100) * 100)} unités : trop loin pour t'aider.`);
    const gap = facts.levels?.enemies != null ? Math.round((facts.levels.enemies - facts.levels.me) * 10) / 10 : 0;
    if (gap >= 1) parts.push(`${sec(gap)} niveau${gap >= 2 ? "x" : ""} de retard sur eux.`);
    if (facts.enemyHalf && !facts.wardsLast3min) parts.push("Dans la moitié adverse, sans balise posée.");
    if (facts.unspentGold != null && facts.unspentGold >= 1300) parts.push(`${fr(facts.unspentGold)} or non dépensé en poche.`);
    return cut(parts.slice(0, 3).join(" "), 220);
  }
  if (ev?.danger) {
    const d = ev.danger;
    const parts: string[] = [];
    if (d.enemiesNear > d.alliesNear) parts.push(`${d.alliesNear + 1} contre ${d.enemiesNear} à portée d'engagement.`);
    if (d.missing >= 2) parts.push(`${d.missing} ennemis disparus de la minimap.`);
    if (d.hp != null && d.hp < 0.5) parts.push(`${Math.round(d.hp * 100)} % de vie.`);
    if (parts.length) return parts.join(" ");
  }
  if (interp) return cut(firstSentence(interp));
  const o = obs.map(clean)[1];
  return o ? cut(sentence(o)) : GENERIC_THREAT;
}

function consequenceText(kind: string, facts: TimelineFacts | undefined, ev: { type?: string; danger?: unknown; absence?: { kind: string } } | undefined): string | null {
  if (ev?.type === "tracked_risk") return "Pas de mort cette fois : contre un adversaire attentif, c'est la sanction";
  if (ev?.type === "riot_absence") return ev.absence?.kind === "FIGHT" ? "Combat perdu sans toi" : "Objectif perdu loin de toi";
  if (ev?.type === "riot_death" || ev?.type === "grey_screen" || kind === "DEATH") {
    const parts = ["Mort"];
    if (facts?.deathTimerSec && facts.deathTimerSec >= 10) parts.push(`${facts.deathTimerSec} s hors de la carte`);
    if (facts?.objectiveLost) parts.push(`${facts.objectiveLost.label} perdu ${facts.objectiveLost.after} s après`);
    else if (facts?.tradedBack) parts.push("échange : ton adversaire tombe aussi");
    return parts.join(" · ");
  }
  return null;
}

/** Leçon en 4 temps d'un moment (avec ou sans suivi), prête pour la vidéo et le site. */
export function buildStory(m: StoryInput): Story {
  const ev = (m.evidence ?? {}) as { type?: string; facts?: TimelineFacts; danger?: { enemiesNear: number; alliesNear: number; missing: number; hp: number | null }; absence?: { kind: string } };
  const read = m.read ?? null;
  const fix = m.alternative
    ? cut(`${sentence(m.alternative.label).replace(/\.$/, "")}${m.alternative.conditions ? ` — ${m.alternative.conditions.replace(/^si /, "si ")}` : ""}.`, 200)
    : "Pas d'alternative évidente : note l'information qui te manquait et revois la scène.";
  const h = m.refined?.hp;
  const hpLine = h
    ? `Ta vie fond : ${Math.round(h.fromHp * 100)} % → 0 en ${sec(h.dropSec)} s (~${Math.round((h.fromHp * 100) / Math.max(0.5, h.dropSec))} % par seconde)${h.halfMs != null ? ` ; sous 50 %, il te restait ${sec((h.deathMs - h.halfMs) / 1000)} s` : ""}.`
    : null;
  const rawThreat = threatText(read, ev.facts, ev, m.interpretation, m.observations);
  // Une phrase générique n'apporte rien à côté d'une mesure : on la retire.
  const threat = hpLine && rawThreat === GENERIC_THREAT ? "" : rawThreat;
  const beats: Beat[] = [
    { key: "see", label: BEAT_LABEL.see, text: seeText(read, m.refined, m.observations) },
    { key: "threat", label: BEAT_LABEL.threat, text: hpLine ? cut(`${hpLine} ${threat}`.trim(), 230) : threat },
    { key: "fix", label: BEAT_LABEL.fix, text: fix },
    { key: "rule", label: BEAT_LABEL.rule, text: cut(sentence(m.advice || "Revois les 10 secondes avant : quelle information te manquait ?"), 200) },
  ];
  // Deux temps identiques (mêmes faits) : le second est remplacé par l'interprétation.
  if (beats[0]!.text === beats[1]!.text && m.interpretation) beats[1]!.text = cut(firstSentence(m.interpretation));
  for (const b of beats) b.text = nb(b.text);
  const measures: StoryMeasures | null = read
    ? {
        me: read.me,
        rangeR: Math.round(ENGAGE_R * 10000) / 10000,
        enemies: read.enemies.filter((e) => e.units <= NEAR_UNITS).slice(0, 5).map(({ name, x, y, units: u, inRange, fromFog }) => ({ name, x, y, units: u, inRange, fromFog })),
        nearestAlly: read.nearestAlly ? { name: read.nearestAlly.name, x: read.nearestAlly.x, y: read.nearestAlly.y, units: read.nearestAlly.units } : null,
        missing: read.missing.filter((x): x is ReadMissing & { x: number; y: number } => x.x != null && x.y != null).slice(0, 4).map(({ name, x, y, unseenSec }) => ({ name, x, y, unseenSec })),
        count: read.count,
        hp: read.hp,
      }
    : null;
  const eventMs = m.eventMs ?? null;
  return {
    version: STORY_VERSION,
    beats,
    measures,
    consequence: consequenceText(m.kind, ev.facts, ev),
    eventMs,
    reactionSec: eventMs != null && eventMs > m.decisionMs ? Math.round((eventMs - m.decisionMs) / 100) / 10 : null,
  };
}

/** Leçon d'un moment enregistré : celle de l'analyse si présente, sinon reconstruite (moments manuels compris). */
export function storyOf(m: { kind: string; decisionMs: number; endMs: number; advice: string; interpretation?: string | null; alternatives: unknown; autoEvidence?: unknown; observations: { text: string }[] }): Story {
  const saved = (m.autoEvidence as { story?: Story } | null)?.story;
  if (saved && Array.isArray(saved.beats) && saved.beats.length) return saved;
  const alt = (Array.isArray(m.alternatives) ? m.alternatives : [])[0] as { label: string; conditions?: string } | undefined;
  const ev = m.autoEvidence as { deathVideoMs?: number; eventVideoMs?: number } | null;
  return buildStory({
    kind: m.kind,
    observations: m.observations.map((o) => o.text),
    interpretation: m.interpretation,
    alternative: alt ?? null,
    advice: m.advice,
    decisionMs: m.decisionMs,
    eventMs: ev?.deathVideoMs ?? ev?.eventVideoMs ?? null,
    evidence: m.autoEvidence,
  });
}

/**
 * Mesures précises du moment, en phrases courtes, pour l'IA (elles font foi) :
 * instant de la décision et sur quoi il repose, chute de vie, ennemis à portée avec distances, ennemis disparus,
 * allié le plus proche, rapport de force. `fmt` formate un instant vidéo (ex. « 01:27 (jeu 14:02) »).
 */
export function measuredFacts(read: MomentRead | null, refined: RefinedDecision | null, deathMs: number, fmt: (ms: number) => string): string[] {
  const out: string[] = [];
  const plain = (n: number) => n.toLocaleString("fr-FR").replace(/[  ]/g, " ");
  if (refined) {
    const why =
      refined.basis === "hp_drop"
        ? "passage de ta vie sous 50 % (barre de vie lue à l'image)"
        : refined.basis === "tracked_then_hp"
        ? `ennemis à portée d'engagement depuis ${fmt(refined.entryMs)} (minimap), puis ta vie passe sous 50 % (barre de vie)`
        : refined.basis === "tracked_already_close"
        ? `${refined.enemy ?? "un ennemi"} déjà à portée d'engagement depuis 10 s (minimap)`
        : `${refined.enemy ?? "un ennemi"} entre à portée d'engagement${refined.fromFog ? " en sortant du brouillard" : ""} (minimap)`;
    out.push(`Instant de la décision mesuré : ${fmt(refined.decisionMs)}, soit ${sec((deathMs - refined.decisionMs) / 1000)} s avant la mort — ${why}.`);
  }
  const h = refined?.hp;
  if (h)
    out.push(
      `Barre de vie : ${Math.round(h.fromHp * 100)} % à ${fmt(h.fromMs)}, 0 à ${fmt(h.deathMs)} (${sec(h.dropSec)} s, ~${Math.round((h.fromHp * 100) / Math.max(0.5, h.dropSec))} % par seconde)${h.halfMs != null ? ` ; sous 50 % à ${fmt(h.halfMs)}` : ""}.`,
    );
  if (read) {
    const near = read.enemies.filter((e) => e.units <= NEAR_UNITS);
    out.push(
      `Minimap à ${fmt(read.atMs)} (portée d'engagement ≈ ${plain(ENGAGE_UNITS)} unités) : ${read.count.allies} de ton côté (toi compris) contre ${read.count.enemies} ennemi(s) à portée.`,
    );
    for (const e of near.slice(0, 5))
      out.push(
        `- ${e.name ?? "Ennemi"} ${e.dir}, à ${plain(e.units)} unités${e.inRange ? " (à portée)" : ""}${e.fromFog ? `, sorti du brouillard il y a ${sec(e.visibleSec)} s` : ""}.`,
      );
    if (read.nearestAlly) out.push(`- Allié le plus proche : ${read.nearestAlly.name ?? "un allié"} à ${plain(read.nearestAlly.units)} unités${read.nearestAlly.units > 2500 ? " (trop loin pour aider)" : ""}.`);
    const miss = read.missing.filter((m) => m.unseenSec != null).slice(0, 5);
    if (miss.length) out.push(`- Ennemis non vus sur la minimap : ${miss.map((m) => `${m.name} (depuis ${sec(m.unseenSec!)} s)`).join(", ")}.`);
    if (read.hp != null && !h) out.push(`- Vie lue à l'écran : ${Math.round(read.hp * 100)} %.`);
  }
  return out;
}
