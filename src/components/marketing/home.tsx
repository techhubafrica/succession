"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  Check,
  Clock,
  CreditCard,
  Globe2,
  GraduationCap,
  HeartPulse,
  Landmark,
  Layers,
  Lock,
  Network,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Sprout,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { usePublicSiteInfo } from "@/components/marketing/chrome";
import { getPack } from "@/lib/packs";
import {
  ALL_PLAN_ENTITLEMENTS,
  DEFAULT_FX_SETTINGS,
  DEFAULT_SUBSCRIPTION_PLANS,
  convertCurrencyAmount,
  formatMoney,
  type PaymentProvider,
  type PublicBillingSummary,
} from "@/lib/payment-types";

const HERO_SLIDES = [
  {
    src: "https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1920&q=80",
    alt: "Diverse professional team collaborating together",
  },
  {
    src: "https://images.unsplash.com/photo-1573164713988-8665fc963095?auto=format&fit=crop&w=1920&q=80",
    alt: "Modern African tech workspace collaboration",
  },
  {
    src: "https://images.unsplash.com/photo-1556761175-5973dc0f32e7?auto=format&fit=crop&w=1920&q=80",
    alt: "Executive leadership and boardroom meeting",
  },
] as const;

const MORPH_SECTORS = [
  {
    slug: "banking",
    sectorSlug: "banking",
    title: "Finance & Insurance",
    subtitle: "Branches, tellers, and a licence to lose if a key manager walks.",
    orgTitle: "Meridian Commercial Bank",
    family: "Banking & regulated finance pack",
    badge: "B",
    badgeBg: "bg-[#D76909]",
    accentText: "text-amber-400",
    pillClass: "bg-amber-500/20 text-amber-300 border-amber-500/30",
    promptBoxClass: "bg-amber-900/20 border-amber-500/30",
    promptLabelClass: "text-amber-300",
    icon: Landmark,
    livePack: "Retail Branch",
    leaveStat: "14.5d",
    leaveSub: "78% left",
    pillarStat: "4.4",
    pillarSub: "+0.3 Q4",
    chairStat: "3",
    chairSub: "Ready now",
    handoverPrompt: "Who holds branch vault dual-custody and credit sign-off while you are away?",
  },
  {
    slug: "universities",
    sectorSlug: "universities",
    title: "Education (Universities)",
    subtitle: "Chairs, grants and sabbaticals on different clocks.",
    orgTitle: "The Scholar's Quadrangle",
    family: "Academic Portfolio • Education family pack",
    badge: "U",
    badgeBg: "bg-emerald-600",
    accentText: "text-emerald-400",
    pillClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    promptBoxClass: "bg-emerald-900/20 border-emerald-500/30",
    promptLabelClass: "text-emerald-300",
    icon: GraduationCap,
    livePack: "Faculty",
    leaveStat: "12.4d",
    leaveSub: "74% left",
    pillarStat: "4.2",
    pillarSub: "+0.4 Q4",
    chairStat: "2",
    chairSub: "Ready now",
    handoverPrompt: "Who covers your teaching load, thesis supervision, and open research grants?",
  },
  {
    slug: "healthcare",
    sectorSlug: "hospitals",
    title: "Healthcare & Hospitals",
    subtitle: "Wards, shifts, and clinical continuity that can never go dark.",
    orgTitle: "Korle Metro Medical Centre",
    family: "Clinical Operations • Healthcare family pack",
    badge: "H",
    badgeBg: "bg-teal-600",
    accentText: "text-teal-300",
    pillClass: "bg-teal-500/20 text-teal-300 border-teal-500/30",
    promptBoxClass: "bg-teal-900/20 border-teal-500/30",
    promptLabelClass: "text-teal-300",
    icon: HeartPulse,
    livePack: "Clinical Ward",
    leaveStat: "11.0d",
    leaveSub: "68% left",
    pillarStat: "4.6",
    pillarSub: "+0.5 Q4",
    chairStat: "4",
    chairSub: "Ready now",
    handoverPrompt: "Which credentialed registrar takes on-call theatre rota and ward handover?",
  },
  {
    slug: "corporate",
    sectorSlug: "software",
    title: "Corporate & Multi-Site Groups",
    subtitle: "Divisions, regional directors, and executive bench visibility.",
    orgTitle: "Volta Holdings Group",
    family: "Enterprise Group • Corporate family pack",
    badge: "C",
    badgeBg: "bg-emerald-700",
    accentText: "text-emerald-300",
    pillClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    promptBoxClass: "bg-emerald-900/20 border-emerald-500/30",
    promptLabelClass: "text-emerald-300",
    icon: Building2,
    livePack: "Division HQ",
    leaveStat: "16.0d",
    leaveSub: "82% left",
    pillarStat: "4.3",
    pillarSub: "+0.2 Q4",
    chairStat: "3",
    chairSub: "Ready now",
    handoverPrompt: "Who carries board pack sign-off and regional P&L reviews during your absence?",
  },
  {
    slug: "agriculture",
    sectorSlug: "farms",
    title: "Agribusiness & Field Operations",
    subtitle: "Estates, harvest cycles, and district supervisors on the move.",
    orgTitle: "Savannah Agro Estates",
    family: "Field & Supply • Agriculture family pack",
    badge: "A",
    badgeBg: "bg-lime-600",
    accentText: "text-lime-300",
    pillClass: "bg-lime-500/20 text-lime-300 border-lime-500/30",
    promptBoxClass: "bg-lime-900/20 border-lime-500/30",
    promptLabelClass: "text-lime-300",
    icon: Sprout,
    livePack: "Estate Zone",
    leaveStat: "13.2d",
    leaveSub: "76% left",
    pillarStat: "4.5",
    pillarSub: "+0.6 Q4",
    chairStat: "2",
    chairSub: "Ready now",
    handoverPrompt: "Who leads district depot dispatch and grower cooperative inspections?",
  },
] as const;

