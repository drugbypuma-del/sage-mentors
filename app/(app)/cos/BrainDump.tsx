"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Brain, Lightbulb, ListChecks, Sparkles, Target, Users } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { notifyTasks } from "@/lib/push";
import { askAI } from "@/lib/ai-client";
import { useMe } from "@/components/providers";
import type { CosNote, OrganizedDump } from "@/lib/types";
import type { PartnerName } from "@/lib/team";
import { timeAgo } from "@/lib/dates";
import { Card, ErrorNote, Spinner } from "@/components/ui";

function parseOrganized(body: string): OrganizedDump | null {
  try {
    const o = JSON.parse(body) as OrganizedDump;
    return Array.isArray(o.action_items) ? o : null;
  } catch {
    return null;
  }
}

export function BrainDump({
  autoOrganize = false,
  canAddToTop,
  onAddToTop,
  onFollowup,
}: {
  autoOrganize?: boolean;
  canAddToTop: boolean;
  onAddToTop: (title: string) => boolean;
  onFollowup: (partner: PartnerName, text: string) => void;
}) {
  const me = useMe();
  const sb = getSupabase();
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [organized, setOrganized] = useState<{ data: OrganizedDump; at: string; by: string | null } | null>(null);
  const [lastEdit, setLastEdit] = useState<{ by: string | null; at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [used, setUsed] = useState<Set<string>>(new Set());

  const idRef = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    Promise.all([
      sb.from("cos_notes").select("*").eq("kind", "brain_dump").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      sb.from("cos_notes").select("*").eq("kind", "organized").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]).then(([dump, org]) => {
      const d = dump.data as CosNote | null;
      if (d) {
        idRef.current = d.id;
        setText(d.body);
        setLastEdit({ by: d.updated_by_name ?? d.author_name, at: d.updated_at });
      }
      const o = org.data as CosNote | null;
      const parsed = o ? parseOrganized(o.body) : null;
      if (o && parsed) setOrganized({ data: parsed, at: o.created_at, by: o.author_name });
      setLoading(false);
      // Opened from the card's "Organize with AI" pill: sort right away.
      if (autoOrganize && d?.body.trim()) void organize(d.body);
    });
  }, [sb]);

  const persist = useCallback(
    async (body: string) => {
      setSaved("saving");
      let failed = false;
      if (idRef.current) {
        const { error } = await sb.from("cos_notes").update({ body, updated_by_name: me.name }).eq("id", idRef.current);
        failed = !!error;
      } else {
        const { data, error } = await sb
          .from("cos_notes")
          .insert({ kind: "brain_dump", body, author_name: me.name, updated_by_name: me.name })
          .select()
          .single();
        if (!error && data) idRef.current = (data as CosNote).id;
        failed = !!error;
      }
      setSaved(failed ? "error" : "saved");
      if (!failed) setLastEdit({ by: me.name, at: new Date().toISOString() });
    },
    [sb, me.name],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const onChange = (v: string) => {
    setText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(v), 800);
  };

  const organize = async (input: string = text) => {
    if (!input.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await askAI({ mode: "organize", input });
      if (!r.organized) throw new Error("Sage could not sort that. Please try again.");
      const at = new Date().toISOString();
      setOrganized({ data: r.organized, at, by: me.name });
      setUsed(new Set());
      await sb
        .from("cos_notes")
        .insert({ kind: "organized", body: JSON.stringify(r.organized), author_name: me.name, updated_by_name: me.name });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const toBoard = async (item: string) => {
    const { data, error } = await sb
      .from("tasks")
      .insert({ title: item.slice(0, 300), assignee: "Dario", source: "chief" })
      .select("id")
      .single();
    if (error) setError("Could not add it to the Action Board.");
    else {
      setUsed((s) => new Set(s).add(`board:${item}`));
      if (data) notifyTasks([(data as { id: string }).id]);
    }
  };

  const toTop = (item: string) => {
    if (onAddToTop(item)) setUsed((s) => new Set(s).add(`top:${item}`));
  };

  const clearPage = () => {
    if (!window.confirm("Clear the brain dump page? Your sorted lists stay.")) return;
    onChange("");
  };

  const smallBtn =
    "flex min-h-9 items-center gap-1 rounded-lg border border-line bg-card px-2 text-sm font-bold hover:border-ai disabled:opacity-50 disabled:hover:border-line";

  return (
    <Card>
      <div className="mb-3 flex items-center gap-2">
        <Brain className="text-ai" aria-hidden />
        <h2 className="text-2xl font-bold">Brain dump</h2>
        {text && (
          <button onClick={clearPage} className="ml-auto min-h-9 rounded-lg px-2 text-sm font-bold text-ink-soft hover:bg-paper">
            Clear page
          </button>
        )}
      </div>
      <p className="calm-hide mb-3 text-ink-soft">Get it all out of your head. Messy is fine. Sage will sort it.</p>

      {loading ? (
        <Spinner />
      ) : (
        <>
          <label htmlFor="brain-dump" className="sr-only">
            Brain dump
          </label>
          <textarea
            id="brain-dump"
            value={text}
            onChange={(e) => onChange(e.target.value)}
            rows={10}
            placeholder={"call venue about saturday\nask Endre re: budget\nidea: alumni panel in spring?\n…"}
            className="w-full resize-y rounded-xl border border-line bg-paper p-3 focus:border-ai focus:outline-none"
          />
          <p className={`text-sm ${saved === "error" ? "font-bold text-video" : "text-ink-soft"}`} aria-live="polite">
            {saved === "saving"
              ? "Saving…"
              : saved === "error"
                ? "Not saved — check connection"
                : lastEdit
                  ? `Saved · Updated by ${lastEdit.by ?? "Dario"} · ${timeAgo(lastEdit.at)}`
                  : "Saves as you type"}
          </p>

          <button
            onClick={() => void organize()}
            disabled={busy || !text.trim()}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-ai px-4 font-bold text-white hover:opacity-90 disabled:opacity-50"
          >
            <Sparkles size={18} aria-hidden /> {busy ? "Sorting…" : "Organize with AI"}
          </button>
          {busy && (
            <div className="mt-3">
              <Spinner label="Sage is sorting your thoughts…" />
            </div>
          )}
          {error && (
            <div className="mt-3">
              <ErrorNote>{error}</ErrorNote>
            </div>
          )}

          {organized && (
            <div className="mt-5 space-y-5">
              <p className="text-sm text-ink-soft">
                Sorted by {organized.by ?? "Dario"} · {timeAgo(organized.at)}
              </p>

              <Group icon={ListChecks} title="Action items" tone="text-tasks" empty="No action items.">
                {organized.data.action_items.map((item, i) => (
                  <li key={i} className="rounded-xl border border-line bg-paper p-3">
                    <p className="font-bold">{item}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        className={smallBtn}
                        disabled={!canAddToTop || used.has(`top:${item}`)}
                        onClick={() => toTop(item)}
                        title={canAddToTop ? "" : "Your Top 3 is full"}
                      >
                        <Target size={14} aria-hidden /> {used.has(`top:${item}`) ? "In Top 3" : "Add to Top 3"}
                      </button>
                      <button className={smallBtn} disabled={used.has(`board:${item}`)} onClick={() => void toBoard(item)}>
                        <ArrowRight size={14} aria-hidden /> {used.has(`board:${item}`) ? "On the board" : "Send to Action Board"}
                      </button>
                    </div>
                  </li>
                ))}
              </Group>

              <Group icon={Users} title="Partner follow-ups" tone="text-chat" empty="No follow-ups.">
                {organized.data.partner_followups.map((f, i) => (
                  <li key={i} className="rounded-xl border border-line bg-paper p-3">
                    <p>
                      <span className="font-bold">{f.partner}:</span> {f.item}
                    </p>
                    <button className={`${smallBtn} mt-2`} onClick={() => onFollowup(f.partner, f.item)}>
                      <ArrowRight size={14} aria-hidden /> Add to {f.partner}&apos;s check-in
                    </button>
                  </li>
                ))}
              </Group>

              <Group icon={Lightbulb} title="Parking lot" tone="text-files" empty="Nothing parked.">
                {organized.data.parking_lot.map((item, i) => (
                  <li key={i} className="rounded-xl border border-line bg-paper px-3 py-2">
                    {item}
                  </li>
                ))}
              </Group>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function Group({
  icon: Icon,
  title,
  tone,
  empty,
  children,
}: {
  icon: typeof Brain;
  title: string;
  tone: string;
  empty: string;
  children: React.ReactNode[];
}) {
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 text-lg font-bold">
        <Icon size={18} className={tone} aria-hidden /> {title}
        <span className="rounded-full bg-paper px-2 text-sm">{children.length}</span>
      </h3>
      {children.length === 0 ? <p className="text-ink-soft">{empty}</p> : <ul className="space-y-2">{children}</ul>}
    </section>
  );
}
