"use client";
// Scène rejouée sur la minimap : cadrée sur l'action, portraits des champions, traînée de mouvement derrière chacun.
import { useId } from "react";
import type { ReplayTrack } from "@/lib/decisions";

type P = { x: number; y: number };
const MAP = { x: 14870, y: 14980 };
const SIZE = 1000; // unités du SVG pour la carte entière
const COLORS = { me: "#fbbf24", enemy: "#f87171", ally: "#60a5fa" } as const;
const GOOD = "#34d399";
const px = (p: P): P => ({ x: (p.x / MAP.x) * SIZE, y: (1 - p.y / MAP.y) * SIZE });
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const f1 = (n: number) => n.toFixed(1);

/** Position à un pas fractionnaire (mouvement fluide entre deux points). */
function at(pts: P[], k: number): P {
  const i = clamp(Math.floor(k), 0, pts.length - 1);
  const a = pts[i]!, b = pts[Math.min(i + 1, pts.length - 1)]!, r = k - i;
  return { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r };
}

/** Cadre carré qui contient toute la scène, sans jamais sortir de la carte ni zoomer au point de perdre ses repères. */
export function sceneView(points: P[]) {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = clamp(Math.max(x1 - x0, y1 - y0) + 180, 440, SIZE);
  return { x: clamp((x0 + x1) / 2 - size / 2, 0, SIZE - size), y: clamp((y0 + y1) / 2 - size / 2, 0, SIZE - size), size };
}

/** Écarte les portraits qui se recouvrent ; le premier (toi) ne bouge pas. */
export function spread(pts: P[], gap: number): P[] {
  const out = pts.map((p) => ({ ...p }));
  for (let n = 0; n < 12; n++)
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!, b = out[j]!;
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d >= gap) continue;
        const ang = d > 0.5 ? Math.atan2(b.y - a.y, b.x - a.x) : j * 2.4;
        const push = gap - d, share = i === 0 ? 0 : 0.5;
        a.x -= Math.cos(ang) * push * share; a.y -= Math.sin(ang) * push * share;
        b.x += Math.cos(ang) * push * (1 - share); b.y += Math.sin(ang) * push * (1 - share);
      }
  return out;
}

/** Traînée effilée : pointe transparente au départ, pleine sous le portrait. */
function Trail({ pts, k, color, width, id }: { pts: P[]; k: number; color: string; width: number; id: string }) {
  const N = 16, LEN = 11, from = Math.max(0, k - LEN);
  const s = Array.from({ length: N + 1 }, (_, i) => at(pts, from + ((k - from) * i) / N));
  const a = s[0]!, b = s[N]!;
  if (Math.hypot(b.x - a.x, b.y - a.y) < 1) return null;
  const left: string[] = [], right: string[] = [];
  s.forEach((p, i) => {
    const q = s[Math.max(0, i - 1)]!, r = s[Math.min(N, i + 1)]!;
    const len = Math.hypot(r.x - q.x, r.y - q.y) || 1, h = (width / 2) * (i / N);
    const nx = (-(r.y - q.y) / len) * h, ny = ((r.x - q.x) / len) * h;
    left.push(`${f1(p.x + nx)} ${f1(p.y + ny)}`);
    right.unshift(`${f1(p.x - nx)} ${f1(p.y - ny)}`);
  });
  return (
    <g>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x} y2={b.y}>
        <stop offset="0" stopColor={color} stopOpacity="0" />
        <stop offset="1" stopColor={color} />
      </linearGradient>
      <path d={`M${[...left, ...right].join("L")}Z`} fill={`url(#${id})`} />
    </g>
  );
}

type Props = {
  tracks: ReplayTrack[];
  /** Trajet et arrivée de l'option rejouée ; absent : ce que tu as fait. */
  option: { path: P[]; target: P } | null;
  /** Arrivées de toutes les options : le cadre reste le même quand on passe de l'une à l'autre. */
  targets: P[];
  k: number;
  decisionK: number;
  mapUrl: string | null;
  icons: Record<string, string>;
  label: string;
};

