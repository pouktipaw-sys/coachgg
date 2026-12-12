// Coach IA via une API compatible OpenAI (Groq, Ollama, OpenRouter, Gemini…), sans dépendance :
// même consignes, mêmes outils et même format de réponse que le mode Claude (llm.ts).
// Configuration : COACH_OPENAI_BASE_URL, COACH_OPENAI_MODEL, COACH_OPENAI_API_KEY (vide pour Ollama).
import type { Source } from "./context";
import { renderSources } from "./context";
import { CoachLlmError, OutputSchema, SYSTEM, type HistoryTurn, type LlmUsage } from "./llm";
import type { CoachAnswer } from "./rules";
import { runTool, TOOL_DEFS } from "./tools";

const MAX_TOOL_ROUNDS = 6;
const TIMEOUT_MS = 120_000;

// Le format de réponse est imposé par la consigne (tous les fournisseurs ne gèrent pas un schéma strict).
const FORMAT = `

Format de sortie OBLIGATOIRE pour ta réponse finale : un unique objet JSON, sans texte autour ni bloc de code :
{"answer": string, "citations": [{"sourceId": string, "quote": string}], "missingInformation": [string], "followUps": [string]}`;

type Msg =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type Completion = {
  model?: string;
  choices: { message: { content: string | null; tool_calls?: ToolCall[] }; finish_reason: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
};

const TOOLS = TOOL_DEFS.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.input_schema } }));

export function openAIConfig() {
  return {
    baseUrl: (process.env.COACH_OPENAI_BASE_URL ?? "").trim().replace(/\/+$/, ""),
    model: (process.env.COACH_OPENAI_MODEL ?? "").trim(),
    apiKey: (process.env.COACH_OPENAI_API_KEY ?? "").trim(),
  };
}

/** Extrait l'objet JSON de la réponse (tolère un bloc ```json ou du texte autour). */
export function parseAnswer(text: string | null): CoachAnswer | null {
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const r = OutputSchema.safeParse(JSON.parse(text.slice(start, end + 1)));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

async function complete(body: Record<string, unknown>, fetchImpl: typeof fetch): Promise<Completion> {
  const { baseUrl, apiKey } = openAIConfig();
  let res: Response;
  try {
    res = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new CoachLlmError("unavailable", "Service d'IA injoignable.");
  }
  if (res.status === 429) throw new CoachLlmError("rate_limit", "Limite de requêtes de l'IA atteinte (quota gratuit ?).");
  if (res.status === 401 || res.status === 403) throw new CoachLlmError("auth", "Clé API de l'IA invalide ou non autorisée.");
  if (res.status === 400) throw new CoachLlmError("invalid_output", `Requête refusée par l'API : ${(await res.text()).slice(0, 300)}`);
  if (!res.ok) throw new CoachLlmError("unavailable", `Service d'IA indisponible (${res.status}).`);
  return (await res.json()) as Completion;
}

export async function answerWithOpenAI(
  question: string,
  sources: Source[],
  history: HistoryTurn[],
  userId: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<{ answer: CoachAnswer; usage: LlmUsage; toolSources: Source[]; toolCalls: string[] }> {
  const { model } = openAIConfig();
  const messages: Msg[] = [
    { role: "system", content: SYSTEM + FORMAT },
    { role: "user", content: renderSources(sources) },
    ...history.slice(-10).map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: question },
  ];
  // Coût inconnu (gratuit ou tarif propre au fournisseur) : non compté dans le budget mensuel.
  const usage: LlmUsage = { model, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costMicros: null };
  const toolSources: Source[] = [];
  const toolCalls: string[] = [];
  let retried = false;

  for (let round = 0; ; round++) {
    const withTools = !!userId && round < MAX_TOOL_ROUNDS;
    let r: Completion;
    try {
      r = await complete(
        {
          model,
          messages,
          max_tokens: 4000,
          temperature: 0.3,
          // Les fournisseurs refusent souvent outils + format JSON ensemble : le format JSON seulement sans outils.
          ...(withTools ? { tools: TOOLS, tool_choice: "auto" } : { response_format: { type: "json_object" } }),
        },
        fetchImpl,
      );
    } catch (e) {
      throw Object.assign(e as Error, { usage: round ? usage : null });
    }
    if (r.model) usage.model = r.model;
    usage.inputTokens += r.usage?.prompt_tokens ?? 0;
    usage.outputTokens += r.usage?.completion_tokens ?? 0;
    usage.cacheReadTokens += r.usage?.prompt_tokens_details?.cached_tokens ?? 0;

    const choice = r.choices?.[0];
    if (!choice) throw Object.assign(new CoachLlmError("invalid_output", "Réponse de l'IA vide."), { usage });
    const calls = choice.message.tool_calls ?? [];

    if (calls.length && withTools) {
      messages.push({ role: "assistant", content: choice.message.content ?? null, tool_calls: calls });
      const results = await Promise.all(
        calls.map(async (c) => {
          toolCalls.push(c.function.name);
          let input: unknown = {};
          try {
            input = JSON.parse(c.function.arguments || "{}");
          } catch {
            return { id: c.id, content: "Arguments JSON invalides." };
          }
          const out = await runTool(userId!, c.function.name, input);
          if (out.source && !toolSources.some((s) => s.id === out.source!.id) && !sources.some((s) => s.id === out.source!.id)) toolSources.push(out.source);
          return { id: c.id, content: out.isError ? `Erreur : ${out.content}` : out.content };
        }),
      );
      for (const x of results) messages.push({ role: "tool", tool_call_id: x.id, content: x.content });
      continue;
    }

    const answer = parseAnswer(choice.message.content);
    if (answer) return { answer, usage, toolSources, toolCalls };
    if (choice.finish_reason === "length") throw Object.assign(new CoachLlmError("invalid_output", "Réponse de l'IA incomplète."), { usage });
    // Une seule relance : on redemande le JSON, sans outils.
    if (retried) throw Object.assign(new CoachLlmError("invalid_output", "Réponse de l'IA incomplète ou mal formée."), { usage });
    retried = true;
    messages.push({ role: "assistant", content: choice.message.content ?? "" });
    messages.push({ role: "user", content: "Réécris ta réponse finale uniquement sous la forme de l'objet JSON demandé." });
    round = MAX_TOOL_ROUNDS - 1; // le tour suivant se fait sans outils, en format JSON
  }
}
