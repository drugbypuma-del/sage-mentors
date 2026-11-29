"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CornerUpLeft, Target, X } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { useMe } from "@/components/providers";
import type { CosPriority } from "@/lib/types";
import { prettyDate, todayISO } from "@/lib/dates";
import { Card, ErrorNote, Spinner } from "@/components/ui";

type Slot = 1 | 2 | 3;
const SLOTS: Slot[] = [1, 2, 3];

interface SlotState {
  title: string;
  done: boolean;
}

export function useTopThree() {
  const me = useMe();
  const sb = getSupabase();
  const [day, setDay] = useState<string | null>(null);
  const [slots, setSlots] = useState<Record<Slot, SlotState>>({
    1: { title: "", done: false },
    2: { title: "", done: false },
    3: { title: "", done: false },
  });
  const [carry, setCarry] = useState<CosPriority[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const today = todayISO();
    setDay(today);
    Promise.all([
      sb.from("cos_priorities").select("*").eq("day", today),
      sb
        .from("cos_priorities")
        .select("*")
        .lt("day", today)
        .eq("done", false)
        .neq("title", "")
        .order("day", { ascending: false })
        .limit(3),
    ]).then(([todayRes, carryRes]) => {
      if (todayRes.error) setError("Could not load your Top 3. Please refresh.");
      const next: Record<Slot, SlotState> = { 1: { title: "", done: false }, 2: { title: "", done: false }, 3: { title: "", done: false } };
      for (const p of (todayRes.data ?? []) as CosPriority[]) next[p.slot] = { title: p.title, done: p.done };
      setSlots(next);
      const todayTitles = new Set(Object.values(next).map((s) => s.title.trim().toLowerCase()));
      setCarry(((carryRes.data ?? []) as CosPriority[]).filter((p) => !todayTitles.has(p.title.trim().toLowerCase())));
      setLoading(false);
    });
  }, [sb]);

  const persist = useCallback(
    async (slot: Slot, value: SlotState) => {
      if (!day) return;
      const { error } = await sb
        .from("cos_priorities")
        .upsert({ user_id: me.id, day, slot, title: value.title, done: value.done }, { onConflict: "user_id,day,slot" });
      setError(error ? "Could not save. Check your connection." : null);
    },
    [sb, me.id, day],
  );

  const setTitle = (slot: Slot, title: string) => setSlots((s) => ({ ...s, [slot]: { ...s[slot], title } }));

  const commit = (slot: Slot) => void persist(slot, slots[slot]);

  const toggleDone = (slot: Slot) => {
    const value = { ...slots[slot], done: !slots[slot].done };
    setSlots((s) => ({ ...s, [slot]: value }));
    void persist(slot, value);
  };

  const clear = (slot: Slot) => {
    const value = { title: "", done: false };
    setSlots((s) => ({ ...s, [slot]: value }));
    void persist(slot, value);
  };

  const emptySlot = SLOTS.find((n) => !slots[n].title.trim());

  const fillFirstEmpty = (title: string) => {
    if (!emptySlot) return false;
    const value = { title: title.slice(0, 200), done: false };
    setSlots((s) => ({ ...s, [emptySlot]: value }));
    void persist(emptySlot, value);
    return true;
  };

  const pickCarry = (p: CosPriority) => {
    if (fillFirstEmpty(p.title)) setCarry((list) => list.filter((x) => x.id !== p.id));
  };

  return { day, slots, carry, loading, error, setTitle, commit, toggleDone, clear, fillFirstEmpty, pickCarry, hasEmptySlot: !!emptySlot };
}

export function TopThree({ state }: { state: ReturnType<typeof useTopThree> }) {
  const { day, slots, carry, loading, error, setTitle, commit, toggleDone, clear, pickCarry, hasEmptySlot } = state;
  const filled = useMemo(() => SLOTS.filter((n) => slots[n].title.trim()), [slots]);
  const doneCount = filled.filter((n) => slots[n].done).length;
  const allDone = filled.length === 3 && doneCount === 3;

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Target className="text-ai" aria-hidden />
        <h2 className="text-2xl font-bold">Today&apos;s Top 3</h2>
        {day && <span className="text-ink-soft">{prettyDate(day)}</span>}
        <span className="ml-auto rounded-full bg-ai-soft px-3 py-1 text-sm font-bold text-ai">
          {doneCount} of {filled.length || 3} done
        </span>
      </div>

      {loading ? (
        <Spinner label="Loading your Top 3…" />
      ) : (
        <>
          <ol className="grid gap-3 md:grid-cols-3">
            {SLOTS.map((n) => {
              const s = slots[n];
              return (
                <li
                  key={n}
                  className={`flex items-start gap-3 rounded-2xl border-2 p-3 ${s.done ? "border-tasks bg-tasks-soft" : "border-line bg-paper"}`}
                >
                  <button
                    onClick={() => toggleDone(n)}
                    disabled={!s.title.trim()}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 font-bold ${
                      s.done ? "border-tasks bg-tasks text-white" : "border-line-strong bg-card text-ink-soft hover:border-tasks hover:text-tasks"
                    } disabled:opacity-40`}
                    aria-label={s.done ? `Mark priority ${n} not done` : `Mark priority ${n} done`}
                  >
                    {s.done ? <Check size={20} /> : n}
                  </button>
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`top-${n}`} className="sr-only">
                      Priority {n}
                    </label>
                    <textarea
                      id={`top-${n}`}
                      value={s.title}
                      onChange={(e) => setTitle(n, e.target.value)}
                      onBlur={() => commit(n)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          (e.target as HTMLTextAreaElement).blur();
                        }
                      }}
                      rows={2}
                      maxLength={200}
                      placeholder={n === 1 ? "The one thing that matters most" : "Something important"}
                      className={`w-full resize-none rounded-lg border border-transparent bg-transparent px-1 font-bold focus:border-line focus:bg-card focus:outline-none ${
                        s.done ? "text-ink-soft line-through" : ""
                      }`}
                    />
                  </div>
                  {s.title && (
                    <button
                      onClick={() => clear(n)}
                      className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-ink-soft hover:bg-card hover:text-video"
                      aria-label={`Clear priority ${n}`}
                    >
                      <X size={16} />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>

          {allDone && (
            <p className="mt-4 rounded-xl bg-tasks-soft px-4 py-3 font-bold text-tasks" role="status">
              All 3 done. Great day. Rest, or pick one more small thing.
            </p>
          )}

          {carry.length > 0 && hasEmptySlot && (
            <div className="calm-hide mt-4">
              <p className="mb-2 text-sm font-bold text-ink-soft">Still open from before:</p>
              <div className="flex flex-wrap gap-2">
                {carry.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => pickCarry(p)}
                    className="flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-card px-3 text-sm font-bold hover:border-ai"
                  >
                    <CornerUpLeft size={14} aria-hidden /> {p.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="mt-4">
              <ErrorNote>{error}</ErrorNote>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
