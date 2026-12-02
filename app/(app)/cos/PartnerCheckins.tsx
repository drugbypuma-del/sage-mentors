"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Users } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { notifyCheckin } from "@/lib/push";
import { useMe } from "@/components/providers";
import { PARTNER_NAMES, type PartnerName } from "@/lib/team";
import type { CheckinStatus, CosNote } from "@/lib/types";
import { timeAgo } from "@/lib/dates";
import { Avatar, Card, ErrorNote, Spinner } from "@/components/ui";
import type { FollowupPrefill } from "./ChiefOfStaff";

const STATUSES: { id: CheckinStatus; label: string; on: string }[] = [
  { id: "on_track", label: "On track", on: "border-tasks bg-tasks-soft text-tasks" },
  { id: "needs_help", label: "Needs help", on: "border-video bg-video-soft text-video" },
  { id: "waiting", label: "Waiting on them", on: "border-files bg-files-soft text-files" },
];

export function PartnerCheckins({ prefill }: { prefill: FollowupPrefill | null }) {
  const sb = getSupabase();
  const [notes, setNotes] = useState<CosNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sb.from("cos_notes")
      .select("*")
      .eq("kind", "checkin")
      .order("created_at", { ascending: false })
      .limit(90)
      .then(({ data, error }) => {
        if (error) setError("Could not load check-ins. Please refresh.");
        else setNotes((data ?? []) as CosNote[]);
        setLoading(false);
      });
  }, [sb]);

  const byPartner = useMemo(() => {
    const map: Record<PartnerName, CosNote[]> = { Endre: [], Todd: [], Joleen: [] };
    for (const n of notes) if (n.partner) map[n.partner].push(n);
    return map;
  }, [notes]);

  return (
    <Card>
      <div className="mb-3 flex items-center gap-2">
        <Users className="text-chat" aria-hidden />
        <h2 className="text-2xl font-bold">Partner check-ins</h2>
      </div>
      <p className="calm-hide mb-4 text-ink-soft">A quick note on how each partner is doing, and what happens next.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          {PARTNER_NAMES.map((p) => (
            <PartnerCard
              key={p}
              partner={p}
              history={byPartner[p]}
              prefill={prefill?.partner === p ? prefill : null}
              onSaved={(n) => setNotes((list) => [n, ...list])}
            />
          ))}
        </div>
      )}
    </Card>
  );
}

function PartnerCard({
  partner,
  history,
  prefill,
  onSaved,
}: {
  partner: PartnerName;
  history: CosNote[];
  prefill: FollowupPrefill | null;
  onSaved: (n: CosNote) => void;
}) {
  const me = useMe();
  const latest = history[0] ?? null;
  const [status, setStatus] = useState<CheckinStatus | null>(latest?.status ?? null);
  const [body, setBody] = useState(latest?.body ?? "");
  const [nextStep, setNextStep] = useState(latest?.next_step ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // A follow-up sent from the brain dump lands in "Next step".
  useEffect(() => {
    if (!prefill) return;
    setNextStep((cur) => (cur.trim() ? `${cur.trim()}\n${prefill.text}` : prefill.text));
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [prefill]);

  const save = async () => {
    setSaving(true);
    setError(null);
    const { data, error } = await getSupabase()
      .from("cos_notes")
      .insert({
        kind: "checkin",
        partner,
        status,
        body: body.trim(),
        next_step: nextStep.trim() || null,
        author_name: me.name,
        updated_by_name: me.name,
      })
      .select()
      .single();
    setSaving(false);
    if (error || !data) {
      setError("Could not save. Please try again.");
      return;
    }
    onSaved(data as CosNote);
    notifyCheckin((data as CosNote).id);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2500);
  };

  return (
    <div ref={cardRef} className="rounded-2xl border border-line bg-paper p-4">
      <div className="mb-3 flex items-center gap-3">
        <Avatar name={partner} />
        <div>
          <h3 className="text-lg font-bold">{partner}</h3>
          <p className="text-sm text-ink-soft">{latest
              ? `Last check-in ${timeAgo(latest.created_at)} · by ${latest.author_name ?? "Dario"}`
              : "No check-ins yet"}</p>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label={`How is ${partner} doing?`}>
        {STATUSES.map((s) => (
          <button
            key={s.id}
            role="radio"
            aria-checked={status === s.id}
            onClick={() => setStatus(status === s.id ? null : s.id)}
            className={`min-h-10 rounded-full border-2 px-3 text-sm font-bold ${status === s.id ? s.on : "border-line bg-card hover:border-ink-soft"}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <label htmlFor={`ci-body-${partner}`} className="mb-1 block text-sm font-bold">
        Notes
      </label>
      <textarea
        id={`ci-body-${partner}`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={2}
        placeholder={`How is ${partner} doing?`}
        className="mb-2 w-full resize-y rounded-xl border border-line bg-card p-2 focus:border-chat focus:outline-none"
      />
      <label htmlFor={`ci-next-${partner}`} className="mb-1 block text-sm font-bold">
        Next step
      </label>
      <textarea
        id={`ci-next-${partner}`}
        value={nextStep}
        onChange={(e) => setNextStep(e.target.value)}
        rows={2}
        placeholder="What happens next?"
        className="w-full resize-y rounded-xl border border-line bg-card p-2 focus:border-chat focus:outline-none"
      />

      <div className="mt-3 flex items-center gap-3">
        <button
          onClick={save}
          disabled={saving || (!body.trim() && !nextStep.trim() && !status)}
          className="min-h-11 rounded-xl bg-chat px-4 font-bold text-white hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save check-in"}
        </button>
        {justSaved && (
          <span role="status" className="font-bold text-tasks">
            Saved
          </span>
        )}
      </div>
      {error && (
        <div className="mt-2">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {history.length > 1 && (
        <details className="mt-3">
          <summary className="min-h-9 text-sm font-bold text-ink-soft">Past check-ins ({history.length - 1})</summary>
          <ul className="mt-2 space-y-2">
            {history.slice(1, 6).map((h) => (
              <li key={h.id} className="rounded-lg border border-line bg-card p-2 text-sm">
                <p className="font-bold text-ink-soft">
                  {timeAgo(h.created_at)} · by {h.author_name ?? "Dario"}
                  {h.status && ` · ${STATUSES.find((s) => s.id === h.status)?.label}`}
                </p>
                {h.body && <p className="whitespace-pre-wrap">{h.body}</p>}
                {h.next_step && (
                  <p className="whitespace-pre-wrap">
                    <span className="font-bold">Next:</span> {h.next_step}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
