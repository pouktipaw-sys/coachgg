// Confirmation de l'adresse email : un lien à usage unique (48 h) envoyé à l'inscription et à chaque changement d'adresse.
// Sans serveur d'envoi (SMTP_URL absent), personne ne peut recevoir le lien : rien n'est alors bloqué.
import { z } from "zod";
import { prisma } from "../db";
import { HttpError, badRequest } from "../errors";
import { sendMail } from "../mailer";
import { newToken, sha256 } from "./session";
import { env } from "@/lib/env";

const TTL_MS = 48 * 3600_000;

export async function sendVerificationEmail(user: { id: string; email: string }) {
  const token = newToken();
  await prisma.emailVerificationToken.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
  await prisma.emailVerificationToken.create({ data: { id: sha256(token), userId: user.id, email: user.email, expiresAt: new Date(Date.now() + TTL_MS) } });
  return sendMail({
    to: user.email,
    subject: "CoachGG — confirme ton adresse email",
    text: `Bienvenue sur CoachGG !\n\nConfirme ton adresse pour envoyer des vidéos et jouer avec tes amis (lien valable 48 heures) :\n${env.appUrl}/verify-email?token=${token}\n\nTu n'as pas créé de compte ? Ignore ce message.`,
  });
}

/** Le lien ne vaut que pour l'adresse à laquelle il a été envoyé (adresse changée entre-temps : refusé). */
export async function verifyEmail(raw: unknown) {
  const { token } = z.object({ token: z.string().min(10).max(200) }).parse(raw);
  const rec = await prisma.emailVerificationToken.findUnique({ where: { id: sha256(token) }, include: { user: { select: { email: true } } } });
  if (!rec || rec.expiresAt < new Date() || rec.user.email !== rec.email) throw badRequest("Lien invalide ou expiré. Demande un nouvel email depuis le site.");
  await prisma.$transaction([
    prisma.user.update({ where: { id: rec.userId }, data: { emailVerifiedAt: new Date() } }),
    prisma.emailVerificationToken.deleteMany({ where: { userId: rec.userId } }),
  ]);
}

export async function resendVerification(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, email: true, emailVerifiedAt: true } });
  if (user.emailVerifiedAt) return { sent: false, verified: true };
  const r = await sendVerificationEmail(user);
  if (r.driver !== "console" && !r.delivered) throw new HttpError(502, "mail_failed", "L'email n'a pas pu partir. Réessaie dans quelques minutes.");
  return { sent: true, verified: false };
}

/** Cette personne doit-elle encore confirmer son adresse ? */
export async function needsVerification(userId: string) {
  if (!env.smtpUrl) return false;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true, role: true } });
  return !!u && !u.emailVerifiedAt && u.role !== "ADMIN";
}

/** Envoi de vidéos, publications, invitations : réservés aux adresses confirmées (évite les faux comptes). */
export async function requireVerifiedEmail(userId: string) {
  if (await needsVerification(userId))
    throw new HttpError(403, "email_unverified", "Confirme d'abord ton adresse email : clique sur le lien reçu à l'inscription (regarde aussi dans les spams).");
}
