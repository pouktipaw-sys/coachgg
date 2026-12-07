// Analyse par IA (Claude, vision) des moments détectés : Claude regarde les images qui précèdent
// chaque mort probable, décrit ce qui est visible, propose une alternative, un conseil et un schéma.
// • Actif uniquement si ANTHROPIC_API_KEY est défini (et ANALYSIS_AI ≠ "off") ; sinon règles seules.
// • Tout reste une PROPOSITION marquée « Analyse IA — à vérifier » (brouillon), jamais un fait établi.
// • Seules des images de la vidéo de l'utilisateur sont envoyées, aucune donnée de compte.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { computeCost } from "../coach/llm";
import { CATEGORIES } from "@/lib/annotations/schema";
import { formatMs, gameTimeMs } from "@/lib/annotations/coaching";
import type { Proposal } from "@/lib/analysis/rules";
import { bibleText } from "@/lib/coaching/bible";
import { adviceSpecificity, sharpenRequest } from "@/lib/coaching/specificity";

export const AI_VERSION = "ia-1.2.0"; // 1.2 : mesures précises + bible de coaching, fiches champions, refus des conseils évidents
/** Tours d'enquête maximum par moment (ANALYSIS_AI_LOOKS, 3 par défaut ; 0 = les 6 images seules). */
export const aiMaxLooks = () => {
  const v = Number(process.env.ANALYSIS_AI_LOOKS);
  return Number.isFinite(v) && v >= 0 ? Math.min(6, Math.floor(v)) : 3;
};
const LOOK_MAX_IMAGES = 4; // images par demande
const LOOK_BACK_MS = 60_000; // l'enquête peut remonter jusqu'à 60 s avant la mort
/** Morts analysées au maximum par vidéo (plafond de coût) — ANALYSIS_AI_MAX_MOMENTS, 8 par défaut. */
export const aiMaxMoments = () => Math.max(1, Math.min(20, Number(process.env.ANALYSIS_AI_MAX_MOMENTS) || 8));
const aiEffort = () => (["low", "medium", "high"].includes(process.env.ANALYSIS_AI_EFFORT ?? "") ? process.env.ANALYSIS_AI_EFFORT : "medium") as "low" | "medium" | "high";
/** Budget IA mensuel en dollars (ANALYSIS_AI_BUDGET_USD) ; null = pas de plafond applicatif. */
export const aiBudgetMicros = () => {
  const v = Number(process.env.ANALYSIS_AI_BUDGET_USD);
  return Number.isFinite(v) && v > 0 ? Math.round(v * 1e6) : null;
};
/** Dépense IA estimée depuis le début du mois (analyses vidéo + coach), en micro-dollars. */
export async function aiSpentThisMonthMicros(now = new Date()) {
  const { prisma } = await import("../db");
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [jobs, coach] = await Promise.all([
    prisma.analysisJob.aggregate({ where: { createdAt: { gte: since }, costMicros: { gt: 0 } }, _sum: { costMicros: true } }),
    prisma.coachMessage.aggregate({ where: { createdAt: { gte: since } }, _sum: { costMicros: true } }),
  ]);
  return (jobs._sum.costMicros ?? 0) + (coach._sum.costMicros ?? 0);
}
/** Coût maximal estimé d'un moment, pour ne jamais dépasser le budget (prudent). */
export const AI_MOMENT_RESERVE_MICROS = 300_000; // 6 images + jusqu'à 3 tours d'enquête (4 images chacun) + réponse
const FRAMES = 6;

export const aiModel = () => process.env.ANALYSIS_MODEL?.trim() || "claude-opus-5-5";
export const aiEnabled = () => !!process.env.ANTHROPIC_API_KEY?.trim() && process.env.ANALYSIS_AI !== "off";

/** Sous-ensemble du client Anthropic utilisé (injectable dans les tests). */
export type AiClient = Pick<Anthropic, "beta">;
export const aiDeps = { client: (): AiClient => new Anthropic() };

const P = z.object({ x: z.number(), y: z.number() });
export const MomentReviewSchema = z.object({
  readable: z.boolean().describe("false si les images ne montrent pas clairement une partie de League of Legends"),
  title: z.string().describe("Titre court du moment, ex. « Mort en avançant sans vision dans la jungle adverse »"),
  kind: z.enum(["MISTAKE", "INTERESTING"]).describe("MISTAKE uniquement si une décision évitable est visible"),
  category: z.enum(CATEGORIES),
  observations: z.array(z.string()).describe("2 à 5 faits visibles, chacun préfixé par « Image n : »"),
  checklist: z
    .object({
      wave: z.string().describe("État de la vague de sbires visible (poussée, gelée, absente, non visible)"),
      vision: z.string().describe("Vision : balises visibles, zones sombres, ennemis manquants sur la minimap"),
      numbers: z.string().describe("Rapport de force visible : alliés et ennemis proches"),
      cooldowns: z.string().describe("Sorts et Flash visibles sur l'interface (disponibles ou non), « non visible » sinon"),
      position: z.string().describe("Position par rapport aux tours, à la rivière et aux murs"),
    })
    .describe("Grille de lecture d'un coach, remplie uniquement avec ce qui est visible ou fourni"),
  causes: z.array(z.string()).describe("Causes probables de la mort, de la plus à la moins importante (1 à 3)"),
  evidence: z
    .array(z.object({ claim: z.string(), source: z.string().describe("« image n », « minimap » ou « faits »") }))
    .describe("Preuve de chaque affirmation importante : d'où vient-elle ?"),
  uncertainties: z.array(z.string()).describe("Ce que tu ne peux pas savoir à partir des images et des faits"),
  interpretation: z.string(),
  alternative: z
    .object({ label: z.string(), conditions: z.string(), limits: z.string() })
    .nullable()
    .describe("Ce qui aurait pu être fait à la place, avec ses conditions et ses limites ; null si rien ne le justifie"),
  advice: z.string().describe("Un conseil concret et court, à la 2e personne"),
  confidence: z.enum(["LOW", "MEDIUM"]),
  confidenceReason: z.string(),
  decisionImage: z.number().int().describe("Numéro de l'image (1..N) où la décision se joue"),
  drawing: z.object({
    actualPath: z.array(P).describe("Trajet réel du champion du joueur sur l'image de décision (0 à 6 points)"),
    saferPath: z.array(P).describe("Trajet conseillé (0 à 4 points), vide s'il n'y a pas d'alternative"),
    saferLabel: z.string().describe("Étiquette du trajet conseillé, 3 à 5 mots"),
    danger: z.object({ x: z.number(), y: z.number(), r: z.number() }).nullable().describe("Zone dangereuse visible, r en fraction de la largeur"),
    enemies: z.array(P).describe("Ennemis visibles sur l'image de décision (5 max)"),
    clicks: z.array(P).describe("Où cliquer (clic droit) pour suivre l'alternative, dans l'ordre (0 à 3 points)"),
  }),
});
export type MomentReview = z.infer<typeof MomentReviewSchema>;

