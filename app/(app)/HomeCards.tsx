"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, Check, FolderOpen, ListChecks, MessageCircle, Sparkles, Video, type LucideIcon } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { useMe } from "@/components/providers";
import { useAI } from "@/components/ai/AIProvider";
import { TONES, type Tone } from "@/lib/tones";
import { dueLabel, greeting } from "@/lib/dates";
import type { Task } from "@/lib/types";

interface Counts {
  unread: number;
  pinned: number;
  open: number;
  mine: number;
}

export function HomeCards() {
  const me = useMe();
  const ai = useAI();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [myTasks, setMyTasks] = useState<Task[]>([]);
  const [hello, setHello] = useState("Hello");

  useEffect(() => setHello(greeting()), []);

  const load = useCallback(async () => {
    const sb = getSupabase();
    const { data: profile } = await sb.from("profiles").select("last_read_at").eq("id", me.id).maybeSingle();
    const since = (profile?.last_read_at as string | undefined) ?? "1970-01-01T00:00:00Z";

    const [unread, pinned, open, mine, top] = await Promise.all([
      sb.from("messages").select("id", { count: "exact", head: true }).gt("created_at", since).neq("user_id", me.id),
      sb.from("pinned_files").select("id", { count: "exact", head: true }),
      sb.from("tasks").select("id", { count: "exact", head: true }).neq("status", "done"),
      sb.from("tasks").select("id", { count: "exact", head: true }).neq("status", "done").eq("assignee", me.name),
      sb
        .from("tasks")
        .select("*")
        .neq("status", "done")
        .eq("assignee", me.name)
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true })
        .limit(3),
    ]);

    setCounts({
      unread: unread.count ?? 0,
      pinned: pinned.count ?? 0,
      open: open.count ?? 0,
      mine: mine.count ?? 0,
    });
    setMyTasks((top.data ?? []) as Task[]);
  }, [me.id, me.name]);

  useEffect(() => {
    void load();
    const sb = getSupabase();
    const channel = sb
      .channel("home-counts")
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "pinned_files" }, () => void load())
      .subscribe();
    return () => {
      void sb.removeChannel(channel);
    };
  }, [load]);

  const complete = async (task: Task) => {
    setMyTasks((list) => list.filter((t) => t.id !== task.id));
    await getSupabase()
      .from("tasks")
      .update({ status: "done", completed_at: new Date().toISOString() })
      .eq("id", task.id);
  };

  const c = counts;

  return (
    <div className="space-y-8 md:space-y-10">
      <div className="space-y-3 md:space-y-6">
      <div>
        <h1 className="text-lg leading-tight font-bold sm:text-4xl sm:leading-normal">
          {hello}, {me.name}.
        </h1>
        <p className="hidden text-ink-soft sm:mt-1 sm:block sm:text-lg">Pick a card to get started.</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4">
        <HomeCard
          href="/chat"
          tone="chat"
          icon={MessageCircle}
          title="Team Chat"
          line="Talk by topic, so nothing gets lost."
          badge={c ? (c.unread > 0 ? `${c.unread} new ${c.unread === 1 ? "message" : "messages"}` : "All caught up") : null}
          highlight={!!c && c.unread > 0}
        />
        <HomeCard
          href="/files"
          tone="files"
          icon={FolderOpen}
          title="Shared Files"
          line="Our Drive folder and the docs that matter most."
          badge={c ? `${c.pinned} pinned` : null}
        />
        <HomeCard
          href="/tasks"
          tone="tasks"
          icon={ListChecks}
          title="Action Board"
          line="Who is doing what, and by when."
          badge={c ? `${c.open} open · ${c.mine} for you` : null}
          highlight={!!c && c.mine > 0}
        />
        <HomeCard
          href="/video"
          tone="video"
          icon={Video}
          title="Video Room"
          line="Jump into a call in one click. Take notes on the side."
          badge="Room is ready"
        />
        <HomeCard
          onClick={() => ai.open()}
          tone="ai"
          icon={Sparkles}
          title="Sage AI Helper"
          line="Sum up chats, sort notes, or help you write."
          badge="Ready to help"
        />
        <HomeCard
          href="/ask"
          tone="ai"
          icon={Bot}
          title="Ask AI"
          line="Brainstorm, research, or draft with Claude, GPT, Gemini & Grok."
          badge="All models ready"
        />
      </div>
      </div>

      <section aria-labelledby="for-you" className="readable">
        <h2 id="for-you" className="mb-3 text-xl font-bold">
          Your next steps
        </h2>
        {myTasks.length === 0 ? (
          <p className="text-ink-soft">Nothing on your plate right now. Nice.</p>
        ) : (
          <ul className="space-y-2">
            {myTasks.map((t) => {
              const due = dueLabel(t.due_date, false);
              return (
                <li key={t.id} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3">
                  <button
                    onClick={() => complete(t)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-tasks text-tasks hover:bg-tasks hover:text-white"
                    aria-label={`Mark done: ${t.title}`}
                  >
                    <Check size={20} />
                  </button>
                  <div className="min-w-0">
                    <p className="font-bold">{t.title}</p>
                    {due && (
                      <p className={`text-sm ${due.tone === "late" ? "font-bold text-video" : "text-ink-soft"}`}>{due.text}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function HomeCard({
  href,
  onClick,
  tone,
  icon: Icon,
  title,
  line,
  badge,
  highlight = false,
}: {
  href?: string;
  onClick?: () => void;
  tone: Tone;
  icon: LucideIcon;
  title: string;
  line: string;
  badge: string | null;
  highlight?: boolean;
}) {
  const t = TONES[tone];
  const className = `calm-flat group flex min-w-0 flex-col rounded-2xl border-2 border-line bg-card p-3 text-left sm:rounded-3xl sm:p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${t.hover} active:translate-y-0`;

  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className={`calm-plain flex h-9 w-9 items-center justify-center rounded-xl sm:h-14 sm:w-14 sm:rounded-2xl ${t.soft} ${t.ink}`}>
          <Icon className="h-5 w-5 sm:h-7 sm:w-7" aria-hidden />
        </span>
        <ArrowRight className="calm-hide hidden text-ink-soft sm:block transition group-hover:translate-x-1" aria-hidden />
      </div>
      <h2 className="mt-2 text-base leading-snug font-bold sm:mt-4 sm:text-2xl">{title}</h2>
      <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-ink-soft sm:mt-1 sm:text-base sm:leading-normal">{line}</p>
      <div className="mt-auto pt-2 sm:pt-4">
        <span
          className={`inline-block max-w-full truncate rounded-full px-2.5 py-0.5 text-xs font-bold sm:px-3 sm:py-1 sm:text-sm ${
            highlight ? `${t.solid} text-white` : `${t.soft} ${t.ink}`
          }`}
        >
          {badge ?? "…"}
        </span>
      </div>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={className}>
        {inner}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      {inner}
    </button>
  );
}
