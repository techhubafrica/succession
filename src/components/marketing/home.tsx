"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { DashboardPreview } from "@/components/marketing/preview";
import { Reveal } from "@/components/marketing/reveal";
import { useCopy } from "@/components/marketing/chrome";
import { getPack, listPacks } from "@/lib/packs";
import { SECTORS, SECTOR_GROUPS, searchSectors } from "@/lib/sectors";

const FLAGSHIPS = ["banking", "schools", "universities", "healthcare", "corporate", "agriculture"];

function Count({ to, suffix = "" }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!inView) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 900);
      setValue(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, to]);
  return <span ref={ref}>{value.toLocaleString()}{suffix}</span>;
}

export function Home() {
  const { t } = useCopy();
  const [slug, setSlug] = useState("banking");
  const [held, setHeld] = useState(false);
  const [query, setQuery] = useState("");
  const [annual, setAnnual] = useState(true);
  const [people, setPeople] = useState(240);
  const [turnover, setTurnover] = useState(18);
  const [brand, setBrand] = useState("#D76909");
  const [faq, setFaq] = useState<number | null>(0);
  const [approved, setApproved] = useState(false);

  useEffect(() => {
    if (held) return;
    const timer = window.setInterval(() => {
      setSlug((current) => FLAGSHIPS[(FLAGSHIPS.indexOf(current) + 1) % FLAGSHIPS.length]);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [held]);

  const results = useMemo(() => (query ? searchSectors(query) : SECTORS.filter((sector) => FLAGSHIPS.includes(sector.slug) || sector.slug === "other")), [query]);
  const savings = Math.round(people * (turnover / 100) * 0.35 * 8500);
  const pack = getPack(slug);

  return (
    <main>
      <section className="relative overflow-hidden px-4 pb-16 pt-10">
        <div className="grid-fade pointer-events-none absolute inset-0" />
        <div className="orb pointer-events-none absolute -left-10 top-0" />
        <div className="orb gold pointer-events-none absolute" />
        <div className="relative mx-auto grid w-full items-center gap-12 lg:grid-cols-[1.05fr_.95fr]">
          <div>
            <p className="hero-in inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
              <span className="live-dot" /> {t("hero.kicker")}
            </p>
            <h1 className="display hero-in delay-1 mt-5 text-5xl sm:text-7xl">{t("hero.title")}</h1>
            <p className="hero-in delay-2 mt-6 max-w-xl text-lg leading-relaxed text-[var(--muted)]">{t("hero.sub")}</p>
            <div className="hero-in delay-3 mt-8 flex flex-wrap gap-3">
              <Link className="btn" href="/register">{t("nav.trial")} <ArrowRight size={16} /></Link>
              <a className="btn ghost" href="#morph">{t("hero.watch")}</a>
            </div>
            <div className="hero-in delay-4 mt-10 grid max-w-lg grid-cols-3 gap-3">
              {[[6, "", t("hero.statPacks")], [21, "", t("hero.statSectors")], [100, "%", t("hero.statHuman")]].map(([n, suffix, label]) => (
                <div key={String(label)} className="rounded-2xl border border-[var(--line)] bg-white p-3 shadow-sm">
                  <p className="display text-3xl text-[var(--primary)]"><Count to={Number(n)} suffix={String(suffix)} /></p>
                  <p className="mt-1 text-xs text-[var(--muted)]">{label}</p>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="hero-frame float-y">
              <ThemeScope slug="banking" mode="light" brand={{ primary: "#D76909", accent: "#1F8A4C" }}>
                <DashboardPreview slug="banking" />
              </ThemeScope>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="chip float-y text-xs" style={{ background: "var(--mint, #c4f2de)" }}>9-box · ready now</span>
              <span className="chip float-y-late text-xs">AI draft · a human approves</span>
            </div>
          </div>
        </div>
      </section>

      <section className="marquee-wrap border-y border-[var(--line)] py-4">
        <div className="marquee text-sm uppercase tracking-[0.22em] text-[var(--muted)]">
          {Array.from({ length: 2 }).map((_, loop) => (
            <div key={loop} className="flex gap-10">
              {["GDPR", "Ghana Act 843", "SOC 2 ready", "ISO 27001 ready", "HIPAA-ready controls", "Human in the loop"].map((item) => <span key={`${loop}-${item}`}>{item}</span>)}
            </div>
          ))}
        </div>
      </section>

      <section id="morph" className="mx-auto w-full px-6 lg:px-12 py-24">
        <Reveal>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="kicker">{t("home.morphKicker")}</p>
              <h2 className="display mt-2 text-4xl sm:text-6xl">{t("home.morphTitle")}</h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-[var(--muted)]">{t("home.morphBody")}</p>
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            {FLAGSHIPS.map((item) => (
              <button key={item} className="chip cursor-pointer" style={{ background: slug === item ? "var(--primary)" : undefined, color: slug === item ? "#fff" : undefined }} onClick={() => { setHeld(true); setSlug(item); }}>
                {getPack(item).codename}
              </button>
            ))}
          </div>
          <ThemeScope slug={slug} mode="light" brand={{ primary: slug === "banking" ? brand : "#D76909", accent: "#1F8A4C" }}>
            <div className="rounded-[var(--radius)] p-4 sm:p-6" style={{ background: "color-mix(in oklab, var(--bg) 80%, transparent)" }}>
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[var(--muted)]">{pack.family} family</p>
                  <p className="display text-3xl">{pack.name}</p>
                </div>
                <span className="live-dot" aria-hidden />
              </div>
              <DashboardPreview slug={slug} />
              <p className="mt-4 text-sm text-[var(--muted)]">{pack.handoff.default}</p>
            </div>
          </ThemeScope>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <label htmlFor="brand-gold">Brand it yours</label>
            <input id="brand-gold" type="color" value={brand} aria-label="Preview brand colour" onChange={(event) => { setHeld(true); setSlug("banking"); setBrand(event.target.value); }} />
            <span className="text-[var(--muted)]">The banking preview takes your colour immediately.</span>
          </div>
        </Reveal>
      </section>

      <section className="mx-auto grid w-full gap-6 px-4 py-6 md:grid-cols-2">
        <Reveal>
          <article className="glass lift h-full p-6">
            <p className="kicker">Before</p>
            <h3 className="display mt-3 text-4xl">A key leader leaves on a Friday.</h3>
            <ul className="mt-4 space-y-2 text-[var(--muted)]">
              <li>The drawer, the class, the ward or the crew has no named cover.</li>
              <li>Performance reviews punish the person who was on protected leave.</li>
              <li>The board asks for a successor and the answer is a spreadsheet.</li>
            </ul>
          </article>
        </Reveal>
        <Reveal delay={0.08}>
          <article className="glass lift h-full p-6" style={{ background: "color-mix(in oklab, var(--primary) 16%, var(--surface))" }}>
            <p className="kicker">With Aegis</p>
            <h3 className="display mt-3 text-4xl">The chair already has a story.</h3>
            <ul className="mt-4 space-y-3">
              {["Readiness, cover and the approval chain are visible before the absence.", "Protected leave pauses the evaluation clock.", "AutoPilot drafts. A person approves. The audit chain remembers both."].map((line) => (
                <li key={line} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-[var(--primary)]" />{line}</li>
              ))}
            </ul>
          </article>
        </Reveal>
      </section>

      <section className="mx-auto w-full px-6 lg:px-12 py-20">
        <Reveal>
          <p className="kicker">The work</p>
          <h2 className="display mt-2 text-4xl sm:text-6xl">Five rooms. One operating picture.</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-6">
            {[
              ["Succession", "9-box, pipelines and the empty chair in Kumasi.", "md:col-span-3"],
              ["Performance", "Goals cascade. Weights, RAG, and a review that moves stage by stage.", "md:col-span-3"],
              ["Leave", "A pizza tracker, a nudge, and a chain that cannot skip the human.", "md:col-span-2"],
              ["Organisation", "Zoom from group to teller. Merge a section and see who moves.", "md:col-span-2"],
              ["AutoPilot", "Coverage at 86%. Nothing is decided until someone says so.", "md:col-span-2"],
            ].map(([title, body, span]) => (
              <article key={title} className={`glass lift p-5 ${span}`}>
                <h3 className="display text-3xl">{title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{body}</p>
              </article>
            ))}
          </div>
        </Reveal>
      </section>

      <section className="mx-auto w-full px-6 lg:px-12 py-8">
        <Reveal>
          <div className="glass grid gap-6 p-6 md:grid-cols-[1fr_.8fr] md:p-8">
            <div>
              <p className="kicker">AutoPilot</p>
              <h2 className="display mt-2 text-4xl">It drafts. You decide.</h2>
              <p className="mt-3 text-[var(--muted)]">A coverage suggestion for a teller. Confidence, reasons, sources. The decline button does not exist for the machine.</p>
              <div className="mt-5 rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] p-4">
                <p className="font-semibold">Cover for Abena Owusu · 14–18 Dec</p>
                <p className="mt-1 text-sm text-[var(--muted)]">Nana Adjei · 86% · same team, credentials current, not already off.</p>
                <button className="btn mt-4" type="button" onClick={() => setApproved(true)}>{approved ? "Approved by a person" : "Human approves"}</button>
              </div>
            </div>
            <ol className="space-y-4 text-sm">
              {["Sign up and choose a sector", "The pack dresses the workspace", "Import people", "Run with a person on the loop"].map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span className="display text-3xl text-[var(--primary)]">0{index + 1}</span>
                  <span className="pt-2">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </Reveal>
      </section>

      <section className="mx-auto w-full px-6 lg:px-12 py-16">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="display text-4xl sm:text-6xl">Every working sector.</h2>
            <input className="field max-w-xs" placeholder="bank, mine, church, airline…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search sectors" />
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {results.slice(0, 8).map((sector) => (
              <Link key={sector.slug} href={`/industries/${sector.slug}`} className="glass lift block p-4">
                <p className="text-xs text-[var(--muted)]">{sector.group}</p>
                <p className="mt-1 font-semibold">{sector.name}</p>
                <p className="mt-2 text-sm text-[var(--muted)]">{sector.blurb}</p>
              </Link>
            ))}
          </div>
          <p className="mt-4 text-sm text-[var(--muted)]">{SECTOR_GROUPS.length} groups in the taxonomy. Flagship packs are bespoke. Everyone else inherits a family.</p>
        </Reveal>
      </section>

      <section className="mx-auto grid w-full gap-8 px-4 py-10 lg:grid-cols-2">
        <Reveal>
          <p className="kicker">Impact</p>
          <h2 className="display mt-2 text-5xl sm:text-6xl"><Count to={savings} /></h2>
          <p className="mt-2 text-[var(--muted)]">Estimated annual leakage if a third of regretted attrition is a failed handover, at a blended replacement cost.</p>
          <label className="field-label mt-6">People · {people}
            <input type="range" min={40} max={2000} value={people} onChange={(event) => setPeople(Number(event.target.value))} />
          </label>
          <label className="field-label mt-4">Turnover · {turnover}%
            <input type="range" min={4} max={40} value={turnover} onChange={(event) => setTurnover(Number(event.target.value))} />
          </label>
        </Reveal>
        <Reveal delay={0.08}>
          <div className="glass lift h-full p-6">
            <p className="kicker">Security</p>
            <h3 className="display mt-2 text-4xl">The record does not forget.</h3>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">Scoped roles, an append-only hash-chained audit, lockout after repeated sign-in failures, and a rule the model cannot break: never auto-decline leave, never decide promotion or discipline.</p>
            <Link href="/security" className="btn ghost mt-5">Read the posture</Link>
          </div>
        </Reveal>
      </section>

      <section className="mx-auto w-full px-6 lg:px-12 py-12">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <button type="button" className="chip cursor-pointer" onClick={() => setAnnual(true)} style={{ background: annual ? "var(--primary)" : undefined, color: annual ? "#081018" : undefined }}>Annual</button>
            <button type="button" className="chip cursor-pointer" onClick={() => setAnnual(false)} style={{ background: !annual ? "var(--primary)" : undefined, color: !annual ? "#081018" : undefined }}>Monthly</button>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ["Trial", annual ? "0" : "0", "Sample workspace, one institution, English and French.", false],
              ["Growth", annual ? "18" : "22", "Brand studio, workflow builder, succession and leave.", true],
              ["Enterprise", "Talk", "SSO, residency options, custom domain, audit export.", false],
            ].map(([name, price, body, featured]) => (
              <article key={String(name)} className="glass lift p-5" style={featured ? { outline: "1px solid var(--primary)", background: "color-mix(in oklab, var(--primary) 10%, var(--surface))" } : undefined}>
                <p className="text-sm text-[var(--muted)]">{name}</p>
                <p className="display mt-2 text-5xl">{price === "Talk" ? "Let’s talk" : `$${price}`}</p>
                <p className="mt-3 text-sm text-[var(--muted)]">{body}</p>
              </article>
            ))}
          </div>
        </Reveal>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-10">
        {[
          ["Does the AI approve leave?", "It may suggest cover and, when you allow it, prepare a routine approval for a person to confirm. It never declines leave and never decides promotion, discipline or termination."],
          ["Are we stuck with six industries?", "No. The six flagship packs are the first tailored looks. Every other sector starts from a family pack, and you can rename every term."],
          ["Where do the leave numbers come from?", "The sample bank uses the same entitlements as the performance system we modelled: 21 annual, 14 sick, 5 casual, 90 maternity, with weekend exclusion, notice and a supervisor-then-HR chain."],
          ["Can a school and a hospital share one tenant?", "Yes. A unit can carry its own pack later. The schema already allows an override on the org unit."],
        ].map(([question, answer], index) => (
          <div key={question} className="faq-item" >
            <button type="button" className="block w-full text-left" onClick={() => setFaq(faq === index ? null : index)} aria-expanded={faq === index}>
              <span className="font-semibold">{question}</span>
            </button>
            <AnimatePresence initial={false}>
              {faq === index && (
                <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden text-sm leading-relaxed text-[var(--muted)]">
                  <span className="mt-2 block pb-1">{answer}</span>
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        ))}
      </section>

      <section className="px-4 py-16">
        <Reveal>
          <div className="mx-auto w-full rounded-[calc(var(--radius)*1.4)] px-6 py-16 text-center" style={{ background: "linear-gradient(120deg, color-mix(in oklab, var(--primary) 30%, var(--bg)), color-mix(in oklab, var(--accent) 28%, var(--bg)))" }}>
            <h2 className="display text-5xl sm:text-7xl">Put a name next to every critical chair.</h2>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link className="btn" href="/register">Start free trial</Link>
              <Link className="btn ghost" href="/login">Enter the sample bank</Link>
            </div>
            <p className="mt-6 text-xs text-[var(--muted)]">{listPacks().length} packs ship in this build, including Generic.</p>
          </div>
        </Reveal>
      </section>
    </main>
  );
}
