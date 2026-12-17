"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useMe } from "@/components/providers";
import { askAI } from "@/lib/ai-client";
import { MEMBER_NAMES, PARTNER_NAMES, membersFor, type MemberName, type PartnerName } from "@/lib/team";
import type { CosDecision, CosNote, Task } from "@/lib/types";
import { todayISO } from "@/lib/dates";

export interface NoteSnap {
  body: string;
  by: string | null;
  at: string;
}

export type Radar = Record<MemberName, { open: number; due: number }>;

const PULSE_STALE_MS = 12 * 60 * 60 * 1000;

function emptyRadar(): Radar {
  return Object.fromEntries(MEMBER_NAMES.map((n) => [n, { open: 0, due: 0 }])) as Radar;
}

/** Live data for the 6 Chief of Staff preview cards. */
export function useCosPreview() {
  const me = useMe();
  const sb = getSupabase();
  const [loaded, setLoaded] = useState(false);
  const [dump, setDump] = useState<NoteSnap | null>(null);
  const [checkins, setCheckins] = useState<Record<PartnerName, CosNote | null>>({ Endre: null, Todd: null, Joleen: null });
  const [radar, setRadar] = useState<Radar>(emptyRadar);
  // Counted once per task, so a task for Everyone is not counted 4 times.
  const [taskTotals, setTaskTotals] = useState({ open: 0, due: 0 });
  const [decision, setDecision] = useState<{ latest: CosDecision | null; count: number }>({ latest: null, count: 0 });
  const [pulse, setPulse] = useState<NoteSnap | null>(null);
  const [pulseBusy, setPulseBusy] = useState(false);
  const [pulseError, setPulseError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    const { data } = await sb.from("tasks").select("assignee,due_date,status").neq("status", "done");
    const today = todayISO();
    const next = emptyRadar();
    const totals = { open: 0, due: 0 };
    for (const t of (data ?? []) as Pick<Task, "assignee" | "due_date" | "status">[]) {
      const people = membersFor(t.assignee);
      if (!people.length) continue;
      const due = !!t.due_date && t.due_date <= today;
      for (const counter of [totals, ...people.map((name) => next[name])]) {
        counter.open += 1;
        if (due) counter.due += 1;
      }
    }
    setRadar(next);
    setTaskTotals(totals);
  }, [sb]);

  const load = useCallback(async () => {
    const [d, c, p, dec] = await Promise.all([
      sb.from("cos_notes").select("*").eq("kind", "brain_dump").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      sb.from("cos_notes").select("*").eq("kind", "checkin").order("created_at", { ascending: false }).limit(60),
      sb.from("cos_notes").select("*").eq("kind", "pulse").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      sb.from("cos_decisions").select("*", { count: "exact" }).order("created_at", { ascending: false }).limit(1),
      loadTasks(),
    ]);
    const dn = d.data as CosNote | null;
    setDump(dn ? { body: dn.body, by: dn.updated_by_name ?? dn.author_name, at: dn.updated_at } : null);

    const latest: Record<PartnerName, CosNote | null> = { Endre: null, Todd: null, Joleen: null };
    for (const n of (c.data ?? []) as CosNote[]) if (n.partner && !latest[n.partner]) latest[n.partner] = n;
    setCheckins(latest);

    const pn = p.data as CosNote | null;
    setPulse(pn ? { body: pn.body, by: pn.author_name, at: pn.created_at } : null);

    setDecision({ latest: ((dec.data ?? [])[0] as CosDecision | undefined) ?? null, count: dec.count ?? 0 });
    setLoaded(true);
  }, [sb, loadTasks]);

  const refreshPulse = useCallback(async () => {
    setPulseBusy(true);
    setPulseError(null);
    try {
      const r = await askAI({ mode: "pulse" });
      const body = (r.text ?? "").trim();
      if (!body) throw new Error("Sage could not read the room. Please try again.");
      const at = new Date().toISOString();
      setPulse({ body, by: me.name, at });
      await sb.from("cos_notes").insert({ kind: "pulse", body, author_name: me.name, updated_by_name: me.name });
    } catch (e) {
      setPulseError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setPulseBusy(false);
    }
  }, [sb, me.name]);

  // First load, live Action Board counts, and a refresh when you come back to the tab.
  useEffect(() => {
    void load();
    const channel = sb
      .channel("cos-radar")
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => void loadTasks())
      .subscribe();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      void sb.removeChannel(channel);
    };
  }, [sb, load, loadTasks]);

  // Write a fresh pulse automatically if there is none or it's more than 12 hours old.
  const autoPulsed = useRef(false);
  useEffect(() => {
    if (!loaded || autoPulsed.current) return;
    autoPulsed.current = true;
    if (!pulse || Date.now() - new Date(pulse.at).getTime() > PULSE_STALE_MS) void refreshPulse();
  }, [loaded, pulse, refreshPulse]);

  return { loaded, dump, checkins, radar, taskTotals, decision, pulse, pulseBusy, pulseError, refreshPulse, reload: load, partners: PARTNER_NAMES };
}
