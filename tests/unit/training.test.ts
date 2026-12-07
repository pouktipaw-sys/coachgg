import { describe, expect, it } from "vitest";
import { EXERCISES, exerciseProgress, levelOf, matchFacts, pickExercises, tiltCheck, weekStart, weeklyImprovement, weeklyPlan, xpOf, type MatchFacts } from "@/lib/training";
import { buildQuestion, buildQuiz, type QuizMoment } from "@/lib/videoQuiz";
import { gamePlan, scoutPlayer, type ScoutRow } from "@/lib/scouting";
import { CULTURE, sameName, titleQuestion } from "@/lib/fun/culture";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";

const NOW = new Date("2026-12-10T20:00:00Z"); // jeudi
const f = (over: Partial<MatchFacts>): MatchFacts => ({
  at: new Date("2026-12-01T18:00:00Z"), win: true, role: "MIDDLE", durationMin: 30, deaths: 3, deathsBefore10: 0, csAt10: 80,
  csPerMin: 7.5, firstWardSec: 150, wardsBefore10: 2, controlWards: 3, visionPerMin: 1.2, score: 6, ...over,
});

describe("faits d'une partie (timeline)", () => {
  it("morts avant 10 min, sbires à 10 min, première balise", () => {
    const tl: CompactTimeline = {
      v: 2,
      participants: [{ pid: 3, puuid: "me", teamId: 100, champion: "Ahri" }],
      frames: [{ t: 600_010, pos: {}, gold: {}, cs: { "3": 64 } }],
      kills: [{ t: 300_000, pos: { x: 0, y: 0 }, killer: 7, victim: 3, assists: [] }, { t: 900_000, pos: { x: 0, y: 0 }, killer: 7, victim: 3, assists: [] }],
      objectives: [],
      wards: [{ t: 250_000, pid: 3 }, { t: 700_000, pid: 3 }],
    };
    const m = matchFacts({ at: NOW, win: false, role: "MIDDLE", durationSec: 1800, puuid: "me", timeline: tl, stats: { deaths: 6, creepScore: 210, visionScore: 30, controlWardsBought: 1 }, score: 5 });
    expect(m).toMatchObject({ deathsBefore10: 1, csAt10: 64, firstWardSec: 250, wardsBefore10: 1, csPerMin: 7, visionPerMin: 1, controlWards: 1 });
  });
  it("sans timeline : données absentes, pas inventées", () => {
    const m = matchFacts({ at: NOW, win: true, role: null, durationSec: 1500, puuid: null, timeline: null, stats: null, score: null });
    expect(m.deathsBefore10).toBeNull();
    expect(m.csAt10).toBeNull();
  });
});

describe("exercices personnalisés", () => {
  it("choisit les points faibles réels, du plus grave au moins grave", () => {
    const recent = [f({ deathsBefore10: 2, csAt10: 64 }), f({ deathsBefore10: 1, csAt10: 66 }), f({ deathsBefore10: 2, csAt10: 65 })];
    expect(pickExercises(recent).map((e) => e.id)).toEqual(["no-early-death", "cs-at-10"]);
  });
  it("moins de 3 parties : pas d'exercice", () => expect(pickExercises([f({}), f({})])).toEqual([]));
  it("vérifie automatiquement ; réussi après 3 parties validées ; support non concerné par les sbires", () => {
    const ex = EXERCISES.filter((e) => e.id === "cs-at-10");
    const p = exerciseProgress(ex, [f({ csAt10: 72 }), f({ csAt10: 60 }), f({ role: "UTILITY", csAt10: 10 }), f({ csAt10: 75 }), f({ csAt10: 90 })])[0]!;
    expect(p).toMatchObject({ attempts: 4, successes: 3, done: true, last: [true, false, null, true, true] });
  });
  it("défis de la semaine : choisis avant lundi, vérifiés depuis lundi", () => {
    expect(weekStart(NOW).toISOString()).toBe("2026-12-07T00:00:00.000Z");
    const all = [
      f({ at: new Date("2026-12-03T18:00:00Z"), deaths: 9 }), f({ at: new Date("2026-12-04T18:00:00Z"), deaths: 8 }), f({ at: new Date("2026-12-05T18:00:00Z"), deaths: 10 }),
      f({ at: new Date("2026-12-08T18:00:00Z"), deaths: 4 }), f({ at: new Date("2026-12-09T18:00:00Z"), deaths: 7 }),
    ];
    const plan = weeklyPlan(all, NOW);
    expect(plan.games).toBe(2);
    expect(plan.exercises.find((e) => e.id === "few-deaths")).toMatchObject({ attempts: 2, successes: 1, done: false });
  });
});

