// Enquêteur IA : Claude demande lui-même des images (instants et zooms) avant de conclure.
// Faux client (aucun appel réel) ; vraie vidéo de test générée par FFmpeg.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { lookPlan, proposalFromReview, reviewMoment, type AiClient, type MomentReview } from "@/server/analysis/ai";
import type { Proposal } from "@/lib/analysis/rules";

const dir = mkdtempSync(path.join(tmpdir(), "liamsi-ai-"));
const video = path.join(dir, "v.mp4");
let ffmpeg = true;
try {
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=10:duration=40", "-pix_fmt", "yuv420p", video]);
} catch {
  ffmpeg = false;
}
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const review: MomentReview = {
  readable: true,
  title: "Mort après une avancée sans Flash",
  kind: "MISTAKE",
  category: "POSITIONING",
  observations: ["Image 7 : Flash en recharge."],
  checklist: { wave: "poussée", vision: "aucune balise", numbers: "1 contre 2", cooldowns: "Flash en recharge", position: "rivière" },
  causes: ["Avancée sans Flash"],
  evidence: [
    { claim: "Flash en recharge", source: "image 7" },
    { claim: "Ennemis absents", source: "image 8" },
  ],
  uncertainties: [],
  interpretation: "Le joueur avance alors que Flash est en recharge.",
  alternatives: [{ label: "Attendre Flash", move: "wait", steps: ["12:40 : attends Flash avant d'avancer"], why: "sans Flash tu ne peux pas fuir", conditions: "vague poussée", limits: "perte de pression" }],
  advice: "Regarde ton Flash avant d'avancer.",
  confidence: "MEDIUM",
  confidenceReason: "HUD lisible.",
  decisionImage: 7,
  drawing: { actualPath: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.4 }], saferPath: [], saferLabel: "", danger: null, enemies: [], clicks: [] },
};

type Req = { messages: { role: string; content: unknown }[]; tools?: { name: string }[] };

describe("lookPlan", () => {
  it("borne les instants dans [-60 s, +2 s] et 4 images au plus ; minimap sans zone → image entière", () => {
    const p = lookPlan(
      [
        { secondes: -200, zoom: "hud" },
        { secondes: 10, zoom: "minimap" },
        { secondes: -5, zoom: "bizarre" },
        { secondes: -1, zoom: "centre" },
        { secondes: -2, zoom: "plein" },
      ],
      70_000,
      false,
    );
    expect(p).toEqual([
      { ms: 10_000, zoom: "hud", wanted: "hud" },
      { ms: 72_000, zoom: "plein", wanted: "minimap" },
      { ms: 65_000, zoom: "plein", wanted: "plein" },
      { ms: 69_000, zoom: "centre", wanted: "centre" },
    ]);
  });
});

describe.skipIf(!ffmpeg)("enquête de l'IA", () => {
  it("donne les images demandées, numérotées à la suite, puis rend la réponse finale ; coût cumulé", async () => {
    const calls: Req[] = [];
    const usage = { input_tokens: 3000, output_tokens: 500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const client = {
      beta: {
        messages: {
          parse: async (req: Req) => {
            calls.push(JSON.parse(JSON.stringify({ messages: req.messages, tools: req.tools })));
            if (calls.length === 1)
              return {
                model: "claude-opus-5-5",
                usage,
                stop_reason: "tool_use",
                parsed_output: null,
                content: [{ type: "tool_use", id: "t1", name: "regarder", input: { vues: [{ secondes: -3, zoom: "hud" }, { secondes: -25, zoom: "plein" }], pourquoi: "Flash disponible ?" } }],
              };
            return { model: "claude-opus-5-5", usage, stop_reason: "end_turn", parsed_output: review, content: [] };
          },
        },
      },
    } as unknown as AiClient;
    const r = await reviewMoment({ video, tmp: dir, index: 0, contextStartMs: 15_000, deathMs: 30_000, gameStartOffsetMs: null, ruleObservations: [] }, client);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.tools?.map((t) => t.name)).toEqual(["regarder"]);
    // « strict » + schéma de réponse = demande refusée par l'API (400, grammaire trop grosse).
    expect(calls[0]!.tools?.some((t) => "strict" in t && t.strict)).toBe(false);
    const results = calls[1]!.messages[2]!.content as { type: string; content: { type: string; text?: string }[] }[];
    expect(results[0]!.type).toBe("tool_result");
    const texts = results[0]!.content.filter((b) => b.type === "text").map((b) => b.text);
    expect(texts[0]).toMatch(/^Image 7 — .*-3\.0 s.*zoom hud/);
    expect(texts[1]).toMatch(/^Image 8 — .*-25\.0 s.*zoom plein/);
    expect(results[0]!.content.filter((b) => b.type === "image")).toHaveLength(2);
    expect(r.times.slice(6)).toEqual([27_000, 5_000]);
    expect(r.zooms.slice(6)).toEqual(["hud", "plein"]);
    expect(r.looks).toEqual([{ atMs: [27_000, 5_000], zoom: ["hud", "plein"], why: "Flash disponible ?" }]);
    expect(r.costMicros).toBeGreaterThan(0);

    // Image de décision zoomée (hud) : pas de dessin sur l'écran, décision sur la dernière image entière.
    const base = { recommendation: { contextStartMs: 15_000, endMs: 34_000, decisionMs: 28_000, observations: [] }, annotations: [], evidence: { type: "grey_screen" }, sheet: null } as unknown as Proposal;
    const p = proposalFromReview(base, r.review, r.times, r.model, 40_000, { zooms: r.zooms, looks: r.looks })!;
    expect(p.annotations).toEqual([]);
    expect(p.recommendation.decisionMs).toBe(r.times[5]);
    expect((p.evidence as { ai: { investigation: unknown[] } }).ai.investigation).toHaveLength(1);
    expect(p.recommendation.confidence).toBe("MEDIUM"); // images 7 et 8 existent : preuves valides
  });

  it("sans tours d'enquête (ANALYSIS_AI_LOOKS=0) : pas d'outil, une seule requête", async () => {
    process.env.ANALYSIS_AI_LOOKS = "0";
    const calls: Req[] = [];
    const client = {
      beta: { messages: { parse: async (req: Req) => (calls.push(req), { model: "claude-opus-5-5", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn", parsed_output: { ...review, decisionImage: 3 }, content: [] }) } },
    } as unknown as AiClient;
    try {
      await reviewMoment({ video, tmp: dir, index: 1, contextStartMs: 15_000, deathMs: 30_000, gameStartOffsetMs: null, ruleObservations: [] }, client);
    } finally {
      delete process.env.ANALYSIS_AI_LOOKS;
    }
    expect(calls).toHaveLength(1);
    expect(calls[0]!.tools).toBeUndefined();
  });
});
