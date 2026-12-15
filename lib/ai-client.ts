import type { ChannelId } from "./channels";
import type { DraftTask, OrganizedDump } from "./types";
import type { AIModelId, ChatTurn } from "./ai-models";

type AIRequest =
  | { mode: "summarize"; channel: ChannelId }
  | { mode: "tasks"; input: string }
  | { mode: "draft"; input: string; kind: "parent" | "curriculum" | "other" }
  | { mode: "organize"; input: string }
  | { mode: "pulse" }
  | { mode: "chat"; messages: ChatTurn[]; model: AIModelId };

type AIResponse = { text?: string; model?: string; backup?: boolean; tasks?: DraftTask[]; organized?: OrganizedDump };

export async function askAI(body: AIRequest): Promise<AIResponse> {
  let res: Response;
  try {
    res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not reach Sage AI. Check your internet and try again.");
  }
  const json = (await res.json().catch(() => ({}))) as AIResponse & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Sage AI had a hiccup. Please try again.");
  return json;
}
