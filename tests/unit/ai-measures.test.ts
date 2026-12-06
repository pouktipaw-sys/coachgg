import { describe, expect, it } from "vitest";
import { guardReview, momentContent, proposalFromReview, sampleTimes, type MomentReview } from "@/server/analysis/ai";
import { measuredFacts, type MomentRead, type RefinedDecision } from "@/lib/analysis/momentStory";
import type { Proposal } from "@/lib/analysis/rules";

const refined: RefinedDecision = {
  decisionMs: 87_750, basis: "hp_drop", enemy: null, units: 0, fromFog: false, entryMs: 87_750,
  hp: { deathMs: 93_250, fromHp: 1, fromMs: 83_500, halfMs: 87_750, dropSec: 9.8 },
};
const read: MomentRead = {
  atMs: 87_750, me: { x: 0.5, y: 0.5 },
  enemies: [
    { name: "Zed", x: 0.55, y: 0.48, units: 800, inRange: true, fromFog: true, visibleSec: 1.5, dir: "à l'est" },
    { name: "Darius", x: 0.9, y: 0.1, units: 8000, inRange: false, fromFog: false, visibleSec: 9, dir: "au nord-est" },
  ],
  allies: [], missing: [{ name: "Nami", x: 0.8, y: 0.2, unseenSec: 12 }],
  nearestAlly: { name: "Lulu", x: 0.3, y: 0.7, units: 4200 }, hp: 0.4, count: { allies: 1, enemies: 1 },
};
const fmt = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

describe("mesures précises données à l'IA", () => {
  it("décrit la décision, la vie, les distances et les ennemis disparus", () => {
    const f = measuredFacts(read, refined, 93_250, fmt);
    expect(f[0]).toContain("87.75 s, soit 5,5 s avant la mort");
    expect(f[0]).toContain("sous 50 %");
    expect(f[1]).toMatch(/100 % à 83.50 s, 0 à 93.25 s \(9,8 s, ~10 % par seconde\) ; sous 50 % à 87.75 s/);
    expect(f.join("\n")).toContain("Zed à l'est, à 800 unités (à portée), sorti du brouillard il y a 1,5 s");
    expect(f.join("\n")).not.toContain("Darius"); // trop loin pour compter
    expect(f.join("\n")).toContain("Lulu à 4 200 unités (trop loin pour aider)");
    expect(f.join("\n")).toContain("Nami (depuis 12 s)");
    expect(f.join("\n")).not.toContain("Vie lue"); // déjà donnée par la chute de vie
    expect(measuredFacts(null, null, 93_250, fmt)).toEqual([]);
  });

  it("place une image exactement sur la décision mesurée, jamais en premier ni en dernier", () => {
    const t = sampleTimes(80_000, 93_250, 6, 87_750);
    expect(t).toContain(87_750);
    expect(t[0]).toBeLessThan(87_750);
    expect(t[5]).toBe(92_950);
    // Décision plus tôt que la fenêtre habituelle de 8 s : la fenêtre s'élargit.
    const early = sampleTimes(70_000, 93_250, 6, 82_000);
    expect(early).toContain(82_000);
    expect(early[0]).toBe(80_000);
    expect(sampleTimes(80_000, 93_250)).toEqual(sampleTimes(80_000, 93_250, 6, null));
  });

  it("marque l'image de la décision et transmet les mesures comme faisant foi", () => {
    const times = sampleTimes(80_000, 93_250, 6, 87_750);
    const c = momentContent(times.map(() => Buffer.from("x")), times, {
      deathMs: 93_250, gameStartOffsetMs: null, ruleObservations: ["r"], decisionMs: 87_750, measuredFacts: ["Barre de vie : test."],
      minimapImage: { data: Buffer.from("m"), atMs: 87_750 },
    });
    const texts = c.filter((b) => b.type === "text").map((b) => (b as { text: string }).text);
    expect(texts.filter((t) => t.includes("instant de la décision mesuré"))).toHaveLength(1);
    expect(texts.some((t) => t.includes("5,5 s avant la mort, instant de la décision"))).toBe(true);
    expect(texts.at(-1)).toContain("Mesures précises CoachGG (font foi, source « mesures ») :\nBarre de vie : test.");
  });

  it("n'accepte la source « mesures » que si des mesures ont été fournies", () => {
    const r = { evidence: [{ claim: "a", source: "mesures" }, { claim: "b", source: "image 1" }], confidence: "MEDIUM", causes: [], uncertainties: [] } as never;
    expect(guardReview(r, 6, false, false).evidence).toHaveLength(1);
    expect(guardReview(r, 6, false, true).confidence).toBe("MEDIUM");
  });

  it("garde la décision mesurée et le fait mesuré, quelle que soit l'image choisie par l'IA", () => {
    const base: Proposal = {
      recommendation: {
        kind: "DEATH", category: "POSITIONING", title: "Mort", contextStartMs: 80_000, slowdownStartMs: 85_750, decisionMs: 87_750, endMs: 96_000, slowdownRate: 0.5,
        interpretation: "", alternatives: [], confidence: "LOW", confidenceReason: "", advice: "",
        observations: ["Mesuré sur ta barre de vie : 100 % → 0 en 9,8 s.", "Écran grisé."],
      } as never,
      annotations: [], evidence: { type: "grey_screen", refined }, sheet: null,
    };
    const review = {
      readable: true, title: "Combat perdu", kind: "MISTAKE", category: "ENGAGEMENT", observations: ["Image 1 : combat."],
      checklist: { wave: "", vision: "", numbers: "", cooldowns: "", position: "" }, causes: ["c"], evidence: [], uncertainties: [],
      interpretation: "i", alternative: null, advice: "a", confidence: "LOW", confidenceReason: "r", decisionImage: 6,
      drawing: { actualPath: [], saferPath: [], saferLabel: "", danger: null, enemies: [], clicks: [] },
    } satisfies MomentReview;
    const times = sampleTimes(80_000, 93_250, 6, 87_750);
    const p = proposalFromReview(base, review, times, "m", 120_000, { hasMeasures: true })!;
    expect(p.recommendation.decisionMs).toBe(87_750);
    expect(p.recommendation.slowdownStartMs).toBe(85_750);
    expect(p.recommendation.observations[0]).toMatch(/^Mesuré sur ta barre de vie/);
    // Sans mesure : l'image choisie par l'IA fixe la décision (comportement d'origine).
    const q = proposalFromReview({ ...base, evidence: { type: "grey_screen" } }, review, times, "m", 120_000)!;
    expect(q.recommendation.decisionMs).toBe(times[5]);
  });
});
