import Link from "next/link";
import { Badge, PageHeader, ProgressBar, SectionHeader } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { trainingOverview, weeklyDuel } from "@/server/training";
import { SUCCESSES_TO_COMPLETE } from "@/lib/training";

export const metadata = { title: "Entraînement" };
export const dynamic = "force-dynamic";

const n1 = (x: number) => String(x).replace(".", ",");

export default async function TrainingPage() {
  const user = await requirePageUser();
  const [{ plan, tilt, level }, duel] = await Promise.all([trainingOverview(user.id), weeklyDuel(user.id)]);
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader eyebrow="Performance" title="Entraînement" subtitle="Des exercices tirés de tes erreurs réelles, vérifiés automatiquement sur tes prochaines parties." />

      {tilt && tilt.level !== "ok" && (
        <section className={`card border ${tilt.level === "pause" ? "border-loss/60" : "border-warn/60"}`} data-testid="tilt">
          <p className="font-display text-lg font-bold">{tilt.level === "pause" ? "Stop, pause conseillée" : "Attention au tilt"}</p>
          <p className="mt-1">{tilt.message}</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-muted">{tilt.evidence.map((e) => <li key={e}>{e}</li>)}</ul>
        </section>
      )}

      <section className="card-glow" data-testid="level">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">Niveau {level.level}</p>
            <p className="font-display text-3xl font-bold"><span className="text-gradient">{level.title}</span></p>
          </div>
          <p className="text-sm text-muted">{level.into} / {level.needed} pts vers le niveau {level.level + 1}</p>
        </div>
        <div className="mt-3"><ProgressBar value={(level.into / level.needed) * 100} label="Progression du niveau" /></div>
        <p className="mt-2 text-xs text-muted">Points : 10 par partie, +5 par victoire, +40 par exercice réussi, +60 par objectif atteint, +2 par bonne réponse au quiz.</p>
      </section>

      <section className="card" data-testid="weekly-exercises">
        <SectionHeader icon="target" title="Défis de la semaine" sub={`${plan.games} partie(s) depuis lundi · un défi est réussi après ${SUCCESSES_TO_COMPLETE} parties validées`} />
        {plan.exercises.length === 0 ? (
          <p className="text-sm text-muted">Il faut au moins 3 parties importées pour choisir tes exercices (ou tout est déjà au niveau : bravo).</p>
        ) : (
          <ul className="space-y-3">
            {plan.exercises.map((e) => (
              <li key={e.id} className="rounded-xl border border-white/10 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{e.title} {e.done ? <Badge tone="ok">Réussi</Badge> : <Badge tone="info">{e.successes}/{SUCCESSES_TO_COMPLETE}</Badge>}</p>
                  <span className="flex gap-1">{e.last.map((r, k) => <span key={k} className={`h-3 w-3 rounded-full ${r == null ? "bg-white/10" : r ? "bg-win" : "bg-loss"}`} title={r == null ? "non mesuré" : r ? "réussi" : "raté"} />)}</span>
                </div>
                <p className="mt-1 text-sm text-muted">{e.why}</p>
                <div className="mt-2"><ProgressBar value={(Math.min(e.successes, SUCCESSES_TO_COMPLETE) / SUCCESSES_TO_COMPLETE) * 100} label={e.title} tone={e.done ? "win" : "accent"} /></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card">
          <SectionHeader icon="play" title="Quiz vidéo" />
          <p className="text-sm text-muted">Tes propres moments, mis en pause pile à la décision : à toi de choisir la bonne action.</p>
          <Link href="/app/training/quiz" className="btn-primary mt-3 inline-flex">Lancer le quiz</Link>
        </section>
        <section className="card" data-testid="duel">
          <SectionHeader icon="trophy" title="Duel de la semaine" sub="Qui progresse le plus : note moyenne de la semaine contre ses 4 semaines précédentes" />
          {duel.length <= 1 ? (
            <p className="text-sm text-muted">Ajoute des amis pour lancer le duel. <Link href="/app/friends" className="underline">Amis</Link></p>
          ) : (
            <ol className="space-y-1 text-sm">
              {duel.map((d, k) => (
                <li key={d.userId} className={`flex justify-between rounded-lg px-2 py-1 ${d.isMe ? "bg-accent/10" : ""}`}>
                  <span>{k + 1}. {d.name}{d.isMe ? " (toi)" : ""}</span>
                  <span className={d.delta == null ? "text-muted" : d.delta >= 0 ? "text-win" : "text-loss"}>{d.delta == null ? `${d.games} partie(s)` : `${d.delta >= 0 ? "+" : ""}${n1(d.delta)}`}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="card">
        <SectionHeader icon="bolt" title="Espace détente" />
        <p className="text-sm text-muted">Quiz de culture LoL et esport, silhouettes, champions mélangés… seul ou à plusieurs.</p>
        <Link href="/app/fun" className="btn-ghost mt-3 inline-flex">Jouer</Link>
      </section>
    </div>
  );
}
