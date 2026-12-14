"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, FileSpreadsheet, FileText, Image as ImageIcon, Paperclip, Presentation } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { LINK_REFRESH_MS, downloadUrl, formatBytes, isImage, signedUrl, type Attachment } from "@/lib/attachments";

function iconFor(a: Attachment) {
  if (a.type.startsWith("image/")) return ImageIcon;
  if (/sheet|excel|csv/.test(a.type)) return FileSpreadsheet;
  if (/presentation|powerpoint/.test(a.type)) return Presentation;
  if (/pdf|word|text|rtf/.test(a.type)) return FileText;
  return Paperclip;
}

/** Makes a private, short-lived link for one file and keeps it fresh while the page is open. */
function useSignedUrl(path: string) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const u = await signedUrl(getSupabase(), path);
      if (cancelled) return;
      setUrl(u);
      setFailed(!u);
    };
    void load();
    const timer = window.setInterval(load, LINK_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [path]);

  return { url, failed };
}

function AttachmentItem({ a }: { a: Attachment }) {
  const { url, failed } = useSignedUrl(a.path);
  const Icon = iconFor(a);
  const linkClass =
    "flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-bold text-chat hover:bg-chat-soft aria-disabled:pointer-events-none aria-disabled:opacity-50";

  return (
    <li className="w-full max-w-sm overflow-hidden rounded-xl border border-line bg-paper">
      {isImage(a) && url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className="block bg-card">
          {/* A plain <img>: the link is private and short-lived, so Next's image optimizer can't use it. */}
          <img src={url} alt={a.name} loading="lazy" className="max-h-64 w-full object-contain" />
        </a>
      )}
      <div className="flex items-center gap-2 px-3 py-2">
        <Icon size={20} className="shrink-0 text-chat" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold" title={a.name}>
            {a.name}
          </p>
          <p className="text-xs text-ink-soft">{failed ? "Could not load this file." : formatBytes(a.size)}</p>
        </div>
      </div>
      <div className="flex gap-1 border-t border-line px-1 py-1">
        <a
          href={url ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!url}
          className={linkClass}
        >
          <ExternalLink size={14} aria-hidden /> Open
        </a>
        <a href={url ? downloadUrl(url, a.name) : undefined} aria-disabled={!url} className={linkClass}>
          <Download size={14} aria-hidden /> Download
        </a>
      </div>
    </li>
  );
}

export function AttachmentList({ items }: { items: Attachment[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label="Attached files">
      {items.map((a) => (
        <AttachmentItem key={a.path} a={a} />
      ))}
    </ul>
  );
}
