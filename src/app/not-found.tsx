import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function NotFound() {
  return (
    <main className="mesh relative grid min-h-screen place-items-center overflow-hidden px-6 py-16">
      <div className="grid-fade pointer-events-none absolute inset-0 opacity-65" />
      <div className="pub-card relative z-10 max-w-lg p-10 text-center">
        <p className="pub-pill mx-auto">404 · Page Not Found</p>
        <h1 className="display mt-6 text-5xl sm:text-6xl">This room is empty.</h1>
        <p className="mt-4 text-sm leading-relaxed text-[var(--muted)] sm:text-base">
          The page you requested is not on the map, but your workspace and sector packs are right here.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className="btn">
            Back to home <ArrowRight size={15} />
          </Link>
          <Link href="/login" className="btn ghost">
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
