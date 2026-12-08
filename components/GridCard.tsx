"use client";

import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { TONES, type Tone } from "@/lib/tones";

export interface GridCardAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

/**
 * The compact card used on Home and Chief of Staff (2 columns on phones, 3 on desktop).
 * The title is the real link/button; its ::after stretches over the whole card so the
 * entire card is tappable, while an optional action pill sits above it and stays clickable.
 */
export function GridCard({
  href,
  onClick,
  tone,
  icon: Icon,
  title,
  line,
  badge,
  highlight = false,
  action,
  className = "",
}: {
  href?: string;
  onClick?: () => void;
  tone: Tone;
  icon: LucideIcon;
  title: string;
  line: React.ReactNode;
  badge?: string | null;
  highlight?: boolean;
  action?: GridCardAction;
  className?: string;
}) {
  const t = TONES[tone];
  const main =
    "card-main after:absolute after:inset-0 after:z-0 after:content-[''] focus-visible:outline-none";

  return (
    <div
      className={`calm-flat group relative flex min-w-0 flex-col rounded-2xl border-2 border-line bg-card p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 sm:rounded-3xl sm:p-5 ${t.hover} has-[.card-main:focus-visible]:outline-3 has-[.card-main:focus-visible]:outline-offset-2 has-[.card-main:focus-visible]:outline-chat ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={`calm-plain flex h-9 w-9 items-center justify-center rounded-xl sm:h-14 sm:w-14 sm:rounded-2xl ${t.soft} ${t.ink}`}
        >
          <Icon className="h-5 w-5 sm:h-7 sm:w-7" aria-hidden />
        </span>
        <ArrowRight className="calm-hide hidden text-ink-soft transition group-hover:translate-x-1 sm:block" aria-hidden />
      </div>
      <h2 className="mt-2 text-base leading-snug font-bold sm:mt-4 sm:text-2xl">
        {href ? (
          <Link href={href} className={main}>
            {title}
          </Link>
        ) : (
          <button type="button" onClick={onClick} className={`${main} text-left`}>
            {title}
          </button>
        )}
      </h2>
      <div className="mt-0.5 line-clamp-2 min-w-0 text-sm leading-snug text-ink-soft sm:mt-1 sm:text-base sm:leading-normal">
        {line}
      </div>
      {(badge !== undefined || action) && (
        <div className="mt-auto flex min-w-0 flex-wrap items-center gap-1.5 pt-2 sm:pt-4">
          {badge !== undefined && (
            <span
              className={`inline-block max-w-full truncate rounded-full px-2.5 py-0.5 text-xs font-bold sm:px-3 sm:py-1 sm:text-sm ${
                highlight ? `${t.solid} text-white` : `${t.soft} ${t.ink}`
              }`}
            >
              {badge ?? "…"}
            </span>
          )}
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              disabled={action.disabled}
              className={`relative z-10 inline-block max-w-full truncate rounded-full border-2 ${t.border} bg-card px-2.5 py-0.5 text-xs font-bold ${t.ink} before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[''] hover:bg-paper disabled:opacity-60 sm:px-3 sm:py-1 sm:text-sm`}
            >
              {action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
