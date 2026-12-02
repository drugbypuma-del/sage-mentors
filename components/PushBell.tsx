"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, BellRing, Share } from "lucide-react";
import { useMe } from "@/components/providers";
import { currentPushState, disablePush, enablePush, type PushState } from "@/lib/push";

const TIPS: Partial<Record<PushState, React.ReactNode>> = {
  "ios-install": (
    <>
      To get alerts on iPhone, first add Sage Mentors to your Home Screen: tap{" "}
      <Share size={14} className="inline align-[-2px]" aria-label="Share" /> then <b>Add to Home Screen</b>. Open it
      from there and tap this bell again.
    </>
  ),
  denied: <>Notifications are blocked for this site. Turn them on in your browser or phone settings, then try again.</>,
  unsupported: <>This browser can&apos;t show notifications. Try Chrome on Android or Safari on iPhone.</>,
};

/** One-tap bell in the header that turns lock-screen notifications on or off for this device. */
export function PushBell() {
  const me = useMe();
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState<React.ReactNode>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    currentPushState()
      .then(setState)
      .catch(() => setState("unsupported"));
  }, []);

  // Close the tip on any outside tap, and on its own after a while.
  useEffect(() => {
    if (!tip) return;
    const close = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setTip(null);
    };
    const timer = window.setTimeout(() => setTip(null), 9000);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.clearTimeout(timer);
    };
  }, [tip]);

  const onTap = async () => {
    if (busy || state === "loading") return;
    if (TIPS[state]) {
      setTip(tip ? null : TIPS[state]);
      return;
    }
    setBusy(true);
    setTip(null);
    try {
      const next = state === "on" ? await disablePush() : await enablePush(me.email);
      setState(next);
      if (next === "on") setTip("Notifications are on. You'll hear about new tasks and Team Chat messages.");
      else if (TIPS[next]) setTip(TIPS[next]);
    } catch (e) {
      setTip(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const on = state === "on";
  const Icon = on ? BellRing : state === "denied" || state === "unsupported" ? BellOff : Bell;
  const label = on ? "Notifications on" : "Turn on notifications";

  return (
    <div ref={wrapRef} className="relative">
      <button
        role="switch"
        aria-checked={on}
        aria-label={label}
        title={label}
        onClick={onTap}
        disabled={busy}
        className={`flex min-h-11 min-w-10 items-center justify-center rounded-xl px-1.5 hover:bg-paper disabled:opacity-60 sm:px-2 ${
          on ? "text-tasks" : "text-ink-soft hover:text-ink"
        }`}
      >
        <Icon size={20} aria-hidden className={busy ? "animate-pulse" : undefined} />
      </button>
      {tip && (
        <div
          role="status"
          className="absolute right-0 top-full z-50 mt-1 w-64 rounded-xl border border-line bg-card p-3 text-sm leading-snug text-ink shadow-lg"
        >
          {tip}
        </div>
      )}
    </div>
  );
}
