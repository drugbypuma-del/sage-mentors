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
 * Starts Google sign-in. Also asks for Drive access (list + upload to our shared folder)
 * and Calendar events access (so scheduling sends real invites from your own Gmail).
 * access_type=offline + prompt=consent makes Google return a refresh token, so the
 * server can keep Drive connected instead of asking again every hour.
 */
export async function signInWithGoogle(next = "/") {
  const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
  return getSupabase().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      scopes: "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/calendar.events",
      queryParams: { prompt: "consent select_account", access_type: "offline" },
    },
  });
}
