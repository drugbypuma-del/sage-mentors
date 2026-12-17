import type { LucideIcon } from "lucide-react";
import { LoaderCircle, Users } from "lucide-react";
import { EVERYONE, MEMBER_AVATAR, type AssigneeChoice } from "@/lib/team";
import { TONES, type Tone } from "@/lib/tones";

export function PageTitle({
  icon: Icon,
  title,
  line,
  tone,
  children,
}: {
  icon: LucideIcon;
  title: string;
  line: string;
  tone: Tone;
  children?: React.ReactNode;
}) {
  const t = TONES[tone];
  return (
    <div className="mb-6">
      <div className="flex w-full items-center gap-4">
        <div className={`calm-plain flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${t.soft} ${t.ink}`}>
          <Icon size={28} aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-bold leading-tight">{title}</h1>
          <p className="readable text-ink-soft">{line}</p>
        </div>
      </div>
      {/* Actions get their own row so they never squeeze the title and subtitle. */}
      {children && <div className="mt-3 flex w-full flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Avatar({ name, size = "md" }: { name: AssigneeChoice | "Teammate"; size?: "sm" | "md" }) {
  const dims = size === "sm" ? "h-7 w-7 text-sm" : "h-10 w-10 text-base";
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${dims} ${MEMBER_AVATAR[name]}`}
    >
      {name === EVERYONE ? <Users size={size === "sm" ? 14 : 18} /> : name.charAt(0)}
    </span>
  );
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return (
    <p className="flex items-center gap-2 text-ink-soft" role="status">
      <LoaderCircle size={18} className="animate-spin" aria-hidden />
      {label}
    </p>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-video-soft px-4 py-3 font-bold text-video">
      {children}
    </p>
  );
}

export function Card({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <section className={`rounded-2xl border border-line bg-card p-5 shadow-sm calm-flat ${className}`}>{children}</section>;
}
