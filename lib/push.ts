"use client";

import { getSupabase } from "@/lib/supabase/client";

/** Tells teammates' phones about new tasks. Fire-and-forget: never blocks or breaks the UI. */
export function notifyTasks(ids: string[]) {
  if (ids.length) send({ kind: "tasks", ids });
}

/** Tells the other partners' phones about a new Team Chat message. Fire-and-forget. */
export function notifyChat(id: string) {
  send({ kind: "chat", id });
}

/** Tells the other partners about a newly pinned file or doc. Fire-and-forget. */
export function notifyFile(id: string) {
  send({ kind: "file", id });
}

/** Tells the other partners about a new Partner Check-in. Fire-and-forget. */
export function notifyCheckin(id: string) {
  send({ kind: "checkin", id });
}

/** Tells the other partners about a newly logged Decision. Fire-and-forget. */
export function notifyDecision(id: string) {
  send({ kind: "decision", id });
}

/** Tells the other partners about a new shared (Team) Ask AI chat. Fire-and-forget. */
export function notifyAiThread(id: string) {
  send({ kind: "ai_thread", id });
}

/** Sends a test alert to this person's own devices only. Returns how many devices got it. */
export async function sendTestPush(): Promise<number> {
  const res = await fetch("/api/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "test" }),
  });
  const json = (await res.json().catch(() => ({}))) as { sent?: number; error?: string; skipped?: string };
  if (!res.ok) throw new Error(json.error ?? "Could not send the test alert.");
  if (json.skipped) throw new Error(json.skipped);
  return json.sent ?? 0;
}

function send(payload: unknown) {
  void fetch("/api/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {});
}

// ---------------------------------------------------------------------------
// Subscribing this device
// ---------------------------------------------------------------------------

export type PushState =
  | "loading"
  | "unsupported" // browser has no web push
  | "ios-install" // iPhone/iPad Safari: must be added to the Home Screen first
  | "denied" // the person blocked notifications in browser settings
  | "off"
  | "on";

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function registerServiceWorker(): Promise<ServiceWorkerRegistration> | null {
  if (!("serviceWorker" in navigator)) return null;
  // updateViaCache "none" + update() makes phones pick up a new sw.js right away.
  return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((reg) => {
    void reg.update().catch(() => {});
    return reg;
  });
}

export async function currentPushState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return "ios-install";
  const hasPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!hasPush) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registerServiceWorker();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Asks permission, subscribes this device, and saves it so teammates can reach it. */
export async function enablePush(email: string): Promise<PushState> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) throw new Error("Notifications are not set up yet.");

  const permission = await Notification.requestPermission();
  if (permission === "denied") return "denied";
  if (permission !== "granted") return "off";

  const reg = await registerServiceWorker()!;
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));

  const json = sub.toJSON();
  const { error } = await getSupabase()
    .from("push_subscriptions")
    .upsert(
      { user_email: email, endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
      { onConflict: "endpoint" },
    );
  if (error) {
    await sub.unsubscribe().catch(() => {});
    throw new Error("Could not save notification settings. Please try again.");
  }
  return "on";
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await getSupabase().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe().catch(() => {});
  }
  return "off";
}
