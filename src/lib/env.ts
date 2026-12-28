// Configuration centralisée (côté serveur uniquement).
import { existsSync } from "node:fs";
function int(name: string, def: number): number {
  const raw = process.env[name];
  if (!raw) return def;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`Variable ${name} invalide : ${raw}`);
  return n;
}

/**
 * Interpréteur Python de l'analyse. Un venv se trouve dans « bin/python » sous Linux/macOS
 * et dans « Scripts\\python.exe » sous Windows : un chemin d'un système est converti pour l'autre.
 */
function resolvePython(configured: string | null): string {
  const win = process.platform === "win32";
  const def = win ? ".venv-analysis\\Scripts\\python.exe" : ".venv-analysis/bin/python";
  if (!configured) return def;
  if (existsSync(configured)) return configured;
  if (win && /[\\/]bin[\\/]python3?$/.test(configured)) return configured.replace(/[\\/]bin[\\/]python3?$/, "\\Scripts\\python.exe");
  if (!win && /[\\/]Scripts[\\/]python(\.exe)?$/i.test(configured)) return configured.replace(/[\\/]Scripts[\\/]python(\.exe)?$/i, "/bin/python");
  return configured;
}

let riotKeyOverride: string | null = null;
export function setRiotKeyOverride(key: string | null) {
  riotKeyOverride = key?.trim() || null;
}

