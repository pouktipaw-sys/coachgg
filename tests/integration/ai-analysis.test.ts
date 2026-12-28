// Analyse IA de bout en bout avec un faux client Claude (aucun appel réel, aucun coût) :
// vraie vidéo, vrai Python/FFmpeg ; vérifie images envoyées, schéma + conseil, bilan, récap monté.
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { storage } from "@/server/storage";
import { AI_VERSION, aiDeps, type AiClient } from "@/server/analysis/ai";
import { analyzerAvailable } from "@/server/analysis/runner";
import { makeUser, uploadFile } from "./helpers";

const available = (await analyzerAvailable()).ok;
const original = aiDeps.client;

type Req = { messages: { content: string | { type: string }[] }[] };
function fakeClaude(calls: Req[]) {
  const usage = { input_tokens: 4000, output_tokens: 900, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  return {
    beta: {
      messages: {
        parse: async (req: Req) => {
          calls.push(req);
          const content = req.messages[0]!.content;
          const isMoment = Array.isArray(content) && content.some((b) => b.type === "image");
          const parsed_output = isMoment
            ? {
                readable: true,
                title: "Mort en avançant seul sans vision",
                kind: "MISTAKE",
                category: "VISION",
                observations: ["Image 4 : aucun allié visible autour du champion.", "Image 5 : deux ennemis apparaissent à droite."],
                checklist: { wave: "Vague poussée chez l'ennemi", vision: "Aucune balise visible, 3 ennemis absents de la minimap", numbers: "Seul face à 2", cooldowns: "Flash non visible", position: "Au-delà de la rivière" },
                causes: ["Avancée seul sans vision", "Alliés trop loin"],
                evidence: [
                  { claim: "Aucun allié autour", source: "image 4" },
                  { claim: "Deux ennemis arrivent", source: "image 5" },
                  { claim: "Ennemi invisible", source: "image 9" },
                ],
                uncertainties: ["Sorts de l'ennemi inconnus"],
                interpretation: "Le joueur avance dans une zone sans vision alors que ses alliés sont loin.",
                alternatives: [{ label: "Reculer vers la tourelle", move: "retreat", steps: ["4:58 : clic droit vers la tourelle"], why: "deux ennemis manquent", conditions: "si les ennemis ne sont pas visibles", limits: "l'issue n'est pas garantie" }],
                advice: "Avant d'avancer, regarde la minimap et pose une balise.",
                confidence: "MEDIUM",
                confidenceReason: "Ennemis visibles juste avant la mort.",
                decisionImage: 4,
                drawing: {
                  actualPath: [{ x: 0.5, y: 0.5 }, { x: 0.62, y: 0.42 }],
                  saferPath: [{ x: 0.5, y: 0.5 }, { x: 0.35, y: 0.7 }, { x: 1.4, y: -0.2 }],
                  saferLabel: "Reculer vers la tourelle",
                  danger: { x: 0.7, y: 0.4, r: 0.12 },
                  enemies: [{ x: 0.72, y: 0.38 }],
                  clicks: [{ x: 0.3, y: 0.75 }],
                },
              }
            : {
                summary: "Une mort évitable par manque de vision.",
                patterns: ["Avancer sans vision"],
                priorities: [
                  { title: "Vision", why: "La mort vient d'une zone sombre.", drill: "Balise avant d'entrer dans la jungle." },
                  { title: "Placement", why: "Seul loin des alliés.", drill: "Reste à portée de tes alliés." },
                  { title: "Minimap", why: "Ennemis visibles avant la mort.", drill: "Regarde la minimap toutes les 5 s." },
                ],
                nextGameGoal: "Moins de 4 morts.",
              };
          return { model: "claude-opus-5-5", usage, stop_reason: "end_turn", parsed_output };
        },
      },
    },
  } as unknown as AiClient;
}

afterEach(() => {
  aiDeps.client = original;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.ANALYSIS_AI_BUDGET_USD;
});

describe.skipIf(!available)("analyse IA (faux client Claude)", () => {
  it("chaque mort est analysée sur images : schéma + conseil, bilan IA, vidéo récap montée", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    const calls: Req[] = [];
    aiDeps.client = () => fakeClaude(calls);
    const u = await makeUser("Ana");
    const id = await uploadFile(u.id, "analysis.mp4"); // traitement → analyse → récap (worker)

    const momentCall = calls.find((c) => Array.isArray(c.messages[0]!.content))!;
    expect((momentCall.messages[0]!.content as { type: string }[]).filter((b) => b.type === "image")).toHaveLength(6);

    const rec = await prisma.recommendation.findFirstOrThrow({ where: { recordingId: id, title: "Mort en avançant seul sans vision" }, include: { annotations: true, observations: true } });
    expect(rec).toMatchObject({ status: "DRAFT", provenance: "AUTOMATIC", kind: "MISTAKE", category: "VISION", confidence: "MEDIUM", advice: "Avant d'avancer, regarde la minimap et pose une balise." });
    expect(rec.analysisVersion).toBe(`${AI_VERSION} (claude-opus-5-5)`);
    expect(rec.interpretation).toMatch(/Causes \(par ordre d'importance\) : Avancée seul sans vision ; Alliés trop loin/);
    expect(rec.interpretation).toMatch(/Incertitudes : Sorts de l'ennemi inconnus/);
    const ev = (rec.autoEvidence as { ai: { evidence: { source: string }[]; rejected: number } }).ai;
    expect(ev.evidence.map((e) => e.source)).toEqual(["image 4", "image 5"]); // « image 9 » n'existe pas : rejetée
    expect(ev.rejected).toBe(1);
    expect(rec.annotations.map((a) => `${a.type}:${a.style}`).sort()).toEqual(["click:alternative", "highlight:enemy", "path:actual", "path:alternative", "zone:danger"]);
    const alt = rec.annotations.find((a) => a.style === "alternative")!;
    expect((alt.geometry as { points: { x: number; y: number }[] }).points[2]).toEqual({ x: 1, y: 0 }); // coordonnées bornées
    expect(alt.label).toBe("Reculer vers la tourelle");

    const job = await prisma.analysisJob.findFirstOrThrow({ where: { recordingId: id, type: "ANALYZE_RECORDING" } });
    expect(job.costMicros).toBeGreaterThan(0);
    const steps = (job.result as { steps: { name: string; note?: string }[] }).steps;
    expect(steps.find((s) => s.name === "Analyse IA des moments (Claude)")!.note).toMatch(/1\/1 moment/);

    const recording = await prisma.recording.findUniqueOrThrow({ where: { id } });
    expect(recording.gameReport).toMatchObject({ source: "ai", summary: "Une mort évitable par manque de vision.", nextGameGoal: "Moins de 4 morts." });
    expect(recording.recapStatus).toBe("READY");
    const file = storage().localPath(recording.recapKey!);
    const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString());
    expect(dur).toBeGreaterThan(4 + 8); // intro + au moins un moment + bilan
    expect(await prisma.notification.count({ where: { userId: u.id, type: "recap_ready" } })).toBe(1);
  });

  it("sans clé : règles seules, bilan sans IA, récap quand même monté ; un ami n'en voit rien", async () => {
    let called = false;
    aiDeps.client = () => {
      called = true;
      return fakeClaude([]);
    };
    const u = await makeUser("Bob");
    const id = await uploadFile(u.id, "analysis.mp4");
    expect(called).toBe(false);
    const recording = await prisma.recording.findUniqueOrThrow({ where: { id } });
    expect(recording.gameReport).toMatchObject({ source: "rules" });
    expect((recording.gameReport as { priorities: unknown[] }).priorities).toHaveLength(3);
    expect(recording.recapStatus).toBe("READY");

    const friend = await makeUser("Cy");
    await prisma.sharePermission.create({ data: { recordingId: id, grantedById: u.id, granteeUserId: friend.id } });
    const { getCoachingData } = await import("@/server/video/coaching");
    const seen = await getCoachingData(friend.id, id);
    expect(seen.recording.gameReport).toBeNull();
    expect(seen.recording.recapKey).toBeNull();
  });
  it("plafond de budget : aucune requête IA si le budget du mois ne couvre pas un moment ; coûts cumulés entre relances", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    process.env.ANALYSIS_AI_BUDGET_USD = "0.05"; // moins que la réserve d'un moment (0,12 $)
    const calls: Req[] = [];
    aiDeps.client = () => fakeClaude(calls);
    const u = await makeUser("Dan");
    const id = await uploadFile(u.id, "analysis.mp4");
    expect(calls).toHaveLength(0);
    const job = await prisma.analysisJob.findFirstOrThrow({ where: { recordingId: id, type: "ANALYZE_RECORDING" } });
    const step = (job.result as { steps: { name: string; note?: string }[] }).steps.find((s) => s.name === "Analyse IA des moments (Claude)")!;
    expect(step.note).toMatch(/budget IA du mois atteint/);
    expect((await prisma.recording.findUniqueOrThrow({ where: { id } })).gameReport).toMatchObject({ source: "rules" });

    // Budget suffisant : l'IA tourne, et une relance ajoute son coût au lieu de l'écraser.
    process.env.ANALYSIS_AI_BUDGET_USD = "5";
    const { requestAnalysis } = await import("@/server/analysis/job");
    const { drain } = await import("@/worker/index");
    await requestAnalysis(id, 10);
    await drain();
    const first = (await prisma.analysisJob.findUniqueOrThrow({ where: { id: job.id } })).costMicros;
    expect(first).toBeGreaterThan(0);
    await requestAnalysis(id, 6);
    await drain();
    expect((await prisma.analysisJob.findUniqueOrThrow({ where: { id: job.id } })).costMicros).toBe(first * 2);
  }, 240_000);
});

describe.skipIf(!available)("IA : minimap agrandie", () => {
  it("avec la zone minimap connue, Claude reçoit aussi la minimap agrandie (7e image)", async () => {
    const { reviewMoment } = await import("@/server/analysis/ai");
    const { mkdtemp, rm } = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const { fixture } = await import("./helpers");
    const calls: Req[] = [];
    const tmp = await mkdtemp(path.join(os.tmpdir(), "ai-mm-"));
    try {
      await reviewMoment(
        { video: fixture("analysis.mp4"), tmp, index: 0, contextStartMs: 3000, deathMs: 13_000, gameStartOffsetMs: null, ruleObservations: ["test"], minimap: { x: 0.78, y: 0.66, w: 0.19, h: 0.33 } },
        fakeClaude(calls),
      );
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
    const blocks = calls[0]!.messages[0]!.content as { type: string; text?: string }[];
    expect(blocks.filter((b) => b.type === "image")).toHaveLength(7);
    expect(blocks.some((b) => b.text?.startsWith("Minimap agrandie"))).toBe(true);
  });
});
