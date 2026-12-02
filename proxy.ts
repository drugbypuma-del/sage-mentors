import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isAllowedEmail } from "@/lib/team";

const PUBLIC_PATHS = ["/login", "/auth", "/invite-only"];

function matches(path: string, prefixes: string[]) {
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * Runs before every page and API call:
 * 1. keeps the Supabase session cookie fresh,
 * 2. sends signed-out people to /login,
 * 3. blocks anyone not on the 4-person team list.
 * Chief of Staff is open to all 4 partners for continuity (Dario manages it).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isApi = path.startsWith("/api/");

  const redirectTo = (to: string) => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = "";
    const r = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };

  if (!user) {
    if (matches(path, PUBLIC_PATHS)) return response;
    if (isApi) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    return redirectTo("/login");
  }

  if (!isAllowedEmail(user.email)) {
    if (matches(path, ["/invite-only", "/auth"])) return response;
    if (isApi) return NextResponse.json({ error: "This workspace is invite-only." }, { status: 403 });
    return redirectTo("/invite-only");
  }

  if (path === "/login" || path === "/invite-only") return redirectTo("/");

  return response;
}

export const config = {
  // sw.js and the manifest must load without a sign-in redirect, or the browser rejects them.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
