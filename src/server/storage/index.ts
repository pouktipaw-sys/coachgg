// Stockage objet privé.
// • Sans configuration : disque local (STORAGE_DIR).
// • Avec un stockage S3 compatible (STORAGE_S3_*) : deux niveaux. Le disque local sert d'espace de travail et de
//   cache (envois en cours, traitements FFmpeg/Python) ; chaque fichier produit est copié dans le stockage
//   externe, qui fait foi. Les copies locales anciennes sont effacées (trimCache) et re-téléchargées à la demande
//   (ensureLocal). Les vidéos absentes du disque sont lues directement depuis le stockage externe (URL signée).
// Les fichiers ne sont JAMAIS servis statiquement : uniquement via des routes qui vérifient les permissions.
import { createReadStream, existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import { env } from "@/lib/env";
import { S3Client, type S3Config } from "./s3";
import { BlobClient } from "./blob";

const KEY_RE = /^[a-zA-Z0-9_\-./]+$/;

export interface StorageDriver {
  /** Chemin local (les traitements FFmpeg travaillent sur fichiers locaux). */
  localPath(key: string): string;
  size(key: string): Promise<number | null>;
  append(key: string, data: Uint8Array): Promise<void>;
  truncate(key: string, length: number): Promise<void>;
  readStream(key: string, range?: { start: number; end: number }): ReadableStream<Uint8Array>;
  importFile(key: string, sourcePath: string): Promise<void>;
  delete(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
  usageBytes(prefix: string): Promise<number>;
  /** Chemin local d'un fichier, téléchargé depuis le stockage externe s'il n'est plus sur le disque. */
  ensureLocal(key: string): Promise<string>;
  /** URL de lecture directe (stockage externe) si le fichier n'est pas sur le disque, sinon null. */
  remoteUrl(key: string, opts?: { contentType?: string; disposition?: string }): Promise<string | null>;
  /** Copie un fichier local dans le stockage externe (sans effet sans stockage externe). */
  persist(key: string): Promise<void>;
  /** Efface les copies locales plus anciennes que `maxAgeMs` déjà présentes dans le stockage externe. */
  trimCache(maxAgeMs: number): Promise<{ files: number; bytes: number }>;
}

/** Stockage externe : S3 compatible (s3.ts) ou Vercel Blob (blob.ts). */
export interface ObjectStore {
  putFile(key: string, file: string, contentType?: string): Promise<void>;
  head(key: string): Promise<number | null>;
  get(key: string, range?: { start: number; end: number }): Promise<Response>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<{ key: string; size: number }[]>;
  signedUrl(key: string, expires?: number, opts?: { contentType?: string; disposition?: string }): string | Promise<string>;
}

function assertKey(key: string) {
  if (!KEY_RE.test(key) || key.includes("..") || key.startsWith("/")) {
    throw new Error(`Clé de stockage invalide : ${key}`);
  }
}

class LocalDiskStorage implements StorageDriver {
  constructor(private root: string) {}

  localPath(key: string) {
    assertKey(key);
    const full = path.resolve(this.root, key);
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Chemin hors du stockage");
    return full;
  }

  async size(key: string) {
    try {
      return (await fs.stat(this.localPath(key))).size;
    } catch {
      return null;
    }
  }

  async append(key: string, data: Uint8Array) {
    const p = this.localPath(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.appendFile(p, data);
  }

  async truncate(key: string, length: number) {
    const p = this.localPath(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    // Pas de fichier ouvert en mode « ajout » : sous Windows, il ne peut pas être tronqué (EPERM).
    try {
      await fs.truncate(p, length);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      await fs.writeFile(p, new Uint8Array(0));
      if (length > 0) await fs.truncate(p, length);
    }
  }

  readStream(key: string, range?: { start: number; end: number }) {
    const node = createReadStream(this.localPath(key), range ? { start: range.start, end: range.end } : {});
    // Flux avec contre-pression ; s'arrête proprement si le client abandonne (seek, rechargement) :
    // sans cela, une écriture après fermeture lève une exception non interceptée.
    let closed = false;
    return new ReadableStream<Uint8Array>({
      start(controller) {
        node.on("data", (chunk) => {
          if (closed) return;
          try {
            controller.enqueue(new Uint8Array(chunk as Buffer));
            if ((controller.desiredSize ?? 1) <= 0) node.pause();
          } catch {
            closed = true;
            node.destroy();
          }
        });
        node.on("end", () => {
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch {}
        });
        node.on("error", (e) => {
          if (closed) return;
          closed = true;
          try {
            controller.error(e);
          } catch {}
        });
      },
      pull() {
        node.resume();
      },
      cancel() {
        closed = true;
        node.destroy();
      },
    });
  }

  async importFile(key: string, sourcePath: string) {
    const dest = this.localPath(key);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    try {
      await fs.rename(sourcePath, dest);
    } catch {
      await fs.copyFile(sourcePath, dest);
      await fs.rm(sourcePath, { force: true });
    }
  }

  async delete(key: string) {
    await fs.rm(this.localPath(key), { force: true });
  }

  async deletePrefix(prefix: string) {
    const p = this.localPath(prefix.replace(/\/$/, ""));
    await fs.rm(p, { recursive: true, force: true });
  }

  async usageBytes(prefix: string) {
    const dir = this.localPath(prefix.replace(/\/$/, ""));
    let total = 0;
    async function walk(d: string) {
      let entries: import("node:fs").Dirent[];
      try {
        entries = await fs.readdir(d, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) await walk(p);
        else total += (await fs.stat(p)).size;
      }
    }
    await walk(dir);
    return total;
  }

  async ensureLocal(key: string) {
    return this.localPath(key);
  }
  async remoteUrl() {
    return null;
  }
  async persist() {}
  async trimCache() {
    return { files: 0, bytes: 0 };
  }
}

/** Fichiers sous un dossier : clé relative à la racine, taille, date de modification. */
async function walkFiles(root: string, dir: string, out: { key: string; size: number; mtimeMs: number }[] = []) {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walkFiles(root, p, out);
    else if (!e.name.endsWith(".part")) {
      const st = await fs.stat(p).catch(() => null);
      if (st) out.push({ key: path.relative(root, p).split(path.sep).join("/"), size: st.size, mtimeMs: st.mtimeMs });
    }
  }
  return out;
}

const CONTENT_TYPES: Record<string, string> = { ".mp4": "video/mp4", ".webm": "video/webm", ".jpg": "image/jpeg", ".png": "image/png", ".json": "application/json" };

export class TieredStorage implements StorageDriver {
  private local: LocalDiskStorage;
  constructor(private root: string, private s3: ObjectStore) {
    this.local = new LocalDiskStorage(root);
  }

  localPath(key: string) {
    return this.local.localPath(key);
  }
  async size(key: string) {
    return (await this.local.size(key)) ?? (await this.s3.head(key));
  }
  append(key: string, data: Uint8Array) {
    return this.local.append(key, data);
  }
  truncate(key: string, length: number) {
    return this.local.truncate(key, length);
  }

  readStream(key: string, range?: { start: number; end: number }) {
    if (existsSync(this.localPath(key))) return this.local.readStream(key, range);
    // Lecture distante paresseuse : la requête part au premier besoin de données.
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    const s3 = this.s3;
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          reader ??= (await s3.get(key, range)).body!.getReader();
          const { done, value } = await reader.read();
          if (done) controller.close();
          else controller.enqueue(value);
        } catch (e) {
          controller.error(e);
        }
      },
      cancel() {
        void reader?.cancel().catch(() => {});
      },
    });
  }

  async importFile(key: string, sourcePath: string) {
    await this.local.importFile(key, sourcePath);
    await this.persist(key);
  }

  async persist(key: string) {
    const p = this.localPath(key);
    if (!existsSync(p)) return;
    await this.s3.putFile(key, p, CONTENT_TYPES[path.extname(key).toLowerCase()] ?? "application/octet-stream");
  }

  async ensureLocal(key: string) {
    const p = this.localPath(key);
    if (existsSync(p)) {
      const t = new Date();
      await fs.utimes(p, t, t).catch(() => {}); // fichier utilisé : reste en cache
      return p;
    }
    await fs.mkdir(path.dirname(p), { recursive: true });
    const tmp = `${p}.${process.pid}.${Date.now()}.part`;
    try {
      const res = await this.s3.get(key);
      await pipeline(Readable.fromWeb(res.body! as import("node:stream/web").ReadableStream<Uint8Array>), createWriteStream(tmp));
      await fs.rename(tmp, p);
    } catch (e) {
      await fs.rm(tmp, { force: true });
      throw e;
    }
    return p;
  }

  async remoteUrl(key: string, opts: { contentType?: string; disposition?: string } = {}) {
    if (existsSync(this.localPath(key))) return null;
    return this.s3.signedUrl(key, 3600, opts);
  }

  async delete(key: string) {
    await this.local.delete(key);
    await this.s3.delete(key);
  }

  async deletePrefix(prefix: string) {
    await this.local.deletePrefix(prefix);
    for (const o of await this.s3.list(prefix)) await this.s3.delete(o.key);
  }

  async usageBytes(prefix: string) {
    const sizes = new Map<string, number>();
    for (const f of await walkFiles(path.resolve(this.root), this.localPath(prefix.replace(/\/$/, "")))) sizes.set(f.key, f.size);
    for (const o of await this.s3.list(prefix)) sizes.set(o.key, Math.max(o.size, sizes.get(o.key) ?? 0));
    return [...sizes.values()].reduce((a, b) => a + b, 0);
  }

  /** Copie dans le stockage externe tous les fichiers locaux absents ou différents (passage au stockage externe). */
  async syncAll(onFile?: (key: string, size: number) => void) {
    const root = path.resolve(this.root);
    let files = 0;
    let bytes = 0;
    for (const f of await walkFiles(root, path.join(root, "recordings"))) {
      if ((await this.s3.head(f.key)) === f.size) continue;
      await this.persist(f.key);
      onFile?.(f.key, f.size);
      files++;
      bytes += f.size;
    }
    return { files, bytes };
  }

  async trimCache(maxAgeMs: number) {
    const cutoff = Date.now() - maxAgeMs;
    const root = path.resolve(this.root);
    let files = 0;
    let bytes = 0;
    for (const f of await walkFiles(root, path.join(root, "recordings"))) {
      if (f.mtimeMs > cutoff) continue;
      // N'efface que ce qui est bien dans le stockage externe, à l'identique. Absent du stockage externe
      // (envoi en cours, original pas encore traité) : on n'y touche pas. Taille différente (fichier régénéré) : recopie.
      const remote = await this.s3.head(f.key).catch(() => undefined);
      if (remote == null) continue;
      if (remote !== f.size) {
        await this.persist(f.key).catch(() => {});
        continue;
      }
      await fs.rm(this.localPath(f.key), { force: true });
      files++;
      bytes += f.size;
    }
    return { files, bytes };
  }
}

/** Client Vercel Blob si le site utilise ce stockage (jeton présent et pas de stockage S3 configuré), sinon null. */
let blob: BlobClient | null = null;
export function blobStore(): BlobClient | null {
  if (env.s3 || !env.blobToken) return null;
  return (blob ??= new BlobClient(env.blobToken));
}

let driver: StorageDriver | null = null;
export function storage(): StorageDriver {
  if (!driver) {
    const s3 = env.s3;
    const store = s3 ? new S3Client(s3) : blobStore();
    driver = store ? new TieredStorage(path.resolve(env.storageDir), store) : new LocalDiskStorage(path.resolve(env.storageDir));
  }
  return driver;
}

/** Tests : remplace le stockage (null = configuration par défaut). */
export function setStorageDriver(d: StorageDriver | null) {
  driver = d;
}

export type { S3Config };

export const recordingPrefix = (ownerId: string, recordingId: string) => `recordings/${ownerId}/${recordingId}/`;
