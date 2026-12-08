import "server-only";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DRIVE_TOKEN_COOKIE } from "@/lib/supabase/server";

/**
 * Finds a working Google access token for the shared Drive folder, so partners don't
 * have to reconnect every hour. In order:
 *   1. A team-wide token from GOOGLE_REFRESH_TOKEN (+ GOOGLE_CLIENT_ID/SECRET), if set.
 *      Everyone then reads/uploads through that one Google account. Never expires.
 *   2. This person's short-lived access token (cookie, ~1 hour) from signing in.
 *   3. This person's saved Google refresh token (google_tokens table), traded for a new
 *      access token with GOOGLE_CLIENT_ID/SECRET. Lasts until they revoke access.
 * Returns null when none of these work: the page then shows "Connect Google Drive".
 */

export interface DriveToken {
  token: string;
  /** Set when a new access token was minted for this person: save it in their cookie. */
  cookie?: { value: string; maxAge: number };
}

const clientId = () => process.env.GOOGLE_CLIENT_ID;
const clientSecret = () => process.env.GOOGLE_CLIENT_SECRET;

export function canRefresh(): boolean {
  return !!clientId() && !!clientSecret();
}

let teamToken: { value: string; expiresAt: number } | null = null;

async function refresh(refreshToken: string): Promise<{ value: string; expiresIn: number } | "revoked" | null> {
  if (!canRefresh()) return null;
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId()!,
        client_secret: clientSecret()!,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
    if (json.error === "invalid_grant") return "revoked";
    if (!res.ok || !json.access_token) {
      console.error("Google token refresh failed", res.status, json.error);
      return null;
    }
    return { value: json.access_token, expiresIn: json.expires_in ?? 3600 };
  } catch {
    return null;
  }
}

async function teamWideToken(): Promise<string | null> {
  const rt = process.env.GOOGLE_REFRESH_TOKEN;
  if (!rt) return null;
  if (teamToken && teamToken.expiresAt > Date.now() + 60_000) return teamToken.value;
  const r = await refresh(rt);
  if (!r || r === "revoked") {
    if (r === "revoked") console.error("GOOGLE_REFRESH_TOKEN was revoked or expired. Create a new one.");
    return null;
  }
  teamToken = { value: r.value, expiresAt: Date.now() + r.expiresIn * 1000 };
  return r.value;
}

/** Saves this person's Google refresh token so Drive keeps working after the 1-hour token expires. */
export async function saveRefreshToken(supabase: SupabaseClient, email: string, refreshToken: string) {
  const { error } = await supabase
    .from("google_tokens")
    .upsert({ user_email: email.toLowerCase(), refresh_token: refreshToken, updated_at: new Date().toISOString() }, { onConflict: "user_email" });
  if (error) console.error("Could not save Google refresh token (has supabase/schema.sql been re-run?)", error.message);
}

export async function getDriveToken(
  supabase: SupabaseClient,
  email: string,
  opts: { skipCookie?: boolean } = {},
): Promise<DriveToken | null> {
  const team = await teamWideToken();
  if (team) return { token: team };
  return getPersonalGoogleToken(supabase, email, opts);
}

/**
 * This person's own Google access token (never the team-wide one), e.g. for Calendar,
 * where invites must come from the creator's own Gmail. Cookie first, then their saved
 * refresh token.
 */
export async function getPersonalGoogleToken(
  supabase: SupabaseClient,
  email: string,
  opts: { skipCookie?: boolean } = {},
): Promise<DriveToken | null> {
  if (!opts.skipCookie) {
    const cookie = (await cookies()).get(DRIVE_TOKEN_COOKIE)?.value;
    if (cookie) return { token: cookie };
  }

  if (!canRefresh()) return null;
  const { data, error } = await supabase
    .from("google_tokens")
    .select("refresh_token")
    .eq("user_email", email.toLowerCase())
    .maybeSingle();
  const rt = !error && data ? (data as { refresh_token: string }).refresh_token : null;
  if (!rt) return null;

  const r = await refresh(rt);
  if (r === "revoked") {
    await supabase.from("google_tokens").delete().eq("user_email", email.toLowerCase());
    return null;
  }
  if (!r) return null;
  return { token: r.value, cookie: { value: r.value, maxAge: Math.max(60, r.expiresIn - 300) } };
}

export function driveCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
