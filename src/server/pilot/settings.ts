// Réglages du centre de pilotage (seuils des règles, notifications) et état interne de la surveillance.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";

export const SEVERITIES = ["INFO", "WARNING", "CRITICAL"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const CATEGORIES = ["security", "data", "ops"] as const;
export type Category = (typeof CATEGORIES)[number];

export const pilotSettingsSchema = z.object({
  notify: z.object({
    /** Gravité minimale pour recevoir une notification (cloche + push). */
    minSeverity: z.enum(SEVERITIES).default("WARNING"),
    security: z.boolean().default(true),
    data: z.boolean().default(true),
    ops: z.boolean().default(true),
    /** Heure (0-23, heure de Paris) du résumé quotidien ; null = pas de résumé. */
    digestHour: z.number().int().min(0).max(23).nullable().default(9),
  }).default({ minSeverity: "WARNING", security: true, data: true, ops: true, digestHour: 9 }),
  thresholds: z.object({
    /** Échecs de connexion depuis une même adresse en une heure. */
    failedLoginsPerHour: z.number().int().min(1).max(10_000).default(10),
    /** Demandes de réinitialisation de mot de passe en une heure (tous comptes). */
    resetRequestsPerHour: z.number().int().min(1).max(10_000).default(20),
    /** Traitements échoués sur 24 h. */
    jobFailuresPerDay: z.number().int().min(1).max(10_000).default(5),
    /** Minutes d'attente d'une tâche avant de considérer le worker arrêté. */
    queueStaleMinutes: z.number().int().min(5).max(10_000).default(30),
    /** Espace disque libre minimal (%) du dossier de stockage. */
    diskFreePercent: z.number().min(1).max(90).default(10),
    /** Coût IA (coach + analyses) sur 24 h, en dollars. */
    aiCostPerDayUsd: z.number().min(0.01).max(100_000).default(5),
    /** Notifier les nouveaux inscrits (regroupés par jour). */
    signups: z.boolean().default(true),
    /** Notifier les paliers d'utilisateurs (10, 25, 50, 100…). */
    milestones: z.boolean().default(true),
  }).default({ failedLoginsPerHour: 10, resetRequestsPerHour: 20, jobFailuresPerDay: 5, queueStaleMinutes: 30, diskFreePercent: 10, aiCostPerDayUsd: 5, signups: true, milestones: true }),
});
export type PilotSettings = z.infer<typeof pilotSettingsSchema>;

/** État interne : comptes administrateurs connus, dernier résumé, dernier audit des dépendances… */
export type PilotState = {
  knownAdmins?: string[];
  lastUserCount?: number;
  lastSignupCheck?: string;
  lastDigestDay?: string;
  lastWatchAt?: string;
  lastAuditAt?: string;
  audit?: { at: string; ok: boolean; counts?: Record<string, number>; top?: { name: string; severity: string; title: string; url?: string }[]; error?: string };
};

const SETTINGS = "pilot:settings";
const STATE = "pilot:state";
const SALT = "pilot:salt";

async function read(key: string) {
  return (await prisma.adminSetting.findUnique({ where: { key } }))?.value ?? null;
}
async function write(key: string, value: unknown) {
  const v = value as Prisma.InputJsonValue;
  await prisma.adminSetting.upsert({ where: { key }, update: { value: v }, create: { key, value: v } });
}

export async function getPilotSettings(): Promise<PilotSettings> {
  const parsed = pilotSettingsSchema.safeParse((await read(SETTINGS)) ?? {});
  return parsed.success ? parsed.data : pilotSettingsSchema.parse({});
}

export async function savePilotSettings(raw: unknown) {
  const s = pilotSettingsSchema.parse(raw);
  await write(SETTINGS, s);
  return s;
}

export async function getPilotState(): Promise<PilotState> {
  return ((await read(STATE)) as PilotState | null) ?? {};
}
export async function updatePilotState(patch: Partial<PilotState>) {
  const s = { ...(await getPilotState()), ...patch };
  await write(STATE, s);
  return s;
}

let saltCache: string | null = null;
/** Sel aléatoire propre à l'installation, pour les empreintes d'adresses IP. */
export async function pilotSalt() {
  if (saltCache) return saltCache;
  const existing = (await read(SALT)) as string | null;
  if (existing) return (saltCache = existing);
  const fresh = randomBytes(24).toString("hex");
  await prisma.adminSetting.upsert({ where: { key: SALT }, update: {}, create: { key: SALT, value: fresh } });
  return (saltCache = ((await read(SALT)) as string) ?? fresh);
}
