// Catalogue des « coups » proposés à la place d'une erreur (reculer, se regrouper, rentrer…).
// Sert de clé commune aux options du rejeu des morts, aux alternatives de l'analyse IA et à « Voir ce coup »
// (exemples vidéo d'une bonne partie de la même famille). Fonctions pures.

export const MOVES = ["retreat", "regroup", "recall", "ward", "opposite", "wait", "trade"] as const;
export type MoveKey = (typeof MOVES)[number];

type Category = "POSITIONING" | "MOVEMENT" | "ENGAGEMENT" | "ALLY_SUPPORT" | "RESOURCES" | "ABILITIES" | "VISION" | "ROTATIONS" | "OBJECTIVES" | "COORDINATION";

export const MOVE_INFO: Record<MoveKey, { name: string; categories: Category[]; search: string }> = {
  retreat: { name: "Reculer sous ta tour", categories: ["POSITIONING", "MOVEMENT"], search: "reculer tour éviter gank" },
  regroup: { name: "Te regrouper", categories: ["COORDINATION", "ALLY_SUPPORT", "POSITIONING"], search: "regroup teamfight positionnement" },
  recall: { name: "Rentrer acheter", categories: ["RESOURCES"], search: "recall timing back" },
  ward: { name: "Baliser avant d'entrer", categories: ["VISION"], search: "warding vision jungle" },
  opposite: { name: "Jouer à l'opposé", categories: ["ROTATIONS", "OBJECTIVES"], search: "cross map play side lane" },
  wait: { name: "Attendre ton équipe", categories: ["ENGAGEMENT", "COORDINATION"], search: "attendre engage teamfight" },
  trade: { name: "Échanger utilement", categories: ["ENGAGEMENT", "OBJECTIVES"], search: "trade objectif" },
};

export const isMove = (s: unknown): s is MoveKey => typeof s === "string" && (MOVES as readonly string[]).includes(s);

/** Lien de recherche YouTube : vraies parties de haut niveau sur ce champion où ce coup est joué. */
export function youtubeSearchUrl(move: MoveKey, champion?: string | null) {
  const q = [champion, "challenger", MOVE_INFO[move].search].filter(Boolean).join(" ");
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}
