// Carte « Ton défi » : défi en cours (progression partie par partie) ou défi proposé à relever.
import { ActionButton } from "@/components/ActionButton";
import { CHALLENGE_INFO, type ChallengeKind, type ChallengeResult } from "@/lib/challenges";

type Active = { id: string; kind: string; target: number; games: number; reason: string; results: unknown; createdAt: Date };
type Suggestion = { kind: ChallengeKind; target: number; reason: string } | null;

const fr = (n: number) => String(n).replace(".", ",");

export function ChallengeCard({ active, suggestion, last }: { active: Active | null; suggestion: Suggestion; last: { kind: string; target: number; status: string } | null }) {
  if (active) {
    const info = CHALLENGE_INFO[active.kind as ChallengeKind];
    const results = active.results as ChallengeResult[];
    return (
      <section id="defi" className="card border-magenta/40" data-testid="challenge">
        <p className="text-[11px] uppercase tracking-[0.2em] text-magenta">Ton défi en cours</p>
        <p className="font-display text-xl font-bold">🎯 {info?.label(active.target)}</p>
        <p className="text-xs text-muted">Sur tes {active.games} prochaines parties (réussi si atteint dans la majorité). Pourquoi : {active.reason}</p>
        <ol className="mt-3 flex gap-2" aria-label="Progression du défi">
          {Array.from({ length: active.games }, (_, i) => {
            const r = results[i];
            return (
              <li key={i} className={`grid h-12 flex-1 place-items-center rounded-xl border text-sm font-semibold ${!r ? "border-dashed border-line text-muted" : r.met ? "border-win/50 bg-win/10 text-win" : "border-loss/50 bg-loss/10 text-loss"}`}>
                {r ? `${fr(r.value)} ${r.met ? "✓" : "✗"}` : `Partie ${i + 1}`}
              </li>
            );
          })}
        </ol>
        {info && <p className="mt-3 text-sm">💡 {info.tip}</p>}
        <div className="mt-2"><ActionButton url={`/api/challenges/${active.id}`} method="DELETE" label="Abandonner ce défi" className="text-xs text-muted hover:text-loss" confirmText="Abandonner ce défi ?" /></div>
      </section>
    );
  }
  if (!suggestion) return null;
  const info = CHALLENGE_INFO[suggestion.kind];
  return (
    <section id="defi" className="card border-magenta/40" data-testid="challenge">
      <p className="text-[11px] uppercase tracking-[0.2em] text-magenta">{last?.status === "SUCCEEDED" ? "Défi réussi 🎉 — le suivant" : "Défi proposé"}</p>
      <p className="font-display text-xl font-bold">🎯 {info.label(suggestion.target)} sur tes 3 prochaines parties</p>
      <p className="text-xs text-muted">Pourquoi : {suggestion.reason}</p>
      <p className="mt-2 text-sm">💡 {info.tip}</p>
      <div className="mt-3"><ActionButton url="/api/challenges" method="POST" body={{ kind: suggestion.kind, target: suggestion.target }} label="Relever ce défi" className="btn-primary" /></div>
    </section>
  );
}
