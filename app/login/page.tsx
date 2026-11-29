import type { Metadata } from "next";
import { Leaf } from "lucide-react";
import { GoogleButton } from "./GoogleButton";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  missing_code: "Google did not finish signing you in. Please try again.",
  sign_in_failed: "Sign-in did not work. Please try again.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const message = error ? (ERRORS[error] ?? "Something went wrong. Please try again.") : null;

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-line bg-card p-8 text-center shadow-sm sm:p-10">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-tasks-soft text-tasks">
          <Leaf size={34} aria-hidden />
        </div>
        <h1 className="text-3xl font-bold">Welcome to Sage Mentors</h1>
        <p className="mx-auto mt-3 max-w-[32ch] text-lg text-ink-soft">
          Our team workspace. Sign in with your Google account to get started.
        </p>

        {message && (
          <p role="alert" className="mt-6 rounded-xl bg-video-soft px-4 py-3 font-bold text-video">
            {message}
          </p>
        )}

        <div className="mt-8">
          <GoogleButton />
        </div>

        <p className="mt-6 text-sm text-ink-soft">Only our 4 team members can sign in.</p>
      </div>
    </main>
  );
}
