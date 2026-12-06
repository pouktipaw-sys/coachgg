// Faits vérifiés du jeu (Faille de l'invocateur), chacun avec sa source. Base de chiffres sur laquelle Liamsi
// s'appuie pour être affirmatif : un timing cité dans un conseil doit venir d'ici, des données Riot ou de la
// timeline de la partie, jamais d'une estimation.
//
// Vérifié le 2026-12-06 sur le wiki League of Legends (wiki.leagueoflegends.com, patch 26.x : le patch 26.01 a
// avancé tous les timers du début de partie). Les recharges des sorts d'invocateur viennent en plus, en direct,
// de Data Dragon (gameKnowledge.ts). À revérifier à chaque refonte saisonnière (début d'année).

export const FACTS_CHECKED = "2026-12-06";
const W = "https://wiki.leagueoflegends.com/en-us/";

export type Fact = { id: string; topic: "jungle" | "objectifs" | "voie" | "combat" | "vision" | "or"; text: string; source: string };

export const FACTS: Fact[] = [
  // ── Jungle
  { id: "camps", topic: "jungle", text: "Buffs bleu et rouge, loups et raptors apparaissent à 0:55 ; gromp et krugs à 1:07. Réapparition : buffs 5:00, autres camps 2:15.", source: `${W}Blue_Sentinel` },
  { id: "scuttle", topic: "jungle", text: "Les deux carapateurs (haut et bas) apparaissent à 2:55, réapparition 2:30.", source: `${W}Rift_Scuttler` },
  { id: "first-clear", topic: "jungle", text: "Conséquence des timers : un tour complet de jungle (6 camps) démarré à 0:55 se termine vers 2:30-2:45, juste avant les carapateurs de 2:55. Un jungler qui gank niveau 3 (3 camps) arrive vers 1:45-2:15.", source: `${W}Blue_Sentinel` },
  { id: "smite", topic: "jungle", text: "Châtiment : 2 charges au maximum, une charge de plus toutes les 90 s (première à 0:48), 600 dégâts bruts aux monstres.", source: `${W}Smite` },
  // ── Objectifs
  { id: "dragon", topic: "objectifs", text: "Premier dragon à 5:00, le suivant 5:00 après la mort du précédent. Dragon ancestral après le 4e dragon d'une équipe, réapparition 6:00.", source: `${W}Dragon` },
  { id: "grubs", topic: "objectifs", text: "Larves du néant : un seul groupe de 3, à 8:00, sans réapparition ; disparaissent à 14:45.", source: `${W}Voidgrubs` },
  { id: "herald", topic: "objectifs", text: "Héraut de la Faille : une seule fois, à 15:00 ; disparaît à 19:45.", source: `${W}Rift_Herald` },
  { id: "baron", topic: "objectifs", text: "Baron Nashor à 20:00 (25:00 avant le patch 26.01), réapparition 6:00. Atakhan a été retiré du jeu au patch 26.01.", source: `${W}Baron_Nashor` },
  // ── Voie
  { id: "waves", topic: "voie", text: "Première vague à 0:30, puis une vague toutes les 30 s ; toutes les 25 s à partir de 14:00, toutes les 20 s à partir de 30:00. Vague = 3 sbires de mêlée + 3 lanceurs.", source: `${W}Minion` },
  { id: "cannons", topic: "voie", text: "Sbire canon : dès la 3e vague (1:30), puis 1 vague sur 3 jusqu'à 14:00, 1 sur 2 jusqu'à 25:00, puis à chaque vague.", source: `${W}Minion` },
  { id: "levels", topic: "voie", text: "Niveau 2 = 280 XP (2 vagues), niveau 3 = 660 XP (3 vagues seul, 4 à deux). À deux sur une voie, chacun reçoit 65 % de l'XP d'un sbire. Portée d'XP : 1 500 unités.", source: `${W}Experience_(champion)` },
  { id: "plates", topic: "voie", text: "Tourelles extérieures : 5 plaques de 120 or chacune.", source: `${W}Turret` },
  { id: "turret-ramp", topic: "voie", text: "Une tourelle inflige +50 % de dégâts à chaque tir sur le même champion (jusqu'à +150 %) ; le bonus retombe 5 s après le dernier tir : une plongée longue coûte de plus en plus cher.", source: `${W}Turret` },
  // ── Combat et morts
  { id: "respawn", topic: "combat", text: "Temps de mort de base par niveau : 10 s (niv. 1-2), 14 s (niv. 5), 20 s (niv. 7), 32,5 s (niv. 10), 42,5 s (niv. 14), 52,5 s (niv. 18) ; il augmente avec la durée de la partie après 15:00 (+12,75 % à 30:00, plafond +50 %).", source: `${W}Death` },
  { id: "flash", topic: "combat", text: "Flash : 300 s de recharge, 400 unités de portée. Embrasement : 180 s ; Fatigue, Soins, Fantôme, Purge : 240 s ; Barrière : 180 s.", source: `${W}Summoner_spell` },
  { id: "teleport", topic: "combat", text: "Téléportation : 300 s, canalisation de 3 s ; devient Téléportation déchaînée à 10:00 (recharge 330 à 240 s selon le niveau).", source: `${W}Teleport` },
  // ── Vision
  { id: "wards", topic: "vision", text: "Balise furtive (trinket) : jusqu'à 3 posées en même temps ; balise de contrôle : 1 posée à la fois, durée illimitée. Le support obtient ses balises après 400 or gagnés avec son objet (Atlas mondial → Compas runique, 3 balises).", source: `${W}Ward` },
  // ── Or
  { id: "gold", topic: "or", text: "Prime d'un kill : 300 or (niveaux 1-6) à 420 or (niveau 18) ; premier sang +100. Or passif à partir de 1:05.", source: `${W}Champion_gold_bounties` },
];

export function factsText(): string {
  const by = new Map<string, Fact[]>();
  for (const f of FACTS) by.set(f.topic, [...(by.get(f.topic) ?? []), f]);
  return [...by.entries()].map(([topic, list]) => `**${topic}** : ${list.map((f) => f.text).join(" ")}`).join("\n");
}
