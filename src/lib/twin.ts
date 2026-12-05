// Jumeau Challenger : ce que fait en moyenne un joueur Challenger (sinon Grand maître / Maître) au même rôle,
// et souvent sur le même champion, comparé à ta partie. Traduit les plus gros écarts en objectifs concrets.
import type { BenchComparison } from "@/lib/riot/meta";

const fr = (x: number, d = 1) => x.toFixed(d).replace(".", ",");

/** Phrases d'objectif pour les 3 plus gros écarts (en écart relatif), les points où tu fais déjà mieux en dernier. */
export function twinGaps(rows: BenchComparison[], take = 3): string[] {
  const rel = (r: BenchComparison) => (r.avg ? Math.abs(r.me - r.avg) / Math.abs(r.avg) : 0);
  const worse = rows.filter((r) => !r.better).sort((a, b) => rel(b) - rel(a));
  const out = worse.slice(0, take).map((r) => {
    switch (r.stat) {
      case "cs":
        return `Sbires : ${fr(r.me)}/min contre ${fr(r.avg)}/min, soit environ ${Math.round((r.avg - r.me) * 25)} sbires de plus sur 25 minutes.`;
      case "gold":
        return `Or : ${Math.round(r.me)}/min contre ${Math.round(r.avg)}/min, soit ${Math.round(((r.avg - r.me) * 25) / 100) * 100} pièces d'or de plus sur 25 minutes.`;
      case "dmg":
        return `Dégâts aux champions : ${Math.round(r.me)}/min contre ${Math.round(r.avg)}/min : participe à plus d'échanges utiles.`;
      case "vision":
        return `Vision : ${fr(r.me, 2)}/min contre ${fr(r.avg, 2)}/min : une balise de plus toutes les 3 minutes environ.`;
      case "kp":
        return `Participation aux éliminations : ${Math.round(r.me * 100)} % contre ${Math.round(r.avg * 100)} % : rejoins plus souvent ton équipe.`;
      case "deaths":
        return `Morts : ${fr(r.me)} contre ${fr(r.avg)} : c'est l'écart qui coûte le plus d'or et de temps.`;
      default:
        return `${r.label} : ${r.display.me} contre ${r.display.avg}.`;
    }
  });
  const best = rows.filter((r) => r.better).sort((a, b) => rel(b) - rel(a))[0];
  if (best) out.push(`Point fort : ${best.label.toLowerCase()} ${best.display.me}, au niveau de ton jumeau (${best.display.avg}).`);
  return out;
}
