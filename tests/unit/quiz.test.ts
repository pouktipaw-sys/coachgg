import { describe, expect, it } from "vitest";
import { buildQuiz, de } from "@/lib/quiz";

const champions = ["Ahri", "Zed", "Lux", "Garen", "Jinx", "Vi", "Yasuo", "Thresh"].map((n, i) => ({ id: n, name: n, title: `titre de ${n}`, region: ["ionia", "demacia", "zaun"][i % 3]!, year: 2010 + i }));
const regions = { ionia: "Ionia", demacia: "Demacia", zaun: "Zaun", noxus: "Noxus" };
const spells = [{ champion: "Ahri", key: "R", name: "Charge spirituelle", cooldown: "130/105/80" }, { champion: "Zed", key: "Q", name: "Shuriken rasoir", cooldown: "6" }];
const patch = { version: "16.23", changes: [{ name: "Ahri", verdict: "buff" as const }, { name: "Zed", verdict: "nerf" as const }], unchanged: ["Lux", "Garen"] };

describe("quiz", () => {
  it("10 questions distinctes, 4 choix dont la bonne réponse, reproductible avec la même graine", () => {
    const a = buildQuiz(42, { champions, regions, spells, patch });
    expect(a).toHaveLength(10);
    expect(new Set(a.map((q) => q.question)).size).toBe(10);
    for (const q of a) {
      expect(q.choices).toHaveLength(4);
      expect(new Set(q.choices).size).toBe(4);
      expect(q.answer).toBeGreaterThanOrEqual(0);
    }
    expect(buildQuiz(42, { champions, regions, spells, patch })).toEqual(a);
    expect(buildQuiz(43, { champions, regions, spells, patch })).not.toEqual(a);
  });

  it("élision", () => {
    expect(de("Olaf")).toBe("d'Olaf");
    expect(de("Zed")).toBe("de Zed");
  });

  it("réponses justes : titre, région, ultime, patch", () => {
    const qs = Array.from({ length: 30 }, (_, s) => buildQuiz(s, { champions, regions, spells, patch })).flat();
    const title = qs.find((q) => q.kind === "title")!;
    expect(title.question).toBe(`Quel champion porte le titre « ${title.choices[title.answer]!.replace(/^/, "titre de ")} » ?`);
    const region = qs.find((q) => q.kind === "region" && q.question.includes("Ahri"));
    if (region) expect(region.choices[region.answer]).toBe("Ionia");
    const cd = qs.find((q) => q.kind === "cooldown")!;
    expect(cd.choices[cd.answer]).toBe("130 s");
    const p = qs.find((q) => q.kind === "patch" && q.question.includes("Zed"));
    if (p) expect(p.choices[p.answer]).toBe("Affaibli");
    // Sans patch ni sorts : questions générées quand même
    expect(buildQuiz(1, { champions, regions, spells: [], patch: null })).toHaveLength(10);
  });
});