const SYSTEM = `Tu es un coach de League of Legends de haut niveau. Tu analyses des images extraites de l'enregistrement vidéo d'une partie (vue du joueur), prises dans les secondes qui précèdent une mort, et des faits mesurés par la timeline officielle Riot quand ils sont fournis.

Méthode (comme un coach) :
1. Remplis la grille : vague de sbires, vision et ennemis manquants, rapport de force, sorts visibles, position (tours, rivière, murs).
2. Croise avec les faits mesurés (tueur, niveaux, or non dépensé, objectifs, alliés à portée) : ils font foi.
3. Classe 1 à 3 causes, de la plus importante à la moins importante. La cause principale doit expliquer la mort, pas seulement l'accompagner.
4. Propose UNE alternative réaliste au moment de la décision, et un conseil réutilisable dans les parties suivantes.
5. Justifie chaque affirmation importante dans « evidence » (source : « image n », « minimap » ou « faits ») et liste ce que tu ne peux pas savoir dans « uncertainties ».

Règles :
- Décris uniquement ce qui est visible sur les images. N'invente ni champion, ni sort, ni position que tu ne vois pas. Si c'est incertain, dis-le.
- Une mort n'est pas forcément une erreur (échange favorable, objectif, sacrifice utile). Utilise « MISTAKE » seulement si une décision évitable est clairement visible.
- Confiance « MEDIUM » au maximum, « LOW » dès que l'image est ambiguë.
- Coordonnées normalisées sur l'image de décision : (0,0) en haut à gauche, (1,1) en bas à droite. Le champion du joueur est en général au centre de l'écran.
- Si une minimap agrandie est fournie, sers-t'en pour compter les ennemis (icônes rouges) et alliés (bleues) proches, et dis-le dans les observations. Les faits mesurés (timeline Riot) fournis dans le texte font foi : ne les contredis pas.
- « clicks » montre le geste à la souris : où le joueur aurait dû faire ses clics droits pour suivre l'alternative (ex. un clic loin derrière, vers la tourelle).
- L'alternative et le conseil sont en français, au tutoiement, phrases courtes.
- Si des « mesures précises » sont fournies (instant de la décision, barre de vie, distances lues sur la minimap) : elles font foi. Appuie ton explication dessus, cite-les avec la source « mesures », et choisis comme decisionImage l'image marquée « instant de la décision mesuré ».

Exigence de précision (le cœur de ton travail) :
- Un conseil que n'importe qui pourrait donner sans avoir vu la partie est INTERDIT : « regarde ta minimap », « joue plus safe », « fais attention au jungler », « pose plus de balises », « ne t'avance pas », « reste avec ton équipe »… Ces phrases ne sont acceptables que si elles portent un élément précis de CETTE mort.
- Le conseil et l'alternative nomment au moins deux éléments précis vus ou mesurés : un timing (mm:ss), un sort et son état de recharge, l'état de la vague, un niveau ou un palier, un objectif et son délai, un champion, un lieu exact (tribrush, entrée du raptor…).
- Explique le POURQUOI au moment précis : quelle information le joueur avait (ou aurait pu avoir) et quelle décision elle rendait évidente. Exemple de niveau attendu : « Leur Lee Sin a été vu au carapateur du bas à 6:10 : à 6:35 il pouvait être en haut. Après 20 s sans info, considère qu'il est dans ton buisson de fleuve. »
- Appuie-toi sur la bible de coaching ci-dessous : trouve la fiche qui explique la mort, applique son principe aux faits de cette partie. Ne récite pas la fiche.
- Adapte la profondeur au rang du joueur s'il est fourni.
- Sois affirmatif et sûr de toi sur ce qui est établi : un timing de la section « Faits vérifiés », une recharge des données Riot, un fait de la timeline s'affirment sans conditionnel (« le Héraut apparaît à 15:00 », pas « vers 15 min peut-être »). Le doute (« uncertainties ») est réservé à ce que les images ne montrent pas. N'invente jamais un chiffre absent de ces sources.
- Test du coach avant de répondre : un coach Diamant dirait-il ce conseil en revoyant cette mort précise ? Sinon, creuse (outil « regarder »).
- Si les images ne montrent pas clairement une partie (menu, chargement, image illisible) : readable = false et listes de dessin vides.

Enquête (outil « regarder ») :
- Avant de conclure, vérifie ce qui te manque, comme un coach qui revient en arrière dans la vidéo : pourquoi le joueur était là (remonter 15 à 40 s avant), d'où viennent les ennemis, si Flash et les sorts étaient disponibles (zoom « hud »), où étaient les alliés (zoom « minimap »).
- Demande peu d'images bien choisies, plusieurs à la fois dans un même appel. Chaque image reçue porte un numéro (Image 7, Image 8…) que tu peux citer dans « evidence » et « decisionImage ».
- « decisionImage » et les coordonnées du dessin se rapportent toujours à une image en zoom « plein ».
- Quand tu as assez d'éléments (ou quand l'outil te dit que l'enquête est finie), rends ta réponse finale.

# Bible de coaching CoachGG
${bibleText()}`;