export function ReplayMap({ tracks, option, targets, k, decisionK, mapUrl, icons, label }: Props) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const me = tracks.find((t) => t.side === "me")!;
  const others = tracks.filter((t) => t.side !== "me");
  const view = sceneView([...tracks.flatMap((t) => t.points), ...targets].map(px));
  const u = view.size / 360; // taille constante à l'écran quel que soit le zoom
  const mine = (option ? option.path : me.points).map(px);
  const n = mine.length;
  const dead = !option && k >= n - 1;
  const r = 15 * u;
  const all = [{ t: me, pts: mine }, ...others.map((t) => ({ t, pts: t.points.map(px) }))];
  const pos = spread(all.map((a) => at(a.pts, k)), r * 2.05);
  const target = option ? px(option.target) : null;
  const plan = option ? mine.slice(Math.max(0, decisionK)) : [];

  return (
    <svg viewBox={`${f1(view.x)} ${f1(view.y)} ${f1(view.size)} ${f1(view.size)}`} className="aspect-square w-full rounded-xl bg-bg" role="img" aria-label={label}>
      <defs>
        <radialGradient id={`v${id}`} cx="50%" cy="50%" r="72%">
          <stop offset=".55" stopColor="#080812" stopOpacity="0" />
          <stop offset="1" stopColor="#080812" stopOpacity=".85" />
        </radialGradient>
        <clipPath id={`c${id}`}><circle r={r} /></clipPath>
      </defs>
      {mapUrl && <image href={mapUrl} width={SIZE} height={SIZE} style={{ filter: "saturate(.4) brightness(.5) contrast(1.15)" }} />}
      <rect x={view.x} y={view.y} width={view.size} height={view.size} fill="#2a1a5e" style={{ mixBlendMode: "color" }} opacity={0.55} />
      <rect x={view.x} y={view.y} width={view.size} height={view.size} fill={`url(#v${id})`} />

      {target && (
        <g>
          <path d={plan.map((p, i) => `${i ? "L" : "M"}${f1(p.x)} ${f1(p.y)}`).join("")} fill="none" stroke={GOOD} strokeOpacity={0.55} strokeWidth={3 * u} strokeLinecap="round" strokeDasharray={`${0.1 * u} ${7 * u}`} />
          <circle cx={target.x} cy={target.y} r={24 * u} fill={GOOD} fillOpacity={0.14} />
          <circle cx={target.x} cy={target.y} r={24 * u} fill="none" stroke={GOOD} strokeWidth={2 * u} />
          <circle cx={target.x} cy={target.y} r={4 * u} fill={GOOD} />
        </g>
      )}

      {all.map(({ t, pts }, i) => <Trail key={i} id={`t${i}${id}`} pts={pts} k={k} color={i === 0 && option ? GOOD : COLORS[t.side]} width={(i === 0 ? 16 : 12) * u} />)}

      {/* Toi en dernier : toujours au-dessus */}
      {all.map(({ t }, i) => ({ t, i })).reverse().map(({ t, i }) => {
        const p = pos[i]!, src = icons[t.label], out = i === 0 && dead;
        return (
          <g key={i} transform={`translate(${f1(p.x)} ${f1(p.y)})`}>
            <title>{t.label}</title>
            {out && <circle r={r + 9 * u} fill="none" stroke={COLORS.enemy} strokeWidth={3 * u} />}
            <circle r={r + 4 * u} fill="#080812" />
            {src ? (
              <image href={src} x={-r * 1.1} y={-r * 1.1} width={r * 2.2} height={r * 2.2} clipPath={`url(#c${id})`} style={out ? { filter: "grayscale(1) brightness(.5)" } : undefined} />
            ) : (
              <text textAnchor="middle" dy=".36em" fontSize={12 * u} fontWeight={700} fill="#f5f2ff">{t.label.slice(0, 2)}</text>
            )}
            <circle r={r + 1 * u} fill="none" stroke={COLORS[t.side]} strokeWidth={2.5 * u} />
            {out && <path d={`M${-7 * u} ${-7 * u}L${7 * u} ${7 * u}M${7 * u} ${-7 * u}L${-7 * u} ${7 * u}`} stroke={COLORS.enemy} strokeWidth={4 * u} strokeLinecap="round" />}
          </g>
        );
      })}
    </svg>
  );
}
