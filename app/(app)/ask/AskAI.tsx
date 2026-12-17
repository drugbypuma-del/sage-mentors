"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bot, Check, ListChecks, Lock, MessageCircle, MessagesSquare, Plus, Send, Users } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { notifyAiThread, notifyChat } from "@/lib/push";
import { askAI } from "@/lib/ai-client";
import { AI_MODELS, DEFAULT_MODEL, isAIModelId, modelLabel, type AIModelId } from "@/lib/ai-models";
import type { AIMessage, AIThread, AIThreadVisibility, DraftTask } from "@/lib/types";
import { isMemberName } from "@/lib/team";
import { useMe } from "@/components/providers";
import { SimpleText } from "@/components/SimpleText";
import { TaskPreview } from "@/components/TaskPreview";
import { Avatar, ErrorNote, Spinner } from "@/components/ui";
import { ThreadSidebar } from "./ThreadSidebar";
import { ShareButton } from "@/components/ShareButton";

interface TaskState {
  loading: boolean;
  tasks?: DraftTask[];
  error?: string;
  runId: number;
}

/** A chat that exists only on screen until its first question is sent. */
interface Draft {
  title: string;
  visibility: AIThreadVisibility;
}

const LAST_THREAD_KEY = "sm-ask-thread";
const MODEL_KEY = "sm-ask-model";
const MODE_KEY = "sm-ask-mode";

const EXAMPLES = [
  "Brainstorm 5 fun icebreakers for a group of 15-year-olds",
  "Research ideas: how do great teen mentorship programs keep kids coming back?",
  "Draft a simple 6-week plan for a leadership workshop series",
];

function labelFor(picked: AIModelId, answered?: string, backup?: boolean): string {
  if (backup && answered) return `Backup → ${modelLabel(answered)}`;
  if (picked === "openrouter/auto") {
    return answered && answered !== "openrouter/auto" ? `Auto → ${modelLabel(answered)}` : "Auto";
  }
  return modelLabel(picked);
}

/** Short title from the first question: first ~7 words, max 60 characters. */
function autoTitle(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const words = clean.split(" ").slice(0, 7).join(" ");
  const cut = words.length > 60 ? `${words.slice(0, 57).trimEnd()}…` : words;
  return cut.length < clean.length && !cut.endsWith("…") ? `${cut}…` : cut || "New chat";
}

