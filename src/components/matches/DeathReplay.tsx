"use client";
// « Rejoue ta mort autrement » : la mort rejouée sur la minimap (positions de la timeline Riot, estimées entre deux
// minutes), puis la même scène rejouée de plusieurs façons (reculer, se regrouper, rentrer, baliser), chacune
// expliquée étape par étape et mesurée contre les vrais trajets des ennemis. « Voir ce coup » : exemples vidéo.
import { useEffect, useRef, useState } from "react";
import type { DeathReplay as Replay } from "@/lib/decisions";
import { MoveExamples } from "@/components/MoveExamples";

const MAP = { x: 14870, y: 14980 };
const SIZE = 280;
const px = (p: { x: number; y: number }) => ({ x: (p.x / MAP.x) * SIZE, y: (1 - p.y / MAP.y) * SIZE });
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const COLORS = { me: "#facc15", enemy: "#f87171", ally: "#60a5fa" } as const;
const VERDICT = { bonne: ["Bonne décision", "text-win"], discutable: ["Décision discutable", "text-warn"], erreur: ["Erreur de décision", "text-loss"] } as const;

export function DeathReplay({ replay, mapUrl, index }: { replay: Replay; mapUrl: string | null; index: number }) {
  const [opt, setOpt] = useState(-1); // -1 : ce que tu as fait ; sinon l'option rejouée
  const mode = opt < 0 ? "real" : "alt";
  const option = opt >= 0 ? replay.options[opt] ?? null : null;
  const [k, setK] = useState(0);
  const raf = useRef<number | null>(null);
  const n = replay.times.length;

  useEffect(() => {
    setK(0);
    let last = performance.now();
    let i = 0;
    const tick = (now: number) => {
      // Lecture à vitesse réelle ×2 (0,5 s de jeu toutes les 250 ms), pause marquée à la décision.
      const decisionK = replay.times.findIndex((t) => t >= replay.decisionT);
      const wait = i === decisionK ? 1200 : 250;
      if (now - last >= wait) {
        last = now;
        i = Math.min(n - 1, i + 1);
        setK(i);
      }
      if (i < n - 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [opt, replay, n]);

  const t = replay.times[k]!;
  const atDecision = t >= replay.decisionT;
  const ended = k === n - 1;
  const [label, tone] = VERDICT[replay.score.verdict];
  const pathOf = (pts: { x: number; y: number }[]) => pts.slice(0, k + 1).map((p, j) => `${j ? "L" : "M"}${px(p).x.toFixed(1)},${px(p).y.toFixed(1)}`).join(" ");

  return (
    <div className="grid gap-4 md:grid-cols-[auto,1fr]" data-testid="death-replay">
      <div className="space-y-2">
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-auto w-full rounded-xl md:w-[280px] bg-black ring-1 ring-accent/30" role="img" aria-label={`Mort ${index + 1} rejouée sur la minimap`}>
          {mapUrl && <image href={mapUrl} width={SIZE} height={SIZE} opacity={0.75} />}
          {replay.tracks.filter((tr) => tr.side !== "me").map((tr, j) => (
            <g key={j}>
              <path d={pathOf(tr.points)} stroke={COLORS[tr.side]} strokeWidth={1.5} fill="none" opacity={0.6} />
              <circle cx={px(tr.points[k]!).x} cy={px(tr.points[k]!).y} r={5} fill={COLORS[tr.side]} stroke="#000" />
              <text x={px(tr.points[k]!).x + 7} y={px(tr.points[k]!).y + 3} fontSize={9} fill="#fff">{tr.label}</text>
            </g>
          ))}
          {(() => {
            const me = replay.tracks.find((tr) => tr.side === "me")!;
            const pts = option ? option.path : me.points;
            const p = px(pts[k]!);
            return (
              <g>
                <path d={pathOf(pts)} stroke={mode === "real" ? COLORS.me : "#34d399"} strokeWidth={2.5} fill="none" strokeDasharray={mode === "alt" && atDecision ? "5 3" : undefined} />
                {option && <circle cx={px(option.target).x} cy={px(option.target).y} r={8} fill="none" stroke="#34d399" strokeWidth={1.5} strokeDasharray="2 2" />}
                {mode === "real" && ended ? (
                  <text x={p.x} y={p.y + 5} fontSize={18} textAnchor="middle" fill="#f87171">✕</text>
                ) : (
                  <circle cx={p.x} cy={p.y} r={6.5} fill={mode === "real" ? COLORS.me : "#34d399"} stroke="#000" strokeWidth={1.5} />
                )}
              </g>
            );
          })()}
        </svg>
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
