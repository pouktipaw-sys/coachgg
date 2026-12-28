// Place limitée (disque du serveur, ou Vercel Blob gratuit) : au-delà du plafond, les vidéos les plus anciennes sont
// retirées. Leur analyse, leurs moments, schémas et conseils restent ; le lecteur propose de rouvrir le fichier du PC.
import { prisma } from "../db";
import { statfs } from "node:fs/promises";
import { blobStore, recordingPrefix, storage } from "../storage";
import { notify } from "../notifications";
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

/** Octets libres sur le disque des vidéos (null si le système ne sait pas répondre). */
export async function freeDiskBytes() {
  try {
    const f = await statfs(env.storageDir);
    return f.bavail * f.bsize;
  } catch {
    return null; // dossier pas encore créé
  }
}

/** Un nouvel envoi tient-il sur le disque ? (fichier + version lisible, envois déjà commencés, réserve pour la base) */
export function fitsOnDisk(free: number, incoming: number, pendingUploads: number, reserve: number) {
  return free - pendingUploads - incoming * 2 >= reserve;
}

/** Retire les plus anciennes vidéos du disque au-delà de STORAGE_KEEP_BYTES (jamais sans ce réglage). Le propriétaire est prévenu. */
export async function trimLocalVideos(keepBytes = env.storageKeepBytes) {
  if (!keepBytes || blobStore() || env.s3) return 0;
  const st = storage();
  const recs = await prisma.recording.findMany({
    where: { status: { in: ["READY", "FAILED"] }, sizeBytes: { gt: 0 }, jobs: { none: { status: { in: ["PENDING", "RUNNING"] } } } },
    select: { id: true, ownerId: true, title: true, createdAt: true, originalKey: true, playbackKey: true, recapKey: true },
  });
  const total = await st.usageBytes("recordings/");
  const items = await Promise.all(recs.map(async (r) => ({ id: r.id, at: r.createdAt.getTime(), bytes: await st.usageBytes(recordingPrefix(r.ownerId, r.id)) })));
  // Les fichiers en cours de traitement comptent dans le total mais ne sont pas retirables.
  const busy = Math.max(0, total - items.reduce((a, b) => a + b.bytes, 0));
  const evict = new Set(pickEvictions(items, Math.max(0, keepBytes - busy)));
  for (const r of recs.filter((x) => evict.has(x.id))) {
    const clips = await prisma.clip.findMany({ where: { recordingId: r.id, exportKey: { not: null } }, select: { exportKey: true } });
    await prisma.recording.update({ where: { id: r.id }, data: { playbackKey: null, recapKey: null, recapStatus: null, sizeBytes: 0n, receivedBytes: 0n } });
    await prisma.clip.updateMany({ where: { recordingId: r.id, exportKey: { not: null } }, data: { exportKey: null, exportStatus: null } });
    for (const k of new Set([r.originalKey, r.playbackKey, r.recapKey, ...clips.map((c) => c.exportKey)])) if (k) await st.delete(k);
    await notify(r.ownerId, {
      type: "video_archived",
      title: "Vidéo retirée du serveur",
      body: `« ${r.title} » a été retirée pour faire de la place. Ses moments et conseils sont gardés ; tu peux rouvrir le fichier depuis ton PC.`,
      link: `/app/videos/${r.id}`,
    });
  }
  return evict.size;
}
