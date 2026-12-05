// Fenêtre en jeu, partie « table » : minuteurs et écart d'or, à partir d'informations PUBLIQUES uniquement.
//  • Objectifs (dragon, héraut, baron, inhibiteurs) : événements annoncés à tous les joueurs (fil d'annonces),
//    lus dans l'API locale du jeu en lecture seule.
//  • Sorts d'invocateur ennemis et buffs de la jungle : SAISIS PAR LE JOUEUR (raccourci clavier quand il les voit),
//    jamais devinés : CoachGG ne fait que compter le temps à sa place.
//  • Écart d'or : estimé d'après les objets visibles par tous dans le tableau des scores (touche Tab).
// Les durées dépendent du patch : elles sont regroupées ici pour être ajustées en un seul endroit.
import type { LiveEvent } from "./liveclient";

export const OBJECTIVES = {
  dragon: { label: "Dragon", firstSec: 5 * 60, respawnSec: 5 * 60, despawnSec: null as number | null },
  // Le héraut ne revient pas et quitte la carte juste avant l'apparition du baron.
  herald: { label: "Héraut", firstSec: 14 * 60, respawnSec: null as number | null, despawnSec: 19 * 60 + 45 },
  baron: { label: "Baron", firstSec: 20 * 60, respawnSec: 6 * 60, despawnSec: null as number | null },
} as const;
export const INHIB_RESPAWN_SEC = 5 * 60;
export const BUFF_RESPAWN_SEC = 5 * 60;

/** Délai de récupération (secondes, sans accélération de sort) ; noms français et anglais de l'API locale. */
export const SPELL_COOLDOWNS: Record<string, number> = {
  "saut éclair": 300, flash: 300,
  embrasement: 180, ignite: 180,
  téléportation: 360, teleport: 360, "téléportation déchaînée": 330, "unleashed teleport": 330,
  soins: 240, heal: 240,
  barrière: 180, barrier: 180,
  fatigue: 240, exhaust: 240,
  purge: 240, cleanse: 240,
  fantôme: 240, ghost: 240,
  châtiment: 90, smite: 90,
};
export const spellCooldown = (name: string | null | undefined) => (name ? SPELL_COOLDOWNS[name.trim().toLowerCase()] ?? null : null);
export const isFlash = (name: string | null | undefined) => spellCooldown(name) === 300 && /flash|éclair/i.test(name ?? "");

export const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
export type Position = (typeof POSITIONS)[number];
export const POSITION_FR: Record<Position, string> = { TOP: "Haut", JUNGLE: "Jungle", MIDDLE: "Milieu", BOTTOM: "Tireur", UTILITY: "Support" };

export type ScoreboardPlayer = {
  riotId?: string;
  summonerName?: string;
  championName?: string;
  team?: string; // ORDER (bleu) | CHAOS (rouge)
  position?: string;
  items?: { itemID: number; price?: number; count?: number }[];
  summonerSpells?: { summonerSpellOne?: { displayName?: string }; summonerSpellTwo?: { displayName?: string } };
};

export type Timer = { key: string; label: string; detail?: string; remainingSec: number; kind: "objective" | "spell" | "buff" | "inhib" };

/** Marque saisie par le joueur : « j'ai vu le Saut éclair du Haut ennemi », « j'ai vu le buff bleu ennemi tomber ». */
export type Mark = { kind: "spell"; position: Position; slot: 1 | 2; atSec: number } | { kind: "buff"; buff: "blue" | "red"; atSec: number };

const myEntry = (me: { riotId?: string; summonerName?: string } | null, list: ScoreboardPlayer[]) =>
  me ? list.find((p) => (me.riotId && p.riotId === me.riotId) || (me.summonerName && p.summonerName === me.summonerName)) ?? null : null;

/** Objectifs : prochaine apparition d'après les annonces publiques (tués / apparus). */
export function objectiveTimers(events: LiveEvent[], gameTimeSec: number, myTeam: string | null): Timer[] {
  const out: Timer[] = [];
  const lastKill = (name: string) => events.filter((e) => e.name === name).at(-1)?.gameTimeMs ?? null;
  const add = (key: keyof typeof OBJECTIVES, killEvent: string) => {
    const o = OBJECTIVES[key];
    const killed = lastKill(killEvent);
    let spawn: number | null;
    if (killed == null) spawn = o.firstSec;
    else spawn = o.respawnSec == null ? null : killed / 1000 + o.respawnSec;
    if (spawn == null || (o.despawnSec != null && gameTimeSec >= o.despawnSec)) return;
    const remaining = Math.round(spawn - gameTimeSec);
    // Affiché à partir de 90 s avant l'apparition (le reste du temps, c'est du bruit), et « en vie » jusqu'à sa mort.
    if (remaining <= 90) out.push({ key, label: o.label, detail: remaining <= 0 ? "en vie" : undefined, remainingSec: Math.max(0, remaining), kind: "objective" });
  };
  add("dragon", "DragonKill");
  add("herald", "HeraldKill");
  add("baron", "BaronKill");
  // Inhibiteurs détruits (Barracks_T1 = équipe bleue/ORDER, T2 = rouge/CHAOS) : réapparition 5 min plus tard.
  for (const e of events.filter((x) => x.name === "InhibKilled")) {
    const inhib = e.victim ?? "";
    const owner = /_T1_/.test(inhib) ? "ORDER" : /_T2_/.test(inhib) ? "CHAOS" : null;
    const lane = /_L1/.test(inhib) ? "bas" : /_L2/.test(inhib) ? "milieu" : /_L3/.test(inhib) ? "haut" : "";
    const remaining = Math.round(e.gameTimeMs / 1000 + INHIB_RESPAWN_SEC - gameTimeSec);
    if (remaining > 0)
      out.push({ key: `inhib:${inhib}:${e.gameTimeMs}`, label: `Inhibiteur ${owner && myTeam ? (owner === myTeam ? "allié" : "ennemi") : ""} ${lane}`.replace(/\s+/g, " ").trim(), remainingSec: remaining, kind: "inhib" });
  }
  return out;
}

