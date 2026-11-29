"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, House, Leaf, LogOut, Sparkles, Users } from "lucide-react";
import { useFocusMode, useMe } from "@/components/providers";
import { useAI } from "@/components/ai/AIProvider";
import { Avatar } from "@/components/ui";

export function Header() {
  const me = useMe();
  const pathname = usePathname();
  const { focus, toggle } = useFocusMode();
  const ai = useAI();
  const inCos = pathname === "/cos" || pathname.startsWith("/cos/");

  return (
    <header className="calm-flat sticky top-0 z-40 border-b border-line bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 sm:gap-3 sm:px-6 sm:py-3">
        <Link
          href={inCos ? "/cos" : "/"}
          className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-line px-3 font-bold hover:border-ink"
        >
          <House size={20} aria-hidden />
          Home
        </Link>

        <span className="calm-hide hidden items-center gap-2 font-bold lg:flex">
          <Leaf size={20} className="text-tasks" aria-hidden />
          Sage Mentors
        </span>

        <div className="ml-auto flex items-center gap-2">
          {!inCos && (
            <button
              onClick={() => ai.open()}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-ai-soft px-3 font-bold text-ai hover:bg-ai hover:text-white"
            >
              <Sparkles size={18} aria-hidden />
              <span className="hidden sm:inline">Ask Sage</span>
              <span className="sr-only sm:hidden">Ask Sage AI</span>
            </button>
          )}

          <button
            role="switch"
            aria-checked={focus}
            onClick={toggle}
            className="flex min-h-11 items-center gap-2 rounded-xl px-2 font-bold hover:bg-paper"
            title="Focus mode hides extra colors and hints"
          >
            <span className="hidden sm:inline">Focus mode</span>
            <span className="sr-only sm:hidden">Focus mode</span>
            <span
              aria-hidden
              className={`relative inline-flex h-7 w-12 items-center rounded-full border-2 ${
                focus ? "border-ink bg-ink" : "border-line-strong bg-paper"
              }`}
            >
              <span
                className={`absolute h-5 w-5 rounded-full bg-card shadow ${focus ? "left-[22px]" : "left-0.5"}`}
              />
            </span>
          </button>

          <div className="flex items-center gap-1">
            <Avatar name={me.name} size="sm" />
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-ink-soft hover:bg-paper hover:text-ink"
              >
                <LogOut size={18} aria-hidden />
                <span className="hidden md:inline">Sign out</span>
                <span className="sr-only md:hidden">Sign out</span>
              </button>
            </form>
          </div>
        </div>

        {me.isChief && (
          <nav
            aria-label="Workspace"
            className="order-last flex w-full justify-center sm:order-none sm:mx-auto sm:w-auto"
          >
            <div className="inline-flex rounded-full border border-line bg-paper p-0.5 sm:border-2 sm:p-1">
              <Link
                href="/"
                aria-current={!inCos ? "page" : undefined}
                className={`relative flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-bold before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] sm:h-auto sm:min-h-10 sm:px-4 sm:text-base ${
                  !inCos ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
                }`}
              >
                <Users size={14} aria-hidden /> Team Space
              </Link>
              <Link
                href="/cos"
                aria-current={inCos ? "page" : undefined}
                className={`relative flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-bold before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] sm:h-auto sm:min-h-10 sm:px-4 sm:text-base ${
                  inCos ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
                }`}
              >
                <Briefcase size={14} aria-hidden /> Chief of Staff
              </Link>
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}
