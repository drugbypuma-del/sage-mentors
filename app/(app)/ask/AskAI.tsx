"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bot, Check, ListChecks, MessageCircle, Plus, Send } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { askAI } from "@/lib/ai-client";
import { AI_MODELS, DEFAULT_MODEL, isAIModelId, modelLabel, type AIModelId } from "@/lib/ai-models";
import type { DraftTask } from "@/lib/types";
import { useMe } from "@/components/providers";
import { SimpleText } from "@/components/SimpleText";
import { TaskPreview } from "@/components/TaskPreview";
import { Avatar, ErrorNote, Spinner } from "@/components/ui";

interface Turn {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** The model that actually answered (assistant turns). */
  model?: string;
  /** The model picked in the dropdown when this was asked (assistant turns). */
  picked?: AIModelId;
}

interface TaskState {
  loading: boolean;
  tasks?: DraftTask[];
  error?: string;
  runId: number;
}

const CHAT_KEY = "sm-ask-chat";
const MODEL_KEY = "sm-ask-model";

const EXAMPLES = [
  "Brainstorm 5 fun icebreakers for a group of 15-year-olds",
  "Research ideas: how do great teen mentorship programs keep kids coming back?",
  "Draft a simple 6-week plan for a leadership workshop series",
];

function answeredBy(t: Turn): string {
  if (!t.picked || t.picked === "openrouter/auto") {
    return t.model && t.model !== "openrouter/auto" ? `Auto → ${modelLabel(t.model)}` : "Auto";
  }
  return modelLabel(t.picked);
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function AskAI() {
  const me = useMe();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [model, setModel] = useState<AIModelId>(DEFAULT_MODEL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState<Record<string, "posting" | "done" | "error">>({});
  const [taskStates, setTaskStates] = useState<Record<string, TaskState>>({});
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const restored = useRef(false);

  // Bring back this tab's conversation and your last model choice.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(CHAT_KEY);
      if (saved) setTurns(JSON.parse(saved) as Turn[]);
      const m = localStorage.getItem(MODEL_KEY);
      if (isAIModelId(m)) setModel(m);
    } catch {
      // Storage blocked: start fresh.
    }
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    try {
      sessionStorage.setItem(CHAT_KEY, JSON.stringify(turns));
    } catch {
      // ignore
    }
  }, [turns]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [turns.length, busy]);

  const pickModel = (m: AIModelId) => {
    setModel(m);
    try {
      localStorage.setItem(MODEL_KEY, m);
    } catch {
      // ignore
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const userTurn: Turn = { id: newId(), role: "user", content: text };
    const next = [...turns, userTurn];
    setTurns(next);
    setInput("");
    setError(null);
    setBusy(true);
    try {
      const r = await askAI({
        mode: "chat",
        model,
        messages: next.map(({ role, content }) => ({ role, content })),
      });
      setTurns((list) => [...list, { id: newId(), role: "assistant", content: r.text ?? "", model: r.model, picked: model }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      // Put the question back so nothing is lost.
      setTurns((list) => list.filter((t) => t.id !== userTurn.id));
      setInput(text);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const newChat = () => {
    if (turns.length && !window.confirm("Start a new chat? This conversation will be cleared.")) return;
    setTurns([]);
    setPosted({});
    setTaskStates({});
    setError(null);
    setInput("");
    inputRef.current?.focus();
  };

  const postToGeneral = async (t: Turn) => {
    setPosted((p) => ({ ...p, [t.id]: "posting" }));
    const body = `From Ask AI (${answeredBy(t)}):\n\n${t.content}`.slice(0, 4000);
    const { error } = await getSupabase().from("messages").insert({ channel: "general", body, user_id: me.id });
    setPosted((p) => ({ ...p, [t.id]: error ? "error" : "done" }));
  };

  const toTasks = async (t: Turn) => {
    const prevRun = taskStates[t.id]?.runId ?? 0;
    setTaskStates((s) => ({ ...s, [t.id]: { loading: true, runId: prevRun } }));
    try {
      const r = await askAI({ mode: "tasks", input: t.content });
      setTaskStates((s) => ({ ...s, [t.id]: { loading: false, tasks: r.tasks ?? [], runId: prevRun + 1 } }));
    } catch (e) {
      setTaskStates((s) => ({
        ...s,
        [t.id]: { loading: false, error: e instanceof Error ? e.message : "Something went wrong.", runId: prevRun },
      }));
    }
  };

  const actionBtn =
    "flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-sm font-bold hover:border-ai disabled:opacity-60 disabled:hover:border-line";

  return (
    <div className="mx-auto flex max-w-4xl flex-col">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link
          href="/"
          className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-line bg-card px-3 font-bold hover:border-ink"
        >
          <ArrowLeft size={18} aria-hidden /> Back to Home
        </Link>
        <div className="flex items-center gap-3">
          <span className="calm-plain flex h-12 w-12 items-center justify-center rounded-2xl bg-ai-soft text-ai">
            <Bot size={26} aria-hidden />
          </span>
          <div>
            <h1 className="text-3xl font-bold leading-tight">Ask AI</h1>
            <p className="calm-hide text-ink-soft">Brainstorm, research, or draft with Claude, GPT, Gemini & Grok.</p>
          </div>
        </div>
        <button
          onClick={newChat}
          className="ml-auto flex min-h-11 items-center gap-2 rounded-xl bg-ai-soft px-4 font-bold text-ai hover:bg-ai hover:text-white"
        >
          <Plus size={18} aria-hidden /> New Chat
        </button>
      </div>

      <section aria-label="Conversation" aria-live="polite" className="space-y-5 pb-4">
        {turns.length === 0 && !busy && (
          <div className="calm-flat rounded-3xl border border-line bg-card p-6 shadow-sm">
            <p className="text-lg font-bold">What do you want to think through?</p>
            <p className="mt-1 text-ink-soft">Pick a model, or leave it on Auto. Try one of these to start:</p>
            <div className="mt-4 flex flex-col gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => {
                    setInput(ex);
                    inputRef.current?.focus();
                  }}
                  className="min-h-11 rounded-xl border border-line bg-paper px-4 py-2 text-left hover:border-ai"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((t) =>
          t.role === "user" ? (
            <div key={t.id} className="flex justify-end gap-3">
              <div className="readable rounded-2xl rounded-tr-md bg-ai-soft px-4 py-3">
                <p className="whitespace-pre-wrap break-words">{t.content}</p>
              </div>
              <Avatar name={me.name} />
            </div>
          ) : (
            <article key={t.id} className="calm-flat rounded-2xl border border-line bg-card p-4 shadow-sm sm:p-5">
              <p className="mb-2 flex items-center gap-2 text-sm font-bold text-ai">
                <Bot size={16} aria-hidden /> {answeredBy(t)}
              </p>
              <div className="break-words">
                <SimpleText text={t.content} />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  className={actionBtn}
                  onClick={() => void postToGeneral(t)}
                  disabled={posted[t.id] === "posting" || posted[t.id] === "done"}
                >
                  {posted[t.id] === "done" ? (
                    <>
                      <Check size={16} className="text-tasks" aria-hidden /> Posted to #general
                    </>
                  ) : (
                    <>
                      <MessageCircle size={16} className="text-chat" aria-hidden />
                      {posted[t.id] === "posting" ? "Posting…" : "Post to #general"}
                    </>
                  )}
                </button>
                <button className={actionBtn} onClick={() => void toTasks(t)} disabled={taskStates[t.id]?.loading}>
                  <ListChecks size={16} className="text-tasks" aria-hidden />
                  {taskStates[t.id]?.loading ? "Finding tasks…" : "Turn into tasks"}
                </button>
              </div>
              {posted[t.id] === "error" && (
                <div className="mt-3">
                  <ErrorNote>Could not post to #general. Please try again.</ErrorNote>
                </div>
              )}
              {taskStates[t.id]?.error && (
                <div className="mt-3">
                  <ErrorNote>{taskStates[t.id].error}</ErrorNote>
                </div>
              )}
              {taskStates[t.id]?.tasks && (
                <div className="mt-4">
                  <TaskPreview key={taskStates[t.id].runId} initial={taskStates[t.id].tasks!} source="ai" />
                </div>
              )}
            </article>
          ),
        )}

        {busy && (
          <div className="rounded-2xl border border-line bg-card p-4">
            <Spinner label={`${modelLabel(model)} is thinking…`} />
          </div>
        )}
        <div ref={endRef} />
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="calm-flat sticky bottom-0 rounded-t-3xl border border-b-0 border-line bg-card p-4 shadow-[0_-4px_16px_rgba(31,41,51,0.06)] sm:rounded-3xl sm:border-b sm:mb-4"
      >
        {error && (
          <div className="mb-3">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
        <label htmlFor="ask-input" className="sr-only">
          Your question
        </label>
        <textarea
          id="ask-input"
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          rows={3}
          maxLength={12000}
          placeholder="Ask anything — brainstorm curriculum, research ideas, or draft a plan..."
          className="w-full resize-y rounded-2xl border-2 border-line bg-paper px-4 py-3 text-lg focus:border-ai focus:outline-none"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="calm-hide mr-auto text-xs text-ink-soft">Enter to send · Shift + Enter for a new line</p>
          <label htmlFor="ask-model" className="sr-only">
            AI model
          </label>
          <select
            id="ask-model"
            value={model}
            onChange={(e) => isAIModelId(e.target.value) && pickModel(e.target.value)}
            className="min-h-12 flex-1 rounded-xl border-2 border-line bg-card px-3 font-bold sm:flex-none"
          >
            {AI_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="flex min-h-12 items-center gap-2 rounded-xl bg-ai px-5 font-bold text-white hover:opacity-90 disabled:opacity-50"
          >
            <Send size={18} aria-hidden /> Send
          </button>
        </div>
      </form>
    </div>
  );
}
