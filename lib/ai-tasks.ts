import { isAssigneeChoice } from "./team";
import type { DraftTask } from "./types";

const MAX_TASKS = 15;

/** Keeps only well-formed tasks from AI output. Never trust the model's JSON as-is. */
export function cleanDraftTasks(list: unknown[]): DraftTask[] {
  return list
    .map((t) => t as Record<string, unknown>)
    .filter((t) => typeof t?.title === "string" && t.title.trim())
    .slice(0, MAX_TASKS)
    .map((t) => ({
      title: String(t.title).trim().slice(0, 300),
      assignee: isAssigneeChoice(t.assignee) ? t.assignee : null,
      due_date: typeof t.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.due_date) ? t.due_date : null,
    }));
}

/**
 * Tells a writing or chat model how to hand tasks to the app. The app takes the <sage-tasks> block out
 * of the reply and shows it as task cards. Nothing is saved until the person taps Add.
 */
export function taskInstructions(userName: string, today: string): string {
  const weekday = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  return `You CAN create tasks on the team's Action Board. Never say you can't. Today is ${weekday}, ${today}. You are talking with ${userName}, so "me" or "I" means ${userName}.
When the latest message asks you to create, add, assign, or save tasks, or put something on the Action Board, end your reply with this block:
<sage-tasks>{"tasks":[{"title":"Start with a verb. Max 10 words.","assignee":"Dario|Endre|Todd|Joleen|Everyone|null","due_date":"YYYY-MM-DD or null"}]}</sage-tasks>
The app hides the block and shows the tasks as cards under your reply. They are saved when the person taps the Add button there. So before the block, write one short sentence saying the tasks are ready to check and add below. Do not say they are already added, and do not mention the block.
Use details from earlier in the conversation when the person refers to them. Only set a person if they were clearly named. For the whole team, make ONE task with assignee "Everyone", never one per person. Max ${MAX_TASKS} tasks. If you can't tell what the task is, ask one short question and leave the block out. Leave the block out when nobody asked for tasks.`;
}

const BLOCK = /(?:```\w*\s*)?<sage-tasks>([\s\S]*?)(?:<\/sage-tasks>(?:\s*```)?|$)/gi;

/** Splits a reply into the words to show and the tasks to offer. */
export function splitTasks(reply: string): { text: string; tasks: DraftTask[] } {
  const found: unknown[] = [];
  let hadBlock = false;
  const text = reply
    .replace(BLOCK, (_all, inner: string) => {
      hadBlock = true;
      try {
        const start = inner.indexOf("{");
        const parsed = JSON.parse(inner.slice(start, inner.lastIndexOf("}") + 1)) as { tasks?: unknown };
        if (Array.isArray(parsed.tasks)) found.push(...parsed.tasks);
      } catch {
        // Handled below: the person is told the tasks did not come through.
      }
      return "";
    })
    .trim();

  const tasks = cleanDraftTasks(found);
  if (!hadBlock) return { text, tasks };
  if (tasks.length === 0) return { text: "Sorry, I could not set up those tasks. Please ask me again.", tasks };
  return { text: text || "Your tasks are ready. Check them below, then add them to the Action Board.", tasks };
}
