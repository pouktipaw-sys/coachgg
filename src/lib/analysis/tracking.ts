// Suivi des champions sur la minimap (analysis/track.py, modèle de vision maison) → trajets RÉELS,
// score de danger seconde par seconde et erreurs de placement SANS mort. Fonctions pures, testées.
//
// Garde-fous :
//  • Le score de danger est une ESTIMATION (règles pondérées), signalée comme telle ; jamais « confiance élevée ».
//  • Un ennemi invisible n'est pas un ennemi absent : on parle d'ennemis « non vus depuis X s ».
//  • Les moments déjà couverts par une mort (15 s avant → réapparition) ne sont pas dupliqués.
import { z } from "zod";
import type { Proposal } from "./rules";
import { withPlays, type Trail } from "@/lib/riot/timelineFacts";
import { PLAYS, playById, routeLabel, type Play } from "@/lib/coaching/plays";

/** Coups nommés d'un placement risqué : ennemis disparus → suivre le jungler et la vision ; sinon → spacing. */
export function riskPlays(missing: number): Play[] {
  const ids = missing >= 2 ? ["jungle-tracking", "no-facecheck"] : ["spacing", "disengage"];
  return ids.map((id) => playById(id)).filter((p): p is Play => !!p && PLAYS.includes(p));
}

export const TRACKING_VERSION = "track-0.1.0";

const point = z.tuple([z.number(), z.number(), z.number(), z.number()]).rest(z.number());
export const trackOutputSchema = z.object({
  version: z.string(),
  fps: z.number().positive(),
  frames: z.number().int(),
  iconSize: z.number().nullable(),
  tracks: z.record(z.string(), z.array(point)),
  teams: z.object({ self: z.array(point), ally: z.array(point), enemy: z.array(point) }).nullable(),
  hp: z.array(z.tuple([z.number(), z.number()])).nullable(),
  stats: z.object({ detections: z.number(), perFrame: z.number(), roster: z.number(), coverage: z.record(z.string(), z.number()), hud: z.record(z.string(), z.unknown()) }).passthrough(),
});
export type TrackOutput = z.infer<typeof trackOutputSchema>;

export type RosterEntry = { champion: string; team: "ally" | "enemy"; self: boolean };
type P = { x: number; y: number };

/** Vue « instant par instant » : toi, alliés et ennemis vus (identifiés ou non), vie. Temps en secondes vidéo. */
export type Snapshot = { t: number; me: P | null; allies: (P & { name?: string })[]; enemies: (P & { name?: string })[]; hp: number | null; missing: number; missingNames: string[] };

const SEEN_WINDOW = 0.6; // une position vue il y a moins de 0,6 s compte comme « visible maintenant »
const MISSING_AFTER = 8; // ennemi non vu depuis 8 s = « disparu »

function lastBefore<T extends readonly number[]>(pts: T[], t: number, maxAge: number): T | null {
  // pts triés par temps : recherche dichotomique du dernier point ≤ t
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
  if (best < 0) return null;
  return t - pts[best]![0]! <= maxAge ? pts[best]! : null;
}

