// The 4-person team. This list is the single source of truth for who may sign in.
// Keep it in sync with the email list in supabase/schema.sql.

export const ADMIN_EMAIL = "dario.scacciati@gmail.com";

export const TEAM = [
  { name: "Dario", email: ADMIN_EMAIL, role: "Founder" },
  { name: "Endre", email: "endre.ferenc.voros@gmail.com", role: "Partner" },
  { name: "Todd", email: "toddhollowbist@gmail.com", role: "Partner" },
  { name: "Joleen", email: "joleenhb@gmail.com", role: "Partner" },
] as const;

export type MemberName = (typeof TEAM)[number]["name"];
export type PartnerName = Exclude<MemberName, "Dario">;

export const MEMBER_NAMES: MemberName[] = TEAM.map((m) => m.name);
export const PARTNER_NAMES: PartnerName[] = ["Endre", "Todd", "Joleen"];

export const ALLOWED_EMAILS: readonly string[] = TEAM.map((m) => m.email);

export function isAllowedEmail(email?: string | null): boolean {
  return !!email && ALLOWED_EMAILS.includes(email.trim().toLowerCase());
}

export function isChiefEmail(email?: string | null): boolean {
  return !!email && email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function nameForEmail(email?: string | null): MemberName | "Teammate" {
  const e = email?.trim().toLowerCase();
  return TEAM.find((m) => m.email === e)?.name ?? "Teammate";
}

export function isMemberName(v: unknown): v is MemberName {
  return typeof v === "string" && (MEMBER_NAMES as string[]).includes(v);
}

/** A task for "Everyone" is one shared task. It shows up for, and counts for, all 4 partners. */
export const EVERYONE = "Everyone" as const;
export type AssigneeChoice = MemberName | typeof EVERYONE;

export function isAssigneeChoice(v: unknown): v is AssigneeChoice {
  return v === EVERYONE || isMemberName(v);
}

/** The people a task belongs to: all 4 for "Everyone", one for a name, none if unassigned. */
export function membersFor(assignee: AssigneeChoice | null): MemberName[] {
  return assignee === EVERYONE ? MEMBER_NAMES : assignee ? [assignee] : [];
}

export function isPartnerName(v: unknown): v is PartnerName {
  return typeof v === "string" && (PARTNER_NAMES as string[]).includes(v);
}

export const MEMBER_AVATAR: Record<AssigneeChoice | "Teammate", string> = {
  Dario: "bg-sky-100 text-sky-900",
  Endre: "bg-orange-100 text-orange-900",
  Todd: "bg-teal-100 text-teal-900",
  Joleen: "bg-pink-100 text-pink-900",
  Everyone: "bg-emerald-100 text-emerald-900",
  Teammate: "bg-stone-200 text-stone-800",
};
