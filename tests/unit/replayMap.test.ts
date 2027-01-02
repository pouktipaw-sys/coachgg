import { describe, expect, it } from "vitest";
import { sceneView, spread } from "@/components/matches/ReplayMap";

describe("ReplayMap", () => {
  it("cadre toute la scène sans sortir de la carte", () => {
    for (const pts of [[{ x: 5, y: 990 }], [{ x: 100, y: 200 }, { x: 900, y: 950 }], [{ x: 990, y: 5 }, { x: 800, y: 60 }]]) {
      const v = sceneView(pts);
      expect(v.x).toBeGreaterThanOrEqual(0);
      expect(v.y).toBeGreaterThanOrEqual(0);
      expect(v.x + v.size).toBeLessThanOrEqual(1000);
      expect(v.y + v.size).toBeLessThanOrEqual(1000);
      for (const p of pts) {
        expect(p.x).toBeGreaterThanOrEqual(v.x);
        expect(p.x).toBeLessThanOrEqual(v.x + v.size);
        expect(p.y).toBeGreaterThanOrEqual(v.y);
        expect(p.y).toBeLessThanOrEqual(v.y + v.size);
      }
    }
  });
  it("sépare deux champions au même endroit sans déplacer le joueur", () => {
    const [me, a, b] = spread([{ x: 0, y: 0 }, { x: 200, y: 200 }, { x: 200, y: 200 }], 40);
    expect(me).toEqual({ x: 0, y: 0 });
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(39);
  });
});
