import type { SupabaseClient } from "@supabase/supabase-js";

/** The private storage bucket for Team Chat files (see supabase/schema.sql). */
export const CHAT_BUCKET = "chat-files";

/** Keep these in sync with the bucket settings in supabase/schema.sql. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
export const MAX_FILES_PER_MESSAGE = 5;

/** How long an "open" or "download" link works once made. */
const LINK_SECONDS = 60 * 60;

export interface Attachment {
  path: string;
  name: string;
  size: number;
  type: string;
}

const EXTENSION_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  txt: "text/plain",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  rtf: "application/rtf",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
};

const ALLOWED_TYPES = new Set(Object.values(EXTENSION_TYPES));

/** For the file picker: which files to offer. */
export const ACCEPT_ATTRIBUTE = Object.keys(EXTENSION_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/**
 * Works out the file type. Phones and some computers leave it blank or vague,
 * so the file name's ending is used when needed.
 */
export function fileTypeOf(file: File): string | null {
  if (ALLOWED_TYPES.has(file.type)) return file.type;
  return EXTENSION_TYPES[extensionOf(file.name)] ?? null;
}

/** Returns a plain-English reason if this file can't be attached, or null if it's fine. */
export function problemWith(file: File): string | null {
  if (!fileTypeOf(file)) {
    return `"${file.name}" can't be attached. Use a PDF, an image, or a Word, Excel, PowerPoint, text or CSV file.`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `"${file.name}" is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_FILE_BYTES)} per file.`;
  }
  if (file.size === 0) return `"${file.name}" is empty.`;
  return null;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function isImage(a: Pick<Attachment, "type">) {
  return /^image\/(jpeg|png|gif|webp)$/.test(a.type);
}

/** Keeps the file name readable but safe as a storage path. */
function safeName(name: string) {
  const ext = extensionOf(name);
  const base = (ext ? name.slice(0, -(ext.length + 1)) : name)
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `${base || "file"}${ext ? `.${ext}` : ""}`;
}

/**
 * Reads the whole file first. On phones, a file picked from Google Drive or
 * another cloud app may not really be on the device, and reading it fails;
 * catching that here gives a clear message instead of a vague upload error.
 */
async function readFile(file: File): Promise<Blob> {
  try {
    const bytes = await file.arrayBuffer();
    if (!bytes.byteLength) throw new Error("empty");
    return new Blob([bytes], { type: file.type });
  } catch {
    throw new Error(
      `"${file.name}" couldn't be read from this device. If it's in Google Drive or another cloud app, download it to your phone first, then attach it again.`,
    );
  }
}

/** Turns a storage error into a plain-English reason. */
function uploadProblem(file: File, message: string): string {
  if (/size|large|413/i.test(message)) {
    return `"${file.name}" is too big. The limit is ${formatBytes(MAX_FILE_BYTES)} per file.`;
  }
  if (/mime|content.?type/i.test(message)) {
    return `"${file.name}" is a file type that can't be attached. Use a PDF, an image, or a Word, Excel, PowerPoint, text or CSV file.`;
  }
  if (/row-level security|unauthori[sz]ed|403|jwt|token/i.test(message)) {
    return `"${file.name}" was refused: your sign-in may have run out. Sign out, sign back in, and try again.`;
  }
  if (/fetch|network|load failed|timeout/i.test(message)) {
    return `"${file.name}" did not upload because the connection dropped. Check your internet and try again.`;
  }
  return `"${file.name}" did not upload (${message.slice(0, 120)}). Please try again.`;
}

/** Uploads files to the private bucket, inside the sender's own folder. */
export async function uploadAttachments(sb: SupabaseClient, userId: string, files: File[]): Promise<Attachment[]> {
  const done: Attachment[] = [];
  try {
    // Makes sure the sign-in is fresh; a phone left idle can hold an expired one.
    await sb.auth.getSession();
    for (const file of files) {
      const type = fileTypeOf(file);
      if (!type) throw new Error(problemWith(file) ?? "That file can't be attached.");
      const body = await readFile(file);
      const path = `${userId}/${crypto.randomUUID()}/${safeName(file.name)}`;
      const put = () => sb.storage.from(CHAT_BUCKET).upload(path, body, { contentType: type, upsert: false });
      let { error } = await put().catch((e: unknown) => ({ error: e instanceof Error ? e : new Error(String(e)) }));
      // One quiet retry for a dropped connection on mobile data.
      if (error && /fetch|network|load failed|timeout/i.test(error.message)) {
        ({ error } = await put().catch((e: unknown) => ({ error: e instanceof Error ? e : new Error(String(e)) })));
      }
      if (error) {
        console.error("Chat file upload failed", file.name, error);
        throw new Error(uploadProblem(file, error.message));
      }
      done.push({ path, name: file.name.slice(0, 200), size: file.size, type });
    }
    return done;
  } catch (e) {
    // Don't leave half a message's files behind.
    await removeAttachments(sb, done);
    throw e;
  }
}

export async function removeAttachments(sb: SupabaseClient, list: Attachment[] | null | undefined) {
  const paths = (list ?? []).map((a) => a.path).filter(Boolean);
  if (paths.length) await sb.storage.from(CHAT_BUCKET).remove(paths);
}

/** Turns whatever the database sent into a clean list (older messages have none). */
export function attachmentsOf(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (a): a is Attachment =>
      !!a && typeof a === "object" && typeof a.path === "string" && typeof a.name === "string",
  );
}

// Short-lived private links, remembered for a while so the page doesn't keep asking.
const linkCache = new Map<string, { url: string; expires: number }>();

/**
 * Makes a private link to view a file. Add `downloadUrl()` to get a link that
 * saves the file instead. Links stop working after an hour.
 */
export async function signedUrl(sb: SupabaseClient, path: string): Promise<string | null> {
  const hit = linkCache.get(path);
  if (hit && hit.expires > Date.now()) return hit.url;
  const { data, error } = await sb.storage.from(CHAT_BUCKET).createSignedUrl(path, LINK_SECONDS);
  if (error || !data?.signedUrl) return null;
  // Refresh 5 minutes before it runs out.
  linkCache.set(path, { url: data.signedUrl, expires: Date.now() + (LINK_SECONDS - 300) * 1000 });
  return data.signedUrl;
}

/** The same private link, but the browser saves the file under its original name. */
export function downloadUrl(url: string, name: string) {
  return `${url}${url.includes("?") ? "&" : "?"}download=${encodeURIComponent(name)}`;
}

/** How long before a cached link should be refreshed (used to re-sign open pages). */
export const LINK_REFRESH_MS = (LINK_SECONDS - 300) * 1000;

/** A message as plain text, naming any attached files (for notifications and AI summaries). */
export function messageText(m: { body: string; attachments?: unknown }): string {
  const names = attachmentsOf(m.attachments).map((a) => a.name);
  if (!names.length) return m.body;
  const files = `📎 ${names.join(", ")}`;
  return m.body ? `${m.body} ${files}` : files;
}
