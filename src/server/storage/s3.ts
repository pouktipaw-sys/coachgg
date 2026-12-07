// Client S3 minimal (signature AWS Signature V4, sans dépendance) : compatible Cloudflare R2, Backblaze B2,
// Oracle Object Storage, Scaleway, MinIO, AWS. URLs « path-style » : {endpoint}/{bucket}/{clé}.
// Opérations : envoi d'un fichier (PUT), lecture avec plage (GET Range), taille (HEAD), suppression, liste par
// préfixe (ListObjectsV2), URL signée temporaire (lecture directe par le navigateur, Range compris).
import { createHash, createHmac } from "node:crypto";
import { createReadStream, promises as fs } from "node:fs";
import { Readable } from "node:stream";

export type S3Config = { endpoint: string; bucket: string; region: string; accessKeyId: string; secretAccessKey: string };
type Fetch = typeof fetch;

const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const hmac = (k: Buffer | string, s: string) => createHmac("sha256", k).update(s).digest();
export const EMPTY_SHA256 = sha256("");
export const UNSIGNED = "UNSIGNED-PAYLOAD";

/** Encodage RFC 3986 exigé par la signature (les « / » des clés sont conservés dans le chemin). */
export const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encodePath = (p: string) => p.split("/").map(rfc3986).join("/");

const amzDate = (d: Date) => d.toISOString().replace(/[:-]|\.\d{3}/g, "");

function canonicalQuery(q: Record<string, string>) {
  return Object.keys(q)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(q[k]!)}`)
    .join("&");
}

function signingKey(secret: string, date: string, region: string) {
  return hmac(hmac(hmac(hmac(`AWS4${secret}`, date), region), "s3"), "aws4_request");
}

/**
 * Signature V4 d'une requête (en-têtes). `path` est déjà encodé. Renvoie l'en-tête Authorization.
 * Fonction pure (testée avec les exemples de la documentation AWS).
 */
export function signHeaders(o: { method: string; host: string; path: string; query?: Record<string, string>; headers: Record<string, string>; payloadHash: string; accessKeyId: string; secretAccessKey: string; region: string; now: Date }) {
  const date = amzDate(o.now);
  const day = date.slice(0, 8);
  const h: Record<string, string> = { ...Object.fromEntries(Object.entries(o.headers).map(([k, v]) => [k.toLowerCase(), v.trim()])), host: o.host };
  const names = Object.keys(h).sort();
  const canonical = [o.method, o.path, canonicalQuery(o.query ?? {}), names.map((n) => `${n}:${h[n]}\n`).join(""), names.join(";"), o.payloadHash].join("\n");
  const scope = `${day}/${o.region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", date, scope, sha256(canonical)].join("\n");
  const sig = createHmac("sha256", signingKey(o.secretAccessKey, day, o.region)).update(toSign).digest("hex");
  return `AWS4-HMAC-SHA256 Credential=${o.accessKeyId}/${scope},SignedHeaders=${names.join(";")},Signature=${sig}`;
}

/** URL signée (paramètres de requête), valable `expires` secondes. Fonction pure (testée). */
export function presign(o: { host: string; path: string; protocol?: string; extra?: Record<string, string>; accessKeyId: string; secretAccessKey: string; region: string; now: Date; expires: number }) {
  const date = amzDate(o.now);
  const day = date.slice(0, 8);
  const scope = `${day}/${o.region}/s3/aws4_request`;
  const q: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${o.accessKeyId}/${scope}`,
    "X-Amz-Date": date,
    "X-Amz-Expires": String(o.expires),
    "X-Amz-SignedHeaders": "host",
    ...(o.extra ?? {}),
  };
  const canonical = ["GET", o.path, canonicalQuery(q), `host:${o.host}\n`, "host", UNSIGNED].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", date, scope, sha256(canonical)].join("\n");
  const sig = createHmac("sha256", signingKey(o.secretAccessKey, day, o.region)).update(toSign).digest("hex");
  return `${o.protocol ?? "https:"}//${o.host}${o.path}?${canonicalQuery(q)}&X-Amz-Signature=${sig}`;
}

export class S3Error extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export class S3Client {
  private url: URL;
  constructor(private cfg: S3Config, private fetcher: Fetch = fetch) {
    this.url = new URL(cfg.endpoint);
  }

  private pathOf(key = "") {
    return `${this.url.pathname.replace(/\/$/, "")}/${rfc3986(this.cfg.bucket)}${key ? `/${encodePath(key)}` : ""}`;
  }

