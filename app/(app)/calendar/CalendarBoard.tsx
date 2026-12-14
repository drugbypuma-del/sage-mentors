"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CalendarPlus, Check, ExternalLink, Trash2, Users, Video } from "lucide-react";
import { getSupabase, signInWithGoogle } from "@/lib/supabase/client";
import { EVERYONE, MEMBER_NAMES, type MemberName } from "@/lib/team";
import { toISODate } from "@/lib/dates";
import { attendeeLabels, eventWhen, templateUrl } from "@/lib/calendar";
import type { CalendarEvent } from "@/lib/types";
import { useMe } from "@/components/providers";
import { Card, ErrorNote, PageTitle, Spinner } from "@/components/ui";
import { ShareButton } from "@/components/ShareButton";

const DURATIONS = [30, 45, 60] as const;

function nextHour() {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

type Result =
  | { kind: "sent"; count: number }
  | { kind: "fallback"; url: string; reason: string | null };

export function shareTextFor(e: CalendarEvent) {
  const w = eventWhen(e);
  const who = attendeeLabels(e.attendee_emails);
  return `Sage event: ${e.title} — ${w.text}${who.length ? ` (with ${who.join(", ")})` : ""}`;
}

export function CalendarBoard() {
  const me = useMe();
  const sb = getSupabase();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]>(30);
  const [picked, setPicked] = useState<MemberName[]>(() => MEMBER_NAMES.filter((n) => n !== me.name));
  const [extra, setExtra] = useState("");
  const [withVideo, setWithVideo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  // Set the default date/time on the client so it uses this person's own clock.
  useEffect(() => {
    const d = nextHour();
    setDate(toISODate(d));
    setTime(`${String(d.getHours()).padStart(2, "0")}:00`);
  }, []);

  useEffect(() => {
    sb.from("calendar_events")
      .select("*")
      .gte("end_time", new Date().toISOString())
      .order("start_time", { ascending: true })
      .limit(100)
      .then(({ data, error }) => {
        if (error) setError("Could not load events. Has supabase/schema.sql been re-run?");
        else setEvents((data ?? []) as CalendarEvent[]);
        setLoading(false);
      });

    const sub = sb
      .channel("calendar-events")
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id?: string }).id;
          setEvents((list) => list.filter((e) => e.id !== id));
        } else {
          const e = payload.new as CalendarEvent;
          setEvents((list) => (list.some((x) => x.id === e.id) ? list.map((x) => (x.id === e.id ? e : x)) : [...list, e]));
        }
      })
      .subscribe();
    return () => {
      void sb.removeChannel(sub);
    };
  }, [sb]);

  const upcoming = useMemo(
    () => [...events].filter((e) => new Date(e.end_time).getTime() >= Date.now()).sort((a, b) => (a.start_time < b.start_time ? -1 : 1)),
    [events],
  );

  const others = MEMBER_NAMES.filter((n) => n !== me.name);
  const everyone = others.every((n) => picked.includes(n));
  const toggle = (n: MemberName) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date || !time) return;
    const start = new Date(`${date}T${time}`);
    if (Number.isNaN(start.getTime())) {
      setError("Pick a valid date and time.");
      return;
    }
    setSaving(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/calendar/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          start: start.toISOString(),
          duration,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          attendees: picked,
          extraEmail: extra.trim() || undefined,
          includeVideo: withVideo,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        event?: CalendarEvent;
        google?: "sent" | "fallback";
        reason?: string | null;
        fallbackUrl?: string | null;
        error?: string;
      };
      if (!res.ok || !json.event) throw new Error(json.error ?? "Could not create the event.");
      const ev = json.event;
      setEvents((list) => (list.some((x) => x.id === ev.id) ? list : [...list, ev]));
      setResult(
        json.google === "sent"
          ? { kind: "sent", count: ev.attendee_emails.length }
          : { kind: "fallback", url: json.fallbackUrl ?? templateUrl(ev), reason: json.reason ?? null },
      );
      setTitle("");
      setExtra("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the event.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (ev: CalendarEvent) => {
    if (!window.confirm(`Remove "${ev.title}" from the team calendar?\n\nIf invites were sent, cancel it in Google Calendar too.`)) return;
    const before = events;
    setEvents((list) => list.filter((x) => x.id !== ev.id));
    const { error } = await sb.from("calendar_events").delete().eq("id", ev.id);
    if (error) {
      setEvents(before);
      setError("Could not remove the event. Please try again.");
    }
  };

  const chip = (on: boolean) =>
    `flex min-h-10 items-center gap-1 rounded-full border-2 px-3 text-sm font-bold ${
      on ? "border-cal bg-cal-soft text-cal" : "border-line bg-card text-ink-soft hover:border-cal"
    }`;

  return (
    <>
      <PageTitle icon={CalendarDays} tone="cal" title="Calendar" line="Schedule a team event. Google sends real invites from your Gmail." />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card className="h-fit">
          <h2 className="mb-3 flex items-center gap-2 text-xl font-bold">
            <CalendarPlus size={20} className="text-cal" aria-hidden /> Schedule Event
          </h2>
          <form onSubmit={create} className="space-y-3">
            <div>
              <label htmlFor="ev-title" className="mb-1 block text-sm font-bold">
                Title
              </label>
              <input
                id="ev-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="Example: Weekly partner sync"
                className="min-h-11 w-full rounded-xl border border-line bg-paper px-3 focus:border-cal focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <label htmlFor="ev-date" className="mb-1 block text-sm font-bold">
                  Date
                </label>
                <input
                  id="ev-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-paper px-2.5"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="ev-time" className="mb-1 block text-sm font-bold">
                  Start time
                </label>
                <input
                  id="ev-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-paper px-2.5"
                />
              </div>
            </div>

            <fieldset>
              <legend className="mb-1 text-sm font-bold">Duration</legend>
              <div className="grid grid-cols-3 gap-2">
                {DURATIONS.map((d) => (
                  <button key={d} type="button" aria-pressed={duration === d} onClick={() => setDuration(d)} className={`${chip(duration === d)} justify-center`}>
                    {d}m
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-1 text-sm font-bold">Invite</legend>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={everyone}
                  onClick={() => setPicked(everyone ? [] : others)}
                  className={chip(everyone)}
                >
                  {everyone && <Check size={14} aria-hidden />} {EVERYONE}
                </button>
                {others.map((n) => (
                  <button key={n} type="button" aria-pressed={picked.includes(n)} onClick={() => toggle(n)} className={chip(picked.includes(n))}>
                    {picked.includes(n) && <Check size={14} aria-hidden />} {n}
                  </button>
                ))}
              </div>
              <label htmlFor="ev-extra" className="mt-2 mb-1 block text-sm font-bold">
                Extra guest email <span className="font-normal text-ink-soft">(optional)</span>
              </label>
              <input
                id="ev-extra"
                type="email"
                inputMode="email"
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
                placeholder="guest@example.com"
                className="min-h-11 w-full rounded-xl border border-line bg-paper px-3 focus:border-cal focus:outline-none"
              />
            </fieldset>

            <label className="flex min-h-11 items-center gap-3 font-bold">
              <input type="checkbox" checked={withVideo} onChange={(e) => setWithVideo(e.target.checked)} className="h-5 w-5 accent-[#0369a1]" />
              Include Sage Video Room link
            </label>

            <button
              type="submit"
              disabled={saving || !title.trim() || !date || !time}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-cal px-5 font-bold text-white hover:opacity-90 disabled:opacity-50"
            >
              <CalendarPlus size={18} aria-hidden /> {saving ? "Creating…" : "Create & Send Invites"}
            </button>
          </form>

          {result?.kind === "sent" && (
            <p role="status" className="mt-3 rounded-xl bg-tasks-soft px-4 py-3 font-bold text-tasks">
              Done! Google Calendar sent {result.count === 1 ? "1 invite" : `${result.count} invites`} from your Gmail.
            </p>
          )}
          {result?.kind === "fallback" && (
            <div role="status" className="mt-3 space-y-2 rounded-xl bg-files-soft px-4 py-3">
              <p className="font-bold text-files">Saved for the team. One more tap to send the Google invites:</p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={result.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center gap-2 rounded-xl bg-cal px-4 font-bold text-white hover:opacity-90"
                >
                  <ExternalLink size={16} aria-hidden /> Add &amp; invite in Google Calendar
                </a>
                {(result.reason === "needs_permission" || result.reason === "not_connected") && (
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle("/calendar", "calendar")}
                    className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-4 font-bold hover:border-cal"
                  >
                    Connect Google Calendar
                  </button>
                )}
              </div>
              {(result.reason === "needs_permission" || result.reason === "not_connected") && (
                <p className="text-sm text-ink-soft">
                  Connect once and future events will send invites automatically. Google will ask to let Sage manage
                  events on your own calendars: Sage only adds the events you schedule here, and never reads your
                  email or your Drive.
                </p>
              )}
            </div>
          )}
          {error && (
            <div className="mt-3">
              <ErrorNote>{error}</ErrorNote>
            </div>
          )}
        </Card>

        <section aria-labelledby="upcoming-title">
          <h2 id="upcoming-title" className="mb-3 text-2xl font-bold">
            Upcoming Events
          </h2>
          {loading ? (
            <Spinner label="Loading events…" />
          ) : upcoming.length === 0 ? (
            <p className="text-ink-soft">Nothing scheduled yet. Create the first event on the left.</p>
          ) : (
            <ul className="space-y-3">
              {upcoming.map((ev) => (
                <EventCard key={ev.id} ev={ev} mine={ev.created_by.toLowerCase() === me.email} onRemove={() => void remove(ev)} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function EventCard({ ev, mine, onRemove }: { ev: CalendarEvent; mine: boolean; onRemove: () => void }) {
  const w = eventWhen(ev);
  const who = attendeeLabels(ev.attendee_emails);
  const hasVideo = !!ev.location_or_link && /\/video(\?|$)/.test(ev.location_or_link);
  const live = Date.now() >= new Date(ev.start_time).getTime() - 10 * 60_000;
  const action = "flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-bold";

  return (
    <li className="calm-flat rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="calm-plain flex w-14 shrink-0 flex-col items-center rounded-xl bg-cal-soft py-1.5 text-cal">
          <span className="text-xs font-bold uppercase">{new Date(ev.start_time).toLocaleDateString(undefined, { month: "short" })}</span>
          <span className="text-xl leading-none font-bold">{new Date(ev.start_time).getDate()}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="break-words text-lg leading-snug font-bold">{ev.title}</p>
          <p className="text-sm text-ink-soft">
            {w.day} · {w.from}–{w.to}
          </p>
          <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-soft">
            <Users size={14} className="mt-1 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
              {ev.created_by_name ?? "A partner"}
              {who.length ? ` with ${who.join(", ")}` : ""}
            </span>
          </p>
        </div>
      </div>
      <div className="-ml-1 mt-3 flex flex-wrap items-center gap-1">
        {hasVideo && (
          <a href="/video?join=1" className={`${action} ${live ? "bg-video text-white hover:opacity-90" : "text-video hover:bg-video-soft"}`}>
            <Video size={15} aria-hidden /> Join Video
          </a>
        )}
        <a
          href={ev.google_event_url ?? templateUrl(ev)}
          target="_blank"
          rel="noopener noreferrer"
          className={`${action} text-cal hover:bg-cal-soft`}
        >
          <ExternalLink size={15} aria-hidden /> Open in Google Calendar
        </a>
        <ShareButton compact title={ev.title} text={shareTextFor(ev)} url={ev.location_or_link ?? "/calendar"} />
        {mine && (
          <button onClick={onRemove} className={`${action} ml-auto text-ink-soft hover:bg-video-soft hover:text-video`} aria-label={`Remove event: ${ev.title}`}>
            <Trash2 size={15} aria-hidden />
          </button>
        )}
      </div>
    </li>
  );
}
