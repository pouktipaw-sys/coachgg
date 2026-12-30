// Démarrage : étapes mesurées (pas déclaratives), la prochaine mise en avant ; masqué une fois tout fait.
// Pas de gros bouton ici : sur l'accueil, la seule action mise en avant est celle de la scène.
import Link from "next/link";
import type { Step } from "@/server/dashboard";

export function GettingStarted({ steps, done }: { steps: Step[]; done: number }) {
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done)!;
  return (
    <section className="card border-accent/40" aria-label="Démarrage" data-testid="getting-started">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-accent-2">Démarrage · {done}/{steps.length}</p>
          <p className="font-display text-lg font-bold">Prochaine étape : {next.title}</p>
          <p className="text-sm text-muted">{next.text}</p>
        </div>
        <Link href={next.href} className="text-sm font-semibold text-accent-2 hover:underline">{next.cta} →</Link>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-white/5"><div className="h-full rounded-full bg-gradient-to-r from-accent to-magenta" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <ol className="mt-3 hidden gap-2 text-xs sm:grid sm:grid-cols-5">
        {steps.map((s, i) => (
          <li key={s.key} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${s.done ? "border-win/40 text-win" : s === next ? "border-accent/60 text-white" : "border-line text-muted"}`}>
            <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-current text-[10px]">{s.done ? "✓" : i + 1}</span>
            <Link href={s.href} className="hover:underline">{s.title}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