  private async request(method: string, key: string, opts: { query?: Record<string, string>; headers?: Record<string, string>; body?: BodyInit; payloadHash?: string } = {}) {
    const path = this.pathOf(key);
    const payloadHash = opts.payloadHash ?? EMPTY_SHA256;
    const now = new Date();
    const headers: Record<string, string> = { ...(opts.headers ?? {}), "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate(now) };
    const auth = signHeaders({ method, host: this.url.host, path, query: opts.query, headers, payloadHash, accessKeyId: this.cfg.accessKeyId, secretAccessKey: this.cfg.secretAccessKey, region: this.cfg.region, now });
    const qs = opts.query && Object.keys(opts.query).length ? `?${canonicalQuery(opts.query)}` : "";
    const init: RequestInit & { duplex?: "half" } = { method, headers: { ...headers, authorization: auth }, body: opts.body };
    if (opts.body instanceof ReadableStream) init.duplex = "half";
    return this.fetcher(`${this.url.protocol}//${this.url.host}${path}${qs}`, init);
  }

  private async check(res: Response, what: string) {
    if (res.ok) return res;
    const text = await res.text().catch(() => "");
    throw new S3Error(res.status, `Stockage externe : ${what} refusé (${res.status}) ${/<Code>([^<]+)/.exec(text)?.[1] ?? ""}`.trim());
  }

  /** Envoie un fichier local (flux, taille connue). */
  async putFile(key: string, file: string, contentType = "application/octet-stream") {
    const size = (await fs.stat(file)).size;
    const body = Readable.toWeb(createReadStream(file)) as unknown as ReadableStream<Uint8Array>;
    await this.check(await this.request("PUT", key, { body, payloadHash: UNSIGNED, headers: { "content-length": String(size), "content-type": contentType } }), "envoi");
  }

  async head(key: string): Promise<number | null> {
    const res = await this.request("HEAD", key);
    if (res.status === 404) return null;
    await this.check(res, "lecture");
    return Number(res.headers.get("content-length") ?? 0);
  }

  async get(key: string, range?: { start: number; end: number }) {
    return this.check(await this.request("GET", key, range ? { headers: { range: `bytes=${range.start}-${range.end}` } } : {}), "lecture");
  }

  async delete(key: string) {
    const res = await this.request("DELETE", key);
    if (res.status !== 404) await this.check(res, "suppression");
  }

  /** Objets sous un préfixe (toutes les pages). */
  async list(prefix: string): Promise<{ key: string; size: number }[]> {
    const out: { key: string; size: number }[] = [];
    let token: string | undefined;
    for (let page = 0; page < 1000; page++) {
      const query: Record<string, string> = { "list-type": "2", prefix, ...(token ? { "continuation-token": token } : {}) };
      const xml = await (await this.check(await this.request("GET", "", { query }), "liste")).text();
      for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        const key = /<Key>([\s\S]*?)<\/Key>/.exec(m[1]!)?.[1];
        const size = Number(/<Size>(\d+)<\/Size>/.exec(m[1]!)?.[1] ?? 0);
        if (key) out.push({ key: key.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'"), size });
      }
      token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] : undefined;
      if (!token) break;
    }
    return out;
  }

  /**
   * Vérifie que le bucket est privé : une requête SANS signature (liste du bucket, puis lecture d'un objet connu) doit
   * être refusée. Renvoie la liste des accès publics constatés (vide = privé).
   */
  async publicAccess(sampleKey?: string): Promise<string[]> {
    const found: string[] = [];
    const base = `${this.url.protocol}//${this.url.host}${this.pathOf()}`;
    const list = await this.fetcher(`${base}?list-type=2&max-keys=1`, { method: "GET" }).catch(() => null);
    if (list?.ok) found.push("liste des fichiers lisible sans authentification");
    if (sampleKey) {
      const obj = await this.fetcher(`${this.url.protocol}//${this.url.host}${this.pathOf(sampleKey)}`, { method: "HEAD" }).catch(() => null);
      if (obj?.ok) found.push("vidéos lisibles sans authentification");
    }
    return found;
  }

  /** URL de lecture directe, valable `expires` secondes (le navigateur fait ses requêtes Range au stockage). */
  signedUrl(key: string, expires = 3600, opts: { contentType?: string; disposition?: string } = {}) {
    return presign({
      host: this.url.host, protocol: this.url.protocol, path: this.pathOf(key), accessKeyId: this.cfg.accessKeyId, secretAccessKey: this.cfg.secretAccessKey, region: this.cfg.region, now: new Date(), expires,
      extra: { ...(opts.contentType ? { "response-content-type": opts.contentType } : {}), ...(opts.disposition ? { "response-content-disposition": opts.disposition } : {}) },
    });
  }
}