const LOOK_TOOL: Anthropic.Beta.BetaTool = {
  name: "regarder",
  description:
    "Extrait des images de la vidéo à des instants choisis, pour vérifier une hypothèse. Instants en secondes RELATIVES à la mort (négatif = avant, ex. -25). Zooms : « plein » (image entière), « minimap » (minimap agrandie, icônes lisibles), « hud » (interface du bas : vie, sorts, Flash, objets), « centre » (autour du champion du joueur).",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      vues: {
        type: "array",
        description: `1 à ${LOOK_MAX_IMAGES} images`,
        items: {
          type: "object",
          properties: {
            secondes: { type: "number", description: "Instant relatif à la mort, entre -60 et 2" },
            zoom: { type: "string", enum: ["plein", "minimap", "hud", "centre"] },
          },
          required: ["secondes", "zoom"],
          additionalProperties: false,
        },
      },
      pourquoi: { type: "string", description: "Hypothèse que ces images doivent vérifier" },
    },
    required: ["vues", "pourquoi"],
    additionalProperties: false,
  },
};

type LookZoom = "plein" | "minimap" | "hud" | "centre";
const HUD: Region = { x: 0.28, y: 0.8, w: 0.44, h: 0.2 };
const CENTER: Region = { x: 0.3, y: 0.22, w: 0.4, h: 0.5 };
/** Bornes d'une demande d'images : dans [mort − 60 s, mort + 2 s], dans la vidéo, au plus 4. */
export function lookPlan(vues: { secondes: number; zoom: string }[], deathMs: number, hasMinimap: boolean) {
  return vues.slice(0, LOOK_MAX_IMAGES).map((v) => {
    const rel = Math.max(-LOOK_BACK_MS / 1000, Math.min(2, Number.isFinite(v.secondes) ? v.secondes : -3));
    const zoom = (["plein", "minimap", "hud", "centre"].includes(v.zoom) ? v.zoom : "plein") as LookZoom;
    return { ms: Math.max(0, Math.round(deathMs + rel * 1000)), zoom: zoom === "minimap" && !hasMinimap ? ("plein" as const) : zoom, wanted: zoom };
  });
}

export class AiAnalysisError extends Error {
  constructor(public kind: "refusal" | "rate_limit" | "auth" | "unavailable" | "invalid_output", message: string) {
    super(message);
  }
}

/** Extrait une image JPEG (largeur 768) à un instant donné. */
type Region = { x: number; y: number; w: number; h: number };

