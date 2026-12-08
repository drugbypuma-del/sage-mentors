import { NextResponse, type NextRequest } from "next/server";
import { DRIVE_TOKEN_COOKIE, getTeamUser } from "@/lib/supabase/server";
import { driveCookieOptions, getPersonalGoogleToken, type DriveToken } from "@/lib/google-drive";
import { TEAM, nameForEmail } from "@/lib/team";
import { clip, deliver, pushConfigured, type PushNote } from "@/lib/push-server";
import type { CalendarEvent } from "@/lib/types";
import { templateUrl } from "@/lib/calendar";

export const dynamic = "force-dynamic";

const DURATIONS = [30, 45, 60];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function validTimeZone(tz: unknown): string {
  if (typeof tz !== "string" || !tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

/**
 * Schedules a team event:
 *  1. saves it in Supabase (so it shows on everyone's Calendar page),
 *  2. creates it in the creator's own Google Calendar with sendUpdates=all, so Google
 *     emails real invites from their Gmail to every attendee,
 *  3. if Google isn't connected (or lacks Calendar permission), returns a pre-filled
 *     Google Calendar link instead so they can add and invite in one click,
 *  4. sends a lock-screen push to invited partners (same pipeline as /api/push/send).
 */
export async function POST(request: NextRequest) {
  const { supabase, user } = await getTeamUser();
  if (!user) return bad("Please sign in first.", 401);

  const me = user.email!.toLowerCase();
  const myName = nameForEmail(me);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return bad("Nothing to schedule.");

  const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 2000) : "";
  const start = typeof body.start === "string" ? new Date(body.start) : null;
  const duration = Number(body.duration);
  const timeZone = validTimeZone(body.timeZone);
  const includeVideo = body.includeVideo === true;

  if (!title) return bad("Give the event a title.");
  if (!start || Number.isNaN(start.getTime())) return bad("Pick a date and start time.");
  if (!DURATIONS.includes(duration)) return bad("Pick a length: 30, 45 or 60 minutes.");

  // Attendees: chosen partners (by name) plus one optional extra guest email.
  const names = Array.isArray(body.attendees) ? body.attendees.filter((x): x is string => typeof x === "string") : [];
  const partnerEmails = TEAM.filter((m) => names.includes(m.name)).map((m) => m.email);
  const extra = typeof body.extraEmail === "string" ? body.extraEmail.trim().toLowerCase() : "";
  if (extra && !EMAIL_RE.test(extra)) return bad("That guest email doesn't look right.");
  const attendees = [...new Set([...partnerEmails, ...(extra ? [extra] : [])])].filter((e) => e !== me);

  const origin = new URL(request.url).origin;
  const videoLink = includeVideo ? `${origin}/video` : null;
  const end = new Date(start.getTime() + duration * 60_000);

  // 1. Save it for the team.
  const { data: inserted, error: insertError } = await supabase
    .from("calendar_events")
    .insert({
      title,
      description: description || null,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      location_or_link: videoLink,
      created_by: me,
      created_by_name: myName,
      attendee_emails: attendees,
    })
    .select()
    .single();
  if (insertError || !inserted) {
    console.error("calendar insert failed", insertError?.message);
    return bad("Could not save the event. Has supabase/schema.sql been re-run?", 500);
  }
  let event = inserted as CalendarEvent;

  // 2. Create it in the creator's Google Calendar, which sends the invites.
  const gBody = {
    summary: title,
    description: [description, videoLink ? `Join the Sage video room: ${videoLink}` : "", "Scheduled from Sage Mentors."]
      .filter(Boolean)
      .join("\n\n"),
    ...(videoLink ? { location: videoLink } : {}),
    start: { dateTime: start.toISOString(), timeZone },
    end: { dateTime: end.toISOString(), timeZone },
    attendees: attendees.map((email) => ({ email })),
    reminders: { useDefault: true },
  };
  const insertGoogle = (token: string) =>
    fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(gBody),
      cache: "no-store",
    });

  let google: "sent" | "fallback" = "fallback";
  let reason: "not_connected" | "needs_permission" | "google_error" | null = "not_connected";
  let token: DriveToken | null = null;
  let dropCookie = false;
  try {
    token = await getPersonalGoogleToken(supabase, me);
    let res = token ? await insertGoogle(token.token) : null;
    if (res?.status === 401) {
      // The hour-long cookie token expired: try once more with a fresh one.
      dropCookie = true;
      token = await getPersonalGoogleToken(supabase, me, { skipCookie: true });
      res = token ? await insertGoogle(token.token) : null;
    }
    if (res?.ok) {
      const g = (await res.json()) as { id?: string; htmlLink?: string };
      google = "sent";
      reason = null;
      const { data: updated } = await supabase
        .from("calendar_events")
        .update({ google_event_id: g.id ?? null, google_event_url: g.htmlLink ?? null })
        .eq("id", event.id)
        .select()
        .single();
      if (updated) event = updated as CalendarEvent;
    } else if (res) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      console.error("Google Calendar insert failed", res.status, detail);
      reason = res.status === 403 ? "needs_permission" : res.status === 401 ? "not_connected" : "google_error";
    }
  } catch (e) {
    console.error("Google Calendar unreachable", (e as Error).message);
    reason = "google_error";
  }

  // 4. Tell invited partners' phones.
  const invitedPartners = TEAM.map((m) => m.email).filter((e) => attendees.includes(e));
  if (invitedPartners.length && pushConfigured()) {
    const when = start.toLocaleString("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const note: PushNote = {
      title: `${myName} scheduled: ${clip(title, 70)} on ${when}`,
      body: google === "sent" ? "A Google Calendar invite is in your inbox." : "Open Sage Mentors to add it to your calendar.",
      url: "/calendar",
      tag: `calendar-${event.id}`,
    };
    try {
      await deliver(supabase, new Map(invitedPartners.map((e) => [e, note])), origin);
    } catch (e) {
      console.error("calendar push failed", (e as Error).message);
    }
  }

  const res = NextResponse.json({
    event,
    google,
    reason,
    fallbackUrl: google === "sent" ? null : templateUrl(event),
  });
  if (token?.cookie) res.cookies.set(DRIVE_TOKEN_COOKIE, token.cookie.value, driveCookieOptions(token.cookie.maxAge));
  else if (dropCookie) res.cookies.delete(DRIVE_TOKEN_COOKIE);
  return res;
}
