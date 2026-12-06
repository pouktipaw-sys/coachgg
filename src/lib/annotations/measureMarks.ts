// Mesures d'un moment (lecture précise de la minimap, momentStory) mises en forme pour le lecteur du site :
// la loupe minimap les dessine pendant le ralenti et la pause, révélées une à une comme dans la récap vidéo.
import type { RefinedDecision, StoryMeasures } from "@/lib/analysis/momentStory";

type P = { x: number; y: number };
const nb = (n: number) => n.toLocaleString("fr-FR").replace(/[  ]/g, " ");
const HELP_UNITS = 2500;

export type MeasureMark =
  | { kind: "me"; at: P; label: string; delay: number }
  | { kind: "range"; at: P; r: number; label: string; delay: number }
  | { kind: "enemy"; at: P; from: P; label: string; inRange: boolean; fromFog: boolean; delay: number }
  | { kind: "ally"; at: P; from: P; label: string; far: boolean; delay: number }
  | { kind: "ghost"; at: P; label: string; delay: number };

export type MeasureView = {
  marks: MeasureMark[];
  /** Rapport de force à portée, ex. « 1 CONTRE 2 ». */
  badge: { text: string; tone: "bad" | "even" | "good" } | null;
};

/** Ordre de révélation (ms depuis le début de la pause) : toi et ta portée, puis les ennemis, les disparus, l'allié, le bilan. */
export const REVEAL = { me: 0, range: 250, enemy: 650, ghost: 1300, ally: 1700, badge: 2100 } as const;

export function measureView(m: StoryMeasures): MeasureView {
  const marks: MeasureMark[] = [
    { kind: "me", at: m.me, label: "Toi", delay: REVEAL.me },
    { kind: "range", at: m.me, r: m.rangeR, label: "portée ~1 400", delay: REVEAL.range },
  ];
  m.enemies.forEach((e, i) =>
    marks.push({
      kind: "enemy",
      at: { x: e.x, y: e.y },
      from: m.me,
      label: `${e.name ?? "Ennemi"} · ${nb(e.units)}${e.fromFog ? " · sort du brouillard" : ""}`,
      inRange: e.inRange,
      fromFog: e.fromFog,
      delay: REVEAL.enemy + i * 220,
    }),
  );
  m.missing.forEach((g, i) =>
    marks.push({ kind: "ghost", at: { x: g.x, y: g.y }, label: `${g.name} ?${g.unseenSec != null ? ` ${Math.round(g.unseenSec)} s` : ""}`, delay: REVEAL.ghost + i * 150 }),
  );
  if (m.nearestAlly) {
    const far = m.nearestAlly.units > HELP_UNITS;
    marks.push({
      kind: "ally",
      at: { x: m.nearestAlly.x, y: m.nearestAlly.y },
      from: m.me,
      label: `${m.nearestAlly.name ?? "Allié"} · ${nb(m.nearestAlly.units)}${far ? " · trop loin" : ""}`,
      far,
      delay: REVEAL.ally,
    });
  }
  const { allies, enemies } = m.count;
  const badge = enemies > 0 ? { text: `${allies} CONTRE ${enemies}`, tone: (enemies > allies ? "bad" : enemies === allies ? "even" : "good") as "bad" | "even" | "good" } : null;
  return { marks, badge };
}

/** Opacité d'une mesure révélée à `delay` ms, avec un fondu de 250 ms. */
export function revealOpacity(delay: number, elapsedMs: number) {
  return Math.max(0, Math.min(1, (elapsedMs - delay) / 250));
}

/**
 * Fenêtre où la loupe est visible en lecture : les 1,5 s qui précèdent la décision (pendant le ralenti)
 * jusqu'à 0,6 s après. Pendant la pause, elle reste affichée (horloge locale de la pause).
 */
export function lensWindow(decisionMs: number) {
  return { startMs: decisionMs - 1500, endMs: decisionMs + 600 };
}

/** Horloge de révélation : temps de pause si en pause, sinon temps écoulé depuis l'ouverture de la fenêtre (×1,5 : ralenti). */
export function lensClock(decisionMs: number, tMs: number, pauseElapsedMs: number | null) {
  if (pauseElapsedMs != null) return pauseElapsedMs + 1500 * 1.5;
  return Math.max(0, (tMs - lensWindow(decisionMs).startMs) * 1.5);
}

export type HpChart = {
  /** Courbe complète lue sur l'interface ([ms, 0..1]) ; à défaut, les 3 points mesurés. */
  curve: { t: number; v: number }[];
  /** Repères étiquetés : début du combat, passage sous 50 %, mort. */
  marks: { t: number; v: number; label: string }[];
  measured: boolean;
};

