import { describe, expect, it } from "vitest";
import { hpChart, lensClock, lensWindow, measureView, revealOpacity, REVEAL } from "@/lib/annotations/measureMarks";
import type { StoryMeasures } from "@/lib/analysis/momentStory";

const m: StoryMeasures = {
  me: { x: 0.6, y: 0.4 }, rangeR: 0.094,
  enemies: [{ name: "Zed", x: 0.66, y: 0.36, units: 1100, inRange: true, fromFog: true }, { name: null, x: 0.7, y: 0.5, units: 2300, inRange: false, fromFog: false }],
  nearestAlly: { name: "Lulu", x: 0.4, y: 0.62, units: 4400 },
  missing: [{ name: "Nami", x: 0.92, y: 0.32, unseenSec: 14.6 }],
  count: { allies: 1, enemies: 2 }, hp: 0.3,
};

describe("mesures dessinées dans le lecteur", () => {
  it("met en forme chaque mesure, dans l'ordre de révélation", () => {
    const v = measureView(m);
    expect(v.marks.map((x) => x.kind)).toEqual(["me", "range", "enemy", "enemy", "ghost", "ally"]);
    const labels = v.marks.map((x) => x.label);
    expect(labels).toContain("Zed · 1 100 · sort du brouillard");
    expect(labels).toContain("Ennemi · 2 300");
    expect(labels).toContain("Nami ? 15 s");
    expect(labels).toContain("Lulu · 4 400 · trop loin");
    expect(v.badge).toEqual({ text: "1 CONTRE 2", tone: "bad" });
    const delays = v.marks.map((x) => x.delay);
    expect([...delays].sort((a, b) => a - b)).toEqual(delays);
  });

  it("pas de bilan sans ennemi à portée ; égalité signalée", () => {
    expect(measureView({ ...m, count: { allies: 1, enemies: 0 } }).badge).toBeNull();
    expect(measureView({ ...m, count: { allies: 2, enemies: 2 } }).badge?.tone).toBe("even");
  });

  it("révèle progressivement en lecture et tout montre pendant la pause", () => {
    expect(revealOpacity(REVEAL.enemy, 0)).toBe(0);
    expect(revealOpacity(REVEAL.enemy, REVEAL.enemy + 125)).toBe(0.5);
    const w = lensWindow(10_000);
    expect(w).toEqual({ startMs: 8500, endMs: 10_600 });
    expect(lensClock(10_000, 8500, null)).toBe(0);
    expect(lensClock(10_000, 10_000, null)).toBeGreaterThan(REVEAL.badge);
    expect(lensClock(10_000, 10_000, 0)).toBeGreaterThan(REVEAL.badge);
  });

  it("graphe de vie : courbe complète si elle est mesurée, sinon les 3 repères", () => {
    expect(hpChart(null)).toBeNull();
    const base = { decisionMs: 0, basis: "hp_drop" as const, enemy: null, units: 0, fromFog: false, entryMs: 0 };
    const hp = { deathMs: 93_250, fromHp: 1, fromMs: 83_500, halfMs: 87_750, dropSec: 9.8 };
    const old = hpChart({ ...base, hp })!;
    expect(old.measured).toBe(false);
    expect(old.curve.map((x) => [x.t, x.v])).toEqual([[83_500, 1], [87_750, 0.5], [93_250, 0]]);
    expect(old.marks.map((x) => x.label)).toEqual(["100 %", "50 %", "0"]);
    const series: [number, number][] = Array.from({ length: 41 }, (_, i) => [81_500 + i * 250, Math.max(0, 1 - Math.max(0, i - 8) / 39)]);
    const full = hpChart({ ...base, hp: { ...hp, series } })!;
    expect(full.measured).toBe(true);
    expect(full.curve).toHaveLength(41);
    expect(full.curve[0]).toEqual({ t: 81_500, v: 1 });
    expect(full.marks).toHaveLength(3);
  });
});

import { placeLabels } from "@/lib/annotations/measureMarks";

describe("placement des étiquettes de la loupe", () => {
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  it("évite les autres étiquettes, ton point, et reste dans la loupe", () => {
    const me = { x: 110, y: 100, r: 12 };
    const boxes = placeLabels([{ x: 125, y: 95, w: 150 }, { x: 105, y: 108, w: 80 }, { x: 205, y: 60, w: 60 }], 220, [me]);
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(2);
      expect(b.x + b.w).toBeLessThanOrEqual(218);
    }
    expect(overlap(boxes[0]!, boxes[1]!)).toBe(false);
    expect(overlap(boxes[1]!, boxes[2]!)).toBe(false);
    // Le point « toi » n'est couvert par aucune étiquette.
    for (const b of boxes) {
      const cx = Math.max(b.x, Math.min(me.x, b.x + b.w));
      const cy = Math.max(b.y, Math.min(me.y, b.y + b.h));
      expect(Math.hypot(cx - me.x, cy - me.y)).toBeGreaterThanOrEqual(me.r);
    }
    // Près du bord droit, l'étiquette passe à gauche de son point.
    expect(boxes[2]!.x + boxes[2]!.w).toBeLessThanOrEqual(205);
  });
});

import { leader } from "@/lib/annotations/measureMarks";

describe("étiquettes de la loupe dans un coin encombré", () => {
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  it("cas réel d'extrait3 : toi et 2 ennemis dans le coin bas-droit, aucune étiquette ne se recouvre ni ne couvre le bilan", () => {
    const side = 220;
    const me = { x: 0.716 * side, y: 0.843 * side };
    const e1 = { x: 0.727 * side, y: 0.887 * side };
    const e2 = { x: 0.679 * side, y: 0.878 * side };
    const ally = { x: 0.137 * side, y: 0.039 * side };
    const badge = { x: side / 2 - 48, y: 6, w: 96, h: 24 };
    const items = [{ ...e1, w: 70 }, { ...e2, w: 70 }, { ...ally, w: 140 }, { x: me.x, y: me.y + 0.094 * side, w: 80 }];
    const boxes = placeLabels(items, side, [{ ...me, r: 12 }, { ...e1, r: 8 }, { ...e2, r: 8 }, { ...ally, r: 8 }], 14, 9, [badge]);
    for (let i = 0; i < boxes.length; i++) {
      expect(overlap(boxes[i]!, badge)).toBe(false);
      for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i]!, boxes[j]!)).toBe(false);
    }
  });

  it("trait de rappel seulement pour une étiquette éloignée de son point", () => {
    expect(leader({ x: 10, y: 10 }, { x: 18, y: 0, w: 40, h: 14 })).toBeNull();
    expect(leader({ x: 10, y: 10 }, { x: 60, y: 60, w: 40, h: 14 })).toEqual({ x: 60, y: 60 });
  });
});
