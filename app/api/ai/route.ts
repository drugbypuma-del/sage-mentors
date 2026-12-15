import { NextResponse, type NextRequest } from "next/server";
import { messageText } from "@/lib/attachments";
import { getTeamUser } from "@/lib/supabase/server";
import { AIError, chat, chatMessages, extractJson } from "@/lib/openrouter";
import { DEFAULT_MODEL, isAIModelId, type ChatTurn } from "@/lib/ai-models";
import { CHANNELS, isChannel } from "@/lib/channels";
import { MEMBER_NAMES, isAssigneeChoice, isPartnerName, nameForEmail } from "@/lib/team";
import type { DraftTask, Message, OrganizedDump, Task } from "@/lib/types";
import { todayISO } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_INPUT = 12_000;

const PLAIN =
  "Write in plain, warm English a 5th grader could read. Use short sentences. No jargon. No emojis.";

const ABOUT =
  "Sage Mentors is a small teen leadership and mentorship program run by 4 people: Dario (founder), Endre, Todd, and Joleen.";

function clip(s: unknown): string {
  return typeof s === "string" ? s.slice(0, MAX_INPUT).trim() : "";
}

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: NextRequest) {
  const { supabase, user } = await getTeamUser();
  if (!user) return bad("Please sign in first.", 401);

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.mode !== "string") return bad("Tell Sage what to do.");

  try {
    switch (body.mode) {
      case "summarize": {
        if (!isChannel(body.channel)) return bad("Pick a chat topic.");
        const channel = body.channel;
        const { data, error } = await supabase
          .from("messages")
          .select("*")
          .eq("channel", channel)
          .order("created_at", { ascending: false })
          .limit(80);
        if (error) return bad("Could not read the chat.", 500);
        const msgs = ((data ?? []) as Message[]).reverse();
        if (msgs.length === 0) return NextResponse.json({ text: `There are no messages in #${channel} yet.` });

        const transcript = msgs
          .map((m) => {
            const when = new Date(m.created_at).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
            return `[${when}] ${nameForEmail(m.author_email)}${m.parent_id ? " (reply)" : ""}: ${messageText(m)}`;
          })
          .join("\n")
          .slice(-MAX_INPUT);

        const label = CHANNELS.find((c) => c.id === channel)!.label;
        const text = await chat(
          `${ABOUT} You sum up the team's #${label} chat for busy teammates, some with ADHD or dyslexia. ${PLAIN}
Use this layout. Skip any section that would be empty:
**Big picture** — 1 or 2 sentences.
**Decided**
- one line each
**Still open**
- one line each
**Who does what**
- Name: the thing
Keep it under 150 words.`,
          transcript,
          { maxTokens: 600 },
        );
        return NextResponse.json({ text });
      }

      case "tasks": {
        const input = clip(body.input);
        if (!input) return bad("Add some notes first.");
        const raw = await chat(
          `${ABOUT} Turn meeting notes into clear tasks. Today is ${todayISO()}.
Reply with ONLY a JSON object, no other words:
{"tasks":[{"title":"Start with a verb. Max 10 words.","assignee":"Dario|Endre|Todd|Joleen|Everyone|null","due_date":"YYYY-MM-DD or null"}]}
Rules: only set a person's name as assignee if the notes clearly name that person. If the task is for "everyone", "all of us", "the whole team", "each of us", or all 4 people, set assignee to "Everyone". Otherwise use null. Turn words like "Friday" into a real date after today. Max 15 tasks. Skip anything that is not a to-do.`,
          input,
          { maxTokens: 1200 },
        );
        const parsed = extractJson<{ tasks?: unknown[] }>(raw);
        if (!parsed || !Array.isArray(parsed.tasks)) throw new AIError("Sage could not find tasks. Try again or add more detail.");
        const tasks: DraftTask[] = parsed.tasks
          .map((t) => t as Record<string, unknown>)
          .filter((t) => typeof t?.title === "string" && t.title.trim())
          .slice(0, 15)
          .map((t) => ({
            title: String(t.title).trim().slice(0, 300),
            assignee: isAssigneeChoice(t.assignee) ? t.assignee : null,
            due_date: typeof t.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.due_date) ? t.due_date : null,
          }));
        return NextResponse.json({ tasks });
      }

      case "draft": {
        const input = clip(body.input);
        if (!input) return bad("Tell Sage what to write.");
        const kind = body.kind === "curriculum" || body.kind === "other" ? body.kind : "parent";
        const guide =
          kind === "parent"
            ? "Write a short, friendly message to parents of teens in the program. Be clear and respectful. Put any unknown details in [square brackets]. End with a simple next step for the parent."
            : kind === "curriculum"
              ? "Write a session plan for teens. Include: **Goal** (1 line), **Time needed**, **Warm-up**, **Main activity** (numbered steps), **Talk about it** (3 questions), **Wrap-up**. Keep it practical."
              : "Write what the teammate asks for.";
        const text = await chat(`${ABOUT} ${guide} ${PLAIN} Use "- " for bullet points and **bold** for headings.`, input, {
          maxTokens: 1500,
        });
        return NextResponse.json({ text });
      }

      case "organize": {
        const input = clip(body.input);
        if (!input) return bad("Write a few thoughts first.");
        const raw = await chat(
          `You help Dario, the founder of Sage Mentors, sort a messy brain dump. His partners are ${MEMBER_NAMES.filter((n) => n !== "Dario").join(", ")}.
Sort every thought into one of 3 groups:
- action_items: things Dario should do. Start with a verb. Max 12 words each.
- partner_followups: things to raise with Endre, Todd, or Joleen. Pick the right partner.
- parking_lot: ideas for later, not urgent.
Reply with ONLY a JSON object, no other words:
{"action_items":["..."],"partner_followups":[{"partner":"Endre|Todd|Joleen","item":"..."}],"parking_lot":["..."]}`,
          input,
          { maxTokens: 1500 },
        );
        const parsed = extractJson<Record<string, unknown>>(raw);
        if (!parsed) throw new AIError("Sage could not sort that. Please try again.");
        const strings = (v: unknown) =>
          (Array.isArray(v) ? v : []).filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim()).slice(0, 25);
        const organized: OrganizedDump = {
          action_items: strings(parsed.action_items),
          partner_followups: (Array.isArray(parsed.partner_followups) ? parsed.partner_followups : [])
            .map((f) => f as Record<string, unknown>)
            .filter((f) => isPartnerName(f?.partner) && typeof f.item === "string" && f.item.trim())
            .slice(0, 25)
            .map((f) => ({ partner: f.partner as OrganizedDump["partner_followups"][number]["partner"], item: String(f.item).trim() })),
          parking_lot: strings(parsed.parking_lot),
        };
        return NextResponse.json({ organized });
      }

      case "pulse": {
        // A 2-sentence read on the last 3 days of Team Chat and Action Board activity.
        const since = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
        const [msgs, tasks] = await Promise.all([
          supabase.from("messages").select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(60),
          supabase.from("tasks").select("*").gte("updated_at", since).order("updated_at", { ascending: false }).limit(40),
        ]);
        if (msgs.error || tasks.error) return bad("Could not read team activity.", 500);
        const m = ((msgs.data ?? []) as Message[]).reverse();
        const t = (tasks.data ?? []) as Task[];
        if (m.length === 0 && t.length === 0) {
          return NextResponse.json({ text: "It has been quiet. No new chat messages or task changes in the last 3 days." });
        }
        const today = todayISO();
        const chatLines = m.map((x) => `#${x.channel} ${nameForEmail(x.author_email)}: ${messageText(x)}`).join("\n");
        const taskLines = t
          .map((x) => {
            const late = x.status !== "done" && x.due_date && x.due_date < today ? " (LATE)" : "";
            return `- [${x.status}] ${x.title} — ${x.assignee ?? "unassigned"}${x.due_date ? `, due ${x.due_date}` : ""}${late}`;
          })
          .join("\n");
        const input = `TEAM CHAT (oldest first):\n${chatLines || "(none)"}\n\nACTION BOARD CHANGES:\n${taskLines || "(none)"}`.slice(
          -MAX_INPUT,
        );
        const text = await chat(
          `${ABOUT} Today is ${today}. Write a "Daily Pulse" for the Chief of Staff about the last 3 days of team chat and task activity. ${PLAIN}
Reply with exactly 2 short sentences, under 45 words in total. Use names. Mention anything late, blocked, or waiting on someone. No headings, no bullets, no quotes.`,
          input,
          { maxTokens: 220 },
        );
        return NextResponse.json({ text: text.trim() });
      }

      case "chat": {
        // Open-ended, multi-turn chat for the Ask AI workspace.
        if (body.model !== undefined && !isAIModelId(body.model)) return bad("Pick a model from the list.");
        const model = isAIModelId(body.model) ? body.model : DEFAULT_MODEL;
        const turns = (Array.isArray(body.messages) ? body.messages : [])
          .map((m) => m as Record<string, unknown>)
          .filter(
            (m): m is ChatTurn & Record<string, unknown> =>
              (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && !!m.content.trim(),
          )
          .slice(-20)
          .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_INPUT) }));
        if (turns.length === 0 || turns[turns.length - 1].role !== "user") return bad("Type a question first.");

        // Keep the whole conversation under a sensible size, dropping the oldest turns first.
        let total = 0;
        const kept: ChatTurn[] = [];
        for (let i = turns.length - 1; i >= 0; i--) {
          total += turns[i].content.length;
          if (total > 40_000 && kept.length > 0) break;
          kept.unshift(turns[i]);
        }

        const result = await chatMessages(
          [
            {
              role: "system",
              content: `${ABOUT} You are a helpful thinking partner for the team: brainstorming, research, and drafting plans. Be clear, practical, and well organized. Use short paragraphs, "- " bullets, and **bold** headings when they help. Prefer plain English.`,
            },
            ...kept,
          ],
          { model, maxTokens: 4000 },
        );
        return NextResponse.json({ text: result.text, model: result.model, backup: result.backup });
      }

      default:
        return bad("Sage doesn't know that one yet.");
    }
  } catch (e) {
    if (e instanceof AIError) return bad(e.message, 502);
    console.error("AI route error", e);
    return bad("Sage AI had a hiccup. Please try again.", 500);
  }
}
