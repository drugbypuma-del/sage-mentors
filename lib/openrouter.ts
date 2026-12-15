import "server-only";

export class AIError extends Error {
  /** False when another model would fail the same way (bad or missing key). */
  canRetry: boolean;

  constructor(message: string, canRetry = true) {
    super(message);
    this.canRetry = canRetry;
  }
}

// Used for Sage's one-shot helpers (tasks, summaries, drafts). "openrouter/auto" can pick a model
// that spends the whole token limit on hidden reasoning and returns no text. This one lets us turn that off.
const HELPER_MODEL = "deepseek/deepseek-v4.1-flash";

// Tried in order, with reasoning off, when the first model is blank, slow, or unavailable.
const BACKUP_MODELS = [HELPER_MODEL, "openai/gpt-5.4"];

// The API route may run for 60 seconds. Leave the backups enough of that to answer.
const FIRST_TRY_MS = 38_000;
const TOTAL_MS = 55_000;

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

type ChatOptions = { model?: string; maxTokens?: number; noReasoning?: boolean };

/**
 * Calls OpenRouter with a full message list, switching to a backup model if the first one fails.
 * Returns the reply, the model that actually answered, and whether it was a backup.
 */
export async function chatMessages(
  messages: ChatMessage[],
  opts: ChatOptions = {},
): Promise<{ text: string; model: string; backup: boolean }> {
  const first = opts.model || process.env.OPENROUTER_MODEL || "openrouter/auto";
  const deadline = Date.now() + TOTAL_MS;
  try {
    return { ...(await askModel(first, messages, opts, FIRST_TRY_MS)), backup: false };
  } catch (firstError) {
    if (!(firstError instanceof AIError) || !firstError.canRetry) throw firstError;
    for (const model of BACKUP_MODELS) {
      const left = deadline - Date.now();
      if (model === first || left < 2_000) continue;
      console.warn("Sage AI switching to backup", { from: first, to: model });
      try {
        return { ...(await askModel(model, messages, { ...opts, noReasoning: true }, left)), backup: true };
      } catch (e) {
        if (!(e instanceof AIError)) throw e;
      }
    }
    throw firstError;
  }
}

/** One request to one model. */
async function askModel(
  model: string,
  messages: ChatMessage[],
  opts: ChatOptions,
  timeoutMs: number,
): Promise<{ text: string; model: string }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new AIError("The AI key is missing. Add OPENROUTER_API_KEY to .env.local.", false);

  let res: Response;
  try {
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001",
        "X-Title": "Sage Mentors",
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3,
        max_tokens: opts.maxTokens ?? 1200,
        ...(opts.noReasoning ? { reasoning: { effort: "none" } } : {}),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new AIError("Could not reach Sage AI. Check your internet and try again.");
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("OpenRouter error", res.status, model, detail.slice(0, 500));
    if (res.status === 401) throw new AIError("The AI key was not accepted. Check OPENROUTER_API_KEY.", false);
    if (res.status === 402) throw new AIError("The AI account is out of credits. Add credits on OpenRouter.");
    if (res.status === 400 || res.status === 404) {
      throw new AIError("That AI model isn't available right now. Pick another model and try again.");
    }
    throw new AIError("Sage AI is busy right now. Please try again in a minute.");
  }

  const data = (await res.json().catch(() => null)) as {
    model?: unknown;
    choices?: { finish_reason?: unknown; message?: { content?: unknown } }[];
    usage?: { completion_tokens?: unknown; completion_tokens_details?: { reasoning_tokens?: unknown } };
  } | null;
  const choice = data?.choices?.[0];
  const text = choice?.message?.content;
  if (typeof text !== "string" || !text.trim()) {
    console.error("OpenRouter empty reply", {
      model: data?.model ?? model,
      finishReason: choice?.finish_reason,
      completionTokens: data?.usage?.completion_tokens,
      reasoningTokens: data?.usage?.completion_tokens_details?.reasoning_tokens,
    });
    throw new AIError("Sage AI came back empty. Please try again.");
  }
  return { text: text.trim(), model: typeof data?.model === "string" ? data.model : model };
}

/** One-shot helper: a system prompt plus one user message. */
export async function chat(system: string, user: string, opts: { maxTokens?: number } = {}): Promise<string> {
  const { text } = await chatMessages(
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    { ...opts, model: HELPER_MODEL, noReasoning: true },
  );
  return text;
}

/** Pulls the first JSON object out of a model reply (handles ```json fences). */
export function extractJson<T>(text: string): T | null {
  const cleaned = text.replace(/```(?:json)?/gi, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
