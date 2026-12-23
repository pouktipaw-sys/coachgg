// API de la console Morjex (application séparée de gestion de CoachGG).
// Accès uniquement avec la clé MORJEX_API_KEY envoyée en « Authorization: Bearer … ».
// Morjex ne voit jamais les mots de passe, les jetons de session ni le contenu des vidéos.
import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "./db";
import { HttpError, notFound } from "./errors";
import { clientIp, handler } from "./http";
import { recordSecurityEvent, securityEvents, suspiciousIps } from "./securityLog";
import { env, integrationStatus } from "@/lib/env";
import { missingLegalFields } from "@/lib/legal";

export const MORJEX_MIN_KEY = 32;

export function morjexKey(): string | null {
  const k = process.env.MORJEX_API_KEY?.trim();
  return k && k.length >= MORJEX_MIN_KEY ? k : null;
}

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Compare la clé reçue à MORJEX_API_KEY en temps constant. */
export function checkMorjexKey(header: string | null, expected = morjexKey()): boolean {
  if (!expected) return false;
  const m = header?.match(/^Bearer (\S+)$/);
  if (!m) return false;
  return timingSafeEqual(digest(m[1]!), digest(expected));
}

type Ctx<P> = { params: Promise<P> };

// Après 10 clés refusées en 15 minutes, l'adresse IP est bloquée (même avec la bonne clé).
const failures = new Map<string, number[]>();
const WINDOW = 15 * 60_000;
function recent(ip: string) {
  return (failures.get(ip) ?? []).filter((t) => Date.now() - t < WINDOW);
}
function blocked(ip: string) {
  return process.env.DISABLE_RATE_LIMIT !== "1" && recent(ip).length >= 10;
}
function fail(ip: string) {
  failures.set(ip, [...recent(ip), Date.now()]);
}

/** Route réservée à Morjex : clé obligatoire, échecs limités par adresse IP. */
export function morjexRoute<P = Record<string, string>>(fn: (req: NextRequest, params: P) => Promise<Response>) {
  const inner = handler<P>(async (req, params) => {
    if (!morjexKey()) throw new HttpError(503, "morjex_disabled", "Console Morjex désactivée : MORJEX_API_KEY absente ou trop courte.");
    const ip = clientIp(req);
    if (blocked(ip)) throw new HttpError(429, "rate_limited", "Trop de tentatives, réessayez plus tard.");
    if (!checkMorjexKey(req.headers.get("authorization"))) {
      recordSecurityEvent("morjex_key_refused", ip);
      fail(ip);
      throw new HttpError(401, "morjex_unauthorized", "Clé Morjex invalide.");
    }
    return fn(req, params);
  });
  return (req: NextRequest, ctx: Ctx<P>) => inner(req, ctx);
}

const DAY = 86400_000;

export async function morjexStats() {
  const now = new Date();
  const ago = (d: number) => new Date(now.getTime() - d * DAY);
  const [total, admins, suspended, premium, new1, new7, new30, activeSessions, sessionUsers, active7, devices, recordings, openReports, recent] =
    await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: "ADMIN" } }),
      prisma.user.count({ where: { suspendedAt: { not: null } } }),
      prisma.user.count({ where: { plan: { not: "FREE" }, OR: [{ planUntil: null }, { planUntil: { gt: now } }] } }),
      prisma.user.count({ where: { createdAt: { gte: ago(1) } } }),
      prisma.user.count({ where: { createdAt: { gte: ago(7) } } }),
      prisma.user.count({ where: { createdAt: { gte: ago(30) } } }),
      prisma.session.count({ where: { expiresAt: { gt: now } } }),
      prisma.session.groupBy({ by: ["userId"], where: { expiresAt: { gt: now } } }),
      prisma.session.groupBy({ by: ["userId"], where: { createdAt: { gte: ago(7) } } }),
      prisma.device.count({ where: { revokedAt: null } }),
      prisma.recording.count(),
      prisma.communityReport.count({ where: { resolvedAt: null } }),
      prisma.user.findMany({ where: { createdAt: { gte: ago(14) } }, select: { createdAt: true } }),
    ]);
  // Inscriptions par jour sur 14 jours (jour UTC).
  const days = Array.from({ length: 14 }, (_, i) => ago(13 - i).toISOString().slice(0, 10));
  const perDay = new Map(days.map((d) => [d, 0]));
  for (const u of recent) {
    const d = u.createdAt.toISOString().slice(0, 10);
    if (perDay.has(d)) perDay.set(d, perDay.get(d)! + 1);
  }
  return {
    users: { total, admins, suspended, premium, new24h: new1, new7d: new7, new30d: new30 },
    sessions: { active: activeSessions, connectedUsers: sessionUsers.length, activeUsers7d: active7.length },
    devices,
    recordings,
    openReports,
    signups: days.map((day) => ({ day, count: perDay.get(day)! })),
    generatedAt: now.toISOString(),
  };
}

const listSchema = z.object({
  q: z.string().trim().max(100).optional().default(""),
  filter: z.enum(["all", "admins", "suspended", "premium", "connected"]).optional().default("all"),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
});
const PAGE = 50;

