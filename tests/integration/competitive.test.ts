// Outils compétitifs : scouting (Riot simulé), carnet de matchups, comparaison haut niveau, scrims et drafts, overlay.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { RiotClient, type RiotMatch } from "@/server/riot/client";
import { setDdragonFetcher } from "@/server/riot/ddragon";
import { createScoutReport, deleteScoutReport, getScoutReport, listScoutReports } from "@/server/scouting";
import { deleteNote, notesFor, saveNote } from "@/server/notebook";
import { applyMetaRows } from "@/server/meta";
import { benchmark } from "@/server/benchmark";
import { createScrim, deleteScrim, saveDraft, teamDrafts, teamPools, teamScrims } from "@/server/scrims";
import { getOverlay, overlayData, regenerateOverlay } from "@/server/overlay";
import { createTeam } from "@/server/teams/service";
import { compactTimeline } from "@/lib/riot/timelineFacts";
import { makeUser } from "./helpers";

const champs = ["Ahri", "LeeSin", "Garen", "Jinx", "Lulu", "Zed", "Vi", "Darius", "Kaisa", "Nami"];
const roles = ["MIDDLE", "JUNGLE", "TOP", "BOTTOM", "UTILITY"];
const puuids = ["MID", "JG", ...Array.from({ length: 8 }, (_, i) => `X${i}`)];

const game = (id: string, win: boolean): RiotMatch => ({
  metadata: { matchId: id },
  info: {
    gameCreation: Date.now() - 3600_000, gameStartTimestamp: Date.now() - 3600_000, gameDuration: 1800, gameEndTimestamp: Date.now() - 1800_000,
    gameVersion: "16.23.1", queueId: 420, platformId: "EUW1",
    participants: puuids.map((p, i) => ({
      puuid: p, riotIdGameName: p, riotIdTagline: "EUW", championName: champs[i]!, championId: 100 + i, teamPosition: roles[i % 5], teamId: i < 5 ? 100 : 200,
      win: i < 5 ? win : !win, kills: 5, deaths: 2, assists: 7, totalMinionsKilled: 180, neutralMinionsKilled: i === 1 ? 120 : 0,
    })),
  },
});

/** Timeline brute : le jungler (pid 2) démarre au buff rouge et tue l'adversaire du bas à 3:20. */
const timeline = (id: string) => ({
  metadata: { matchId: id, participants: puuids },
  info: {
    frames: Array.from({ length: 21 }, (_, m) => ({
      timestamp: m * 60_000,
      events: m === 3 ? [{ type: "CHAMPION_KILL", timestamp: 200_000, position: { x: 13300, y: 2500 }, killerId: 2, victimId: 9, assistingParticipantIds: [4] }] : [],
      participantFrames: Object.fromEntries(puuids.map((_, i) => [String(i + 1), {
        position: i === 1 ? (m === 2 ? { x: 7800, y: 4100 } : { x: 5200, y: 6100 }) : { x: 7400, y: 7400 },
        totalGold: 500 + m * (i < 5 ? 420 : 380), minionsKilled: m * 7, jungleMinionsKilled: 0, xp: m * 400, level: 1 + Math.floor(m / 2),
      }])),
    })),
  },
});

