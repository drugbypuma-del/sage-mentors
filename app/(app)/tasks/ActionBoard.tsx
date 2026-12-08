"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Circle, CircleCheck, ListChecks, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { notifyTasks } from "@/lib/push";
import {
  EVERYONE,
  MEMBER_NAMES,
  expandAssignee,
  isAssigneeChoice,
  type AssigneeChoice,
  type MemberName,
} from "@/lib/team";
import type { Task, TaskStatus } from "@/lib/types";
import { dueLabel, prettyDate } from "@/lib/dates";
import { ShareButton } from "@/components/ShareButton";
import { useMe } from "@/components/providers";
import { Avatar, ErrorNote, PageTitle, Spinner } from "@/components/ui";

const COLUMNS: { id: TaskStatus; title: string; hint: string; icon: typeof Circle }[] = [
  { id: "todo", title: "To Do", hint: "Not started yet", icon: Circle },
  { id: "doing", title: "Doing", hint: "Someone is on it", icon: Play },
  { id: "done", title: "Done", hint: "Finished. Nice work.", icon: CircleCheck },
];

const DONE_PREVIEW = 8;

function sortOpen(a: Task, b: Task) {
  if (a.due_date && b.due_date && a.due_date !== b.due_date) return a.due_date < b.due_date ? -1 : 1;
  if (a.due_date && !b.due_date) return -1;
  if (!a.due_date && b.due_date) return 1;
  return a.created_at < b.created_at ? -1 : 1;
}

