// Models offered in the Ask AI workspace. The server only accepts IDs from this list.
export const AI_MODELS = [
  { id: "openrouter/auto", label: "Auto — Best for task" },
  { id: "anthropic/claude-sonnet-4.6", label: "Claude Sonnet 4.6" },
  { id: "openai/gpt-5.4", label: "GPT-5.4" },
  { id: "google/gemini-3.1-pro-preview", label: "Gemini 3.1 Pro" },
  { id: "x-ai/grok-4", label: "Grok 4" },
] as const;

export type AIModelId = (typeof AI_MODELS)[number]["id"];

export const DEFAULT_MODEL: AIModelId = "openrouter/auto";

export function isAIModelId(v: unknown): v is AIModelId {
  return AI_MODELS.some((m) => m.id === v);
}

/** Friendly name for a model ID. Unknown IDs (e.g. what Auto picked) are shown as-is. */
export function modelLabel(id: string): string {
  return AI_MODELS.find((m) => m.id === id)?.label ?? id;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}
