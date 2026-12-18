"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Maximize2, Minimize2, NotebookPen, PanelRightClose, PhoneOff, Video } from "lucide-react";
import { ErrorNote, PageTitle } from "@/components/ui";
import { MeetingNotes } from "./MeetingNotes";
import { ShareButton } from "@/components/ShareButton";

export function VideoRoom() {
  const [room, setRoom] = useState<{ url: string; token: string } | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Focus mode hides the notes so the call gets the whole width.
  const [focus, setFocus] = useState(false);
  // Full screen: the real browser full screen where it works, otherwise the call covers the page.
  const [full, setFull] = useState(false);
  const callRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === callRef.current && !!callRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Esc closes the cover-the-page full screen (the browser handles its own).
  useEffect(() => {
    if (!full || document.fullscreenElement) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  const toggleFull = async () => {
    if (full) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      setFull(false);
      return;
    }
    const el = callRef.current;
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Falls through to covering the page (e.g. iPhone Safari).
      }
    }
    setFull(true);
  };

  const leave = async () => {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    setFull(false);
    setRoom(null);
  };

  const callUrl = room ? `${room.url}?t=${encodeURIComponent(room.token)}` : "";

  // Opens the call in its own tab (good for a second screen) and leaves it here, so you aren't in it twice.
  const openInTab = () => {
    if (!callUrl) return;
    window.open(callUrl, "_blank", "noopener");
    void leave();
  };

  const toolButton =
    "flex min-h-11 items-center gap-2 rounded-xl border-2 border-video bg-card px-4 font-bold text-video hover:bg-video-soft";

  // Tapping a "video call started" alert opens /video?join=1, which joins straight away.
  const autoJoined = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("join") !== "1" || autoJoined.current) return;
    autoJoined.current = true;
    window.history.replaceState(null, "", "/video");
    void join();
  }, []);

  const join = async () => {
    setJoining(true);
    setError(null);
    try {
      const res = await fetch("/api/daily", { method: "POST" });
      const json = (await res.json()) as { url?: string; token?: string; error?: string };
      if (!res.ok || !json.url || !json.token) throw new Error(json.error ?? "Could not open the video room.");
      setRoom({ url: json.url, token: json.token });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the video room.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <>
      <PageTitle icon={Video} tone="video" title="Video Room" line="One room for the whole team. Notes on the side turn into tasks.">
        <ShareButton
          label="Share call link"
          title="Sage Mentors video call"
          text="Join our Sage Mentors video call:"
          url="/video?join=1"
          className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-video bg-card px-4 font-bold text-video hover:bg-video-soft"
        />
        {room && (
          <button
            onClick={leave}
            className="flex min-h-11 items-center gap-2 rounded-xl bg-video px-4 font-bold text-white hover:opacity-90"
          >
            <PhoneOff size={18} aria-hidden /> Leave call
          </button>
        )}
      </PageTitle>

      {room && (
        <div className="mb-3 flex flex-wrap gap-2">
          <button onClick={toggleFull} className={toolButton}>
            <Maximize2 size={18} aria-hidden /> Full screen
          </button>
          <button onClick={() => setFocus((f) => !f)} className={toolButton} aria-pressed={focus}>
            {focus ? <NotebookPen size={18} aria-hidden /> : <PanelRightClose size={18} aria-hidden />}
            {focus ? "Show notes" : "Hide notes"}
          </button>
          <button onClick={openInTab} className={toolButton}>
            <ExternalLink size={18} aria-hidden /> Open in new tab
          </button>
        </div>
      )}

      <div className={`grid gap-5 ${room && focus ? "" : "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"}`}>
        <div>
          {room ? (
            <div
              ref={callRef}
              className={
                full
                  ? "fixed inset-0 z-50 bg-ink"
                  : "relative h-[calc(100dvh-13rem)] min-h-[420px] w-full overflow-hidden rounded-2xl border border-line bg-ink"
              }
            >
              <iframe
                title="Team video call"
                src={callUrl}
                allow="camera *; microphone *; fullscreen *; display-capture *; autoplay *; clipboard-write *"
                className="h-full w-full"
              />
              {full && (
                <button
                  onClick={toggleFull}
                  className="absolute right-3 top-3 flex min-h-11 items-center gap-2 rounded-xl bg-black/60 px-4 font-bold text-white hover:bg-black/80"
                >
                  <Minimize2 size={18} aria-hidden /> Exit full screen
                </button>
              )}
            </div>
          ) : (
            <div className="calm-plain flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-video/40 bg-video-soft p-8 text-center">
              <span className="calm-hide mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-card text-video shadow-sm">
                <Video size={40} aria-hidden />
              </span>
              <h2 className="text-2xl font-bold">Ready when you are</h2>
              <p className="mt-2 max-w-[38ch] text-ink-soft">
                Everyone on the team joins the same room. Your browser will ask to use your camera and mic.
              </p>
              <button
                onClick={join}
                disabled={joining}
                className="mt-6 min-h-14 rounded-2xl bg-video px-8 text-lg font-bold text-white shadow-sm hover:opacity-90 disabled:opacity-60"
              >
                {joining ? "Opening the room…" : "Join the team room"}
              </button>
              {error && (
                <div className="mt-4 w-full max-w-md">
                  <ErrorNote>{error}</ErrorNote>
                </div>
              )}
            </div>
          )}
        </div>

        <div className={room && focus ? "hidden" : ""}>
          <MeetingNotes />
        </div>
      </div>
    </>
  );
}
