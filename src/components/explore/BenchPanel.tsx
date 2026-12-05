// « Toi contre ton rang » : tes statistiques de la partie face à la moyenne des joueurs de ton rang, au même rôle
// (ou au même champion). Position estimée (loi normale) affichée comme telle ; rien si le seau a trop peu de parties.
import type { BenchComparison } from "@/lib/riot/meta";

const SCOPE: Record<string, string> = {
  champion_tier: "même champion, même rôle, ton rang",
  role_tier: "même rôle, ton rang",
  champion: "même champion, même rôle, tous rangs",
  role: "même rôle, tous rangs",
};

export function BenchPanel({ rows, games, scope, tier, patch, title = "Toi contre ton rang", testId = "bench-panel", intro }: { rows: BenchComparison[]; games: number; scope: string; tier: string | null; patch: string; title?: string; testId?: string; intro?: React.ReactNode }) {
  return (
    <section className="card" data-testid={testId}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="h2">{title}</h2>
        <p className="text-xs text-muted">
          {SCOPE[scope] ?? scope}
          {tier && scope.endsWith("tier") ? ` (${tier.toLowerCase()})` : ""} · {games.toLocaleString("fr-FR")} parties · patch {patch}
        </p>
      </div>
      {intro && <div className="mt-2 text-sm text-muted">{intro}</div>}
      <ul className="mt-4 space-y-3">
        {rows.map((r) => {
          const pos = r.beats ?? 50;
          return (
            <li key={r.stat} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 text-sm">
              <span>{r.label}</span>
              <span className="text-right tabular-nums">
                <strong className={r.better ? "text-win" : "text-warn"}>{r.display.me}</strong>
                <span className="text-muted"> · moyenne {r.display.avg}</span>
              </span>
              <div className="col-span-2 flex items-center gap-3">
                <div className="relative h-2 flex-1 rounded-full bg-panel-2" aria-hidden="true">
                  <div className="absolute inset-y-0 left-1/2 w-px bg-line" />
                  <div className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg ${r.better ? "bg-win" : "bg-warn"}`} style={{ left: `${Math.min(98, Math.max(2, pos))}%` }} />
                </div>
                <span className="w-36 text-right text-xs text-muted">{r.beats != null ? `meilleur que ~${r.beats} % (estimé)` : "—"}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-muted">
        Moyennes calculées sur les parties classées collectées par CoachGG (API Riot). Le pourcentage est une estimation à partir de la moyenne et de l&apos;écart-type, pas un classement exact.
      </p>
    </section>
  );
}
