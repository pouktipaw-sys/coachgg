import { describe, expect, it } from "vitest";
import { nextItem, overlayData, skillToLevel } from "../../desktop/src/overlay";
import { pickLoadout } from "../../desktop/src/liveclient";

const lv = (Q: number, W: number, E: number, R: number) => ({ Q, W, E, R });

describe("fenêtre en jeu (tes infos seulement)", () => {
  it("sort à monter : un point dans chaque sort au début, ultime dès que possible, puis la priorité", () => {
    expect(skillToLevel("Q>E>W", lv(0, 0, 0, 0), 1)).toBe("Q");
    expect(skillToLevel("Q>E>W", lv(1, 0, 0, 0), 2)).toBe("E");
    expect(skillToLevel("Q>E>W", lv(1, 0, 1, 0), 3)).toBe("W");
    expect(skillToLevel("Q>E>W", lv(1, 1, 1, 0), 4)).toBe("Q");
    expect(skillToLevel("Q>E>W", lv(3, 1, 1, 0), 6)).toBe("R");
    expect(skillToLevel("Q>E>W", lv(3, 1, 1, 1), 6)).toBeNull(); // aucun point à dépenser
    expect(skillToLevel("Q>E>W", lv(5, 1, 3, 1), 11)).toBe("R");
    expect(skillToLevel("Q>E>W", lv(5, 1, 3, 2), 12)).toBe("E"); // Q au maximum
    expect(skillToLevel(null, lv(2, 1, 1, 0), 5)).toBe("Q"); // sans ordre conseillé : Q > W > E
  });

  it("prochain objet absent de l'inventaire", () => {
    const b = { items: [{ itemId: 3089, name: "Coiffe" }, { itemId: 3020, name: "Bottes" }, { itemId: 3157, name: "Sablier" }] };
    expect(nextItem(b, [3089])?.name).toBe("Bottes");
    expect(nextItem(b, [3089, 3020, 3157])).toBeNull();
    expect(nextItem(null, [])).toBeNull();
  });

  it("données affichées : sbires/min contre l'objectif après 3 min, rien hors partie", () => {
    const stats = { gameTimeSec: 600, level: 6, gold: 900, kills: 2, deaths: 1, assists: 3, cs: 70, csPerMin: 7, wards: 3 };
    const o = overlayData(stats, { abilities: lv(3, 1, 1, 0), items: [3089] }, { ddVersion: "16.23.1", skillOrder: "Q>E>W", items: [{ itemId: 3089, name: "Coiffe" }, { itemId: 3020, name: "Bottes" }], csTarget: { perMin: 6.5, tier: "GOLD", games: 400 } });
    expect(o).toMatchObject({ inGame: true, skillNow: "R", nextItem: { itemId: 3020, icon: "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/3020.png" }, cs: { perMin: 7, target: 6.5, ahead: true }, kda: "2/1/3" });
    expect(overlayData({ ...stats, gameTimeSec: 100 }, null, null).cs).toBeNull();
    expect(overlayData(null, null, null).inGame).toBe(false);
  });

  it("lit TES sorts et TON inventaire, jamais ceux d'un autre joueur", () => {
    const active = { riotId: "Moi#EUW", abilities: { Q: { abilityLevel: 2 }, W: { abilityLevel: 1 }, E: { abilityLevel: 0 }, R: { abilityLevel: 0 }, Passive: {} } };
    const list = [{ riotId: "Ennemi#EUW", items: [{ itemID: 1 }] }, { riotId: "Moi#EUW", items: [{ itemID: 3089 }, { itemID: 0 }] }];
    expect(pickLoadout(active, list)).toEqual({ abilities: { Q: 2, W: 1, E: 0, R: 0 }, items: [3089] });
    expect(pickLoadout({ riotId: "Absent#EUW", abilities: {} }, list)).toBeNull();
  });
});
