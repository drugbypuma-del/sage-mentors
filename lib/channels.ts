export const CHANNELS = [
  { id: "general", label: "general", hint: "Anything for the whole team." },
  { id: "curriculum", label: "curriculum", hint: "Lessons, sessions, and program ideas." },
  { id: "operations", label: "operations", hint: "Schedules, money, and getting things done." },
  { id: "wins", label: "wins", hint: "Good news worth celebrating." },
] as const;

export type ChannelId = (typeof CHANNELS)[number]["id"];

export function isChannel(v: unknown): v is ChannelId {
  return CHANNELS.some((c) => c.id === v);
}