/** Instantanés à pas régulier (1 par seconde par défaut) sur toute la vidéo. */
export function snapshots(tr: TrackOutput, roster: RosterEntry[], stepSec = 1): Snapshot[] {
  const out: Snapshot[] = [];
  const end = tr.frames / tr.fps;
  const named = roster.length > 0 && Object.keys(tr.tracks).length > 0;
  const me = roster.find((r) => r.self)?.champion;
  const enemies = roster.filter((r) => r.team === "enemy").map((r) => r.champion);
  const allies = roster.filter((r) => r.team === "ally" && !r.self).map((r) => r.champion);
  const hp = tr.hp ?? [];
  for (let t = stepSec; t <= end; t += stepSec) {
    const h = lastBefore(hp, t, 1.5);
    if (named) {
      const pos = (c: string) => {
        const p = lastBefore(tr.tracks[c] ?? [], t, SEEN_WINDOW);
        return p ? { x: p[1]!, y: p[2]!, name: c } : null;
      };
      const seen = enemies.map(pos).filter((p): p is NonNullable<typeof p> => !!p);
      const missingNames = enemies.filter((c) => !lastBefore(tr.tracks[c] ?? [], t, MISSING_AFTER));
      out.push({ t, me: me ? pos(me) : null, allies: allies.map(pos).filter((p): p is NonNullable<typeof p> => !!p), enemies: seen, hp: h ? h[1] : null, missing: missingNames.length, missingNames });
    } else if (tr.teams) {
      const at = (list: number[][], age: number) => list.filter((p) => p[0]! <= t + 1e-6 && t - p[0]! <= age);
      const lastFrame = (list: number[][]) => {
        const recent = at(list, SEEN_WINDOW);
        const tmax = Math.max(-1, ...recent.map((p) => p[0]!));
        return recent.filter((p) => p[0] === tmax).map((p) => ({ x: p[1]!, y: p[2]! }));
      };
      // Sans noms : « disparus » = 5 − le plus grand nombre d'ennemis vus en même temps sur les 8 dernières secondes.
      const window = at(tr.teams.enemy, MISSING_AFTER);
      const perFrame = new Map<number, number>();
      for (const p of window) perFrame.set(p[0]!, (perFrame.get(p[0]!) ?? 0) + 1);
      const maxSeen = Math.min(5, Math.max(0, ...perFrame.values()));
      const meP = lastFrame(tr.teams.self)[0] ?? null;
      out.push({ t, me: meP, allies: lastFrame(tr.teams.ally), enemies: lastFrame(tr.teams.enemy), hp: h ? h[1] : null, missing: 5 - maxSeen, missingNames: [] });
    }
  }
  return out;
}

/** Avancée dans la moitié ennemie : 0 = ta base, 1 = base adverse (bleu en bas à gauche de la minimap). */
export function progressOf(p: P, side: 100 | 200) {
  const blue = (p.x + (1 - p.y)) / 2;
  return side === 100 ? blue : 1 - blue;
}

const NEAR = 0.1; // 10 % de la carte ≈ 1 500 unités : portée d'engagement (sorts + Flash)
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

export type Danger = { t: number; score: number; reasons: string[]; enemiesNear: number; alliesNear: number; missing: number; depth: number; hp: number | null };

/**
 * Danger estimé (0..1) d'un instant : ennemis proches en surnombre, ennemis disparus alors que tu es avancé,
 * vie basse au contact. Pondérations réglées à la main (logistique) : ESTIMATION, pas une certitude.
 */
export function danger(s: Snapshot, side: 100 | 200): Danger | null {
  if (!s.me) return null;
  const depth = progressOf(s.me, side) - 0.5;
  const enemiesNear = s.enemies.filter((e) => dist(e, s.me!) <= NEAR).length;
  const alliesNear = s.allies.filter((a) => dist(a, s.me!) <= NEAR).length;
  const deep = Math.max(0, Math.min(1, (depth + 0.02) / 0.15)); // 0 de ton côté, 1 bien avancé chez l'ennemi
  const hpLow = s.hp != null && s.hp < 0.35;
  const outnumber = Math.max(0, enemiesNear - alliesNear);
  const z =
    -3.2 +
    1.25 * outnumber +
    0.45 * enemiesNear +
    (outnumber > 0 ? 0.8 * deep : 0) + // en infériorité ET loin de tes tours : pas de repli sûr
    0.55 * Math.max(0, s.missing - 1) * deep +
    (hpLow && enemiesNear > 0 ? 1.8 : 0) +
    (s.hp != null && s.hp < 0.2 ? 0.9 * deep : 0) -
    0.35 * alliesNear;
  const score = 1 / (1 + Math.exp(-z));
  const reasons: string[] = [];
  if (enemiesNear > 0 && outnumber > 0) reasons.push(`${enemiesNear} ennemi${enemiesNear > 1 ? "s" : ""} à portée d'engagement pour ${alliesNear ? `${alliesNear} allié${alliesNear > 1 ? "s" : ""}` : "aucun allié"}`);
  if (s.missing >= 2 && depth > -0.02) reasons.push(`${s.missing} ennemis non vus depuis plus de ${MISSING_AFTER} s${s.missingNames.length ? ` (${s.missingNames.slice(0, 4).join(", ")})` : ""} alors que tu es ${depth > 0.08 ? "avancé dans la moitié ennemie" : "au niveau de la rivière"}`);
  if (hpLow && enemiesNear > 0) reasons.push(`vie à ${Math.round(s.hp! * 100)} % avec un ennemi au contact`);
  else if (s.hp != null && s.hp < 0.2 && depth > 0) reasons.push(`vie à ${Math.round(s.hp * 100)} % loin de ta base`);
  return { t: s.t, score, reasons, enemiesNear, alliesNear, missing: s.missing, depth, hp: s.hp };
}

