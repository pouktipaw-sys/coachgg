// Fenêtre par-dessus le jeu (comme Blitz) :
//  • le sort à monter maintenant, selon l'ordre conseillé (au passage de niveau) ;
//  • le prochain objet du build conseillé que tu n'as pas encore ;
//  • tes sbires par minute face à l'objectif de ton rang ;
//  • minuteurs (objectifs annoncés à tous, sorts et buffs ennemis SAISIS par toi) et écart d'or estimé d'après les
//    objets visibles dans le tableau des scores (voir ingame.ts).
// Aucune information que le jeu ne te donne pas déjà, aucune action à ta place.
// Fenêtre transparente qui ne capte pas les clics (Electron, téléchargé à la première utilisation).
// ACTIVÉE par défaut ; se coupe avec la case de l'interface locale (overlay.enabled dans config.json).
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import type { MyStats } from "./liveclient";
import type { GoldDiff, Timer } from "./ingame";

export type Skill = "Q" | "W" | "E" | "R";
export type AbilityLevels = Record<Skill, number>;
export type OverlayBuild = { ddVersion?: string | null; skillOrder?: string | null; items: { itemId: number; name: string | null }[]; csTarget?: { perMin: number; tier: string | null; games: number } | null; patch?: string };

/**
 * Sort à monter maintenant (null si aucun point à dépenser) :
 * ultime dès qu'il est disponible (niveaux 6, 11, 16) ; niveaux 1 à 3 : un point dans chaque sort, dans l'ordre
 * conseillé ; ensuite le sort prioritaire qui n'est pas au maximum autorisé par ton niveau.
 */
export function skillToLevel(order: string | null | undefined, lv: AbilityLevels, champLevel: number): Skill | null {
  const spent = lv.Q + lv.W + lv.E + lv.R;
  if (champLevel - spent <= 0) return null;
  const maxR = champLevel >= 16 ? 3 : champLevel >= 11 ? 2 : champLevel >= 6 ? 1 : 0;
  if (lv.R < maxR) return "R";
  const prio = [...new Set([...(order ?? "Q>W>E").split(">").filter((s): s is Skill => s === "Q" || s === "W" || s === "E"), "Q", "W", "E"] as Skill[])];
  const maxBasic = Math.min(5, Math.ceil(champLevel / 2));
  if (champLevel <= 3) {
    const fresh = prio.find((s) => lv[s] === 0);
    if (fresh) return fresh;
  }
  return prio.find((s) => lv[s] < maxBasic) ?? null;
}

/** Prochain objet du build conseillé absent de ton inventaire. */
export function nextItem(build: OverlayBuild | null, inventory: number[]) {
  if (!build) return null;
  const have = new Set(inventory);
  return build.items.find((i) => !have.has(i.itemId)) ?? null;
}

export type OverlayData = {
  inGame: boolean;
  level: number | null;
  skillNow: Skill | null;
  skillOrder: string | null;
  nextItem: { itemId: number; name: string | null; icon: string | null } | null;
  cs: { perMin: number; target: number | null; tier: string | null; ahead: boolean | null } | null;
  kda: string | null;
  gold?: GoldDiff | null;
  timers?: Timer[];
};

export function overlayData(
  stats: MyStats | null,
  live: { abilities: AbilityLevels; items: number[] } | null,
  build: OverlayBuild | null,
  table: { gold: GoldDiff | null; timers: Timer[] } = { gold: null, timers: [] },
): OverlayData {
  if (!stats) return { inGame: false, level: null, skillNow: null, skillOrder: build?.skillOrder ?? null, nextItem: null, cs: null, kda: null, gold: null, timers: [] };
  const target = build?.csTarget?.perMin ?? null;
  return {
    inGame: true,
    level: stats.level,
    skillNow: live ? skillToLevel(build?.skillOrder, live.abilities, stats.level) : null,
    skillOrder: build?.skillOrder ?? null,
    nextItem: (() => {
      const it = live ? nextItem(build, live.items) : null;
      return it ? { ...it, icon: build?.ddVersion ? `https://ddragon.leagueoflegends.com/cdn/${build.ddVersion}/img/item/${it.itemId}.png` : null } : null;
    })(),
    // Sbires par minute peu parlants avant 3 minutes.
    cs: stats.gameTimeSec >= 180 ? { perMin: stats.csPerMin, target, tier: build?.csTarget?.tier ?? null, ahead: target != null ? stats.csPerMin >= target : null } : null,
    kda: `${stats.kills}/${stats.deaths}/${stats.assists}`,
    // Écart d'or peu parlant avant 2 minutes (objets de départ identiques).
    gold: stats.gameTimeSec >= 120 ? table.gold : null,
    timers: [...table.timers].sort((a, b) => a.remainingSec - b.remainingSec).slice(0, 8),
  };
}

export const ELECTRON_VERSION = "33.2.1";

/** Fenêtre gérée par l'application installée (Electron intégré) : elle se branche ici à la place du processus séparé. */
export type OverlayHandle = Pick<ChildProcess, "kill" | "on">;
let customLauncher: ((url: string) => OverlayHandle | null) | null = null;
export function setOverlayLauncher(fn: ((url: string) => OverlayHandle | null) | null) {
  customLauncher = fn;
}

/** Lance la fenêtre (processus Electron séparé, ou fenêtre de l'application installée) ; la ferme à la fin de la partie. */
export function launchOverlay(url: string, log: (m: string) => void): OverlayHandle | null {
  if (customLauncher) return customLauncher(url);
  const main = path.join(__dirname, "..", "overlay", "main.cjs");
  try {
    const child = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["--yes", `electron@${ELECTRON_VERSION}`, main, url], { stdio: "ignore", windowsHide: true });
    child.on("error", (e) => log(`fenêtre en jeu indisponible : ${e.message}`));
    return child;
  } catch (e) {
    log(`fenêtre en jeu indisponible : ${(e as Error).message}`);
    return null;
  }
}