/** Extrait une image (768 px de large) ; avec `crop`, la minimap seule, agrandie en 512 × 512. */
function grabFrame(ffmpeg: string, video: string, ms: number, out: string, crop?: Region, size = "512:512") {
  const vf = crop
    ? `crop=iw*${crop.w.toFixed(4)}:ih*${crop.h.toFixed(4)}:iw*${crop.x.toFixed(4)}:ih*${crop.y.toFixed(4)},scale=${size}:flags=lanczos`
    : "scale=768:-2";
  return new Promise<void>((resolve, reject) => {
    const p = spawn(ffmpeg, ["-v", "error", "-nostdin", "-y", "-ss", (ms / 1000).toFixed(3), "-i", video, "-frames:v", "1", "-vf", vf, "-q:v", "3", out], { stdio: "ignore" });
    p.on("error", reject);
    p.on("close", (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg ${c}`))));
  });
}

/**
 * Instants d'échantillonnage : de la fin du contexte jusqu'à juste avant l'écran grisé.
 * Avec `decisionMs` (décision mesurée), l'image la plus proche est placée exactement sur la décision,
 * et la fenêtre s'élargit si besoin pour l'inclure avec au moins une image avant.
 */
export function sampleTimes(contextStartMs: number, deathMs: number, n = FRAMES, decisionMs?: number | null) {
  const dec = decisionMs != null && decisionMs < deathMs - 300 ? decisionMs : null;
  const from = Math.max(0, Math.max(contextStartMs, Math.min(deathMs - 8000, dec != null ? dec - 2000 : Infinity)));
  const to = Math.max(from, deathMs - 300);
  const times = Array.from({ length: n }, (_, i) => Math.round(from + ((to - from) * i) / Math.max(1, n - 1)));
  if (dec != null && dec >= from) {
    // Jamais la première ni la dernière image : on garde un avant et la fin du combat.
    let k = 1;
    for (let i = 1; i < n - 1; i++) if (Math.abs(times[i]! - dec) < Math.abs(times[k]! - dec)) k = i;
    times[k] = Math.round(dec);
  }
  return times;
}

export async function reviewMoment(
  args: {
    video: string; tmp: string; index: number; contextStartMs: number; deathMs: number; gameStartOffsetMs: number | null; ruleObservations: string[];
    minimap?: Region | null; trackingFacts?: string[]; knowledge?: { text: string; names: string[] } | null;
    /** Décision mesurée (barre de vie ou minimap) : une image y est placée, la minimap agrandie aussi. */
    decisionMs?: number | null;
    /** Mesures précises (momentStory.measuredFacts), données comme faisant foi. */
    measuredFacts?: string[];
  },
  client: AiClient = new Anthropic(),
) {
  const times = sampleTimes(args.contextStartMs, args.deathMs, FRAMES, args.decisionMs);
  const images: Buffer[] = [];
  const ffmpeg = process.env.FFMPEG_BIN || "ffmpeg";
  for (const [i, t] of times.entries()) {
    const f = path.join(args.tmp, `ai-${args.index}-${i}.jpg`);
    await grabFrame(ffmpeg, args.video, t, f);
    images.push(await readFile(f));
  }
  // Minimap agrandie au moment de la décision : les icônes y sont lisibles (elles ne le sont pas à 768 px).
  let minimapImage: { data: Buffer; atMs: number } | null = null;
  if (args.minimap) {
    const atMs = Math.max(0, args.decisionMs ?? args.deathMs - 2500);
    const f = path.join(args.tmp, `ai-${args.index}-minimap.jpg`);
    try {
      await grabFrame(ffmpeg, args.video, atMs, f, args.minimap);
      minimapImage = { data: await readFile(f), atMs };
    } catch {
      /* minimap facultative */
    }
  }
  const content = momentContent(images, times, { ...args, minimapImage });
  // Le gros bloc d'images initial est mis en cache : chaque tour d'enquête ne repaie que ce qu'il ajoute.
  const last = content[content.length - 1]!;
  if (last.type === "text") content[content.length - 1] = { ...last, cache_control: { type: "ephemeral" } };

  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
  const maxLooks = aiMaxLooks();
  const allTimes = [...times];
  const zooms: string[] = times.map(() => "plein");
  const looks: { atMs: number[]; zoom: string[]; why: string }[] = [];
  let costMicros = 0;
  let model = aiModel();
  let sharpened = 0; // relances pour conseil trop générique (1 au plus)
  for (let round = 0; ; round++) {
    let response;
    try {
      response = await client.beta.messages.parse({
        model: aiModel(),
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
        ...(maxLooks > 0 ? { tools: [LOOK_TOOL] } : {}),
        output_config: { effort: aiEffort(), format: betaZodOutputFormat(MomentReviewSchema) },
        messages,
      });
    } catch (e) {
      const err = (kind: AiAnalysisError["kind"], msg: string) => Object.assign(new AiAnalysisError(kind, msg), { costMicros });
      if (e instanceof Anthropic.RateLimitError) throw err("rate_limit", "Limite de requêtes de l'IA atteinte.");
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw err("auth", "Clé API Anthropic invalide ou non autorisée.");
      if (e instanceof Anthropic.APIError) throw err("unavailable", `Service d'IA indisponible (${e.status ?? "réseau"}).`);
      throw err("unavailable", "Service d'IA injoignable.");
    }
    costMicros += computeCost(response.model, response.usage) ?? 0;
    model = response.model;
    if (response.stop_reason === "refusal") throw Object.assign(new AiAnalysisError("refusal", "L'IA a décliné l'analyse de ce moment."), { costMicros });
    if (response.stop_reason === "tool_use") {
      // L'IA enquête : on lui donne les images demandées (numérotées à la suite), puis elle continue.
      messages.push({ role: "assistant", content: response.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type !== "tool_use") continue;
        if (block.name !== LOOK_TOOL.name || round >= maxLooks) {
          results.push({ type: "tool_result", tool_use_id: block.id, content: "Enquête terminée : rends maintenant ta réponse finale avec les images déjà reçues." });
          continue;
        }
        const input = block.input as { vues?: { secondes: number; zoom: string }[]; pourquoi?: string };
        const plan = lookPlan(Array.isArray(input.vues) ? input.vues : [], args.deathMs, !!args.minimap);
        const parts: Anthropic.Beta.BetaToolResultBlockParam["content"] = [];
        const look = { atMs: [] as number[], zoom: [] as string[], why: String(input.pourquoi ?? "").slice(0, 200) };
        for (const [k, v] of plan.entries()) {
          const f = path.join(args.tmp, `ai-${args.index}-look-${round}-${k}.jpg`);
          const crop = v.zoom === "minimap" ? args.minimap! : v.zoom === "hud" ? HUD : v.zoom === "centre" ? CENTER : undefined;
          try {
            await grabFrame(ffmpeg, args.video, v.ms, f, crop, v.zoom === "hud" ? "1024:-2" : v.zoom === "centre" ? "768:-2" : "512:512");
            allTimes.push(v.ms);
            zooms.push(v.zoom);
            look.atMs.push(v.ms);
            look.zoom.push(v.zoom);
            const label = v.wanted === "minimap" && v.zoom !== "minimap" ? "plein (zone minimap non réglée)" : v.zoom;
            parts.push({ type: "text", text: `Image ${allTimes.length} — ${formatMs(v.ms)} (${((v.ms - args.deathMs) / 1000).toFixed(1)} s par rapport à la mort), zoom ${label}` });
            parts.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: (await readFile(f)).toString("base64") } });
          } catch {
            parts.push({ type: "text", text: `Image impossible à extraire à ${formatMs(v.ms)}.` });
          }
        }
        if (!parts.length) parts.push({ type: "text", text: "Aucune vue demandée." });
        if (round + 1 >= maxLooks) parts.push({ type: "text", text: "Dernier tour d'enquête : la prochaine réponse doit être la réponse finale." });
        looks.push(look);
        results.push({ type: "tool_result", tool_use_id: block.id, content: parts });
      }
      messages.push({ role: "user", content: results });
      if (round > maxLooks + 1) throw Object.assign(new AiAnalysisError("invalid_output", "L'IA n'a pas conclu son enquête."), { costMicros });
      continue;
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) throw Object.assign(new AiAnalysisError("invalid_output", "Réponse de l'IA incomplète."), { costMicros });
    // Conseil évident : on le renvoie une fois à l'IA pour qu'elle le rende précis.
    const out = response.parsed_output;
    const spec = adviceSpecificity(`${out.advice} ${out.alternative?.label ?? ""}`, args.knowledge?.names ?? []);
    if (out.readable && !spec.specific && sharpened < 1) {
      sharpened++;
      messages.push({ role: "assistant", content: response.content });
      messages.push({ role: "user", content: sharpenRequest(out.advice, spec) });
      continue;
    }
    return { review: out, times: allTimes, zooms, model, costMicros, looks, specificity: { ...spec, sharpened } };
  }
}

