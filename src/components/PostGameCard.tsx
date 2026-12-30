// Carte « Bilan d'après-partie » : résultat et note, ce qui a marché, ce qui a coûté, phase de voie, erreurs de macro,
// vidéo (moments clés, récap). Affichée en haut du rapport de match.
import Link from "next/link";
import type { PostGame } from "@/server/postgame";

const n1 = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");

export function PostGameCard({ b }: { b: PostGame }) {
  return (
    <section id="bilan" className="card-glow relative isolate space-y-3 overflow-hidden" data-testid="postgame">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-accent-2">Bilan d&apos;après-partie</p>
          <h2 className="font-poster text-2xl uppercase tracking-wide md:text-3xl">
            {b.champion} · <span className={b.win ? "text-win" : "text-loss"}>{b.win ? "Victoire" : "Défaite"}</span>
            {b.kda && <span className="font-sans text-base font-normal normal-case tracking-normal text-text/75"> · {b.kda} · {b.durationMin} min</span>}
          </h2>
        </div>
        {b.score != null && (
          <div className="text-right">
            <p className="font-display text-3xl font-bold text-white">{n1(b.score)}<span className="text-base text-muted">/10</span></p>
            <p className="text-[11px] text-muted">note CoachGG{b.reliability && b.reliability !== "high" ? " (fiabilité limitée)" : ""}</p>
          </div>
        )}
      </div>
      {b.mistake && (
        <div className="rounded-xl border border-magenta/40 bg-magenta/10 p-4" data-testid="main-mistake">
          <p className="text-[11px] uppercase tracking-[0.2em] text-magenta">Ton erreur n°1{b.mistake.clock ? ` · ${b.mistake.clock}` : ""}</p>
          <p className="font-display text-xl font-bold">{b.mistake.title}</p>
          {b.mistake.detail && <p className="mt-1 text-sm text-text/80">{b.mistake.detail}</p>}
          <p className="mt-2 text-sm"><b>La prochaine fois :</b> {b.mistake.advice}</p>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <p className="label">Ce qui a marché</p>
          {b.strengths.length ? <ul className="space-y-1 text-sm">{b.strengths.map((s, i) => <li key={i}>✅ {s}</li>)}</ul> : <p className="text-sm text-muted">Rien de marquant mesuré.</p>}
        </div>
        <div>
          <p className="label">Ce qui a coûté</p>
          {b.weaknesses.length ? <ul className="space-y-1 text-sm">{b.weaknesses.map((s, i) => <li key={i}>⚠️ {s}</li>)}</ul> : <p className="text-sm text-muted">Aucun point faible net.</p>}
        </div>
      </div>
      {b.challenge && (
        <p className={`rounded-lg border px-3 py-2 text-sm ${b.challenge.met ? "border-win/40 bg-win/10" : "border-loss/40 bg-loss/10"}`}>
          🎯 Défi « {b.challenge.label} » : <b>{String(b.challenge.value).replace(".", ",")}</b> {b.challenge.met ? "— objectif atteint" : "— pas cette fois"} · partie {b.challenge.done}/{b.challenge.games}
          {b.challenge.status === "SUCCEEDED" ? " · défi réussi 🎉" : b.challenge.status === "FAILED" ? " · défi manqué" : ""}
        </p>
      )}
      {(b.lane || b.macro.length > 0) && (
        <div className="space-y-1 text-sm">
          {b.lane && <p>🛣️ {b.lane}</p>}
          {b.macro.map((m, i) => <p key={i}>⏱ <b>{m.t}</b> — {m.title}. <span className="text-muted">{m.advice}</span></p>)}
        </div>
      )}
      {b.recording ? (
        <div className="rounded-xl border border-line/70 bg-panel-2/40 p-3 text-sm">
          <p className="font-medium">🎬 {b.recording.recapReady ? "Ta vidéo récap est prête" : b.recording.status === "READY" ? "Vidéo prête" : "Vidéo en cours de traitement"}</p>
          {b.recording.moments.length > 0 && (
            <ul className="mt-1 text-xs text-muted">{b.recording.moments.map((m, i) => <li key={i}>{m.at} — {m.title}</li>)}</ul>
          )}
          <Link href={`${b.links.video}${b.recording.recapReady ? "#recap" : ""}`} className="mt-2 inline-block text-xs text-accent-2 hover:underline">Voir la vidéo →</Link>
        </div>
      ) : (
        <p className="text-xs text-muted">Pas de vidéo pour cette partie : avec l&apos;application PC, chaque partie est enregistrée et découpée automatiquement.</p>
      )}
    </section>
  );
}
