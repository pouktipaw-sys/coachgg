// Fenêtre par-dessus le jeu : UNIQUEMENT ce qui a été préparé avant la partie (ordre des sorts, objets du build,
// objectif de sbires). Rien ne change pendant la partie : règle Riot « Game overlays that provide static data that is
// available prior to the game ». Interdits par Riot, donc absents : minuteurs, écart d'or, sorts ou buffs ennemis,
// « fais ceci maintenant ».
// Fenêtre transparente qui ne capte pas les clics (Electron, téléchargé à la première utilisation).
// Se coupe avec la case de l'interface locale (overlay.enabled dans config.json).
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { appHome } from "./config";
import { isPackaged, overlayMain } from "./paths";

export type OverlayBuild = { ddVersion?: string | null; skillOrder?: string | null; items: { itemId: number; name: string | null }[]; csTarget?: { perMin: number; tier: string | null; games: number } | null; patch?: string };

export type OverlayData = {
  skillOrder: string | null;
  items: { itemId: number; name: string | null; icon: string | null }[];
  csTarget: { perMin: number; tier: string | null } | null;
};

/** Mémo affiché en jeu : le build préparé avant la partie, tel quel. Ne reçoit aucune donnée de la partie en cours. */
export function overlayData(build: OverlayBuild | null): OverlayData | null {
  if (!build || (!build.skillOrder && !build.items.length)) return null;
  return {
    skillOrder: build.skillOrder ?? null,
    items: build.items.slice(0, 6).map((i) => ({ ...i, icon: build.ddVersion ? `https://ddragon.leagueoflegends.com/cdn/${build.ddVersion}/img/item/${i.itemId}.png` : null })),
    csTarget: build.csTarget ? { perMin: build.csTarget.perMin, tier: build.csTarget.tier } : null,
  };
}

export const ELECTRON_VERSION = "33.2.1";

/**
 * Electron pour l'application Windows installée (pas de npm sur le PC du joueur) : téléchargé une fois depuis les
 * versions officielles d'Electron sur GitHub, dans le dossier de CoachGG.
 */
export async function ensureElectron(log: (m: string) => void, home = appHome()): Promise<string | null> {
  const dir = path.join(home, `electron-${ELECTRON_VERSION}`);
  const exe = path.join(dir, "electron.exe");
  if (existsSync(exe)) return exe;
  const zip = `${dir}.zip`;
  try {
    log("fenêtre en jeu : premier lancement, téléchargement d'Electron (~100 Mo)…");
    mkdirSync(home, { recursive: true });
    const r = await fetch(`https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}/electron-v${ELECTRON_VERSION}-win32-x64.zip`);
    if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
    await pipeline(Readable.fromWeb(r.body as import("node:stream/web").ReadableStream), createWriteStream(zip));
    const x = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Expand-Archive -Force -LiteralPath $env:CGG_ZIP -DestinationPath $env:CGG_DIR"], {
      env: { ...process.env, CGG_ZIP: zip, CGG_DIR: dir },
      windowsHide: true,
    });
    if (x.status !== 0 || !existsSync(exe)) throw new Error("extraction impossible");
    return exe;
  } catch (e) {
    log(`fenêtre en jeu indisponible : ${(e as Error).message}`);
    rmSync(dir, { recursive: true, force: true });
    return null;
  } finally {
    rmSync(zip, { force: true });
  }
}

/** Lance la fenêtre (processus Electron séparé) ; la ferme à la fin de la partie. */
export async function launchOverlay(url: string, log: (m: string) => void): Promise<ChildProcess | null> {
  try {
    let cmd: string;
    let args: string[];
    if (isPackaged() && process.platform === "win32") {
      const exe = await ensureElectron(log);
      if (!exe) return null;
      [cmd, args] = [exe, [overlayMain(), url]];
    } else [cmd, args] = [process.platform === "win32" ? "npx.cmd" : "npx", ["--yes", `electron@${ELECTRON_VERSION}`, overlayMain(), url]];
    const child = spawn(cmd, args, { stdio: "ignore", windowsHide: true });
    child.on("error", (e) => log(`fenêtre en jeu indisponible : ${e.message}`));
    return child;
  } catch (e) {
    log(`fenêtre en jeu indisponible : ${(e as Error).message}`);
    return null;
  }
}