export async function morjexUsers(raw: unknown) {
  const { q, filter, page } = listSchema.parse(raw);
  const now = new Date();
  const where = {
    AND: [
      q ? { OR: [{ email: { contains: q, mode: "insensitive" as const } }, { displayName: { contains: q, mode: "insensitive" as const } }] } : {},
      filter === "admins" ? { role: "ADMIN" as const } : {},
      filter === "suspended" ? { suspendedAt: { not: null } } : {},
      filter === "premium" ? { plan: { not: "FREE" } } : {},
      filter === "connected" ? { sessions: { some: { expiresAt: { gt: now } } } } : {},
    ],
  };
  const [count, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: {
        id: true, email: true, displayName: true, role: true, plan: true, planUntil: true, createdAt: true, suspendedAt: true,
        sessions: { where: { expiresAt: { gt: now } }, select: { createdAt: true }, orderBy: { createdAt: "desc" } },
        devices: { where: { revokedAt: null }, select: { id: true } },
        gameIdentities: { select: { gameName: true, tagLine: true }, take: 3 },
      },
    }),
  ]);
  return {
    count,
    page,
    pages: Math.max(1, Math.ceil(count / PAGE)),
    users: rows.map(({ sessions, devices, gameIdentities, ...u }) => ({
      ...u,
      activeSessions: sessions.length,
      lastLoginAt: sessions[0]?.createdAt ?? null,
      devices: devices.length,
      riotIds: gameIdentities.map((g) => `${g.gameName}#${g.tagLine}`),
    })),
  };
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("suspend") }),
  z.object({ action: z.literal("unsuspend") }),
  z.object({ action: z.literal("revokeSessions") }),
  z.object({ action: z.literal("setRole"), role: z.enum(["USER", "ADMIN"]) }),
]);

export async function morjexUpdateUser(id: string, raw: unknown, ip = "morjex") {
  const input = actionSchema.parse(raw);
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, role: true, suspendedAt: true } });
  if (!user) throw notFound("Compte");
  // Ne jamais laisser CoachGG sans administrateur actif.
  const losesAdmin = user.role === "ADMIN" && !user.suspendedAt && (input.action === "suspend" || (input.action === "setRole" && input.role === "USER"));
  if (losesAdmin) {
    const others = await prisma.user.count({ where: { role: "ADMIN", suspendedAt: null, id: { not: id } } });
    if (others === 0) throw new HttpError(409, "last_admin", "Impossible : c'est le dernier administrateur actif.");
  }
  const now = new Date();
  let detail = "";
  if (input.action === "suspend") {
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { suspendedAt: now } }),
      prisma.session.deleteMany({ where: { userId: id } }),
      prisma.device.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } }),
    ]);
    detail = "suspendu (sessions fermées, appareils révoqués)";
  } else if (input.action === "unsuspend") {
    await prisma.user.update({ where: { id }, data: { suspendedAt: null } });
    detail = "réactivé";
  } else if (input.action === "revokeSessions") {
    const r = await prisma.session.deleteMany({ where: { userId: id } });
    detail = `${r.count} session(s) fermée(s)`;
  } else {
    await prisma.user.update({ where: { id }, data: { role: input.role } });
    detail = input.role === "ADMIN" ? "promu administrateur" : "n'est plus administrateur";
  }
  recordSecurityEvent("morjex_action", ip, `${user.email} : ${detail}`);
  return { ok: true, detail };
}

export async function morjexSecurity() {
  const now = new Date();
  const [admins, suspended] = await Promise.all([
    prisma.user.findMany({
      where: { role: "ADMIN" },
      select: { id: true, email: true, displayName: true, suspendedAt: true, sessions: { where: { expiresAt: { gt: now } }, select: { createdAt: true }, orderBy: { createdAt: "desc" } } },
    }),
    prisma.user.findMany({ where: { suspendedAt: { not: null } }, select: { id: true, email: true, displayName: true, suspendedAt: true }, orderBy: { suspendedAt: "desc" }, take: 100 }),
  ]);
  const integ = integrationStatus();
  const checks = [
    { id: "https", ok: env.appUrl.startsWith("https://"), label: "Adresse publique en HTTPS (APP_URL)" },
    { id: "smtp", ok: integ.mailer === "configured", label: "Envoi d'emails configuré (récupération de mot de passe)" },
    { id: "legal", ok: missingLegalFields().length === 0, label: "Mentions légales complètes" },
    { id: "admins", ok: admins.filter((a) => !a.suspendedAt).length >= 1, label: "Au moins un administrateur actif" },
    { id: "rateLimit", ok: process.env.DISABLE_RATE_LIMIT !== "1", label: "Limitation des tentatives de connexion active" },
  ];
  return {
    checks,
    admins: admins.map(({ sessions, ...a }) => ({ ...a, activeSessions: sessions.length, lastLoginAt: sessions[0]?.createdAt ?? null })),
    suspended,
    suspiciousIps: suspiciousIps(),
    events: securityEvents(),
    note: "Le journal est gardé en mémoire : il repart de zéro quand CoachGG redémarre.",
  };
}
