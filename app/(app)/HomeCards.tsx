"use client";

import { useCallback, useEffect, useState } from "react";
import { Bot, CalendarDays, Check, FolderOpen, ListChecks, MessageCircle, Sparkles, Video } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { useMe } from "@/components/providers";
import { useAI } from "@/components/ai/AIProvider";
import { GridCard } from "@/components/GridCard";
import { dueLabel, greeting } from "@/lib/dates";
import { eventWhen } from "@/lib/calendar";
import { EVERYONE } from "@/lib/team";
import type { CalendarEvent, Task } from "@/lib/types";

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
  const [nextEvent, setNextEvent] = useState<CalendarEvent | null | undefined>(undefined);
  const [hello, setHello] = useState("Hello");

  useEffect(() => setHello(greeting()), []);

  const load = useCallback(async () => {
    const sb = getSupabase();
    const { data: profile } = await sb.from("profiles").select("last_read_at").eq("id", me.id).maybeSingle();
    const since = (profile?.last_read_at as string | undefined) ?? "1970-01-01T00:00:00Z";

    const [unread, pinned, open, mine, top, upcoming] = await Promise.all([
      sb.from("messages").select("id", { count: "exact", head: true }).gt("created_at", since).neq("user_id", me.id),
      sb.from("pinned_files").select("id", { count: "exact", head: true }),
      sb.from("tasks").select("id", { count: "exact", head: true }).neq("status", "done"),
      sb.from("tasks").select("id", { count: "exact", head: true }).neq("status", "done").in("assignee", [me.name, EVERYONE]),
      sb
        .from("tasks")
        .select("*")
        .neq("status", "done")
        .in("assignee", [me.name, EVERYONE])
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true })
        .limit(3),
      sb
        .from("calendar_events")
        .select("*")
        .gte("end_time", new Date().toISOString())
        .order("start_time", { ascending: true })
        .limit(1),
    ]);

    setCounts({
      unread: unread.count ?? 0,
      pinned: pinned.count ?? 0,
      open: open.count ?? 0,
      mine: mine.count ?? 0,
    });
    setMyTasks((top.data ?? []) as Task[]);
    setNextEvent(((upcoming.data ?? []) as CalendarEvent[])[0] ?? null);
  }, [me.id, me.name]);

  useEffect(() => {
    void load();
    const sb = getSupabase();
    const channel = sb
      .channel("home-counts")
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "pinned_files" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events" }, () => void load())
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
        <GridCard
          href="/chat"
          tone="chat"
          icon={MessageCircle}
          title="Team Chat"
          line="Talk by topic, so nothing gets lost."
          badge={c ? (c.unread > 0 ? `${c.unread} new ${c.unread === 1 ? "message" : "messages"}` : "All caught up") : null}
          highlight={!!c && c.unread > 0}
        />
        <GridCard
          href="/files"
          tone="files"
          icon={FolderOpen}
          title="Shared Files"
          line="Our Drive folder and the docs that matter most."
          badge={c ? `${c.pinned} pinned` : null}
        />
        <GridCard
          href="/tasks"
          tone="tasks"
          icon={ListChecks}
          title="Action Board"
          line="Who is doing what, and by when."
          badge={c ? `${c.open} open · ${c.mine} for you` : null}
          highlight={!!c && c.mine > 0}
        />
        <GridCard
          href="/video"
          tone="video"
          icon={Video}
          title="Video Room"
          line="Jump into a call in one click. Take notes on the side."
          badge="Room is ready"
        />
        <GridCard
          onClick={() => ai.open()}
          tone="ai"
          icon={Sparkles}
          title="Sage AI Helper"
          line="Sum up chats, sort notes, or help you write."
          badge="Ready to help"
        />
        <GridCard
          href="/ask"
          tone="ai"
          icon={Bot}
          title="Ask AI"
          line="Brainstorm, research, or draft with Claude, GPT, Gemini & Grok."
          badge="All models ready"
        />
        <GridCard
          href="/calendar"
          tone="cal"
          icon={CalendarDays}
          title="Calendar"
          className="col-span-2 md:col-span-3"
          line={
            nextEvent
              ? `Next up: ${nextEvent.title}`
              : nextEvent === null
                ? "Schedule a call. Google sends the invites for you."
                : "Loading…"
          }
          badge={nextEvent ? eventWhen(nextEvent).text : nextEvent === null ? "Nothing scheduled" : null}
          highlight={!!nextEvent && new Date(nextEvent.start_time).getTime() - Date.now() < 60 * 60_000}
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
