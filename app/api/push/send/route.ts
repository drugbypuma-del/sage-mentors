import { NextResponse, type NextRequest } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { getTeamUser } from "@/lib/supabase/server";
import { TEAM, nameForEmail } from "@/lib/team";
import type { Message, Task } from "@/lib/types";

export const dynamic = "force-dynamic";

interface PushRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_email: string;
}

interface Note {
  title: string;
  body: string;
  url: string;
  tag: string;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/**
 * Sends lock-screen notifications to teammates.
 * The client only says *what* happened (task ids or a message id). The text and the
 * recipients are worked out here from the database, so nobody can push arbitrary content.
 *   { kind: "tasks", ids: string[] }  → each assignee (not the sender) hears about their new tasks
 *   { kind: "chat",  id: string }     → the other 3 partners hear about a new Team Chat message
 */
export async function POST(request: NextRequest) {
  const { supabase, user } = await getTeamUser();
  if (!user) return bad("Please sign in first.", 401);

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return NextResponse.json({ sent: 0, skipped: "Push keys are not set up." });

  const origin = new URL(request.url).origin;
  const subject = process.env.VAPID_SUBJECT || (origin.startsWith("https://") ? origin : "https://localhost");
  setVapidDetails(subject, publicKey, privateKey);

  const me = user.email!.toLowerCase();
  const myName = nameForEmail(me);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  // recipient email → notification
  const notes = new Map<string, Note>();

  if (body?.kind === "tasks" && Array.isArray(body.ids)) {
    const ids = body.ids.filter((x): x is string => typeof x === "string").slice(0, 50);
    if (!ids.length) return NextResponse.json({ sent: 0 });
    const { data, error } = await supabase.from("tasks").select("*").in("id", ids);
    if (error) return bad("Could not read the tasks.", 500);

    const byAssignee = new Map<string, Task[]>();
    for (const t of (data ?? []) as Task[]) {
      if (!t.assignee) continue;
      byAssignee.set(t.assignee, [...(byAssignee.get(t.assignee) ?? []), t]);
    }
    for (const [name, list] of byAssignee) {
      const email = TEAM.find((m) => m.name === name)?.email;
      if (!email || email === me) continue;
      notes.set(email, {
        title: list.length === 1 ? `New task from ${myName}` : `${list.length} new tasks from ${myName}`,
        body: clip(list.map((t) => t.title).join(" · "), 180),
        url: "/tasks",
        tag: `tasks-${Date.now()}`,
      });
    }
  } else if (body?.kind === "chat" && typeof body.id === "string") {
    const { data, error } = await supabase.from("messages").select("*").eq("id", body.id).maybeSingle();
    if (error) return bad("Could not read the message.", 500);
    const m = data as Message | null;
    // Only the author of a message can announce it.
    if (!m || m.author_email.toLowerCase() !== me) return bad("That message was not found.", 404);
    for (const member of TEAM) {
      if (member.email === me) continue;
      notes.set(member.email, {
        title: `${myName} in #${m.channel}${m.parent_id ? " (reply)" : ""}`,
        body: clip(m.body, 180),
        url: "/chat",
        tag: `chat-${m.channel}`,
      });
    }
  } else {
    return bad("Nothing to send.");
  }

  if (notes.size === 0) return NextResponse.json({ sent: 0 });

  const { data: subs, error: subErr } = await supabase
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth,user_email")
    .in("user_email", [...notes.keys()]);
  if (subErr) return bad("Could not read notification settings.", 500);

  const gone: string[] = [];
  let sent = 0;
  await Promise.all(
    ((subs ?? []) as PushRow[]).map(async (s) => {
      const note = notes.get(s.user_email.toLowerCase());
      if (!note) return;
      try {
        await sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(note),
          { TTL: 60 * 60 * 24, urgency: "high" },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // 404/410: the phone turned notifications off or the app was removed.
        if (code === 404 || code === 410) gone.push(s.endpoint);
        else console.error("push failed", code, (e as Error).message);
      }
    }),
  );

  if (gone.length) await supabase.from("push_subscriptions").delete().in("endpoint", gone);

  return NextResponse.json({ sent });
}
