"use client";

import { useState } from "react";
import { Activity, Brain, Briefcase, Radar, RefreshCw, ScrollText, Target, Users } from "lucide-react";
import { MEMBER_NAMES, type PartnerName } from "@/lib/team";
import type { CheckinStatus } from "@/lib/types";
import { timeAgo } from "@/lib/dates";
import { GridCard } from "@/components/GridCard";
import { Modal } from "@/components/Modal";
import { Card, ErrorNote, Spinner } from "@/components/ui";
import { TopThree, useTopThree } from "./TopThree";
import { BrainDump } from "./BrainDump";
import { PartnerCheckins } from "./PartnerCheckins";
import { DecisionLog } from "./DecisionLog";
import { useCosPreview } from "./useCosPreview";

export interface FollowupPrefill {
  partner: PartnerName;
  text: string;
  nonce: number;
}

type View = "top" | "brain" | "checkins" | "pulse" | "decisions";

const VIEW_LABEL: Record<View, string> = {
  top: "Today's Top 3",
  brain: "Brain Dump",
  checkins: "Partner Check-ins",
  pulse: "Daily Pulse",
  decisions: "Decision Log",
};

const STATUS: Record<CheckinStatus, { label: string; dot: string }> = {
  on_track: { label: "On track", dot: "bg-tasks" },
  needs_help: { label: "Needs help", dot: "bg-video" },
  waiting: { label: "Waiting", dot: "bg-files" },
};