const HOME_GATEWAY_META: Record<PaymentProvider, { label: string; foreign: boolean }> = {
  rushpay: { label: "RushPay", foreign: false },
  paystack: { label: "Paystack", foreign: false },
  stripe: { label: "Stripe", foreign: true },
  paypal: { label: "PayPal", foreign: true },
  flutterwave: { label: "Flutterwave", foreign: true },
};

const HOME_PROVIDER_ORDER: PaymentProvider[] = ["paystack", "rushpay", "stripe", "paypal", "flutterwave"];

const TRUST_BADGES = [
  { label: "GDPR Ready", color: "text-[#0E7A40]" },
  { label: "Ghana Act 843", color: "text-[#D76909]" },
  { label: "SOC 2 Controls", color: "text-[#11924D]" },
  { label: "ISO 27001 Aligned", color: "text-[#EA9121]" },
  { label: "Hash-Chained Audit", color: "text-[#0E7A40]" },
] as const;

const LAUNCH_STEPS = [
  {
    num: "01",
    title: "Choose your sector",
    body: "Pick from 21 working sectors or configure a bespoke institution profile with your exact hierarchy.",
    accent: false,
  },
  {
    num: "02",
    title: "Brand Studio",
    body: "Upload your logo, pick your colours, and tailor every role, portal link, and workflow term.",
    accent: false,
  },
  {
    num: "03",
    title: "Invite your team",
    body: "Every executive, auditor, and employee gets a verified private portal URL with optional MFA.",
    accent: false,
  },
  {
    num: "04",
    title: "Humans on the loop",
    body: "Every approval, handover, and readiness change is signed cleanly in the immutable audit chain.",
    accent: true,
  },
] as const;

