// Rapport d'erreurs : chaque erreur inattendue (serveur, worker, navigateur) est enregistrée, regroupée par empreinte
// (message normalisé + première ligne utile de la pile). Les administrateurs sont prévenus à la première occurrence,
// puis au plus une fois par heure si elle se répète, et de nouveau si elle revient après avoir été marquée résolue.
// Aucune donnée personnelle : pas de corps de requête, pas de paramètres d'URL, pas d'en-têtes.
import { createHash } from "node:crypto";
import { prisma } from "./db";
import { notify } from "./notifications";

const RENOTIFY_MS = 3600_000;

/** Message sans identifiants variables (nombres, identifiants, adresses e-mail) pour regrouper les occurrences. */
export function normalizeMessage(m: string) {
  return m
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, "<uuid>")
    .replace(/\bc[a-z0-9]{20,}\b/g, "<id>")
    .replace(/\d+/g, "<n>")
    .slice(0, 300);
}

/** Première ligne de pile qui pointe vers notre code (src/…), sinon la première. */
export function topFrame(stack?: string | null) {
  const lines = (stack ?? "").split("\n").slice(1).map((l) => l.trim());
  return (lines.find((l) => /src[\\/]/.test(l) && !/node_modules/.test(l)) ?? lines[0] ?? "").replace(/:\d+:\d+\)?$/, "");
}

export const fingerprintOf = (source: string, message: string, stack?: string | null) =>
  createHash("sha256").update(`${source}|${normalizeMessage(message)}|${topFrame(stack)}`).digest("hex").slice(0, 32);

export async function reportError(source: "server" | "client" | "worker", err: unknown, ctx: { path?: string | null } = {}) {
  try {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 1000) || "Erreur sans message";
    const stack = err instanceof Error && err.stack ? err.stack.slice(0, 4000) : null;
    const path = ctx.path ? ctx.path.split("?")[0]!.slice(0, 200) : null; // jamais les paramètres d'URL
    const fp = fingerprintOf(source, message, stack);
    const now = new Date();
    const e = await prisma.errorEvent.upsert({
      where: { fingerprint: fp },
      update: { count: { increment: 1 }, lastSeen: now, message, stack, path },
      create: { fingerprint: fp, source, message, stack, path },
    });
    const reopened = !!e.resolvedAt;
    const due = !e.notifiedAt || now.getTime() - e.notifiedAt.getTime() > RENOTIFY_MS;
    if (reopened || (due && (e.count === 1 || !e.notifiedAt || e.count % 10 === 0))) {
      await prisma.errorEvent.update({ where: { id: e.id }, data: { notifiedAt: now, resolvedAt: null } });
      const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
      for (const a of admins)
        await notify(a.id, {
          type: "error_report",
          title: `${reopened ? "Erreur revenue" : e.count > 1 ? `Erreur répétée (${e.count}×)` : "Nouvelle erreur"} : ${message.slice(0, 80)}`,
          body: `${source}${path ? ` · ${path}` : ""}`,
          link: "/app/admin#erreurs",
        });
    }
    return e;
  } catch {
    return null; // le rapport d'erreur ne doit jamais provoquer d'erreur
  }
}

export async function listErrors(includeResolved = false) {
  return prisma.errorEvent.findMany({ where: includeResolved ? {} : { resolvedAt: null }, orderBy: { lastSeen: "desc" }, take: 50 });
}

export async function resolveError(id: string) {
  await prisma.errorEvent.update({ where: { id }, data: { resolvedAt: new Date() } });
}
