import { describe, expect, it } from "vitest";
import { hpPoints, lensClock, lensWindow, measureView, revealOpacity, REVEAL } from "@/lib/annotations/measureMarks";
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

  it("chute de vie en 3 points pour le mini-graphe", () => {
    expect(hpPoints(null)).toBeNull();
    const p = hpPoints({ decisionMs: 0, basis: "hp_drop", enemy: null, units: 0, fromFog: false, entryMs: 0, hp: { deathMs: 93_250, fromHp: 1, fromMs: 83_500, halfMs: 87_750, dropSec: 9.8 } })!;
    expect(p.map((x) => [x.t, x.v, x.label])).toEqual([[83_500, 1, "100 %"], [87_750, 0.5, "50 %"], [93_250, 0, "0"]]);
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
