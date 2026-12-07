import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { __test, memoryRateLimit, rateLimitStore, slidingEstimate } from "@/server/rateLimit";

describe("limiteur de débit partagé (Postgres)", () => {
  it("compte dans la base, refuse au-delà de la limite, isole les clés", async () => {
    const t0 = Date.UTC(2026, 11, 7, 20, 0, 0); // début exact d'une fenêtre d'une heure
    const res: boolean[] = [];
    for (let i = 0; i < 5; i++) res.push(await __test.postgresRateLimit("login:1.2.3.4", 3, 3600_000, t0 + i * 1000));
    expect(res).toEqual([true, true, true, false, false]);
    expect(await __test.postgresRateLimit("login:5.6.7.8", 3, 3600_000, t0)).toBe(true);
    const row = await prisma.rateLimitHit.findFirst({ where: { key: "login:1.2.3.4" } });
    expect(row?.count).toBe(5);
  });

  it("deux « instances » (appels concurrents) partagent le même compteur", async () => {
    const t0 = Date.UTC(2026, 11, 7, 21, 0, 0);
    const res = await Promise.all(Array.from({ length: 20 }, () => __test.postgresRateLimit("upload:u1", 10, 3600_000, t0)));
    expect(res.filter(Boolean)).toHaveLength(10);
  });

  it("la fenêtre précédente pèse de moins en moins", async () => {
    const w = 3600_000;
    const t0 = Date.UTC(2026, 11, 7, 22, 0, 0);
    for (let i = 0; i < 4; i++) await __test.postgresRateLimit("k", 4, w, t0 + 1000);
    expect(await __test.postgresRateLimit("k", 4, w, t0 + w + 60_000)).toBe(false); // début de la fenêtre suivante : encore plein
    expect(await __test.postgresRateLimit("k", 4, w, t0 + w + 0.9 * w)).toBe(true); // 90 % plus tard : la place est revenue
  });
});

describe("calculs", () => {
  it("estimation glissante, stockage par défaut, mémoire", () => {
    expect(slidingEstimate(10, 1, 0, 100)).toBe(11);
    expect(slidingEstimate(10, 1, 50, 100)).toBe(6);
    expect(rateLimitStore({ NODE_ENV: "production" })).toBe("postgres");
    expect(rateLimitStore({ NODE_ENV: "development" })).toBe("memory");
    expect(rateLimitStore({ NODE_ENV: "production", RATE_LIMIT_STORE: "memory" })).toBe("memory");
    expect([1, 2, 3].map((i) => memoryRateLimit("m", 2, 1000, i))).toEqual([true, true, false]);
    expect(memoryRateLimit("m", 2, 1000, 1002)).toBe(true);
  });
});

describe("conservation des données Riot publiques", () => {
  it("purge le cache de parties (30 j) et les fiches joueur inactives (180 j)", async () => {
    const { purgePublicRiotData } = await import("@/server/retention");
    const now = new Date("2026-12-07T12:00:00Z");
    const ago = (d: number) => new Date(now.getTime() - d * 86400_000);
    await prisma.riotMatchCache.createMany({ data: [{ riotMatchId: "EUW1_old", data: {}, fetchedAt: ago(31) }, { riotMatchId: "EUW1_new", data: {}, fetchedAt: ago(2) }] });
    await prisma.metaPlayerChampion.createMany({ data: [{ puuid: "a", championId: 1, platform: "EUW1", lastPlayed: ago(200) }, { puuid: "b", championId: 1, platform: "EUW1", lastPlayed: ago(10) }] });
    expect(await purgePublicRiotData(now)).toEqual({ matches: 1, players: 1 });
    expect((await prisma.riotMatchCache.findMany()).map((r) => r.riotMatchId)).toEqual(["EUW1_new"]);
    expect((await prisma.metaPlayerChampion.findMany()).map((r) => r.puuid)).toEqual(["b"]);
  });
});

describe("opposition d'un joueur non inscrit", () => {
  it("supprime ses fiches et les rapports qui le visent, puis l'exclut", async () => {
    const { addOptOut, isOptedOut, resetOptOutCache } = await import("@/server/riot/optOut");
    resetOptOutCache();
    const u = await prisma.user.create({ data: { email: "s@x.fr", displayName: "S", passwordHash: "x" } });
    await prisma.metaPlayerChampion.createMany({ data: [{ puuid: "pz", championId: 1, platform: "EUW1" }, { puuid: "other", championId: 1, platform: "EUW1" }] });
    await prisma.scoutReport.create({ data: { userId: u.id, name: "r", platform: "EUW1", riotIds: ["Zed Main#EUW"], data: {} } });
    await prisma.scoutReport.create({ data: { userId: u.id, name: "r2", platform: "EUW1", riotIds: ["Autre#EUW"], data: {} } });
    expect(await isOptedOut("pz")).toBe(false);
    expect(await addOptOut("pz", "zed main#euw")).toEqual({ players: 1, reports: 1 });
    expect(await isOptedOut("pz")).toBe(true);
    expect(await prisma.scoutReport.count()).toBe(1);
    const { applyMetaRows } = await import("@/server/meta");
    await applyMetaRows("EUW1_1", "EUW1", { patch: "16.1", champs: [{ championId: 1, role: "TOP", win: true }], bans: [], items: [], runes: [], choices: [], matchups: [], players: [{ puuid: "pz", championId: 1, riotId: "Zed Main#EUW", win: true }, { puuid: "new", championId: 1, riotId: null, win: false }] } as never);
    expect((await prisma.metaPlayerChampion.findMany({ orderBy: { puuid: "asc" } })).map((r) => r.puuid)).toEqual(["new", "other"]);
  });
});
