// « Ton erreur n°1 » d'une partie (fonction pure, testée) : une seule, la plus coûteuse, avec quoi faire à la place.
// Du plus concret au plus général : un moment de la vidéo, puis un fait daté de la chronologie Riot, puis la dimension
// la plus faible de la note. Rien de net → null : on n'invente pas d'erreur.
import { severity } from "./analysis/severity";
import { SCORE_V1, type ComponentKey, type Role } from "./scoring/config";

export type MistakeSource = "video" | "timeline" | "stats";
export type MainMistake = {
  source: MistakeSource;
  title: string;
  detail: string | null; // ce qui a été mesuré
  advice: string; // quoi faire la prochaine fois
  clock: string | null; // temps de jeu, « 12:30 »
  videoMs: number | null; // où ouvrir la vidéo
  toConfirm: boolean; // proposition automatique, pas encore relue par le joueur
};

type Moment = { kind: string; provenance: string; status: string; confidence: string; autoEvidence?: unknown; title: string; interpretation: string; advice: string; contextStartMs: number; decisionMs: number };
type Macro = { kind: string; flag: string; t: number; title: string; observations: string[]; advice: string };
type Component = { key: ComponentKey; available: boolean; score: number | null; display: string | null };

export type MistakeInput = {
  role: string | null;
  gameMode: string | null;
  durationSec: number;
  offsetMs: number | null; // début de la partie dans la vidéo ; null : pas de vidéo calée
  moments: Moment[];
  macro: Macro[];
  components: Component[];
};

const WEAK = 5; // une dimension notée 5/10 ou plus n'est pas « l'erreur » de la partie
const TEXTS: Record<ComponentKey, { title: string; advice: string }> = {
  resources: { title: "Pas assez de sbires tués", advice: "Entre deux combats, va chercher la vague la plus proche au lieu d'attendre avec ton équipe." },
  participation: { title: "Trop loin des combats de ton équipe", advice: "Dès que ta vague est poussée, regarde la carte et rejoins l'action la plus proche." },
  damage: { title: "Trop peu de dégâts aux champions", advice: "En combat, tape la cible la plus proche sans danger plutôt que d'attendre la cible parfaite." },
  risk: { title: "Trop de morts", advice: "Avant d'avancer, demande-toi où est le jungler adverse. Si tu ne sais pas, recule d'un pas." },
  vision: { title: "Pas assez de vision", advice: "Achète une balise de contrôle à chaque retour et pose ton totem dès qu'il est rechargé." },
  objectives: { title: "Trop peu de dégâts aux objectifs", advice: "Après un combat gagné, prends une tour ou un dragon avant de rentrer à la base." },
};
const JUNGLE_CS = { title: "Pas assez de camps et de sbires", advice: "Entre deux actions, enchaîne tes camps : ta jungle ne doit jamais rester pleine." };

const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const fr = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

export function mainMistake(i: MistakeInput): MainMistake | null {
  // 1. La vidéo. Une mort seule n'est pas forcément une erreur : seuls les moments jugés comme tels comptent.
  const moment = i.moments
    .filter((m) => (m.kind === "MISTAKE" || m.kind === "MISSED_OPPORTUNITY") && (m.status === "PUBLISHED" || m.status === "DRAFT") && m.advice.trim())
    .map((m) => ({ m, s: severity(m) }))
    .sort((a, b) => b.s - a.s || a.m.decisionMs - b.m.decisionMs)[0]?.m;
  if (moment)
    return {
      source: "video",
      title: moment.title,
      detail: moment.interpretation.trim() || null,
      advice: moment.advice,
      clock: i.offsetMs != null && moment.decisionMs >= i.offsetMs ? mmss(moment.decisionMs - i.offsetMs) : null,
      videoMs: Math.max(0, moment.contextStartMs),
      toConfirm: moment.status === "DRAFT",
    };

  // ARAM et Arena : ni voies, ni retours à la base, ni repères par rôle. Partie écourtée : chiffres faussés.
  if (i.gameMode === "ARAM" || i.gameMode === "ARENA" || i.durationSec < 600) return null;

  // 2. La chronologie de Riot : un fait daté.
  const macro = i.macro
    .map((m) => ({ m, s: severity({ kind: "MISTAKE", provenance: "AUTOMATIC", confidence: "MEDIUM", autoEvidence: { flags: [m.flag] } }) }))
    .sort((a, b) => b.s - a.s || a.m.t - b.m.t)[0]?.m;
  if (macro)
    return {
      source: "timeline", title: macro.title, detail: macro.observations[0] ?? null, advice: macro.advice, clock: mmss(macro.t),
      videoMs: i.offsetMs != null ? Math.max(0, i.offsetMs + macro.t - 10_000) : null, toConfirm: false,
    };

  // 3. La note : la dimension qui coûte le plus, selon le poids qu'elle a pour ce rôle.
  const weights = SCORE_V1.weights[(i.role ?? "UNKNOWN") as Role] ?? SCORE_V1.weights.UNKNOWN;
  const weak = i.components
    .filter((c) => c.available && c.score != null && c.score < WEAK && TEXTS[c.key])
    .sort((a, b) => (10 - b.score!) * weights[b.key] - (10 - a.score!) * weights[a.key])[0];
  if (!weak) return null;
  const text = weak.key === "resources" && i.role === "JUNGLE" ? JUNGLE_CS : TEXTS[weak.key];
  return { source: "stats", ...text, detail: `${weak.display ? `${weak.display.replace(/(\d)\.(\d)/g, "$1,$2").replace("CS/min", "sbires/min")} · ` : ""}noté ${fr(weak.score!)}/10 sur cette partie`, clock: null, videoMs: null, toConfirm: false };
}
