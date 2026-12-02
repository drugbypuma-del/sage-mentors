import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TEAM } from "@/lib/team";

export interface PushNote {
  title: string;
  body: string;
  url: string;
  tag: string;
}

interface PushRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_email: string;
}

export const clip = (s: string, n = 180) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Everyone on the team except the given email. */
export function teammatesOf(email: string): string[] {
  const me = email.toLowerCase();
  return TEAM.map((m) => m.email).filter((e) => e !== me);
}

export function pushConfigured(): boolean {
  return !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && !!process.env.VAPID_PRIVATE_KEY;
}

/**
 * Sends one notification per recipient email to all of their saved devices.
 * Devices the push service reports as gone (404/410) are removed.
 */
export async function deliver(
  supabase: SupabaseClient,
  notes: Map<string, PushNote>,
  origin: string,
): Promise<{ sent: number; devices: number }> {
  if (!notes.size || !pushConfigured()) return { sent: 0, devices: 0 };

  const subject = process.env.VAPID_SUBJECT || (origin.startsWith("https://") ? origin : "https://localhost");
  setVapidDetails(subject, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);

  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth,user_email")
    .in("user_email", [...notes.keys()]);
  if (error) throw new Error("Could not read notification settings.");

  const subs = (data ?? []) as PushRow[];
  const gone: string[] = [];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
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
  return { sent, devices: subs.length };
}

/** Same notification for every listed email. */
export function sameNote(emails: string[], note: PushNote): Map<string, PushNote> {
  return new Map(emails.map((e) => [e, note]));
}

// Fallback when the push_cooldowns table hasn't been created yet (per server instance only).
const memoryCooldown = new Map<string, number>();

/**
 * Returns true (and starts the cooldown) if nothing was sent for this key in the last `ms`.
 * Shared across all server instances through the push_cooldowns table.
 */
export async function claimCooldown(supabase: SupabaseClient, key: string, ms: number): Promise<boolean> {
  const now = Date.now();
  const { data, error } = await supabase.from("push_cooldowns").select("last_sent_at").eq("key", key).maybeSingle();
  if (error) {
    const last = memoryCooldown.get(key) ?? 0;
    if (now - last < ms) return false;
    memoryCooldown.set(key, now);
    return true;
  }
  const last = data ? new Date((data as { last_sent_at: string }).last_sent_at).getTime() : 0;
  if (now - last < ms) return false;
  await supabase.from("push_cooldowns").upsert({ key, last_sent_at: new Date(now).toISOString() }, { onConflict: "key" });
  return true;
}
