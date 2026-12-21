// Emplacements des outils livrés avec l'application Windows (exécutable unique + ffmpeg.exe à côté),
// ou ceux du système quand l'agent tourne depuis le dossier du projet (npm run agent).
import { existsSync } from "node:fs";
import path from "node:path";

/** Vrai quand l'agent tourne dans l'exécutable CoachGG.exe (Node « single executable application »). */
export function isPackaged(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return !!(require("node:sea") as { isSea?: () => boolean }).isSea?.();
  } catch {
    return false;
  }
}

/** Dossier de l'application installée (celui de CoachGG.exe), sinon null. */
export function appDir(): string | null {
  return isPackaged() ? path.dirname(process.execPath) : null;
}

/** FFmpeg : variable COACHGG_FFMPEG, sinon ffmpeg.exe livré à côté de l'application, sinon celui du PATH. */
export function ffmpegPath(): string {
  if (process.env.COACHGG_FFMPEG) return process.env.COACHGG_FFMPEG;
  const dir = appDir();
  if (dir) {
    const p = path.join(dir, process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
    if (existsSync(p)) return p;
  }
  return "ffmpeg";
}

/** Script Electron de la fenêtre en jeu : livré à côté de l'application, ou dans le dossier du projet. */
export function overlayMain(): string {
  const dir = appDir();
  return dir ? path.join(dir, "overlay", "main.cjs") : path.join(__dirname, "..", "overlay", "main.cjs");
}

/** Icône de l'application (zone de notification). */
export function iconPath(): string | null {
  const dir = appDir();
  const p = dir ? path.join(dir, "coachgg.ico") : path.join(__dirname, "..", "assets", "coachgg.ico");
  return existsSync(p) ? p : null;
}
