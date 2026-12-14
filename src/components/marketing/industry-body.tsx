"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Layers, ShieldCheck, Sparkles } from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { DashboardPreview } from "@/components/marketing/preview";
import { Reveal } from "@/components/marketing/reveal";
import { getPack } from "@/lib/packs";
import type { Sector } from "@/lib/types";

export function IndustryBody({ sector }: { sector: Sector }) {
  const pack = getPack(sector.packSlug);

  return (
    <ThemeScope slug={pack.slug} className="overflow-x-clip">
      <section className="relative overflow-hidden pb-16 pt-12 lg:pb-24 lg:pt-16">
        <div className="grid-fade pointer-events-none absolute inset-0 opacity-70" />
        <div className="orb pointer-events-none absolute -left-20 -top-10 opacity-60" />
        <div className="orb gold pointer-events-none absolute opacity-55" />

        <div className="pub-wrap relative">
          <div className="max-w-3xl">
            <p className="pub-pill hero-in">
              <Layers size={13} /> {sector.group} · {pack.codename} Pack
            </p>
            <h1 className="display hero-in delay-1 mt-5 text-5xl sm:text-6xl lg:text-7xl">{sector.name}</h1>
            <p className="hero-in delay-2 mt-5 max-w-2xl text-base leading-relaxed text-[var(--muted)] sm:text-lg">
              {sector.blurb}
            </p>
            <div className="hero-in delay-3 mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register" className="btn px-6 py-3.5 text-sm sm:text-base">
                Start a trial in {sector.name} <ArrowRight size={16} />
              </Link>
              <Link href="/book" className="btn ghost px-6 py-3.5 text-sm sm:text-base">
                Book a sector walkthrough
              </Link>
            </div>
          </div>

          <div className="mt-12 grid items-start gap-8 lg:grid-cols-[0.88fr_1.12fr] lg:gap-10">
            <div className="space-y-4">
              <p className="kicker">Operational realities solved</p>
              {sector.pains.map((pain, idx) => (
                <div key={pain} className="pub-card flex items-start gap-4 p-5">
                  <span className="display grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-sm font-bold text-[var(--primary)]">
                    0{idx + 1}
                  </span>
                  <p className="text-sm leading-relaxed text-[var(--ink)]">{pain}</p>
                </div>
              ))}

              <div className="pub-card p-5">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary)]">Built-in Career Ladder</p>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
                  {pack.careerLadder.map((rung, idx) => (
                    <span key={rung} className="inline-flex items-center gap-2">
                      <span className="rounded-lg border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_70%,var(--surface))] px-2.5 py-1">
                        {rung}
                      </span>
                      {idx < pack.careerLadder.length - 1 && <span className="text-[var(--muted)]">→</span>}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-5">
              <div className="hero-frame">
                <DashboardPreview slug={pack.slug} />
              </div>

              <div className="pub-card grid gap-4 p-6 sm:grid-cols-2">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                    <Sparkles size={13} /> Handover Prompt
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{pack.handoff.default}</p>
                </div>
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent)]">
                    <ShieldCheck size={13} /> Pack Capabilities
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs font-medium text-[var(--ink)]">
                    <li className="flex items-center gap-1.5"><CheckCircle2 size={13} className="text-[var(--accent)]" /> Custom logo, colours & sidebar branding</li>
                    <li className="flex items-center gap-1.5"><CheckCircle2 size={13} className="text-[var(--accent)]" /> Verified personal portal links per staff</li>
                    <li className="flex items-center gap-1.5"><CheckCircle2 size={13} className="text-[var(--accent)]" /> CSV, Excel & JSON governance exports</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="pb-20 pt-4">
        <div className="pub-wrap">
          <Reveal>
            <div className="pub-cta-panel px-6 py-14 text-center sm:px-12">
              <div className="relative z-10 mx-auto max-w-2xl">
                <h2 className="display text-4xl text-white sm:text-5xl">
                  Ready to deploy {sector.name} continuity?
                </h2>
                <p className="mx-auto mt-4 max-w-xl text-sm text-white/80 sm:text-base">
                  Create your institution&apos;s branded workspace with {pack.codename} terminology pre-configured and customize every colour, word, and workflow anytime.
                </p>
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  <Link href="/register" className="btn px-6 py-3.5">
                    Start free trial <ArrowRight size={16} />
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center rounded-full border border-white/30 bg-white/10 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-white/20"
                  >
                    Enter sample workspace
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </ThemeScope>
  );
}
