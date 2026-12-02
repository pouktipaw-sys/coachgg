// Tableau de bord « compétitif » : accès directs aux outils des joueurs avancés et des équipes, avec leur état.
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import type { competitiveSummary } from "@/server/dashboard";

export function CompetitivePanel({ s }: { s: Awaited<ReturnType<typeof competitiveSummary>> }) {
  const tiles: [string, IconName, string, string][] = [
    ["/app/scouting", "target", "Scouting", s.reports[0] ? `Dernier : ${s.reports[0].name}` : "Prépare ton prochain Clash"],
    ["/app/notebook", "book", "Carnet de matchups", s.notes ? `${s.notes} note(s), affichées en sélection` : "Note tes matchups"],
    ["/app/benchmark", "progress", "Comparaison haut niveau", "Ta phase de voie face au Challenger"],
    ["/app/scrims", "trophy", "Scrims & draft", s.scrims.games ? `${s.scrims.wins}-${s.scrims.games - s.scrims.wins} sur les derniers scrims` : s.teams ? "Ajoute votre premier scrim" : "Crée un groupe d'équipe"],
    ["/app/knowledge", "book", "Patch actuel", "Ce qui change pour tes champions"],
    ["/app/overlay", "play", "Overlay stream", s.overlay ? "Lien prêt pour OBS" : "Rang et session sur ton stream"],
  ];
  return (
    <section aria-label="Outils compétitifs" className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="competitive-panel">
      {tiles.map(([href, icon, title, sub]) => (
        <Link key={href} href={href} className="card-hover flex items-start gap-3 rounded-2xl border border-line/70 bg-panel p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent-2"><Icon name={icon} size={20} /></span>
          <span className="min-w-0">
            <span className="block font-display font-semibold">{title}</span>
            <span className="block truncate text-xs text-muted">{sub}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}