function oneLine(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

export function ChiefOfStaff() {
  const top = useTopThree();
  const preview = useCosPreview();
  const [view, setView] = useState<View | null>(null);
  const [autoOrganize, setAutoOrganize] = useState(false);
  const [prefill, setPrefill] = useState<FollowupPrefill | null>(null);

  const close = () => {
    setView(null);
    setAutoOrganize(false);
    setPrefill(null);
    void preview.reload();
  };

  // Card 1: Top 3
  const filled = ([1, 2, 3] as const).filter((n) => top.slots[n].title.trim());
  const doneCount = filled.filter((n) => top.slots[n].done).length;
  const firstOpen = filled.find((n) => !top.slots[n].done) ?? filled[0];
  const topLine = top.loading ? "Loading…" : firstOpen ? `#${firstOpen} ${top.slots[firstOpen].title}` : "Set today's focus";

  // Card 2: Brain dump
  const dumpText = preview.dump?.body.trim() ? oneLine(preview.dump.body) : null;

  // Card 3: Check-ins
  const needHelp = preview.partners.filter((p) => preview.checkins[p]?.status === "needs_help").length;
  const anyCheckin = preview.partners.some((p) => preview.checkins[p]);

  // Card 5: Radar
  const totalOpen = MEMBER_NAMES.reduce((n, m) => n + preview.radar[m].open, 0);
  const totalDue = MEMBER_NAMES.reduce((n, m) => n + preview.radar[m].due, 0);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:mb-6 sm:gap-4">
        <div className="calm-plain hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-ai-soft text-ai sm:flex">
          <Briefcase size={28} aria-hidden />
        </div>
        <h1 className="text-lg leading-tight font-bold sm:text-3xl">Chief of Staff</h1>
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-ai bg-ai-soft px-2.5 py-1 text-xs leading-snug font-bold text-ai sm:ml-auto sm:px-3 sm:text-sm">
          <Users size={14} className="shrink-0" aria-hidden />
          Managed by Dario · Shared with all partners for continuity
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4">
        <GridCard
          onClick={() => setView("top")}
          tone="ai"
          icon={Target}
          title="Today's Top 3"
          line={<span className={firstOpen ? "font-bold text-ink" : ""}>{topLine}</span>}
          badge={top.loading ? null : `${doneCount}/${filled.length || 3} done`}
          highlight={filled.length === 3 && doneCount === 3}
        />

        <GridCard
          onClick={() => setView("brain")}
          tone="files"
          icon={Brain}
          title="Brain Dump"
          line={!preview.loaded ? "Loading…" : (dumpText ?? "Tap to capture thoughts")}
          action={{
            label: "Organize with AI",
            onClick: () => {
              setAutoOrganize(!!dumpText);
              setView("brain");
            },
          }}
        />

        <GridCard
          onClick={() => setView("checkins")}
          tone="chat"
          icon={Users}
          title="Partner Check-ins"
          line={
            !preview.loaded ? (
              "Loading…"
            ) : (
              <>
                {preview.partners.map((p) => {
                  const s = preview.checkins[p]?.status ?? null;
                  const info = s ? STATUS[s] : null;
                  return (
                    <span key={p} className="mr-2 inline-flex items-center gap-1 whitespace-nowrap sm:mr-3">
                      <span
                        aria-hidden
                        className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${info ? info.dot : "border border-line-strong bg-card"}`}
                      />
                      <span className="text-ink">{p}</span>
                      <span className="sr-only sm:not-sr-only">: {info ? info.label : "No check-in"}</span>
                    </span>
                  );
                })}
              </>
            )
          }
          badge={
            !preview.loaded
              ? null
              : needHelp > 0
                ? `${needHelp} need${needHelp === 1 ? "s" : ""} help`
                : anyCheckin
                  ? "All steady"
                  : "No check-ins yet"
          }
          highlight={needHelp > 0}
        />

        <GridCard
          onClick={() => setView("pulse")}
          tone="video"
          icon={Activity}
          title="Daily Pulse"
          line={
            preview.pulseBusy && !preview.pulse
              ? "Reading the room…"
              : (preview.pulse?.body ?? (preview.loaded ? "Tap Refresh for a quick read on the team." : "Loading…"))
          }
          badge={preview.pulse ? timeAgo(preview.pulse.at) : undefined}
          action={{
            label: preview.pulseBusy ? "Refreshing…" : "Refresh",
            onClick: () => void preview.refreshPulse(),
            disabled: preview.pulseBusy,
          }}
        />

        <GridCard
          href="/tasks"
          tone="tasks"
          icon={Radar}
          title="Team Radar"
          line={
            !preview.loaded ? (
              "Loading…"
            ) : (
              <>
                {MEMBER_NAMES.map((m) => {
                  const r = preview.radar[m];
                  return (
                    <span key={m} className="mr-2 inline-block whitespace-nowrap sm:mr-3">
                      <span className="text-ink">{m}</span> <span className="font-bold text-ink">{r.open}</span>
                      {r.due > 0 && (
                        <span className="font-bold text-video">
                          <span className="hidden sm:inline"> ({r.due} due)</span>
                          <span className="sm:hidden" aria-hidden>
                            !
                          </span>
                          <span className="sr-only sm:hidden">, {r.due} due</span>
                        </span>
                      )}
                    </span>
                  );
                })}
              </>
            )
          }
          badge={!preview.loaded ? null : `${totalOpen} open · ${totalDue} due`}
          highlight={totalDue > 0}
        />

        <GridCard
          onClick={() => setView("decisions")}
          tone="ai"
          icon={ScrollText}
          title="Decision Log"
          line={
            !preview.loaded ? (
              "Loading…"
            ) : preview.decision.latest ? (
              <span className="font-bold text-ink">{preview.decision.latest.title}</span>
            ) : (
              "No decisions logged yet"
            )
          }
          badge={!preview.loaded ? null : `${preview.decision.count} ${preview.decision.count === 1 ? "decision" : "decisions"}`}
        />
      </div>

      <Modal open={view !== null} label={view ? VIEW_LABEL[view] : "Chief of Staff"} backLabel="Chief of Staff" onClose={close}>
        <div key={view ?? "none"}>
          {view === "top" && <TopThree state={top} />}
          {view === "brain" && (
            <BrainDump
              autoOrganize={autoOrganize}
              canAddToTop={top.hasEmptySlot}
              onAddToTop={top.fillFirstEmpty}
              onFollowup={(partner, text) => {
                setPrefill({ partner, text, nonce: Date.now() });
                setView("checkins");
              }}
            />
          )}
          {view === "checkins" && <PartnerCheckins prefill={prefill} />}
          {view === "pulse" && (
            <Card>
              <div className="mb-3 flex items-center gap-2">
                <Activity className="text-video" aria-hidden />
                <h2 className="text-2xl font-bold">Daily Pulse</h2>
              </div>
              <p className="calm-hide mb-4 text-ink-soft">A quick AI read on the last 3 days of Team Chat and the Action Board.</p>
              {preview.pulseBusy ? (
                <Spinner label="Reading the room…" />
              ) : preview.pulse ? (
                <>
                  <p className="readable text-lg">{preview.pulse.body}</p>
                  <p className="mt-2 text-sm text-ink-soft">
                    Refreshed by {preview.pulse.by ?? "a partner"} · {timeAgo(preview.pulse.at)}
                  </p>
                </>
              ) : (
                <p className="text-ink-soft">No pulse yet.</p>
              )}
              {preview.pulseError && (
                <div className="mt-3">
                  <ErrorNote>{preview.pulseError}</ErrorNote>
                </div>
              )}
              <button
                onClick={() => void preview.refreshPulse()}
                disabled={preview.pulseBusy}
                className="mt-4 flex min-h-11 items-center gap-2 rounded-xl bg-video px-4 font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                <RefreshCw size={16} aria-hidden /> Refresh
              </button>
            </Card>
          )}
          {view === "decisions" && <DecisionLog />}
        </div>
      </Modal>
    </>
  );
}
