// Stockage à deux niveaux (disque + S3 compatible), contre un faux serveur S3 en mémoire qui vérifie la signature
// (présence) et applique les plages, les listes paginées et les suppressions.
import { mkdtempSync, promises as fs, utimesSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { S3Client } from "@/server/storage/s3";
import { setStorageDriver, storage, TieredStorage } from "@/server/storage";
import { serveVideo } from "@/server/storage/serve";
import { backupDate, localBackups, offsiteBackups } from "@/server/backups";

function fakeS3() {
  const objects = new Map<string, Buffer>();
  const log: string[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    if (!headers.get("authorization")?.startsWith("AWS4-HMAC-SHA256 Credential=KEY/")) return new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 });
    const key = decodeURIComponent(url.pathname.replace(/^\/bucket\/?/, ""));
    log.push(`${method} ${key || "?" + url.searchParams.get("prefix")}`);
    if (method === "PUT") {
      const chunks: Uint8Array[] = [];
      for await (const c of init!.body as unknown as AsyncIterable<Uint8Array>) chunks.push(c);
      const buf = Buffer.concat(chunks);
      if (Number(headers.get("content-length")) !== buf.length) return new Response("bad length", { status: 400 });
      objects.set(key, buf);
      return new Response(null, { status: 200 });
    }
    if (method === "GET" && !key) {
      const prefix = url.searchParams.get("prefix") ?? "";
      const all = [...objects.keys()].filter((k) => k.startsWith(prefix)).sort();
      const start = Number(url.searchParams.get("continuation-token") ?? 0);
      const page = all.slice(start, start + 2); // pages de 2 : la pagination est exercée
      const more = start + 2 < all.length;
      return new Response(`<ListBucketResult>${page.map((k) => `<Contents><Key>${k}</Key><Size>${objects.get(k)!.length}</Size></Contents>`).join("")}<IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${start + 2}</NextContinuationToken>` : ""}</ListBucketResult>`);
    }
    const obj = objects.get(key);
    if (method === "DELETE") return (objects.delete(key), new Response(null, { status: 204 }));
    if (!obj) return new Response(null, { status: 404 });
    if (method === "HEAD") return new Response(null, { status: 200, headers: { "content-length": String(obj.length) } });
    const r = /bytes=(\d+)-(\d+)/.exec(headers.get("range") ?? "");
    const body = r ? obj.subarray(Number(r[1]), Number(r[2]) + 1) : obj;
    return new Response(new Uint8Array(body), { status: r ? 206 : 200 });
  }) as typeof fetch;
  return { objects, log, client: new S3Client({ endpoint: "https://s3.test", bucket: "bucket", region: "auto", accessKeyId: "KEY", secretAccessKey: "SECRET" }, fetcher) };
}

afterEach(() => setStorageDriver(null));

const read = async (s: ReadableStream<Uint8Array>) => Buffer.from(await new Response(s).arrayBuffer()).toString();

describe("stockage externe S3", () => {
  it("copie à l'import, cache effacé après délai, relecture distante, re-téléchargement, quota, suppression", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "coachgg-s3-"));
    const s3 = fakeS3();
    const st = new TieredStorage(root, s3.client);
    setStorageDriver(st);
    const src = path.join(root, "tmp.mp4");
    await fs.writeFile(src, "0123456789abcdef");
    await st.importFile("recordings/u1/r1/playback.mp4", src);
    expect(s3.objects.get("recordings/u1/r1/playback.mp4")?.toString()).toBe("0123456789abcdef");
    // Envoi en cours (append) : reste local, jamais effacé du cache
    await st.append("recordings/u1/r1/original.webm", new TextEncoder().encode("partiel"));
    for (const k of ["recordings/u1/r1/a.json", "recordings/u1/r1/b.json"]) {
      await fs.writeFile(path.join(root, "x.json"), "{}");
      await st.importFile(k, path.join(root, "x.json"));
    }
    // Fichiers récents : conservés
    expect(await st.trimCache(86400_000)).toEqual({ files: 0, bytes: 0 });
    const old = new Date(Date.now() - 3 * 86400_000);
    for (const k of ["playback.mp4", "original.webm", "a.json", "b.json"]) utimesSync(path.join(root, "recordings/u1/r1", k), old, old);
    expect(await st.trimCache(86400_000)).toEqual({ files: 3, bytes: 20 });
    expect(existsSync(st.localPath("recordings/u1/r1/playback.mp4"))).toBe(false);
    expect(existsSync(st.localPath("recordings/u1/r1/original.webm"))).toBe(true); // envoi en cours : ni effacé…
    expect(s3.objects.has("recordings/u1/r1/original.webm")).toBe(false); // …ni copié

    // Lecture : taille et plage depuis le stockage externe ; la vidéo est servie par redirection signée
    expect(await st.size("recordings/u1/r1/playback.mp4")).toBe(16);
    expect(await read(st.readStream("recordings/u1/r1/playback.mp4", { start: 2, end: 5 }))).toBe("2345");
    const res = await serveVideo(new Request("http://x/v", { headers: { range: "bytes=0-" } }), "recordings/u1/r1/playback.mp4");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/^https:\/\/s3\.test\/bucket\/recordings\/u1\/r1\/playback\.mp4\?X-Amz-Algorithm=AWS4-HMAC-SHA256.*X-Amz-Signature=/);
    // Traitement : re-téléchargé à la demande
    const p = await storage().ensureLocal("recordings/u1/r1/playback.mp4");
    expect(await fs.readFile(p, "utf8")).toBe("0123456789abcdef");
    expect((await serveVideo(new Request("http://x/v"), "recordings/u1/r1/playback.mp4")).status).toBe(200); // de nouveau local

    // Quota : fichiers locaux et distants comptés une seule fois
    expect(await st.usageBytes("recordings/u1/")).toBe(16 + 7 + 2 + 2);
    // Passage au stockage externe : copie de ce qui manque
    expect(await st.syncAll()).toEqual({ files: 1, bytes: 7 });
    // Suppression : disque et stockage externe (liste paginée)
    await st.deletePrefix("recordings/u1/");
    expect(s3.objects.size).toBe(0);
    expect(existsSync(path.join(root, "recordings/u1"))).toBe(false);
  });

  it("refus du stockage externe : message clair", async () => {
    const bad = new S3Client({ endpoint: "https://s3.test", bucket: "bucket", region: "auto", accessKeyId: "AUTRE", secretAccessKey: "x" }, fakeS3().client["fetcher" as never]);
    await expect(bad.head("x")).rejects.toThrow(/Stockage externe : lecture refusé \(403\) AccessDenied/);
  });
});

describe("sauvegardes hors du serveur", () => {
  it("copie les nouveaux exports, ignore les fichiers étrangers, supprime les copies distantes de plus de 30 jours (jamais la plus récente)", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "coachgg-bk-"));
    await fs.writeFile(path.join(dir, "coachgg-20261130-0300.dump"), "aaa");
    await fs.writeFile(path.join(dir, "coachgg-20261201-030012.dump"), "bbbb");
    await fs.writeFile(path.join(dir, "coachgg-20261201-0300-avant-restauration.dump"), "x"); // pas une sauvegarde régulière
    await fs.writeFile(path.join(dir, "notes.txt"), "x");
    const s3 = fakeS3();
    s3.objects.set("backups/coachgg-20261001-0300.dump", Buffer.from("vieux"));
    const now = new Date("2026-12-01T12:00:00Z");
    expect((await localBackups(dir)).map((b) => b.name)).toEqual(["coachgg-20261201-030012.dump", "coachgg-20261130-0300.dump"]);
    expect(backupDate("coachgg-20261201-030012.dump")?.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(await offsiteBackups(s3.client, dir, now)).toEqual({ uploaded: 2, pruned: 1 });
    expect([...s3.objects.keys()].sort()).toEqual(["backups/coachgg-20261130-0300.dump", "backups/coachgg-20261201-030012.dump"]);
    expect(await offsiteBackups(s3.client, dir, now)).toEqual({ uploaded: 0, pruned: 0 }); // déjà copiés
    // Seule copie distante, même ancienne : conservée
    const lone = fakeS3();
    lone.objects.set("backups/coachgg-20200101-0300.dump", Buffer.from("seul"));
    expect(await offsiteBackups(lone.client, mkdtempSync(path.join(os.tmpdir(), "coachgg-bk-")), now)).toEqual({ uploaded: 0, pruned: 0 });
  });
});