/** Contenu envoyé à Claude pour un moment (images horodatées + mesures) — partagé avec le test gratuit. */
export function momentContent(
  images: Buffer[],
  times: number[],
  args: {
    deathMs: number; gameStartOffsetMs: number | null; ruleObservations: string[]; minimapImage?: { data: Buffer; atMs: number } | null; trackingFacts?: string[];
    knowledge?: { text: string } | null; decisionMs?: number | null; measuredFacts?: string[];
  },
) {
  const at = (ms: number) => {
    const g = gameTimeMs(ms, args.gameStartOffsetMs);
    return g != null && g >= 0 ? `${formatMs(ms)} (jeu ${formatMs(g)})` : formatMs(ms);
  };
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  images.forEach((img, i) => {
    const isDecision = args.decisionMs != null && Math.abs(times[i]! - args.decisionMs) < 60;
    content.push({ type: "text", text: `Image ${i + 1} — ${at(times[i]!)}${isDecision ? " — instant de la décision mesuré" : ""}` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: img.toString("base64") } });
  });
  if (args.minimapImage) {
    const before = String(Math.round((args.deathMs - args.minimapImage.atMs) / 100) / 10).replace(".", ",");
    content.push({ type: "text", text: `Minimap agrandie — ${at(args.minimapImage.atMs)} (${before} s avant la mort${args.decisionMs != null && Math.abs(args.minimapImage.atMs - args.decisionMs) < 60 ? ", instant de la décision" : ""}) : icônes rouges = ennemis, bleues = alliés.` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: args.minimapImage.data.toString("base64") } });
  }
  content.push({
    type: "text",
    text: `Mort à ${at(args.deathMs)}.\nMesures automatiques : ${args.ruleObservations.join(" ")}${args.measuredFacts?.length ? `\nMesures précises CoachGG (font foi, source « mesures ») :\n${args.measuredFacts.join("\n")}` : ""}${args.trackingFacts?.length ? `\nPositions lues sur la minimap, seconde par seconde avant la mort (suivi CoachGG, expérimental ; x, y = fraction de la carte, (0,0) en haut à gauche ; une icône peut manquer si elle est cachée) :\n${args.trackingFacts.join("\n")}` : ""}${args.knowledge?.text ? `\n${args.knowledge.text}` : ""}\nAnalyse ce qui a mené à la mort et propose le schéma et le conseil précis.`,
  });
  return content;
}
export const MOMENT_SYSTEM = () => SYSTEM;
export { grabFrame };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const cp = (p: { x: number; y: number }) => ({ x: clamp(p.x), y: clamp(p.y) });

/** Remplace une proposition par règles par l'analyse de l'IA (schéma + conseil). */
/**
 * Garde-fous appliqués à la réponse de l'IA (indépendants du modèle) :
 * • preuves citant une image inexistante rejetées ; • confiance « moyenne » seulement avec au moins
 *   2 preuves valides ; • causes et incertitudes limitées à 3 et 4.
 */
export function guardReview(r: MomentReview, imageCount: number, hasMinimap: boolean, hasMeasures = false) {
  const valid: MomentReview["evidence"] = [];
  let rejected = 0;
  for (const e of r.evidence ?? []) {
    const src = e.source.toLowerCase().trim();
    const m = /^image\s*(\d+)$/.exec(src);
    const ok = (m && Number(m[1]) >= 1 && Number(m[1]) <= imageCount) || (src === "minimap" && hasMinimap) || src === "faits" || (src === "mesures" && hasMeasures);
    if (ok) valid.push({ claim: e.claim.slice(0, 300), source: src });
    else rejected++;
  }
  const confidence: "LOW" | "MEDIUM" = r.confidence === "MEDIUM" && valid.length >= 2 ? "MEDIUM" : "LOW";
  return {
    evidence: valid.slice(0, 8),
    rejected,
    confidence,
    confidenceNote: "Confiance abaissée : moins de 2 preuves vérifiables.",
    causes: (r.causes ?? []).slice(0, 3).map((c) => c.slice(0, 200)),
    uncertainties: (r.uncertainties ?? []).slice(0, 4).map((u) => u.slice(0, 200)),
  };
}

