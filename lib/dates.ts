const DAY_MS = 86_400_000;

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const todayISO = () => toISODate(new Date());

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function prettyDate(s: string): string {
  return parseISODate(s).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export type DueTone = "late" | "soon" | "ok";

export function dueLabel(due: string | null, done: boolean): { text: string; tone: DueTone } | null {
  if (!due) return null;
  const diff = Math.round((parseISODate(due).getTime() - parseISODate(todayISO()).getTime()) / DAY_MS);
  if (done) return { text: `Was due ${prettyDate(due)}`, tone: "ok" };
  if (diff < 0) return { text: `Late · was due ${prettyDate(due)}`, tone: "late" };
  if (diff === 0) return { text: "Due today", tone: "soon" };
  if (diff === 1) return { text: "Due tomorrow", tone: "soon" };
  return { text: `Due ${prettyDate(due)}`, tone: "ok" };
}

export function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < DAY_MS / 1000) return `${Math.floor(s / 3600)} hr ago`;
  const d = Math.floor(s / (DAY_MS / 1000));
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function dayHeading(iso: string): string {
  const d = toISODate(new Date(iso));
  const today = todayISO();
  if (d === today) return "Today";
  if (d === toISODate(new Date(Date.now() - DAY_MS))) return "Yesterday";
  return prettyDate(d);
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}
