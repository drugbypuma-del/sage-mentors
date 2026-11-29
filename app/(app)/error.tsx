"use client";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="readable mx-auto mt-12 rounded-3xl border border-line bg-card p-8 text-center shadow-sm">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-ink-soft">It&apos;s not you. Try again, and if it keeps happening, tell Dario.</p>
      <button onClick={reset} className="mt-6 min-h-12 rounded-xl bg-ink px-6 font-bold text-paper">
        Try again
      </button>
    </div>
  );
}
