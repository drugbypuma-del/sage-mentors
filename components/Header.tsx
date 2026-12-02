"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, House, Leaf, LogOut, Sparkles, Users } from "lucide-react";
import { useFocusMode, useMe } from "@/components/providers";
import { useAI } from "@/components/ai/AIProvider";
import { Avatar } from "@/components/ui";
import { PushBell } from "@/components/PushBell";

// Visual pills stay small, but an invisible strip above and below keeps every tap target 44px tall.
const HIT = "relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']";

export function Header() {
  const me = useMe();
  const pathname = usePathname();
  const { focus, toggle } = useFocusMode();
  const ai = useAI();
  const inCos = pathname === "/cos" || pathname.startsWith("/cos/");

  const seg = (active: boolean) =>
    `${HIT} flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold sm:px-4 sm:text-sm ${
      active ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
    }`;

  return (
    <header className="calm-flat sticky top-0 z-40 border-b border-line bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-1.5 px-3 py-2 sm:gap-3 sm:px-6">
        {/* Left: Home */}
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={inCos ? "/cos" : "/"}
            className={`${HIT} flex h-8 items-center gap-1.5 rounded-xl border-2 border-line px-2.5 text-xs font-bold hover:border-ink sm:h-10 sm:px-3 sm:text-sm`}
          >
            <House size={16} aria-hidden />
            Home
          </Link>
          <span className="calm-hide hidden items-center gap-2 font-bold lg:flex">
            <Leaf size={20} className="text-tasks" aria-hidden />
            Sage Mentors
          </span>
        </div>

        {/* Center: workspace toggle */}
        <nav aria-label="Workspace" className="shrink-0">
          <div className="inline-flex rounded-full border border-line bg-paper p-0.5 sm:border-2 sm:p-1">
            <Link href="/" aria-current={!inCos ? "page" : undefined} className={seg(!inCos)}>
              <Users size={14} className="hidden sm:block" aria-hidden />
              <span className="sm:hidden">Team</span>
              <span className="hidden sm:inline">Team Space</span>
            </Link>
            <Link href="/cos" aria-current={inCos ? "page" : undefined} className={seg(inCos)}>
              <Briefcase size={14} className="hidden sm:block" aria-hidden />
              <span className="sm:hidden" aria-hidden>
                CoS
              </span>
              <span className="sr-only sm:not-sr-only">Chief of Staff</span>
            </Link>
          </div>
        </nav>

        {/* Right: Ask Sage (tablet and up), Focus, avatar, sign out */}
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
          {!inCos && (
            <button
              onClick={() => ai.open()}
              className="hidden min-h-11 items-center gap-2 rounded-xl bg-ai-soft px-3 font-bold text-ai hover:bg-ai hover:text-white sm:flex"
            >
              <Sparkles size={18} aria-hidden />
              Ask Sage
            </button>
          )}

          <button
            role="switch"
            aria-checked={focus}
            onClick={toggle}
            className="flex min-h-11 items-center gap-2 rounded-xl px-1 font-bold hover:bg-paper sm:px-2"
            title="Focus mode hides extra colors and hints"
          >
            <span className="hidden md:inline">Focus mode</span>
            <span className="sr-only md:hidden">Focus mode</span>
            <span
              aria-hidden
              className={`relative inline-flex h-6 w-10 items-center rounded-full border-2 sm:h-7 sm:w-12 ${
                focus ? "border-ink bg-ink" : "border-line-strong bg-paper"
              }`}
            >
              <span
                className={`absolute h-4 w-4 rounded-full bg-card shadow sm:h-5 sm:w-5 ${
                  focus ? "left-[18px] sm:left-[22px]" : "left-0.5"
                }`}
              />
            </span>
          </button>

          <PushBell />
          <Avatar name={me.name} size="sm" />
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="flex min-h-11 min-w-10 items-center justify-center gap-1.5 rounded-xl px-1.5 text-ink-soft hover:bg-paper hover:text-ink sm:px-2"
            >
              <LogOut size={18} aria-hidden />
              <span className="hidden md:inline">Sign out</span>
              <span className="sr-only md:hidden">Sign out</span>
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
