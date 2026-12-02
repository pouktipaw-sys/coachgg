// Offre d'un utilisateur et ses limites ; attribution par un administrateur.
import { z } from "zod";
import { prisma } from "./db";
import { notFound } from "./errors";
import { notify } from "./notifications";
import { effectivePlan, planLimits, PLAN_LABELS, type Plan } from "@/lib/plans";

export async function userPlan(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { plan: true, planUntil: true } });
  const plan = effectivePlan(u);
  return { plan, until: plan === "PREMIUM" ? u?.planUntil ?? null : null, limits: planLimits(plan) };
}

export async function userLimits(userId: string) {
  return (await userPlan(userId)).limits;
}

const grantSchema = z.object({ email: z.string().trim().toLowerCase().email(), plan: z.enum(["FREE", "PREMIUM"]), days: z.number().int().min(1).max(3650).nullish() });

/** Administrateur : attribue une offre (durée en jours, ou sans fin). L'utilisateur est prévenu. */
export async function grantPlan(raw: unknown) {
  const g = grantSchema.parse(raw);
  const u = await prisma.user.findUnique({ where: { email: g.email } });
  if (!u) throw notFound("Utilisateur");
  const until = g.plan === "PREMIUM" && g.days ? new Date(Date.now() + g.days * 86400_000) : null;
  await prisma.user.update({ where: { id: u.id }, data: { plan: g.plan, planUntil: until } });
  await notify(u.id, {
    type: "plan",
    title: `Ton offre : ${PLAN_LABELS[g.plan as Plan]}`,
    body: g.plan === "PREMIUM" ? `Limites élargies (coach IA, stockage vidéo, scouting)${until ? ` jusqu'au ${until.toLocaleDateString("fr-FR")}` : ""}.` : "Retour aux limites de l'offre gratuite.",
    link: "/app/settings#offre",
  });
  return { userId: u.id, plan: g.plan, until };
}
