import { NextResponse, type NextRequest } from "next/server";
import { DRIVE_TOKEN_COOKIE, getTeamUser } from "@/lib/supabase/server";
import { driveCookieOptions, getDriveToken, type DriveToken } from "@/lib/google-drive";
import { nameForEmail } from "@/lib/team";
import { clip, deliver, pushConfigured, sameNote, teammatesOf } from "@/lib/push-server";

export const dynamic = "force-dynamic";

// Vercel rejects request bodies over ~4.5 MB, so uploads through this route stay under that.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function folder() {
  const id = process.env.GOOGLE_DRIVE_FOLDER_ID;
  return id ? { id, url: `https://drive.google.com/drive/folders/${id}` } : null;
}

/** Saves a freshly minted access token in the cookie; never deletes the saved connection. */
function withCookie(res: NextResponse, t: DriveToken | null) {
  if (t?.cookie) res.cookies.set(DRIVE_TOKEN_COOKIE, t.cookie.value, driveCookieOptions(t.cookie.maxAge));
  return res;
}

/**
 * Calls Google with the best token we have. If the hour-long cookie token was rejected,
 * it is dropped and we try once more with a refreshed token before asking to reconnect.
 */
async function callDrive(
  supabase: Parameters<typeof getDriveToken>[0],
  email: string,
  doFetch: (token: string) => Promise<Response>,
): Promise<{ res: Response | null; token: DriveToken | null; dropCookie: boolean }> {
  let token = await getDriveToken(supabase, email);
  if (!token) return { res: null, token: null, dropCookie: false };
  let res = await doFetch(token.token);
  let dropCookie = false;
  if (res.status === 401) {
    dropCookie = true;
    token = await getDriveToken(supabase, email, { skipCookie: true });
    if (!token) return { res: null, token: null, dropCookie };
    res = await doFetch(token.token);
    if (res.status === 401) return { res: null, token: null, dropCookie };
  }
  return { res, token, dropCookie };
}

function reconnect(folderUrl: string, dropCookie: boolean) {
  // Partners never connect their own Drive: the folder is reached through Dario's connection.
  const res = NextResponse.json({ needsReconnect: true, folderUrl });
  if (dropCookie) res.cookies.delete(DRIVE_TOKEN_COOKIE);
  return res;
}

/** Lists the files in our shared Google Drive folder. */
export async function GET() {
  const { supabase, user } = await getTeamUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const f = folder();
  if (!f) return NextResponse.json({ error: "The Drive folder is not set up yet (GOOGLE_DRIVE_FOLDER_ID)." }, { status: 500 });

  const params = new URLSearchParams({
    q: `'${f.id.replace(/'/g, "")}' in parents and trashed = false`,
    fields: "files(id,name,mimeType,webViewLink,modifiedTime)",
    orderBy: "folder,modifiedTime desc",
    pageSize: "200",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });

  let out: Awaited<ReturnType<typeof callDrive>>;
  try {
    out = await callDrive(supabase, user.email!, (token) =>
      fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    );
  } catch {
    return NextResponse.json({ error: "Could not reach Google Drive. Please try again.", folderUrl: f.url }, { status: 502 });
  }
  const { res, token, dropCookie } = out;
  if (!res) return reconnect(f.url, dropCookie);

  if (res.status === 404) {
    return withCookie(
      NextResponse.json({ error: "Google can't find the folder. Ask Dario to share it with your Gmail.", folderUrl: f.url }, { status: 404 }),
      token,
    );
  }
  if (!res.ok) {
    console.error("Drive error", res.status, (await res.text().catch(() => "")).slice(0, 300));
    return withCookie(
      NextResponse.json({ error: "Google Drive had a problem. Please try again.", folderUrl: f.url }, { status: 502 }),
      token,
    );
  }

  const data = (await res.json()) as { files?: unknown[] };
  return withCookie(NextResponse.json({ files: data.files ?? [], folderUrl: f.url }), token);
}

/** Uploads one file into the shared folder and tells the other partners about it. */
export async function POST(request: NextRequest) {
  const { supabase, user } = await getTeamUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const f = folder();
  if (!f) return NextResponse.json({ error: "The Drive folder is not set up yet (GOOGLE_DRIVE_FOLDER_ID)." }, { status: 500 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Pick a file first." }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "That file is over 4 MB. Upload it with Open in Drive instead." },
      { status: 413 },
    );
  }

  const myName = nameForEmail(user.email);
  const name = file.name.slice(0, 200) || "Untitled";
  const metadata = {
    name,
    parents: [f.id],
    description: `Uploaded by ${myName} from Sage Mentors`,
  };
  const boundary = `sm-${crypto.randomUUID()}`;
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${file.type || "application/octet-stream"}\r\n\r\n`;
  const body = new Blob([head, await file.arrayBuffer(), `\r\n--${boundary}--`]);

  let out: Awaited<ReturnType<typeof callDrive>>;
  try {
    out = await callDrive(supabase, user.email!, (token) =>
      fetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
          body,
          cache: "no-store",
        },
      ),
    );
  } catch {
    return NextResponse.json({ error: "Could not reach Google Drive. Please try again." }, { status: 502 });
  }
  const { res, token, dropCookie } = out;
  if (!res) return reconnect(f.url, dropCookie);

  if (res.status === 403) {
    console.error("Drive upload 403", (await res.text().catch(() => "")).slice(0, 300));
    return withCookie(
      NextResponse.json(
        { error: "Google didn't allow the upload. Tap Connect Google Drive again to give upload permission.", needsUploadPermission: true },
        { status: 403 },
      ),
      token,
    );
  }
  if (!res.ok) {
    console.error("Drive upload error", res.status, (await res.text().catch(() => "")).slice(0, 300));
    return withCookie(NextResponse.json({ error: "Google Drive had a problem. Please try again." }, { status: 502 }), token);
  }

  const created = (await res.json()) as { id: string; name: string; webViewLink?: string };

  if (pushConfigured()) {
    try {
      await deliver(
        supabase,
        sameNote(teammatesOf(user.email!), {
          title: `${myName} uploaded a file: ${clip(created.name, 80)}`,
          body: "It's in our shared Drive folder.",
          url: "/files",
          tag: `upload-${created.id}`,
        }),
        new URL(request.url).origin,
      );
    } catch (e) {
      console.error("upload push failed", (e as Error).message);
    }
  }

  return withCookie(NextResponse.json({ file: created }), token);
}