export type RiskyMoment = { startT: number; peakT: number; endT: number; peak: Danger; me: P; enemies: (P & { name?: string })[]; allies: (P & { name?: string })[] };

/**
 * Erreurs de placement sans mort : danger ≥ seuil pendant au moins 2 s, hors des 15 s qui précèdent une mort
 * (déjà analysée) et jusqu'à la réapparition. Au plus `max` moments, 45 s d'écart minimum, les plus dangereux d'abord.
 */
export function riskyMoments(snaps: Snapshot[], side: 100 | 200, deathsSec: number[], opts: { threshold?: number; minSec?: number; max?: number } = {}): RiskyMoment[] {
  const thr = opts.threshold ?? 0.62;
  const minSec = opts.minSec ?? 2;
  const max = opts.max ?? 6;
  const blocked = (t: number) => deathsSec.some((d) => t >= d - 15 && t <= d + 20);
  const runs: { from: number; to: number; best: { d: Danger; s: Snapshot } }[] = [];
  let cur: (typeof runs)[number] | null = null;
  for (const s of snaps) {
    const d = blocked(s.t) ? null : danger(s, side);
    if (d && d.score >= thr && d.reasons.length) {
      if (cur && s.t - cur.to <= 2.5) {
        cur.to = s.t;
        if (d.score > cur.best.d.score) cur.best = { d, s };
      } else {
        cur = { from: s.t, to: s.t, best: { d, s } };
        runs.push(cur);
      }
    } else if (cur && s.t - cur.to > 2.5) cur = null;
  }
  const picked: RiskyMoment[] = [];
  for (const r of runs.filter((r) => r.to - r.from + 1 >= minSec).sort((a, b) => b.best.d.score - a.best.d.score)) {
    if (picked.length >= max) break;
    if (picked.some((p) => Math.abs(p.peakT - r.best.s.t) < 45)) continue;
    picked.push({ startT: r.from, peakT: r.best.s.t, endT: r.to, peak: r.best.d, me: r.best.s.me!, enemies: r.best.s.enemies, allies: r.best.s.allies });
  }
  return picked.sort((a, b) => a.peakT - b.peakT);
}

/** Trajets réels (suivis sur la minimap) entre deux instants vidéo (ms), au format des schémas. */
export function trackedTrails(tr: TrackOutput, list: { champion: string; style: Trail["style"]; label: string }[], fromMs: number, toMs: number): Trail[] {
  const out: Trail[] = [];
  for (const c of list) {
    const pts = (tr.tracks[c.champion] ?? []).filter((p) => p[0]! * 1000 >= fromMs && p[0]! * 1000 <= toMs);
    if (pts.length < 2) continue;
    const step = Math.max(1, Math.ceil(pts.length / 120));
    const kept = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).slice(-120);
    out.push({ style: c.style, label: c.label, points: kept.map((p) => ({ x: Math.round(p[1]! * 1000) / 1000, y: Math.round(p[2]! * 1000) / 1000 })), times: kept.map((p) => Math.round(p[0]! * 1000)) });
  }
  return out;
}

/** Ce que le suivi a vu juste avant une mort (pour enrichir le moment « mort »). */
export function deathVision(snaps: Snapshot[], deathSec: number, side: 100 | 200): string[] {
  const before = snaps.filter((s) => s.t >= deathSec - 6 && s.t <= deathSec - 1 && s.me);
  if (!before.length) return [];
  const worst = before.map((s) => danger(s, side)).filter((d): d is Danger => !!d).sort((a, b) => b.score - a.score)[0];
  if (!worst) return [];
  const facts = [`Suivi minimap (${Math.round(deathSec - worst.t)} s avant la mort) : ${worst.enemiesNear} ennemi(s) visible(s) à portée, ${worst.alliesNear} allié(s) à portée, ${worst.missing} ennemi(s) non vu(s) depuis plus de ${MISSING_AFTER} s.`];
  if (worst.hp != null) facts.push(`Vie lue à l'écran à ce moment : ${Math.round(worst.hp * 100)} % (lecture expérimentale).`);
  return facts;
}

