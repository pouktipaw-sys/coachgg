// Journal des évènements de sécurité (connexions échouées, réinitialisations, changements sensibles).
// Pas d'adresse IP en clair : une empreinte salée suffit à repérer une même source sans la conserver.
import { createHash } from "node:crypto";
import { prisma } from "../db";
import { pilotSalt } from "./settings";

export type SecurityEventKind = "login_failed" | "login_rate_limited" | "password_reset_requested" | "password_changed" | "email_changed";

export const SECURITY_EVENT_LABEL: Record<string, string> = {
  login_failed: "Connexion échouée",
  login_rate_limited: "Connexions bloquées (trop de tentatives)",
  password_reset_requested: "Réinitialisation de mot de passe demandée",
  password_changed: "Mot de passe modifié",
  email_changed: "Adresse e-mail modifiée",
};

export async function ipFingerprint(ip?: string | null) {
  if (!ip) return null;
  return createHash("sha256").update(`${await pilotSalt()}|${ip}`).digest("hex").slice(0, 16);
}

/** N'échoue jamais : la journalisation ne doit pas bloquer une connexion. */
export async function recordSecurityEvent(kind: SecurityEventKind, ctx: { userId?: string | null; ip?: string | null; detail?: string } = {}) {
  try {
    await prisma.securityEvent.create({ data: { kind, userId: ctx.userId ?? null, ipHash: await ipFingerprint(ctx.ip), detail: ctx.detail?.slice(0, 300) ?? null } });
  } catch {
    /* journal indisponible : on continue */
  }
}

export async function recentSecurityEvents(take = 50) {
  const events = await prisma.securityEvent.findMany({ orderBy: { createdAt: "desc" }, take });
  const users = await prisma.user.findMany({ where: { id: { in: events.map((e) => e.userId).filter((x): x is string => !!x) } }, select: { id: true, displayName: true, role: true } });
  return events.map((e) => ({ ...e, user: users.find((u) => u.id === e.userId) ?? null }));
}

/** Évènements conservés 90 jours. */
export async function purgeSecurityEvents(now = new Date()) {
  const r = await prisma.securityEvent.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 90 * 86400_000) } } });
  return r.count;
}
