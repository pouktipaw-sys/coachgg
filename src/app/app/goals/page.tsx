import { ActionButton } from "@/components/ActionButton";
import { GoalForm } from "@/components/GoalForm";
import { Badge, EmptyState, PageHeader, formatDate } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { goalProgress } from "@/server/goals";
import { habitGoalProgress, isHabitMetric, userHabits } from "@/server/habits";
import { HABIT_MIN_GAMES, HABIT_STREAK_TO_ACHIEVE } from "@/lib/analysis/habits";

export const metadata = { title: "Objectifs" };

const STATUS = { ACTIVE: ["En cours", "info"], ACHIEVED: ["Atteint", "ok"], ABANDONED: ["Abandonné", "neutral"], EXPIRED: ["Expiré", "neutral"] } as const;

export default async function GoalsPage() {
  const user = await requirePageUser();
  const goals = await prisma.goal.findMany({ where: { ownerId: user.id }, orderBy: [{ status: "asc" }, { createdAt: "desc" }] });
  const [withProgress, habits] = await Promise.all([
    Promise.all(goals.map(async (g) => ({ ...g, progress: await goalProgress(g), habit: isHabitMetric(g.metric) ? await habitGoalProgress(g) : null }))),
    userHabits(user.id),
  ]);
  const activeHabitFlag = goals.find((g) => g.status === "ACTIVE" && isHabitMetric(g.metric))?.metric as { flag: string } | undefined;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader eyebrow="Performance" title="Objectifs" subtitle="Un comportement précis, mesuré sur vos parties réelles. Aucun rang n'est promis." />
      <section className="card space-y-3" data-testid="habits">
        <div>
          <p className="eyebrow">Mesuré sur tes parties analysées</p>
          <h2 className="h2 text-lg">Tes habitudes qui coûtent des parties</h2>
          <p className="text-xs text-muted">
            Les erreurs qui reviennent d&apos;une partie à l&apos;autre, pas une mort isolée. Choisis-en une : elle devient ton seul objectif,
            vérifié automatiquement après chaque partie analysée ({HABIT_STREAK_TO_ACHIEVE} parties tenues d&apos;affilée = objectif atteint).
          </p>
        </div>
        {habits.habits.length === 0 ? (
          <p className="text-sm text-muted">
            {habits.games < HABIT_MIN_GAMES
              ? `Il faut au moins ${HABIT_MIN_GAMES} parties analysées (tu en as ${habits.games}). Analyse tes prochaines vidéos.`
              : `Aucune erreur ne revient dans tes ${habits.games} dernières parties analysées. Bien joué.`}
          </p>
        ) : (
          <ol className="space-y-2">
            {habits.habits.map((h, i) => (
              <li key={h.flag} className="rounded-xl border border-line/70 bg-bg/40 p-3 text-sm" data-testid="habit">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-display font-semibold">
                    <span className="text-accent-2">{i + 1}.</span> {h.label}{" "}
                    {h.trend === "better" && <Badge tone="ok">en baisse</Badge>}
                    {h.trend === "worse" && <Badge tone="warn">en hausse</Badge>}
                  </p>
                  {activeHabitFlag?.flag === h.flag ? (
                    <Badge tone="info">Objectif en cours</Badge>
                  ) : (
                    <ActionButton url="/api/goals/habit" body={{ flag: h.flag }} label="Je travaille ça" done="Objectif créé" className="btn-primary text-xs" />
                  )}
                </div>
                <p className="text-xs text-muted">{h.text}</p>
                <p className="mt-1">{h.howTo}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
      <GoalForm />
      {withProgress.length === 0 ? (
        <EmptyState title="Aucun objectif" text="Créez-en un, ou depuis un rapport de match à partir de vos priorités." />
      ) : (
        <ul className="space-y-3">
          {withProgress.map((g) => {
            const expired = g.status === "ACTIVE" && g.periodEnd && g.periodEnd < new Date();
            const [label, tone] = STATUS[expired ? "EXPIRED" : g.status];
            return (
              <li key={g.id} className="card space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{g.title} <Badge tone={tone}>{label}</Badge></p>
                  <span className="text-xs text-muted">{formatDate(g.periodStart)} → {g.periodEnd ? formatDate(g.periodEnd) : "—"}</span>
                </div>
                {g.reason && <p className="text-sm text-muted">Pourquoi : {g.reason}</p>}
                {g.expectedBehavior && <p className="text-sm">Comportement attendu : {g.expectedBehavior}</p>}
                {g.habit && g.habit.checks.length > 0 && (
                  <div className="space-y-1" data-testid="habit-checks">
                    <p className="text-xs text-muted">
                      Partie par partie (la plus récente à gauche) · série en cours : <strong>{g.habit.streak}</strong>/{HABIT_STREAK_TO_ACHIEVE}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {g.habit.checks.slice(0, 20).map((c) => (
                        <a
                          key={c.recordingId}
                          href={`/app/videos/${c.recordingId}#recap`}
                          title={`${c.title} — ${c.count} fois`}
                          className={`grid h-7 w-7 place-items-center rounded-md text-xs font-bold ${c.met ? "bg-win/20 text-win" : "bg-loss/20 text-loss"}`}
                        >
                          {c.met ? "✓" : "✗"}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
                {g.progress ? (
                  <p className="text-sm">
                    Bilan : <strong>{g.progress.met}/{g.progress.matches}</strong> partie(s) avec {g.progress.label}
                    {g.progress.matches === 0 && <span className="text-muted"> — aucune partie notée sur la période pour l&apos;instant.</span>}
                  </p>
                ) : <p className="text-xs text-muted">Sans indicateur chiffré : bilan à faire vous-même.</p>}
                {g.status === "ACTIVE" && (
                  <div className="flex gap-2">
                    <ActionButton url={`/api/goals/${g.id}`} method="PATCH" body={{ status: "ACHIEVED" }} label="Marquer atteint" />
                    <ActionButton url={`/api/goals/${g.id}`} method="PATCH" body={{ status: "ABANDONED" }} label="Abandonner" />
                  </div>
                )}
                <ActionButton url={`/api/goals/${g.id}`} method="DELETE" label="Supprimer" className="text-xs text-muted underline" confirmText="Supprimer cet objectif ?" />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
