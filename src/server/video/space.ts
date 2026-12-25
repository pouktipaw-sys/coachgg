// Place limitée (Vercel Blob gratuit : 1 Go en moyenne) : au-delà du plafond, les vidéos les plus anciennes sont
// retirées. Leur analyse, leurs moments, schémas et conseils restent ; le lecteur propose de rouvrir le fichier du PC.
import { prisma } from "../db";
import { blobStore } from "../storage";
import { env } from "@/lib/env";

const isVideo = (key: string) => /\.(mp4|m4v|mov|webm|mkv)$/i.test(key);

/** Choisit les vidéos à retirer, de la plus ancienne à la plus récente, sans jamais toucher à `keepId`. Fonction pure. */
export function pickEvictions(items: { id: string; bytes: number; at: number }[], maxBytes: number, keepId?: string) {
  let total = items.reduce((a, b) => a + b.bytes, 0);
  const out: string[] = [];
  for (const i of [...items].sort((a, b) => a.at - b.at)) {
    if (total <= maxBytes) break;
    if (i.id === keepId || i.bytes === 0) continue;
    total -= i.bytes;
    out.push(i.id);
  }
  return out;
}

export async function trimBlobVideos(keepId?: string) {
  const store = blobStore();
  if (!store) return 0;
  const files = (await store.list("recordings/")).filter((f) => isVideo(f.key));
  const byRec = new Map<string, { key: string; size: number }[]>();
  for (const f of files) {
    const id = f.key.split("/")[2];
    if (id) byRec.set(id, [...(byRec.get(id) ?? []), f]);
  }
  const recs = await prisma.recording.findMany({ where: { id: { in: [...byRec.keys()] } }, select: { id: true, createdAt: true, status: true } });
  const known = new Map(recs.map((r) => [r.id, r]));
  // Fichiers sans enregistrement (envoi annulé pendant le transfert) : supprimés. Traitements en cours : intouchables.
  for (const [id, list] of byRec) if (!known.has(id)) for (const f of list) await store.delete(f.key);
  const items = recs
    .filter((r) => r.status === "READY" || r.status === "FAILED")
    .map((r) => ({ id: r.id, at: r.createdAt.getTime(), bytes: byRec.get(r.id)!.reduce((a, b) => a + b.size, 0) }));
  const evict = pickEvictions(items, env.blobKeepBytes, keepId);
  for (const id of evict) {
    await prisma.recording.update({ where: { id }, data: { playbackKey: null, recapKey: null, recapStatus: null, sizeBytes: 0n, receivedBytes: 0n } });
    await prisma.clip.updateMany({ where: { recordingId: id, exportKey: { not: null } }, data: { exportKey: null, exportStatus: null } });
    for (const f of byRec.get(id)!) await store.delete(f.key);
  }
  return evict.length;
}
