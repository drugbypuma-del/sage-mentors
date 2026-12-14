"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  ExternalLink,
  File,
  FileText,
  Folder,
  FolderOpen,
  Link2,
  Pin,
  PinOff,
  Plus,
  Presentation,
  RefreshCw,
  Sheet,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { getSupabase, signInWithGoogle } from "@/lib/supabase/client";
import { notifyFile } from "@/lib/push";
import type { DriveFile, FileKind, PinnedFile } from "@/lib/types";
import { timeAgo } from "@/lib/dates";
import { Card, ErrorNote, PageTitle, Spinner } from "@/components/ui";
import { ShareButton } from "@/components/ShareButton";
import { useMe } from "@/components/providers";

const KIND_ICON: Record<FileKind, LucideIcon> = {
  doc: FileText,
  sheet: Sheet,
  slides: Presentation,
  folder: Folder,
  pdf: File,
  link: Link2,
};

const KIND_LABEL: Record<FileKind, string> = {
  doc: "Google Doc",
  sheet: "Google Sheet",
  slides: "Slides",
  folder: "Folder",
  pdf: "PDF",
  link: "Link",
};

function kindFromUrl(url: string): FileKind {
  if (/docs\.google\.com\/document/.test(url)) return "doc";
  if (/docs\.google\.com\/spreadsheets/.test(url)) return "sheet";
  if (/docs\.google\.com\/presentation/.test(url)) return "slides";
  if (/drive\.google\.com\/drive\/(u\/\d+\/)?folders/.test(url)) return "folder";
  if (/\.pdf($|\?)/i.test(url)) return "pdf";
  return "link";
}

