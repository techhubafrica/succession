"use client";

import type { ReactNode } from "react";
import { PublicShell } from "@/components/marketing/chrome";

export function Article({ kicker, title, children }: { kicker: string; title: string; children: ReactNode }) {
  return (
    <PublicShell>
      <main className="mx-auto max-w-3xl px-4 py-20">
        <p className="kicker">{kicker}</p>
        <h1 className="display mt-3 text-5xl sm:text-6xl">{title}</h1>
        <div className="article mt-8 space-y-4">{children}</div>
      </main>
    </PublicShell>
  );
}
