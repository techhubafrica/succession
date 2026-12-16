"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Crown,
  Gauge,
  Globe2,
  Layers,
  Loader2,
  Lock,
  Network,
  Palette,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { DashboardPreview } from "@/components/marketing/preview";
import { Reveal } from "@/components/marketing/reveal";
import { useCopy } from "@/components/marketing/chrome";
import { getPack, listPacks } from "@/lib/packs";
import { SECTORS, SECTOR_GROUPS, searchSectors } from "@/lib/sectors";
import {
  ALL_PLAN_ENTITLEMENTS,
  DEFAULT_FX_SETTINGS,
  DEFAULT_SUBSCRIPTION_PLANS,
  DISPLAY_CURRENCIES,
  convertCurrencyAmount,
  formatMoney,
  type BillingCycle,
  type DisplayCurrency,
  type PaymentProvider,
  type PublicBillingSummary,
  type SubscriptionPlanCard,
} from "@/lib/payment-types";

const HOME_GATEWAY_META: Record<PaymentProvider, { label: string; subtitle: string; foreign: boolean }> = {
  rushpay: { label: "RushPay", subtitle: "MoMo, Cards, Wallet", foreign: false },
  paystack: { label: "Paystack", subtitle: "Card, MoMo, Bank", foreign: false },
  stripe: { label: "Stripe", subtitle: "International Visa, Mastercard, Amex", foreign: true },
  paypal: { label: "PayPal", subtitle: "PayPal Wallet & Global Cards", foreign: true },
  flutterwave: { label: "Flutterwave", subtitle: "Foreign Cards, Apple Pay & MoMo", foreign: true },
};

const HOME_PROVIDER_ORDER: PaymentProvider[] = ["paystack", "rushpay", "stripe", "paypal", "flutterwave"];

const FLAGSHIPS = ["banking", "schools", "universities", "healthcare", "corporate", "agriculture"];

const BRAND_SWATCHES = [
  { name: "Amber", hex: "#D76909" },
  { name: "Emerald", hex: "#15803D" },
  { name: "Royal", hex: "#1D4ED8" },
  { name: "Plum", hex: "#7E22CE" },
  { name: "Crimson", hex: "#B91C1C" },
  { name: "Teal", hex: "#0F766E" },
];

const COMPLIANCE_ITEMS = [
  "GDPR Ready",
  "Ghana Act 843",
  "SOC 2 Controls",
  "ISO 27001 Aligned",
  "HIPAA-Ready Safeguards",
  "Hash-Chained Audit",
  "Human-in-the-Loop AI",
  "10 Workspace Languages",
];

