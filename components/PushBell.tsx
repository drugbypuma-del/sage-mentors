"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, BellRing, Send, Share } from "lucide-react";
import { useMe } from "@/components/providers";
import { currentPushState, disablePush, enablePush, sendTestPush, type PushState } from "@/lib/push";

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

const MENU_ITEM =
  "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left font-bold hover:bg-paper disabled:opacity-60";

/**
 * Bell in the header. Off: one tap turns lock-screen alerts on for this device.
 * On: tap opens a small menu to send yourself a test alert or turn alerts off.
 */
export function PushBell() {
  const me = useMe();
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [tip, setTip] = useState<React.ReactNode>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    currentPushState()
      .then(setState)
      .catch(() => setState("unsupported"));
  }, []);

  // Close the menu/tip on any outside tap or Escape; tips also close on their own.
  useEffect(() => {
    if (!tip && !menu) return;
    const close = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setTip(null);
        setMenu(false);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTip(null);
        setMenu(false);
      }
    };
    const timer = tip ? window.setTimeout(() => setTip(null), 9000) : undefined;
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
      window.clearTimeout(timer);
    };
  }, [tip, menu]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setTip(null);
    try {
      await fn();
    } catch (e) {
      setTip(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const onTap = () => {
    if (busy || state === "loading") return;
    if (TIPS[state]) {
      setMenu(false);
      setTip(tip ? null : TIPS[state]);
      return;
    }
    if (state === "on") {
      setTip(null);
      setMenu((m) => !m);
      return;
    }
    void run(async () => {
      const next = await enablePush(me.email);
      setState(next);
      if (next === "on") setTip("Notifications are on. Tap the bell again to send yourself a test alert.");
      else if (TIPS[next]) setTip(TIPS[next]);
    });
  };

  const test = () => {
    setMenu(false);
    void run(async () => {
      const sent = await sendTestPush();
      setTip(
        sent > 0
          ? `Test alert sent to ${sent} ${sent === 1 ? "device" : "devices"}. Lock your phone to see it.`
          : "No devices are saved for you yet. Turn notifications off and on again on this device.",
      );
    });
  };

  const turnOff = () => {
    setMenu(false);
    void run(async () => {
      setState(await disablePush());
      setTip("Notifications are off on this device.");
    });
  };

  const on = state === "on";
  const Icon = on ? BellRing : state === "denied" || state === "unsupported" ? BellOff : Bell;
  const label = on ? "Notifications on: open menu" : "Turn on notifications";

  return (
    <div ref={wrapRef} className="relative">
      <button
        aria-label={label}
        aria-haspopup={on ? "menu" : undefined}
        aria-expanded={on ? menu : undefined}
        title={on ? "Notifications on" : "Turn on notifications"}
        onClick={onTap}
        disabled={busy}
        className={`flex min-h-11 min-w-10 items-center justify-center rounded-xl px-1.5 hover:bg-paper disabled:opacity-60 sm:px-2 ${
          on ? "text-tasks" : "text-ink-soft hover:text-ink"
        }`}
      >
        <Icon size={20} aria-hidden className={busy ? "animate-pulse" : undefined} />
      </button>

      {menu && (
        <div
          role="menu"
          aria-label="Notifications"
          className="absolute right-0 top-full z-50 mt-1 w-56 rounded-xl border border-line bg-card p-1 text-sm text-ink shadow-lg"
        >
          <p className="px-3 py-2 text-ink-soft">Alerts are on for this device.</p>
          <button role="menuitem" onClick={test} disabled={busy} className={MENU_ITEM}>
            <Send size={16} aria-hidden /> Send test alert
          </button>
          <button role="menuitem" onClick={turnOff} disabled={busy} className={`${MENU_ITEM} text-ink-soft`}>
            <BellOff size={16} aria-hidden /> Turn off
          </button>
        </div>
      )}

      {tip && !menu && (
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