export const env = {
  /**
   * Adresse publique du site, toujours une URL complète sans « / » final. Tolère une valeur saisie
   * sans « https:// » (ex. « monsite.vercel.app ») ; vide ou illisible : adresse locale par défaut.
   */
  get appUrl() {
    // Hébergeurs : Render (RENDER_EXTERNAL_URL) et Vercel (VERCEL_PROJECT_PRODUCTION_URL, domaine de production
    // même sur une préversion) fournissent l'adresse tout seuls, rien à saisir.
    const raw = (
      process.env.APP_URL?.trim() ||
      process.env.RENDER_EXTERNAL_URL?.trim() ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
      ""
    ).replace(/\/+$/, "");
    if (!raw) return "http://localhost:3000";
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      return new URL(withScheme).origin;
    } catch {
      return "http://localhost:3000";
    }
  },
  get storageDir() {
    return process.env.STORAGE_DIR ?? "./storage";
  },
  get maxUploadBytes() {
    return int("MAX_UPLOAD_BYTES", 4 * 1024 ** 3);
  },
  get userQuotaBytes() {
    return int("USER_STORAGE_QUOTA_BYTES", 20 * 1024 ** 3);
  },
  get maxVideoDurationSec() {
    return int("MAX_VIDEO_DURATION_SEC", 3 * 3600);
  },
  /** Taille d'un morceau d'envoi : 4 Mo par défaut, sous les limites courantes des hébergeurs et des proxys (Vercel : 4,5 Mo). */
  get chunkBytes() {
    return Math.min(int("UPLOAD_CHUNK_BYTES", 4 * 1024 ** 2), process.env.VERCEL ? 4 * 1024 ** 2 : Infinity);
  },
  get ffmpegThreads() {
    return int("FFMPEG_THREADS", 2);
  },
  get ffmpegTimeoutSec() {
    return int("FFMPEG_TIMEOUT_SEC", 3600);
  },
  /** Interpréteur Python de l'analyse vidéo (venv recommandé : .venv-analysis). */
  get pythonBin() {
    return resolvePython(process.env.ANALYSIS_PYTHON?.trim() || null);
  },
  get analysisTimeoutSec() {
    return int("ANALYSIS_TIMEOUT_SEC", 1800);
  },
  /** Montage des vidéos (récap, clips annotés) : « liamsi » (motion design, Chromium) par défaut, « classic » = ancien rendu Python. */
  get montageEngine(): "liamsi" | "classic" {
    return process.env.MONTAGE_ENGINE?.trim().toLowerCase() === "classic" ? "classic" : "liamsi";
  },
  /** Format de la vidéo récap : paysage (16:9) ou vertical (9:16, Shorts / Reels / TikTok). */
  get recapFormat(): "landscape" | "vertical" {
    return process.env.RECAP_FORMAT?.trim().toLowerCase() === "vertical" ? "vertical" : "landscape";
  },
  /** Clé collée sur le site (page « Clé Riot ») en priorité, sinon RIOT_API_KEY. */
  get riotApiKey() {
    return riotKeyOverride || process.env.RIOT_API_KEY?.trim() || null;
  },
  /** URL SMTP (smtp:// ou smtps://). Absente : pas d'envoi réel d'email. */
  get smtpUrl() {
    return process.env.SMTP_URL?.trim() || null;
  },
  get mailFrom() {
    return process.env.MAIL_FROM?.trim() || "CoachGG <no-reply@localhost>";
  },
  /** Nombre maximal de parties importées lors de la synchronisation de l'historique Riot. */
  get riotHistoryMax() {
    // Tout l'historique que Riot garde (environ 2 ans) : la synchronisation s'arrête d'elle-même à la dernière page.
    return int("RIOT_HISTORY_MAX", 2000);
  },
  /**
   * Stockage externe S3 compatible (Cloudflare R2, Backblaze B2, Oracle Object Storage, Scaleway, MinIO…).
   * Les 4 variables STORAGE_S3_ENDPOINT, _BUCKET, _ACCESS_KEY_ID, _SECRET_ACCESS_KEY sont nécessaires ; sinon disque local.
   */
  get s3() {
    const endpoint = process.env.STORAGE_S3_ENDPOINT?.trim();
    const bucket = process.env.STORAGE_S3_BUCKET?.trim();
    const accessKeyId = process.env.STORAGE_S3_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.STORAGE_S3_SECRET_ACCESS_KEY?.trim();
    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
    return { endpoint, bucket, accessKeyId, secretAccessKey, region: process.env.STORAGE_S3_REGION?.trim() || "auto" };
  },
  /** Stockage Vercel Blob (site hébergé sur Vercel, sans disque) : jeton créé avec le magasin. */
  get blobToken() {
    return process.env.BLOB_READ_WRITE_TOKEN?.trim() || null;
  },
  /** Vercel Blob gratuit : 1 Go en moyenne sur le mois. Au-delà de cette limite, les plus anciennes vidéos sont retirées. */
  get blobKeepBytes() {
    return int("BLOB_KEEP_BYTES", 900 * 1024 ** 2);
  },
  /** Taille maximale d'une vidéo envoyée directement dans Vercel Blob (après réduction dans le navigateur). */
  get blobMaxUploadBytes() {
    return int("BLOB_MAX_UPLOAD_BYTES", 1024 ** 3);
  },
  /** Place maximale des vidéos sur le disque du serveur (0 : pas de limite). Au-delà, les plus anciennes sont retirées, leurs analyses restent. */
  get storageKeepBytes() {
    return process.env.STORAGE_KEEP_BYTES?.trim() ? int("STORAGE_KEEP_BYTES", 1) : 0;
  },
  /** Place toujours laissée libre sur le disque (base de données, mises à jour). */
  get diskReserveBytes() {
    return int("DISK_RESERVE_BYTES", 3 * 1024 ** 3);
  },
  /** Jours pendant lesquels une vidéo déjà copiée dans le stockage externe reste aussi sur le disque (cache). */
  get storageCacheDays() {
    return int("STORAGE_CACHE_DAYS", 2);
  },
  get isProd() {
    return process.env.NODE_ENV === "production";
  },
};

/** État des intégrations, affiché honnêtement dans l'interface. */
export function integrationStatus() {
  return {
    riotApi: env.riotApiKey ? "configured" : "not_configured",
    riotSignOn: "not_configured", // RSO : nécessite une application Riot approuvée
    mailer: env.smtpUrl ? "configured" : env.isProd ? "not_configured" : "console_dev_only",
    desktopCapture: "not_available",
    automaticVideoAnalysis: "experimental", // nécessite Python + OpenCV côté worker
    objectStorage: "local_disk",
    coachLlm: process.env.ANTHROPIC_API_KEY ? "configured" : "not_configured",
  } as const;
}
