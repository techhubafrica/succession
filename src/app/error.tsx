"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-8 text-center shadow-lg">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-500/15 text-amber-600">
          <AlertTriangle size={24} />
        </div>
        <h1 className="mt-4 text-xl font-bold tracking-tight">Something went wrong</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          We encountered an unexpected error loading this view. Your saved data is safe.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button type="button" className="btn" onClick={() => reset()}>
            <RefreshCw size={15} /> Try again
          </button>
          <Link href="/app" className="btn ghost">
            Return to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

