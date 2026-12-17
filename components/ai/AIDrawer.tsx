"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Hash, ListChecks, MessageCircle, PenLine, Sparkles, X } from "lucide-react";
import { CHANNELS, type ChannelId } from "@/lib/channels";
import { askAI } from "@/lib/ai-client";
import type { DraftTask } from "@/lib/types";
import { SimpleText } from "@/components/SimpleText";
import { ErrorNote, Spinner } from "@/components/ui";
import { TaskPreview } from "@/components/TaskPreview";
import { ShareButton } from "@/components/ShareButton";
import type { AIPreset } from "./AIProvider";

export type AITab = "summarize" | "tasks" | "draft";
type DraftKind = "parent" | "curriculum" | "other";

const TABS: { id: AITab; label: string; icon: typeof Sparkles }[] = [
  { id: "summarize", label: "Sum up chat", icon: MessageCircle },
  { id: "tasks", label: "Notes → tasks", icon: ListChecks },
  { id: "draft", label: "Help me write", icon: PenLine },
];

const DRAFT_KINDS: { id: DraftKind; label: string; placeholder: string }[] = [
  {
    id: "parent",
    label: "Message to parents",
    placeholder: "Example: Remind parents that Saturday's session moves to 10am at the library. Ask them to RSVP.",
  },
  {
    id: "curriculum",
    label: "Lesson plan",
    placeholder: "Example: A 60-minute session on public speaking for 14–16 year olds, with a fun warm-up.",
  },
  { id: "other", label: "Something else", placeholder: "Tell Sage what you want to write." },
];

export function AIDrawer({ isOpen, preset, onClose }: { isOpen: boolean; preset: AIPreset; onClose: () => void }) {
  const [tab, setTab] = useState<AITab>(preset.tab ?? "summarize");
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  return (
    <div className={isOpen ? "fixed inset-0 z-50" : "hidden"} aria-hidden={!isOpen}>
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-lg flex-col border-l border-line bg-card shadow-2xl outline-none"
      >
        <div className="flex items-center gap-3 border-b border-line bg-ai-soft px-5 py-4 calm-plain">
          <Sparkles className="text-ai" aria-hidden />
          <h2 id="ai-title" className="text-xl font-bold">
            Sage AI Helper
          </h2>
          <button
            onClick={onClose}
            className="ml-auto flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-card"
            aria-label="Close AI helper"
          >
            <X />
          </button>
        </div>

        <div role="tablist" aria-label="What do you need?" className="flex gap-1 border-b border-line px-3 pt-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-t-xl border-b-4 px-2 text-sm font-bold sm:text-base ${
                tab === t.id ? "border-ai text-ai" : "border-transparent text-ink-soft hover:text-ink"
              }`}
            >
              <t.icon size={16} aria-hidden className="calm-hide" />
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {/* Keep every tab mounted so switching tabs never loses your work. */}
          <div hidden={tab !== "summarize"}>
            <SummarizeTab initialChannel={preset.channel} />
          </div>
          <div hidden={tab !== "tasks"}>
            <TasksTab initialText={preset.tab === "tasks" ? preset.text : undefined} />
          </div>
          <div hidden={tab !== "draft"}>
            <DraftTab />
          </div>
        </div>
      </div>
    </div>
  );
}

const primaryBtn =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-ai px-4 font-bold text-white hover:opacity-90 disabled:opacity-50";

function SummarizeTab({ initialChannel }: { initialChannel?: ChannelId }) {
  const [channel, setChannel] = useState<ChannelId>(initialChannel ?? "general");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await askAI({ mode: "summarize", channel });
      setResult(r.text ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-ink-soft">Pick a topic. Sage reads the latest messages and tells you what matters.</p>
      <div className="grid grid-cols-2 gap-2">
        {CHANNELS.map((c) => (
          <button
            key={c.id}
            onClick={() => setChannel(c.id)}
            aria-pressed={channel === c.id}
            className={`flex min-h-11 items-center gap-1.5 rounded-xl border-2 px-3 font-bold ${
              channel === c.id ? "border-chat bg-chat-soft text-chat" : "border-line hover:bg-paper"
            }`}
          >
            <Hash size={16} aria-hidden /> {c.label}
          </button>
        ))}
      </div>
      <button onClick={run} disabled={busy} className={primaryBtn}>
        <Sparkles size={18} aria-hidden /> {busy ? "Reading…" : `Sum up #${channel}`}
      </button>
      {busy && <Spinner label="Sage is reading the chat…" />}
      {error && <ErrorNote>{error}</ErrorNote>}
      {result && (
        <div className="space-y-3 rounded-2xl border border-line bg-paper p-4">
          <SimpleText text={result} />
          <ShareButton
            title={`Summary of #${channel}`}
            text={`Sage summary of #${channel}:\n\n${result}`}
            url="/chat"
            className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 font-bold hover:bg-ai-soft"
          />
        </div>
      )}
    </div>
  );
}

