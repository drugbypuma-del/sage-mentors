import type { Metadata } from "next";
import { Lock } from "lucide-react";

export const metadata: Metadata = { title: "Invite-Only Team Workspace" };

export default function InviteOnlyPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-line bg-card p-8 text-center shadow-sm sm:p-10">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-files-soft text-files">
          <Lock size={32} aria-hidden />
        </div>
        <h1 className="text-3xl font-bold">Invite-Only Team Workspace</h1>
        <p className="mx-auto mt-4 max-w-[34ch] text-lg text-ink-soft">
          This space is just for the 4 people on the Sage Mentors team. The Google account you used is not on our list.
        </p>
        <p className="mx-auto mt-3 max-w-[34ch] text-ink-soft">
          On the team? Sign in again with the Gmail address you gave Dario.
        </p>
        <form action="/auth/signout" method="post" className="mt-8">
          <button
            type="submit"
            className="min-h-14 w-full rounded-2xl bg-ink px-6 text-lg font-bold text-paper hover:opacity-90"
          >
            Try a different Google account
          </button>
        </form>
      </div>
    </main>
  );
}
