// Relecture vidéo en équipe :
// • commentaires horodatés, visibles par toutes les personnes qui ont accès à la vidéo (propriétaire, partages) ;
// • relecture pilotée : un joueur démarre une séance, sa lecture (lecture/pause, position, vitesse) est suivie par les
//   autres, qui interrogent l'état chaque seconde. Séance close automatiquement après 30 min sans activité du pilote.
import { z } from "zod";
import { prisma } from "./db";
import { HttpError, notFound } from "./errors";
import { notify } from "./notifications";
import { requireRecordingView } from "./permissions";

const IDLE_MS = 30 * 60_000;

export async function listComments(userId: string, recordingId: string) {
  await requireRecordingView(userId, recordingId);
  return prisma.videoComment.findMany({ where: { recordingId }, orderBy: [{ atMs: "asc" }, { createdAt: "asc" }], include: { user: { select: { id: true, displayName: true } } } });
}

export async function addComment(userId: string, recordingId: string, raw: unknown) {
  await requireRecordingView(userId, recordingId);
  const { atMs, text } = z.object({ atMs: z.number().int().min(0).max(24 * 3600_000), text: z.string().trim().min(1).max(1000) }).parse(raw);
  const c = await prisma.videoComment.create({ data: { recordingId, userId, atMs, text }, include: { user: { select: { id: true, displayName: true } } } });
  // Le propriétaire est prévenu des commentaires des autres.
  const ownerId = (await prisma.recording.findUnique({ where: { id: recordingId }, select: { ownerId: true } }))?.ownerId;
  if (ownerId && ownerId !== userId) {
    const mm = Math.floor(atMs / 60000);
    const ss = String(Math.floor((atMs % 60000) / 1000)).padStart(2, "0");
    await notify(ownerId, { type: "video_comment", title: `${c.user.displayName} a commenté ta vidéo à ${mm}:${ss}`, body: text.slice(0, 200), link: `/app/videos/${recordingId}?t=${atMs}` });
  }
  return c;
}

export async function deleteComment(userId: string, commentId: string) {
  const c = await prisma.videoComment.findUnique({ where: { id: commentId }, include: { recording: { select: { ownerId: true } } } });
  if (!c || (c.userId !== userId && c.recording.ownerId !== userId)) throw notFound("Commentaire");
  await prisma.videoComment.delete({ where: { id: commentId } });
}

// ───────────── Relecture pilotée ─────────────

export async function startWatch(userId: string, recordingId: string) {
  await requireRecordingView(userId, recordingId);
  await prisma.watchSession.updateMany({ where: { recordingId, leaderId: userId, endedAt: null }, data: { endedAt: new Date() } });
  return prisma.watchSession.create({ data: { recordingId, leaderId: userId } });
}

const stateSchema = z.object({ playing: z.boolean(), positionMs: z.number().int().min(0).max(24 * 3600_000), rate: z.number().min(0.1).max(4) });

/** Le pilote publie l'état de sa lecture. */
export async function updateWatch(userId: string, sessionId: string, raw: unknown) {
  const s = await prisma.watchSession.findUnique({ where: { id: sessionId } });
  if (!s || s.endedAt) throw notFound("Séance");
  if (s.leaderId !== userId) throw new HttpError(403, "forbidden", "Seul le pilote de la séance contrôle la lecture.");
  return prisma.watchSession.update({ where: { id: sessionId }, data: stateSchema.parse(raw) });
}

export async function endWatch(userId: string, sessionId: string) {
  const s = await prisma.watchSession.findUnique({ where: { id: sessionId } });
  if (!s || s.leaderId !== userId) throw notFound("Séance");
  await prisma.watchSession.update({ where: { id: sessionId }, data: { endedAt: new Date() } });
}

/**
 * État pour les spectateurs : position extrapolée à l'instant présent (si la lecture est en cours), pour compenser
 * le délai entre deux interrogations. Séance inactive depuis 30 min : considérée terminée.
 */
export async function watchState(userId: string, sessionId: string, now = new Date()) {
  const s = await prisma.watchSession.findUnique({ where: { id: sessionId }, include: { leader: { select: { displayName: true } } } });
  if (!s) throw notFound("Séance");
  await requireRecordingView(userId, s.recordingId);
  const ended = !!s.endedAt || now.getTime() - s.updatedAt.getTime() > IDLE_MS;
  const elapsed = s.playing && !ended ? (now.getTime() - s.updatedAt.getTime()) * s.rate : 0;
  return { id: s.id, recordingId: s.recordingId, leader: s.leader.displayName, leaderId: s.leaderId, playing: s.playing && !ended, positionMs: Math.round(s.positionMs + elapsed), rate: s.rate, ended };
}

/** Séance en cours sur une vidéo (pour proposer de la rejoindre). */
export async function activeWatch(userId: string, recordingId: string) {
  const s = await prisma.watchSession.findFirst({ where: { recordingId, endedAt: null, updatedAt: { gte: new Date(Date.now() - IDLE_MS) } }, orderBy: { updatedAt: "desc" }, include: { leader: { select: { displayName: true } } } });
  return s ? { id: s.id, leader: s.leader.displayName, leaderId: s.leaderId, mine: s.leaderId === userId } : null;
}
