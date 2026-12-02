"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleCheck, Plus, X } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { EVERYONE, MEMBER_NAMES, expandAssignee, isAssigneeChoice } from "@/lib/team";
import type { DraftTask } from "@/lib/types";
import { ErrorNote } from "@/components/ui";
import { notifyTasks } from "@/lib/push";

/** Shows AI-suggested tasks so you can fix them, then adds them to the Action Board. */
export function TaskPreview({ initial, source }: { initial: DraftTask[]; source: "ai" | "meeting" | "chief" }) {
  const [items, setItems] = useState<DraftTask[]>(initial);
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (added !== null) {
    return (
      <div className="flex items-start gap-3 rounded-2xl bg-tasks-soft p-4 text-tasks" role="status">
        <CircleCheck className="mt-0.5 shrink-0" aria-hidden />
        <p className="font-bold">
          Added {added} {added === 1 ? "task" : "tasks"} to the Action Board.{" "}
          <Link href="/tasks" className="underline">
            Open it
          </Link>
        </p>
      </div>
    );
  }

  if (items.length === 0) {
    return <p className="rounded-2xl bg-paper p-4 text-ink-soft">No tasks found. Try adding a bit more detail.</p>;
  }

  const update = (i: number, patch: Partial<DraftTask>) =>
    setItems((list) => list.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));

  // "Everyone" becomes 4 separate tasks, one per teammate, so each can be checked off alone.
  const rows = items
    .filter((t) => t.title.trim())
    .flatMap((t) =>
      expandAssignee(t.assignee).map((assignee) => ({
        title: t.title.trim().slice(0, 300),
        assignee,
        due_date: t.due_date || null,
        source,
      })),
    );

  const save = async () => {
    if (!rows.length) return;
    setSaving(true);
    setError(null);
    const { data, error } = await getSupabase().from("tasks").insert(rows).select("id");
    setSaving(false);
    if (error) setError("Could not add the tasks. Please try again.");
    else {
      setAdded(rows.length);
      notifyTasks((data ?? []).map((t: { id: string }) => t.id));
    }
  };

  return (
    <div className="space-y-3">
      <h3 className="font-bold">Check these tasks, then add them:</h3>
      <ul className="space-y-2">
        {items.map((t, i) => (
          <li key={i} className="rounded-xl border border-line bg-card p-3">
            <div className="flex items-start gap-2">
              <label className="sr-only" htmlFor={`draft-${i}`}>
                Task
              </label>
              <input
                id={`draft-${i}`}
                value={t.title}
                onChange={(e) => update(i, { title: e.target.value })}
                className="min-h-11 flex-1 rounded-lg border border-line px-2 font-bold focus:border-tasks focus:outline-none"
              />
              <button
                onClick={() => setItems((list) => list.filter((_, idx) => idx !== i))}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-soft hover:bg-video-soft hover:text-video"
                aria-label={`Remove task: ${t.title}`}
              >
                <X size={18} />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <select
                value={t.assignee ?? ""}
                onChange={(e) => update(i, { assignee: isAssigneeChoice(e.target.value) ? e.target.value : null })}
                aria-label="Who does it?"
                className="min-h-11 rounded-lg border border-line bg-card px-2"
              >
                <option value={EVERYONE}>Everyone</option>
                <option value="">Anyone</option>
                {MEMBER_NAMES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={t.due_date ?? ""}
                onChange={(e) => update(i, { due_date: e.target.value || null })}
                aria-label="Due date"
                className="min-h-11 rounded-lg border border-line px-2"
              />
            </div>
          </li>
        ))}
      </ul>
      {error && <ErrorNote>{error}</ErrorNote>}
      <button
        onClick={save}
        disabled={saving}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-tasks px-4 font-bold text-white hover:opacity-90 disabled:opacity-50"
      >
        <Plus size={18} aria-hidden />
        {saving ? "Adding…" : `Add ${rows.length} ${rows.length === 1 ? "task" : "tasks"} to the Action Board`}
      </button>
    </div>
  );
}
