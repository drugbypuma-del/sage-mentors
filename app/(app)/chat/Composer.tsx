"use client";

import { useId, useRef, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import { ACCEPT_ATTRIBUTE, MAX_FILES_PER_MESSAGE, MAX_FILE_BYTES, formatBytes, problemWith } from "@/lib/attachments";

export function Composer({
  placeholder,
  onSend,
  autoFocus = false,
}: {
  placeholder: string;
  onSend: (body: string, files: File[]) => Promise<void>;
  autoFocus?: boolean;
}) {
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addFiles = (incoming: File[]) => {
    if (!incoming.length) return;
    const problems: string[] = [];
    const ok: File[] = [];
    for (const f of incoming) {
      const p = problemWith(f);
      if (p) problems.push(p);
      else ok.push(f);
    }
    const room = MAX_FILES_PER_MESSAGE - files.length;
    if (ok.length > room) problems.push(`You can attach up to ${MAX_FILES_PER_MESSAGE} files to one message.`);
    setFiles((prev) => [...prev, ...ok.slice(0, Math.max(room, 0))]);
    setError(problems.length ? problems.join(" ") : null);
  };

  const submit = async () => {
    const body = text.trim();
    if ((!body && !files.length) || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(body, files);
      setText("");
      setFiles([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Message did not send. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {files.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Files to send">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${f.size}-${i}`}
              className="flex max-w-full items-center gap-2 rounded-xl border border-line bg-paper py-1 pl-3 pr-1 text-sm"
            >
              <Paperclip size={14} className="shrink-0 text-chat" aria-hidden />
              <span className="truncate font-bold">{f.name}</span>
              <span className="shrink-0 text-ink-soft">{formatBytes(f.size)}</span>
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                disabled={busy}
                className="flex min-h-8 min-w-8 items-center justify-center rounded-lg hover:bg-video-soft hover:text-video"
                aria-label={`Remove ${f.name}`}
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={busy || files.length >= MAX_FILES_PER_MESSAGE}
          className="flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-line bg-card text-chat hover:border-chat disabled:opacity-50"
          aria-label="Attach files"
          title={`Attach files (up to ${MAX_FILES_PER_MESSAGE}, ${formatBytes(MAX_FILE_BYTES)} each)`}
        >
          <Paperclip size={20} aria-hidden />
        </button>
        <label htmlFor={id} className="sr-only">
          Message
        </label>
        <textarea
          id={id}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            // Pasting a screenshot attaches it.
            const pasted = Array.from(e.clipboardData.files ?? []);
            if (pasted.length) {
              e.preventDefault();
              addFiles(pasted);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={2}
          maxLength={4000}
          placeholder={placeholder}
          className="min-h-12 min-w-0 flex-1 resize-y rounded-xl border border-line bg-paper px-3 py-2 focus:border-chat focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || (!text.trim() && !files.length)}
          className="flex min-h-12 items-center gap-2 rounded-xl bg-chat px-4 font-bold text-white hover:opacity-90 disabled:opacity-50"
        >
          <Send size={18} aria-hidden />
          <span className="hidden sm:inline">{busy && files.length ? "Uploading…" : "Send"}</span>
          <span className="sr-only sm:hidden">{busy && files.length ? "Uploading" : "Send"}</span>
        </button>
      </div>
      <p className="calm-hide mt-1 text-xs text-ink-soft">
        Press Enter to send. Shift + Enter makes a new line. Use the paperclip to attach files (up to{" "}
        {MAX_FILES_PER_MESSAGE}, {formatBytes(MAX_FILE_BYTES)} each).
      </p>
      {error && (
        <p role="alert" className="mt-1 text-sm font-bold text-video">
          {error}
        </p>
      )}
    </form>
  );
}
