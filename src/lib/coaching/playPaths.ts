// Trajets « à faire » des coups (plays.ts) sur la Faille de l'invocateur : où mène chaque coup à partir du lieu du
// moment. Fonctions pures, testées. Coordonnées en unités de jeu (comme la timeline Riot), approximatives à ~100 unités.
import type { Pos } from "@/lib/riot/timelineFacts";
import type { Play, PlayPath } from "./plays";

/** Tours de chaque équipe (extérieure, intérieure, inhibiteur) par voie : positions standard de la carte. */
export const TOWERS: Record<100 | 200, Pos[]> = {
  100: [
    { x: 981, y: 10441 }, { x: 1512, y: 6699 }, { x: 1169, y: 4287 }, // top
    { x: 5846, y: 6396 }, { x: 5048, y: 4812 }, { x: 3651, y: 3696 }, // mid
    { x: 10504, y: 1029 }, { x: 6919, y: 1483 }, { x: 4281, y: 1253 }, // bot
  ],
  200: [
    { x: 4318, y: 13875 }, { x: 7943, y: 13411 }, { x: 10481, y: 13650 },
    { x: 8955, y: 8510 }, { x: 9767, y: 10113 }, { x: 11134, y: 11207 },
    { x: 13866, y: 4505 }, { x: 13327, y: 8226 }, { x: 13624, y: 10572 },
  ],
};
export const FOUNTAINS: Record<100 | 200, Pos> = { 100: { x: 400, y: 400 }, 200: { x: 14400, y: 14400 } };
export const PITS = { DRAGON: { x: 9866, y: 4414 }, BARON: { x: 5007, y: 10471 } } as const;
/** Milieu des voies latérales, côté de chaque équipe (pour « farm des voies latérales », « crash », « split push »). */
const SIDELANES: Record<100 | 200, Pos[]> = {
  100: [{ x: 1300, y: 9000 }, { x: 9000, y: 1300 }],
  200: [{ x: 5900, y: 13600 }, { x: 13600, y: 5900 }],
};

const d = (a: Pos, b: Pos) => Math.hypot(a.x - b.x, a.y - b.y);

/** Tour alliée la plus proche qui soit plus près de ta base que toi (on recule vers elle, on ne la dépasse pas). */
export function retreatTower(pos: Pos, team: 100 | 200): Pos {
  const home = FOUNTAINS[team];
  const behind = TOWERS[team].filter((t) => d(t, home) < d(pos, home) - 300);
  const pool = behind.length ? behind : [home];
  return pool.reduce((best, t) => (d(t, pos) < d(best, pos) ? t : best));
}

export type PlayContext = {
  pos: Pos;
  team: 100 | 200;
  /** Alliés vivants à proximité (positions). */
  allies?: Pos[];
  /** Objectif en jeu à ce moment (fosse du dragon ou du Nashor). */
  objective?: Pos | null;
};

/** Destination d'un coup ; null quand le coup se joue sur place (spacing, vision, kiting). */
export function playTarget(path: PlayPath, ctx: PlayContext): Pos | null {
  switch (path) {
    case "tower":
      return retreatTower(ctx.pos, ctx.team);
    case "fountain":
      return FOUNTAINS[ctx.team];
    case "ally": {
      const a = (ctx.allies ?? []).filter((p) => d(p, ctx.pos) > 400);
      return a.length ? a.reduce((best, p) => (d(p, ctx.pos) < d(best, ctx.pos) ? p : best)) : retreatTower(ctx.pos, ctx.team);
    }
    case "objective":
      return ctx.objective ?? null;
    case "sidelane": {
      const lanes = SIDELANES[ctx.team];
      return lanes.reduce((best, p) => (d(p, ctx.pos) < d(best, ctx.pos) ? p : best));
    }
    case "hold":
      return null;
  }
}

/** Trajets conseillés pour une liste de coups : un par destination distincte (au moins 1 500 unités d'écart). */
export function playRoutes(plays: Play[], ctx: PlayContext): { play: Play; to: Pos }[] {
  const out: { play: Play; to: Pos }[] = [];
  for (const p of plays) {
    const to = playTarget(p.path, ctx);
    if (!to || d(to, ctx.pos) < 600) continue;
    if (out.some((r) => d(r.to, to) < 1500)) continue;
    out.push({ play: p, to });
  }
  return out;
}
