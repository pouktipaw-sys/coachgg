// Ouverture au public : confirmation d'email, file d'attente à plusieurs, disque plein, règles Riot.
import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { changeEmail, register, requestPasswordReset, resetPassword } from "@/server/auth/service";
import { needsVerification, requireVerifiedEmail, verifyEmail } from "@/server/auth/verifyEmail";
import { devOutbox } from "@/server/mailer";
import { claimNextJob, enqueueJob, interruptedTooOften, queueAhead, releaseJobs } from "@/server/jobs";
import { createUpload } from "@/server/video/uploads";
import { trimLocalVideos } from "@/server/video/space";
import { recordingPrefix, storage } from "@/server/storage";
import { QUICK_JOBS, STATS_JOBS, SYNC_JOBS, VIDEO_JOBS } from "@/lib/workerLanes";
import { publicProfile, setPublicProfile } from "@/server/publicProfile";
import { makeUser } from "./helpers";

afterEach(() => {
  delete process.env.SMTP_URL;
  delete process.env.DISK_RESERVE_BYTES;
});
const lastToken = () => devOutbox.at(-1)?.text.match(/token=([\w-]+)/)?.[1];
const signUp = (email: string) => register({ email, password: "motdepasse123", displayName: "Zoé", acceptTerms: true });

describe("confirmation de l'adresse email", () => {
  it("bloque l'envoi de vidéos tant que l'adresse n'est pas confirmée, puis l'autorise", async () => {
    devOutbox.length = 0;
    const { user } = await signUp("zoe@test.dev");
    const token = lastToken();
    process.env.SMTP_URL = "smtp://127.0.0.1:1";
    const file = { filename: "a.mp4", sizeBytes: 5000, mimeType: "video/mp4" };
    await expect(createUpload(user.id, file)).rejects.toMatchObject({ status: 403, code: "email_unverified" });
    await verifyEmail({ token });
    expect(await needsVerification(user.id)).toBe(false);
    expect((await createUpload(user.id, file)).status).toBe("UPLOADING");
    await expect(verifyEmail({ token })).rejects.toThrow(/invalide/); // usage unique
  });

  it("sans serveur d'envoi, ne bloque personne", async () => {
    const { user } = await signUp("zoe@test.dev");
    await expect(requireVerifiedEmail(user.id)).resolves.toBeUndefined();
  });

  it("un lien ne confirme que l'adresse à laquelle il a été envoyé ; un lien expiré est refusé", async () => {
    const { user } = await signUp("zoe@test.dev");
    const old = lastToken();
    await changeEmail(user.id, { email: "autre@test.dev", password: "motdepasse123" });
    await expect(verifyEmail({ token: old })).rejects.toThrow(/invalide/);
    const sent = devOutbox.filter((m) => m.to === "autre@test.dev").at(-1)!.text.match(/token=([\w-]+)/)![1];
    await prisma.emailVerificationToken.updateMany({ data: { expiresAt: new Date(0) } });
    await expect(verifyEmail({ token: sent })).rejects.toThrow(/expiré/);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerifiedAt).toBeNull();
  });

  it("changer d'adresse annule les liens de mot de passe partis à l'ancienne ; réinitialiser prouve l'adresse", async () => {
    const { user } = await signUp("zoe@test.dev");
    await requestPasswordReset("zoe@test.dev");
    const old = lastToken();
    await changeEmail(user.id, { email: "autre@test.dev", password: "motdepasse123" });
    await expect(resetPassword({ token: old, password: "nouveau-mdp-123" })).rejects.toThrow(/invalide/);
    await requestPasswordReset("autre@test.dev");
    await resetPassword({ token: lastToken(), password: "nouveau-mdp-123" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerifiedAt).not.toBeNull();
  });
});

const rec = (ownerId: string, title: string, extra = {}) =>
  prisma.recording.create({ data: { ownerId, title, originalFilename: "a.mp4", declaredMime: "", sizeBytes: 100n, originalKey: "x", status: "READY", ...extra } });