function tempId() {
  return `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function AskAI() {
  const me = useMe();
  const sb = getSupabase();

  const [threads, setThreads] = useState<AIThread[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ title: "", visibility: "personal" });
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [msgsLoading, setMsgsLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Personal = only my private chats. Team = shared chats all 4 partners can open.
  const [mode, setMode] = useState<AIThreadVisibility>("personal");

  const [input, setInput] = useState("");
  const [model, setModel] = useState<AIModelId>(DEFAULT_MODEL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState<Record<string, "posting" | "done" | "error">>({});
  const [taskStates, setTaskStates] = useState<Record<string, TaskState>>({});

  const activeRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const active = useMemo(() => threads.find((t) => t.id === activeId) ?? null, [threads, activeId]);
  const visibility: AIThreadVisibility = active ? active.visibility : draft.visibility;
  const isShared = visibility === "team";
  const shownThreads = useMemo(
    () =>
      mode === "team"
        ? threads.filter((t) => t.visibility === "team")
        : threads.filter((t) => t.visibility === "personal" && t.created_by.toLowerCase() === me.email),
    [threads, mode, me.email],
  );

  const loadThreads = useCallback(async () => {
    const { data, error } = await sb.from("ai_threads").select("*").order("updated_at", { ascending: false }).limit(200);
    if (error) setError("Could not load your chats. Please refresh.");
    else setThreads((data ?? []) as AIThread[]);
    setThreadsLoading(false);
    return (data ?? []) as AIThread[];
  }, [sb]);

  const openThread = useCallback(
    async (t: AIThread) => {
      activeRef.current = t.id;
      setActiveId(t.id);
      setMode(t.visibility);
      setSidebarOpen(false);
      setError(null);
      setPosted({});
      setTaskStates({});
      setMessages([]);
      setMsgsLoading(true);
      try {
        localStorage.setItem(LAST_THREAD_KEY, t.id);
      } catch {
        // ignore
      }
      const { data, error } = await sb
        .from("ai_messages")
        .select("*")
        .eq("thread_id", t.id)
        .order("created_at", { ascending: true });
      if (activeRef.current !== t.id) return;
      if (error) setError("Could not load this chat. Please try again.");
      else setMessages((data ?? []) as AIMessage[]);
      setMsgsLoading(false);
    },
    [sb],
  );

  // First load: chats list, last model, and the chat you had open.
  useEffect(() => {
    let lastId: string | null = null;
    try {
      lastId = localStorage.getItem(LAST_THREAD_KEY);
      const savedMode = localStorage.getItem(MODE_KEY);
      if (savedMode === "team" || savedMode === "personal") {
        setMode(savedMode);
        setDraft({ title: "", visibility: savedMode });
      }
      const m = localStorage.getItem(MODEL_KEY);
      if (isAIModelId(m)) setModel(m);
    } catch {
      // ignore
    }
    void loadThreads().then((list) => {
      const last = list.find((t) => t.id === lastId);
      if (last) void openThread(last);
    });
  }, [loadThreads, openThread]);

  // Live: new messages in the open chat (e.g. a teammate in a shared thread) and list changes.
  useEffect(() => {
    const sub = sb
      .channel("ask-ai")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ai_messages" }, (payload) => {
        const m = payload.new as AIMessage;
        if (m.thread_id !== activeRef.current) return;
        setMessages((list) =>
          list.some((x) => x.id === m.id) ? list : [...list, m].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)),
        );
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "ai_threads" }, () => void loadThreads())
      .subscribe();
    return () => {
      void sb.removeChannel(sub);
    };
  }, [sb, loadThreads]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages.length, busy]);

  const pickModel = (m: AIModelId) => {
    setModel(m);
    try {
      localStorage.setItem(MODEL_KEY, m);
    } catch {
      // ignore
    }
  };

  const startNew = (title: string, vis: AIThreadVisibility) => {
    activeRef.current = null;
    setActiveId(null);
    setDraft({ title, visibility: vis });
    setMode(vis);
    setMessages([]);
    setPosted({});
    setTaskStates({});
    setError(null);
    setSidebarOpen(false);
    try {
      localStorage.removeItem(LAST_THREAD_KEY);
    } catch {
      // ignore
    }
    inputRef.current?.focus();
  };

  /** Switching Personal ⇄ Team starts a fresh chat in that space and shows only its chats. */
  const switchMode = (next: AIThreadVisibility) => {
    if (next === mode) return;
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // ignore
    }
    startNew("", next);
  };

  const deleteThread = async (t: AIThread) => {
    const note = t.visibility === "team" ? " Your teammates will lose it too." : "";
    if (!window.confirm(`Delete "${t.title}"? This can't be undone.${note}`)) return;
    await sb.from("ai_messages").delete().eq("thread_id", t.id);
    const { error } = await sb.from("ai_threads").delete().eq("id", t.id);
    if (error) {
      setError("Could not delete that chat. Please try again.");
      return;
    }
    setThreads((list) => list.filter((x) => x.id !== t.id));
    if (activeId === t.id) startNew("", t.visibility);
  };

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setError(null);
    setBusy(true);
    setInput("");

    const startedIn = activeId;
    const pending: AIMessage = {
      id: tempId(),
      thread_id: activeId ?? "draft",
      role: "user",
      content: text,
      model_label: null,
      sender_name: me.name,
      created_at: new Date().toISOString(),
    };
    const history = [...messages, pending];
    setMessages(history);

    // 1) Ask the AI. In shared threads, tell it who asked each question.
    let reply: { text: string; label: string; tasks: DraftTask[] };
    try {
      const r = await askAI({
        mode: "chat",
        model,
        messages: history.map((m) => ({
          role: m.role,
          content: isShared && m.role === "user" ? `${m.sender_name ?? "Teammate"}: ${m.content}` : m.content,
        })),
      });
      reply = { text: r.text ?? "", label: labelFor(model, r.model, r.backup), tasks: r.tasks ?? [] };
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setMessages((list) => list.filter((m) => m.id !== pending.id));
      setInput(text);
      setBusy(false);
      return;
    }

    // If the reply came with tasks, show them under it, ready to check and add to the Action Board.
    const offerTasks = (messageId: string) => {
      if (reply.tasks.length) setTaskStates((s) => ({ ...s, [messageId]: { loading: false, tasks: reply.tasks, runId: 1 } }));
    };

    // 2) Save: create the thread on its first question, then store both messages.
    let threadId = startedIn;
    if (!threadId) {
      const { data, error } = await sb
        .from("ai_threads")
        .insert({
          title: draft.title || autoTitle(text),
          visibility: draft.visibility,
          created_by: me.email,
          created_by_name: me.name,
        })
        .select()
        .single();
      if (error || !data) {
        const unsavedId = tempId();
        setMessages((list) => [...list, { ...pending, id: unsavedId, role: "assistant", content: reply.text, model_label: reply.label, sender_name: "AI" }]);
        offerTasks(unsavedId);
        setError("The answer is shown but could not be saved. Check your connection.");
        setBusy(false);
        return;
      }
      const t = data as AIThread;
      threadId = t.id;
      if (t.visibility === "team") notifyAiThread(t.id);
      setThreads((list) => [t, ...list.filter((x) => x.id !== t.id)]);
      // Only switch to the new thread if you didn't open another chat while waiting.
      if (activeRef.current === null) {
        activeRef.current = t.id;
        setActiveId(t.id);
        try {
          localStorage.setItem(LAST_THREAD_KEY, t.id);
        } catch {
          // ignore
        }
      }
    }

    const askedAt = new Date(pending.created_at);
    const answeredAt = new Date(Math.max(Date.now(), askedAt.getTime() + 1));
    const { data: saved, error: saveError } = await sb
      .from("ai_messages")
      .insert([
        { thread_id: threadId, role: "user", content: text, sender_name: me.name, model_label: null, created_at: askedAt.toISOString() },
        { thread_id: threadId, role: "assistant", content: reply.text, sender_name: "AI", model_label: reply.label, created_at: answeredAt.toISOString() },
      ])
      .select();

    if (activeRef.current === threadId) {
      if (saveError || !saved) {
        const unsavedId = tempId();
        setMessages((list) => [
          ...list,
          { ...pending, id: unsavedId, thread_id: threadId!, role: "assistant", content: reply.text, model_label: reply.label, sender_name: "AI", created_at: answeredAt.toISOString() },
        ]);
        offerTasks(unsavedId);
        setError("The answer is shown but could not be saved. Check your connection.");
      } else {
        const rows = saved as AIMessage[];
        const answer = rows.find((r) => r.role === "assistant");
        if (answer) offerTasks(answer.id);
        setMessages((list) => {
          const kept = list.filter((m) => m.id !== pending.id && !rows.some((r) => r.id === m.id));
          return [...kept, ...rows].sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
        });
      }
    }

    // Move the thread to the top of the list.
    const now = new Date().toISOString();
    setThreads((list) => {
      const t = list.find((x) => x.id === threadId);
      return t ? [{ ...t, updated_at: now }, ...list.filter((x) => x.id !== threadId)] : list;
    });
    void sb.from("ai_threads").update({ updated_at: now }).eq("id", threadId);

    setBusy(false);
    inputRef.current?.focus();
  };

  const postToGeneral = async (m: AIMessage) => {
    setPosted((p) => ({ ...p, [m.id]: "posting" }));
    const body = `From Ask AI (${m.model_label ?? "AI"}):\n\n${m.content}`.slice(0, 4000);
    const { data, error } = await sb
      .from("messages")
      .insert({ channel: "general", body, user_id: me.id })
      .select("id")
      .single();
    setPosted((p) => ({ ...p, [m.id]: error ? "error" : "done" }));
    if (!error && data) notifyChat((data as { id: string }).id);
  };

  const toTasks = async (m: AIMessage) => {
    const prevRun = taskStates[m.id]?.runId ?? 0;
    setTaskStates((s) => ({ ...s, [m.id]: { loading: true, runId: prevRun } }));
    try {
      const r = await askAI({ mode: "tasks", input: m.content });
      setTaskStates((s) => ({ ...s, [m.id]: { loading: false, tasks: r.tasks ?? [], runId: prevRun + 1 } }));
    } catch (e) {
      setTaskStates((s) => ({
        ...s,
        [m.id]: { loading: false, error: e instanceof Error ? e.message : "Something went wrong.", runId: prevRun },
      }));
    }
  };

  const actionBtn =
    "flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-sm font-bold hover:border-ai disabled:opacity-60 disabled:hover:border-line";

  const title = active?.title ?? (draft.title || "New chat");

  return (
    <div>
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
          onClick={() => setSidebarOpen((v) => !v)}
          aria-expanded={sidebarOpen}
          aria-controls="ask-sidebar"
          className="ml-auto flex min-h-11 items-center gap-2 rounded-xl border-2 border-line bg-card px-3 font-bold hover:border-ai lg:hidden"
        >
          <MessagesSquare size={18} aria-hidden /> {sidebarOpen ? "Hide chats" : `Chats (${shownThreads.length})`}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside id="ask-sidebar" aria-label="Your chats" className={`${sidebarOpen ? "block" : "hidden"} lg:block`}>
          <div className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-1">
            <ThreadSidebar
              meEmail={me.email}
              mode={mode}
              threads={shownThreads}
              loading={threadsLoading}
              activeId={activeId}
              onOpen={(t) => void openThread(t)}
              onNew={startNew}
              onDelete={(t) => void deleteThread(t)}
            />
          </div>
        </aside>

        <div className="flex min-w-0 flex-col">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="Which chats" className="inline-flex rounded-full border border-line bg-paper p-1">
              {(
                [
                  { id: "personal", label: "Personal", icon: Lock },
                  { id: "team", label: "Team", icon: Users },
                ] as const
              ).map((o) => {
                const on = mode === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => switchMode(o.id)}
                    className={`flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold transition-colors ${
                      on ? (o.id === "team" ? "bg-chat text-white" : "bg-ai text-white") : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    <o.icon size={14} aria-hidden /> {o.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => startNew("", mode)}
              className="flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-line bg-card px-3 text-sm font-bold hover:border-ai"
            >
              <Plus size={16} aria-hidden /> New chat
            </button>
            <div className="flex w-full min-w-0 items-baseline gap-2">
              <h2 className="min-w-0 truncate text-xl font-bold">{title}</h2>
              {active && isShared && active.created_by_name && (
                <span className="shrink-0 text-sm text-ink-soft">Started by {active.created_by_name}</span>
              )}
              {messages.length > 0 && (
                <span className="ml-auto shrink-0 self-center">
                  <ShareButton
                    compact
                    label="Share chat"
                    title={title}
                    text={`Sage AI chat: ${title}\n\n${messages
                      .map((x) => `${x.role === "user" ? (x.sender_name ?? "Me") : (x.model_label ?? "AI")}: ${x.content}`)
                      .join("\n\n")}`}
                    url="/ask"
                  />
                </span>
              )}
            </div>
          </div>

          <section aria-label="Conversation" aria-live="polite" className="space-y-5 pb-4">
            {msgsLoading && <Spinner label="Loading chat…" />}

            {!msgsLoading && messages.length === 0 && !busy && (
              <div className="calm-flat rounded-3xl border border-line bg-card p-6 shadow-sm">
                <p className="text-lg font-bold">What do you want to think through?</p>
                <p className="mt-1 text-ink-soft">
                  {isShared
                    ? "This chat is shared, so the whole team can read and continue it."
                    : "This chat is just for you. It saves automatically."}{" "}
                  Try one of these:
                </p>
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

            {messages.map((m) => {
              if (m.role === "user") {
                const name = isMemberName(m.sender_name) ? m.sender_name : "Teammate";
                const mine = m.sender_name === me.name;
                return (
                  <div key={m.id} className="flex justify-end gap-3">
                    <div className="flex min-w-0 flex-col items-end">
                      {isShared && <span className="mb-1 text-sm font-bold text-ink-soft">{mine ? `${name} (you)` : name}</span>}
                      <div className="readable rounded-2xl rounded-tr-md bg-ai-soft px-4 py-3">
                        <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      </div>
                    </div>
                    <Avatar name={name} />
                  </div>
                );
              }
              const ts = taskStates[m.id];
              const saved = !m.id.startsWith("temp-");
              return (
                <article key={m.id} className="calm-flat rounded-2xl border border-line bg-card p-4 shadow-sm sm:p-5">
                  <p className="mb-2 flex items-center gap-2 text-sm font-bold text-ai">
                    <Bot size={16} aria-hidden /> {m.model_label ?? "AI"}
                  </p>
                  <div className="break-words">
                    <SimpleText text={m.content} />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      className={actionBtn}
                      onClick={() => void postToGeneral(m)}
                      disabled={posted[m.id] === "posting" || posted[m.id] === "done"}
                    >
                      {posted[m.id] === "done" ? (
                        <>
                          <Check size={16} className="text-tasks" aria-hidden /> Posted to #general
                        </>
                      ) : (
                        <>
                          <MessageCircle size={16} className="text-chat" aria-hidden />
                          {posted[m.id] === "posting" ? "Posting…" : "Post to #general"}
                        </>
                      )}
                    </button>
                    <button className={actionBtn} onClick={() => void toTasks(m)} disabled={ts?.loading}>
                      <ListChecks size={16} className="text-tasks" aria-hidden />
                      {ts?.loading ? "Finding tasks…" : "Turn into tasks"}
                    </button>
                    <ShareButton title={`${m.model_label ?? "AI"} · ${title}`} text={m.content} url="/ask" className={actionBtn} />
                    {!saved && <span className="self-center text-sm font-bold text-video">Not saved</span>}
                  </div>
                  {posted[m.id] === "error" && (
                    <div className="mt-3">
                      <ErrorNote>Could not post to #general. Please try again.</ErrorNote>
                    </div>
                  )}
                  {ts?.error && (
                    <div className="mt-3">
                      <ErrorNote>{ts.error}</ErrorNote>
                    </div>
                  )}
                  {ts?.tasks && (
                    <div className="mt-4">
                      <TaskPreview key={ts.runId} initial={ts.tasks} source="ai" />
                    </div>
                  )}
                </article>
              );
            })}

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
            className="calm-flat sticky bottom-0 rounded-t-3xl border border-b-0 border-line bg-card p-3 shadow-[0_-4px_16px_rgba(31,41,51,0.06)] sm:mb-4 sm:rounded-3xl sm:border-b"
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
              placeholder={
                isShared
                  ? "Ask anything — the whole team will see this chat..."
                  : "Ask anything — brainstorm curriculum, research ideas, or draft a plan..."
              }
              className="max-h-40 min-h-[5.5rem] w-full resize-none rounded-2xl border-2 border-line bg-paper px-4 py-2.5 text-base leading-snug focus:border-ai focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="calm-hide mr-auto hidden sm:block text-xs text-ink-soft">Enter to send · Shift + Enter for a new line</p>
              <label htmlFor="ask-model" className="sr-only">
                AI model
              </label>
              <select
                id="ask-model"
                value={model}
                onChange={(e) => isAIModelId(e.target.value) && pickModel(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-line bg-card px-3 font-bold sm:flex-none"
              >
                {AI_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy || msgsLoading || !input.trim()}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-ai px-5 font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                <Send size={18} aria-hidden /> Send
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
