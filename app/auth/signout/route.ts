import { NextResponse, type NextRequest } from "next/server";
import { createClient, DRIVE_TOKEN_COOKIE } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const response = NextResponse.redirect(new URL("/login", request.url), { status: 303 });
  response.cookies.delete(DRIVE_TOKEN_COOKIE);
  return response;
}
