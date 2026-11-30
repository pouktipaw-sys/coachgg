// Moyennes « toi contre ton rang » : agrégées à la collecte, bon seau choisi à la lecture.
import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { applyMetaRows, metaBenchmark } from "@/server/meta";
import { metaRows } from "@/lib/riot/meta";
import { fakeRanked } from "../fixtures/metaMatch";

describe("moyennes par rang", () => {
  it("collecte (deux joueurs par rôle regroupés) et choix du seau le plus précis", async () => {
    await prisma.$executeRawUnsafe(`TRUNCATE "MetaMatch","MetaPatch","MetaChampionStat","MetaBan","MetaItemStat","MetaRunePage","MetaMatchup","MetaChoice","MetaBenchmark"`);
    for (let i = 0; i < 40; i++) {
      const m = fakeRanked(`EUW1_B${i}`, i % 2 === 0);
      // Milieu bleu (champion 3) : 6 à 8 sbires/min ; tous les autres 5.
      m.info.participants.forEach((p, k) => Object.assign(p, { totalMinionsKilled: k === 2 ? 180 + (i % 3) * 30 : 150, goldEarned: 12000, totalDamageDealtToChampions: 18000, visionScore: 30 }));
      await applyMetaRows(m.metadata.matchId, "EUW1", metaRows(m)!, i < 35 ? "GOLD" : "SILVER");
    }
    // Rejouée : pas comptée deux fois.
    await applyMetaRows("EUW1_B0", "EUW1", metaRows(fakeRanked("EUW1_B0", true))!, "GOLD");
    const role = await prisma.metaBenchmark.findUnique({ where: { patch_role_championId: { patch: "15.20", role: "MIDDLE", championId: 0 } } });
    expect(role?.games).toBe(80); // 2 joueurs au milieu par partie
    const champ = await prisma.metaBenchmark.findUnique({ where: { patch_role_championId: { patch: "15.20~T:GOLD", role: "MIDDLE", championId: 3 } } });
    expect(champ?.games).toBe(35);
    expect(champ!.csSum / champ!.games).toBeCloseTo((6 + 7 + 8) / 3, 0);

    expect(await metaBenchmark({ role: "MIDDLE", championId: 3, tier: "GOLD" })).toMatchObject({ scope: "champion_tier", games: 35, base: "15.20" });
    // Argent : seulement 5 parties à ce rang → champion tous rangs.
    expect(await metaBenchmark({ role: "MIDDLE", championId: 3, tier: "SILVER" })).toMatchObject({ scope: "champion", games: 40 });
    // Champion jamais vu : rôle au rang.
    expect(await metaBenchmark({ role: "MIDDLE", championId: 999, tier: "GOLD" })).toMatchObject({ scope: "role_tier", games: 70 });
    expect(await metaBenchmark({ role: "MIDDLE", championId: 3, tier: null, minGames: 1000 })).toBeNull();
  });
});
