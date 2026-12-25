// Allège la vidéo sur le PC du joueur avant l'envoi (WebCodecs, carte graphique si possible) : 1080p, 30 i/s,
// ~2 Mbit/s. La minimap et les barres de vie restent lisibles pour l'analyse (en 720p, la minimap n'est plus trouvée).
// Le fichier d'origine n'est pas modifié ; le résultat est écrit dans l'espace privé du navigateur, pas en mémoire.
export const TARGET_BPS = 2_000_000;
const AUDIO_BPS = 96_000;

export type VideoFacts = { durationSec: number; width: number; height: number; codec: string | null; sizeBytes: number; isMp4: boolean };

/** Faut-il alléger ? Non si la vidéo est déjà légère et lisible telle quelle. Fonction pure. */
export function needsReduction(v: VideoFacts) {
  if (!v.isMp4 || v.codec !== "avc" || v.height > 1100) return true;
  return (v.sizeBytes * 8) / Math.max(1, v.durationSec) > TARGET_BPS * 1.5;
}

/** Taille de sortie : 1080 lignes au plus, dimensions paires, proportions gardées. Fonction pure. */
export function outputSize(w: number, h: number) {
  const k = Math.min(1, 1080 / h);
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return { width: even(w), height: even(h) };
}

export type Prepared = { file: File; reduced: boolean; cleanup: () => Promise<void> };
const TMP = "coachgg-envoi.mp4";

export async function prepareVideo(file: File, opts: { signal: AbortSignal; onProgress: (p: number, etaSec: number | null) => void }): Promise<Prepared> {
  const asIs: Prepared = { file, reduced: false, cleanup: async () => {} };
  if (typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined") return asIs;
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack().catch(() => null);
    if (!track) return asIs;
    const [durationSec, width, height, codec] = await Promise.all([input.computeDuration(), track.getDisplayWidth(), track.getDisplayHeight(), track.getCodec()]);
    if (!needsReduction({ durationSec, width, height, codec, sizeBytes: file.size, isMp4: /\.(mp4|m4v|mov)$/i.test(file.name) })) return asIs;
    const size = outputSize(width, height);
    if (!(await track.canDecode()) || !(await mb.canEncodeVideo("avc", { ...size, bitrate: TARGET_BPS }))) return asIs;

    const { target, finish, cleanup } = await openTarget(mb);
    const conversion = await mb.Conversion.init({
      input,
      output: new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: false }), target }),
      tracks: "primary",
      showWarnings: false,
      video: { codec: "avc", ...size, fit: "fill", frameRate: 30, bitrate: TARGET_BPS, keyFrameInterval: 2, copy: false } as never,
      audio: { bitrate: AUDIO_BPS },
    });
    if (!conversion.isValid) {
      await cleanup();
      return asIs;
    }
    const t0 = performance.now();
    conversion.onProgress = (p: number) => {
      const s = (performance.now() - t0) / 1000;
      opts.onProgress(p, p > 0.01 && s > 3 ? Math.round((s / p) * (1 - p)) : null);
    };
    const abort = () => void conversion.cancel();
    opts.signal.addEventListener("abort", abort);
    try {
      await conversion.execute();
    } catch (e) {
      await cleanup();
      if (opts.signal.aborted) throw new DOMException("aborted", "AbortError");
      console.warn("[video] réduction impossible, envoi du fichier d'origine", e);
      return asIs;
    } finally {
      opts.signal.removeEventListener("abort", abort);
    }
    const blob = await finish();
    if (blob.size >= file.size) {
      await cleanup();
      return asIs;
    }
    return { file: new File([blob], file.name.replace(/\.[^.]+$/, "") + ".mp4", { type: "video/mp4", lastModified: file.lastModified }), reduced: true, cleanup };
  } finally {
    input.dispose();
  }
}

async function openTarget(mb: typeof import("mediabunny")) {
  try {
    const dir = await navigator.storage.getDirectory();
    const handle = await dir.getFileHandle(TMP, { create: true });
    const w = await handle.createWritable();
    return {
      target: new mb.StreamTarget(w as unknown as WritableStream, { chunked: true }),
      finish: () => handle.getFile() as Promise<Blob>,
      cleanup: () => dir.removeEntry(TMP).catch(() => {}),
    };
  } catch {
    // Navigation privée ou navigateur sans espace de fichiers : résultat en mémoire (quelques centaines de Mo).
    const target = new mb.BufferTarget();
    return { target, finish: async () => new Blob([target.buffer!], { type: "video/mp4" }), cleanup: async () => {} };
  }
}
