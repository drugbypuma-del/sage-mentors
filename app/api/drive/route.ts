import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { DRIVE_TOKEN_COOKIE, getTeamUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Lists the files in our shared Google Drive folder, using the viewer's own Google access. */
export async function GET() {
  const { user } = await getTeamUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (!folderId) {
    return NextResponse.json({ error: "The Drive folder is not set up yet (GOOGLE_DRIVE_FOLDER_ID)." }, { status: 500 });
  }
  const folderUrl = `https://drive.google.com/drive/folders/${folderId}`;

  const token = (await cookies()).get(DRIVE_TOKEN_COOKIE)?.value;
  if (!token) return NextResponse.json({ needsReconnect: true, folderUrl });

  const params = new URLSearchParams({
    q: `'${folderId.replace(/'/g, "")}' in parents and trashed = false`,
    fields: "files(id,name,mimeType,webViewLink,modifiedTime)",
    orderBy: "folder,modifiedTime desc",
    pageSize: "100",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });

  let res: Response;
  try {
    res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "Could not reach Google Drive. Please try again.", folderUrl }, { status: 502 });
  }

  if (res.status === 401 || res.status === 403) {
    const response = NextResponse.json({ needsReconnect: true, folderUrl });
    response.cookies.delete(DRIVE_TOKEN_COOKIE);
    return response;
  }
  if (res.status === 404) {
    return NextResponse.json(
      { error: "Google can't find the folder. Ask Dario to share it with your Gmail.", folderUrl },
      { status: 404 },
    );
  }
  if (!res.ok) {
    console.error("Drive error", res.status, (await res.text().catch(() => "")).slice(0, 300));
    return NextResponse.json({ error: "Google Drive had a problem. Please try again.", folderUrl }, { status: 502 });
  }

  const data = (await res.json()) as { files?: unknown[] };
  return NextResponse.json({ files: data.files ?? [], folderUrl });
}
