"use client";
// « Rejoue ta mort autrement » : la mort rejouée sur la minimap (positions de la timeline Riot, estimées entre deux
// minutes), puis la même scène rejouée de plusieurs façons (reculer, se regrouper, rentrer, baliser), chacune
// expliquée étape par étape et mesurée contre les vrais trajets des ennemis. « Voir ce coup » : exemples vidéo.
import { useEffect, useRef, useState } from "react";
import type { DeathReplay as Replay } from "@/lib/decisions";
import { ReplayMap } from "./ReplayMap";
import { MoveExamples } from "@/components/MoveExamples";

const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const COLORS = { me: "#fbbf24", enemy: "#f87171", ally: "#60a5fa" } as const;
const VERDICT = { bonne: ["Bonne décision", "text-win"], discutable: ["Décision discutable", "text-warn"], erreur: ["Erreur de décision", "text-loss"] } as const;

export function DeathReplay({ replay, mapUrl, icons, index }: { replay: Replay; mapUrl: string | null; icons: Record<string, string>; index: number }) {
  const [opt, setOpt] = useState(-1); // -1 : ce que tu as fait ; sinon l'option rejouée
  const option = opt >= 0 ? replay.options[opt] ?? null : null;
  const [k, setK] = useState(0);
  const raf = useRef<number | null>(null);
  const n = replay.times.length;

  const found = replay.times.findIndex((t) => t >= replay.decisionT);
  const decisionK = found < 0 ? n - 1 : found;

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setK(n - 1); return; }
    setK(0);
    // Lecture à vitesse réelle ×2 (0,5 s de jeu toutes les 250 ms), arrêt marqué à la décision.
    const STEP = 250, HOLD = 1200;
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const e = now - start, d = decisionK * STEP;
      const next = Math.min(n - 1, (e < d ? e : Math.max(d, e - HOLD)) / STEP);
      setK(next);
      if (next < n - 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [opt, decisionK, n]);

  const t = replay.times[Math.floor(k)]!;
  const [label, tone] = VERDICT[replay.score.verdict];

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,400px)_minmax(0,1fr)]" data-testid="death-replay">
      <div className="space-y-2">
        <ReplayMap tracks={replay.tracks} option={option} targets={replay.options.map((o) => o.target)} k={k} decisionK={decisionK} mapUrl={mapUrl} icons={icons} label={`Mort ${index + 1} rejouée sur la minimap`} />
        <div className="flex items-center justify-between text-xs text-muted">
          <span>{mmss(t)}{t >= replay.decisionT && t < replay.decisionT + 600 ? " · décision" : ""}</span>
          <span><span style={{ color: COLORS.me }}>●</span> toi <span style={{ color: COLORS.enemy }}>●</span> ennemis <span style={{ color: COLORS.ally }}>●</span> alliés</span>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Choisir la version rejouée">
          <button className={opt < 0 ? "btn-primary" : "btn-ghost"} onClick={() => setOpt(-1)}>Ce que tu as fait</button>
          {replay.options.map((o, j) => (
            <button key={o.move} className={opt === j ? "btn-primary" : "btn-ghost"} onClick={() => setOpt(j)}>
              {o.outcome === "safe" ? "✓" : "⚠"} Option {j + 1}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <p className="eyebrow">Mort {index + 1} · {mmss(replay.t)}{replay.killer ? ` · tué par ${replay.killer}` : ""}</p>
        <p className="font-display text-2xl font-bold"><span className={tone}>{String(replay.score.score).replace(".", ",")}/10</span> <span className="text-base font-normal">{label}</span></p>
        <ul className="space-y-1 text-sm">
          {replay.score.factors.length === 0 && <li className="text-muted">Aucun facteur aggravant mesuré.</li>}
          {replay.score.factors.map((f) => (
            <li key={f.label} className="flex justify-between gap-3"><span>{f.label}</span><span className={f.points >= 0 ? "text-win" : "text-loss"}>{f.points > 0 ? "+" : ""}{String(f.points).replace(".", ",")}</span></li>
          ))}
        </ul>
        {!option && replay.options.length > 0 && (
          <div className="rounded-xl border border-line/70 bg-bg/30 p-3 text-sm">
            <p className="font-medium">Ce que tu pouvais faire à {mmss(replay.decisionT)} :</p>
            <ol className="mt-1 space-y-1">
              {replay.options.map((o, j) => (
                <li key={o.move}>
                  <button className="text-left hover:underline" onClick={() => setOpt(j)}>
                    <span className={o.outcome === "safe" ? "text-win" : "text-warn"}>{o.outcome === "safe" ? "✓" : "⚠"} Option {j + 1}</span> · {o.title}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}
        {option && (
          <div className="space-y-2 rounded-xl border border-win/25 bg-win/[0.06] p-3 text-sm" data-testid="death-option">
            <p className="font-display text-lg font-semibold text-win">Option {opt + 1} · {option.title}</p>
            <p className={option.outcome === "safe" ? "text-win" : "text-warn"}>
              {option.outcome === "safe"
                ? `Résultat mesuré : aucun ennemi ne passe à moins de ${option.closest.toLocaleString("fr-FR")} unités de toi. Tu restes en vie.`
                : `Résultat mesuré : un ennemi passe encore à ${option.closest.toLocaleString("fr-FR")} unités de toi. Jouable, mais garde ton sort de fuite.`}
            </p>
            <ol className="space-y-1.5">
              {option.steps.map((st, j) => (
                <li key={j} className="flex gap-2"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-win/20 text-xs font-bold text-win">{j + 1}</span><span>{st}</span></li>
              ))}
            </ol>
            <p><strong>Pourquoi ça marche :</strong> {option.why}</p>
            <p className="text-muted"><strong>Ce que ça coûte :</strong> {option.risk}</p>
            <MoveExamples key={option.move} move={option.move} champion={replay.tracks.find((tr) => tr.side === "me")?.label} />
          </div>
        )}
        <p className="text-xs text-muted">Positions de la timeline Riot (une par minute), estimées entre deux minutes. Chaque option est rejouée à vitesse de déplacement normale et comparée aux vrais trajets des ennemis ; ils auraient pu te suivre autrement.</p>
      </div>
    </div>
  );
}