/** Point de repli : vers ta base, à 15 % de la carte du point dangereux. */
export function retreatPoint(p: P, side: 100 | 200): P {
  const base = side === 100 ? { x: 0.06, y: 0.94 } : { x: 0.94, y: 0.06 };
  const d = Math.hypot(base.x - p.x, base.y - p.y) || 1;
  const k = Math.min(1, 0.15 / d);
  return { x: Math.round((p.x + (base.x - p.x) * k) * 1000) / 1000, y: Math.round((p.y + (base.y - p.y) * k) * 1000) / 1000 };
}

/** Erreur de placement sans mort → moment de coaching avec schéma (toi, ennemis vus, repli, trajets réels). */
export function riskyProposal(m: RiskyMoment, opts: { durationMs: number; side: 100 | 200; trails: Trail[] }): Proposal | null {
  const peakMs = Math.round(m.peakT * 1000);
  const startMs = Math.round(m.startT * 1000);
  if (startMs < 3000 || peakMs > opts.durationMs - 1000) return null;
  const decisionMs = startMs;
  const contextStartMs = Math.max(0, decisionMs - 8000);
  const endMs = Math.min(opts.durationMs, Math.max(peakMs, Math.round(m.endT * 1000)) + 4000);
  const win = { startMs: Math.max(0, decisionMs - 1000), endMs };
  const safe = retreatPoint(m.me, opts.side);
  const pctScore = Math.round(m.peak.score * 100);
  const annotations: Proposal["annotations"] = [
    { type: "zone", style: "danger", space: "MINIMAP", ...win, geometry: { center: { x: m.me.x, y: m.me.y }, r: 0.1 }, label: "Zone dangereuse" },
    { type: "highlight", style: "actual", space: "MINIMAP", ...win, geometry: { at: { x: m.me.x, y: m.me.y }, r: 0.045 }, label: "Toi" },
    ...m.enemies.filter((e) => Math.hypot(e.x - m.me.x, e.y - m.me.y) <= 0.2).map((e) => ({ type: "highlight" as const, style: "enemy" as const, space: "MINIMAP" as const, ...win, geometry: { at: { x: e.x, y: e.y }, r: 0.035 }, label: (e.name ?? "Ennemi").slice(0, 20) })),
    { type: "arrow", style: "alternative", space: "MINIMAP", startMs: decisionMs, endMs, geometry: { from: { x: m.me.x, y: m.me.y }, to: safe }, label: routeLabel(riskPlays(m.peak.missing), ["tower", "fountain"], "Repli conseillé") },
    ...opts.trails
      .filter((t) => t.times[0]! < opts.durationMs)
      .map((t) => ({ type: "path" as const, style: t.style === "enemy" ? ("enemy" as const) : t.style === "ally" ? ("ally" as const) : ("actual" as const), space: "MINIMAP" as const, startMs: Math.max(0, t.times[0]!), endMs: Math.min(opts.durationMs, t.times.at(-1)! + 3000), geometry: { points: t.points, times: t.times }, label: t.label.slice(0, 40) })),
  ];
  const missingTxt = m.peak.missing >= 2 ? `${m.peak.missing} ennemis disparus` : null;
  const outTxt = m.peak.enemiesNear > m.peak.alliesNear ? `en infériorité (${m.peak.enemiesNear} contre ${m.peak.alliesNear + 1})` : null;
  const title = `Placement risqué sans mort : ${[outTxt, missingTxt].filter(Boolean).join(", ") || "position exposée"}`;
  return {
    recommendation: {
      kind: "MISTAKE",
      category: "POSITIONING",
      title: title.slice(0, 110),
      contextStartMs,
      slowdownStartMs: Math.max(contextStartMs, decisionMs - 1500),
      decisionMs,
      endMs,
      slowdownRate: 0.5,
      observations: [
        ...m.peak.reasons.map((r) => r.charAt(0).toUpperCase() + r.slice(1) + "."),
        `Danger estimé : ${pctScore} % pendant ${Math.max(2, Math.round(m.endT - m.startT + 1))} s (suivi des champions sur la minimap, ${TRACKING_VERSION}).`,
      ].slice(0, 8),
      interpretation:
        "Tu t'es exposé sans en payer le prix cette fois : contre un adversaire attentif, cette position se termine souvent par une mort ou un Flash gaspillé. À vérifier : un allié hors de la minimap ou une information que tu avais (sort clé de l'ennemi utilisé) pouvait justifier la prise de risque.",
      alternatives: [
        { label: "Reculer vers ta zone sûre ou attendre tes alliés", conditions: "tant que les ennemis disparus ne sont pas revus ou que le surnombre persiste", limits: "positions lues sur la minimap (expérimental) ; danger estimé par des règles" },
        ...riskPlays(m.peak.missing).map((p) => ({ label: `${p.name} — ${p.definition}`.slice(0, 200), conditions: p.when, limits: p.limit })),
      ].slice(0, 4),
      confidence: "LOW",
      confidenceReason: "Positions lues sur la minimap par le modèle de vision CoachGG (expérimental) ; le danger est une estimation, pas un fait mesuré par Riot.",
      advice: withPlays(m.peak.missing >= 2 ? "Quand 2 ennemis ou plus ont disparu de la minimap, recule d'un cran avant d'avancer : c'est souvent eux qui t'attendent." : "Avant d'avancer, compte les ennemis à portée et tes alliés : en infériorité, recule d'abord.", riskPlays(m.peak.missing)),
      clipId: null,
    },
    annotations,
    evidence: { type: "tracked_risk", eventVideoMs: peakMs, flags: ["risky_position"], danger: { score: m.peak.score, enemiesNear: m.peak.enemiesNear, alliesNear: m.peak.alliesNear, missing: m.peak.missing, hp: m.peak.hp } },
    sheet: null,
  };
}

