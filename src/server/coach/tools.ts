// Outils du coach IA : le modèle les appelle pour obtenir des données à jour (fiche officielle, méta, matchup,
// patch, statistiques du joueur). Chaque résultat devient une source citable, ajoutée à la liste des sources
// vérifiées. Les entrées sont validées (zod) avant exécution ; une erreur est renvoyée au modèle, pas levée.
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Source } from "./context";
import { championInfo, championMeta, matchup, patchNews, playerChampionStats, ROLES, UnknownChampion } from "./knowledge";

const role = { type: "string", enum: [...ROLES], description: "Rôle : TOP, JUNGLE, MIDDLE (milieu), BOTTOM (tireur), UTILITY (soutien). Facultatif." } as const;
const champion = (d: string) => ({ type: "string", description: d }) as const;

export const TOOL_DEFS: Anthropic.Beta.BetaTool[] = [
  {
    name: "champion_info",
    description: "Fiche officielle à jour d'un champion (patch actuel) : statistiques, passif et sorts avec récupérations/coûts/portées, conseils officiels pour le jouer et pour l'affronter. À utiliser pour toute question sur le kit ou le gameplay d'un champion.",
    input_schema: { type: "object", properties: { champion: champion("Nom du champion, ex. « Ahri », « Kai'Sa »") }, required: ["champion"], additionalProperties: false },
    strict: true,
  },
  {
    name: "meta_build",
    description: "Statistiques méta d'un champion (parties classées collectées) : taux de victoire, objets et ordre d'achat, runes, ordre des sorts, matchups favorables et difficiles. À utiliser pour les questions de build, runes, force du champion ou contres.",
    input_schema: { type: "object", properties: { champion: champion("Nom du champion"), role }, required: ["champion"], additionalProperties: false },
    strict: true,
  },
  {
    name: "matchup",
    description: "Analyse d'un matchup de voie : taux de victoire méta, build le plus joué dans ce matchup, conseils officiels contre l'adversaire, sorts adverses et historique du joueur dans ce matchup.",
    input_schema: {
      type: "object",
      properties: { champion: champion("Champion du joueur"), opponent: champion("Champion adverse"), role },
      required: ["champion", "opponent"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "patch_changes",
    description: "Changements du dernier patch mesurés sur les données officielles : pour un champion précis, ou résumé global (nouveaux champions, renforcés, affaiblis, objets, champions du joueur concernés) si aucun champion n'est donné.",
    input_schema: { type: "object", properties: { champion: champion("Nom du champion (facultatif)") }, required: [], additionalProperties: false },
    strict: true,
  },
  {
    name: "player_champion_stats",
    description: "Statistiques du joueur sur un champion (parties, victoires, KDA, morts, CS/min, résultats par adversaire de voie), ou sur tout son vivier si aucun champion n'est donné.",
    input_schema: { type: "object", properties: { champion: champion("Nom du champion (facultatif)") }, required: [], additionalProperties: false },
    strict: true,
  },
];

const Champ = z.object({ champion: z.string().trim().min(1).max(40) });
const Optional = z.object({ champion: z.string().trim().max(40).optional() });
const Meta = Champ.extend({ role: z.enum(ROLES).optional() });
const Matchup = Meta.extend({ opponent: z.string().trim().min(1).max(40) });

export type ToolResult = { content: string; isError: boolean; source: Source | null };

export async function runTool(userId: string, name: string, input: unknown): Promise<ToolResult> {
  try {
    let source: Source;
    switch (name) {
      case "champion_info":
        source = await championInfo(Champ.parse(input).champion);
        break;
      case "meta_build": {
        const i = Meta.parse(input);
        source = await championMeta(i.champion, i.role);
        break;
      }
      case "matchup": {
        const i = Matchup.parse(input);
        source = await matchup(userId, i.champion, i.opponent, i.role);
        break;
      }
      case "patch_changes":
        source = await patchNews(userId, Optional.parse(input).champion || null);
        break;
      case "player_champion_stats":
        source = await playerChampionStats(userId, Optional.parse(input).champion || null);
        break;
      default:
        return { content: `Outil inconnu : ${name}.`, isError: true, source: null };
    }
    return { content: `<source id="${source.id}" titre="${source.title.replace(/"/g, "'")}">\n${source.text}\n</source>`, isError: false, source };
  } catch (e) {
    const msg = e instanceof z.ZodError ? "Paramètres invalides." : e instanceof UnknownChampion ? e.message : "Données momentanément indisponibles.";
    return { content: msg, isError: true, source: null };
  }
}