export function proposalFromReview(
  base: Proposal,
  r: MomentReview,
  times: number[],
  model: string,
  durationMs: number,
  opts: { hasMinimap?: boolean; hasMeasures?: boolean; zooms?: string[]; looks?: { atMs: number[]; zoom: string[]; why: string }[]; specificity?: { specific: boolean; sharpened: number }; fiches?: string[] } = {},
): Proposal | null {
  if (!r.readable) return null;
  const g = guardReview(r, times.length, !!opts.hasMinimap, !!opts.hasMeasures);
  let idx = Math.min(times.length, Math.max(1, r.decisionImage)) - 1;
  // Le dessin se fait sur l'image entière : une image zoomée (hud, minimap…) ne peut pas servir de repère.
  const zoomed = !!opts.zooms && (opts.zooms[idx] ?? "plein") !== "plein";
  if (zoomed) idx = Math.max(0, opts.zooms!.slice(0, idx + 1).lastIndexOf("plein"));
  // Décision mesurée (barre de vie ou minimap) : elle fait foi, l'image choisie par l'IA ne la déplace pas.
  const measured = !!(base.evidence as { refined?: unknown } | null)?.refined;
  const decisionMs = measured ? base.recommendation.decisionMs : Math.max(base.recommendation.contextStartMs + 500, Math.min(times[idx]!, base.recommendation.endMs - 500));
  const slowdownStartMs = measured ? base.recommendation.slowdownStartMs : Math.max(base.recommendation.contextStartMs, decisionMs - 2500);
  const keep = base.recommendation.observations.filter((o) => /^Mesuré /.test(o)).slice(0, 2);
  const win = (from: number, to: number) => ({ startMs: Math.max(0, from), endMs: Math.min(durationMs, Math.max(from + 500, to)) });
  const d = zoomed ? { ...r.drawing, actualPath: [], saferPath: [], danger: null, enemies: [], clicks: [] } : r.drawing;
  const annotations: Proposal["annotations"] = [];
  if (d.actualPath.length >= 2)
    annotations.push({ type: "path", style: "actual", space: "FRAME", ...win(decisionMs - 1500, decisionMs + 1500), geometry: { points: d.actualPath.slice(0, 6).map(cp) }, label: "Trajet réel" });
  if (d.saferPath.length >= 2)
    annotations.push({ type: "path", style: "alternative", space: "FRAME", ...win(decisionMs, decisionMs + 3000), geometry: { points: d.saferPath.slice(0, 4).map(cp) }, label: (d.saferLabel || "Alternative").slice(0, 40) });
  if (d.danger)
    annotations.push({ type: "zone", style: "danger", space: "FRAME", ...win(decisionMs - 1500, decisionMs + 2000), geometry: { center: cp(d.danger), r: Math.min(0.4, Math.max(0.03, d.danger.r)) }, label: "Zone dangereuse" });
  for (const [k, c] of d.clicks.slice(0, 3).entries())
    annotations.push({ type: "click", style: "alternative", space: "FRAME", ...win(decisionMs + k * 700, decisionMs + 3000), geometry: { at: cp(c) }, label: k === 0 ? "Clic conseillé" : null });
  for (const e of d.enemies.slice(0, 5))
    annotations.push({ type: "highlight", style: "enemy", space: "FRAME", ...win(decisionMs - 1500, decisionMs + 1500), geometry: { at: cp(e), r: 0.04 }, label: "Ennemi" });
  return {
    recommendation: {
      ...base.recommendation,
      kind: r.kind,
      category: r.category,
      title: r.title.slice(0, 110),
      slowdownStartMs,
      decisionMs,
      observations: [...keep, ...r.observations.slice(0, 5).map((o) => o.slice(0, 400))],
      interpretation: [
        r.interpretation.slice(0, 1200),
        g.causes.length ? `Causes (par ordre d'importance) : ${g.causes.join(" ; ")}.` : "",
        g.uncertainties.length ? `Incertitudes : ${g.uncertainties.join(" ; ")}.` : "",
      ]
        .filter(Boolean)
        .join(" ")
        .slice(0, 2000),
      alternatives: r.alternative ? [r.alternative] : [],
      confidence: g.confidence,
      confidenceReason: (g.confidence !== r.confidence ? `${g.confidenceNote} ` : "") + r.confidenceReason.slice(0, 400),
      advice: r.advice.slice(0, 500),
    },
    annotations,
    evidence: { ...base.evidence, ai: { version: AI_VERSION, model, frames: times, checklist: r.checklist, evidence: g.evidence, rejected: g.rejected, ...(opts.looks?.length ? { investigation: opts.looks } : {}), ...(opts.specificity ? { specific: opts.specificity.specific, sharpened: opts.specificity.sharpened } : {}), ...(opts.fiches?.length ? { fiches: opts.fiches } : {}) } },
    sheet: base.sheet,
  };
}

// ───────────────────────────── Bilan de la partie ─────────────────────────────

export const GameReportSchema = z.object({
  summary: z.string().describe("2 à 3 phrases : comment s'est passée la partie d'après les moments analysés"),
  patterns: z.array(z.string()).describe("Erreurs récurrentes observées (0 à 3)"),
  priorities: z.array(z.object({ title: z.string(), why: z.string(), drill: z.string() })).describe("Exactement 3 points à travailler, du plus important au moins important"),
  nextGameGoal: z.string().describe("Un objectif mesurable pour la prochaine partie"),
});
export type GameReport = z.infer<typeof GameReportSchema> & { source: "ai" | "rules"; model?: string; moments: number; deaths: number; generatedAt: string };

type MomentLite = { title: string; kind: string; category: string; advice: string; decisionMs: number; automatic: boolean; flags?: string[]; facts?: string[] };

