import { NextResponse, type NextRequest } from "next/server";
import { createClient, DRIVE_TOKEN_COOKIE } from "@/lib/supabase/server";
import { isAllowedEmail, isChiefEmail } from "@/lib/team";
import { driveCookieOptions, saveRefreshToken } from "@/lib/google-drive";

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  if (!code) return NextResponse.redirect(`${origin}/login?error=missing_code`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session || !data.user) {
    return NextResponse.redirect(`${origin}/login?error=sign_in_failed`);
  }

  const { user, session } = data;

  // Invite-only: anyone not on the list is signed straight back out.
  if (!isAllowedEmail(user.email)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/invite-only`);
  }

  await supabase.from("profiles").upsert(
    {
      id: user.id,
      email: user.email!.toLowerCase(),
      full_name: (user.user_metadata?.full_name as string | undefined) ?? null,
      avatar_url: (user.user_metadata?.avatar_url as string | undefined) ?? null,
    },
    { onConflict: "id" },
  );

  const response = NextResponse.redirect(`${origin}${next}`);

  // Keep the Google connection only when someone chose "Connect Google Calendar" (or Dario
  // chose "Connect team Drive"). A plain sign-in grants nothing beyond name and email, and
  // must not replace a saved Calendar/Drive connection with one that can't do anything.
  const access = searchParams.get("google");
  const keepGoogle = access === "calendar" || (access === "drive" && isChiefEmail(user.email));
  if (keepGoogle) {
    // Short-lived access token (about 1 hour).
    if (session.provider_token) {
      response.cookies.set(DRIVE_TOKEN_COOKIE, session.provider_token, driveCookieOptions(55 * 60));
    }
    // Long-lived refresh token: lets the server get new access tokens, so it stays connected.
    if (session.provider_refresh_token) {
      await saveRefreshToken(supabase, user.email!, session.provider_refresh_token);
    }
  }

  return response;
}
