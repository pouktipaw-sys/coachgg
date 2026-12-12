import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/coach/tools", () => ({
  TOOL_DEFS: [{ name: "champion_info", description: "Fiche", input_schema: { type: "object", properties: {} } }],
  runTool: vi.fn(async () => ({ content: "Ahri : fiche", isError: false, source: { id: "tool:ahri", kind: "tool", title: "Ahri", link: null } })),
}));
vi.mock("@/server/coach/context", () => ({ renderSources: () => "<donnees_autorisees/>" }));

import { coachProvider } from "@/server/coach/llm";
import { answerWithOpenAI, parseAnswer } from "@/server/coach/llmOpenAI";

const final = { answer: "Joue plus la vague.", citations: [], missingInformation: [], followUps: ["Et en jungle ?"] };
const reply = (message: object, finish = "stop") =>
  new Response(JSON.stringify({ model: "m", choices: [{ message, finish_reason: finish }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), { status: 200 });

const KEYS = ["COACH_LLM", "COACH_PROVIDER", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "COACH_OPENAI_BASE_URL", "COACH_OPENAI_MODEL", "COACH_OPENAI_API_KEY"];
let saved: Record<string, string | undefined>;
beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
  process.env.COACH_OPENAI_BASE_URL = "https://api.example.test/v1/";
  process.env.COACH_OPENAI_MODEL = "m";
  process.env.COACH_OPENAI_API_KEY = "k";
});
afterEach(() => {
  for (const k of KEYS) (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]));
});

describe("coachProvider", () => {
  it("prend l'API compatible OpenAI sans clé Anthropic", () => expect(coachProvider()).toBe("openai"));
  it("préfère Claude si sa clé existe", () => {
    process.env.ANTHROPIC_API_KEY = "x";
    expect(coachProvider()).toBe("anthropic");
    process.env.COACH_PROVIDER = "openai";
    expect(coachProvider()).toBe("openai");
  });
  it("off coupe tout", () => {
    process.env.COACH_LLM = "off";
    expect(coachProvider()).toBeNull();
  });
});

describe("parseAnswer", () => {
  it("lit un bloc ```json", () => expect(parseAnswer("```json\n" + JSON.stringify(final) + "\n```")).toEqual(final));
  it("refuse un JSON incomplet", () => expect(parseAnswer('{"answer":"x"}')).toBeNull());
});

describe("answerWithOpenAI", () => {
  it("appelle un outil puis rend la réponse JSON", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "champion_info", arguments: '{"champion":"Ahri"}' } }] }, "tool_calls"))
      .mockResolvedValueOnce(reply({ content: JSON.stringify(final) }));
    const r = await answerWithOpenAI("Ahri ?", [], [], "u1", fetchMock as unknown as typeof fetch);
    expect(r.answer).toEqual(final);
    expect(r.toolCalls).toEqual(["champion_info"]);
    expect(r.toolSources.map((s) => s.id)).toEqual(["tool:ahri"]);
    expect(r.usage.inputTokens).toBe(20);
    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    const [url, init] = calls[0]!;
    expect(url).toBe("https://api.example.test/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer k");
    const second = JSON.parse(calls[1]![1].body as string);
    expect(second.messages.at(-1)).toEqual({ role: "tool", tool_call_id: "c1", content: "Ahri : fiche" });
  });

  it("relance une fois si le JSON est mauvais", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply({ content: "Voici ma réponse" })).mockResolvedValueOnce(reply({ content: JSON.stringify(final) }));
    const r = await answerWithOpenAI("?", [], [], "u1", fetchMock as unknown as typeof fetch);
    expect(r.answer).toEqual(final);
    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect(JSON.parse(calls[1]![1].body as string).response_format).toEqual({ type: "json_object" });
  });

  it("quota dépassé → rate_limit", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 429 }));
    await expect(answerWithOpenAI("?", [], [], null, fetchMock as unknown as typeof fetch)).rejects.toMatchObject({ kind: "rate_limit" });
  });
});
