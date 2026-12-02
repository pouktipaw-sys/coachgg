import { describe, expect, it } from "vitest";
import { isMet, measure, proposeChallenge, verdictOf } from "@/lib/challenges";

const g = (o: Partial<{ deaths: number; cs: number; durationSec: number; vision: number; csAt10: number; role: string }> = {}) => ({ deaths: 4, cs: 240, durationSec: 1800, vision: 25, csAt10: 75, role: "MIDDLE", ...o });

describe("défis ciblés", () => {
  it("mesures : par minute, partie écourtée ignorée", () => {
    expect(measure("cs_per_min", g({ cs: 210 }))).toBe(7);
    expect(measure("vision_per_min", g({ vision: 27 }))).toBe(0.9);
    expect(measure("deaths_max", g({ durationSec: 300 }))).toBeNull();
    expect(isMet("deaths_max", 4, 4)).toBe(true);
    expect(isMet("cs_per_min", 6.9, 7)).toBe(false);
  });

  it("propose la faiblesse la plus marquée, avec une cible atteignable", () => {
    expect(proposeChallenge([g(), g()])).toBeNull(); // pas assez de parties
    expect(proposeChallenge([g(), g(), g()])).toBeNull(); // rien de faible
    const dying = proposeChallenge([g({ deaths: 9 }), g({ deaths: 8 }), g({ deaths: 7 })]);
    expect(dying).toMatchObject({ kind: "deaths_max", target: 7 });
    expect(dying!.reason).toMatch(/8 morts par partie/);
    const farming = proposeChallenge([g({ cs: 150 }), g({ cs: 160 }), g({ cs: 140 })]); // 5 CS/min
    expect(farming).toMatchObject({ kind: "cs_per_min", target: 5.5 });
    // Soutien : jamais de défi de sbires, vision exigeante
    const sup = proposeChallenge([g({ role: "UTILITY", cs: 30, vision: 20 }), g({ role: "UTILITY", cs: 30, vision: 22 }), g({ role: "UTILITY", cs: 30, vision: 21 })]);
    expect(sup?.kind).toBe("vision_per_min");
  });

  it("verdict à la majorité, dès qu'il est certain", () => {
    const r = (met: boolean) => ({ matchId: "m", value: 1, met });
    expect(verdictOf([r(true)], 3)).toBe("ACTIVE");
    expect(verdictOf([r(true), r(true)], 3)).toBe("SUCCEEDED"); // 2/3 acquis
    expect(verdictOf([r(false), r(false)], 3)).toBe("FAILED"); // plus atteignable
    expect(verdictOf([r(true), r(false), r(true)], 3)).toBe("SUCCEEDED");
  });
});
