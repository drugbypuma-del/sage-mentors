import type { CalendarEvent } from "@/lib/types";
import { TEAM } from "@/lib/team";

/** 2026-12-08T15:00:00.000Z → 20261208T150000Z (Google Calendar template format). */
function gcalStamp(iso: string) {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** One-click "add to my Google Calendar" link, pre-filled with title, time, place and guests. */
export function templateUrl(
  e: Pick<CalendarEvent, "title" | "description" | "start_time" | "end_time" | "location_or_link" | "attendee_emails">,
) {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${gcalStamp(e.start_time)}/${gcalStamp(e.end_time)}`,
  });
  if (e.description) p.set("details", e.description);
  if (e.location_or_link) p.set("location", e.location_or_link);
  if (e.attendee_emails.length) p.set("add", e.attendee_emails.join(","));
  return `https://calendar.google.com/calendar/render?${p}`;
}

/** "Tue, Dec 8 · 3:00 PM" in the viewer's own time zone. */
export function eventWhen(e: Pick<CalendarEvent, "start_time" | "end_time">) {
  const s = new Date(e.start_time);
  const day = s.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const from = s.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const to = new Date(e.end_time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return { day, from, to, text: `${day} · ${from}–${to}` };
}

/** Partner names for team emails, raw email for outside guests. */
export function attendeeLabels(emails: string[]) {
  return emails.map((e) => TEAM.find((m) => m.email === e.toLowerCase())?.name ?? e);
}
