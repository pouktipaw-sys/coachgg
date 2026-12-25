// Stockage externe Vercel Blob (magasin privé) : mêmes opérations que le client S3 (voir ObjectStore).
// Le navigateur envoie et lit les vidéos directement (jeton d'envoi limité à un fichier, URL de lecture signée) :
// rien ne passe par les fonctions du site, limitées à 4,5 Mo par requête.
import { createReadStream, promises as fs } from "node:fs";
import { BlobNotFoundError, del, get, head, issueSignedToken, list, presignUrl, put, type IssuedSignedToken } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import type { ObjectStore } from "./index";

const MULTIPART_FROM = 64 * 1024 * 1024;

export class BlobClient implements ObjectStore {
  private signed = new Map<string, IssuedSignedToken>();
  constructor(private token: string) {}

  async putFile(key: string, file: string, contentType = "application/octet-stream") {
    const size = (await fs.stat(file)).size;
    await put(key, createReadStream(file), {
      access: "private",
      token: this.token,
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      multipart: size > MULTIPART_FROM,
    });
  }

  async head(key: string): Promise<number | null> {
    try {
      return (await head(key, { token: this.token })).size;
    } catch (e) {
      if (e instanceof BlobNotFoundError) return null;
      throw e;
    }
  }

  async get(key: string, range?: { start: number; end: number }) {
    const r = await get(key, { access: "private", token: this.token, ...(range ? { headers: { range: `bytes=${range.start}-${range.end}` } } : {}) });
    if (!r?.stream) throw new Error("Fichier absent du stockage externe.");
    return new Response(r.stream);
  }

  async delete(key: string) {
    await del(key, { token: this.token });
  }

  async list(prefix: string) {
    const out: { key: string; size: number }[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor, limit: 1000, token: this.token });
      for (const b of page.blobs) out.push({ key: b.pathname, size: b.size });
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out;
  }

  /** URL de lecture directe temporaire (Range compris). */
  async signedUrl(key: string, expires = 3600, opts: { contentType?: string; disposition?: string } = {}) {
    let t = this.signed.get(key);
    if (!t || t.validUntil < Date.now() + (expires * 1000) / 2) {
      t = await issueSignedToken({ pathname: key, operations: ["get"], validUntil: Date.now() + expires * 1000, token: this.token });
      if (this.signed.size > 500) this.signed.clear();
      this.signed.set(key, t);
    }
    const { presignedUrl } = await presignUrl(t, { operation: "get", pathname: key, access: "private" });
    return opts.disposition?.startsWith("attachment") ? `${presignedUrl}&download=1` : presignedUrl;
  }

  /** Jeton remis au navigateur : écriture d'un seul fichier, taille maximale, durée limitée. */
  uploadToken(key: string, maxBytes: number, validMs = 6 * 3600_000) {
    return generateClientTokenFromReadWriteToken({
      token: this.token,
      pathname: key,
      maximumSizeInBytes: maxBytes,
      allowedContentTypes: ["video/*", "application/octet-stream"],
      validUntil: Date.now() + validMs,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
  }
}
