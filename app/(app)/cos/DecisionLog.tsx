"use client";

import { useEffect, useState } from "react";
import { Lock, ScrollText, Trash2 } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { notifyDecision } from "@/lib/push";
import { useMe } from "@/components/providers";
import type { CosDecision } from "@/lib/types";
import { prettyDate, timeAgo } from "@/lib/dates";
import { Card, ErrorNote, Spinner } from "@/components/ui";
import { ShareButton } from "@/components/ShareButton";

export function DecisionLog() {
  const me = useMe();
  const sb = getSupabase();
  const [items, setItems] = useState<CosDecision[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sb.from("cos_decisions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data, error }) => {
        if (error) setError("Could not load decisions. Please refresh.");
        else setItems((data ?? []) as CosDecision[]);
        setLoading(false);
      });
  }, [sb]);

  const lock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    const { data, error } = await sb
      .from("cos_decisions")
      .insert({ title: title.trim().slice(0, 300), details: details.trim() || null, decided_by_name: me.name })
      .select()
      .single();
    setSaving(false);
    if (error || !data) {
      setError("Could not log it. Please try again.");
      return;
    }
    setItems((list) => [data as CosDecision, ...list]);
    notifyDecision((data as CosDecision).id);
    setTitle("");
    setDetails("");
  };

  const remove = async (d: CosDecision) => {
    if (!window.confirm(`Remove this decision?\n\n"${d.title}"\n\nThis can't be undone.`)) return;
    const { error } = await sb.from("cos_decisions").delete().eq("id", d.id);
    if (error) setError("Could not remove it.");
    else setItems((list) => list.filter((x) => x.id !== d.id));
  };

  return (
    <Card>
      <div className="mb-3 flex items-center gap-2">
        <ScrollText className="text-ai" aria-hidden />
        <h2 className="text-2xl font-bold">Decision Log</h2>
        <span className="ml-auto rounded-full bg-ai-soft px-3 py-1 text-sm font-bold text-ai">{items.length} locked</span>
      </div>
      <p className="calm-hide mb-4 text-ink-soft">Write down what we decided, so nobody has to remember it.</p>

      <form onSubmit={lock} className="mb-5 space-y-2 rounded-2xl border border-line bg-paper p-3">
        <label htmlFor="decision-title" className="block text-sm font-bold">
          What did we decide?
        </label>
        <input
          id="decision-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={300}
          placeholder="e.g. Spring cohort starts March 10"
          className="min-h-11 w-full rounded-lg border border-line bg-card px-3 focus:border-ai focus:outline-none"
        />
        <label htmlFor="decision-details" className="block text-sm font-bold">
          Why, or any details <span className="font-normal text-ink-soft">(optional)</span>
        </label>
        <textarea
          id="decision-details"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          rows={2}
          className="w-full resize-y rounded-lg border border-line bg-card p-2 focus:border-ai focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="flex min-h-11 items-center gap-2 rounded-xl bg-ai px-4 font-bold text-white hover:opacity-90 disabled:opacity-50"
        >
          <Lock size={16} aria-hidden /> {saving ? "Locking…" : "Lock decision"}
        </button>
      </form>

      {error && (
        <div className="mb-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {loading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <p className="text-ink-soft">No decisions logged yet.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((d) => (
            <li key={d.id} className="flex items-start gap-2 rounded-xl border border-line bg-paper p-3">
              <Lock size={16} className="mt-1 shrink-0 text-ai" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-bold">{d.title}</p>
                {d.details && <p className="whitespace-pre-wrap text-ink-soft">{d.details}</p>}
                <p className="mt-1 text-xs text-ink-soft">
                  Decided {prettyDate(d.created_at.slice(0, 10))} · logged by {d.decided_by_name ?? "a partner"} ·{" "}
                  {timeAgo(d.created_at)}
                </p>
              </div>
              <ShareButton
                compact
                title={`Decision: ${d.title}`}
                text={`Sage decision (${prettyDate(d.created_at.slice(0, 10))}): ${d.title}${d.details ? `\n${d.details}` : ""}`}
                url="/cos"
              />
              {d.created_by.toLowerCase() === me.email.toLowerCase() && (
                <button
                  onClick={() => void remove(d)}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-ink-soft hover:text-video"
                  aria-label={`Remove decision: ${d.title}`}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
