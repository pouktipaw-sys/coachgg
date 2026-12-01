import { describe, expect, it } from "vitest";
import { jungleGame, jungleProfile, laneOf, laneSnapshot, leadLossWindow, scrimSummary, startCamp, toBlueSide, averageSnapshots } from "@/lib/riot/proStats";
import { laneRows } from "@/lib/riot/meta";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";

const P = (x: number, y: number) => ({ x, y });

/** Timeline compacte : jungler bleu (pid 2) départ buff rouge, gank du bas à 3:20 ; adversaires de voie présents. */
function ct(opts: { jgStart?: { x: number; y: number }; gankAt?: number; gankPos?: { x: number; y: number }; jgDies?: boolean } = {}): CompactTimeline {
  const participants = [
    { pid: 1, puuid: "a", teamId: 100, champion: "Ahri", role: "MIDDLE" },
    { pid: 2, puuid: "jg", teamId: 100, champion: "LeeSin", role: "JUNGLE" },
    { pid: 6, puuid: "b", teamId: 200, champion: "Zed", role: "MIDDLE" },
    { pid: 7, puuid: "c", teamId: 200, champion: "Vi", role: "JUNGLE" },
  ];
  const frames = Array.from({ length: 21 }, (_, m) => ({
    t: m * 60_000,
    pos: { "1": P(7400, 7400), "2": m === 2 ? opts.jgStart ?? P(7800, 4100) : m === 4 ? P(13000, 3000) : P(6000, 5000), "6": P(7500, 7500), "7": P(9000, 10000) } as Record<string, { x: number; y: number }>,
    gold: { "1": 500 + m * 400, "2": 500 + m * 350, "6": 500 + m * 380, "7": 500 + m * 360 } as Record<string, number>,
    cs: { "1": m * 8, "2": m * 5, "6": m * 7, "7": m * 5 } as Record<string, number>,
    xp: { "1": m * 400, "2": m * 380, "6": m * 390, "7": m * 370 } as Record<string, number>,
  }));
  const gankAt = opts.gankAt ?? 200_000;
  return {
    v: 2, participants, frames,
    kills: [
      { t: 90_000, pos: P(5000, 9000), killer: 7, victim: 1, assists: [] }, // dans la jungle : pas un gank
      { t: gankAt, pos: opts.gankPos ?? P(13000, 2500), killer: opts.jgDies ? 6 : 2, victim: opts.jgDies ? 2 : 6, assists: [] },
    ],
    objectives: [], wards: [],
  };
}

