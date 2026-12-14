"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { PublicShell } from "@/components/marketing/chrome";

export function Article({
  kicker,
  title,
  summary,
  children,
}: {
  kicker: string;
  title: string;
  summary?: string;
  children: ReactNode;
}) {
  return (
    <PublicShell>
      <main className="relative overflow-hidden pb-24 pt-12 lg:pt-16">
        <div className="grid-fade pointer-events-none absolute inset-0 opacity-60" />
        <div className="orb pointer-events-none absolute -left-24 -top-12 opacity-45" />

        <div className="pub-wrap relative">
          <div className="w-full">
            <p className="pub-pill hero-in">
              <ShieldCheck size={13} /> {kicker}
            </p>
            <h1 className="display hero-in delay-1 mt-5 text-5xl sm:text-6xl">{title}</h1>
            {summary && (
              <p className="hero-in delay-2 mt-4 text-base leading-relaxed text-[var(--muted)] sm:text-lg">
                {summary}
              </p>
            )}

            <div className="pub-card hero-in delay-3 mt-10 p-7 sm:p-10">
              <div className="article space-y-5 text-base leading-relaxed text-[var(--ink)]">{children}</div>

              <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--line)] pt-6 text-sm">
                <span className="text-[var(--muted)]">Questions about compliance or governance?</span>
                <div className="flex flex-wrap gap-3">
                  <Link href="/security" className="btn ghost slim">Security Posture</Link>
                  <Link href="/contact" className="btn slim">Contact team <ArrowRight size={14} /></Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </PublicShell>
  );
}
