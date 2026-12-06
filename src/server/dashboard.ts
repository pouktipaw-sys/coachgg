// Tableau de bord adapté : étapes de démarrage (avec leur état réel), mode « progresser » ou « compétitif »,
// résumé des outils compétitifs.
import { prisma } from "./db";

export type DashboardMode = "PROGRESS" | "COMPETITIVE";

/** Mode choisi, sinon déduit du niveau d'explication (avancé → compétitif). */
export function dashboardModeOf(p: { dashboardMode?: string | null; explanationLevel?: string | null } | null): DashboardMode {
  if (p?.dashboardMode === "PROGRESS" || p?.dashboardMode === "COMPETITIVE") return p.dashboardMode;
  return p?.explanationLevel === "ADVANCED" ? "COMPETITIVE" : "PROGRESS";
}

export type Step = { key: string; title: string; text: string; href: string; cta: string; done: boolean };

/** Les étapes qui rendent CoachGG utile, dans l'ordre ; « done » est mesuré, jamais déclaratif. */
export async function gettingStarted(userId: string): Promise<{ steps: Step[]; done: number }> {
  const [identity, matches, profile, devices, coach, video] = await Promise.all([
    prisma.gameIdentity.count({ where: { userId } }),
    prisma.matchParticipant.count({ where: { userId, match: { isDemo: false } } }),
    prisma.playerProfile.findUnique({ where: { userId }, select: { onboardingCompletedAt: true } }),
    prisma.device.count({ where: { userId, revokedAt: null } }),
    prisma.coachThread.count({ where: { userId } }),
    prisma.recording.count({ where: { ownerId: userId } }),
  ]);
  const steps: Step[] = [
    { key: "riot", title: "Associe ton Riot ID", text: "Tes parties sont importées automatiquement depuis Riot.", href: "/app/onboarding", cta: "Associer", done: identity > 0 },
    { key: "match", title: "Première partie importée", text: "Note, points forts et points faibles de chaque partie.", href: identity ? "/app/matches" : "/app/onboarding", cta: identity ? "Voir mes parties" : "Associer d'abord ton Riot ID", done: matches > 0 },
    { key: "profile", title: "Ton profil de joueur", text: "Rôle, champions, objectif : les conseils s'adaptent.", href: "/app/onboarding", cta: "Compléter", done: !!profile?.onboardingCompletedAt },
    { key: "pc", title: "Application PC", text: "Chaque partie enregistrée, découpée et analysée, bilan dès la fin de partie.", href: "/app/capture", cta: "Installer", done: devices > 0 || video > 0 },
    { key: "coach", title: "Premier conseil du coach", text: "Pose une question : « Que dois-je travailler en priorité ? »", href: "/app/coach", cta: "Demander", done: coach > 0 },
  ];
  return { steps, done: steps.filter((s) => s.done).length };
}

/** Résumé des outils compétitifs de l'utilisateur. */
export async function competitiveSummary(userId: string) {
  const teams = (await prisma.teamMembership.findMany({ where: { userId }, select: { teamId: true } })).map((t) => t.teamId);
  const [notes, reports, scrims, overlay] = await Promise.all([
    prisma.matchupNote.count({ where: { userId } }),
    prisma.scoutReport.findMany({ where: { OR: [{ userId }, { teamId: { in: teams } }] }, orderBy: { createdAt: "desc" }, take: 3, select: { id: true, name: true, createdAt: true } }),
    prisma.scrim.findMany({ where: { teamId: { in: teams } }, orderBy: { playedAt: "desc" }, take: 20, select: { result: true, opponent: true, playedAt: true, teamId: true } }),
    prisma.streamOverlay.findUnique({ where: { userId }, select: { userId: true } }),
  ]);
  const wins = scrims.filter((s) => s.result === "WIN").length;
  return { notes, reports, scrims: { games: scrims.length, wins, last: scrims[0] ?? null }, overlay: !!overlay, teams: teams.length };
}
