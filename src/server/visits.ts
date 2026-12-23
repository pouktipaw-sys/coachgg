// Compteur de visites pour la console Morjex : agrégats par jour, aucune IP ni cookie stockés.
import { createHash } from "node:crypto";
import { prisma } from "./db";

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|wget|python|axios/i;
const IGNORED = /^\/(api|overlay|_next)(\/|$)/;

const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);

/** Regroupe les pages par modèle : /app/matches/ckxyz… → /app/matches/:id */
export function normalizePath(raw: string): string | null {
  let p = raw.split(/[?#]/)[0] || "/";
  if (!p.startsWith("/") || p.length > 300 || IGNORED.test(p)) return null;
  p = p
    .split("/")
    .map((s) => (/^(c[a-z0-9]{20,}|\d+|[0-9a-f-]{16,}|[A-Za-z0-9_-]{24,})$/.test(s) ? ":id" : s))
    .join("/");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p.slice(0, 120);
}

export async function recordVisit(rawPath: string, ip: string, userAgent: string, now = new Date()) {
  if (!userAgent || BOT.test(userAgent)) return false;
  const path = normalizePath(rawPath);
  if (!path) return false;
  const day = utcDay(now);
  const hash = createHash("sha256").update(`${day}|${ip}|${userAgent}|${process.env.VISIT_SALT ?? "coachgg"}`).digest("hex").slice(0, 32);
  const fresh = await prisma.visitorDay.createMany({ data: [{ day, hash }], skipDuplicates: true });
  await prisma.$transaction([
    prisma.visitDay.upsert({ where: { day_path: { day, path } }, create: { day, path, views: 1 }, update: { views: { increment: 1 } } }),
    prisma.visitDay.upsert({
      where: { day_path: { day, path: "*" } },
      create: { day, path: "*", views: 1, visitors: fresh.count },
      update: { views: { increment: 1 }, visitors: { increment: fresh.count } },
    }),
  ]);
  // Ménage : les empreintes ne servent qu'au jour même.
  if (Math.random() < 0.02) await prisma.visitorDay.deleteMany({ where: { day: { lt: utcDay(new Date(now.getTime() - 2 * 86400_000)) } } });
  return true;
}

export async function visitStats(days = 30, now = new Date()) {
  const list = Array.from({ length: days }, (_, i) => utcDay(new Date(now.getTime() - (days - 1 - i) * 86400_000)));
  const [site, pages] = await Promise.all([
    prisma.visitDay.findMany({ where: { path: "*", day: { gte: list[0]! } } }),
    prisma.visitDay.groupBy({ by: ["path"], where: { path: { not: "*" }, day: { gte: list[0]! } }, _sum: { views: true }, orderBy: { _sum: { views: "desc" } }, take: 10 }),
  ]);
  const byDay = new Map(site.map((r) => [r.day, r]));
  const daily = list.map((day) => ({ day, views: byDay.get(day)?.views ?? 0, visitors: byDay.get(day)?.visitors ?? 0 }));
  const sum = (n: number, k: "views" | "visitors") => daily.slice(-n).reduce((t, d) => t + d[k], 0);
  return {
    today: { views: sum(1, "views"), visitors: sum(1, "visitors") },
    last7d: { views: sum(7, "views"), visitors: sum(7, "visitors") },
    last30d: { views: sum(30, "views"), visitors: sum(30, "visitors") },
    daily,
    topPages: pages.map((p) => ({ path: p.path, views: p._sum.views ?? 0 })),
  };
}
