import { describe, expect, it } from "vitest";
import { forget, memo } from "@/server/cache";
import { RiotClient } from "@/server/riot/client";

describe("cache mémoire", () => {
  it("garde la valeur pendant sa durée de vie, regroupe les appels simultanés, n'enregistre jamais une erreur", async () => {
    let n = 0;
    const load = async () => (++n, "v");
    expect(await Promise.all([memo("k1", 1000, load), memo("k1", 1000, load)])).toEqual(["v", "v"]);
    expect(n).toBe(1);
    forget("k1");
    await memo("k1", 1000, load);
    expect(n).toBe(2);
    await expect(memo("k2", 1000, async () => { throw new Error("x"); })).rejects.toThrow("x");
    expect(await memo("k2", 1000, async () => "ok")).toBe("ok");
    expect(await memo("k3", 0, load)).toBe("v");
  });

  it("client Riot de test (accès réseau simulé) : jamais mis en cache", async () => {
    let calls = 0;
    const c = new RiotClient("k", (async () => (calls++, new Response("[]", { status: 200 }))) as never);
    await c.leagueEntries("p", "EUW1");
    await c.leagueEntries("p", "EUW1");
    expect(calls).toBe(2);
  });
});
