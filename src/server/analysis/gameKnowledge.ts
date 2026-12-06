// Savoir de jeu fourni à Liamsi pour une mort : contexte du joueur (champion, rôle, rang, phase), fiches de la
// bible à vérifier en priorité, et fiches des champions concernés (sorts, temps de recharge et conseils
// officiels de Riot, via Data Dragon). Tout est facultatif : une donnée manquante est simplement omise.
import { RANK_GUIDANCE, phaseOf, rankBand, selectFiches, type Role } from "@/lib/coaching/bible";
import { ddChampionDetail, ddChampions, type DdChampionDetail } from "../riot/ddragon";

const KEYS = ["Q", "W", "E", "R"];
const PHASE_FR = { early: "début de partie", mid: "milieu de partie", late: "fin de partie" } as const;
const ROLE_FR: Record<Role, string> = { TOP: "voie du haut", JUNGLE: "jungle", MIDDLE: "voie du milieu", BOTTOM: "tireur (bot)", UTILITY: "support" };
const TIER_FR: Record<string, string> = {
  IRON: "Fer", BRONZE: "Bronze", SILVER: "Argent", GOLD: "Or", PLATINUM: "Platine", EMERALD: "Émeraude",
  DIAMOND: "Diamant", MASTER: "Maître", GRANDMASTER: "Grand Maître", CHALLENGER: "Challenger",
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");
const strip = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/** Identifiant Data Dragon d'un champion à partir du nom Riot (« MonkeyKing ») ou affiché (« Wukong »). */
export async function resolveChampionId(name: string): Promise<string | null> {
  const list = await ddChampions();
  const n = norm(name);
  return (list.find((c) => norm(c.id) === n) ?? list.find((c) => norm(c.name) === n))?.id ?? null;
}

/** Fiche courte d'un champion : sorts avec recharge, et conseils officiels (contre lui, ou pour le jouer). */
export function championLine(d: DdChampionDetail, as: "enemy" | "self", full: boolean): string {
  const spells = d.spells
    .map((s, i) => `${KEYS[i]} ${s.name}${s.cooldownBurn && s.cooldownBurn !== "0" ? ` (recharge ${s.cooldownBurn} s${full && s.rangeBurn && !/^0$|^25000/.test(s.rangeBurn) ? `, portée ${s.rangeBurn}` : ""})` : ""}`)
    .join(" ; ");
  const tips = (as === "enemy" ? d.enemytips : d.allytips).slice(0, full ? 2 : 1).map(strip).filter(Boolean);
  return `${d.name}${as === "self" ? " (le joueur)" : ""} — passif ${d.passive.name} ; ${spells}${tips.length ? `. ${as === "enemy" ? "Conseils officiels pour jouer contre" : "Conseils officiels pour le jouer"} : ${tips.join(" ")}` : ""}`;
}

export async function championBrief(me: string | null, enemies: string[], opts: { full?: boolean } = {}): Promise<string[]> {
  const out: string[] = [];
  const want = [...(me ? [{ name: me, as: "self" as const }] : []), ...[...new Set(enemies)].slice(0, 5).map((name) => ({ name, as: "enemy" as const }))];
  for (const w of want) {
    try {
      const id = await resolveChampionId(w.name);
      if (!id) continue;
      out.push(championLine(await ddChampionDetail(id), w.as, opts.full ?? enemies.length <= 3));
    } catch {
      /* Data Dragon injoignable : on se passe des fiches champions */
    }
  }
  return out;
}

export type PlayerContext = { champion: string | null; role: Role | null; tier: string | null; division?: string | null };

/** Bloc de texte « savoir de jeu » ajouté à la demande d'analyse d'une mort. */
export async function knowledgeBlock(args: {
  player: PlayerContext;
  gameMs: number | null;
  flags?: string[];
  category?: string | null;
  killer?: string | null;
  enemies?: string[];
  roster?: string[];
}): Promise<{ text: string; fiches: string[]; names: string[] }> {
  const phase = phaseOf(args.gameMs);
  const band = rankBand(args.player.tier);
  const fiches = selectFiches({ flags: args.flags, role: args.player.role, phase, category: args.category });
  const involved = [...new Set([args.killer, ...(args.enemies ?? [])].filter((x): x is string => !!x))];
  const champs = await championBrief(args.player.champion, involved.length ? involved : (args.roster ?? []), { full: involved.length > 0 });
  const lines = [
    "Savoir de jeu pour cette mort :",
    `- Joueur : ${[args.player.champion, args.player.role && ROLE_FR[args.player.role], args.player.tier && `rang ${TIER_FR[args.player.tier.toUpperCase()] ?? args.player.tier}${args.player.division ? ` ${args.player.division}` : ""}`].filter(Boolean).join(", ") || "inconnu"}${phase ? ` · ${PHASE_FR[phase]}` : ""}.`,
    band ? `- Niveau du conseil : ${RANK_GUIDANCE[band]}` : "- Rang inconnu : vise un conseil précis, compréhensible par un joueur Or.",
    fiches.length ? `- Fiches de la bible à vérifier en priorité : ${fiches.map((f) => `${f.title} [${f.id}]`).join(" ; ")}. Elles ne s'appliquent que si les images ou les faits le confirment.` : "",
    involved.length ? `- Ennemis impliqués (timeline Riot) : ${involved.join(", ")}${args.killer ? ` ; tueur : ${args.killer}` : ""}.` : "",
    champs.length ? `- Champions (données officielles Riot, patch actuel ; une recharge baisse avec le rang du sort et la hâte) :\n${champs.map((c) => `  • ${c}`).join("\n")}` : "",
  ].filter(Boolean);
  const names = [...new Set([args.player.champion, ...involved, ...(args.roster ?? [])].filter((x): x is string => !!x))];
  return { text: lines.join("\n"), fiches: fiches.map((f) => f.id), names };
}
