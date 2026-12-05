// Défis entre amis (Espace détente) : même jeu, même graine → exactement les mêmes manches pour les deux joueurs.
// « Devine le sort » n'en fait pas partie : ses manches sont tirées au hasard côté serveur.
import { z } from "zod";

export const ROUNDS = 10;
export const CHALLENGE_GAMES = ["culture", "silhouette", "mix"] as const;
export type ChallengeGame = (typeof CHALLENGE_GAMES)[number];

const POINTS_PER_ROUND: Record<ChallengeGame, number> = { culture: 1, silhouette: 3, mix: 2 };
export const GAME_TITLES: Record<ChallengeGame, string> = { culture: "Quiz culture", silhouette: "Silhouette", mix: "Champions mélangés" };

export const maxScore = (g: ChallengeGame) => ROUNDS * POINTS_PER_ROUND[g];
export const isChallengeGame = (g: string): g is ChallengeGame => (CHALLENGE_GAMES as readonly string[]).includes(g);

const score = z.number().int().min(0);

export const createChallengeSchema = z
  .object({
    game: z.enum(CHALLENGE_GAMES),
    seed: z.number().int().min(1).max(2_000_000_000),
    score,
    friendIds: z.array(z.string().min(1).max(40)).min(1).max(10),
  })
  .refine((v) => v.score <= maxScore(v.game), { message: "Score impossible pour ce jeu.", path: ["score"] });

export const answerChallengeSchema = z.object({ score });

/** Résultat vu par la personne défiée. */
export function verdict(creatorScore: number, opponentScore: number): "win" | "loss" | "draw" {
  return opponentScore > creatorScore ? "win" : opponentScore < creatorScore ? "loss" : "draw";
}
