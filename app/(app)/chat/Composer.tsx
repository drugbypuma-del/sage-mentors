"use client";

import { useId, useState } from "react";
import { Send } from "lucide-react";

export function Composer({
  placeholder,
  onSend,
  autoFocus = false,
}: {
  placeholder: string;
  onSend: (body: string) => Promise<void>;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(body);
      setText("");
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
      <div className="flex items-end gap-2">
        <label htmlFor={id} className="sr-only">
          Message
        </label>
        <textarea
          id={id}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={2}
          maxLength={4000}
          placeholder={placeholder}
          className="min-h-12 flex-1 resize-y rounded-xl border border-line bg-paper px-3 py-2 focus:border-chat focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="flex min-h-12 items-center gap-2 rounded-xl bg-chat px-4 font-bold text-white hover:opacity-90 disabled:opacity-50"
        >
          <Send size={18} aria-hidden />
          <span className="hidden sm:inline">Send</span>
          <span className="sr-only sm:hidden">Send</span>
        </button>
      </div>
      <p className="calm-hide mt-1 text-xs text-ink-soft">Press Enter to send. Shift + Enter makes a new line.</p>
      {error && (
        <p role="alert" className="mt-1 text-sm font-bold text-video">
          {error}
        </p>
      )}
    </form>
  );
}
