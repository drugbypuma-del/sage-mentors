"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";

/** Turns "/tasks" into "https://our-app/tasks"; full URLs pass through untouched. */
function absolute(url?: string): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  if (typeof window === "undefined") return url;
  return new URL(url, window.location.origin).href;
}

/**
 * One Share button for the whole app.
 * Phones: opens the native share sheet (Messages, WhatsApp, Gmail, Copy…).
 * Desktop: copies the text + link and briefly shows "Copied!".
 */
export function ShareButton({
  title,
  text,
  url,
  compact = false,
  label = "Share",
  className = "",
}: {
  title: string;
  text: string;
  url?: string;
  compact?: boolean;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const share = async () => {
    const link = absolute(url);
    const data: ShareData = { title, text, ...(link ? { url: link } : {}) };
    const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

    if (touch && typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare(data))) {
      try {
        await navigator.share(data);
        return;
      } catch (e) {
        // The person closed the share sheet: nothing else to do.
        if ((e as Error).name === "AbortError") return;
      }
    }

    const full = link ? `${text}\n${link}` : text;
    try {
      await navigator.clipboard.writeText(full);
    } catch {
      window.prompt("Copy this:", full);
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  };

  const Icon = copied ? Check : Share2;
  const shown = copied ? "Copied!" : label;

  return (
    <button
      type="button"
      onClick={() => void share()}
      aria-label={compact ? `${label}: ${title}` : undefined}
      title={compact ? label : undefined}
      className={
        className ||
        (compact
          ? "relative z-10 flex min-h-9 min-w-9 items-center justify-center gap-1 rounded-lg px-2 text-sm font-bold text-ink-soft hover:bg-paper hover:text-ink"
          : "flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-sm font-bold hover:border-ink")
      }
    >
      <Icon size={compact ? 15 : 16} aria-hidden className={copied ? "text-tasks" : undefined} />
      {compact ? (copied ? <span className="text-tasks">Copied!</span> : <span className="sr-only">{label}</span>) : shown}
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? "Copied to clipboard" : ""}
      </span>
    </button>
  );
}
