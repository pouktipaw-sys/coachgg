// Science du jeu de Liamsi : bible de coaching, détection des conseils évidents, fiches champions,
// et relance automatique de l'IA quand son conseil est trop générique.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { BIBLE, bibleText, phaseOf, rankBand, selectFiches } from "@/lib/coaching/bible";
import { adviceSpecificity, sharpenRequest } from "@/lib/coaching/specificity";
import { setDdragonFetcher } from "@/server/riot/ddragon";
import { benchLine, championBrief, knowledgeBlock, laneMomentLine } from "@/server/analysis/gameKnowledge";
import { FACTS } from "@/lib/coaching/facts";
import { MOMENT_SYSTEM, reviewMoment, type AiClient, type MomentReview } from "@/server/analysis/ai";

describe("bible de coaching", () => {
  it("chaque fiche oppose un conseil évident à un conseil précis, et le précis passe le détecteur", () => {
    const ids = new Set<string>();
    for (const f of BIBLE) {
      expect(ids.has(f.id)).toBe(false);
      ids.add(f.id);
      expect(adviceSpecificity(f.better).specific, `${f.id} : ${f.better}`).toBe(true);
      expect(adviceSpecificity(f.obvious).specific, `${f.id} : ${f.obvious}`).toBe(false);
    }
    expect(BIBLE.length).toBeGreaterThanOrEqual(20);
  });

  it("est intégrée au prompt système de l'analyse", () => {
    expect(MOMENT_SYSTEM()).toContain("Bible de coaching");
    expect(MOMENT_SYSTEM()).toContain("[jungle-tracking]");
    expect(bibleText()).toContain("✗ Évident");
    // les exemples génériques qui tiraient l'IA vers le bas ont disparu du prompt
    expect(MOMENT_SYSTEM()).not.toContain("utiliser la minimap, garder un sort de fuite");
  });

  it("choisit les fiches selon les faits mesurés, le rôle et la phase", () => {
    const blind = selectFiches({ flags: ["blind"], role: "TOP", phase: "early", category: "VISION" }).map((f) => f.id);
    expect(blind).toContain("vision-before-entering");
    expect(blind).toContain("gank-prevention");
    const obj = selectFiches({ flags: ["objective_lost"], role: "JUNGLE", phase: "late" }).map((f) => f.id);
    expect(obj[0]).toBe("objective-setup");
    // une fiche réservée à un rôle n'est jamais proposée à un autre
    expect(selectFiches({ category: "VISION", role: "TOP", phase: "mid" }, 20).map((f) => f.id)).not.toContain("support-roam");
    expect(selectFiches({ flags: ["level"], phase: "late" }, 20).map((f) => f.id)).not.toContain("level-spikes");
  });

  it("tranches de rang et phases", () => {
    expect(rankBand("SILVER")).toBe("debutant");
    expect(rankBand("emerald")).toBe("intermediaire");
    expect(rankBand("CHALLENGER")).toBe("avance");
    expect(rankBand(null)).toBeNull();
    expect(phaseOf(5 * 60_000)).toBe("early");
    expect(phaseOf(20 * 60_000)).toBe("mid");
    expect(phaseOf(30 * 60_000)).toBe("late");
  });
});