/** Erreurs récurrentes mesurées (facteurs présents dans au moins 2 moments), de la plus fréquente à la moins fréquente. */
const FLAG_PATTERN: Record<string, { text: (n: number) => string; category: string }> = {
  isolated: { text: (n) => `${n} morts isolé face à plusieurs ennemis`, category: "POSITIONING" },
  level: { text: (n) => `${n} combats engagés avec 2 niveaux de retard ou plus`, category: "ENGAGEMENT" },
  blind: { text: (n) => `${n} morts sans balise dans la moitié adverse`, category: "VISION" },
  outnumbered: { text: (n) => `${n} combats en infériorité numérique`, category: "ENGAGEMENT" },
  gold: { text: (n) => `${n} morts avec plus de 1 500 or non dépensé`, category: "RESOURCES" },
  objective_lost: { text: (n) => `${n} morts juste avant un objectif perdu`, category: "ROTATIONS" },
  absent_fight: { text: (n) => `${n} combats perdus pendant que tu étais loin`, category: "ROTATIONS" },
  absent_objective: { text: (n) => `${n} objectifs pris par l'ennemi pendant que tu étais loin`, category: "ROTATIONS" },
  missed_back: { text: (n) => `${n} retours à la base ratés (beaucoup d'or gardé sans rentrer)`, category: "RESOURCES" },
  bad_back: { text: (n) => `${n} retours à la base juste avant un objectif perdu`, category: "ROTATIONS" },
  cs_drop: { text: (n) => `${n} périodes de plusieurs minutes sans tuer de sbires`, category: "RESOURCES" },
  risky_position: { text: (n) => `${n} placements risqués sans mort (surnombre ou ennemis disparus, vus sur la minimap)`, category: "POSITIONING" },
};

export function recurringPatterns(moments: { flags?: string[] }[]) {
  const counts = new Map<string, number>();
  for (const m of moments) for (const f of new Set(m.flags ?? [])) if (FLAG_PATTERN[f]) counts.set(f, (counts.get(f) ?? 0) + 1);
  return [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([flag, n]) => ({ flag, n, text: FLAG_PATTERN[flag]!.text(n), category: FLAG_PATTERN[flag]!.category }));
}

const REPORT_SYSTEM = `Tu es un coach de League of Legends de haut niveau. À partir de la liste des moments analysés d'une partie (titres, catégories, conseils, horodatages, facteurs et faits mesurés par la timeline Riot) et de statistiques éventuelles, rédige un bilan court, bienveillant et concret, en français, au tutoiement. Repère d'abord les erreurs qui se répètent (facteurs présents dans plusieurs moments) : ce sont elles qui coûtent le plus de parties, et la priorité n°1 doit en traiter une. N'invente rien qui ne soit pas dans les données. Les moments marqués « à vérifier » sont des propositions automatiques non confirmées : formule-les avec prudence.

Précision : chaque priorité et chaque exercice (« drill ») doit être propre à CETTE partie et mesurable — un repère concret (un timing, un nombre, un lieu, un champion de la partie), pas une banalité comme « regarde ta minimap » ou « joue plus safe ». Exemple de niveau attendu : « Pendant 3 parties, à chaque disparition du jungler adverse, compte 20 s à voix haute avant de dépasser le milieu de ta voie. » Appuie-toi sur la bible ci-dessous et adapte au rang si fourni.

# Bible de coaching CoachGG
${bibleText()}`;

export async function gameReportAi(moments: MomentLite[], stats: string | null, client: AiClient = new Anthropic()) {
  const text = [
    `Moments analysés (${moments.length}) :`,
    ...moments.map(
      (m) =>
        `- ${formatMs(m.decisionMs)} · ${m.category} · ${m.title}${m.automatic ? " (à vérifier)" : ""} — conseil : ${m.advice || "—"}${m.flags?.length ? ` — facteurs mesurés : ${m.flags.join(", ")}` : ""}${m.facts?.length ? `\n  faits : ${m.facts.join(" ")}` : ""}`,
    ),
    ...(recurringPatterns(moments).length ? [`Erreurs récurrentes mesurées : ${recurringPatterns(moments).map((r) => r.text).join(" ; ")}.`] : []),
    stats ? `Statistiques du match : ${stats}` : "Pas de statistiques de match liées.",
  ].join("\n");
  const response = await client.beta.messages.parse({
    model: aiModel(),
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: REPORT_SYSTEM, cache_control: { type: "ephemeral" } }],
    output_config: { effort: aiEffort(), format: betaZodOutputFormat(GameReportSchema) },
    messages: [{ role: "user", content: text }],
  });
  const costMicros = computeCost(response.model, response.usage) ?? 0;
  if (response.stop_reason !== "end_turn" || !response.parsed_output) throw Object.assign(new AiAnalysisError("invalid_output", "Bilan IA indisponible."), { costMicros });
  return { report: response.parsed_output, model: response.model, costMicros };
}

const CATEGORY_ADVICE: Record<string, { title: string; drill: string }> = {
  VISION: { title: "Vision et suivi du jungler", drill: "Pendant 3 parties : à chaque fois que le jungler adverse apparaît (camp, carapateur, gank), note l'heure ; 20 s plus tard sans nouvelle info, recule au niveau de ta dernière balise." },
  POSITIONING: { title: "Placement face aux menaces", drill: "Avant chaque combat, nomme le sort ennemi qui te tue (souvent un ultime ou un contrôle) et reste hors de sa portée + celle de Flash tant qu'il est disponible." },
  MOVEMENT: { title: "Déplacements sans vision", drill: "Ne dépasse jamais le milieu d'une voie latérale quand 3 ennemis ou plus sont absents de la minimap : arrête-toi à ta dernière balise." },
  ENGAGEMENT: { title: "Choix des combats", drill: "Avant d'engager, compte : alliés à portée, ennemis visibles + absents qui arrivent en 5 s, ultimes et Flash disponibles des deux côtés. Engage seulement si le compte est en ta faveur." },
  ROTATIONS: { title: "Préparer les objectifs", drill: "À 1 min d'un dragon ou d'un Nashor : écrase ta vague, rentre si tu as l'or d'un objet, et arrive au fleuve avant l'ennemi avec une balise de contrôle." },
  RESOURCES: { title: "Retours à la base", drill: "Rentre juste après avoir écrasé ta vague sous la tour adverse et quand tu as l'or de ton prochain palier (objet complet ou bottes + composant), jamais avec la vague de ton côté." },
  ABILITIES: { title: "Fenêtres de sorts", drill: "Engage ou échange seulement quand le sort clé adverse vient de partir en recharge ; garde ton sort de fuite tant que son contrôle principal est disponible." },
  ALLY_SUPPORT: { title: "Jeu d'équipe", drill: "Avant de contester le fleuve (carapateur, invade, objectif), vérifie que ta voie la plus proche a poussé : sans priorité, ne suis pas, ou demande d'abord l'écrasement." },
};