function fakeRiot(calls: { timeline: number; match: number }) {
  return new RiotClient("k", async (url: string) => {
    const j = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
    const acc = /\/by-riot-id\/([^/]+)\/EUW$/.exec(url);
    if (acc) return acc[1] === "Inconnu" ? j({}, 404) : j({ puuid: acc[1] === "Jungle" ? "JG" : "MID", gameName: acc[1], tagLine: "EUW" });
    if (url.includes("/league/v4/entries/by-puuid/")) return j([{ queueType: "RANKED_SOLO_5x5", tier: "DIAMOND", rank: "I", leaguePoints: 75, wins: 120, losses: 100 }]);
    if (url.includes("/active-games/by-summoner/ME")) // partie en cours : moi (équipe 100) contre JG (Châtiment = 11) en équipe 200
      return j({ gameId: 777, gameMode: "CLASSIC", gameStartTime: Date.now(), gameLength: 0, platformId: "EUW1", participants: [{ puuid: "ME", riotId: "Moi#EUW", championId: 103, teamId: 100, spell1Id: 4, spell2Id: 14 }, { puuid: "MID", riotId: "Milieu#EUW", championId: 105, teamId: 200, spell1Id: 4, spell2Id: 12 }, { puuid: "JG", riotId: "Jungle#EUW", championId: 106, teamId: 200, spell1Id: 11, spell2Id: 4 }] });
    if (url.includes("/ids?")) return j(["EUW1_11", "EUW1_12", "EUW1_13", "EUW1_14"]);
    const tl = /\/matches\/(EUW1_\d+)\/timeline$/.exec(url);
    if (tl) return (calls.timeline++, j(timeline(tl[1]!)));
    const m = /\/matches\/(EUW1_\d+)$/.exec(url);
    if (m) return (calls.match++, j(game(m[1]!, m[1] !== "EUW1_14")));
    return j({}, 404);
  });
}

beforeAll(() => {
  setDdragonFetcher(async (url) => {
    const j = (x: unknown) => new Response(JSON.stringify(x), { status: 200 });
    if (url.endsWith("versions.json")) return j(["16.23.1"]);
    if (url.endsWith("/champion.json"))
      return j({ data: Object.fromEntries(champs.map((c, i) => [c, { id: c, key: String(100 + i), name: c === "Kaisa" ? "Kai'Sa" : c === "LeeSin" ? "Lee Sin" : c, title: "", tags: [], blurb: "", image: { full: `${c}.png` } }])) });
    return new Response("{}", { status: 404 });
  });
});
afterAll(() => setDdragonFetcher(null));

describe("scouting", () => {
  it("rapport : champions, forme, rang, habitudes du jungler, menaces ; joueur introuvable signalé ; cache des parties", async () => {
    const ana = await makeUser("Ana");
    const calls = { timeline: 0, match: 0 };
    const c = fakeRiot(calls);
    const r = await createScoutReport(ana.id, { name: "Clash", platform: "EUW1", riotIds: ["Jungle#EUW", "Milieu#EUW", "Inconnu#EUW"] }, { client: c });
    const { data } = await getScoutReport(ana.id, r.id);
    const [jg, mid, unknown] = data.players;
    expect(jg).toMatchObject({ riotId: "Jungle#EUW", mainRole: "JUNGLE", games: 4, rank: [{ tier: "DIAMOND" }] });
    expect(jg!.form!.map((f) => f.win)).toEqual([true, true, true, false]);
    expect(jg!.jungle).toMatchObject({ games: 4, startBuff: { RED: 100, BLUE: 0 }, gankLane: { BOT: 100 }, avgFirstGankSec: 200, gankSuccess: 100 });
    expect(jg!.jungle!.summary[0]).toMatch(/buff rouge dans 100 %/);
    expect(mid!.jungle).toBeNull();
    expect(mid!.champions![0]).toMatchObject({ name: "Ahri", games: 4 });
    expect(unknown).toEqual({ riotId: "Inconnu#EUW", error: "Joueur introuvable sur ce serveur." });
    expect(data.threats[0]).toMatchObject({ champion: expect.any(String), games: 4 });
    expect(calls).toEqual({ timeline: 4, match: 4 });
    // Second rapport : parties et timelines en cache
    await createScoutReport(ana.id, { name: "Clash 2", platform: "EUW1", riotIds: ["Jungle#EUW"] }, { client: c });
    expect(calls).toEqual({ timeline: 4, match: 4 });
  });

  it("visibilité : privé, partagé avec un groupe, suppression par l'auteur seulement", async () => {
    const ana = await makeUser("Ana");
    const bob = await makeUser("Bob");
    const team = await createTeam(ana.id, { name: "Équipe" });
    const c = fakeRiot({ timeline: 0, match: 0 });
    const priv = await createScoutReport(ana.id, { name: "Privé", platform: "EUW1", riotIds: ["Milieu#EUW"] }, { client: c });
    await expect(getScoutReport(bob.id, priv.id)).rejects.toMatchObject({ status: 404 });
    await expect(createScoutReport(bob.id, { name: "X", platform: "EUW1", riotIds: ["Milieu#EUW"], teamId: team.id }, { client: c })).rejects.toMatchObject({ status: 404 });
    const shared = await createScoutReport(ana.id, { name: "Partagé", platform: "EUW1", riotIds: ["Milieu#EUW"], teamId: team.id }, { client: c });
    await prisma.teamMembership.create({ data: { teamId: team.id, userId: bob.id } });
    expect((await listScoutReports(bob.id)).map((x) => x.name)).toEqual(["Partagé"]);
    await expect(deleteScoutReport(bob.id, shared.id)).rejects.toMatchObject({ status: 404 });
    await deleteScoutReport(ana.id, shared.id);
    expect(await listScoutReports(bob.id)).toEqual([]);
  });
});

