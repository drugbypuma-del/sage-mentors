"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FilePlus2, ListChecks, NotebookPen } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { askAI } from "@/lib/ai-client";
import type { DraftTask, MeetingNote } from "@/lib/types";
import { prettyDate, todayISO, timeAgo } from "@/lib/dates";
import { TaskPreview } from "@/components/TaskPreview";
import { ErrorNote, Spinner } from "@/components/ui";

type SaveState = "idle" | "saving" | "saved" | "error";

export function MeetingNotes() {
  const sb = getSupabase();
  const [, setNoteId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [save, setSave] = useState<SaveState>("idle");

  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<DraftTask[] | null>(null);
  const [runId, setRunId] = useState(0);
  const [aiError, setAiError] = useState<string | null>(null);

  const idRef = useRef<string | null>(null);
  const creating = useRef<Promise<string | null> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const defaultTitle = () => `Team meeting · ${prettyDate(todayISO())}`;

  useEffect(() => {
    sb.from("meeting_notes")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        const n = data as MeetingNote | null;
        if (n) {
          idRef.current = n.id;
          setNoteId(n.id);
          setTitle(n.title);
          setBody(n.body);
          setUpdatedAt(n.updated_at);
        } else {
          setTitle(defaultTitle());
        }
        setLoading(false);
      });
  }, [sb]);

  // If a teammate edits the same notes, show their changes when you're not typing.
  useEffect(() => {
    const sub = sb
      .channel("meeting-notes")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "meeting_notes" }, (payload) => {
        const n = payload.new as MeetingNote;
        if (n.id !== idRef.current) return;
        if (document.activeElement === textRef.current) return;
        setBody(n.body);
        setTitle(n.title);
        setUpdatedAt(n.updated_at);
      })
      .subscribe();
    return () => {
      void sb.removeChannel(sub);
    };
  }, [sb]);

  const persist = useCallback(
    async (nextTitle: string, nextBody: string) => {
      setSave("saving");
      let id = idRef.current;
      if (!id) {
        if (!creating.current) {
          creating.current = (async () => {
            const { data, error } = await sb
              .from("meeting_notes")
              .insert({ title: nextTitle || defaultTitle(), body: nextBody })
              .select()
              .single();
            if (error || !data) return null;
            idRef.current = (data as MeetingNote).id;
            setNoteId(idRef.current);
            return idRef.current;
          })();
        }
        id = await creating.current;
        creating.current = null;
        if (!id) {
          setSave("error");
          return;
        }
      }
      const { error } = await sb.from("meeting_notes").update({ title: nextTitle || defaultTitle(), body: nextBody }).eq("id", id);
      setSave(error ? "error" : "saved");
      if (!error) setUpdatedAt(new Date().toISOString());
    },
    [sb],
  );

  const schedule = (nextTitle: string, nextBody: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(nextTitle, nextBody), 800);
  };

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const startNew = () => {
    if (body.trim() && !window.confirm("Start fresh notes? The current notes stay saved.")) return;
    if (timer.current) clearTimeout(timer.current);
    idRef.current = null;
    setNoteId(null);
    setTitle(defaultTitle());
    setBody("");
    setUpdatedAt(null);
    setTasks(null);
    setSave("idle");
  };

  const makeTasks = async () => {
    if (!body.trim()) return;
    setBusy(true);
    setAiError(null);
    setTasks(null);
    try {
      const r = await askAI({ mode: "tasks", input: body });
      setTasks(r.tasks ?? []);
      setRunId((n) => n + 1);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const saveText =
    save === "saving" ? "Saving…" : save === "saved" ? "Saved" : save === "error" ? "Not saved — check connection" : updatedAt ? `Saved ${timeAgo(updatedAt)}` : "Starts saving when you type";

  return (
    <section aria-labelledby="notes-title" className="calm-flat flex flex-col rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <NotebookPen className="text-video" aria-hidden />
        <h2 id="notes-title" className="text-xl font-bold">
          Meeting notes
        </h2>
        <button
          onClick={startNew}
          className="ml-auto flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-bold text-ink-soft hover:bg-paper hover:text-ink"
        >
          <FilePlus2 size={16} aria-hidden /> New notes
        </button>
      </div>

      {loading ? (
        <Spinner label="Loading notes…" />
      ) : (
        <>
          <label htmlFor="notes-name" className="sr-only">
            Notes title
          </label>
          <input
            id="notes-name"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              schedule(e.target.value, body);
            }}
            className="mb-2 min-h-11 rounded-lg border border-line bg-paper px-3 font-bold focus:border-video focus:outline-none"
          />
          <label htmlFor="notes-body" className="sr-only">
            Notes
          </label>
          <textarea
            id="notes-body"
            ref={textRef}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              schedule(title, e.target.value);
            }}
            rows={12}
            placeholder={"Type as you talk. Short lines are fine.\n\n- Todd calls the school by Friday\n- Need snacks for Saturday"}
            className="min-h-64 flex-1 resize-y rounded-xl border border-line bg-paper p-3 focus:border-video focus:outline-none"
          />
          <p className={`mt-1 text-sm ${save === "error" ? "font-bold text-video" : "text-ink-soft"}`} aria-live="polite">
            {saveText}
          </p>

          <button
            onClick={makeTasks}
            disabled={busy || !body.trim()}
            className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-tasks px-4 font-bold text-white hover:opacity-90 disabled:opacity-50"
          >
            <ListChecks size={18} aria-hidden /> {busy ? "Finding tasks…" : "Turn notes into tasks"}
          </button>
          {busy && (
            <div className="mt-3">
              <Spinner label="Sage is reading your notes…" />
            </div>
          )}
          {aiError && (
            <div className="mt-3">
              <ErrorNote>{aiError}</ErrorNote>
            </div>
          )}
          {tasks && (
            <div className="mt-4">
              <TaskPreview key={runId} initial={tasks} source="meeting" />
            </div>
          )}
        </>
      )}
    </section>
  );
}
