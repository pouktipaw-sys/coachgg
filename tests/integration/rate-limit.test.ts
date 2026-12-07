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