function TasksTab({ initialText }: { initialText?: string }) {
  const [text, setText] = useState(initialText ?? "");
  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<DraftTask[] | null>(null);
  const [runId, setRunId] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    setTasks(null);
    try {
      const r = await askAI({ mode: "tasks", input: text });
      setTasks(r.tasks ?? []);
      setRunId((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <label htmlFor="ai-notes" className="block text-ink-soft">
        Paste messy notes. Sage turns them into clear tasks you can check before adding.
      </label>
      <textarea
        id="ai-notes"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        placeholder="Example: Todd will call the school by Friday. Need snacks for Saturday. Joleen drafts the parent email."
        className="w-full rounded-xl border border-line bg-paper p-3 focus:border-ai focus:outline-none"
      />
      <button onClick={run} disabled={busy || !text.trim()} className={primaryBtn}>
        <ListChecks size={18} aria-hidden /> {busy ? "Sorting…" : "Turn into tasks"}
      </button>
      {busy && <Spinner label="Sage is finding the tasks…" />}
      {error && <ErrorNote>{error}</ErrorNote>}
      {tasks && <TaskPreview key={runId} initial={tasks} source="ai" />}
    </div>
  );
}

function DraftTab() {
  const [kind, setKind] = useState<DraftKind>("parent");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [tasks, setTasks] = useState<DraftTask[]>([]);
  const [runId, setRunId] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const current = DRAFT_KINDS.find((k) => k.id === kind)!;

  const run = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setTasks([]);
    try {
      const r = await askAI({ mode: "draft", input: text, kind });
      setResult(r.text ?? "");
      setTasks(r.tasks ?? []);
      setRunId((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="What are you writing?">
        {DRAFT_KINDS.map((k) => (
          <button
            key={k.id}
            onClick={() => setKind(k.id)}
            aria-pressed={kind === k.id}
            className={`min-h-11 rounded-xl border-2 px-3 font-bold ${
              kind === k.id ? "border-ai bg-ai-soft text-ai" : "border-line hover:bg-paper"
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>
      <label htmlFor="ai-draft" className="sr-only">
        What should Sage write?
      </label>
      <textarea
        id="ai-draft"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        placeholder={current.placeholder}
        className="w-full rounded-xl border border-line bg-paper p-3 focus:border-ai focus:outline-none"
      />
      <button onClick={run} disabled={busy || !text.trim()} className={primaryBtn}>
        <PenLine size={18} aria-hidden /> {busy ? "Writing…" : "Write it for me"}
      </button>
      {busy && <Spinner label="Sage is writing…" />}
      {error && <ErrorNote>{error}</ErrorNote>}
      {result && (
        <div className="space-y-3 rounded-2xl border border-line bg-paper p-4">
          <SimpleText text={result} />
          <button
            onClick={copy}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 font-bold hover:bg-ai-soft"
          >
            <Copy size={16} aria-hidden /> {copied ? "Copied!" : "Copy text"}
          </button>
          <ShareButton
            title="Draft from Sage"
            text={result}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 font-bold hover:bg-ai-soft"
          />
        </div>
      )}
      {tasks.length > 0 && <TaskPreview key={runId} initial={tasks} source="ai" />}
    </div>
  );
}
