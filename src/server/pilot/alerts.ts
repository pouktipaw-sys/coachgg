// Alertes du centre de pilotage : une ligne par problème (clé stable), ouverte, vue, puis fermée.
// Les administrateurs sont notifiés (cloche + push sur téléphone) à l'ouverture, à l'aggravation et au retour
// d'un problème, selon la gravité minimale et les catégories choisies dans les réglages.
import { prisma } from "../db";
import { notify } from "../notifications";
import { getPilotSettings, type Category, type PilotSettings, type Severity } from "./settings";

export const SEVERITY_RANK: Record<Severity, number> = { INFO: 1, WARNING: 2, CRITICAL: 3 };
const CRITICAL_RENOTIFY_MS = 6 * 3600_000;

export type AlertInput = {
  key: string;
  category: Category;
  severity: Severity;
  title: string;
  body?: string;
  link?: string;
  /** false : évènement ponctuel (attend un « Vu ») ; true (défaut) : se ferme quand la condition disparaît. */
  auto?: boolean;
  /** Notifier même si l'alerte est déjà ouverte (ex. nouveaux inscrits dans la journée). */
  renotify?: boolean;
  /** Jamais de notification (information déjà envoyée ailleurs). */
  silent?: boolean;
};

const CATEGORY_LABEL: Record<Category, string> = { security: "Sécurité", data: "Données", ops: "Exploitation" };

function shouldNotify(s: PilotSettings, a: { category: Category; severity: Severity }) {
  return s.notify[a.category] && SEVERITY_RANK[a.severity] >= SEVERITY_RANK[s.notify.minSeverity];
}

export async function notifyAdmins(n: { type: string; title: string; body?: string; link?: string }) {
  const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
  for (const a of admins) await notify(a.id, n);
  return admins.length;
}

export async function raiseAlert(a: AlertInput, settings?: PilotSettings, now = new Date()) {
  const s = settings ?? (await getPilotSettings());
  const prev = await prisma.adminAlert.findUnique({ where: { key: a.key } });
  const data = { category: a.category, severity: a.severity, title: a.title.slice(0, 200), body: a.body?.slice(0, 2000) ?? null, link: a.link ?? null, auto: a.auto ?? true, lastSeen: now };
  let reason: "new" | "back" | "worse" | "again" | null = null;
  let alert;
  if (!prev) {
    alert = await prisma.adminAlert.create({ data: { key: a.key, ...data, firstSeen: now } });
    reason = "new";
  } else {
    const back = !!prev.resolvedAt;
    const worse = !back && SEVERITY_RANK[a.severity] > SEVERITY_RANK[prev.severity as Severity];
    alert = await prisma.adminAlert.update({
      where: { id: prev.id },
      data: { ...data, count: { increment: 1 }, ...(back ? { resolvedAt: null, acknowledgedAt: null, firstSeen: now, count: 1 } : {}), ...(worse ? { acknowledgedAt: null } : {}) },
    });
    if (back) reason = "back";
    else if (worse) reason = "worse";
    else if (a.renotify) reason = "again";
    else if (a.severity === "CRITICAL" && !prev.acknowledgedAt && (!prev.notifiedAt || now.getTime() - prev.notifiedAt.getTime() > CRITICAL_RENOTIFY_MS)) reason = "again";
  }
  if (reason && !a.silent && shouldNotify(s, a)) {
    const prefix = reason === "back" ? "De retour · " : reason === "worse" ? "Aggravée · " : a.severity === "CRITICAL" ? "Urgent · " : "";
    await notifyAdmins({ type: `pilot_${a.category}`, title: `${prefix}${CATEGORY_LABEL[a.category]} : ${a.title}`.slice(0, 200), body: a.body?.slice(0, 300), link: `/app/admin/pilotage?tab=${a.category === "security" ? "securite" : "donnees"}` });
    alert = await prisma.adminAlert.update({ where: { id: alert.id }, data: { notifiedAt: now } });
  }
  return { alert, notified: !!reason && !a.silent && shouldNotify(s, a) };
}

/** Condition disparue : ferme l'alerte automatique (elle rouvrira si le problème revient). */
export async function clearAlert(key: string, now = new Date()) {
  const r = await prisma.adminAlert.updateMany({ where: { key, auto: true, resolvedAt: null }, data: { resolvedAt: now } });
  return r.count > 0;
}

export async function acknowledgeAlert(id: string) {
  await prisma.adminAlert.update({ where: { id }, data: { acknowledgedAt: new Date() } });
}

/** Fermeture manuelle (ex. évènement traité). Une alerte automatique rouvrira si la condition persiste. */
export async function resolveAlert(id: string) {
  await prisma.adminAlert.update({ where: { id }, data: { resolvedAt: new Date(), acknowledgedAt: new Date() } });
}

export async function listAlerts(opts: { category?: Category | Category[]; includeResolved?: boolean; take?: number } = {}) {
  const cats = opts.category ? (Array.isArray(opts.category) ? opts.category : [opts.category]) : undefined;
  const rows = await prisma.adminAlert.findMany({
    where: { ...(cats ? { category: { in: cats } } : {}), ...(opts.includeResolved ? {} : { resolvedAt: null }) },
    orderBy: [{ lastSeen: "desc" }],
    take: opts.take ?? 100,
  });
  // Non vues d'abord, puis par gravité, puis les plus récentes.
  return rows.sort((x, y) => Number(!!x.acknowledgedAt) - Number(!!y.acknowledgedAt) || SEVERITY_RANK[y.severity as Severity] - SEVERITY_RANK[x.severity as Severity] || y.lastSeen.getTime() - x.lastSeen.getTime());
}
