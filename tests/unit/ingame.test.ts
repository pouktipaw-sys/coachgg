import { describe, expect, it } from "vitest";
import { addMark, flashSlot, goldDiff, markTimers, objectiveTimers, type GoldDiff, type ScoreboardPlayer } from "../../desktop/src/ingame";
import { overlayData } from "../../desktop/src/overlay";

const overlayDataTable = (gold: GoldDiff | null) => ({ gold, timers: [] });

const sp = (one: string, two: string) => ({ summonerSpellOne: { displayName: one }, summonerSpellTwo: { displayName: two } });
const items = (...prices: number[]) => prices.map((price, i) => ({ itemID: 1000 + i, price, count: 1 }));
const list: ScoreboardPlayer[] = [
  { riotId: "Moi#EUW", championName: "Ahri", team: "ORDER", position: "MIDDLE", items: items(3000, 1100), summonerSpells: sp("Saut éclair", "Embrasement") },
  { riotId: "Allie#EUW", championName: "Jinx", team: "ORDER", position: "BOTTOM", items: items(2500), summonerSpells: sp("Soins", "Saut éclair") },
  { riotId: "Eux#EUW", championName: "Zed", team: "CHAOS", position: "MIDDLE", items: items(2600), summonerSpells: sp("Embrasement", "Saut éclair") },
  { riotId: "Eux2#EUW", championName: "Darius", team: "CHAOS", position: "TOP", items: items(3300), summonerSpells: sp("Saut éclair", "Téléportation") },
];

describe("fenêtre en jeu : écart d'or (objets visibles)", () => {
  it("équipe et adversaire de voie", () => {
    const g = goldDiff({ riotId: "Moi#EUW" }, list)!;
    expect(g.myTeamGold).toBe(6600);
    expect(g.enemyTeamGold).toBe(5900);
    expect(g.team).toBe(700);
    expect(g.lane).toBe(1500); // Ahri 4100 contre Zed 2600
    expect(g.laneOpponent).toBe("Zed");
  });
  it("joueur introuvable : rien", () => expect(goldDiff({ riotId: "Inconnu#X" }, list)).toBeNull());
  it("pas affiché avant 2 minutes", () => {
    const stats = { gameTimeSec: 90, level: 1, gold: 500, kills: 0, deaths: 0, assists: 0, cs: 0, csPerMin: 0, wards: 0 };
    expect(overlayData(stats, null, null, overlayDataTable(goldDiff({ riotId: "Moi#EUW" }, list))).gold).toBeNull();
    expect(overlayData({ ...stats, gameTimeSec: 600 }, null, null, overlayDataTable(goldDiff({ riotId: "Moi#EUW" }, list))).gold?.team).toBe(700);
  });
});

describe("fenêtre en jeu : objectifs (annonces publiques)", () => {
  it("premier dragon à 5:00, affiché 90 s avant", () => {
    expect(objectiveTimers([], 200, "ORDER")).toEqual([]);
    expect(objectiveTimers([], 240, "ORDER")).toEqual([{ key: "dragon", label: "Dragon", detail: undefined, remainingSec: 60, kind: "objective" }]);
    expect(objectiveTimers([], 320, "ORDER")[0]).toMatchObject({ key: "dragon", detail: "en vie", remainingSec: 0 });
  });
  it("dragon tué à 6:00 → réapparition à 11:00", () => {
    const t = objectiveTimers([{ name: "DragonKill", gameTimeMs: 360_000 }], 600, "ORDER");
    expect(t.find((x) => x.key === "dragon")?.remainingSec).toBe(60);
  });
  it("héraut tué : ne revient pas", () => {
    expect(objectiveTimers([{ name: "HeraldKill", gameTimeMs: 850_000 }], 900, "ORDER").find((x) => x.key === "herald")).toBeUndefined();
  });
  it("inhibiteur ennemi détruit : 5 min", () => {
    const t = objectiveTimers([{ name: "InhibKilled", gameTimeMs: 1_500_000, victim: "Barracks_T2_L2" }], 1600, "ORDER");
    expect(t.find((x) => x.kind === "inhib")).toMatchObject({ label: "Inhibiteur ennemi milieu", remainingSec: 200 });
    expect(t.find((x) => x.key === "herald")).toBeUndefined(); // parti à 19:45
    expect(t.find((x) => x.key === "baron")).toMatchObject({ detail: "en vie" });
  });
});

describe("fenêtre en jeu : minuteurs saisis par le joueur", () => {
  it("Saut éclair de l'ennemi : bon emplacement, 5 min", () => {
    expect(flashSlot(list, "ORDER", "MIDDLE")).toBe(2);
    expect(flashSlot(list, "ORDER", "TOP")).toBe(1);
    const marks = addMark([], { kind: "spell", position: "MIDDLE", slot: 2, atSec: 600 });
    expect(markTimers(marks, list, "ORDER", 700)).toEqual([{ key: "spell:MIDDLE:2", label: "Saut éclair · Zed", detail: "Milieu", remainingSec: 200, kind: "spell" }]);
    expect(markTimers(marks, list, "ORDER", 901)).toEqual([]);
  });
  it("une nouvelle marque remplace l'ancienne ; buffs ennemis", () => {
    let m = addMark([], { kind: "buff", buff: "blue", atSec: 100 });
    m = addMark(m, { kind: "buff", buff: "blue", atSec: 200 });
    m = addMark(m, { kind: "spell", position: "TOP", slot: 2, atSec: 200 });
    expect(m).toHaveLength(2);
    expect(markTimers(m, list, "ORDER", 260)).toEqual([
      { key: "buff:blue", label: "Buff bleu ennemi", remainingSec: 240, kind: "buff" },
      { key: "spell:TOP:2", label: "Téléportation · Darius", detail: "Haut", remainingSec: 300, kind: "spell" },
    ]);
  });
});
