// Statistiques d'équipe sur les parties communes : premiers objectifs (et victoires quand on les a), contrôle des
// objectifs par partie, morts avant 15 min, vision, résultats selon le nombre de membres présents, constats.
import type { teamObjectiveStats } from "@/lib/teamStats";

type S = ReturnType<typeof teamObjectiveStats>;
const fr = (n: number | null) => (n == null ? "—" : String(n).replace(".", ","));

export function TeamStatsPanel({ s }: { s: S }) {
  if (!s.games) return null;
  const first: [string, S["first"]["blood"]][] = [["Premier sang", s.first.blood], ["Premier dragon", s.first.dragon], ["Première tour", s.first.tower], ["Larves", s.first.grubs], ["Héraut", s.first.herald]];
  return (
    <section className="card space-y-4" data-testid="team-stats">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="h2">Stats d&apos;équipe</h2>
        <p className="text-xs text-muted">{s.games} partie(s) commune(s){s.withTimeline < s.games ? `, dont ${s.withTimeline} avec la chronologie Riot (objectifs)` : ""} · {s.winrate} % de victoires · {fr(s.durationMin)} min en moyenne</p>
      </div>
      {s.insights.length > 0 && <ul className="space-y-1 rounded-xl border border-warn/40 bg-warn/5 p-3 text-sm">{s.insights.map((x, i) => <li key={i}>• {x}</li>)}</ul>}
      {s.withTimeline > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {first.map(([label, r]) => (
            <div key={label} className="rounded-xl border border-line/70 bg-panel-2/40 p-3 text-center">
              <p className="text-[11px] uppercase tracking-wider text-muted">{label}</p>
              <p className="font-display text-2xl font-bold">{r.pct == null ? "—" : `${r.pct} %`}</p>
              <p className="text-[11px] text-muted">{r.winWhen != null ? `${r.winWhen} % de victoires quand vous l'avez` : `${r.games} partie(s)`}</p>
            </div>
          ))}
        </div>
      )}
      <div className="grid gap-3 text-sm sm:grid-cols-3">
        {s.withTimeline > 0 && (
          <p>Par partie : <b>{fr(s.perGame.dragons)}</b> dragons pris / {fr(s.perGame.dragonsAgainst)} concédés · <b>{fr(s.perGame.towers)}</b> tours / {fr(s.perGame.towersAgainst)} · <b>{fr(s.perGame.barons)}</b> nashor / {fr(s.perGame.baronsAgainst)}</p>
        )}
        <p>Morts avant 15 min : <b>{fr(s.deathsBefore15)}</b> par partie · vision : <b>{fr(s.visionPerMin)}</b> par minute et par joueur</p>
        <p>
          Selon le nombre de membres présents :{" "}
          {s.bySize.map((b) => <span key={b.present} className="mr-2 whitespace-nowrap"><b>{b.present}</b> : {b.winrate} % ({b.games})</span>)}
        </p>
      </div>
    </section>
  );
}