describe("file d'attente à plusieurs joueurs", () => {
  it("un joueur qui envoie 5 parties ne fait pas attendre les autres derrière ses 5 analyses", async () => {
    const [a, b] = [await makeUser("Ana"), await makeUser("Bob")];
    for (let i = 0; i < 5; i++) {
      const r = await rec(a.id, `a${i}`);
      await enqueueJob({ type: "ANALYZE_RECORDING", idempotencyKey: `analyze:${r.id}`, recordingId: r.id });
    }
    const rb = await rec(b.id, "b");
    const jb = await enqueueJob({ type: "ANALYZE_RECORDING", idempotencyKey: `analyze:${rb.id}`, recordingId: rb.id });
    expect(await queueAhead(jb)).toBe(5);
    const first = (await claimNextJob("w"))!;
    expect(first.recordingId).not.toBe(rb.id);
    expect((await claimNextJob("w"))!.recordingId).toBe(rb.id);
  });

  it("une vidéo à rendre lisible ne passe jamais par la file des analyses", async () => {
    const a = await makeUser("Ana");
    const r = await rec(a.id, "a");
    await enqueueJob({ type: "ANALYZE_RECORDING", idempotencyKey: "an", recordingId: r.id });
    await enqueueJob({ type: "PROCESS_RECORDING", idempotencyKey: "pr", recordingId: r.id });
    expect((await claimNextJob("w", { only: QUICK_JOBS }))?.type).toBe("PROCESS_RECORDING");
    expect((await claimNextJob("w", { except: [...STATS_JOBS, ...QUICK_JOBS] }))?.type).toBe("ANALYZE_RECORDING");
  });

  it("une vidéo n'attend pas la fin d'un long import Riot", async () => {
    const a = await makeUser("Ana");
    const r = await rec(a.id, "a");
    await enqueueJob({ type: "RIOT_SYNC", idempotencyKey: "sync-1" });
    await enqueueJob({ type: "RIOT_SYNC", idempotencyKey: "sync-2" });
    await enqueueJob({ type: "PROCESS_RECORDING", idempotencyKey: "pr", recordingId: r.id });
    expect((await claimNextJob("w", { only: SYNC_JOBS }))?.type).toBe("RIOT_SYNC");
    expect((await claimNextJob("w", { only: VIDEO_JOBS }))?.type).toBe("PROCESS_RECORDING");
    expect((await claimNextJob("w", { only: SYNC_JOBS }))?.type).toBe("RIOT_SYNC"); // un deuxième joueur passe en même temps
    expect(await claimNextJob("w", { only: VIDEO_JOBS })).toBeNull();
  });

  it("arrêt du worker : la tâche repart aussitôt sans compter d'essai ; plantages répétés : abandon", async () => {
    await enqueueJob({ type: "ANALYZE_RECORDING", idempotencyKey: "an", maxAttempts: 2 });
    const job = (await claimNextJob("w1"))!;
    expect(await releaseJobs("autre")).toBe(0);
    expect(await releaseJobs("w1")).toBe(1);
    const again = (await claimNextJob("w2"))!;
    expect(again.id).toBe(job.id);
    expect(again.attempts).toBe(1);
    expect(interruptedTooOften({ ...again, attempts: 4 })).toBe(false);
    expect(interruptedTooOften({ ...again, attempts: 5 })).toBe(true);
  });
});

describe("place sur le disque", () => {
  it("refuse un envoi qui remplirait le disque", async () => {
    const a = await makeUser("Ana");
    await storage().append("recordings/zz/y.bin", new Uint8Array(1)); // dossier créé
    process.env.DISK_RESERVE_BYTES = String(10 ** 15);
    await expect(createUpload(a.id, { filename: "a.mp4", sizeBytes: 5000 })).rejects.toMatchObject({ code: "disk_full" });
    await storage().deletePrefix("recordings/zz/");
  });

  it("retire les plus anciennes vidéos au-delà du plafond, garde les moments et prévient", async () => {
    const a = await makeUser("Ana");
    await storage().deletePrefix("recordings/");
    const make = async (title: string, day: number) => {
      const r = await rec(a.id, title, { createdAt: new Date(2026, 0, day) });
      const key = `${recordingPrefix(a.id, r.id)}playback.mp4`;
      await storage().append(key, new Uint8Array(1000));
      return prisma.recording.update({ where: { id: r.id }, data: { playbackKey: key, originalKey: key } });
    };
    const [old, recent] = [await make("vieille", 1), await make("récente", 2)];
    await prisma.recommendation.create({ data: { recordingId: old.id, kind: "MISTAKE", category: "ENGAGEMENT", title: "Moment", contextStartMs: 0, slowdownStartMs: 1, decisionMs: 2, endMs: 3, interpretation: "", alternatives: [], confidence: "MEDIUM", confidenceReason: "", advice: "" } });
    expect(await trimLocalVideos(0)).toBe(0); // sans réglage : jamais
    expect(await trimLocalVideos(5000)).toBe(0);
    expect(await trimLocalVideos(1500)).toBe(1);
    expect((await prisma.recording.findUniqueOrThrow({ where: { id: old.id } })).playbackKey).toBeNull();
    expect(await storage().size(old.playbackKey!)).toBeNull();
    expect(await storage().size(recent.playbackKey!)).toBe(1000);
    expect(await prisma.recommendation.count({ where: { recordingId: old.id } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: a.id, type: "video_archived" } })).toBe(1);
  });
});

describe("règles Riot", () => {
  it("le profil public ne montre jamais les parties personnalisées", async () => {
    const a = await makeUser("Ana");
    const { slug } = await setPublicProfile(a.id, true);
    for (const gameMode of ["CUSTOM", "RANKED_SOLO"])
      await prisma.match.create({ data: { createdById: a.id, gameMode, durationSec: 1800, source: "MANUAL", participants: { create: { userId: a.id, championName: gameMode, teamSide: 100, win: true } } } as never });
    expect((await publicProfile(slug!))!.games.map((g) => g.championName)).toEqual(["RANKED_SOLO"]);
  });
});
