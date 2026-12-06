"use client";
// Loupe minimap : la minimap de la vidéo, recopiée et agrandie à chaque image, avec les mesures du moment
// (toi, portée d'engagement, ennemis et distances, ennemis disparus, allié le plus proche, rapport de force).
// Dans la vidéo, la minimap est trop petite pour lire ces mesures ; la loupe reprend l'encart de la récap.
import { useEffect, useRef } from "react";
import type { Rect } from "@/lib/annotations/geometry";
import { measureView, placeLabels, revealOpacity, REVEAL } from "@/lib/annotations/measureMarks";
import type { StoryMeasures } from "@/lib/analysis/momentStory";

const RED = "#ff5470";
const GOLD = "#ffd166";
const BLUE = "#59d5ff";
const MUTED = "#a8a8c0";

type Props = {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Rectangle de la vidéo affichée (pixels du lecteur). */
  frame: Rect;
  /** Zone de la minimap, normalisée sur l'image. */
  minimap: Rect;
  measures: StoryMeasures;
  /** Horloge de révélation (ms). */
  clockMs: number;
  /** Instant des mesures, ex. « 01:27 ». */
  atLabel: string;
};

/** Largeur de la loupe pour un rectangle vidéo donné (le panneau de pause se limite à l'espace restant). */
export const lensSide = (frame: Rect) => Math.round(Math.max(140, Math.min(frame.h * 0.5, frame.w * 0.3)));

