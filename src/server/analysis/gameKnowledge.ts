// Savoir de jeu fourni à Liamsi pour une mort : contexte du joueur (champion, rôle, rang, phase), fiches de la
// bible à vérifier en priorité, et fiches des champions concernés (sorts, temps de recharge et conseils
// officiels de Riot, via Data Dragon). Tout est facultatif : une donnée manquante est simplement omise.
import { RANK_GUIDANCE, phaseOf, rankBand, selectFiches, type Role } from "@/lib/coaching/bible";
import { choosePlays } from "@/lib/coaching/plays";
import type { LaneAverage, LaneSnapshot } from "@/lib/riot/proStats";
import { ddChampionDetail, ddChampions, ddSummonerCooldowns, type DdChampionDetail } from "../riot/ddragon";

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

/** Recharges officielles des sorts d'invocateur (patch actuel), ex. « Flash 300 s ». */
export async function summonerLine(): Promise<string | null> {
  try {
    const { version, spells } = await ddSummonerCooldowns();
    const list = spells.filter((s) => s.cooldown && s.cooldown !== "0").map((s) => `${s.name} ${s.cooldown} s`);
    return list.length ? `Sorts d'invocateur (données Riot, patch ${version}) : ${list.join(", ")}.` : null;
  } catch {
    return null;
  }
}

export type PlayerContext = { champion: string | null; role: Role | null; tier: string | null; division?: string | null };
/** Ta partie, par minute (statistiques Riot du match lié). */
export type MyStats = { csPerMin: number | null; goldPerMin: number | null; visionPerMin: number | null; deaths: number | null };
type Bench = { games: number; csSum: number; goldSum: number; visionSum: number; deathsSum: number; scope?: string } | null;
export type BenchLookup = (o: { role: string; championId: number | null; tier: string }) => Promise<Bench>;

/** Repères MESURÉS sur les parties classées collectées par CoachGG (table MetaBenchmark), par rang et par rôle. */
const defaultBench: BenchLookup = async (o) => {
  try {
    const { metaBenchmark } = await import("../meta");
    return (await metaBenchmark({ role: o.role, championId: o.championId, tier: o.tier, tierOnly: true })) as Bench;
  } catch {
    return null;
  }
};
const NEXT_TIER: Record<string, string> = { IRON: "BRONZE", BRONZE: "SILVER", SILVER: "GOLD", GOLD: "PLATINUM", PLATINUM: "EMERALD", EMERALD: "DIAMOND", DIAMOND: "MASTER", MASTER: "GRANDMASTER", GRANDMASTER: "CHALLENGER", CHALLENGER: "CHALLENGER" };
const f1 = (x: number) => x.toFixed(1).replace(".", ",");

/** « Toi : 5,8 sbires/min · Platine (rang visé, 412 parties) : 7,1 · Challenger : 8,4 » */
export async function benchLine(player: PlayerContext, me: MyStats | null, lookup: BenchLookup = defaultBench): Promise<string | null> {
  if (!player.role) return null;
  let championId: number | null = null;
  try {
    const id = player.champion ? await resolveChampionId(player.champion) : null;
    championId = id ? Number((await ddChampions()).find((c) => c.id === id)?.key) || null : null;
  } catch {
    /* champion inconnu : repères du rôle */
  }
  const tiers = [...new Set([player.tier ? NEXT_TIER[player.tier.toUpperCase()] : "DIAMOND", "CHALLENGER"].filter(Boolean))] as string[];
  const parts: string[] = [];
  for (const tier of tiers) {
    const b = await lookup({ role: player.role, championId, tier });
    if (!b || !b.games) continue;
    const label = `${TIER_FR[tier] ?? tier}${player.tier && tier === NEXT_TIER[player.tier.toUpperCase()] ? " (rang visé)" : ""}, ${b.games} parties${b.scope?.startsWith("champion") ? " sur ce champion" : ""}`;
    parts.push(`${label} : ${f1(b.csSum / b.games)} sbires/min, ${Math.round(b.goldSum / b.games)} or/min, ${f1(b.visionSum / b.games)} vision/min, ${f1(b.deathsSum / b.games)} morts`);
  }
  if (!parts.length) return null;
  const mine = me ? [me.csPerMin != null && `${f1(me.csPerMin)} sbires/min`, me.goldPerMin != null && `${Math.round(me.goldPerMin)} or/min`, me.visionPerMin != null && `${f1(me.visionPerMin)} vision/min`, me.deaths != null && `${me.deaths} morts`].filter(Boolean).join(", ") : "";
  return `Repères mesurés par CoachGG sur des parties classées (${ROLE_FR[player.role]}) — ${parts.join(" · ")}${mine ? ` · cette partie : ${mine}` : ""}. Utilise ces chiffres pour dire où se situe l'écart, sans les réciter.`;
}

export type LaneRefLookup = (o: { championId: number; role: string; tier: string }) => Promise<(LaneAverage | null)[]>;
const defaultLaneRef: LaneRefLookup = async (o) => {
  try {
    const { referenceLane } = await import("../benchmark");
    return (await referenceLane(o.championId, o.role, o.tier)).rows;
  } catch {
    return [];
  }
};