function kindFromMime(mime: string): FileKind {
  if (mime === "application/vnd.google-apps.document") return "doc";
  if (mime === "application/vnd.google-apps.spreadsheet") return "sheet";
  if (mime === "application/vnd.google-apps.presentation") return "slides";
  if (mime === "application/vnd.google-apps.folder") return "folder";
  if (mime === "application/pdf") return "pdf";
  return "link";
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

type DriveState =
  | { status: "loading" }
  | { status: "reconnect"; folderUrl?: string }
  | { status: "error"; message: string; folderUrl?: string }
  | { status: "ok"; files: DriveFile[]; folderUrl: string };

export function FilesBoard() {
  const me = useMe();
  const sb = getSupabase();
  const [pins, setPins] = useState<PinnedFile[]>([]);
  const [pinsLoading, setPinsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drive, setDrive] = useState<DriveState>({ status: "loading" });

  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [approved, setApproved] = useState(false);
  const [saving, setSaving] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const [upFile, setUpFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [upNote, setUpNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    sb.from("pinned_files")
      .select("*")
      .order("created_at", { ascending: true })
      .then(({ data, error }) => {
        if (error) setError("Could not load pinned files. Please try again.");
        else setPins((data ?? []) as PinnedFile[]);
        setPinsLoading(false);
      });

    const sub = sb
      .channel("pinned-files")
      .on("postgres_changes", { event: "*", schema: "public", table: "pinned_files" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id?: string }).id;
          setPins((list) => list.filter((p) => p.id !== id));
        } else {
          const p = payload.new as PinnedFile;
          setPins((list) => (list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p]));
        }
      })
      .subscribe();
    return () => {
      void sb.removeChannel(sub);
    };
  }, [sb]);

  const loadDrive = useCallback(async () => {
    setDrive({ status: "loading" });
    try {
      const res = await fetch("/api/drive", { cache: "no-store" });
      const json = (await res.json()) as {
        files?: DriveFile[];
        folderUrl?: string;
        needsReconnect?: boolean;
        error?: string;
      };
      if (json.needsReconnect) setDrive({ status: "reconnect", folderUrl: json.folderUrl });
      else if (!res.ok || !json.files) setDrive({ status: "error", message: json.error ?? "Could not load Drive.", folderUrl: json.folderUrl });
      else setDrive({ status: "ok", files: json.files, folderUrl: json.folderUrl! });
    } catch {
      setDrive({ status: "error", message: "Could not reach Google Drive. Please try again." });
    }
  }, []);

  useEffect(() => {
    void loadDrive();
  }, [loadDrive]);

  const sortedPins = useMemo(
    () => [...pins].sort((a, b) => Number(b.approved) - Number(a.approved) || a.label.localeCompare(b.label)),
    [pins],
  );
  // Drive files already in "Pinned docs" are hidden from the folder list so nothing shows twice.
  // A pin counts as a Drive file by its saved id, or when its link points at that file.
  const unpinnedDrive = useMemo(() => {
    if (drive.status !== "ok") return [];
    const ids = new Set(pins.map((p) => p.drive_file_id).filter(Boolean));
    return drive.files.filter((f) => !ids.has(f.id) && !pins.some((p) => p.url.includes(f.id)));
  }, [drive, pins]);

  const addPin = async (row: { label: string; url: string; kind: FileKind; approved: boolean; drive_file_id?: string | null }) => {
    setError(null);
    const { data, error } = await sb.from("pinned_files").insert(row).select().single();
    if (error || !data) {
      setError("Could not pin that. Check the link and try again.");
      return false;
    }
    const p = data as PinnedFile;
    notifyFile(p.id);
    setPins((list) => (list.some((x) => x.id === p.id) ? list : [...list, p]));
    return true;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    let clean = url.trim();
    if (!clean || !label.trim()) return;
    if (!/^https?:\/\//i.test(clean)) clean = `https://${clean}`;
    setSaving(true);
    const ok = await addPin({ label: label.trim(), url: clean, kind: kindFromUrl(clean), approved });
    setSaving(false);
    if (ok) {
      setLabel("");
      setUrl("");
      setApproved(false);
    }
  };

  const toggleApproved = async (p: PinnedFile) => {
    setPins((list) => list.map((x) => (x.id === p.id ? { ...x, approved: !p.approved } : x)));
    const { error } = await sb.from("pinned_files").update({ approved: !p.approved }).eq("id", p.id);
    if (error) {
      setPins((list) => list.map((x) => (x.id === p.id ? p : x)));
      setError("Could not change the badge. Please try again.");
    }
  };

  // Unpin only removes the pin row. It never touches the Drive connection or reloads the
  // folder: a Drive file simply reappears in the folder list below.
  const unpin = async (p: PinnedFile) => {
    if (!window.confirm(`Unpin "${p.label}"? The file itself stays where it is.`)) return;
    setError(null);
    setPins((list) => list.filter((x) => x.id !== p.id));
    const { error } = await sb.from("pinned_files").delete().eq("id", p.id);
    if (error) {
      setPins((list) => (list.some((x) => x.id === p.id) ? list : [...list, p]));
      setError("Could not unpin. Please try again.");
    }
  };

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upFile || uploading) return;
    setUploading(true);
    setUpNote(null);
    try {
      const body = new FormData();
      body.append("file", upFile);
      const res = await fetch("/api/drive", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { file?: { name: string }; error?: string; needsReconnect?: boolean };
      if (json.needsReconnect) {
        setDrive((d) => ({ status: "reconnect", folderUrl: "folderUrl" in d ? d.folderUrl : undefined }));
        setUpNote({
          ok: false,
          text: me.isChief
            ? "Connect the team Drive above, then try the upload again."
            : "The team Drive isn't connected yet. Ask Dario, or upload in Google Drive directly.",
        });
      } else if (!res.ok || !json.file) {
        setUpNote({ ok: false, text: json.error ?? "Could not upload. Please try again." });
      } else {
        setUpNote({ ok: true, text: `Uploaded "${json.file.name}" to our Drive folder.` });
        setUpFile(null);
        if (fileRef.current) fileRef.current.value = "";
        void loadDrive();
      }
    } catch {
      setUpNote({ ok: false, text: "Could not reach the server. Please try again." });
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <PageTitle icon={FolderOpen} tone="files" title="Shared Files" line="Pin the docs that matter. Browse our shared Drive folder below." />

      {error && (
        <div className="mb-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <section aria-labelledby="pinned-title" className="mb-10">
        <h2 id="pinned-title" className="mb-3 text-2xl font-bold">
          Pinned docs
        </h2>

        {pinsLoading ? (
          <Spinner label="Loading pinned docs…" />
        ) : sortedPins.length === 0 ? (
          <p className="text-ink-soft">Nothing pinned yet. Tap Pin on a file in the Drive folder below, or add an external link at the bottom.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sortedPins.map((p) => {
              const Icon = KIND_ICON[p.kind];
              return (
                <li key={p.id} className="calm-flat flex flex-col rounded-2xl border border-line bg-card p-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <span className="calm-plain flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-files-soft text-files">
                      <Icon size={22} aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block break-words text-lg font-bold leading-snug [hyphens:none] hover:underline"
                      >
                        {p.label}
                      </a>
                      <p className="text-sm text-ink-soft">
                        {KIND_LABEL[p.kind]} · {hostOf(p.url)}
                      </p>
                    </div>
                  </div>
                  {p.approved && (
                    <span className="mt-3 inline-flex w-fit items-center gap-1 rounded-md bg-tasks-soft px-2 py-0.5 text-sm font-bold tracking-wide text-tasks">
                      <BadgeCheck size={16} aria-hidden /> [APPROVED]
                    </span>
                  )}
                  <div className="-ml-2 mt-auto flex flex-wrap gap-1 pt-3 text-sm">
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-9 items-center gap-1 rounded-lg px-2 font-bold text-files hover:bg-files-soft"
                    >
                      <ExternalLink size={14} aria-hidden /> Open
                    </a>
                    <button
                      onClick={() => toggleApproved(p)}
                      className="flex min-h-9 items-center gap-1 rounded-lg px-2 font-bold text-tasks hover:bg-tasks-soft"
                    >
                      <BadgeCheck size={14} aria-hidden /> {p.approved ? "Remove approved" : "Mark approved"}
                    </button>
                    <button
                      onClick={() => unpin(p)}
                      className="flex min-h-9 items-center gap-1 rounded-lg px-2 text-ink-soft hover:bg-video-soft hover:text-video"
                    >
                      <PinOff size={14} aria-hidden /> Unpin
                    </button>
                    <ShareButton compact title={p.label} text={`Sage doc: ${p.label}`} url={p.url} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

      </section>

      <section aria-labelledby="drive-title" className="mb-10">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 id="drive-title" className="text-2xl font-bold">
            Our Google Drive folder
          </h2>
          <div className="ml-auto flex gap-2">
            {"folderUrl" in drive && drive.folderUrl && (
              <a
                href={drive.folderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 font-bold hover:border-files"
              >
                <ExternalLink size={16} aria-hidden /> Open in Drive
              </a>
            )}
            <button
              onClick={() => void loadDrive()}
              className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 font-bold hover:border-files"
            >
              <RefreshCw size={16} aria-hidden /> Refresh
            </button>
          </div>
        </div>

        {drive.status === "loading" && <Spinner label="Looking in Drive…" />}

        {drive.status === "reconnect" && (
          <Card className="readable">
            {me.isChief ? (
              <>
                <p className="text-lg font-bold">Connect the team Drive folder.</p>
                <p className="mt-1 text-ink-soft">
                  The folder lives in your Google Drive. Connect once and the whole team can see and upload to it.
                  Partners never have to give Sage access to their own Drive.
                </p>
                <button
                  onClick={() => void signInWithGoogle("/files", "drive")}
                  className="mt-4 min-h-12 rounded-xl bg-files px-5 font-bold text-white hover:opacity-90"
                >
                  Connect team Drive
                </button>
              </>
            ) : (
              <>
                <p className="text-lg font-bold">The team Drive folder isn&apos;t connected yet.</p>
                <p className="mt-1 text-ink-soft">
                  Dario connects it from his account, so you don&apos;t need to give Sage access to your own Drive.
                  {drive.folderUrl ? " You can still open the folder in Google Drive:" : ""}
                </p>
                {drive.folderUrl && (
                  <a
                    href={drive.folderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-files px-5 font-bold text-white hover:opacity-90"
                  >
                    Open the Drive folder
                  </a>
                )}
              </>
            )}
          </Card>
        )}

        {drive.status === "error" && <ErrorNote>{drive.message}</ErrorNote>}

        {drive.status === "ok" &&
          (unpinnedDrive.length === 0 ? (
            <p className="text-ink-soft">
              {drive.files.length === 0 ? "The folder is empty." : "Everything in the folder is pinned above."}
            </p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
              {unpinnedDrive.map((f) => {
                const kind = kindFromMime(f.mimeType);
                const Icon = KIND_ICON[kind];
                return (
                  <li key={f.id} className="px-4 py-3">
                    <div className="flex items-start gap-3">
                      <Icon size={22} className="mt-0.5 shrink-0 text-files" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-bold leading-snug">{f.name}</p>
                        <p className="text-sm text-ink-soft">
                          {KIND_LABEL[kind] === "Link" ? "File" : KIND_LABEL[kind]}
                          {f.modifiedTime && ` · changed ${timeAgo(f.modifiedTime)}`}
                        </p>
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1 pl-7 text-sm">
                      {f.webViewLink && (
                        <a
                          href={f.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-10 items-center gap-1 rounded-lg px-2 font-bold text-files hover:bg-files-soft"
                        >
                          <ExternalLink size={14} aria-hidden /> Open
                        </a>
                      )}
                      {f.webViewLink && (
                        <button
                          onClick={() =>
                            void addPin({ label: f.name, url: f.webViewLink!, kind, approved: false, drive_file_id: f.id })
                          }
                          className="flex min-h-10 items-center gap-1 rounded-lg px-2 font-bold text-files hover:bg-files-soft"
                        >
                          <Pin size={14} aria-hidden /> Pin
                        </button>
                      )}
                      {f.webViewLink && <ShareButton compact title={f.name} text={`Sage file: ${f.name}`} url={f.webViewLink} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          ))}
      </section>

      <section aria-labelledby="upload-title" className="mb-8">
        <h2 id="upload-title" className="text-2xl font-bold">
          Upload file to Drive
        </h2>
        <p className="mb-3 text-ink-soft">Goes straight into our shared Drive folder. Files up to 4 MB.</p>
        <Card>
          <form onSubmit={upload} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label htmlFor="up-file" className="sr-only">
              Choose a file
            </label>
            <input
              id="up-file"
              ref={fileRef}
              type="file"
              onChange={(e) => {
                setUpFile(e.target.files?.[0] ?? null);
                setUpNote(null);
              }}
              className="min-w-0 flex-1 text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border file:border-line file:bg-paper file:px-3 file:font-bold"
            />
            <button
              type="submit"
              disabled={!upFile || uploading}
              className="flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-files px-5 font-bold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Upload size={18} aria-hidden /> {uploading ? "Uploading…" : "Upload to Drive"}
            </button>
          </form>
          {upNote &&
            (upNote.ok ? (
              <p role="status" className="mt-3 font-bold text-tasks">
                {upNote.text}
              </p>
            ) : (
              <div className="mt-3">
                <ErrorNote>{upNote.text}</ErrorNote>
              </div>
            ))}
        </Card>
      </section>

      <section aria-labelledby="external-title">
        <h2 id="external-title" className="text-2xl font-bold">
          Pin an external link
        </h2>
        <p className="mb-3 text-ink-soft">For links outside our shared Drive folder. Drive files can be pinned straight from the list above.</p>
        <Card>
          <form onSubmit={submit} className="grid gap-3 md:grid-cols-[16rem_minmax(0,1fr)]">
            <div>
              <label htmlFor="pin-label" className="mb-1 block font-bold">
                Name it
              </label>
              <input
                id="pin-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={200}
                placeholder="Example: Spring program plan"
                className="min-h-12 w-full rounded-xl border border-line bg-paper px-3 focus:border-files focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="pin-url" className="mb-1 block font-bold">
                Paste the link
              </label>
              <input
                id="pin-url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                inputMode="url"
                placeholder="https://docs.google.com/…"
                className="min-h-12 w-full rounded-xl border border-line bg-paper px-3 focus:border-files focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 md:col-span-2">
              <button
                type="submit"
                disabled={saving || !label.trim() || !url.trim()}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-files px-5 font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                <Plus size={18} aria-hidden /> {saving ? "Pinning…" : "Pin it"}
              </button>
              <label className="flex min-h-12 items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => setApproved(e.target.checked)}
                  className="h-5 w-5 accent-[#047857]"
                />
                Approved
              </label>
            </div>
          </form>
        </Card>
      </section>
    </>
  );
}
