// Défis entre amis : jeux autorisés, scores possibles, vainqueur.
import { describe, expect, it } from "vitest";
import { createChallengeSchema, maxScore, verdict } from "@/lib/fun/challenge";

describe("défis entre amis", () => {
  it("score maximal par jeu (10 manches)", () => {
    expect(maxScore("culture")).toBe(10);
    expect(maxScore("silhouette")).toBe(30);
    expect(maxScore("mix")).toBe(20);
  });

  it("refuse un score impossible, un jeu non rejouable à l'identique et l'absence d'ami", () => {
    const ok = { game: "culture", seed: 42, score: 7, friendIds: ["u1"] };
    expect(createChallengeSchema.safeParse(ok).success).toBe(true);
    expect(createChallengeSchema.safeParse({ ...ok, score: 11 }).success).toBe(false);
    expect(createChallengeSchema.safeParse({ ...ok, game: "spell" }).success).toBe(false);
    expect(createChallengeSchema.safeParse({ ...ok, friendIds: [] }).success).toBe(false);
    expect(createChallengeSchema.safeParse({ ...ok, game: "silhouette", score: 30 }).success).toBe(true);
  });

  it("vainqueur vu par la personne défiée", () => {
    expect(verdict(5, 7)).toBe("win");
    expect(verdict(7, 5)).toBe("loss");
    expect(verdict(6, 6)).toBe("draw");
  });
});
