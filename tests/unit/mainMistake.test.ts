import { describe, expect, it } from "vitest";
import { homeAction } from "@/lib/homeAction";
import { mainMistake, type MistakeInput } from "@/lib/mainMistake";

const base: MistakeInput = { role: "MIDDLE", gameMode: "RANKED_SOLO", durationSec: 1800, offsetMs: null, moments: [], macro: [], components: [] };
const moment = (o: object = {}) => ({ kind: "MISTAKE", provenance: "AUTOMATIC", status: "DRAFT", confidence: "LOW", autoEvidence: {}, title: "Seul dans la rivière", interpretation: "Tu avances sans vision.", advice: "Attends ton jungler.", contextStartMs: 90_000, decisionMs: 100_000, ...o });
const macro = (flag: string, t: number) => ({ kind: "X", flag, t, title: flag, observations: ["fait"], advice: "conseil" });
const comp = (key: "resources" | "vision" | "risk", score: number) => ({ key, available: true, score, display: "4.2 CS/min" });

describe("erreur n°1", () => {
  it("rien de net : aucune erreur inventée", () => {
    expect(mainMistake(base)).toBeNull();
    expect(mainMistake({ ...base, components: [comp("resources", 5), comp("vision", 8)] })).toBeNull();
    expect(mainMistake({ ...base, moments: [moment({ kind: "DEATH" }), moment({ kind: "GOOD_ACTION" }), moment({ status: "REJECTED" }), moment({ advice: " " })] })).toBeNull();
  });
  it("vidéo d'abord, la plus coûteuse ; temps de jeu calé sur le début de la partie", () => {
    const m = mainMistake({ ...base, offsetMs: 10_000, macro: [macro("bad_back", 60_000)], moments: [moment(), moment({ title: "Dragon perdu", decisionMs: 700_000, contextStartMs: 690_000, status: "PUBLISHED", autoEvidence: { flags: ["objective_lost"] } })] });
    expect(m).toMatchObject({ source: "video", title: "Dragon perdu", clock: "11:30", videoMs: 690_000, toConfirm: false });
    expect(mainMistake({ ...base, moments: [moment()] })).toMatchObject({ clock: null, toConfirm: true });
  });
  it("puis la chronologie, ouverte dans la vidéo si elle est calée", () => {
    const i = { ...base, macro: [macro("cs_drop", 300_000), macro("bad_back", 900_000)], components: [comp("vision", 1)] };
    expect(mainMistake(i)).toMatchObject({ source: "timeline", title: "bad_back", clock: "15:00", videoMs: null });
    expect(mainMistake({ ...i, offsetMs: 20_000 })?.videoMs).toBe(910_000);
  });
  it("puis la note, selon le rôle ; jamais en ARAM ni sur une partie écourtée", () => {
    const components = [comp("resources", 2), comp("vision", 3)];
    expect(mainMistake({ ...base, components })).toMatchObject({ source: "stats", title: "Pas assez de sbires tués", detail: "4,2 sbires/min · noté 2/10 sur cette partie" });
    expect(mainMistake({ ...base, role: "UTILITY", components })?.title).toBe("Pas assez de vision");
    expect(mainMistake({ ...base, role: "JUNGLE", components: [comp("resources", 2)] })?.title).toContain("camps");
    expect(mainMistake({ ...base, gameMode: "ARAM", components })).toBeNull();
    expect(mainMistake({ ...base, durationSec: 400, components })).toBeNull();
  });
});

describe("le bouton de l'accueil", () => {
  const steps = (done: boolean) => [{ key: "riot", text: "", href: "/app/onboarding", done }];
  const links = { match: "/app/matches/m", video: "/app/videos/v" };
  it("suit la situation du joueur", () => {
    const mistake = mainMistake({ ...base, moments: [moment()] })!;
    expect(homeAction(null, steps(false)).href).toBe("/app/onboarding");
    expect(homeAction(null, steps(true)).href).toBe("/app/videos/upload");
    expect(homeAction({ mistake, recording: { status: "READY" }, links }, []).href).toBe("/app/videos/v?t=90000");
    expect(homeAction({ mistake, recording: { status: "PROCESSING" }, links }, []).href).toBe("/app/matches/m#bilan");
    expect(homeAction({ mistake: null, recording: null, links }, []).label).toBe("Voir ma game en détail");
  });
});
