import { describe, expect, it } from "vitest";
import { goodActionPayload } from "@/components/video/QuickGoodAction";
import { recommendationInputSchema } from "@/lib/annotations/schema";
import { MOVES, isMove, youtubeSearchUrl } from "@/lib/coaching/moves";

describe("bonne action en un clic", () => {
  it("payload valide pour chaque coup, même au tout début ou à la fin de la vidéo", () => {
    for (const m of MOVES)
      for (const t of [0, 500, 60_000, 119_900]) {
        const p = recommendationInputSchema.safeParse(goodActionPayload(m, t, 120_000));
        expect(p.success, `${m} @${t}`).toBe(true);
      }
    const p = goodActionPayload("retreat", 60_000, 120_000);
    expect(p).toMatchObject({ kind: "GOOD_ACTION", category: "POSITIONING", decisionMs: 60_000, contextStartMs: 52_000, endMs: 64_000 });
    expect(p.alternatives[0]!.move).toBe("retreat");
  });
  it("catalogue des coups et lien YouTube", () => {
    expect(isMove("recall")).toBe(true);
    expect(isMove("dance")).toBe(false);
    expect(youtubeSearchUrl("ward", "Lee Sin")).toBe("https://www.youtube.com/results?search_query=Lee%20Sin%20challenger%20warding%20vision%20jungle");
  });
});
