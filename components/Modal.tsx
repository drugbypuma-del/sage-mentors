"use client";

import { useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";

/**
 * Full-screen sheet on phones, centered panel on larger screens.
 * Uses the native <dialog> so focus stays inside and Esc closes it.
 */
export function Modal({
  open,
  label,
  backLabel = "Back",
  onClose,
  children,
}: {
  open: boolean;
  label: string;
  backLabel?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-paper p-0 text-ink backdrop:bg-ink/50 sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:w-[min(60rem,calc(100%-2rem))] sm:rounded-3xl sm:border-2 sm:border-line"
    >
      {open && (
        <div className="flex h-full flex-col sm:h-auto sm:max-h-[90dvh]">
          <div className="flex shrink-0 items-center gap-2 border-b border-line bg-card px-3 py-1.5 sm:px-4">
            <button
              type="button"
              onClick={() => ref.current?.close()}
              className="flex min-h-11 items-center gap-2 rounded-xl px-2 font-bold hover:bg-paper"
            >
              <ArrowLeft size={18} aria-hidden /> {backLabel}
            </button>
            <span className="ml-auto truncate pr-2 text-sm font-bold text-ink-soft">{label}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}