/** Chute de vie mesurée pour le graphe de la pause : vraie courbe si elle est enregistrée (analyses récentes). */
export function hpChart(refined: RefinedDecision | null | undefined): HpChart | null {
  const h = refined?.hp;
  if (!h) return null;
  const marks = [{ t: h.fromMs, v: h.fromHp, label: `${Math.round(h.fromHp * 100)} %` }];
  if (h.halfMs != null) marks.push({ t: h.halfMs, v: 0.5, label: "50 %" });
  marks.push({ t: h.deathMs, v: 0, label: "0" });
  const series = (h.series ?? []).filter(([t]) => t <= h.deathMs);
  return series.length >= 4
    ? { curve: series.map(([t, v]) => ({ t, v })), marks, measured: true }
    : { curve: marks.map(({ t, v }) => ({ t, v })), marks, measured: false };
}

export type LabelBox = { x: number; y: number; w: number; h: number };

/**
 * Place les étiquettes de la loupe sans qu'elles se recouvrent ni cachent les points (toi, ennemis…) :
 * pour chacune, essaie à droite, à gauche, au-dessus puis en dessous de son point, et garde la première place libre
 * dans la loupe ; à défaut, la moins encombrée. `points` : centres à ne pas couvrir (rayon `r`). Ordre = priorité.
 */
export function placeLabels(
  items: { x: number; y: number; w: number }[],
  side: number,
  points: { x: number; y: number; r: number }[],
  h = 14,
  gap = 9,
  reserved: LabelBox[] = [],
): LabelBox[] {
  const placed: LabelBox[] = [];
  const hits = (b: LabelBox) =>
    [...reserved, ...placed].reduce((n, p) => n + (b.x < p.x + p.w && b.x + b.w > p.x && b.y < p.y + p.h && b.y + b.h > p.y ? 1 : 0), 0) +
    points.reduce((n, c) => {
      const cx = Math.max(b.x, Math.min(c.x, b.x + b.w));
      const cy = Math.max(b.y, Math.min(c.y, b.y + b.h));
      return n + (Math.hypot(cx - c.x, cy - c.y) < c.r ? 1 : 0);
    }, 0);
  const inside = (b: LabelBox) => b.x >= 2 && b.y >= 2 && b.x + b.w <= side - 2 && b.y + b.h <= side - 2;
  const clamp = (b: LabelBox): LabelBox => ({ ...b, x: Math.max(2, Math.min(b.x, side - b.w - 2)), y: Math.max(2, Math.min(b.y, side - b.h - 2)) });
  for (const it of items) {
    // Au plus près d'abord (à côté du point), puis de plus en plus loin (relié au point par un trait) : utile quand
    // tout se passe dans un coin de la carte.
    const c: LabelBox[] = [];
    for (const d of [0, 20, 40, 64]) {
      c.push(
        { x: it.x + gap + d, y: it.y - h - 2 - d * 0.6, w: it.w, h },
        { x: it.x + gap + d, y: it.y + 2 + d * 0.6, w: it.w, h },
        { x: it.x - gap - it.w - d, y: it.y - h - 2 - d * 0.6, w: it.w, h },
        { x: it.x - gap - it.w - d, y: it.y + 2 + d * 0.6, w: it.w, h },
        { x: it.x - it.w / 2, y: it.y - gap - h - 4 - d, w: it.w, h },
        { x: it.x - it.w / 2, y: it.y + gap + 4 + d, w: it.w, h },
        { x: it.x - it.w - gap - d, y: it.y - h / 2, w: it.w, h },
        { x: it.x + gap + d, y: it.y - h / 2, w: it.w, h },
      );
    }
    const free = c.find((b) => inside(b) && hits(b) === 0) ?? c.map(clamp).find((b) => hits(b) === 0);
    const best = free ?? c.map(clamp).reduce((a, b) => (hits(b) < hits(a) ? b : a));
    placed.push(best);
  }
  return placed;
}

/** Une étiquette posée loin de son point mérite un trait de rappel : point d'attache sur le bord de la case, ou null. */
export function leader(anchor: { x: number; y: number }, box: LabelBox, minGap = 16): { x: number; y: number } | null {
  const cx = Math.max(box.x, Math.min(anchor.x, box.x + box.w));
  const cy = Math.max(box.y, Math.min(anchor.y, box.y + box.h));
  return Math.hypot(cx - anchor.x, cy - anchor.y) > minGap ? { x: cx, y: cy } : null;
}
