import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { isAllowedEmail } from "@/lib/team";

export const DRIVE_TOKEN_COOKIE = "sm_drive_token";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component; the proxy keeps the session fresh instead.
          }
        },
      },
    },
  );
}

/** Returns the signed-in user only if they are on the team allowlist. */
export async function getTeamUser(): Promise<{ supabase: Awaited<ReturnType<typeof createClient>>; user: User | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAllowedEmail(user.email)) return { supabase, user: null };
  return { supabase, user };
}
