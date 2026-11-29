"use client";

import { useState } from "react";
import { Lock, Plus, Trash2, Users, X } from "lucide-react";
import type { AIThread, AIThreadVisibility } from "@/lib/types";
import { timeAgo } from "@/lib/dates";
import { Spinner } from "@/components/ui";

export function ThreadSidebar({
  meEmail,
  teamThreads,
  myThreads,
  loading,
  activeId,
  onOpen,
  onNew,
  onDelete,
}: {
  meEmail: string;
  teamThreads: AIThread[];
  myThreads: AIThread[];
  loading: boolean;
  activeId: string | null;
  onOpen: (t: AIThread) => void;
  onNew: (title: string, visibility: AIThreadVisibility) => void;
  onDelete: (t: AIThread) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState<AIThreadVisibility>("personal");

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    onNew(title.trim(), visibility);
    setTitle("");
    setPicking(false);
  };

  return (
    <div className="space-y-5">
      {picking ? (
        <form onSubmit={start} className="space-y-3 rounded-2xl border-2 border-ai bg-card p-3">
          <div className="flex items-center">
            <h2 className="font-bold">New chat</h2>
            <button
              type="button"
              onClick={() => setPicking(false)}
              className="ml-auto flex min-h-9 min-w-9 items-center justify-center rounded-lg hover:bg-paper"
              aria-label="Cancel new chat"
            >
              <X size={18} />
            </button>
          </div>
          <div>
            <label htmlFor="thread-title" className="mb-1 block text-sm font-bold">
              Topic <span className="font-normal text-ink-soft">(optional)</span>
            </label>
            <input
              id="thread-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              autoFocus
              placeholder="We'll name it from your first question"
              className="min-h-11 w-full rounded-lg border border-line bg-paper px-3 focus:border-ai focus:outline-none"
            />
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-bold">Who can see it?</legend>
            <div className="grid gap-2">
              {(
                [
                  { id: "personal", label: "Just me (Personal)", icon: Lock },
                  { id: "team", label: "All 4 of us (Shared)", icon: Users },
                ] as const
              ).map((o) => (
                <label
                  key={o.id}
                  className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border-2 px-3 font-bold ${
                    visibility === o.id ? "border-ai bg-ai-soft text-ai" : "border-line hover:border-ai"
                  }`}
                >
                  <input
                    type="radio"
                    name="visibility"
                    value={o.id}
                    checked={visibility === o.id}
                    onChange={() => setVisibility(o.id)}
                    className="sr-only"
                  />
                  <o.icon size={16} aria-hidden /> {o.label}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" className="min-h-11 w-full rounded-xl bg-ai font-bold text-white hover:opacity-90">
            Start chat
          </button>
        </form>
      ) : (
        <button
          onClick={() => setPicking(true)}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-ai px-4 font-bold text-white hover:opacity-90"
        >
          <Plus size={18} aria-hidden /> New Chat
        </button>
      )}

      {loading ? (
        <Spinner label="Loading chats…" />
      ) : (
        <>
          <ThreadGroup
            title="Shared Research (Team)"
            icon={Users}
            empty="No shared research yet."
            threads={teamThreads}
            activeId={activeId}
            meEmail={meEmail}
            showAuthor
            onOpen={onOpen}
            onDelete={onDelete}
          />
          <ThreadGroup
            title="My Chats (Personal)"
            icon={Lock}
            empty="No personal chats yet."
            threads={myThreads}
            activeId={activeId}
            meEmail={meEmail}
            onOpen={onOpen}
            onDelete={onDelete}
          />
        </>
      )}
    </div>
  );
}

function ThreadGroup({
  title,
  icon: Icon,
  empty,
  threads,
  activeId,
  meEmail,
  showAuthor = false,
  onOpen,
  onDelete,
}: {
  title: string;
  icon: typeof Users;
  empty: string;
  threads: AIThread[];
  activeId: string | null;
  meEmail: string;
  showAuthor?: boolean;
  onOpen: (t: AIThread) => void;
  onDelete: (t: AIThread) => void;
}) {
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wide text-ink-soft">
        <Icon size={14} aria-hidden /> {title}
      </h2>
      {threads.length === 0 ? (
        <p className="px-1 text-sm text-ink-soft">{empty}</p>
      ) : (
        <ul className="space-y-1">
          {threads.map((t) => {
            const active = t.id === activeId;
            const mine = t.created_by.toLowerCase() === meEmail;
            return (
              <li key={t.id} className={`group flex items-start rounded-xl ${active ? "bg-ai-soft" : "hover:bg-card"}`}>
                <button
                  onClick={() => onOpen(t)}
                  aria-current={active ? "true" : undefined}
                  className="min-h-11 min-w-0 flex-1 px-3 py-2 text-left"
                >
                  <span className={`block truncate font-bold ${active ? "text-ai" : ""}`}>{t.title}</span>
                  <span className="block truncate text-xs text-ink-soft">
                    {showAuthor && `${t.created_by_name ?? "Teammate"} · `}
                    {timeAgo(t.updated_at)}
                  </span>
                </button>
                {mine && (
                  <button
                    onClick={() => onDelete(t)}
                    className="flex min-h-11 min-w-10 items-center justify-center rounded-xl text-ink-soft hover:text-video"
                    aria-label={`Delete chat: ${t.title}`}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