describe("phase de voie et habitudes du jungler", () => {
  it("zones de la carte et camp de départ selon l'équipe", () => {
    expect(laneOf(P(1500, 9000))).toBe("TOP");
    expect(laneOf(P(8000, 13500))).toBe("TOP");
    expect(laneOf(P(13500, 5000))).toBe("BOT");
    expect(laneOf(P(7400, 7400))).toBe("MID");
    expect(laneOf(P(5000, 9000))).toBe("JUNGLE");
    expect(laneOf(P(6900, 5400))).toBe("JUNGLE"); // raptors, près du milieu
    expect(laneOf(P(2100, 8400))).toBe("JUNGLE"); // gromp, près du haut
    expect(laneOf(P(1000, 1000))).toBe("JUNGLE"); // base bleue
    expect(startCamp(100, P(3800, 7900))).toEqual({ side: "TOP", buff: "BLUE" });
    expect(startCamp(100, P(7800, 4100))).toEqual({ side: "BOT", buff: "RED" });
    expect(startCamp(200, P(11000, 7000))).toEqual({ side: "BOT", buff: "BLUE" });
    expect(startCamp(200, P(7100, 10900))).toEqual({ side: "TOP", buff: "RED" });
    expect(toBlueSide(P(1000, 2000), 200)).toEqual({ x: 13870, y: 12980 });
  });

  it("instantané de voie : or, sbires, XP et écarts avec l'adversaire direct", () => {
    expect(laneSnapshot(ct(), 1, 10)).toEqual({ minute: 10, gold: 4500, cs: 80, xp: 4000, goldDiff: 200, csDiff: 10, xpDiff: 100 });
    expect(laneSnapshot(ct(), 1, 40)).toBeNull(); // partie plus courte
  });

  it("partie de jungle : départ buff rouge, 1er gank en bas réussi, 1re apparition en voie, trajet", () => {
    const g = jungleGame(ct(), 2, true);
    expect(g.start).toEqual({ side: "BOT", buff: "RED" });
    expect(g.firstGank).toEqual({ t: 200_000, lane: "BOT", outcome: "KILL" });
    expect(g.firstLaneVisit).toEqual({ t: 240_000, lane: "BOT" });
    expect(g.path).toHaveLength(8);
    expect(jungleGame(ct({ jgDies: true }), 2).firstGank?.outcome).toBe("DEATH");
    expect(jungleGame(ct({ gankAt: 11 * 60_000 }), 2).firstGank).toBeNull(); // après 10 min : plus la phase de gank
  });

  it("profil sur plusieurs parties : pourcentages, moyenne du 1er gank, résumé lisible", () => {
    const p = jungleProfile([jungleGame(ct(), 2), jungleGame(ct({ jgStart: P(3800, 7900), gankAt: 260_000, gankPos: P(7300, 7600) }), 2), jungleGame(ct(), 2)]);
    expect(p.games).toBe(3);
    expect(p.startBuff).toEqual({ BLUE: 33, RED: 67 });
    expect(p.gankLane).toEqual({ TOP: 0, MID: 33, BOT: 67 });
    expect(p.avgFirstGankSec).toBe(220);
    expect(p.gankSuccess).toBe(100);
    expect(p.heat).toHaveLength(24);
    expect(p.summary[0]).toBe("Commence au buff rouge dans 67 % des parties (3 analysées).");
    expect(p.summary[1]).toBe("Premier gank vers 3:40 en moyenne, 67 % du temps sur le bas ; 100 % réussis.");
  });

  it("moyennes et moment où l'avance se perd par rapport à la référence", () => {
    const snaps = [laneSnapshot(ct(), 1, 10)!, { ...laneSnapshot(ct(), 1, 10)!, gold: 4700, goldDiff: 400 }];
    expect(averageSnapshots(snaps, 10)).toMatchObject({ games: 2, gold: 4600, goldDiff: 300 });
    const row = (minute: number, goldDiff: number) => ({ minute, games: 10, gold: 0, cs: 0, xp: 0, goldDiff, csDiff: 0, xpDiff: 0 });
    const mine = [row(5, 50), row(10, 100), row(15, -500), row(20, -700)];
    const ref = [row(5, 40), row(10, 150), row(15, 200), row(20, 300)];
    expect(leadLossWindow(mine, ref)).toEqual({ from: 10, to: 15, drop: 650 });
    expect(leadLossWindow(ref, ref)).toBeNull();
  });

  it("lignes méta de phase de voie depuis une timeline brute", () => {
    const frames = Array.from({ length: 16 }, (_, m) => ({
      timestamp: m * 60_000,
      events: [],
      participantFrames: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(i + 1), { position: P(100, 100), totalGold: 500 + m * (i < 5 ? 400 : 350), minionsKilled: m * 7, jungleMinionsKilled: 0, xp: m * 300, level: 1 }])),
    }));
    const roles = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
    const m = { metadata: { matchId: "X" }, info: { participants: Array.from({ length: 10 }, (_, i) => ({ puuid: `p${i}`, teamId: i < 5 ? 100 : 200, championId: 100 + i, teamPosition: roles[i % 5], championName: "x" })) } };
    const rows = laneRows({ metadata: { matchId: "X", participants: m.info.participants.map((p) => p.puuid) }, info: { frames } } as never, m as never);
    expect(rows.filter((r) => r.minute === 10)).toHaveLength(10);
    expect(rows.find((r) => r.championId === 100 && r.minute === 10)).toEqual({ championId: 100, role: "TOP", minute: 10, gold: 4500, cs: 70, xp: 3000, goldDiff: 500, csDiff: 0, xpDiff: 0 });
    expect(rows.some((r) => r.minute === 20)).toBe(false); // partie de 15 min
  });
});

describe("scrims", () => {
  it("bilan, côtés, objectifs, champions joués et bannis contre nous, adversaires", () => {
    const r = (result: string, side: string, stats = {}, ourPicks = ["Gnar", "Vi", "Ahri", "Jinx", "Thresh"], theirBans = ["Zed"]) => ({ result, side, stats, ourPicks, theirPicks: ["Jax", "Sejuani", "Zed", "Ezreal", "Nautilus"], ourBans: [], theirBans, opponent: result === "WIN" ? "Nova" : "Titans" });
    const s = scrimSummary([r("WIN", "BLUE", { firstBlood: true, dragons: 3 }), r("WIN", "RED", { firstBlood: true, dragons: 1 }), r("LOSS", "RED", { firstBlood: false }, ["Gnar", "Vi", "Syndra", "Jinx", "Thresh"], ["Zed", "Ahri"])]);
    expect(s).toMatchObject({ games: 3, wins: 2, winrate: 67, blue: { games: 1, winrate: 100 }, red: { games: 2, winrate: 50 }, avgDragons: 2 });
    expect(s.firstBlood).toEqual({ pct: 67, winWhen: 100 });
    expect(s.ourPicks.find((c) => c.champion === "Ahri")).toMatchObject({ games: 2, winrate: 100 });
    expect(s.bansAgainstUs[0]).toMatchObject({ champion: "Zed", games: 3 });
    expect(s.opponents).toEqual([{ name: "Nova", games: 2, wins: 2, winrate: 100 }, { name: "Titans", games: 1, wins: 0, winrate: 0 }]);
    expect(scrimSummary([]).winrate).toBeNull();
  });
});
