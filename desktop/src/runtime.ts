// Où tourne l'agent : depuis le dossier du projet (npm run agent) ou en exécutable unique installé (Node SEA,
// voir docs/DESKTOP.md « Packaging »). En exécutable, ffmpeg.exe et la fenêtre en jeu sont rangés à côté de lui.
import { existsSync } from "node:fs";
import path from "node:path";

/** Vrai dans l'exécutable unique CoachGG Agent.exe. */
export function isPackaged(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require("node:sea") as { isSea?: () => boolean }).isSea?.() === true;
  } catch {
    return false;
  }
}

/** Dossier de l'application : celui de l'exécutable installé, sinon `desktop/`. */
export function appDir(packaged = isPackaged(), execPath = process.execPath): string {
  return packaged ? path.dirname(execPath) : path.join(__dirname, "..");
}

/** FFmpeg à utiliser : COACHGG_FFMPEG, sinon ffmpeg(.exe) livré à côté de l'application, sinon celui du PATH. */
export function ffmpegBin(env: Record<string, string | undefined> = process.env, dir = appDir(), platform = process.platform): string {
  if (env.COACHGG_FFMPEG) return env.COACHGG_FFMPEG;
  const local = path.join(dir, platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
  return existsSync(local) ? local : "ffmpeg";
}
