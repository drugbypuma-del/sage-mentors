import "server-only";

export class AIError extends Error {}

export async function chat(system: string, user: string, opts: { maxTokens?: number } = {}): Promise<string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new AIError("The AI key is missing. Add OPENROUTER_API_KEY to .env.local.");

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
        model: process.env.OPENROUTER_MODEL || "openrouter/auto",
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.3,
        max_tokens: opts.maxTokens ?? 1200,
      }),
      cache: "no-store",
    });
  } catch {
    throw new AIError("Could not reach Sage AI. Check your internet and try again.");
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("OpenRouter error", res.status, detail.slice(0, 500));
    if (res.status === 401) throw new AIError("The AI key was not accepted. Check OPENROUTER_API_KEY.");
    if (res.status === 402) throw new AIError("The AI account is out of credits. Add credits on OpenRouter.");
    throw new AIError("Sage AI is busy right now. Please try again in a minute.");
  }

  const data = (await res.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null;
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new AIError("Sage AI came back empty. Please try again.");
  return text.trim();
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
