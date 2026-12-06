// Carte de chaleur sur la minimap de la Faille (rendu serveur, SVG) : chaque position compte, les zones denses
// ressortent par superposition. Coordonnées de jeu (0 → ~14 900, origine en bas à gauche) → pourcentage de l'image.
/* eslint-disable @next/next/no-img-element */
type Pos = { x: number; y: number };

export function Heatmap({ points, version, size = 280, label }: { points: Pos[]; version: string; size?: number; label: string }) {
  const X = (x: number) => (x / 14870) * 100;
  const Y = (y: number) => 100 - (y / 14980) * 100;
  return (
    <figure className="relative overflow-hidden rounded-xl border border-line/70" style={{ width: size, height: size }} aria-label={label}>
      <img src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/map/map11.png`} alt="" className="absolute inset-0 h-full w-full opacity-70" />
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <radialGradient id="heat">
            <stop offset="0" stopColor="#ff3d6e" stopOpacity="0.55" />
            <stop offset="0.6" stopColor="#d34aff" stopOpacity="0.18" />
            <stop offset="1" stopColor="#d34aff" stopOpacity="0" />
          </radialGradient>
        </defs>
        {points.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={7} fill="url(#heat)" />)}
      </svg>
      <figcaption className="absolute bottom-1 left-2 rounded bg-bg/70 px-1.5 text-[10px] text-muted">{points.length} positions · vue côté bleu</figcaption>
    </figure>
  );
}
