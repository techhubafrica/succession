import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mesh grid min-h-screen place-items-center px-4">
      <div className="text-center">
        <p className="kicker">404</p>
        <h1 className="display mt-3 text-6xl">This room is empty.</h1>
        <p className="mt-3 text-[var(--muted)]">The page is not on the map. The workspace still is.</p>
        <Link href="/" className="btn mt-6">Back to the door</Link>
      </div>
    </main>
  );
}