function Count({ to, prefix = "", suffix = "" }: { to: number; prefix?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const [value, setValue] = useState(to);
  const hasAnimated = useRef(false);

  useEffect(() => {
    if (!inView) return;
    const from = hasAnimated.current ? value : 0;
    hasAnimated.current = true;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 700);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(from + (to - from) * eased));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, to]);

  return <span ref={ref}>{prefix}{value.toLocaleString()}{suffix}</span>;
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

  // Live subscription plans, FX conversion & payment methods from Platform Admin
  const [billing, setBilling] = useState<PublicBillingSummary>({
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    fx: DEFAULT_FX_SETTINGS,
    providers: {
      rushpay: { enabled: false, ready: false, mode: "sandbox", currency: "GHS" },
      paystack: { enabled: false, ready: false, mode: "test", currency: "GHS" },
      stripe: { enabled: false, ready: false, mode: "test", currency: "USD" },
      paypal: { enabled: false, ready: false, mode: "sandbox", currency: "USD" },
      flutterwave: { enabled: false, ready: false, mode: "test", currency: "USD" },
    },
  });
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>(DEFAULT_FX_SETTINGS.displayCurrency);
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlanCard | null>(null);
  const [provider, setProvider] = useState<PaymentProvider>("paystack");
  const [buyerName, setBuyerName] = useState("");
  const [buyerOrg, setBuyerOrg] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");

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
        setBilling({ plans: data.plans, fx, providers });
        setDisplayCurrency(fx.displayCurrency);
        const firstReady = HOME_PROVIDER_ORDER.find((p) => providers[p]?.ready);
        if (firstReady) setProvider(firstReady);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const readyProviders = HOME_PROVIDER_ORDER.filter((p) => billing.providers[p]?.ready);
  const hasLiveGateway = readyProviders.length > 0;
  const activeCurrency: DisplayCurrency = billing.fx.allowVisitorSwitch
    ? displayCurrency
    : billing.fx.displayCurrency;
  const checkoutRawAmount = checkoutPlan ? (annual ? checkoutPlan.annualPrice : checkoutPlan.monthlyPrice) : 0;
  const selectedGatewayCurrency = billing.providers[provider]?.currency || "USD";
  const checkoutSettlementAmount = checkoutPlan
    ? convertCurrencyAmount(checkoutRawAmount, checkoutPlan.currency, selectedGatewayCurrency, billing.fx)
    : 0;

  async function startHomeCheckout(event: React.FormEvent) {
    event.preventDefault();
    if (!checkoutPlan || paying) return;
    setPaying(true);
    setPayError("");
    const cycle: BillingCycle = annual ? "annual" : "monthly";
    try {
      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          provider,
          planId: checkoutPlan.id,
          billingCycle: cycle,
          email: buyerEmail,
          name: buyerName,
          orgName: buyerOrg,
          origin: typeof window !== "undefined" ? window.location.origin : "",
        }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok || !data?.checkoutUrl) {
        setPayError(data?.error || "Could not start payment checkout. Please try again.");
        return;
      }
      window.location.assign(data.checkoutUrl);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Could not reach payment service.");
    } finally {
      setPaying(false);
    }
  }

  useEffect(() => {
    if (held) return;
    const timer = window.setInterval(() => {
      setSlug((current) => FLAGSHIPS[(FLAGSHIPS.indexOf(current) + 1) % FLAGSHIPS.length]);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [held]);

  const results = useMemo(
    () => (query ? searchSectors(query) : SECTORS.filter((sector) => FLAGSHIPS.includes(sector.slug) || sector.slug === "other")),
    [query],
  );
  const savings = Math.round(people * (turnover / 100) * 0.35 * 8500);
  const impactedRoles = Math.max(1, Math.round(people * (turnover / 100) * 0.35));
  const pack = getPack(slug);

  return (
    <main className="overflow-x-clip">
      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden pb-20 pt-10 lg:pb-28 lg:pt-16">
        <div className="grid-fade pointer-events-none absolute inset-0 opacity-75" />
        <div className="orb pointer-events-none absolute -left-16 -top-10 opacity-70" />
        <div className="orb gold pointer-events-none absolute opacity-65" />

        <div className="pub-wrap relative">
          <div className="grid items-center gap-12 lg:grid-cols-[1.06fr_0.94fr] lg:gap-14">
            {/* Left column */}
            <div>
              <p className="pub-pill hero-in">
                <span className="live-dot" /> {t("hero.kicker")}
              </p>

              <h1 className="display hero-in delay-1 mt-5 text-[2.25rem] leading-[1.02] sm:mt-6 sm:text-5xl lg:text-6xl xl:text-[4.5rem]">
                {t("hero.title")}
              </h1>

              <p className="hero-in delay-2 mt-4 max-w-2xl text-sm leading-relaxed text-[var(--muted)] sm:mt-6 sm:text-lg">
                {t("hero.sub")}
              </p>

              <div className="hero-in delay-3 mt-6 flex flex-wrap items-center gap-2.5 sm:mt-8 sm:gap-3">
                <Link className="btn px-5 py-3 text-sm sm:px-6 sm:py-3.5 sm:text-base" href="/register">
                  {t("nav.trial")} <ArrowRight size={16} />
                </Link>
                <a className="btn ghost px-5 py-3 text-sm sm:px-6 sm:py-3.5 sm:text-base" href="#morph">
                  {t("hero.watch")}
                </a>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--primary)]"
                >
                  Open sample bank <ArrowUpRight size={15} />
                </Link>
              </div>

              <div className="hero-in delay-4 mt-8 grid grid-cols-3 gap-2 sm:mt-10 sm:gap-4">
                {[
                  { n: 6, suffix: "+", label: t("hero.statPacks"), icon: Layers },
                  { n: 21, suffix: "", label: t("hero.statSectors"), icon: Globe2 },
                  { n: 100, suffix: "%", label: t("hero.statHuman"), icon: ShieldCheck },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--surface)_92%,var(--bg))] p-2.5 shadow-sm backdrop-blur-md sm:p-4"
                  >
                    <div className="flex items-center justify-between">
                      <p className="display text-2xl font-bold text-[var(--primary)] sm:text-3xl lg:text-4xl">
                        <Count to={stat.n} suffix={stat.suffix} />
                      </p>
                      <stat.icon size={16} className="hidden text-[var(--muted)] sm:block" />
                    </div>
                    <p className="mt-1 text-[0.7rem] leading-tight font-medium text-[var(--muted)] sm:mt-1.5 sm:text-xs">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Right column: framed preview */}
            <div className="relative">
              <div className="hero-frame">
                <ThemeScope slug="banking" mode="light" brand={{ primary: "#D76909", accent: "#1F8A4C" }}>
                  <DashboardPreview slug="banking" />
                </ThemeScope>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 px-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--accent)_35%,var(--line))] bg-[color-mix(in_oklab,var(--accent)_14%,var(--surface))] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                    <CheckCircle2 size={13} /> 9-Box · Ready Now
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--ink)]">
                    <Sparkles size={13} className="text-[var(--primary)]" /> AI Draft · Human Approves
                  </span>
                </div>
                <span className="text-xs font-medium text-[var(--muted)]">Interactive preview</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. TRUST & COMPLIANCE MARQUEE */}
      <section className="marquee-wrap border-y border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_4%,var(--bg))] py-4">
        <div className="marquee text-xs font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
          {Array.from({ length: 2 }).map((_, loop) => (
            <div key={loop} className="flex items-center gap-10">
              {COMPLIANCE_ITEMS.map((item) => (
                <span key={`${loop}-${item}`} className="inline-flex items-center gap-2.5 whitespace-nowrap">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" />
                  {item}
                </span>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* 3. LIVE INDUSTRY MORPH SHOWCASE */}
      <section id="morph" className="py-20 lg:py-28">
        <div className="pub-wrap">
          <Reveal>
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div className="max-w-2xl">
                <p className="kicker">{t("home.morphKicker")}</p>
                <h2 className="display mt-2.5 text-3xl sm:text-5xl lg:text-6xl">{t("home.morphTitle")}</h2>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-[var(--muted)] sm:text-base">{t("home.morphBody")}</p>
            </div>

            {/* Sector pills & live brand palette toolbar */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                {FLAGSHIPS.map((item) => {
                  const active = slug === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      className="rounded-full px-4 py-2 text-xs font-bold tracking-wide transition"
                      style={{
                        background: active ? "var(--primary)" : "transparent",
                        color: active ? "#ffffff" : "var(--ink)",
                        border: active ? "1px solid var(--primary)" : "1px solid var(--line)",
                      }}
                      onClick={() => {
                        setHeld(true);
                        setSlug(item);
                      }}
                    >
                      {getPack(item).codename}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--line)] pt-2.5 sm:border-t-0 sm:pt-0">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
                  <Palette size={14} className="text-[var(--primary)]" /> Brand colour:
                </span>
                <div className="flex items-center gap-1.5">
                  {BRAND_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.name}
                      aria-label={`Apply ${swatch.name} brand colour`}
                      onClick={() => {
                        setHeld(true);
                        setSlug("banking");
                        setBrand(swatch.hex);
                      }}
                      className="h-6 w-6 rounded-full transition hover:scale-110"
                      style={{
                        background: swatch.hex,
                        boxShadow: brand.toLowerCase() === swatch.hex.toLowerCase() && slug === "banking" ? "0 0 0 2px var(--bg), 0 0 0 4px var(--ink)" : "inset 0 0 0 1px rgba(0,0,0,0.15)",
                      }}
                    />
                  ))}
                  <input
                    id="brand-gold"
                    type="color"
                    value={brand}
                    aria-label="Custom brand colour"
                    className="!h-7 !w-8 !rounded-full !p-0.5"
                    onChange={(event) => {
                      setHeld(true);
                      setSlug("banking");
                      setBrand(event.target.value);
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Live Stage */}
            <div className="mt-5">
              <ThemeScope slug={slug} mode="light" brand={{ primary: slug === "banking" ? brand : "#D76909", accent: "#1F8A4C" }}>
                <div
                  className="rounded-[calc(var(--radius)*1.15)] border border-[var(--line)] p-5 shadow-xl sm:p-8"
                  style={{
                    background:
                      "radial-gradient(640px 280px at 0% 0%, color-mix(in oklab, var(--primary) 14%, transparent), transparent 65%), radial-gradient(640px 280px at 100% 100%, color-mix(in oklab, var(--accent) 12%, transparent), transparent 65%), color-mix(in oklab, var(--bg) 92%, var(--surface))",
                  }}
                >
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--primary)]">{pack.family} family pack</p>
                      <p className="display mt-1 text-3xl sm:text-4xl">{pack.name}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      {held && (
                        <button
                          type="button"
                          onClick={() => setHeld(false)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)] transition hover:text-[var(--ink)]"
                        >
                          <RotateCcw size={12} /> Resume tour
                        </button>
                      )}
                      <span className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold">
                        <span className="live-dot" /> Live Terminology
                      </span>
                    </div>
                  </div>

                  <DashboardPreview slug={slug} />

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm">
                    <p className="text-[var(--muted)]">
                      <strong className="text-[var(--ink)]">Built-in handover prompt:</strong> {pack.handoff.default}
                    </p>
                    <Link href={`/industries/${slug}`} className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[var(--primary)] hover:underline">
                      Explore {pack.codename} <ArrowRight size={13} />
                    </Link>
                  </div>
                </div>
              </ThemeScope>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 4. BEFORE vs WITH AEGIS */}
      <section className="py-10 lg:py-16">
        <div className="pub-wrap">
          <div className="grid gap-6 md:grid-cols-2 lg:gap-8">
            <Reveal>
              <article className="pub-card flex h-full flex-col justify-between p-7 sm:p-9">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--danger)_28%,var(--line))] bg-[color-mix(in_oklab,var(--danger)_8%,var(--surface))] px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-[var(--danger)]">
                      <XCircle size={13} /> Before Aegis
                    </span>
                    <span className="text-xs font-medium text-[var(--muted)]">Reactive handovers</span>
                  </div>
                  <h3 className="display mt-5 text-3xl sm:text-4xl">A key leader leaves on a Friday.</h3>
                  <ul className="mt-6 space-y-4 text-sm leading-relaxed text-[var(--muted)] sm:text-base">
                    {[
                      "The branch, the class, the ward, or the crew has no named cover ready to step in.",
                      "Performance reviews quietly penalise staff who took statutory protected leave.",
                      "The board asks for a vetted successor slate and receives a stale spreadsheet.",
                    ].map((line) => (
                      <li key={line} className="flex items-start gap-3">
                        <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--danger)_14%,transparent)] text-[var(--danger)]">
                          <XCircle size={13} />
                        </span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            </Reveal>

            <Reveal delay={0.08}>
              <article
                className="pub-card flex h-full flex-col justify-between p-7 sm:p-9"
                style={{
                  borderColor: "color-mix(in oklab, var(--primary) 35%, var(--line))",
                  background:
                    "radial-gradient(480px 240px at 100% 0%, color-mix(in oklab, var(--primary) 16%, transparent), transparent 65%), color-mix(in oklab, var(--primary) 6%, var(--surface))",
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--accent)_35%,var(--line))] bg-[color-mix(in_oklab,var(--accent)_14%,var(--surface))] px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent)]">
                      <CheckCircle2 size={13} /> With Aegis
                    </span>
                    <span className="text-xs font-semibold text-[var(--primary)]">Continuous readiness</span>
                  </div>
                  <h3 className="display mt-5 text-3xl sm:text-4xl">Every chair already has a story.</h3>
                  <ul className="mt-6 space-y-4 text-sm leading-relaxed sm:text-base">
                    {[
                      "Readiness, named cover, and the approval chain are visible long before the absence.",
                      "Protected leave automatically pauses the evaluation clock and flags fair adjustments.",
                      "AutoPilot drafts recommendations. People approve. The hash-chained audit remembers both.",
                    ].map((line) => (
                      <li key={line} className="flex items-start gap-3">
                        <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-white">
                          <Check size={12} />
                        </span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 5. BENTO FEATURE SHOWCASE */}
      <section className="py-20 lg:py-28">
        <div className="pub-wrap">
          <Reveal>
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <p className="kicker">The operating suite</p>
                <h2 className="display mt-2.5 text-3xl sm:text-5xl lg:text-6xl">Five rooms. One operating picture.</h2>
              </div>
              <Link href="/features" className="btn ghost slim w-fit">
                Explore all features <ArrowRight size={15} />
              </Link>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-6">
              {[
                {
                  title: "Succession",
                  tag: "Bench strength",
                  body: "Map critical chairs, 9-box readiness horizons, competency gaps, and single-point-of-failure risks across every branch or campus.",
                  metric: "Ready now · 1–2 yr · 3–5 yr",
                  icon: Crown,
                  span: "md:col-span-3",
                },
                {
                  title: "Performance",
                  tag: "Goal cascade",
                  body: "Cascade institutional objectives into weighted KPIs with instant red-amber-green readings and stage-by-stage calibrated appraisals.",
                  metric: "Weighted RAG · 360° feedback",
                  icon: Gauge,
                  span: "md:col-span-3",
                },
                {
                  title: "Leave",
                  tag: "Zero-gap cover",
                  body: "Visual approval tracker, automated weekend & holiday exclusion, reliever checks, and polite nudges without manual chasing.",
                  metric: "Live approval tracker",
                  icon: CalendarClock,
                  span: "md:col-span-2",
                },
                {
                  title: "Organisation",
                  tag: "Living tree",
                  body: "Zoom from group headquarters down to every branch or ward. Rename or merge units and preview staff transitions before committing.",
                  metric: "Multi-tier hierarchy",
                  icon: Network,
                  span: "md:col-span-2",
                },
                {
                  title: "AutoPilot",
                  tag: "Human-gated AI",
                  body: "Evidence-backed coverage suggestions and successor drafts with confidence scores, sources, and hard governance guardrails.",
                  metric: "86% match · Human confirms",
                  icon: Sparkles,
                  span: "md:col-span-2",
                },
              ].map((room) => (
                <article key={room.title} className={`pub-card flex flex-col justify-between p-6 sm:p-7 ${room.span}`}>
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="pub-icon-badge">
                        <room.icon size={20} />
                      </span>
                      <span className="rounded-full border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] px-3 py-1 text-[0.7rem] font-semibold text-[var(--muted)]">
                        {room.tag}
                      </span>
                    </div>
                    <h3 className="display mt-5 text-2xl sm:text-3xl">{room.title}</h3>
                    <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{room.body}</p>
                  </div>
                  <div className="mt-6 flex items-center justify-between border-t border-[var(--line)] pt-4 text-xs font-semibold text-[var(--primary)]">
                    <span>{room.metric}</span>
                    <Link href={room.title === "AutoPilot" ? "/ai" : "/features"} className="inline-flex items-center gap-1 hover:underline">
                      Learn more <ArrowUpRight size={13} />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* 6. AUTOPILOT HUMAN-IN-THE-LOOP SHOWCASE */}
      <section className="py-10 lg:py-16">
        <div className="pub-wrap">
          <Reveal>
            <div className="pub-card overflow-hidden p-6 sm:p-10 lg:p-12">
              <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14">
                <div>
                  <p className="pub-pill">
                    <Sparkles size={13} /> AutoPilot
                  </p>
                  <h2 className="display mt-4 text-3xl sm:text-5xl">It drafts. You decide.</h2>
                  <p className="mt-4 max-w-xl text-sm leading-relaxed text-[var(--muted)] sm:text-base">
                    Every AI suggestion shows its confidence, reasoning, and data sources. The machine can prepare coverage — it can never decline leave, promote, or discipline a person.
                  </p>

                  {/* Interactive Draft Card */}
                  <div className="mt-6 rounded-2xl border border-[color-mix(in_oklab,var(--primary)_28%,var(--line))] bg-[color-mix(in_oklab,var(--primary)_6%,var(--bg))] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[var(--ink)]">Cover for Abena Owusu · 14–18 Dec</p>
                      <span className="rounded-full bg-[color-mix(in_oklab,var(--accent)_16%,transparent)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent)]">
                        86% confidence
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-[var(--muted)]">
                      Suggested reliever: <strong className="text-[var(--ink)]">Nana Adjei</strong> — same retail unit, current teller credentials, zero overlapping leave.
                    </p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--ink)_10%,transparent)]">
                      <div className="h-full w-[86%] rounded-full bg-gradient-to-r from-[var(--primary)] to-[var(--accent)]" />
                    </div>
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button
                        className="btn slim"
                        type="button"
                        style={approved ? { background: "var(--accent)" } : undefined}
                        onClick={() => setApproved((v) => !v)}
                      >
                        {approved ? (
                          <>
                            <CheckCircle2 size={15} /> Approved by a person
                          </>
                        ) : (
                          <>
                            Human approves <ArrowRight size={14} />
                          </>
                        )}
                      </button>
                      <Link href="/ai" className="text-xs font-semibold text-[var(--primary)] hover:underline">
                        Read AutoPilot rules
                      </Link>
                    </div>
                  </div>
                </div>

                {/* Right: 4-step rollout timeline */}
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] p-6 sm:p-7">
                  <p className="kicker">Launch in minutes</p>
                  <h3 className="display mt-2 text-2xl sm:text-3xl">How institutions go live</h3>
                  <ol className="mt-6 space-y-5">
                    {[
                      ["Sign up & choose your sector", "Pick from 21 working sectors or configure a bespoke institution profile."],
                      ["Brand Studio dresses your workspace", "Upload your logo, pick your colours, and tailor every role & term."],
                      ["Invite your team with personal links", "Every executive, auditor, and employee gets a verified private portal URL."],
                      ["Run with humans on the loop", "Every approval, handover, and readiness change is signed in the audit chain."],
                    ].map(([title, desc], index) => (
                      <li key={title} className="flex items-start gap-4">
                        <span className="display grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--primary)_28%,var(--line))] bg-[color-mix(in_oklab,var(--primary)_12%,var(--surface))] text-lg font-bold text-[var(--primary)]">
                          0{index + 1}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[var(--ink)]">{title}</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">{desc}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 7. SECTOR EXPLORER */}
      <section className="py-20 lg:py-24">
        <div className="pub-wrap">
          <Reveal>
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div>
                <p className="kicker">Industry taxonomy</p>
                <h2 className="display mt-2.5 text-3xl sm:text-5xl lg:text-6xl">Every working sector.</h2>
              </div>
              <div className="relative w-full md:max-w-sm">
                <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  className="field pl-11"
                  placeholder="Search bank, school, hospital, mine, airline…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Search sectors"
                />
              </div>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {results.slice(0, 8).map((sector) => (
                <Link key={sector.slug} href={`/industries/${sector.slug}`} className="pub-card group flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))] px-2.5 py-0.5 text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-[var(--primary)]">
                        {sector.group}
                      </span>
                      <ArrowUpRight size={15} className="text-[var(--muted)] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--primary)]" />
                    </div>
                    <p className="mt-3.5 text-lg font-bold tracking-tight">{sector.name}</p>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{sector.blurb}</p>
                  </div>
                  <p className="mt-4 pt-3 text-xs font-semibold text-[var(--primary)] border-t border-[var(--line)]">
                    View sector pack →
                  </p>
                </Link>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--muted)]">
              <p>{SECTOR_GROUPS.length} sector groups supported out of the box. Flagship packs ship bespoke; every other sector inherits its closest family.</p>
              <Link href="/register" className="font-semibold text-[var(--primary)] hover:underline">
                Configure your institution →
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 8. ROI IMPACT CALCULATOR & SECURITY POSTURE */}
      <section className="py-12 lg:py-20">
        <div className="pub-wrap">
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
            <Reveal>
              <div className="pub-card flex h-full flex-col justify-between p-7 sm:p-9">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="kicker">Impact calculator</p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] px-2.5 py-1 text-xs font-bold text-[var(--accent)]">
                      <TrendingUp size={13} /> ~{impactedRoles} handovers / yr
                    </span>
                  </div>
                  <p className="display pub-gradient-text mt-4 text-4xl font-bold sm:text-6xl">
                    <Count to={savings} prefix="$" />
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                    Estimated annual institutional leakage when a third of regretted attrition results in an unprepared handover, at a blended replacement cost.
                  </p>

                  <div className="mt-7 space-y-5 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] p-5">
                    <label className="block">
                      <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                        <span className="uppercase tracking-[0.12em] text-[var(--muted)]">Workforce size</span>
                        <span className="rounded-md bg-[var(--surface)] px-2 py-0.5 text-sm font-bold text-[var(--ink)]">{people.toLocaleString()} people</span>
                      </div>
                      <input type="range" min={40} max={2000} step={10} value={people} onChange={(event) => setPeople(Number(event.target.value))} />
                    </label>
                    <label className="block">
                      <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                        <span className="uppercase tracking-[0.12em] text-[var(--muted)]">Annual turnover</span>
                        <span className="rounded-md bg-[var(--surface)] px-2 py-0.5 text-sm font-bold text-[var(--ink)]">{turnover}%</span>
                      </div>
                      <input type="range" min={4} max={40} value={turnover} onChange={(event) => setTurnover(Number(event.target.value))} />
                    </label>
                  </div>
                </div>
              </div>
            </Reveal>

            <Reveal delay={0.08}>
              <div className="pub-card flex h-full flex-col justify-between p-7 sm:p-9">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="kicker">Security & Governance</p>
                    <span className="pub-icon-badge !h-9 !w-9">
                      <Lock size={16} />
                    </span>
                  </div>
                  <h3 className="display mt-4 text-3xl sm:text-4xl">The record does not forget.</h3>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                    Built from the ground up for regulated institutions that require strict role isolation, verifiable audit logs, and personal sign-in portals.
                  </p>

                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    {[
                      ["Scoped RBAC", "Server-enforced permissions per role and org unit."],
                      ["Hash-Chained Audit", "Append-only ledger links every event cryptographically."],
                      ["Verified Portals", "Unique personal login URLs with lockout & MFA support."],
                      ["AI Hard Limits", "No auto-declined leave, no automated promotion or discipline."],
                    ].map(([title, desc]) => (
                      <div key={title} className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] p-3.5">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                          <ShieldCheck size={14} className="text-[var(--accent)]" /> {title}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-[var(--line)]">
                  <Link href="/security" className="btn ghost slim">
                    Read the security posture <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 9. PRICING SECTION — Live Dynamic Plan Cards, Currency Converter & Local/Foreign Gateways */}
      <section className="py-20 lg:py-24">
        <div className="pub-wrap">
          <Reveal>
            <div className="mx-auto max-w-2xl text-center">
              <p className="kicker">Pricing</p>
              <h2 className="display mt-2.5 text-3xl sm:text-5xl lg:text-6xl">Start on the sample. Grow into the institution.</h2>
              <p className="mt-3 text-sm text-[var(--muted)] sm:text-base">
                Flexible subscription plans with local (Ghana Cedis / Mobile Money) and foreign-currency (USD, EUR, GBP) checkout, Brand Studio, multi-format exports, and 10 languages built in.
              </p>

              <div className="mt-6 flex flex-col items-center gap-3">
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-sm">
                    <button
                      type="button"
                      className="rounded-full px-5 py-2 text-xs font-bold transition"
                      onClick={() => setAnnual(true)}
                      style={{
                        background: annual ? "var(--primary)" : "transparent",
                        color: annual ? "#ffffff" : "var(--muted)",
                      }}
                    >
                      Annual billing
                    </button>
                    <button
                      type="button"
                      className="rounded-full px-5 py-2 text-xs font-bold transition"
                      onClick={() => setAnnual(false)}
                      style={{
                        background: !annual ? "var(--primary)" : "transparent",
                        color: !annual ? "#ffffff" : "var(--muted)",
                      }}
                    >
                      Monthly billing
                    </button>
                  </div>

                  {billing.fx.allowVisitorSwitch && (
                    <div
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-sm"
                      role="group"
                      aria-label="Display currency"
                    >
                      <span className="inline-flex items-center px-2 text-[var(--muted)]">
                        <Globe2 size={12} />
                      </span>
                      {DISPLAY_CURRENCIES.map((cur) => (
                        <button
                          key={cur.code}
                          type="button"
                          onClick={() => setDisplayCurrency(cur.code)}
                          className="rounded-full px-3 py-1.5 text-xs font-bold transition"
                          style={{
                            background: activeCurrency === cur.code ? "var(--primary)" : "transparent",
                            color: activeCurrency === cur.code ? "#ffffff" : "var(--muted)",
                          }}
                        >
                          {cur.symbol} {cur.code}
                        </button>
                      ))}
                    </div>
                  )}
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
                              ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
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
            </div>

            <div
              className={`mt-10 grid gap-6 ${
                billing.plans.length >= 4
                  ? "md:grid-cols-2 xl:grid-cols-4"
                  : billing.plans.length === 2
                    ? "mx-auto max-w-4xl md:grid-cols-2"
                    : "lg:grid-cols-3"
              }`}
            >
              {billing.plans.map((tier) => {
                const rawAmount = annual ? tier.annualPrice : tier.monthlyPrice;
                const shownAmount = convertCurrencyAmount(rawAmount, tier.currency, activeCurrency, billing.fx);
                const isConverted = rawAmount > 0 && tier.currency.toUpperCase() !== activeCurrency.toUpperCase();
                const canPayNow = rawAmount > 0 && hasLiveGateway;
                return (
                  <article
                    key={tier.id}
                    className="pub-card flex flex-col justify-between p-7 sm:p-8"
                    style={
                      tier.featured
                        ? {
                            borderColor: "var(--primary)",
                            boxShadow: "0 26px 64px color-mix(in oklab, var(--primary) 18%, transparent)",
                            background: "linear-gradient(180deg, color-mix(in oklab, var(--primary) 10%, var(--surface)), var(--surface))",
                          }
                        : undefined
                    }
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold uppercase tracking-[0.14em] text-[var(--primary)]">{tier.name}</p>
                        {tier.badge && (
                          <span
                            className={`rounded-full px-3 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider ${
                              tier.featured
                                ? "bg-[var(--primary)] text-white"
                                : "border border-[var(--line)] bg-[var(--bg)] text-[var(--muted)]"
                            }`}
                          >
                            {tier.badge}
                          </span>
                        )}
                      </div>
                      <div className="mt-4 flex items-baseline gap-2">
                        <p className="display text-4xl font-bold sm:text-5xl">{formatMoney(shownAmount, activeCurrency)}</p>
                        <span className="text-xs font-medium text-[var(--muted)]">
                          {rawAmount <= 0 ? "Free exploration" : annual ? "/ year" : "/ month"}
                        </span>
                      </div>
                      {isConverted && (
                        <p className="mt-1 text-[0.72rem] text-[var(--muted)]">
                          Base price: {formatMoney(rawAmount, tier.currency)} · 1 USD = {billing.fx.usdToGhs} GHS
                        </p>
                      )}
                      <p className="mt-2 text-xs font-semibold text-[var(--accent)]">
                        Up to {tier.seats.toLocaleString()} seats
                      </p>
                      <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{tier.tagline}</p>

                      {tier.entitlements && tier.entitlements.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {tier.entitlements.slice(0, 6).map((key) => {
                            const def = ALL_PLAN_ENTITLEMENTS.find((e) => e.key === key);
                            if (!def) return null;
                            return (
                              <span
                                key={key}
                                className="rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 text-[0.65rem] font-semibold text-[var(--ink)]"
                              >
                                {def.shortLabel}
                              </span>
                            );
                          })}
                          {tier.entitlements.length > 6 && (
                            <span className="rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 text-[0.65rem] font-semibold text-[var(--muted)]">
                              +{tier.entitlements.length - 6} more
                            </span>
                          )}
                        </div>
                      )}

                      <ul className="mt-6 space-y-3 border-t border-[var(--line)] pt-5 text-sm">
                        {tier.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <Check size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {canPayNow ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutPlan(tier);
                          setPayError("");
                        }}
                        className={tier.featured ? "btn mt-8 w-full" : "btn ghost mt-8 w-full"}
                      >
                        {tier.ctaLabel} <ArrowRight size={15} />
                      </button>
                    ) : (
                      <Link
                        href={rawAmount <= 0 ? "/register" : "/book"}
                        className={tier.featured ? "btn mt-8 w-full" : "btn ghost mt-8 w-full"}
                      >
                        {tier.ctaLabel} <ArrowRight size={15} />
                      </Link>
                    )}
                  </article>
                );
              })}
            </div>

            <div className="mt-8 text-center">
              <Link href="/pricing" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--primary)] hover:underline">
                View full plan comparison &amp; capabilities <ArrowRight size={14} />
              </Link>
            </div>
          </Reveal>
        </div>

        {/* Live Local & Foreign Checkout Modal */}
        {checkoutPlan && (
          <div
            className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Subscription Checkout"
          >
            <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-2xl sm:p-7">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                    {checkoutPlan.name} Plan · {annual ? "Annual" : "Monthly"}
                  </p>
                  <h3 className="display mt-1 text-2xl font-bold">
                    {formatMoney(checkoutSettlementAmount, selectedGatewayCurrency)}
                  </h3>
                  {checkoutPlan.currency.toUpperCase() !== selectedGatewayCurrency.toUpperCase() && (
                    <p className="mt-0.5 text-[0.72rem] text-[var(--muted)]">
                      Converted from {formatMoney(checkoutRawAmount, checkoutPlan.currency)} for {HOME_GATEWAY_META[provider].label} ({selectedGatewayCurrency})
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-btn grid"
                  aria-label="Close checkout"
                  onClick={() => setCheckoutPlan(null)}
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={startHomeCheckout} className="mt-4 space-y-3.5">
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                    Choose Payment Method (Local or Foreign)
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {readyProviders.map((prov) => {
                      const meta = HOME_GATEWAY_META[prov];
                      const gwCur = billing.providers[prov].currency;
                      const gwAmt = convertCurrencyAmount(checkoutRawAmount, checkoutPlan.currency, gwCur, billing.fx);
                      return (
                        <button
                          key={prov}
                          type="button"
                          onClick={() => setProvider(prov)}
                          className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                            provider === prov
                              ? "border-[var(--primary)] bg-[var(--primary)]/10 ring-1 ring-[var(--primary)]/25"
                              : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                          }`}
                        >
                          {meta.foreign ? (
                            <Globe2 size={17} className="mt-0.5 shrink-0 text-indigo-600" />
                          ) : prov === "rushpay" ? (
                            <Wallet size={17} className="mt-0.5 shrink-0 text-emerald-600" />
                          ) : (
                            <CreditCard size={17} className="mt-0.5 shrink-0 text-sky-600" />
                          )}
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <strong className="text-xs font-bold">{meta.label}</strong>
                              <span className="rounded-full bg-[var(--bg)] px-1.5 py-0.5 text-[0.6rem] font-bold uppercase text-[var(--muted)]">
                                {meta.foreign ? "Foreign" : "Local"}
                              </span>
                            </span>
                            <span className="block text-[0.68rem] text-[var(--muted)]">{meta.subtitle}</span>
                            <span className="mt-0.5 block text-[0.68rem] font-bold text-[var(--ink)]">
                              {formatMoney(gwAmt, gwCur)}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="field-label">
                  Your Full Name
                  <input className="field" required value={buyerName} onChange={(e) => setBuyerName(e.target.value)} />
                </label>
                <label className="field-label">
                  Organisation Name
                  <input className="field" required value={buyerOrg} onChange={(e) => setBuyerOrg(e.target.value)} />
                </label>
                <label className="field-label">
                  Billing Email
                  <input className="field" type="email" required value={buyerEmail} onChange={(e) => setBuyerEmail(e.target.value)} />
                </label>

                {payError && (
                  <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
                    {payError}
                  </p>
                )}

                <button type="submit" className="btn w-full" disabled={paying}>
                  {paying ? <Loader2 size={15} className="animate-spin" /> : <Lock size={15} />}
                  {paying
                    ? `Connecting to ${HOME_GATEWAY_META[provider].label}...`
                    : `Pay ${formatMoney(checkoutSettlementAmount, selectedGatewayCurrency)} via ${HOME_GATEWAY_META[provider].label}`}
                  <ArrowRight size={15} />
                </button>
              </form>
            </div>
          </div>
        )}
      </section>

      {/* 10. FAQ ACCORDION */}
      <section className="py-16 lg:py-24">
        <div className="pub-wrap">
          <Reveal>
            <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="kicker">Questions & Answers</p>
                <h2 className="display mt-2.5 text-3xl sm:text-5xl">Straight answers before you sign in.</h2>
              </div>
              <Link href="/contact" className="btn ghost slim w-fit">
                Ask another question <ArrowRight size={14} />
              </Link>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                {[
                  [
                    "Does the AI approve or decline leave?",
                    "AutoPilot may suggest optimal cover and prepare a routine recommendation for a manager to review. It never declines leave and never makes promotion, discipline, or termination decisions.",
                  ],
                  [
                    "Can our organisation use its own logo, colours, and name?",
                    "Yes. Every institution can customize its name, logo, cover image, primary/accent/sidebar colours, typography, corner radius, and terminology from Brand Studio — reflected immediately on every employee's dashboard.",
                  ],
                  [
                    "How do personal sign-in portals work?",
                    "Every user receives a unique verified URL (/portal/...) that welcomes them by their organisation name, role, and personal name. Signing out returns them directly to their own portal.",
                  ],
                  [
                    "Are we limited to six industries?",
                    "Not at all. Six flagship packs ship with bespoke terminology and workflows, while 21+ sector groups inherit their closest family pack and let you rename every term.",
                  ],
                ].map(([question, answer], index) => {
                  const open = faq === index;
                  return (
                    <div
                      key={question}
                      className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 py-4 transition hover:border-[color-mix(in_oklab,var(--primary)_35%,var(--line))]"
                    >
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-4 text-left"
                        onClick={() => setFaq(open ? null : index)}
                        aria-expanded={open}
                      >
                        <span className="text-base font-semibold">{question}</span>
                        <ChevronDown
                          size={18}
                          className={`shrink-0 text-[var(--primary)] transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                        />
                      </button>
                      <AnimatePresence initial={false}>
                        {open && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden"
                          >
                            <p className="mt-3 border-t border-[var(--line)] pt-3 text-sm leading-relaxed text-[var(--muted)]">
                              {answer}
                            </p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
            </div>
          </Reveal>
        </div>
      </section>

      {/* 11. FINAL CTA BANNER */}
      <section className="pb-20 pt-8 lg:pb-28">
        <div className="pub-wrap">
          <Reveal>
            <div className="pub-cta-panel px-6 py-16 text-center sm:px-12 sm:py-20">
              <div className="relative z-10 mx-auto max-w-3xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-white/90">
                  <Building2 size={13} /> {listPacks().length} Sector Packs Ready
                </span>
                <h2 className="display mt-6 text-3xl text-white sm:text-6xl lg:text-7xl">
                  Put a name next to every critical chair.
                </h2>
                <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
                  Create your institution&apos;s workspace in under two minutes or step directly into the Meridian Bank sample environment.
                </p>
                <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
                  <Link className="btn px-7 py-3.5 text-sm sm:text-base" href="/register">
                    Start free trial <ArrowRight size={16} />
                  </Link>
                  <Link
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-white/30 bg-white/10 px-7 py-3.5 text-sm font-bold text-white backdrop-blur-md transition hover:bg-white/20 sm:text-base"
                    href="/login"
                  >
                    Enter the sample bank
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </main>
  );
}