export function MinimapLens({ videoRef, frame, minimap, measures, clockMs, atLabel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Au-dessus de la vraie minimap (en bas à droite), sans la recouvrir ni le panneau de pause (en bas à gauche).
  const side = lensSide(frame);

  // Recopie la minimap de la vidéo à chaque image d'affichage (aussi en pause : l'image reste figée).
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const v = videoRef.current;
      const c = canvasRef.current;
      if (v && c && v.videoWidth > 0 && v.readyState >= 2) {
        const ctx = c.getContext("2d");
        if (ctx) {
          ctx.imageSmoothingQuality = "high";
          try {
            ctx.drawImage(v, minimap.x * v.videoWidth, minimap.y * v.videoHeight, minimap.w * v.videoWidth, minimap.h * v.videoHeight, 0, 0, c.width, c.height);
          } catch {
            /* image indisponible (chargement) : on réessaie à l'image suivante */
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [videoRef, minimap.x, minimap.y, minimap.w, minimap.h]);

  const view = measureView(measures);
  const P = (p: { x: number; y: number }) => ({ x: p.x * side, y: p.y * side });
  const me = P(measures.me);
  const op = (d: number) => revealOpacity(d, clockMs);
  // Étiquettes posées à part, sans recouvrir les points ni les autres étiquettes (priorité : ennemis, allié, disparus, portée).
  const labelColor = (m: (typeof view.marks)[number]) => (m.kind === "enemy" ? (m.inRange ? RED : "#ff9b6b") : m.kind === "ally" ? BLUE : m.kind === "ghost" ? MUTED : GOLD);
  const order = { enemy: 0, ally: 1, ghost: 2, range: 3, me: 9 } as const;
  const labeled = view.marks.filter((m) => m.kind !== "me").sort((a, b) => order[a.kind] - order[b.kind]);
  const anchors = labeled.map((m) => (m.kind === "range" ? { x: me.x, y: me.y + m.r * side } : P(m.at)));
  const boxes = placeLabels(
    labeled.map((m, i) => ({ ...anchors[i]!, w: labelWidth(m.label) })),
    side,
    [{ ...me, r: 12 }, ...view.marks.filter((m) => m.kind === "enemy" || m.kind === "ally" || m.kind === "ghost").map((m) => ({ ...P(m.at), r: 8 }))],
  );

  return (
    <div
      className="pointer-events-none absolute overflow-hidden rounded-xl border border-white/15 bg-black/80 shadow-[0_0_30px_-6px_rgb(0_0_0/0.9)]"
      style={{ left: frame.x + frame.w - side - 12, top: frame.y + 40, width: side }}
      data-testid="minimap-lens"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-2 py-1 text-[10px] uppercase tracking-wider text-muted">
        <span className="font-display text-accent-2">Minimap · mesures</span>
        <span>{atLabel}</span>
      </div>
      <div className="relative" style={{ width: side, height: side }}>
        <canvas ref={canvasRef} width={side * 2} height={side * 2} className="absolute inset-0 h-full w-full" style={{ filter: "brightness(0.8) saturate(0.8)" }} />
        <svg className="absolute inset-0" width={side} height={side} viewBox={`0 0 ${side} ${side}`} aria-hidden="true">
          <defs>
            <filter id="lens-shadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="0" stdDeviation="1.2" floodColor="#000" floodOpacity="0.95" />
            </filter>
          </defs>
          <g filter="url(#lens-shadow)">
            {view.marks.map((m, i) => {
              const o = op(m.delay);
              if (o <= 0) return null;
              switch (m.kind) {
                case "range": {
                  const r = m.r * side;
                  return (
                    <g key={i} opacity={o} data-measure="range">
                      <circle cx={me.x} cy={me.y} r={r * Math.min(1, 0.4 + o * 0.6)} fill={GOLD} fillOpacity={0.08} stroke={GOLD} strokeWidth={1.5} strokeDasharray="5 4" />
                    </g>
                  );
                }
                case "enemy": {
                  const a = P(m.at);
                  const color = m.inRange ? RED : "#ff9b6b";
                  const k = Math.min(1, o);
                  const mid = { x: me.x + (a.x - me.x) * k, y: me.y + (a.y - me.y) * k };
                  return (
                    <g key={i} opacity={o} data-measure="enemy">
                      <line x1={me.x} y1={me.y} x2={mid.x} y2={mid.y} stroke={color} strokeWidth={1.6} strokeDasharray={m.inRange ? undefined : "3 3"} />
                      {m.fromFog && <circle className="anim-ripple" cx={a.x} cy={a.y} r={11} fill="none" stroke={color} strokeWidth={1.5} />}
                      <circle cx={a.x} cy={a.y} r={6} fill="none" stroke={color} strokeWidth={2.2} />
                    </g>
                  );
                }
                case "ghost": {
                  const a = P(m.at);
                  return (
                    <g key={i} opacity={o * 0.85} data-measure="ghost">
                      <circle cx={a.x} cy={a.y} r={6} fill="#080812" fillOpacity={0.6} stroke={RED} strokeWidth={1.3} strokeDasharray="2 2" />
                      <text x={a.x} y={a.y + 3.5} textAnchor="middle" fontSize={9} fontWeight={800} fill={RED}>?</text>
                    </g>
                  );
                }
                case "ally": {
                  const a = P(m.at);
                  return (
                    <g key={i} opacity={o} data-measure="ally">
                      <line x1={me.x} y1={me.y} x2={a.x} y2={a.y} stroke={BLUE} strokeWidth={1.4} strokeDasharray="2 4" />
                      <circle cx={a.x} cy={a.y} r={6} fill="none" stroke={BLUE} strokeWidth={2} />
                    </g>
                  );
                }
                case "me":
                  return (
                    <g key={i} opacity={o} data-measure="me">
                      <circle className="anim-ripple" cx={me.x} cy={me.y} r={10} fill="none" stroke={GOLD} strokeWidth={1.5} />
                      <circle cx={me.x} cy={me.y} r={5} fill={GOLD} stroke="#080812" strokeWidth={1.5} />
                    </g>
                  );
              }
            })}
            {labeled.map((m, i) => {
              const o = op(m.delay);
              return o > 0 ? <Label key={`l${i}`} box={boxes[i]!} text={m.label} color={labelColor(m)} opacity={m.kind === "ghost" ? o * 0.85 : o} /> : null;
            })}
          </g>
        </svg>
        {view.badge && op(REVEAL.badge) > 0 && (
          <div
            className={`absolute bottom-2 left-1/2 -translate-x-1/2 rounded-md border px-2 py-0.5 font-display text-xs font-bold tracking-wider ${
              view.badge.tone === "bad" ? "border-loss/60 bg-loss/20 text-loss" : view.badge.tone === "even" ? "border-warn/60 bg-warn/15 text-warn" : "border-win/60 bg-win/15 text-win"
            }`}
            style={{ opacity: op(REVEAL.badge) }}
            data-testid="lens-badge"
          >
            {view.badge.text}
          </div>
        )}
      </div>
    </div>
  );
}

const labelWidth = (text: string) => text.length * 5.2 + 8;

/** Étiquette dans la case calculée par placeLabels. */
function Label({ box, text, color, opacity }: { box: { x: number; y: number; w: number; h: number }; text: string; color: string; opacity: number }) {
  return (
    <g opacity={opacity}>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={3} fill="#080812" fillOpacity={0.85} stroke={color} strokeWidth={0.8} />
      <text x={box.x + 4} y={box.y + 10.5} fontSize={9.5} fontWeight={600} fill="#fff" style={{ fontFamily: "var(--font-sans)" }}>
        {text}
      </text>
    </g>
  );
}

/** Mini-graphe de la chute de vie mesurée (3 points : début du combat, passage sous 50 %, mort), avec l'instant de la décision. */
export function HpDropChart({ points, decisionMs }: { points: { t: number; v: number; label: string }[]; decisionMs: number }) {
  const W = 220;
  const H = 64;
  const t0 = points[0]!.t;
  const t1 = points.at(-1)!.t;
  const X = (t: number) => 8 + ((t - t0) / Math.max(1, t1 - t0)) * (W - 16);
  const Y = (v: number) => 16 + (1 - v) * (H - 28);
  const d = points.map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ");
  const sec = (ms: number) => (Math.round(ms / 100) / 10).toString().replace(".", ",");
  return (
    <div className="mt-2" data-testid="hp-drop-chart">
      <p className="text-[11px] text-muted">Ta barre de vie, lue à l&apos;image : {sec(t1 - t0)} s du début du combat à la mort</p>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-label="Chute de la barre de vie">
        <line x1={8} x2={W - 8} y1={Y(0.5)} y2={Y(0.5)} stroke="#ffffff" strokeOpacity={0.15} strokeDasharray="3 3" />
        <path d={d} fill="none" stroke={RED} strokeWidth={2} />
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={X(p.t)} cy={Y(p.v)} r={3} fill={RED} />
            <text x={X(p.t)} y={Y(p.v) - 5} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} fontSize={9} fill="#fff">{p.label}</text>
          </g>
        ))}
        <line x1={X(decisionMs)} x2={X(decisionMs)} y1={2} y2={H - 10} stroke={GOLD} strokeWidth={1.5} />
        <text x={X(decisionMs)} y={H - 1} textAnchor="middle" fontSize={9} fontWeight={700} fill={GOLD}>décision · partir ici</text>
      </svg>
    </div>
  );
}
