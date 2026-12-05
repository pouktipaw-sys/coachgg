// Espace écoles d'esport : tableau de bord du coach (administrateur du groupe) pour suivre chaque joueur.
// Respecte le réglage « partager mes statistiques avec mes groupes » : sinon, seul le nom est affiché.
import { prisma } from "./db";
import { requireTeamAdmin } from "./permissions";
import { factsFor } from "./training";
import { tiltCheck, weeklyImprovement, weeklyPlan, weekStart } from "@/lib/training";

export type RosterRow = {
  userId: string;
  name: string;
  role: string;
  shared: boolean;
  gamesWeek: number;
  scoreWeek: number | null;
  delta: number | null;
  winrateWeek: number | null;
  deathsAvg: number | null;
  exercises: { title: string; successes: number; done: boolean }[];
  tilt: "ok" | "attention" | "pause" | null;
  lastGameAt: Date | null;
};

export async function schoolRoster(coachId: string, teamId: string, now = new Date()) {
  await requireTeamAdmin(coachId, teamId);
  const team = await prisma.team.findUniqueOrThrow({
    where: { id: teamId },
    select: { name: true, memberships: { select: { role: true, user: { select: { id: true, displayName: true, profile: { select: { shareStatsWithTeams: true } } } } } } },
  });
  const ids = team.memberships.map((m) => m.user.id);
  const facts = await factsFor(ids, 40);
  const start = weekStart(now);
  const rows: RosterRow[] = team.memberships.map((m) => {
    const shared = m.user.profile?.shareStatsWithTeams !== false || m.user.id === coachId;
    const f = shared ? facts.get(m.user.id) ?? [] : [];
    const week = f.filter((g) => g.at >= start);
    const imp = weeklyImprovement(f, now);
    const plan = weeklyPlan(f, now);
    const recent = f.slice(0, 10);
    return {
      userId: m.user.id,
      name: m.user.displayName,
      role: m.role,
      shared,
      gamesWeek: week.length,
      scoreWeek: imp.weekAvg,
      delta: imp.delta,
      winrateWeek: week.length ? Math.round((week.filter((g) => g.win).length / week.length) * 100) : null,
      deathsAvg: recent.length ? Math.round((recent.reduce((s, g) => s + g.deaths, 0) / recent.length) * 10) / 10 : null,
      exercises: plan.exercises.map((e) => ({ title: e.title, successes: e.successes, done: e.done })),
      tilt: tiltCheck(f, now)?.level ?? null,
      lastGameAt: f[0]?.at ?? null,
    };
  });
  // Points d'attention du coach : joueurs inactifs, en tilt, en baisse.
  const alerts: string[] = [];
  for (const r of rows.filter((x) => x.shared)) {
    if (r.tilt === "pause" || r.tilt === "attention") alerts.push(`${r.name} est en série de défaites : à contacter avant sa prochaine session.`);
    if (r.delta != null && r.delta <= -1) alerts.push(`${r.name} baisse cette semaine (${String(r.delta).replace(".", ",")} de note moyenne).`);
    if (!r.lastGameAt || now.getTime() - r.lastGameAt.getTime() > 7 * 86400_000) alerts.push(`${r.name} n'a pas joué depuis plus de 7 jours.`);
  }
  return { team: team.name, rows: rows.sort((a, b) => (b.scoreWeek ?? -1) - (a.scoreWeek ?? -1)), alerts };
}