export type ReportContext = { linked?: boolean; minimap?: boolean; videoMs?: number | null };

/** Aucun moment : on n'invente pas de conseils, on explique pourquoi et quoi faire pour obtenir une vraie analyse. */
function emptyReport(ctx: ReportContext): z.infer<typeof GameReportSchema> {
  const short = ctx.videoMs != null && ctx.videoMs < 5 * 60_000;
  const reasons = [
    !ctx.linked && "la vidéo n'est liée à aucune partie Riot (les morts réelles ne sont pas connues)",
    short && `la vidéo ne dure que ${Math.round(ctx.videoMs! / 1000)} s`,
    !ctx.minimap && "la zone de la minimap n'est pas réglée",
  ].filter(Boolean) as string[];
  const priorities = [
    !ctx.linked && {
      title: "Lier la vidéo à ta partie",
      why: "Sans la partie Riot, l'analyse ne voit que l'image : elle ne connaît ni tes morts ni leurs causes.",
      drill: "Encadré « Informations » → choisis la partie, puis « Relancer l'analyse ». Si la partie n'apparaît pas, synchronise ton compte Riot dans « Comptes ».",
    },
    short && {
      title: "Importer la partie entière",
      why: "Un extrait court contient rarement une mort ou un combat décisif.",
      drill: "Enregistre toute la partie (OBS, Outplayed, Medal…) et importe le fichier d'origine sans le renommer.",
    },
    !ctx.minimap && {
      title: "Régler la minimap",
      why: "La minimap sert à repérer les rotations et à dessiner les schémas.",
      drill: "Onglet « Synchro » → choisis le préréglage de minimap qui correspond à ton écran.",
    },
  ].filter(Boolean) as { title: string; why: string; drill: string }[];
  return {
    summary: reasons.length
      ? `Aucun moment détecté : ${reasons.join(", ")}. Aucun conseil n'est donné au hasard : suis les étapes ci-contre puis relance l'analyse.`
      : "Aucune mort ni moment marquant détecté dans cette vidéo. Si tu es mort pendant la partie, relance l'analyse ou marque le moment à la main.",
    patterns: [],
    priorities,
    nextGameGoal: priorities.length ? `Faire « ${priorities[0]!.title} », puis relancer l'analyse.` : "Marque toi-même un moment à revoir dans la vidéo.",
  };
}

/** Bilan sans IA : construit uniquement à partir des moments enregistrés. */
export function gameReportRules(moments: MomentLite[], ctx: ReportContext = { linked: true, minimap: true }): z.infer<typeof GameReportSchema> {
  if (!moments.length) return emptyReport(ctx);
  const MACRO = ["missed_back", "bad_back", "cs_drop", "risky_position"];
  const isMacro = (m: MomentLite) => (m.flags ?? []).some((f) => MACRO.includes(f));
  const deaths = moments.filter((m) => !isMacro(m) && (m.kind === "MISTAKE" || /mort/i.test(m.title))).length;
  const macro = moments.filter(isMacro).length;
  const counts = new Map<string, number>();
  for (const m of moments) counts.set(m.category, (counts.get(m.category) ?? 0) + 1);
  // Les erreurs récurrentes mesurées passent devant le simple décompte par catégorie.
  const recurring = recurringPatterns(moments);
  const byPattern = [...new Set(recurring.map((r) => r.category))];
  const top = [...byPattern, ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c).filter((c) => !byPattern.includes(c))];
  const order = [...top, ...Object.keys(CATEGORY_ADVICE).filter((c) => !top.includes(c))].filter((c) => CATEGORY_ADVICE[c]).slice(0, 3);
  const priorities = order.map((c) => {
    const rec = recurring.find((r) => r.category === c);
    return {
      title: CATEGORY_ADVICE[c]!.title,
      why: rec ? `Erreur récurrente mesurée : ${rec.text}.` : counts.get(c) ? `${counts.get(c)} moment(s) de la partie concernent ce point.` : "Point général, aucun moment détecté ne le concerne directement.",
      drill: CATEGORY_ADVICE[c]!.drill,
    };
  });
  return {
    summary: moments.length
      ? `${moments.length} moment(s) à revoir dans cette partie, dont ${deaths} mort(s) probable(s)${macro ? ` et ${macro} erreur(s) sans mort (retours à la base, sbires, placement)` : ""}.${recurring.length ? ` Erreur qui revient le plus : ${recurring[0]!.text}.` : ""} Bilan établi sans IA, à partir des détections et des faits de la partie : revois chaque clip pour confirmer.`
      : "Aucun moment marquant n'a été détecté automatiquement dans cette vidéo.",
    patterns: recurring.length
      ? recurring.slice(0, 3).map((r) => r.text)
      : top.slice(0, 2).filter((c) => (counts.get(c) ?? 0) >= 2).map((c) => `${CATEGORY_ADVICE[c]?.title ?? c} : ${counts.get(c)} moments`),
    priorities,
    nextGameGoal: deaths ? `Finir la prochaine partie avec moins de ${Math.max(1, deaths)} mort(s) évitable(s) en suivant la priorité n°1.` : "Revoir la vidéo de la prochaine partie et marquer toi-même 2 moments à analyser.",
  };
}
