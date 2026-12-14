import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

/** One shared Supabase client for the browser (keeps one realtime socket). */
export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return client;
}

/**
 * What a Google sign-in asks for:
 *  - "basic":    just your name, email and photo. Used to sign in to Sage. No extra permission.
 *  - "calendar": also lets Sage add events to calendars you own, so scheduling sends real
 *                invites from your own Gmail. Asked only when you connect Google Calendar.
 *  - "drive":    the team Drive folder. Only Dario connects this, once: everyone else's Files
 *                page reads and uploads through his connection, so partners never grant Drive.
 */
export type GoogleAccess = "basic" | "calendar" | "drive";

const ACCESS_SCOPES: Record<Exclude<GoogleAccess, "basic">, string> = {
  calendar: "https://www.googleapis.com/auth/calendar.events.owned",
  drive: "https://www.googleapis.com/auth/drive",
};

export async function signInWithGoogle(next = "/", access: GoogleAccess = "basic") {
  const params = new URLSearchParams({ next });
  // Tells /auth/callback to keep this Google connection for Calendar or Drive.
  if (access !== "basic") params.set("google", access);
  const redirectTo = `${window.location.origin}/auth/callback?${params}`;

  if (access === "basic") {
    return getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, queryParams: { prompt: "select_account" } },
    });
  }
  return getSupabase().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      scopes: ACCESS_SCOPES[access],
      // offline + consent makes Google return a refresh token, so the connection lasts.
      // include_granted_scopes keeps anything already allowed (e.g. Dario's Drive + Calendar).
      queryParams: { prompt: "consent select_account", access_type: "offline", include_granted_scopes: "true" },
    },
  });
}