export function direction(dx: number, dy: number) {
  const a = (Math.atan2(-dy, dx) * 180) / Math.PI; // y vers le bas sur la minimap : nord = y négatif
  const names = ["à l'est", "au nord-est", "au nord", "au nord-ouest", "à l'ouest", "au sud-ouest", "au sud", "au sud-est"];
  return names[Math.round(((a + 360) % 360) / 45) % 8]!;
}

/**
 * Résumé texte des positions suivies dans les secondes avant un instant (pour l'IA) : distance (unités de jeu)
 * et direction de chaque ennemi vu, alliés à portée, ennemis non vus. Une ligne par seconde.
 */
export function trackingBrief(snaps: Snapshot[], atSec: number, seconds = 6): string[] {
  const units = (d: number) => `${Math.round((d * 14900) / 100) * 100} unités`;
  return snaps
    .filter((s) => s.t >= atSec - seconds && s.t < atSec && s.me)
    .map((s) => {
      const me = s.me!;
      const enemies = s.enemies
        .map((e) => ({ e, d: Math.hypot(e.x - me.x, e.y - me.y) }))
        .sort((a, b) => a.d - b.d)
        .map(({ e, d }) => `${e.name ?? "ennemi"} à ${units(d)} ${direction(e.x - me.x, e.y - me.y)}`);
      const allies = s.allies.filter((a) => Math.hypot(a.x - me.x, a.y - me.y) <= NEAR).map((a) => a.name ?? "allié");
      const parts = [
        `toi en (${me.x.toFixed(2)} ; ${me.y.toFixed(2)})`,
        enemies.length ? `ennemis vus : ${enemies.join(", ")}` : "aucun ennemi visible",
        allies.length ? `alliés à portée : ${allies.join(", ")}` : "aucun allié à portée",
        s.missing ? `${s.missing} ennemi(s) non vu(s) depuis plus de ${MISSING_AFTER} s${s.missingNames.length ? ` (${s.missingNames.join(", ")})` : ""}` : null,
        s.hp != null ? `vie ${Math.round(s.hp * 100)} %` : null,
      ].filter(Boolean);
      return `−${Math.round(atSec - s.t)} s : ${parts.join(" ; ")}`;
    });
}
