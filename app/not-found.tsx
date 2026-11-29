import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md rounded-3xl border border-line bg-card p-8 text-center shadow-sm">
        <h1 className="text-3xl font-bold">Page not found</h1>
        <p className="mt-3 text-ink-soft">This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
        <Link href="/" className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-ink px-6 font-bold text-paper">
          Go home
        </Link>
      </div>
    </main>
  );
}