export function Home() {
  const { content } = usePublicSiteInfo();
  const [heroSlide, setHeroSlide] = useState(0);
  const [heroSlideResetKey, setHeroSlideResetKey] = useState(0);
  const [morphIndex, setMorphIndex] = useState(1);
  const [morphPaused, setMorphPaused] = useState(false);
  const [annual, setAnnual] = useState(false);

  // Live subscription plans, Platform Admin display currency & enabled payment gateways
  const [billing, setBilling] = useState<PublicBillingSummary>({
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    showPlansOnPublicSite: true,
    fx: DEFAULT_FX_SETTINGS,
    providers: {
      rushpay: { enabled: false, ready: false, mode: "sandbox", currency: "GHS" },
      paystack: { enabled: false, ready: false, mode: "test", currency: "GHS" },
      stripe: { enabled: false, ready: false, mode: "test", currency: "USD" },
      paypal: { enabled: false, ready: false, mode: "sandbox", currency: "USD" },
      flutterwave: { enabled: false, ready: false, mode: "test", currency: "USD" },
    },
  });

  useEffect(() => {
    let active = true;
    fetch("/api/payments/public", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.ok) return;
        const fx = data.fx ?? DEFAULT_FX_SETTINGS;
        const providers: PublicBillingSummary["providers"] = {
          rushpay: data.providers?.rushpay ?? { enabled: false, ready: false, mode: "sandbox", currency: "GHS" },
          paystack: data.providers?.paystack ?? { enabled: false, ready: false, mode: "test", currency: "GHS" },
          stripe: data.providers?.stripe ?? { enabled: false, ready: false, mode: "test", currency: "USD" },
          paypal: data.providers?.paypal ?? { enabled: false, ready: false, mode: "sandbox", currency: "USD" },
          flutterwave: data.providers?.flutterwave ?? { enabled: false, ready: false, mode: "test", currency: "USD" },
        };
        setBilling({
          plans: Array.isArray(data.plans) ? data.plans : [],
          showPlansOnPublicSite: data.showPlansOnPublicSite !== false,
          fx,
          providers,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Auto-advance hero image slider every 5 seconds; resets whenever a user clicks a dot
  useEffect(() => {
    const timer = window.setInterval(() => {
      setHeroSlide((current) => (current + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [heroSlideResetKey]);

  // Smoothly cycle Live Industry Morph preview unless visitor clicked a specific sector
  useEffect(() => {
    if (morphPaused) return;
    const timer = window.setInterval(() => {
      setMorphIndex((current) => (current + 1) % MORPH_SECTORS.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [morphPaused]);

  function selectHeroSlide(index: number) {
    setHeroSlide(index);
    setHeroSlideResetKey((k) => k + 1);
  }

  const activeMorph = MORPH_SECTORS[morphIndex];
  const activePack = getPack(activeMorph.slug);
  const readyProviders = HOME_PROVIDER_ORDER.filter((p) => billing.providers[p]?.ready);
  const hasLiveGateway = readyProviders.length > 0;
  const activeCurrency = billing.fx.displayCurrency;

  return (
    <main className="overflow-x-clip">
      {/* ==================== 1. FULL-BLEED CINEMATIC TECHHUB AFRICA HERO SLIDER ==================== */}
      <section className="relative min-h-[680px] overflow-hidden bg-[#062C18] text-white lg:min-h-[820px]">
        {/* Automatic smooth-fading Unsplash image carousel */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {HERO_SLIDES.map((slide, idx) => (
            <div
              key={slide.src}
              className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
                heroSlide === idx ? "opacity-100" : "opacity-0"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={slide.src}
                alt={slide.alt}
                className={`h-full w-full object-cover object-center transition-transform duration-[6000ms] ease-out ${
                  heroSlide === idx ? "scale-105" : "scale-100"
                }`}
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(102deg, rgba(6, 44, 24, 0.96) 0%, rgba(9, 79, 42, 0.84) 48%, rgba(14, 122, 64, 0.42) 100%)",
                }}
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "radial-gradient(640px 360px at 88% 18%, rgba(234, 145, 33, 0.28), transparent 62%), linear-gradient(to top, rgba(6, 44, 24, 0.85), transparent 55%)",
                }}
              />
            </div>
          ))}
        </div>

        {/* Overlaid Left-Aligned Hero Copy & CTAs */}
        <div className="relative z-10 flex min-h-[680px] items-center py-20 lg:min-h-[820px] lg:py-24">
          <div className="pub-wrap w-full">
            <div className="max-w-3xl text-left">
              <motion.div
                initial={{ opacity: 0, y: -14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                className="mb-7 inline-flex items-center gap-2.5 rounded-full border border-[#EA9121]/45 bg-white/12 px-4 py-2 text-white backdrop-blur-md shadow-sm"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-[#EA9121] animate-pulse shadow-[0_0_12px_#EA9121]" />
                <span className="text-xs font-semibold tracking-wide sm:text-sm">
                  {content.heroBadge}
                </span>
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                className="display text-4xl font-extrabold leading-[1.06] tracking-tight text-white sm:text-6xl lg:text-7xl"
              >
                {content.heroHeadlineLine1}
                <br />
                <span className="bg-gradient-to-r from-[#FDE68A] via-[#EA9121] to-[#86EFAC] bg-clip-text text-transparent">
                  {content.heroHeadlineLine2}
                </span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="mt-6 max-w-2xl text-base leading-relaxed text-emerald-50/90 sm:text-xl"
              >
                {content.heroSubheadline}
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="mt-9 flex flex-col items-stretch gap-3.5 sm:flex-row sm:flex-wrap sm:items-center"
              >
                <Link
                  href="/register"
                  className="inline-flex min-h-[56px] items-center justify-center gap-2.5 rounded-full px-8 py-3.5 text-center text-base font-bold !text-white shadow-xl shadow-black/30 transition-all duration-300 hover:scale-[1.03] hover:brightness-110 sm:text-lg"
                  style={{ background: "linear-gradient(135deg, #D76909 0%, #EA9121 100%)" }}
                >
                  {content.heroPrimaryCta} <ArrowRight size={18} />
                </Link>
                <a
                  href="#morph"
                  className="inline-flex min-h-[56px] items-center justify-center gap-2.5 rounded-full border-2 border-white/60 bg-white/10 px-8 py-3.5 text-center text-base font-semibold !text-white shadow-lg shadow-black/15 backdrop-blur-md transition-all duration-300 hover:scale-[1.02] hover:border-white hover:bg-white hover:!text-[#094F2A] sm:text-lg"
                >
                  <PlayCircle size={20} className="shrink-0" />
                  <span>{content.heroSecondaryCta}</span>
                </a>
              </motion.div>

              {/* Subtle animated metrics row */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.34, ease: [0.22, 1, 0.36, 1] }}
                className="mt-10 grid max-w-xl grid-cols-3 gap-3 sm:gap-4"
              >
                {[
                  { value: "9-Step", label: "Succession lifecycle" },
                  { value: "Cross-Dept", label: "Successor matching" },
                  { value: "100%", label: "Human-approved decisions" },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-white/20 bg-[#062C18]/65 px-3.5 py-3 backdrop-blur-md sm:px-4"
                  >
                    <p className="display text-2xl font-bold text-[#FDBA74] sm:text-3xl">{stat.value}</p>
                    <p className="mt-0.5 text-[0.7rem] font-medium text-emerald-100/85 sm:text-xs">{stat.label}</p>
                  </div>
                ))}
              </motion.div>
            </div>
          </div>
        </div>

        {/* Interactive Slider Navigation Dots (bottom center) */}
        <div
          className="absolute bottom-7 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/20 bg-[#062C18]/70 px-4 py-2.5 backdrop-blur-md"
          role="tablist"
          aria-label="Hero background slides"
        >
          {HERO_SLIDES.map((slide, idx) => {
            const active = heroSlide === idx;
            return (
              <button
                key={slide.src}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Go to slide ${idx + 1}: ${slide.alt}`}
                onClick={() => selectHeroSlide(idx)}
                className={`h-2.5 rounded-full transition-all duration-300 ${
                  active ? "w-8 bg-[#EA9121] shadow-sm" : "w-2.5 bg-white/45 hover:bg-white/80"
                }`}
              />
            );
          })}
        </div>
      </section>

      {/* ==================== 2. TRUST & COMPLIANCE BAR ==================== */}
      <section id="security" className="border-b border-[var(--line)] bg-[var(--surface)] py-11">
        <div className="pub-wrap">
          <p className="mb-6 text-center text-xs font-bold uppercase tracking-[0.2em] text-[#0E7A40] dark:text-[#4ADE80]">
            {content.trustBarTitle}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-6 md:gap-12">
            {TRUST_BADGES.map((badge, idx) => (
              <motion.div
                key={badge.label}
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.4, delay: idx * 0.06 }}
                className="group flex items-center gap-2.5 rounded-full border border-[var(--line)] bg-[var(--bg)]/60 px-4 py-2 text-sm font-bold text-[var(--ink)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#0E7A40]/40 hover:shadow-xs"
              >
                <Layers size={17} className={`${badge.color} transition-transform duration-300 group-hover:scale-110`} />
                <span>{badge.label}</span>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== 3. THE OPERATING SUITE (FIVE ROOMS) ==================== */}
      <section id="features" className="py-24">
        <div className="pub-wrap">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.55 }}
            className="mx-auto mb-16 max-w-3xl text-center"
          >
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0E7A40] dark:text-[#4ADE80]">{content.suiteKicker}</p>
            <h2 className="display mt-3 text-3xl font-bold text-[var(--ink)] sm:text-5xl">
              {content.suiteTitle}
            </h2>
            <p className="mt-4 text-base text-[var(--muted)] sm:text-lg">
              {content.suiteSubtitle}
            </p>
          </motion.div>

          <div className="grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3">
            {/* 1. Succession */}
            <motion.article
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, delay: 0.05 }}
              className="group rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-8 shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-[var(--primary)]/40 hover:shadow-xl"
            >
              <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)] transition-transform duration-300 group-hover:scale-110">
                <Users size={26} />
              </div>
              <h3 className="text-xl font-bold text-[var(--ink)]">Succession</h3>
              <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                Map critical chairs, 9-box readiness horizons, competency gaps, AI-weighted Random Selector recommendations, and single-point-of-failure risks across every branch or campus.
              </p>
              <Link
                href="/features"
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--primary)] transition-all group-hover:gap-2.5"
              >
                Learn more <ArrowRight size={15} />
              </Link>
            </motion.article>

            {/* 2. Performance */}
            <motion.article
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, delay: 0.12 }}
              className="group rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-8 shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-amber-500/40 hover:shadow-xl"
            >
              <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 transition-transform duration-300 group-hover:scale-110">
                <BarChart3 size={26} />
              </div>
              <h3 className="text-xl font-bold text-[var(--ink)]">Performance</h3>
              <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                Cascade institutional objectives into weighted KPIs and OKRs with instant red-amber-green readings and stage-by-stage calibrated appraisals.
              </p>
              <Link
                href="/features"
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--primary)] transition-all group-hover:gap-2.5"
              >
                Learn more <ArrowRight size={15} />
              </Link>
            </motion.article>

            {/* 3. Leave */}
            <motion.article
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, delay: 0.19 }}
              className="group rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-8 shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-[var(--accent)]/45 hover:shadow-xl"
            >
              <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--accent)_15%,var(--surface))] text-[var(--accent)] transition-transform duration-300 group-hover:scale-110">
                <Clock size={26} />
              </div>
              <h3 className="text-xl font-bold text-[var(--ink)]">Leave</h3>
              <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                Visual multi-step approval tracker, automated weekend &amp; holiday exclusion, reliever cover checks, and polite nudges without manual chasing.
              </p>
              <Link
                href="/features"
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--primary)] transition-all group-hover:gap-2.5"
              >
                Learn more <ArrowRight size={15} />
              </Link>
            </motion.article>

            {/* 4. Organisation */}
            <motion.article
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, delay: 0.26 }}
              className="group rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-8 shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-emerald-600/40 hover:shadow-xl"
            >
              <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600/15 text-emerald-700 transition-transform duration-300 group-hover:scale-110">
                <Network size={26} />
              </div>
              <h3 className="text-xl font-bold text-[var(--ink)]">Organisation</h3>
              <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                Zoom from group headquarters down to every branch, faculty, or ward. Rename or merge units and preview staff transitions before committing.
              </p>
              <Link
                href="/features"
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--primary)] transition-all group-hover:gap-2.5"
              >
                Learn more <ArrowRight size={15} />
              </Link>
            </motion.article>

            {/* 5. AutoPilot (2-column featured bento card) */}
            <motion.article
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, delay: 0.33 }}
              className="group relative overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-8 shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-[var(--primary)]/45 hover:shadow-xl md:col-span-2"
            >
              <div
                className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full opacity-20 blur-3xl transition-opacity duration-500 group-hover:opacity-35"
                style={{ background: "var(--primary)" }}
              />
              <div className="relative flex flex-col gap-6 md:flex-row md:items-start">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#D76909]/15 text-[#D76909] transition-transform duration-300 group-hover:scale-110">
                  <Zap size={26} />
                </div>
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-xl font-bold text-[var(--ink)]">AutoPilot (Human-gated AI)</h3>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/35 bg-[color-mix(in_oklab,var(--accent)_12%,var(--surface))] px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider text-[var(--accent)]">
                      <ShieldCheck size={12} /> Human-in-the-loop
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                    Evidence-backed coverage suggestions and successor drafts with confidence scores, sources, and hard governance guardrails.{" "}
                    <strong className="text-[var(--ink)]">It drafts. You decide.</strong> The machine can prepare coverage — it can never decline leave, promote, or discipline a person.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Link
                      href="/ai"
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--primary)] transition-all group-hover:gap-2.5"
                    >
                      Read AutoPilot rules <ArrowRight size={15} />
                    </Link>
                    <Link
                      href="/security"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted)] transition hover:text-[var(--ink)]"
                    >
                      <Lock size={13} /> Governance &amp; audit trail
                    </Link>
                  </div>
                </div>
              </div>
            </motion.article>
          </div>
        </div>
      </section>

      {/* ==================== 4. LIVE INDUSTRY MORPH SHOWCASE ==================== */}
      <section
        id="morph"
        className="relative overflow-hidden py-24 text-white"
        style={{ background: "linear-gradient(155deg, #07331C 0%, #094F2A 52%, #0B5D32 100%)" }}
      >
        {/* Subtle dot grid pattern */}
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: "radial-gradient(rgba(255, 255, 255, 0.22) 1px, transparent 1px)",
            backgroundSize: "30px 30px",
          }}
        />
        <div
          className="pointer-events-none absolute -left-24 top-1/3 h-80 w-80 rounded-full opacity-25 blur-3xl"
          style={{ background: "#D76909" }}
        />
        <div
          className="pointer-events-none absolute -right-24 bottom-10 h-80 w-80 rounded-full opacity-25 blur-3xl"
          style={{ background: "#22C55E" }}
        />

        <div className="pub-wrap relative z-10">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2 lg:gap-16">
            {/* Left selector column */}
            <motion.div
              initial={{ opacity: 0, x: -24 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.6 }}
            >
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FDBA74]">{content.morphKicker}</p>
              <h2 className="display mt-3 text-3xl font-bold leading-tight text-white sm:text-5xl">
                {content.morphTitle}
              </h2>
              <p className="mt-5 text-base leading-relaxed text-emerald-50/85 sm:text-lg">
                {content.morphSubtitle}
              </p>

              <div className="mt-8 space-y-3">
                {MORPH_SECTORS.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === morphIndex;
                  return (
                    <button
                      key={item.slug}
                      type="button"
                      onClick={() => {
                        setMorphIndex(idx);
                        setMorphPaused(true);
                      }}
                      className={`group flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-all duration-300 ${
                        active
                          ? "border-[#EA9121]/70 bg-white/14 shadow-lg shadow-black/25"
                          : "border-white/14 bg-white/[0.05] hover:border-white/30 hover:bg-white/[0.1]"
                      }`}
                    >
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110 ${
                          active ? "bg-[#D76909] text-white shadow-md" : "bg-white/12 text-white"
                        }`}
                      >
                        <Icon size={21} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white">{item.title}</span>
                          {active && (
                            <span className="rounded-full bg-[#D76909]/85 px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider text-white">
                              Viewing
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-emerald-100/75 sm:text-sm">{item.subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/register"
                  className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-bold !text-[#094F2A] shadow-lg transition hover:bg-emerald-50"
                >
                  Configure your institution <ArrowRight size={15} />
                </Link>
                <Link
                  href={`/industries/${activeMorph.sectorSlug}`}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold !text-emerald-100 transition hover:!text-[#FDBA74]"
                >
                  Explore {activeMorph.title} pack <ArrowUpRight size={15} />
                </Link>
              </div>
            </motion.div>

            {/* Right live morphing preview card */}
            <motion.div
              initial={{ opacity: 0, x: 24 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.6 }}
              className="relative"
            >
              <div
                className="pointer-events-none absolute -inset-4 rounded-3xl opacity-30 blur-2xl"
                style={{ background: "linear-gradient(135deg, #D76909, #22C55E)" }}
              />
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeMorph.slug}
                  initial={{ opacity: 0, y: 16, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12, scale: 0.98 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className="relative rounded-3xl border border-white/20 bg-[#062B17]/95 p-6 shadow-2xl backdrop-blur-md sm:p-7"
                >
                  <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-11 w-11 items-center justify-center rounded-full ${activeMorph.badgeBg} text-lg font-extrabold text-white shadow-md`}
                      >
                        {activeMorph.badge}
                      </div>
                      <div>
                        <p className="font-bold text-white">{activeMorph.orgTitle}</p>
                        <p className="text-xs text-emerald-100/75">{activeMorph.family}</p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EA9121]/45 bg-[#D76909]/25 px-3 py-1 text-xs font-semibold text-[#FDE68A]">
                      <Sparkles size={12} /> Live Morph Active
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-xl bg-white/[0.07] px-4 py-3">
                      <span className="text-sm text-emerald-100/80">Live pack unit</span>
                      <span className="font-semibold text-white">{activePack.terminology.unit || "Unit"} · {activeMorph.livePack}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-white/[0.07] px-4 py-3">
                      <span className="text-sm text-emerald-100/80">{activePack.terminology.leave || "Leave"} balance</span>
                      <span className="font-semibold text-white">
                        {activeMorph.leaveStat} <span className="ml-2 text-xs text-emerald-200/75">{activeMorph.leaveSub}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-white/[0.07] px-4 py-3">
                      <span className="text-sm text-emerald-100/80">Performance pillar</span>
                      <span className="font-semibold text-white">
                        {activeMorph.pillarStat} <span className="ml-2 text-xs text-[#86EFAC]">{activeMorph.pillarSub}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-white/[0.07] px-4 py-3">
                      <span className="text-sm text-emerald-100/80">{activePack.terminology.successor || "Successor"} chair</span>
                      <span className="font-semibold text-white">
                        {activeMorph.chairStat} <span className="ml-2 text-xs text-[#FDBA74]">{activeMorph.chairSub}</span>
                      </span>
                    </div>

                    <div className="mt-4 rounded-2xl border border-[#EA9121]/35 bg-[#D76909]/15 p-4">
                      <p className="mb-1 text-[0.68rem] font-bold uppercase tracking-wider text-[#FDE68A]">
                        Built-in handover prompt
                      </p>
                      <p className="text-sm italic text-white">&ldquo;{activeMorph.handoverPrompt}&rdquo;</p>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ==================== 5. HOW INSTITUTIONS GO LIVE ==================== */}
      <section className="border-y border-[var(--line)] bg-[var(--surface)] py-24">
        <div className="pub-wrap">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
            className="mx-auto mb-16 max-w-3xl text-center"
          >
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--primary)]">Launch in minutes</p>
            <h2 className="display mt-3 text-3xl font-bold text-[var(--ink)] sm:text-5xl">
              How institutions go live
            </h2>
          </motion.div>

          <div className="relative grid grid-cols-1 gap-8 md:grid-cols-4">
            {/* Horizontal connecting line on desktop */}
            <div className="pointer-events-none absolute left-[12%] right-[12%] top-12 hidden h-0.5 bg-gradient-to-r from-[var(--primary)]/25 via-[var(--line)] to-[var(--accent)]/40 md:block" />

            {LAUNCH_STEPS.map((step, idx) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.5, delay: idx * 0.1 }}
                className="group relative text-center"
              >
                <div
                  className={`relative z-10 mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full border-4 bg-[var(--surface)] text-3xl font-extrabold shadow-lg transition-transform duration-300 group-hover:-translate-y-1.5 group-hover:scale-105 ${
                    step.accent
                      ? "border-[color-mix(in_oklab,var(--accent)_35%,var(--surface))] text-[var(--accent)]"
                      : "border-[color-mix(in_oklab,var(--primary)_28%,var(--surface))] text-[var(--primary)]"
                  }`}
                >
                  {step.num}
                </div>
                <h3 className="text-lg font-bold text-[var(--ink)]">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{step.body}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== 6. DYNAMIC PRICING SECTION ==================== */}
      {billing.showPlansOnPublicSite && billing.plans.length > 0 && (
      <section id="pricing" className="py-24">
        <div className="pub-wrap">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
            className="mx-auto mb-14 max-w-3xl text-center"
          >
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0E7A40] dark:text-[#4ADE80]">Pricing</p>
            <h2 className="display mt-3 text-3xl font-bold text-[var(--ink)] sm:text-5xl">
              {content.pricingTitle}
            </h2>
            <p className="mt-4 text-base text-[var(--muted)] sm:text-lg">
              {content.pricingSubtitle}
            </p>

            {/* Monthly-first billing toggle */}
            <div className="mt-7 flex flex-col items-center gap-3">
              <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-sm">
                <button
                  type="button"
                  onClick={() => setAnnual(false)}
                  className="rounded-full px-5 py-2 text-xs font-bold transition"
                  style={{
                    background: !annual ? "var(--primary)" : "transparent",
                    color: !annual ? "#ffffff" : "var(--muted)",
                  }}
                >
                  Monthly billing
                </button>
                <button
                  type="button"
                  onClick={() => setAnnual(true)}
                  className="rounded-full px-5 py-2 text-xs font-bold transition"
                  style={{
                    background: annual ? "var(--primary)" : "transparent",
                    color: annual ? "#ffffff" : "var(--muted)",
                  }}
                >
                  Annual billing
                </button>
              </div>

              {hasLiveGateway && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--muted)]">
                  <span>Accepted payment methods:</span>
                  {readyProviders.map((prov) => {
                    const meta = HOME_GATEWAY_META[prov];
                    return (
                      <span
                        key={prov}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${
                          meta.foreign
                            ? "border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {meta.foreign ? <Globe2 size={12} /> : prov === "rushpay" ? <Wallet size={12} /> : <CreditCard size={12} />}
                        {meta.label} ({billing.providers[prov].currency})
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>

          {/* Dynamic Plan Cards — Featured card elevated in dark slate matching reference */}
          <div
            className={`mx-auto grid gap-8 ${
              billing.plans.length >= 4
                ? "md:grid-cols-2 xl:grid-cols-4"
                : billing.plans.length === 2
                  ? "max-w-4xl md:grid-cols-2"
                  : "max-w-6xl lg:grid-cols-3"
            }`}
          >
            {billing.plans.map((tier, idx) => {
              const rawAmount = annual ? tier.annualPrice : tier.monthlyPrice;
              const shownAmount = convertCurrencyAmount(rawAmount, tier.currency, activeCurrency, billing.fx);
              const isConverted = rawAmount > 0 && tier.currency.toUpperCase() !== activeCurrency.toUpperCase();
              const featured = tier.featured;

              return (
                <motion.article
                  key={tier.id}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.5, delay: idx * 0.09 }}
                  className={
                    featured
                      ? "relative flex flex-col justify-between rounded-3xl border border-[#0E7A40] bg-gradient-to-br from-[#07381E] via-[#094F2A] to-[#0E7A40] p-8 text-white shadow-2xl transition-all duration-300 hover:shadow-[0_28px_64px_rgba(9,79,42,0.42)] lg:-translate-y-4"
                      : "relative flex flex-col justify-between rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-8 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#0E7A40]/40 hover:shadow-xl"
                  }
                >
                  {featured && (
                    <div className="absolute right-0 top-0 rounded-bl-2xl rounded-tr-3xl bg-[var(--primary)] px-3.5 py-1.5 text-[0.68rem] font-extrabold uppercase tracking-wider text-white shadow-sm">
                      {tier.badge || "MOST POPULAR"}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className={`text-lg font-bold ${featured ? "text-white" : "text-[var(--ink)]"}`}>
                          {tier.name}
                        </h3>
                        {!featured && tier.badge && (
                          <p className="text-xs font-semibold text-[var(--primary)]">{tier.badge}</p>
                        )}
                      </div>
                    </div>

                    <div className="mt-5 flex items-baseline gap-2">
                      <span className={`display text-4xl font-extrabold sm:text-5xl ${featured ? "text-white" : "text-[var(--ink)]"}`}>
                        {formatMoney(shownAmount, activeCurrency)}
                      </span>
                      <span className={`text-xs font-medium ${featured ? "text-slate-400" : "text-[var(--muted)]"}`}>
                        {rawAmount <= 0 ? "/ free sandbox" : annual ? "/ year" : "/ month"}
                      </span>
                    </div>

                    {isConverted && (
                      <p className={`mt-1 text-xs ${featured ? "text-slate-400" : "text-[var(--muted)]"}`}>
                        Base price: {formatMoney(rawAmount, tier.currency)} · 1 USD = {billing.fx.usdToGhs} GHS
                      </p>
                    )}

                    <p className={`mt-3 text-xs font-bold ${featured ? "text-emerald-400" : "text-[var(--accent)]"}`}>
                      Up to {tier.seats.toLocaleString()} seats
                    </p>
                    <p className={`mt-2 text-sm leading-relaxed ${featured ? "text-slate-300" : "text-[var(--muted)]"}`}>
                      {tier.tagline}
                    </p>

                    {tier.entitlements && tier.entitlements.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {tier.entitlements.slice(0, 5).map((key) => {
                          const def = ALL_PLAN_ENTITLEMENTS.find((e) => e.key === key);
                          if (!def) return null;
                          return (
                            <span
                              key={key}
                              className={
                                featured
                                  ? "rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[0.65rem] font-semibold text-slate-200"
                                  : "rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 text-[0.65rem] font-semibold text-[var(--ink)]"
                              }
                            >
                              {def.shortLabel}
                            </span>
                          );
                        })}
                        {tier.entitlements.length > 5 && (
                          <span
                            className={
                              featured
                                ? "rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[0.65rem] font-semibold text-slate-400"
                                : "rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 text-[0.65rem] font-semibold text-[var(--muted)]"
                            }
                          >
                            +{tier.entitlements.length - 5} more
                          </span>
                        )}
                      </div>
                    )}

                    <ul
                      className={`mt-6 space-y-3 border-t pt-5 text-sm ${
                        featured ? "border-slate-800 text-slate-200" : "border-[var(--line)] text-[var(--ink)]"
                      }`}
                    >
                      {tier.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5">
                          <Check
                            size={16}
                            className={`mt-0.5 shrink-0 ${featured ? "text-amber-400" : "text-[var(--accent)]"}`}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    href={`/register?plan=${encodeURIComponent(tier.id)}`}
                    className={
                      featured
                        ? "mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-[#D76909] px-5 py-3.5 text-center text-sm font-bold !text-white shadow-lg transition hover:bg-[#EA9121]"
                        : rawAmount <= 0
                          ? "mt-8 flex w-full items-center justify-center gap-2 rounded-xl border border-[#0E7A40]/35 bg-[var(--bg)] px-5 py-3.5 text-center text-sm font-bold !text-[#0E7A40] transition hover:bg-[#0E7A40] hover:!text-white"
                          : "mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E7A40] px-5 py-3.5 text-center text-sm font-bold !text-white transition hover:bg-[#094F2A]"
                    }
                  >
                    {tier.ctaLabel} <ArrowRight size={15} />
                  </Link>
                </motion.article>
              );
            })}
          </div>

          <div className="mt-10 text-center">
            <Link
              href="/pricing"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--primary)] hover:underline"
            >
              View full plan comparison &amp; capabilities <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </section>
      )}

      {/* ==================== 7. BOLD FINAL TECHHUB AFRICA CTA SECTION ==================== */}
      <section
        className="relative overflow-hidden py-24 text-white"
        style={{ background: "linear-gradient(145deg, #062E19 0%, #094F2A 52%, #0E7A40 100%)" }}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: "radial-gradient(rgba(255, 255, 255, 0.22) 1.5px, transparent 1.5px)",
            backgroundSize: "40px 40px",
          }}
        />
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-30 blur-3xl"
          style={{ background: "radial-gradient(circle, #EA9121, #0E7A40, transparent)" }}
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.35 }}
          transition={{ duration: 0.55 }}
          className="pub-wrap relative z-10 max-w-4xl text-center"
        >
          <h2 className="display text-3xl font-extrabold text-white sm:text-5xl">
            {content.finalCtaTitle}
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base text-emerald-50/90 sm:text-xl">
            {content.finalCtaBody}
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Link
              href="/register"
              className="w-full rounded-full px-8 py-4 text-center text-base font-bold !text-white shadow-xl transition-all duration-300 hover:scale-[1.03] hover:brightness-110 sm:w-auto sm:text-lg"
              style={{ background: "linear-gradient(135deg, #D76909 0%, #EA9121 100%)" }}
            >
              {content.finalCtaPrimary}
            </Link>
            <Link
              href="/login"
              className="w-full rounded-full border-2 border-white/60 bg-white/10 px-8 py-4 text-center text-base font-bold !text-white backdrop-blur-md transition-all duration-300 hover:border-white hover:bg-white hover:!text-[#094F2A] sm:w-auto sm:text-lg"
            >
              {content.finalCtaSecondary}
            </Link>
          </div>
        </motion.div>
      </section>
    </main>
  );
}