/** Minuteurs saisis par le joueur (sorts ennemis, buffs ennemis) ; disparaissent une fois écoulés. */
export function markTimers(marks: Mark[], list: ScoreboardPlayer[], myTeam: string | null, gameTimeSec: number): Timer[] {
  const out: Timer[] = [];
  for (const m of marks) {
    if (m.kind === "buff") {
      const remaining = Math.round(m.atSec + BUFF_RESPAWN_SEC - gameTimeSec);
      if (remaining > 0) out.push({ key: `buff:${m.buff}`, label: m.buff === "blue" ? "Buff bleu ennemi" : "Buff rouge ennemi", remainingSec: remaining, kind: "buff" });
      continue;
    }
    const enemy = list.find((p) => p.team && p.team !== myTeam && p.position === m.position);
    const spell = m.slot === 1 ? enemy?.summonerSpells?.summonerSpellOne?.displayName : enemy?.summonerSpells?.summonerSpellTwo?.displayName;
    const cd = spellCooldown(spell);
    if (!cd) continue;
    const remaining = Math.round(m.atSec + cd - gameTimeSec);
    if (remaining > 0)
      out.push({ key: `spell:${m.position}:${m.slot}`, label: `${spell} · ${enemy?.championName ?? POSITION_FR[m.position]}`, detail: POSITION_FR[m.position], remainingSec: remaining, kind: "spell" });
  }
  return out;
}

/** Ajoute ou remplace une marque (une seule par sort ou par buff) ; « slot » = le Saut éclair si l'ennemi l'a. */
export function addMark(marks: Mark[], mark: Mark): Mark[] {
  const same = (a: Mark) => (mark.kind === "buff" ? a.kind === "buff" && a.buff === mark.buff : a.kind === "spell" && a.position === mark.position && a.slot === mark.slot);
  return [...marks.filter((a) => !same(a)), mark];
}

/** Emplacement du Saut éclair d'un ennemi (1 ou 2), ou du premier sort s'il ne l'a pas. */
export function flashSlot(list: ScoreboardPlayer[], myTeam: string | null, position: Position): 1 | 2 {
  const enemy = list.find((p) => p.team && p.team !== myTeam && p.position === position);
  return isFlash(enemy?.summonerSpells?.summonerSpellTwo?.displayName) ? 2 : 1;
}

/** Valeur des objets visibles (tableau des scores) : c'est l'estimation de Blitz, sans l'or non dépensé. */
export function itemGold(p: ScoreboardPlayer) {
  return (p.items ?? []).reduce((s, i) => s + Math.max(0, i.price ?? 0) * Math.max(1, i.count ?? 1), 0);
}

export type GoldDiff = { team: number; lane: number | null; laneOpponent: string | null; myTeamGold: number; enemyTeamGold: number };

export function goldDiff(me: { riotId?: string; summonerName?: string } | null, list: ScoreboardPlayer[]): GoldDiff | null {
  const mine = myEntry(me, list);
  if (!mine?.team) return null;
  const allies = list.filter((p) => p.team === mine.team);
  const enemies = list.filter((p) => p.team && p.team !== mine.team);
  if (!enemies.length) return null;
  const sum = (l: ScoreboardPlayer[]) => l.reduce((s, p) => s + itemGold(p), 0);
  const opp = mine.position ? enemies.find((p) => p.position === mine.position) ?? null : null;
  const myTeamGold = sum(allies);
  const enemyTeamGold = sum(enemies);
  return { team: myTeamGold - enemyTeamGold, lane: opp ? itemGold(mine) - itemGold(opp) : null, laneOpponent: opp?.championName ?? null, myTeamGold, enemyTeamGold };
}

export function myTeamOf(me: { riotId?: string; summonerName?: string } | null, list: ScoreboardPlayer[]) {
  return myEntry(me, list)?.team ?? null;
}