const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toLocaleString("fr-FR")}`;
/**
 * Repère Challenger au moment de la mort : ta dernière minute de référence (5, 10, 15, 20) avant la mort, face à la
 * moyenne Challenger du même champion au même rôle. « À 10:00 : 3 450 or, 71 sbires (Challenger : 3 900 or, 84 sbires ;
 * écart −450 or, −13 sbires) ». null sans référence assez fournie (au moins 20 parties).
 */
export function laneMomentLine(gameMs: number | null, mine: LaneSnapshot[], ref: (LaneAverage | null)[], label = "Challenger"): string | null {
  if (gameMs == null) return null;
  const snap = [...mine].filter((x) => x.minute * 60_000 <= gameMs).sort((a, b) => b.minute - a.minute)[0];
  const r = snap && ref.find((x) => x?.minute === snap.minute);
  if (!snap || !r || r.games < 20) return null;
  const n = (x: number) => Math.round(x).toLocaleString("fr-FR");
  const opp = snap.goldDiff != null ? ` ; face à ton adversaire direct : ${signed(snap.goldDiff)} or${r.goldDiff != null ? ` (${label} en moyenne : ${signed(r.goldDiff)})` : ""}` : "";
  return `Repère ${label} au moment de la mort (même champion, même rôle, ${r.games} parties) — à ${snap.minute}:00 : toi ${n(snap.gold)} or, ${snap.cs} sbires ; ${label} ${n(r.gold)} or, ${r.cs} sbires (écart ${signed(snap.gold - r.gold)} or, ${signed(snap.cs - r.cs)} sbires)${opp}. Dis si cette mort vient d'un retard de ressources ou d'une décision malgré une avance.`;
}

/** Bloc de texte « savoir de jeu » ajouté à la demande d'analyse d'une mort. */
export async function knowledgeBlock(args: {
  player: PlayerContext;
  gameMs: number | null;
  flags?: string[];
  category?: string | null;
  killer?: string | null;
  enemies?: string[];
  roster?: string[];
  myStats?: MyStats | null;
  bench?: BenchLookup;
  /** Tes chiffres de phase de voie à 5/10/15/20 min (timeline Riot de la partie). */
  lane?: LaneSnapshot[];
  laneRef?: LaneRefLookup;
}): Promise<{ text: string; fiches: string[]; names: string[] }> {
  const phase = phaseOf(args.gameMs);
  const band = rankBand(args.player.tier);
  const fiches = selectFiches({ flags: args.flags, role: args.player.role, phase, category: args.category });
  const plays = choosePlays({ flags: args.flags, role: args.player.role, phase });
  const involved = [...new Set([args.killer, ...(args.enemies ?? [])].filter((x): x is string => !!x))];
  const summoners = await summonerLine();
  const bench = await benchLine(args.player, args.myStats ?? null, args.bench);
  const laneMoment = await laneMomentText(args);
  const champs = await championBrief(args.player.champion, involved.length ? involved : (args.roster ?? []), { full: involved.length > 0 });
  const lines = [
    "Savoir de jeu pour cette mort :",
    `- Joueur : ${[args.player.champion, args.player.role && ROLE_FR[args.player.role], args.player.tier && `rang ${TIER_FR[args.player.tier.toUpperCase()] ?? args.player.tier}${args.player.division ? ` ${args.player.division}` : ""}`].filter(Boolean).join(", ") || "inconnu"}${phase ? ` · ${PHASE_FR[phase]}` : ""}.`,
    band ? `- Niveau du conseil : ${RANK_GUIDANCE[band]}` : "- Rang inconnu : vise un conseil précis, compréhensible par un joueur Or.",
    fiches.length ? `- Fiches de la bible à vérifier en priorité : ${fiches.map((f) => `${f.title} [${f.id}]`).join(" ; ")}. Elles ne s'appliquent que si les images ou les faits le confirment.` : "",
    plays.length ? `- Coups du lexique qui correspondent aux faits mesurés (à nommer si les images le confirment) : ${plays.map((p) => `${p.name} [${p.id}]`).join(" ; ")}.` : "",
    involved.length ? `- Ennemis impliqués (timeline Riot) : ${involved.join(", ")}${args.killer ? ` ; tueur : ${args.killer}` : ""}.` : "",
    summoners ? `- ${summoners}` : "",
    bench ? `- ${bench}` : "",
    laneMoment ? `- ${laneMoment}` : "",
    champs.length ? `- Champions (données officielles Riot, patch actuel ; une recharge baisse avec le rang du sort et la hâte) :\n${champs.map((c) => `  • ${c}`).join("\n")}` : "",
  ].filter(Boolean);
  const names = [...new Set([args.player.champion, ...involved, ...(args.roster ?? [])].filter((x): x is string => !!x))];
  return { text: lines.join("\n"), fiches: fiches.map((f) => f.id), names };
}

async function laneMomentText(args: { player: PlayerContext; gameMs: number | null; lane?: LaneSnapshot[]; laneRef?: LaneRefLookup }): Promise<string | null> {
  if (!args.lane?.length || !args.player.role || !args.player.champion || args.gameMs == null) return null;
  try {
    const id = await resolveChampionId(args.player.champion);
    const championId = id ? Number((await ddChampions()).find((c) => c.id === id)?.key) || null : null;
    if (!championId) return null;
    const ref = await (args.laneRef ?? defaultLaneRef)({ championId, role: args.player.role, tier: "CHALLENGER" });
    return laneMomentLine(args.gameMs, args.lane, ref);
  } catch {
    return null;
  }
}
