import { describe, expect, it } from "vitest";
import { compNeeds, compProfile, enemyTips, teamComp, type CompChampion } from "@/lib/teamComp";

const c = (championId: number, name: string, tags: string[], info: { attack: number; defense: number; magic: number }): CompChampion => ({ championId, name, tags, info: { ...info, difficulty: 5 } });
const DARIUS = c(122, "Darius", ["Fighter", "Tank"], { attack: 9, defense: 5, magic: 1 });
const ZED = c(238, "Zed", ["Assassin"], { attack: 9, defense: 2, magic: 1 });
const JINX = c(222, "Jinx", ["Marksman"], { attack: 9, defense: 2, magic: 4 });
const LEESIN = c(64, "Lee Sin", ["Fighter", "Assassin"], { attack: 8, defense: 5, magic: 3 });
const AHRI = c(103, "Ahri", ["Mage", "Assassin"], { attack: 3, defense: 4, magic: 8 });
const ORIANNA = c(61, "Orianna", ["Mage", "Support"], { attack: 4, defense: 3, magic: 9 });
const LEONA = c(89, "Leona", ["Tank", "Support"], { attack: 4, defense: 8, magic: 3 });
const MALPHITE = c(54, "Malphite", ["Tank", "Mage"], { attack: 5, defense: 9, magic: 7 });
const KATARINA = c(55, "Katarina", ["Assassin", "Mage"], { attack: 4, defense: 3, magic: 9 });
const ALL = [DARIUS, ZED, JINX, LEESIN, AHRI, ORIANNA, LEONA, MALPHITE, KATARINA];

describe("composition d'équipe", () => {
  it("équipe tout physique, fragile, sans engagement", () => {
    const needs = compNeeds(compProfile([ZED, JINX, LEESIN]), compProfile([]));
    expect(needs.map((n) => n.need)).toEqual(["ap", "frontline", "engage"]);
  });
  it("équipe tout magique sans ligne de front", () => {
    const needs = compNeeds(compProfile([AHRI, ORIANNA, KATARINA]), compProfile([]));
    expect(needs.map((n) => n.need)).toEqual(["ad", "frontline", "engage"]);
  });
  it("équipe équilibrée : rien à signaler", () => {
    expect(compNeeds(compProfile([DARIUS, AHRI, JINX, LEONA]), compProfile([]))).toEqual([]);
  });
  it("deux assassins en face : protection", () => {
    expect(compNeeds(compProfile([DARIUS, AHRI, JINX, LEONA]), compProfile([ZED, KATARINA])).map((n) => n.need)).toEqual(["peel"]);
  });
  it("conseils contre l'équipe adverse", () => {
    expect(enemyTips(compProfile([ZED, JINX, LEESIN]))).toContain("Équipe adverse très physique : l'armure rapporte beaucoup.");
  });
  it("choix conseillés pour le rôle : champions qui comblent les manques (sans statistiques méta)", () => {
    const r = teamComp({ role: "MIDDLE", allies: [ZED, JINX, LEESIN], enemies: [], champions: ALL, taken: [238, 222, 64] });
    // Milieu : mages et assassins ; il manque des dégâts magiques, une ligne de front et un engagement.
    expect(r.picks.map((p) => p.name)).toEqual(["Ahri", "Katarina", "Orianna"]);
    expect(r.picks[0]!.fills).toEqual(["dégâts magiques"]);
  });
  it("avec la liste méta du rôle : les plus forts d'abord, à manques égaux", () => {
    const r = teamComp({ role: "TOP", allies: [ZED, JINX, LEESIN], enemies: [], champions: ALL, taken: [], pool: [{ championId: 122, winrate: 51 }, { championId: 54, winrate: 52 }] });
    expect(r.picks[0]).toMatchObject({ name: "Malphite", winrate: 52, fills: ["dégâts magiques", "ligne de front", "engagement"] });
  });
  it("champion déjà pris : jamais conseillé", () => {
    const r = teamComp({ role: "MIDDLE", allies: [ZED, JINX, LEESIN], enemies: [], champions: ALL, taken: [103] });
    expect(r.picks.map((p) => p.name)).not.toContain("Ahri");
  });
});
