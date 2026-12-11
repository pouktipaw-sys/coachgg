// Tâches du projet (liste à faire de l'administrateur).
import { z } from "zod";
import { prisma } from "../db";
import { notFound } from "../errors";

export const TASK_STATUSES = ["TODO", "DOING", "DONE"] as const;

const dateInput = z
  .union([z.string().trim().max(40), z.null()])
  .optional()
  .transform((v, ctx) => {
    if (v === undefined) return undefined;
    if (v === null || v === "") return null;
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T23:59:00` : v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "Date invalide." });
      return z.NEVER;
    }
    return d;
  });

export const taskCreateSchema = z.object({
  title: z.string().trim().min(2).max(200),
  notes: z.string().trim().max(5000).optional().transform((v) => v || null),
  priority: z.number().int().min(1).max(4).default(2),
  area: z.string().trim().max(40).optional().transform((v) => v || null),
  dueAt: dateInput,
  status: z.enum(TASK_STATUSES).default("TODO"),
  alertId: z.string().max(40).optional(),
});

export const taskUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  notes: z.string().trim().max(5000).nullable().optional().transform((v) => (v === undefined ? undefined : v || null)),
  priority: z.number().int().min(1).max(4).optional(),
  area: z.string().trim().max(40).nullable().optional().transform((v) => (v === undefined ? undefined : v || null)),
  dueAt: dateInput,
  status: z.enum(TASK_STATUSES).optional(),
});

export async function createTask(userId: string, raw: unknown) {
  const t = taskCreateSchema.parse(raw);
  return prisma.adminTask.create({ data: { ...t, dueAt: t.dueAt ?? null, doneAt: t.status === "DONE" ? new Date() : null, createdById: userId } });
}

export async function updateTask(id: string, raw: unknown) {
  const patch = taskUpdateSchema.parse(raw);
  const prev = await prisma.adminTask.findUnique({ where: { id } });
  if (!prev) throw notFound("Tâche");
  const doneAt = patch.status === undefined ? undefined : patch.status === "DONE" ? (prev.doneAt ?? new Date()) : null;
  return prisma.adminTask.update({ where: { id }, data: { ...patch, ...(doneAt !== undefined ? { doneAt } : {}) } });
}

export async function deleteTask(id: string) {
  const r = await prisma.adminTask.deleteMany({ where: { id } });
  if (!r.count) throw notFound("Tâche");
}

export async function listTasks(opts: { includeDoneDays?: number } = {}) {
  const since = new Date(Date.now() - (opts.includeDoneDays ?? 14) * 86400_000);
  const rows = await prisma.adminTask.findMany({ where: { OR: [{ status: { not: "DONE" } }, { doneAt: { gte: since } }] }, take: 500 });
  const statusRank = { DOING: 0, TODO: 1, DONE: 2 } as Record<string, number>;
  return rows.sort(
    (a, b) =>
      statusRank[a.status]! - statusRank[b.status]! ||
      b.priority - a.priority ||
      (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

/** Crée une tâche à partir d'une alerte (titre et lien repris), et marque l'alerte comme vue. */
export async function taskFromAlert(userId: string, alertId: string) {
  const a = await prisma.adminAlert.findUnique({ where: { id: alertId } });
  if (!a) throw notFound("Alerte");
  const existing = await prisma.adminTask.findFirst({ where: { alertId, status: { not: "DONE" } } });
  if (existing) return existing;
  const priority = a.severity === "CRITICAL" ? 4 : a.severity === "WARNING" ? 3 : 2;
  const area = a.category === "security" ? "Sécurité" : a.category === "data" ? "Données" : "Exploitation";
  const task = await prisma.adminTask.create({ data: { title: a.title.slice(0, 200), notes: a.body, priority, area, alertId, createdById: userId } });
  await prisma.adminAlert.update({ where: { id: alertId }, data: { acknowledgedAt: new Date() } });
  return task;
}
