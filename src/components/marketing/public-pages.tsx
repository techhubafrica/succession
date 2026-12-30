"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Ban,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  CreditCard,
  Crown,
  Database,
  Download,
  FileCheck2,
  Fingerprint,
  Gauge,
  Globe2,
  KeyRound,
  Loader2,
  Lock,
  Network,
  Palette,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { PublicShell } from "@/components/marketing/chrome";
import { Reveal } from "@/components/marketing/reveal";
import {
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

function PageHero({
  kicker,
  title,
  subtitle,
  primaryCta = { href: "/register", label: "Start free trial" },
  secondaryCta = { href: "/book", label: "Book a walkthrough" },
}: {
  kicker: string;
  title: string;
  subtitle: string;
  primaryCta?: { href: string; label: string };
  secondaryCta?: { href: string; label: string };
}) {
  return (
    <section className="relative overflow-hidden pb-16 pt-12 lg:pb-20 lg:pt-16">
      <div className="grid-fade pointer-events-none absolute inset-0 opacity-70" />
      <div className="orb pointer-events-none absolute -left-20 -top-12 opacity-60" />
      <div className="orb gold pointer-events-none absolute opacity-55" />
      <div className="pub-wrap relative">
        <div className="mx-auto max-w-5xl text-center">
          <p className="pub-pill hero-in">
            <span className="live-dot" /> {kicker}
          </p>
          <h1 className="display hero-in delay-1 mt-5 text-[2.15rem] sm:mt-6 sm:text-5xl lg:text-7xl">{title}</h1>
          <p className="hero-in delay-2 mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[var(--muted)] sm:text-lg">
            {subtitle}
          </p>
          <div className="hero-in delay-3 mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href={primaryCta.href} className="btn px-6 py-3.5 text-sm sm:text-base">
              {primaryCta.label} <ArrowRight size={16} />
            </Link>
            <Link href={secondaryCta.href} className="btn ghost px-6 py-3.5 text-sm sm:text-base">
              {secondaryCta.label}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function PageCta({
  kicker,
  title,
  body,
}: {
  kicker: string;
  title: string;
  body: string;
}) {
  return (
    <section className="pb-20 pt-8 lg:pb-28">
      <div className="pub-wrap">
        <Reveal>
          <div className="pub-cta-panel px-6 py-14 text-center sm:px-12 sm:py-18">
            <div className="relative z-10 mx-auto max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-xs font-bold uppercase tracking-[0.16em] text-white/90">
                {kicker}
              </span>
              <h2 className="display mt-5 text-3xl text-white sm:text-5xl">{title}</h2>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">{body}</p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Link href="/register" className="btn px-6 py-3.5 text-sm sm:text-base">
                  Start free trial <ArrowRight size={16} />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-full border border-white/30 bg-white/10 px-6 py-3.5 text-sm font-bold text-white backdrop-blur-md transition hover:bg-white/20 sm:text-base"
                >
                  Open sample workspace
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function FeaturesPageView() {
  const modules = [
    {
      icon: Crown,
      badge: "Bench & Continuity",
      title: "Succession Planning",
      body: "Identify critical roles, map incumbents and single-point-of-failure risks, assess competency gaps, and track Ready Now, 1–2 Year, and 3–5 Year successors on a live 9-box.",
      bullets: ["Critical role registry & vacancy risk scores", "Competency gap assessment per successor", "Executive & committee cycle approvals"],
    },
    {
      icon: Gauge,
      badge: "Goal Cascade",
      title: "Performance & OKRs",
      body: "Cascade institutional objectives into weighted individual KPIs with automatic red-amber-green scoring, structured check-ins, 360° feedback, and stage-gated appraisals.",
      bullets: ["Higher-is-better & lower-is-better KPI scoring", "Protected leave pauses evaluation fairness clocks", "Calibration bell-curve & promotion readiness"],
    },
    {
      icon: CalendarClock,
      badge: "Approval Chains",
      title: "Leave & Coverage",
      body: "Publish custom multi-step approval workflows with automatic weekend and holiday exclusion, probation & balance validation, named relievers, and visual pizza-tracker progress.",
      bullets: ["Conditional routes by leave type & duration", "One-click polite nudges to the current approver", "Blackout dates & minimum unit staffing guards"],
    },
    {
      icon: Network,
      badge: "Living Structure",
      title: "Organisation Tree & Messaging",
      body: "Navigate from group headquarters down to every branch, department, or campus. Message entire role cohorts or select specific individuals and groups directly inside the workspace.",
      bullets: ["Live unit merges with member preview", "Single & multi-recipient targeted messaging", "Single & bulk selection delete everywhere"],
    },
    {
      icon: Palette,
      badge: "Live White-Label",
      title: "Brand Studio",
      body: "Customize your organisation's name, logo, cover image, primary/accent/sidebar colours, typography, corner radius, and sector terminology — updated instantaneously for every user.",
      bullets: ["Instant reflection across all staff dashboards", "Verified personal sign-in links (/portal/...)", "Zero redeployment required"],
    },
    {
      icon: Download,
      badge: "Global Operations",
      title: "Multi-Format Exports & 10 Languages",
      body: "Export any table or governance report as CSV, native Excel (.xlsx), or JSON, and switch seamlessly across 10 languages including English, French, Spanish, Arabic (RTL), Swahili, and more.",
      bullets: ["Export buttons across every data module", "Full workspace translation including RTL support", "Audit-ready reporting packs"],
    },
  ];

  return (
    <PublicShell>
      <main>
        <PageHero
          kicker="Product Suite"
          title="The complete operating picture for modern institutions."
          subtitle="Succession, performance, leave, organisation structure, live branding, and human-gated AI — engineered as one cohesive workspace that speaks the exact language of your sector."
        />

        <section className="py-10 lg:py-16">
          <div className="pub-wrap">
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {modules.map((mod, idx) => (
                <Reveal key={mod.title} delay={idx * 0.04}>
                  <article className="pub-card flex h-full flex-col justify-between p-7">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="pub-icon-badge">
                          <mod.icon size={20} />
                        </span>
                        <span className="rounded-full border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_7%,var(--surface))] px-3 py-1 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--primary)]">
                          {mod.badge}
                        </span>
                      </div>
                      <h2 className="display mt-5 text-2xl sm:text-3xl">{mod.title}</h2>
                      <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{mod.body}</p>
                    </div>
                    <ul className="mt-6 space-y-2.5 border-t border-[var(--line)] pt-5 text-xs font-medium text-[var(--ink)]">
                      {mod.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2">
                          <Check size={14} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section className="py-12 lg:py-16">
          <div className="pub-wrap">
            <Reveal>
              <div className="pub-card p-7 sm:p-10">
                <div className="grid items-center gap-8 lg:grid-cols-2">
                  <div>
                    <p className="kicker">Adaptive Vocabulary</p>
                    <h2 className="display mt-2.5 text-3xl sm:text-4xl">One engine. Every sector&apos;s native language.</h2>
                    <p className="mt-3 text-sm leading-relaxed text-[var(--muted)] sm:text-base">
                      Components never hardcode corporate jargon. A bank sees associates, branches, and KPIs; a school sees educators, campuses, and growth plans; a hospital sees clinicians, wards, and shift handovers.
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      ["Banking", "Branch · Teller · KPI · Reliever"],
                      ["Schools", "Campus · Educator · Growth Plan"],
                      ["Healthcare", "Ward · Clinician · Shift Cover"],
                      ["Universities", "Faculty · Lecturer · Sabbatical"],
                    ].map(([sector, terms]) => (
                      <div key={sector} className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] p-4">
                        <p className="text-sm font-bold text-[var(--primary)]">{sector}</p>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{terms}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <PageCta
          kicker="Experience it live"
          title="See every module working together."
          body="Launch a free trial workspace branded with your organisation's name and logo in under two minutes."
        />
      </main>
    </PublicShell>
  );
}

export function AiPageView() {
  const [decision, setDecision] = useState<"pending" | "approved" | "rejected">("pending");

  return (
    <PublicShell>
      <main>
        <PageHero
          kicker="AutoPilot AI"
          title="A draft with its working shown. Never an unsupervised verdict."
          subtitle="AutoPilot accelerates coverage planning, succession readiness checks, and evidence-based review drafts — while enforcing strict governance rules that keep human leaders in command."
          primaryCta={{ href: "/register", label: "Try AutoPilot in trial" }}
          secondaryCta={{ href: "/security", label: "Inspect governance rules" }}
        />

        <section className="py-10 lg:py-16">
          <div className="pub-wrap">
            <div className="grid gap-6 md:grid-cols-3">
              {[
                {
                  icon: Users,
                  title: "Coverage Suggestions",
                  body: "Ranks colleagues in the same operating unit by verified skills, current credentials, workload balance, and leave calendar conflicts before recommending a reliever.",
                },
                {
                  icon: Crown,
                  title: "Successor Briefs",
                  body: "Detects unstaffed benches, single-point-of-failure chairs, and competency gaps — drafting actionable development plans ready for committee review.",
                },
                {
                  icon: FileCheck2,
                  title: "Evidence-Based Drafts",
                  body: "Synthesises KPI actuals, completed check-ins, and peer kudos into objective appraisal notes while explicitly refusing subjective trait language.",
                },
              ].map((card, idx) => (
                <Reveal key={card.title} delay={idx * 0.06}>
                  <article className="pub-card h-full p-7">
                    <span className="pub-icon-badge">
                      <card.icon size={20} />
                    </span>
                    <h2 className="display mt-5 text-2xl sm:text-3xl">{card.title}</h2>
                    <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{card.body}</p>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Guardrails split */}
        <section className="py-12 lg:py-16">
          <div className="pub-wrap">
            <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
              <Reveal>
                <div className="pub-card h-full p-7 sm:p-9">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent)]">
                    <CheckCircle2 size={13} /> What AutoPilot Drafts
                  </span>
                  <h2 className="display mt-4 text-3xl sm:text-4xl">Transparent, cited preparation</h2>
                  <ul className="mt-6 space-y-3.5 text-sm leading-relaxed">
                    {[
                      "Confidence score accompanied by plain-English reasoning bullets.",
                      "Direct links to source records: leave schedules, KPI scores, and credentials.",
                      "One-click Approve or Reject buttons that write your name into the audit chain.",
                      "Zero silent background changes — every mutation waits for confirmation.",
                    ].map((line) => (
                      <li key={line} className="flex items-start gap-2.5">
                        <Check size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>

              <Reveal delay={0.08}>
                <div
                  className="pub-card h-full p-7 sm:p-9"
                  style={{
                    borderColor: "color-mix(in oklab, var(--danger) 30%, var(--line))",
                    background: "color-mix(in oklab, var(--danger) 5%, var(--surface))",
                  }}
                >
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--danger)_14%,transparent)] px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-[var(--danger)]">
                    <Ban size={13} /> Hard Architectural Limits
                  </span>
                  <h2 className="display mt-4 text-3xl sm:text-4xl">Decisions AI can never make</h2>
                  <ul className="mt-6 space-y-3.5 text-sm leading-relaxed">
                    {[
                      "Never automatically declines an employee's leave request.",
                      "Never decides promotions, demotions, compensation, or disciplinary actions.",
                      "Never terminates accounts or modifies statutory protected-leave rules.",
                      "Never sends employee records outside your institution's tenancy boundary.",
                    ].map((line) => (
                      <li key={line} className="flex items-start gap-2.5">
                        <ShieldAlert size={16} className="mt-0.5 shrink-0 text-[var(--danger)]" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* Interactive Draft Sandbox */}
        <section className="py-10 lg:py-16">
          <div className="pub-wrap">
            <Reveal>
              <div className="pub-card w-full p-7 sm:p-10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="kicker">Interactive AI Inbox Card</p>
                    <h2 className="display mt-1.5 text-3xl">Test the human-in-the-loop gate</h2>
                  </div>
                  <span className="rounded-full bg-[color-mix(in_oklab,var(--primary)_14%,transparent)] px-3 py-1 text-xs font-bold text-[var(--primary)]">
                    Confidence · 89%
                  </span>
                </div>
                <div className="mt-6 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] p-5">
                  <p className="font-semibold">Successor nomination draft · Kumasi Branch Manager</p>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    Kumasi Branch is currently a single point of failure. <strong className="text-[var(--ink)]">Nana Adjei</strong> holds 92% competency alignment, completed credit-risk certification, and has zero active leave overlap.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2 text-xs">
                    {["Source: Competency Ratings", "Source: Q4 KPI Actuals (4.4)", "Source: Branch Establishment"].map((src) => (
                      <span key={src} className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 font-medium text-[var(--muted)]">
                        {src}
                      </span>
                    ))}
                  </div>
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      className="btn slim"
                      style={decision === "approved" ? { background: "var(--accent)" } : undefined}
                      onClick={() => setDecision("approved")}
                    >
                      <CheckCircle2 size={15} /> {decision === "approved" ? "Approved & logged in audit" : "Approve nomination"}
                    </button>
                    <button
                      type="button"
                      className="btn ghost slim"
                      onClick={() => setDecision("rejected")}
                    >
                      {decision === "rejected" ? "Declined — logged to audit" : "Reject draft"}
                    </button>
                    {decision !== "pending" && (
                      <button type="button" className="text-xs font-semibold text-[var(--muted)] underline" onClick={() => setDecision("pending")}>
                        Reset demo
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <PageCta
          kicker="Human-led intelligence"
          title="Put explainable AI inside your institution."
          body="Try AutoPilot on live sample balances, critical roles, and appraisals today."
        />
      </main>
    </PublicShell>
  );
}

const GATEWAY_META: Record<PaymentProvider, { label: string; subtitle: string; foreign: boolean }> = {
  rushpay: { label: "RushPay", subtitle: "MoMo, Cards, Wallet", foreign: false },
  paystack: { label: "Paystack", subtitle: "Card, MoMo, Bank", foreign: false },
  stripe: { label: "Stripe", subtitle: "International Visa, Mastercard, Amex", foreign: true },
  paypal: { label: "PayPal", subtitle: "PayPal Wallet & Global Cards", foreign: true },
  flutterwave: { label: "Flutterwave", subtitle: "Foreign Cards, Apple Pay & MoMo", foreign: true },
};

const PROVIDER_ORDER: PaymentProvider[] = ["paystack", "rushpay", "stripe", "paypal", "flutterwave"];

export function PricingPageView() {
  const [annual, setAnnual] = useState(false);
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
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>(DEFAULT_FX_SETTINGS.displayCurrency);

  // Live checkout modal state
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
        setBilling({
          plans: Array.isArray(data.plans) ? data.plans : [],
          showPlansOnPublicSite: data.showPlansOnPublicSite !== false,
          fx,
          providers,
        });
        setDisplayCurrency(fx.displayCurrency);
        const firstReady = PROVIDER_ORDER.find((p) => providers[p]?.ready);
        if (firstReady) setProvider(firstReady);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const readyProviders = PROVIDER_ORDER.filter((p) => billing.providers[p]?.ready);
  const hasLiveGateway = readyProviders.length > 0;
  const activeCurrency: DisplayCurrency = billing.fx.allowVisitorSwitch
    ? displayCurrency
    : billing.fx.displayCurrency;

  async function startCheckout(event: React.FormEvent) {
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

  const comparison = [
    ["Sample Meridian Bank sandbox", true, true, true],
    ["Custom organisation name, logo & colours", true, true, true],
    ["Verified personal sign-in links (/portal/...)", true, true, true],
    ["10 workspace languages (incl. Arabic RTL)", true, true, true],
    ["CSV, Excel (.xlsx) & JSON exports", true, true, true],
    ["Multi-step leave & workflow builder", false, true, true],
    ["9-Box succession & competency framework", false, true, true],
    ["Targeted single & multi-recipient messaging", false, true, true],
    ["Custom domain & white-label footer removal", false, false, true],
    ["Dedicated Postgres, SSO & residency SLA", false, false, true],
  ] as const;

  const checkoutRawAmount = checkoutPlan ? (annual ? checkoutPlan.annualPrice : checkoutPlan.monthlyPrice) : 0;
  const selectedGatewayCurrency = billing.providers[provider]?.currency || "USD";
  const checkoutSettlementAmount = checkoutPlan
    ? convertCurrencyAmount(checkoutRawAmount, checkoutPlan.currency, selectedGatewayCurrency, billing.fx)
    : 0;

  return (
    <PublicShell>
      <main>
        <PageHero
          kicker="Transparent Plans"
          title="Start on the sample. Grow into the entire institution."
          subtitle="Clear subscription plans supporting both local (Ghana Cedis / Mobile Money) and international foreign-currency payments (USD, EUR, GBP cards & PayPal)."
          primaryCta={{ href: "/register", label: "Start free trial" }}
          secondaryCta={{ href: "/book", label: "Request enterprise quote" }}
        />

        {!billing.showPlansOnPublicSite || billing.plans.length === 0 ? (
          <section className="pb-20 pt-2">
            <div className="pub-wrap">
              <div className="pub-card mx-auto max-w-2xl p-8 text-center sm:p-10">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--primary)]">
                  Tailored Institutional Packages
                </p>
                <h2 className="display mt-2 text-2xl font-bold sm:text-3xl">
                  Custom pricing for your organisation
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--muted)] sm:text-base">
                  Public plan cards are currently paused while our team tailors packages directly for each institution. Book a quick walkthrough or reach out to get pricing matched to your headcount and branches.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <Link href="/book" className="btn">
                    Book a walkthrough <ArrowRight size={15} />
                  </Link>
                  <Link href="/contact" className="btn ghost">
                    Contact our team
                  </Link>
                </div>
              </div>
            </div>
          </section>
        ) : (
        <section className="pb-16 pt-2">
          <div className="pub-wrap">
            <div className="mb-10 flex flex-col items-center gap-3">
              <div className="flex flex-wrap items-center justify-center gap-3">
                <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-sm">
                  <button
                    type="button"
                    onClick={() => setAnnual(false)}
                    className="rounded-full px-5 py-2 text-xs font-bold transition"
                    style={{ background: !annual ? "var(--primary)" : "transparent", color: !annual ? "#ffffff" : "var(--muted)" }}
                  >
                    Monthly billing
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnnual(true)}
                    className="rounded-full px-5 py-2 text-xs font-bold transition"
                    style={{ background: annual ? "var(--primary)" : "transparent", color: annual ? "#ffffff" : "var(--muted)" }}
                  >
                    Annual billing
                  </button>
                </div>

                {billing.fx.allowVisitorSwitch && (
                  <div
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-sm"
                    role="group"
                    aria-label="Display currency"
                  >
                    <span className="inline-flex items-center gap-1 px-2 text-[0.68rem] font-bold uppercase tracking-wider text-[var(--muted)]">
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
                    const meta = GATEWAY_META[prov];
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
                        {meta.label}
                        <span className="opacity-75">({billing.providers[prov].currency})</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Dynamic Subscription Plan Cards */}
            <div className={`grid gap-6 ${billing.plans.length >= 4 ? "md:grid-cols-2 xl:grid-cols-4" : billing.plans.length === 2 ? "md:grid-cols-2 max-w-4xl mx-auto" : "lg:grid-cols-3"}`}>
              {billing.plans.map((tier) => {
                const rawAmount = annual ? tier.annualPrice : tier.monthlyPrice;
                const shownAmount = convertCurrencyAmount(rawAmount, tier.currency, activeCurrency, billing.fx);
                const isConverted = rawAmount > 0 && tier.currency.toUpperCase() !== activeCurrency.toUpperCase();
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
                      <ul className="mt-6 space-y-3 border-t border-[var(--line)] pt-5 text-sm">
                        {tier.features.map((item) => (
                          <li key={item} className="flex items-start gap-2.5">
                            <Check size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Link
                      href={`/register?plan=${encodeURIComponent(tier.id)}`}
                      className={tier.featured ? "btn mt-8 w-full" : "btn ghost mt-8 w-full"}
                    >
                      {tier.ctaLabel} <ArrowRight size={15} />
                    </Link>
                  </article>
                );
              })}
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
                          Converted from {formatMoney(checkoutRawAmount, checkoutPlan.currency)} for {GATEWAY_META[provider].label} ({selectedGatewayCurrency})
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

                  <form onSubmit={startCheckout} className="mt-4 space-y-3.5">
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                        Choose Payment Method (Local or Foreign)
                      </p>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {readyProviders.map((prov) => {
                          const meta = GATEWAY_META[prov];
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
                                <Globe2 size={17} className="mt-0.5 shrink-0 text-orange-600" />
                              ) : prov === "rushpay" ? (
                                <Wallet size={17} className="mt-0.5 shrink-0 text-emerald-700" />
                              ) : (
                                <CreditCard size={17} className="mt-0.5 shrink-0 text-emerald-600" />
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
                      <input
                        className="field"
                        required
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                      />
                    </label>
                    <label className="field-label">
                      Organisation Name
                      <input
                        className="field"
                        required
                        value={buyerOrg}
                        onChange={(e) => setBuyerOrg(e.target.value)}
                      />
                    </label>
                    <label className="field-label">
                      Billing Email
                      <input
                        className="field"
                        type="email"
                        required
                        value={buyerEmail}
                        onChange={(e) => setBuyerEmail(e.target.value)}
                      />
                    </label>

                    {payError && (
                      <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
                        {payError}
                      </p>
                    )}

                    <button type="submit" className="btn w-full" disabled={paying}>
                      {paying ? <Loader2 size={15} className="animate-spin" /> : <Lock size={15} />}
                      {paying
                        ? `Connecting to ${GATEWAY_META[provider].label}...`
                        : `Pay ${formatMoney(checkoutSettlementAmount, selectedGatewayCurrency)} via ${GATEWAY_META[provider].label}`}
                      <ArrowRight size={15} />
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* Feature comparison table */}
            <Reveal>
              <div className="pub-card mt-16 overflow-hidden">
                <div className="border-b border-[var(--line)] px-6 py-5 sm:px-8">
                  <p className="kicker">Plan Comparison</p>
                  <h2 className="display mt-1 text-3xl">Compare every capability</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_70%,var(--surface))]">
                        <th className="px-6 py-4 font-semibold">Capability</th>
                        <th className="px-6 py-4 text-center font-semibold">Trial</th>
                        <th className="px-6 py-4 text-center font-bold text-[var(--primary)]">Growth</th>
                        <th className="px-6 py-4 text-center font-semibold">Enterprise</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {comparison.map(([feature, trial, growth, ent]) => (
                        <tr key={feature} className="hover:bg-[color-mix(in_oklab,var(--primary)_4%,transparent)]">
                          <td className="px-6 py-3.5 font-medium">{feature}</td>
                          {[trial, growth, ent].map((on, i) => (
                            <td key={i} className="px-6 py-3.5 text-center">
                              {on ? (
                                <span className="inline-grid h-6 w-6 place-items-center rounded-full bg-[color-mix(in_oklab,var(--accent)_16%,transparent)] text-[var(--accent)]">
                                  <Check size={14} />
                                </span>
                              ) : (
                                <span className="text-[var(--muted)]">—</span>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
        )}

        <PageCta
          kicker="No credit card required"
          title="Explore your workspace today."
          body="Start with the free trial or schedule a 30-minute walkthrough tailored to your institution."
        />
      </main>
    </PublicShell>
  );
}

export function SecurityPageView() {
  const pillars = [
    {
      icon: Lock,
      title: "Scoped Role-Based Access",
      body: "Permissions are checked in both the UI and every Server Action. Supervisors only see their units; employees only see themselves; sensitive flight-risk notes stay restricted to HR and leadership.",
    },
    {
      icon: Fingerprint,
      title: "Hash-Chained Audit Ledger",
      body: "Every approval, brand update, deletion, and role change appends a cryptographically linked hash referencing the previous entry — exposing tampering immediately.",
    },
    {
      icon: KeyRound,
      title: "Signed Sessions & Lockout",
      body: "Sessions are stored in HTTP-only HMAC-SHA256 signed cookies. Accounts automatically lock for 10 minutes after five consecutive failed login attempts, with MFA enforcement on platform admin accounts.",
    },
    {
      icon: Building2,
      title: "Verified Personal Portals",
      body: "Each user receives a unique sign-in URL displaying their institution's logo, verified role, and personal name — preventing phishing confusion and returning them to their own portal on sign-out.",
    },
    {
      icon: Database,
      title: "Isolated Governance & Postgres",
      body: "Platform super-administrators manage subscriptions and health without viewing tenant employee records. Built for PostgreSQL with TLS auto-negotiation and strict tenancy boundaries.",
    },
    {
      icon: ShieldCheck,
      title: "Safe Assets & AI Guardrails",
      body: "SVG uploads are rejected to prevent script injection. AutoPilot is architecturally prevented from auto-declining leave or issuing disciplinary or promotion decisions.",
    },
  ];

  return (
    <PublicShell>
      <main>
        <PageHero
          kicker="Security & Trust"
          title="Scoped, signed, and append-only by design."
          subtitle="Institutions rely on Workforce Development & Continuity for executive continuity and employee records. Every layer — from authentication and personal portals to audit hashing — is built for accountability."
          primaryCta={{ href: "/book", label: "Request security briefing" }}
          secondaryCta={{ href: "/features", label: "Explore capabilities" }}
        />

        <section className="py-10 lg:py-16">
          <div className="pub-wrap">
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {pillars.map((pillar, idx) => (
                <Reveal key={pillar.title} delay={idx * 0.04}>
                  <article className="pub-card h-full p-7">
                    <span className="pub-icon-badge">
                      <pillar.icon size={20} />
                    </span>
                    <h2 className="display mt-5 text-2xl">{pillar.title}</h2>
                    <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{pillar.body}</p>
                  </article>
                </Reveal>
              ))}
            </div>

            <Reveal>
              <div className="pub-card mt-12 p-7 sm:p-10">
                <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_0.8fr]">
                  <div>
                    <p className="kicker">Compliance Alignment</p>
                    <h2 className="display mt-2 text-3xl sm:text-4xl">Ready for regional and global frameworks</h2>
                    <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                      Controls are structured to support GDPR, Ghana Data Protection Act (Act 843), ISO 27001, SOC 2, and HIPAA-aligned healthcare institutions, with full audit log exports in CSV, Excel, and JSON.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {["GDPR", "Ghana Act 843", "ISO 27001", "SOC 2 Controls", "HMAC-SHA256", "TLS Postgres"].map((badge) => (
                      <div key={badge} className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_68%,var(--surface))] px-3.5 py-3 text-xs font-bold">
                        <ShieldCheck size={15} className="shrink-0 text-[var(--accent)]" />
                        <span>{badge}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <PageCta
          kicker="Trust & Transparency"
          title="Need a deeper architecture walkthrough?"
          body="Schedule a session with our engineering team to review tenancy isolation, Postgres deployment, and audit verification."
        />
      </main>
    </PublicShell>
  );
}