describe("faits vérifiés du jeu", () => {
  it("chaque fait a une source sur le wiki et un identifiant unique", () => {
    expect(new Set(FACTS.map((f) => f.id)).size).toBe(FACTS.length);
    for (const f of FACTS) expect(f.source).toMatch(/^https:\/\/wiki\.leagueoflegends\.com\//);
  });
  it("timers du patch 26.x dans le prompt, plus aucun ancien timer dans les fiches", () => {
    const t = bibleText();
    expect(t).toContain("Faits vérifiés du jeu");
    expect(t).toContain("0:55"); // camps
    expect(t).toContain("Héraut de la Faille : une seule fois, à 15:00");
    expect(t).toContain("Baron Nashor à 20:00");
    const fiches = BIBLE.map((f) => [f.principle, f.fix, f.better, ...f.signs].join(" ")).join(" ");
    expect(fiches).not.toMatch(/3:00-3:30|2:45 et 3:30/); // anciens timings d'avant 26.01
    expect(fiches).not.toMatch(/Atakhan/);
  });
});

describe("repères mesurés par rang", () => {
  it("compare la partie au rang visé et au Challenger, avec le nombre de parties", async () => {
    setDdragonFetcher(async () => new Response("null", { status: 500 }));
    const seen: string[] = [];
    const lookup = async (o: { tier: string }) => (seen.push(o.tier), o.tier === "PLATINUM" ? { games: 400, csSum: 2840, goldSum: 160000, visionSum: 400, deathsSum: 2000 } : o.tier === "CHALLENGER" ? { games: 100, csSum: 840, goldSum: 45000, visionSum: 150, deathsSum: 400 } : null);
    const line = await benchLine({ champion: "Ahri", role: "MIDDLE", tier: "GOLD" }, { csPerMin: 5.8, goldPerMin: 360, visionPerMin: 0.6, deaths: 7 }, lookup);
    expect(seen).toEqual(["PLATINUM", "CHALLENGER"]);
    expect(line).toContain("Platine (rang visé), 400 parties : 7,1 sbires/min, 400 or/min");
    expect(line).toContain("Challenger, 100 parties : 8,4 sbires/min");
    expect(line).toContain("cette partie : 5,8 sbires/min");
    expect(await benchLine({ champion: null, role: null, tier: null }, null, lookup)).toBeNull();
    expect(await benchLine({ champion: null, role: "TOP", tier: null }, null, async () => null)).toBeNull();
    setDdragonFetcher(null);
  });
});

describe("détecteur de conseils évidents", () => {
  it("refuse les banalités, accepte un conseil accroché à la partie", () => {
    for (const t of ["Regarde ta minimap.", "Joue plus safe.", "Fais attention au jungler.", "Pose plus de balises.", "Reste avec ton équipe."]) expect(adviceSpecificity(t).specific, t).toBe(false);
    expect(adviceSpecificity("Regarde ta minimap plus souvent quand le jungler disparaît.").specific).toBe(false);
    expect(adviceSpecificity("Leur Lee Sin a été vu bot à 6:10 : à 6:35 il pouvait être top, recule au buisson du fleuve.").specific).toBe(true);
    // un champion de la partie compte comme accroche
    expect(adviceSpecificity("Attends que la Leona utilise son engagement avant d'avancer sur leur tireur.", ["Leona"]).anchors).toBeGreaterThanOrEqual(2);
  });
  it("reconnaît les mots accentués (« écrase », « étourdi »)", () => {
    expect(adviceSpecificity("Écrase d'abord, puis recule.").anchors).toBe(1);
    expect(adviceSpecificity("Attends que son étourdissement parte avant d'entrer.").anchors).toBe(1);
  });
  it("la relance cite le conseil et les phrases toutes faites", () => {
    const s = adviceSpecificity("Joue plus safe.");
    const msg = sharpenRequest("Joue plus safe.", s);
    expect(msg).toContain("« Joue plus safe. »");
    expect(msg).toContain("joue plus safe");
    expect(msg).toContain("coach Diamant");
  });
});

describe("fiches champions (Data Dragon)", () => {
  const champs = { data: { Malphite: { id: "Malphite", key: "54", name: "Malphite", title: "", tags: [], blurb: "", image: { full: "" } }, MonkeyKing: { id: "MonkeyKing", key: "62", name: "Wukong", title: "", tags: [], blurb: "", image: { full: "" } } } };
  const detail = (id: string, name: string) => ({
    data: {
      [id]: {
        id, key: "1", name, title: "", tags: [], blurb: "", lore: "", image: { full: "" },
        allytips: ["Conseil pour le jouer."], enemytips: ["<b>Reste</b> groupé contre son ultime."],
        passive: { name: "Bouclier", description: "", image: { full: "" } },
        info: { attack: 1, defense: 1, magic: 1, difficulty: 1 },
        spells: ["Q", "W", "E", "R"].map((k, i) => ({ id: k, name: `Sort ${k}`, description: "", cooldownBurn: i === 3 ? "130/105/80" : "8", rangeBurn: "625", image: { full: "" } })),
      },
    },
  });
  const fetcher = async (url: string) => {
    const body = url.endsWith("versions.json") ? ["15.1.1"] : url.endsWith("/champion.json") ? champs : url.includes("Malphite.json") ? detail("Malphite", "Malphite") : url.includes("MonkeyKing.json") ? detail("MonkeyKing", "Wukong") : null;
    return new Response(JSON.stringify(body), { status: body ? 200 : 404 });
  };

  it("sorts, recharges et conseils officiels ; noms Riot ou affichés", async () => {
    setDdragonFetcher(fetcher);
    const lines = await championBrief("Wukong", ["Malphite", "Inconnu"]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("Wukong (le joueur)");
    expect(lines[1]).toContain("R Sort R (recharge 130/105/80 s, portée 625)");
    expect(lines[1]).toContain("Reste groupé contre son ultime."); // HTML retiré
    setDdragonFetcher(null);
  });

  it("bloc de savoir : joueur, rang, fiches prioritaires, ennemis impliqués", async () => {
    setDdragonFetcher(fetcher);
    const k = await knowledgeBlock({ player: { champion: "MonkeyKing", role: "TOP", tier: "GOLD", division: "II" }, gameMs: 6 * 60_000, flags: ["isolated"], category: "POSITIONING", killer: "Malphite", enemies: ["Malphite"], roster: ["Malphite"], bench: async () => null });
    expect(k.text).toContain("voie du haut");
    expect(k.text).toContain("rang Or II");
    expect(k.text).toContain("début de partie");
    expect(k.text).toContain("tueur : Malphite");
    expect(k.text).toContain("Joueur Or à Émeraude");
    expect(k.fiches.length).toBeGreaterThan(0);
    expect(k.names).toContain("Malphite");
    setDdragonFetcher(null);
  });

  it("Data Dragon injoignable : pas de fiches champions, le reste est là", async () => {
    setDdragonFetcher(async () => new Response("", { status: 500 }));
    const k = await knowledgeBlock({ player: { champion: "Malphite", role: null, tier: null }, gameMs: null, roster: ["Wukong"], bench: async () => null });
    expect(k.text).toContain("Rang inconnu");
    expect(k.text).not.toContain("données officielles");
    setDdragonFetcher(null);
  });
});

describe("repère Challenger au moment de la mort", () => {
  const mine = [
    { minute: 5, gold: 1800, cs: 35, xp: 2000, goldDiff: 100, csDiff: 4, xpDiff: 0 },
    { minute: 10, gold: 3450, cs: 71, xp: 5000, goldDiff: -300, csDiff: -6, xpDiff: -200 },
  ];
  const ref = [
    { minute: 5, games: 400, gold: 1900, cs: 40, xp: 2100, goldDiff: 50, csDiff: 2, xpDiff: 10 },
    { minute: 10, games: 400, gold: 3900, cs: 84, xp: 5200, goldDiff: 150, csDiff: 5, xpDiff: 40 },
    null,
    null,
  ];
  it("compare la dernière minute de référence avant la mort", () => {
    const t = laneMomentLine(13 * 60_000, mine, ref)!;
    expect(t).toContain("à 10:00");
    expect(t).toMatch(/écart −450 or, −13 sbires/);
    expect(t).toContain("adversaire direct : −300 or");
    expect(laneMomentLine(7 * 60_000, mine, ref)).toContain("à 5:00");
  });
  it("rien avant 5 min, sans référence ou avec trop peu de parties", () => {
    expect(laneMomentLine(4 * 60_000, mine, ref)).toBeNull();
    expect(laneMomentLine(null, mine, ref)).toBeNull();
    expect(laneMomentLine(13 * 60_000, mine, [])).toBeNull();
    expect(laneMomentLine(13 * 60_000, mine, [{ ...ref[1]!, games: 5 }])).toBeNull();
  });
});

describe("relance d'un conseil trop générique", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "liamsi-know-"));
  const video = path.join(dir, "v.mp4");
  let ffmpeg = true;
  try {
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=5:duration=20", "-pix_fmt", "yuv420p", video]);
  } catch {
    ffmpeg = false;
  }
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const base: MomentReview = {
    readable: true, title: "Mort isolée", kind: "MISTAKE", category: "POSITIONING", observations: ["Image 2 : seul."],
    checklist: { wave: "?", vision: "?", numbers: "?", cooldowns: "?", position: "?" }, causes: ["Seul"], evidence: [], uncertainties: [],
    interpretation: "", alternative: null, advice: "Joue plus safe.", confidence: "LOW", confidenceReason: "", decisionImage: 2,
    drawing: { actualPath: [], saferPath: [], saferLabel: "", danger: null, enemies: [], clicks: [] },
  };
  const precise = "Leur Malphite a quitté le top à 14:10 : à 14:30 il pouvait être dans ton buisson du fleuve, recule à ta tour.";

  it.skipIf(!ffmpeg)("renvoie une fois le conseil évident à l'IA, puis garde la version précise", async () => {
    const calls: { messages: { role: string; content: unknown }[] }[] = [];
    const answers = [base, { ...base, advice: precise }];
    const client = {
      beta: { messages: { parse: async (req: { messages: { role: string; content: unknown }[] }) => (calls.push({ messages: [...req.messages] }), { model: "m", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn", parsed_output: answers[calls.length - 1], content: [{ type: "text", text: "{}" }] }) } },
    } as unknown as AiClient;
    process.env.ANALYSIS_AI_LOOKS = "0";
    const r = await reviewMoment({ video, tmp: dir, index: 0, contextStartMs: 5_000, deathMs: 15_000, gameStartOffsetMs: null, ruleObservations: [], knowledge: { text: "Savoir de jeu pour cette mort : test", names: ["Malphite"] } }, client);
    delete process.env.ANALYSIS_AI_LOOKS;
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[0]!.messages[0]!.content)).toContain("Savoir de jeu pour cette mort");
    expect(String(calls[1]!.messages.at(-1)!.content)).toContain("trop générique");
    expect(r.review.advice).toBe(precise);
    expect(r.specificity).toMatchObject({ specific: true, sharpened: 1 });
  });

  it.skipIf(!ffmpeg)("une seule relance : si la 2e réponse reste générique, on la garde (marquée non précise)", async () => {
    let n = 0;
    const client = { beta: { messages: { parse: async () => (n++, { model: "m", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn", parsed_output: base, content: [] }) } } } as unknown as AiClient;
    process.env.ANALYSIS_AI_LOOKS = "0";
    const r = await reviewMoment({ video, tmp: dir, index: 1, contextStartMs: 5_000, deathMs: 15_000, gameStartOffsetMs: null, ruleObservations: [] }, client);
    delete process.env.ANALYSIS_AI_LOOKS;
    expect(n).toBe(2);
    expect(r.specificity).toMatchObject({ specific: false, sharpened: 1 });
  });
});