export function ActionBoard() {
  const me = useMe();
  const sb = getSupabase();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<MemberName | "all">("all");
  const [showAllDone, setShowAllDone] = useState(false);

  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState<AssigneeChoice | "">(me.name);
  const [due, setDue] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    sb.from("tasks")
      .select("*")
      .order("created_at", { ascending: true })
      .then(({ data, error }) => {
        if (error) setError("Could not load tasks. Check your connection and try again.");
        else setTasks((data ?? []) as Task[]);
        setLoading(false);
      });

    const sub = sb
      .channel("tasks-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id?: string }).id;
          setTasks((list) => list.filter((t) => t.id !== id));
        } else {
          const t = payload.new as Task;
          setTasks((list) => (list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t]));
        }
      })
      .subscribe();
    return () => {
      void sb.removeChannel(sub);
    };
  }, [sb]);

  const visible = useMemo(() => (filter === "all" ? tasks : tasks.filter((t) => t.assignee === filter)), [tasks, filter]);

  const byColumn = useMemo(() => {
    const cols: Record<TaskStatus, Task[]> = { todo: [], doing: [], done: [] };
    for (const t of visible) cols[t.status].push(t);
    cols.todo.sort(sortOpen);
    cols.doing.sort(sortOpen);
    cols.done.sort((a, b) => ((a.completed_at ?? a.updated_at) < (b.completed_at ?? b.updated_at) ? 1 : -1));
    return cols;
  }, [visible]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setAdding(true);
    setError(null);
    // "Everyone" creates 4 separate tasks, one per teammate.
    const rows = expandAssignee(assignee || null).map((who) => ({
      title: title.trim(),
      assignee: who,
      due_date: due || null,
      source: "manual",
    }));
    const { data, error } = await sb.from("tasks").insert(rows).select();
    setAdding(false);
    if (error || !data) {
      setError(rows.length > 1 ? "Could not add the tasks. Please try again." : "Could not add the task. Please try again.");
      return;
    }
    const added = data as Task[];
    notifyTasks(added.map((t) => t.id));
    setTasks((list) => [...list, ...added.filter((t) => !list.some((x) => x.id === t.id))]);
    setTitle("");
    setDue("");
  };

  const move = async (task: Task, status: TaskStatus) => {
    const patch = { status, completed_at: status === "done" ? new Date().toISOString() : null };
    const before = tasks;
    setTasks((list) => list.map((t) => (t.id === task.id ? { ...t, ...patch } : t)));
    const { error } = await sb.from("tasks").update(patch).eq("id", task.id);
    if (error) {
      setTasks(before);
      setError("Could not update the task. Please try again.");
    }
  };

  const remove = async (task: Task) => {
    if (!window.confirm(`Delete "${task.title}"? This can't be undone.`)) return;
    const before = tasks;
    setTasks((list) => list.filter((t) => t.id !== task.id));
    const { error } = await sb.from("tasks").delete().eq("id", task.id);
    if (error) {
      setTasks(before);
      setError("Could not delete the task. Please try again.");
    }
  };

  return (
    <>
      <PageTitle icon={ListChecks} tone="tasks" title="Action Board" line="Add a task, pick who does it, and tap the check when it's done." />

      <form onSubmit={add} className="calm-flat mb-5 w-full min-w-0 max-w-full rounded-2xl border border-line bg-card p-3 shadow-sm">
        <label htmlFor="new-task" className="mb-1 block text-sm font-bold">
          New task
        </label>
        <input
          id="new-task"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={300}
          placeholder="Example: Book the room for Saturday"
          className="min-h-11 w-full rounded-xl border border-line bg-paper px-3 focus:border-tasks focus:outline-none"
        />
        <div className="mt-2 grid w-full min-w-0 max-w-full grid-cols-2 gap-2">
          <div className="min-w-0">
            <label htmlFor="new-who" className="sr-only">
              Who
            </label>
            <select
              id="new-who"
              value={assignee}
              onChange={(e) => setAssignee(isAssigneeChoice(e.target.value) ? e.target.value : "")}
              className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-paper px-2.5 text-sm font-bold"
            >
              <option value={EVERYONE}>Who: Everyone</option>
              <option value="">Who: Anyone</option>
              {MEMBER_NAMES.map((n) => (
                <option key={n} value={n}>
                  Who: {n}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="new-due" className="sr-only">
              Due date (optional)
            </label>
            <input
              id="new-due"
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              title="Due date (optional)"
              className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-paper px-2.5 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={adding || !title.trim()}
          className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-tasks px-5 font-bold text-white hover:opacity-90 disabled:opacity-50"
        >
          <Plus size={18} aria-hidden /> {adding ? "Adding…" : "Add"}
        </button>
      </form>

      <div className="mb-5 flex flex-wrap gap-1.5" role="group"
        aria-label="Show tasks for"
      >
        {(["all", ...MEMBER_NAMES] as const).map((n) => (
          <button
            key={n}
            onClick={() => setFilter(n)}
            aria-pressed={filter === n}
            className={`whitespace-nowrap rounded-full border-2 px-2.5 py-1 text-xs font-medium ${
              filter === n ? "border-tasks bg-tasks-soft text-tasks" : "border-line bg-card hover:border-tasks"
            }`}
          >
            {n === "all" ? "Everyone" : n === me.name ? "Me" : n}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {loading ? (
        <Spinner label="Loading tasks…" />
      ) : (
        <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-5 md:grid-cols-3">
          {COLUMNS.map((col) => {
            const list = byColumn[col.id];
            const shown = col.id === "done" && !showAllDone ? list.slice(0, DONE_PREVIEW) : list;
            return (
              <section
                key={col.id}
                aria-labelledby={`col-${col.id}`}
                className={`calm-plain min-w-0 max-w-full rounded-2xl border border-line p-3 ${col.id === "done" ? "bg-tasks-soft/60" : "bg-paper"}`}
              >
                <div className="mb-3 flex items-center gap-2 px-1">
                  <col.icon size={18} className="text-tasks" aria-hidden />
                  <h2 id={`col-${col.id}`} className="text-lg font-bold">
                    {col.title}
                  </h2>
                  <span className="rounded-full bg-card px-2 text-sm font-bold">{list.length}</span>
                </div>
                <p className="calm-hide mb-3 px-1 text-sm text-ink-soft">{col.hint}</p>
                {list.length === 0 ? (
                  <p className="rounded-xl border-2 border-dashed border-line px-3 py-6 text-center text-ink-soft">Nothing here.</p>
                ) : (
                  <ul className="min-w-0 space-y-2">
                    {shown.map((t) => (
                      <TaskCard key={t.id} task={t} onMove={move} onDelete={remove} />
                    ))}
                  </ul>
                )}
                {col.id === "done" && list.length > DONE_PREVIEW && (
                  <button
                    onClick={() => setShowAllDone((v) => !v)}
                    className="mt-3 min-h-11 w-full rounded-xl font-bold text-tasks hover:bg-card"
                  >
                    {showAllDone ? "Show fewer" : `Show all ${list.length}`}
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function TaskCard({
  task,
  onMove,
  onDelete,
}: {
  task: Task;
  onMove: (t: Task, s: TaskStatus) => void;
  onDelete: (t: Task) => void;
}) {
  const done = task.status === "done";
  const due = dueLabel(task.due_date, done);
  const dueClass = due?.tone === "late" ? "font-bold text-video" : due?.tone === "soon" ? "font-bold text-files" : "text-ink-soft";

  return (
    <li className="calm-flat w-full min-w-0 max-w-full rounded-xl border border-line bg-card p-3.5 shadow-sm">
      <div className="flex items-start gap-3">
        <button
          onClick={() => onMove(task, done ? "todo" : "done")}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 ${
            done ? "border-tasks bg-tasks text-white" : "border-tasks text-tasks hover:bg-tasks hover:text-white"
          }`}
          aria-label={done ? `Mark not done: ${task.title}` : `Mark done: ${task.title}`}
        >
          <Check size={18} />
        </button>
        <div className="min-w-0 flex-1">
          <p className={`break-words text-base font-semibold leading-snug ${done ? "text-ink-soft line-through" : ""}`}>
            {task.title}
          </p>
          <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-sm text-ink-soft">
            <Avatar name={task.assignee ?? "Teammate"} size="sm" />
            <span className="truncate">
              <span className="font-bold text-ink">{task.assignee ?? "Anyone"}</span>
              {due && (
                <>
                  {" · "}
                  <span className={dueClass}>{due.text}</span>
                </>
              )}
            </span>
          </p>
          <div className="-ml-2 mt-2 flex flex-wrap items-center gap-1 text-sm">
            {task.status === "todo" && (
              <SmallBtn onClick={() => onMove(task, "doing")}>
                Start <ArrowRight size={14} aria-hidden />
              </SmallBtn>
            )}
            {task.status === "doing" && (
              <SmallBtn onClick={() => onMove(task, "todo")}>
                <ArrowLeft size={14} aria-hidden /> Back to To Do
              </SmallBtn>
            )}
            {done && (
              <SmallBtn onClick={() => onMove(task, "doing")}>
                <RotateCcw size={14} aria-hidden /> Reopen
              </SmallBtn>
            )}
            <span className="ml-auto flex items-center gap-1">
              <ShareButton
                compact
                title={task.title}
                text={`Sage Task: ${task.title} (Assigned to ${task.assignee ?? "Anyone"}${task.due_date ? ` · Due ${prettyDate(task.due_date)}` : ""})`}
                url="/tasks"
              />
              <SmallBtn onClick={() => onDelete(task)} danger>
                <Trash2 size={14} aria-hidden /> Delete
              </SmallBtn>
            </span>
          </div>
        </div>
      </div>
    </li>
  );
}

function SmallBtn({ onClick, danger = false, children }: { onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex min-h-9 items-center gap-1 rounded-lg px-2 font-bold ${
        danger ? "text-ink-soft hover:bg-video-soft hover:text-video" : "text-tasks hover:bg-tasks-soft"
      }`}
    >
      {children}
    </button>
  );
}