describe("détection du tilt", () => {
  const at = (h: number) => new Date(NOW.getTime() - h * 3600_000);
  const history = Array.from({ length: 10 }, (_, k) => f({ at: new Date(NOW.getTime() - (5 + k) * 86400_000), score: 6.5, deaths: 4 }));
  it("3 défaites d'affilée dans la session : pause", () => {
    const s = tiltCheck([f({ at: at(0.6), win: false, score: 4, deaths: 9 }), f({ at: at(1.2), win: false, score: 4.5 }), f({ at: at(1.8), win: false, score: 5 }), ...history], NOW);
    expect(s?.level).toBe("pause");
    expect(s?.evidence[0]).toBe("3 défaites d'affilée dans cette session");
  });
  it("2 défaites avec une nette baisse : attention", () => {
    const s = tiltCheck([f({ at: at(0.6), win: false, score: 4, deaths: 9 }), f({ at: at(1.2), win: false, score: 4.5, deaths: 8 }), ...history], NOW);
    expect(s?.level).toBe("attention");
  });
  it("dernière partie il y a longtemps : rien", () => expect(tiltCheck(history, NOW)).toBeNull());
});

describe("niveaux et duel", () => {
  it("points et niveaux", () => {
    expect(xpOf({ games: 10, wins: 6, exercisesDone: 1, goalsAchieved: 1, quizCorrect: 5 })).toBe(240);
    expect(levelOf(0)).toMatchObject({ level: 1, title: "Recrue" });
    expect(levelOf(240)).toMatchObject({ level: 3, into: 40, needed: 250 });
  });
  it("progression de la semaine contre les 4 précédentes", () => {
    const g = [f({ at: new Date("2026-12-08T18:00:00Z"), score: 7 }), f({ at: new Date("2026-12-09T18:00:00Z"), score: 8 }), f({ at: new Date("2026-11-20T18:00:00Z"), score: 6 })];
    expect(weeklyImprovement(g, NOW)).toEqual({ games: 2, delta: 1.5, weekAvg: 7.5 });
    expect(weeklyImprovement(g.slice(1), NOW).delta).toBeNull();
  });
});

describe("quiz vidéo", () => {
  const m = (id: string, category: string, advice: string): QuizMoment => ({ id, recordingId: "r", title: "Mort en haut", category, advice, interpretation: "Tu étais sans vision.", contextStartMs: 10_000, decisionMs: 20_000 });
  it("3 choix dont le conseil du moment, toujours dans le même ordre", () => {
    const q = buildQuestion(m("a", "VISION", "Poser une balise dans le buisson avant d'avancer"), [m("b", "OBJECTIVES", "Regrouper au dragon avec ton jungler")])!;
    expect(q.choices).toHaveLength(3);
    expect(q.choices[q.answer]).toBe("Poser une balise dans le buisson avant d'avancer");
    expect(new Set(q.choices).size).toBe(3);
    expect(buildQuestion(m("a", "VISION", "Poser une balise dans le buisson avant d'avancer"), [])).toEqual(buildQuestion(m("a", "VISION", "Poser une balise dans le buisson avant d'avancer"), []));
    expect(q.pauseMs).toBe(20_000);
  });
  it("conseil trop court : pas de question", () => expect(buildQuiz([m("x", "VISION", "Ok")])).toEqual([]));
});

describe("adversaire de voie et plan de jeu", () => {
  const row = (over: Partial<ScoutRow>, k: number): ScoutRow => ({ win: true, championName: "Zed", role: "MIDDLE", kills: 8, deaths: 8, assists: 3, cs: 180, durationSec: 1800, firstBlood: k % 2 === 0, soloKills: 3, at: new Date(NOW.getTime() - k * 86400_000), ...over });
  it("habitudes : spécialiste, agressif, preneur de risques, série", () => {
    const rows = [0, 1, 2, 3, 4, 5].map((k) => row({ win: k >= 3 }, k));
    const s = scoutPlayer(rows, "Zed");
    expect(s).toMatchObject({ games: 6, mainRole: "MIDDLE", onChampion: { games: 6, winrate: 50 }, firstBloodRate: 50, soloKillsAvg: 3, deathsAvg: 8, streak: { kind: "loss", count: 3 } });
    expect(s.traits.join(" ")).toContain("Spécialiste");
    expect(s.traits.join(" ")).toContain("Agressif tôt");
    const plan = gamePlan({ champion: "Ahri" }, { champion: "Zed", ...s });
    expect(plan).toHaveLength(3);
    expect(plan[0]).toContain("attaque tôt");
  });
  it("trop peu de parties : plan général", () => expect(gamePlan({ champion: "Ahri" }, null)).toHaveLength(3));
});

describe("espace détente", () => {
  it("questions de culture bien formées", () => {
    for (const q of CULTURE) {
      expect(q.choices.length).toBeGreaterThanOrEqual(3);
      expect(q.answer).toBeLessThan(q.choices.length);
      expect(new Set(q.choices).size).toBe(q.choices.length);
    }
  });
  it("réponses tapées tolérantes", () => {
    expect(sameName("kai'sa", "Kai'Sa")).toBe(true);
    expect(sameName("Lee sin", "Lee Sin")).toBe(true);
    expect(sameName("Nunu", "Nunu et Willump")).toBe(false);
    expect(sameName("", "")).toBe(false);
  });
  it("question « titre du champion »", () => {
    const champs = ["A", "B", "C", "D", "E"].map((n) => ({ id: n, key: n, name: n, title: `titre ${n}` }));
    const q = titleQuestion(champs, 6)!;
    expect(q.q).toContain(`« titre ${q.choices[q.answer]} »`);
  });
});
