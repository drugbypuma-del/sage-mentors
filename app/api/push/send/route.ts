import { NextResponse, type NextRequest } from "next/server";
import { getTeamUser } from "@/lib/supabase/server";
import { TEAM, membersFor, nameForEmail } from "@/lib/team";
import { messageText } from "@/lib/attachments";
import { clip, deliver, pushConfigured, sameNote, teammatesOf, type PushNote } from "@/lib/push-server";
import type { AIThread, CosDecision, CosNote, Message, PinnedFile, Task } from "@/lib/types";

export const dynamic = "force-dynamic";

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

const CHECKIN_STATUS: Record<string, string> = {
  on_track: "on track",
  needs_help: "needs help",
  waiting: "waiting",
};

/**
 * Sends lock-screen notifications to teammates.
 * The client only says *what* happened (an id). The text and the recipients are worked
 * out here from the database, and the sender must be the one who created the item,
 * so nobody can push arbitrary content.
 *   { kind: "tasks",    ids }  → each assignee (not the sender) hears about their new tasks; "Everyone" = all 4
 *   { kind: "chat",     id }   → the other 3 partners hear about a new Team Chat message
 *   { kind: "file",     id }   → the other 3 partners hear about a newly pinned file
 *   { kind: "checkin",  id }   → the other 3 partners hear about a Partner Check-in
 *   { kind: "decision", id }   → the other 3 partners hear about a logged Decision
 *   { kind: "ai_thread", id }  → the other 3 partners hear about a new Team Ask AI chat
 *   { kind: "test" }           → only the sender's own devices get a test alert
 * Video call alerts are sent by /api/daily itself when someone joins.
 */
export async function POST(request: NextRequest) {
  const { supabase, user } = await getTeamUser();
  if (!user) return bad("Please sign in first.", 401);
  if (!pushConfigured()) return NextResponse.json({ sent: 0, skipped: "Push keys are not set up." });

  const me = user.email!.toLowerCase();
  const myName = nameForEmail(me);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id : null;
  const others = teammatesOf(me);

  let notes = new Map<string, PushNote>();

  switch (body?.kind) {
    case "tasks": {
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 50) : [];
      if (!ids.length) return NextResponse.json({ sent: 0 });
      const { data, error } = await supabase.from("tasks").select("*").in("id", ids);
      if (error) return bad("Could not read the tasks.", 500);

      const byAssignee = new Map<string, Task[]>();
      for (const t of (data ?? []) as Task[]) {
        if (!t.assignee || (t.created_by && t.created_by !== user.id)) continue;
        for (const name of membersFor(t.assignee)) byAssignee.set(name, [...(byAssignee.get(name) ?? []), t]);
      }
      for (const [name, list] of byAssignee) {
        const email = TEAM.find((m) => m.name === name)?.email;
        if (!email || email === me) continue;
        notes.set(email, {
          title: list.length === 1 ? `New task from ${myName}` : `${list.length} new tasks from ${myName}`,
          body: clip(list.map((t) => t.title).join(" · ")),
          url: "/tasks",
          tag: `tasks-${Date.now()}`,
        });
      }
      break;
    }

    case "chat": {
      if (!id) return bad("Nothing to send.");
      const { data } = await supabase.from("messages").select("*").eq("id", id).maybeSingle();
      const m = data as Message | null;
      if (!m || m.author_email.toLowerCase() !== me) return bad("That message was not found.", 404);
      const text = messageText(m);
      notes = sameNote(others, {
        title: `${myName} in #${m.channel}${m.parent_id ? " (thread reply)" : ""}: ${clip(text, 60)}`,
        body: clip(text),
        url: "/chat",
        tag: `chat-${m.id}`,
      });
      break;
    }

    case "file": {
      if (!id) return bad("Nothing to send.");
      const { data } = await supabase.from("pinned_files").select("*").eq("id", id).maybeSingle();
      const f = data as PinnedFile | null;
      if (!f || f.created_by !== user.id) return bad("That file was not found.", 404);
      notes = sameNote(others, {
        title: `${myName} added a file`,
        body: clip(f.label),
        url: "/files",
        tag: `file-${f.id}`,
      });
      break;
    }

    case "checkin": {
      if (!id) return bad("Nothing to send.");
      const { data } = await supabase.from("cos_notes").select("*").eq("id", id).eq("kind", "checkin").maybeSingle();
      const n = data as CosNote | null;
      if (!n || n.user_id !== user.id) return bad("That check-in was not found.", 404);
      const status = n.status ? ` (${CHECKIN_STATUS[n.status] ?? n.status})` : "";
      notes = sameNote(others, {
        title: `${myName} logged a check-in${n.partner ? ` for ${n.partner}` : ""}${status}`,
        body: clip(n.body || n.next_step || "Open Chief of Staff to read it."),
        url: "/cos",
        tag: `checkin-${n.id}`,
      });
      break;
    }

    case "decision": {
      if (!id) return bad("Nothing to send.");
      const { data } = await supabase.from("cos_decisions").select("*").eq("id", id).maybeSingle();
      const d = data as CosDecision | null;
      if (!d || d.created_by.toLowerCase() !== me) return bad("That decision was not found.", 404);
      notes = sameNote(others, {
        title: `${myName} logged a decision`,
        body: clip(d.title),
        url: "/cos",
        tag: `decision-${d.id}`,
      });
      break;
    }

    case "ai_thread": {
      if (!id) return bad("Nothing to send.");
      const { data } = await supabase.from("ai_threads").select("*").eq("id", id).maybeSingle();
      const t = data as AIThread | null;
      if (!t || t.visibility !== "team" || t.created_by.toLowerCase() !== me) return bad("That chat was not found.", 404);
      notes = sameNote(others, {
        title: `${myName} started a team AI chat`,
        body: clip(t.title),
        url: "/ask",
        tag: `ai-thread-${t.id}`,
      });
      break;
    }

    case "test":
      notes = sameNote([me], {
        title: "Sage Mentors",
        body: "Sage Mentors is working! Lock-screen alerts are active.",
        url: "/",
        tag: `test-${Date.now()}`,
      });
      break;

    default:
      return bad("Nothing to send.");
  }

  try {
    const result = await deliver(supabase, notes, new URL(request.url).origin);
    return NextResponse.json(result);
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not send notifications.", 500);
  }
}
