// Choix de l'encodeur vidéo. La build FFmpeg livrée avec l'installeur est LGPL (redistribuable) : elle n'a pas libx264.
// En « auto », on essaie dans l'ordre les encodeurs de la carte graphique (NVIDIA, AMD, Intel), puis l'encodeur de
// Windows (Media Foundation), puis libx264 / OpenH264 s'ils existent. Chaque candidat est vraiment essayé sur une image
// (un encodeur peut être compilé mais sans carte compatible) ; le résultat est mémorisé pour la durée du processus.
import { spawnSync } from "node:child_process";
import { ffmpegBin } from "./runtime";

export type Encoder = "libx264" | "h264_nvenc" | "h264_amf" | "h264_qsv" | "h264_mf" | "libopenh264";
export const ENCODER_ORDER: Encoder[] = ["h264_nvenc", "h264_amf", "h264_qsv", "h264_mf", "libx264", "libopenh264"];

/** Débit cible (bits/s) pour les encodeurs sans qualité constante : ~8 Mb/s en 1080p30 à la qualité 26, ×2 tous les 6 crans. */
export function targetBitrate(quality: number, maxHeight: number, fps: number): number {
  const pixels = (maxHeight * maxHeight * 16) / 9 / (1920 * 1080);
  return Math.round(8e6 * pixels * (fps / 30) * 2 ** ((26 - quality) / 6));
}

/** Arguments FFmpeg de l'encodeur (qualité 18 = très bonne, 35 = légère). */
export function encoderArgs(enc: Encoder, quality: number, maxHeight = 1080, fps = 30): string[] {
  const q = String(quality);
  const pix = ["-pix_fmt", enc === "h264_qsv" ? "nv12" : "yuv420p"];
  switch (enc) {
    case "libx264":
      return ["-c:v", "libx264", "-preset", "veryfast", "-crf", q, ...pix];
    case "h264_nvenc":
      return ["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-cq", q, "-b:v", "0", ...pix];
    case "h264_amf":
      return ["-c:v", "h264_amf", "-rc", "cqp", "-qp_i", q, "-qp_p", q, ...pix];
    case "h264_qsv":
      return ["-c:v", "h264_qsv", "-global_quality", q, ...pix];
    case "h264_mf":
    case "libopenh264": {
      const b = targetBitrate(quality, maxHeight, fps);
      return ["-c:v", enc, "-b:v", String(b), "-maxrate", String(Math.round(b * 1.5)), "-bufsize", String(b * 2), ...pix];
    }
  }
}

export type Prober = (enc: Encoder) => boolean;
/** Essaie d'encoder une image avec `enc` ; vrai si FFmpeg réussit. */
export const probeEncoder: Prober = (enc) => {
  const r = spawnSync(ffmpegBin(), ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=640x360:r=30", "-frames:v", "3", ...encoderArgs(enc, 26, 360), "-f", "null", "-"], { timeout: 15_000, windowsHide: true });
  return r.status === 0;
};

let cached: Encoder | null = null;
/** Premier encodeur qui fonctionne (mémorisé) ; libx264 si aucun essai ne réussit (le message d'erreur de FFmpeg le dira). */
export function pickEncoder(probe: Prober = probeEncoder, order: Encoder[] = ENCODER_ORDER, fresh = false): Encoder {
  if (cached && !fresh) return cached;
  const found = order.find((e) => probe(e)) ?? "libx264";
  if (!fresh) cached = found;
  return found;
}