describe("scouting de la partie en cours", () => {
  it("jungler adverse repéré par Châtiment, analysé, un seul rapport par partie", async () => {
    const ana = await makeUser("Ana");
    await prisma.gameIdentity.create({ data: { userId: ana.id, gameName: "Moi", tagLine: "EUW", platform: "EUW1", puuid: "ME" } });
    const calls = { timeline: 0, match: 0 };
    const c = fakeRiot(calls);
    const { scoutLiveGame } = await import("@/server/scouting");
    const r = await scoutLiveGame(ana.id, { client: c });
    expect(r).toMatchObject({ inGame: true, jungler: { riotId: "Jungle#EUW", champion: "Vi", games: 4 } });
    expect((r as { jungler: { summary: string[] } }).jungler.summary[0]).toMatch(/buff rouge/);
    const again = await scoutLiveGame(ana.id, { client: c });
    expect(again).toMatchObject({ reportId: (r as { reportId: string }).reportId });
    expect(await prisma.scoutReport.count({ where: { userId: ana.id } })).toBe(1);
    expect(calls.timeline).toBe(4);
  });
});

describe("carnet de matchups", () => {
  it("noms normalisés, notes retrouvées par identifiant numérique (application PC), types de notes, privées", async () => {
    const ana = await makeUser("Ana");
    const bob = await makeUser("Bob");
    await saveNote(ana.id, { champion: "ahri", opponent: "Zed", text: "Garder le E pour son ombre." });
    await saveNote(ana.id, { champion: "Ahri", opponent: "zed", text: "Garder le E pour l'ombre, échanger après son W." }); // remplace
    await saveNote(ana.id, { champion: "Ahri", text: "Pousser la vague avant de roam." });
    await saveNote(ana.id, { champion: "ANY", opponent: "Kai'Sa", text: "Attention à son R." });
    await expect(saveNote(ana.id, { champion: "Inventé", text: "x" })).rejects.toMatchObject({ status: 400 });
    expect(await prisma.matchupNote.count({ where: { userId: ana.id } })).toBe(3);
    const notes = await notesFor(ana.id, 100, 105); // Ahri contre Zed, identifiants Riot
    expect(notes.map((n) => [n.kind, n.text])).toEqual([["matchup", "Garder le E pour l'ombre, échanger après son W."], ["champion", "Pousser la vague avant de roam."]]);
    expect((await notesFor(ana.id, null, "kaisa"))[0]).toMatchObject({ kind: "opponent", opponentName: "Kai'Sa" });
    expect(await notesFor(bob.id, 100, 105)).toEqual([]);
    await expect(deleteNote(bob.id, notes[0]!.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe("comparaison haut niveau", () => {
  it("repères Challenger (collecte méta) face à tes parties, moment où l'avance se perd", async () => {
    const ana = await makeUser("Ana");
    // Référence : 2 parties Challenger d'Ahri au milieu
    const lane = (minute: number, goldDiff: number) => ({ championId: 100, role: "MIDDLE", minute, gold: 1000 * minute, cs: 8 * minute, xp: 400 * minute, goldDiff, csDiff: 5, xpDiff: 50 });
    for (const id of ["M1", "M2"])
      await applyMetaRows(id, "EUW1", { patch: "16.23", champs: [{ championId: 100, role: "MIDDLE", win: true }], bans: [], items: [], runes: [], matchups: [], choices: [], players: [], lanes: [lane(5, 50), lane(10, 200), lane(15, 400), lane(20, 600)] }, "CHALLENGER");
    // Tes parties : timeline compacte où tu prends du retard entre 10 et 15 min
    for (const n of [1, 2]) {
      const raw = timeline(`EUW1_9${n}`);
      raw.info.frames.forEach((f, m) => { f.participantFrames["1"]!.totalGold = 500 + m * 420 - (m > 10 ? (m - 10) * 300 : 0); });
      const ct = compactTimeline(raw as never, puuids.map((p, i) => ({ puuid: p, teamId: i < 5 ? 100 : 200, champion: champs[i]!, role: roles[i % 5]! })));
      await prisma.match.create({
        data: {
          source: "RIOT_API", riotMatchId: `EUW1_9${n}`, gameMode: "RANKED_SOLO", durationSec: 1800, gameStartAt: new Date(), timelineFacts: ct as never,
          participants: { create: puuids.map((p, i) => ({ puuid: p, userId: i === 0 ? ana.id : null, championName: champs[i]!, role: roles[i % 5] as never, teamSide: i < 5 ? 100 : 200, win: i < 5 })) },
        },
      });
    }
    const b = await benchmark(ana.id, "Ahri", "MIDDLE", "CHALLENGER");
    expect(b.ref.rows[1]).toMatchObject({ minute: 10, games: 2, gold: 10_000, goldDiff: 200 });
    expect(b.me.games).toHaveLength(2);
    expect(b.me.rows[1]).toMatchObject({ minute: 10, goldDiff: 400 });
    expect(b.me.rows[2]).toMatchObject({ minute: 15, goldDiff: -900 });
    expect(b.loss).toEqual({ from: 10, to: 15, drop: 1500 }); // écart vs référence : +200 à 10 min → −1 300 à 15 min
    expect((await benchmark(ana.id, "Ahri", "MIDDLE", "MASTER")).ref.rows.every((r) => r === null)).toBe(true);
  });
});

describe("scrims et drafts", () => {
  it("membres seulement, draft normalisée, bilan, suppression par l'auteur ou un administrateur", async () => {
    const ana = await makeUser("Ana");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const team = await createTeam(ana.id, { name: "Nova" });
    await prisma.teamMembership.create({ data: { teamId: team.id, userId: bob.id } });
    const base = { opponent: "Titans", playedAt: "2026-11-30T20:00:00Z", ourPicks: ["Garen", "lee sin", "Ahri", "Jinx", "Lulu"], theirPicks: ["Darius", "Vi", "Zed", "Kai'Sa", "Nami"], ourBans: ["Zed"], theirBans: ["Ahri"] };
    await expect(createScrim(eve.id, team.id, { ...base, side: "BLUE", result: "WIN" })).rejects.toMatchObject({ status: 404 });
    await expect(createScrim(ana.id, team.id, { ...base, side: "BLUE", result: "WIN", ourPicks: ["Inventé"] })).rejects.toMatchObject({ status: 400 });
    const s1 = await createScrim(bob.id, team.id, { ...base, side: "BLUE", result: "WIN", stats: { firstBlood: true, dragons: 3, oppDragons: 1 } });
    expect(s1.ourPicks).toEqual(["Garen", "LeeSin", "Ahri", "Jinx", "Lulu"]);
    expect(s1.theirPicks[3]).toBe("Kaisa");
    const s2 = await createScrim(ana.id, team.id, { ...base, side: "RED", result: "LOSS", stats: { firstBlood: false } });
    const { summary } = await teamScrims(bob.id, team.id);
    expect(summary).toMatchObject({ games: 2, wins: 1, blue: { winrate: 100 }, red: { winrate: 0 }, firstBlood: { pct: 50, winWhen: 100 } });
    await expect(teamScrims(eve.id, team.id)).rejects.toMatchObject({ status: 404 });
    await expect(deleteScrim(bob.id, team.id, s2.id)).rejects.toMatchObject({ status: 404 }); // ni auteur ni administrateur
    await deleteScrim(ana.id, team.id, s1.id); // administrateur du groupe
    expect((await teamScrims(ana.id, team.id)).rows.map((r) => r.id)).toEqual([s2.id]);

    const d = await saveDraft(bob.id, team.id, { name: "Draft A", side: "BLUE", picks: ["Garen", "", "Ahri", "", ""], bans: ["zed"], enemyBans: [] });
    expect(d.picks).toEqual(["Garen", "", "Ahri", "", ""]);
    expect(d.bans).toEqual(["Zed"]);
    await saveDraft(ana.id, team.id, { id: d.id, name: "Draft A2", side: "RED", picks: ["Garen", "Vi", "Ahri", "Jinx", "Lulu"], bans: [], enemyBans: [] });
    expect((await teamDrafts(ana.id, team.id)).map((x) => x.name)).toEqual(["Draft A2"]);
    const pools = await teamPools(ana.id, team.id);
    expect(pools.map((p) => p.name).sort()).toEqual(["Ana", "Bob"]);
  });
});

describe("overlay de stream", () => {
  it("jeton stable, données de session, nouveau lien qui invalide l'ancien", async () => {
    const ana = await makeUser("Ana");
    const o = await getOverlay(ana.id);
    expect((await getOverlay(ana.id)).token).toBe(o.token);
    const id = await prisma.gameIdentity.create({ data: { userId: ana.id, gameName: "Ana", tagLine: "EUW", platform: "EUW1", rank: [{ queue: "RANKED_SOLO_5x5", tier: "GOLD", division: "II", lp: 62, wins: 30, losses: 25 }] } });
    await prisma.rankSnapshot.create({ data: { identityId: id.id, queue: "RANKED_SOLO_5x5", tier: "GOLD", division: "II", lp: 40, wins: 28, losses: 25, at: new Date(Date.now() - 13 * 3600_000) } });
    for (const win of [true, true, false])
      await prisma.match.create({ data: { source: "RIOT_API", gameMode: "RANKED_SOLO", durationSec: 1700, gameStartAt: new Date(Date.now() - 3600_000), participants: { create: [{ userId: ana.id, championName: "Ahri", teamSide: 100, win, statistics: { create: { kills: 5, deaths: 2, assists: 3 } } }] } } });
    await prisma.match.create({ data: { source: "RIOT_API", gameMode: "RANKED_SOLO", durationSec: 1700, gameStartAt: new Date(Date.now() - 20 * 3600_000), participants: { create: [{ userId: ana.id, championName: "Ahri", teamSide: 100, win: false }] } } }); // hors session
    const d = await overlayData(o.token, { refresh: false });
    expect(d).toMatchObject({ name: "Ana#EUW", rank: { tier: "GOLD", lp: 62 }, lpDelta: 22, session: { games: 3, wins: 2, losses: 1, kda: 4 } });
    expect(d.recent).toHaveLength(3);
    const fresh = await regenerateOverlay(ana.id);
    expect(fresh.token).not.toBe(o.token);
    await expect(overlayData(o.token)).rejects.toMatchObject({ status: 404 });
    await expect(overlayData("court")).rejects.toMatchObject({ status: 404 });
  });
});
