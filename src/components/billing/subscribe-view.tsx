"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  Globe2,
  Loader2,
  LogOut,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { ShieldMark, useColorMode } from "@/components/marketing/chrome";
import {
  ALL_PLAN_ENTITLEMENTS,
  DISPLAY_CURRENCIES,
  convertCurrencyAmount,
  formatMoney,
  type BillingCycle,
  type DisplayCurrency,
  type PaymentProvider,
  type PublicBillingSummary,
  type SubscriptionPlanCard,
} from "@/lib/payment-types";

const PROVIDER_ORDER: PaymentProvider[] = ["paystack", "rushpay", "stripe", "paypal", "flutterwave"];

const GATEWAY_META: Record<PaymentProvider, { label: string; subtitle: string; foreign: boolean }> = {
  rushpay: { label: "RushPay", subtitle: "MoMo, Cards, Wallet", foreign: false },
  paystack: { label: "Paystack", subtitle: "Card, MoMo, Bank", foreign: false },
  stripe: { label: "Stripe", subtitle: "International Visa, Mastercard, Amex", foreign: true },
  paypal: { label: "PayPal", subtitle: "PayPal Wallet & Global Cards", foreign: true },
  flutterwave: { label: "Flutterwave", subtitle: "Foreign Cards, Apple Pay & MoMo", foreign: true },
};

const SYSTEM_AUTH_BRAND = {
  primary: "#D76909",
  accent: "#1F8A4C",
  secondary: "#172620",
};

type Props = {
  billing: PublicBillingSummary;
  userName: string;
  userEmail: string;
  orgName: string;
  orgId: string;
  nextPath: string;
};

export function SubscribeView({ billing, userName, userEmail, orgName, orgId, nextPath }: Props) {
  const { mode } = useColorMode();
  const [annual, setAnnual] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>(billing.fx.displayCurrency);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const readyProviders = PROVIDER_ORDER.filter((p) => billing.providers[p]?.ready);
  const hasLiveGateway = readyProviders.length > 0;
  const activeCurrency: DisplayCurrency = billing.fx.allowVisitorSwitch
    ? displayCurrency
    : billing.fx.displayCurrency;

  // Paid checkout modal state
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlanCard | null>(null);
  const [provider, setProvider] = useState<PaymentProvider>(readyProviders[0] ?? "paystack");
  const [buyerName, setBuyerName] = useState(userName);
  const [buyerOrg, setBuyerOrg] = useState(orgName);
  const [buyerEmail, setBuyerEmail] = useState(userEmail);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");

  useEffect(() => {
    const requestedPlan = new URLSearchParams(window.location.search).get("plan")?.trim().toLowerCase();
    if (!requestedPlan) return;
    const matched = billing.plans.find((p) => p.id.toLowerCase() === requestedPlan);
    if (matched && hasLiveGateway && (matched.monthlyPrice > 0 || matched.annualPrice > 0)) {
      setCheckoutPlan(matched);
    }
  }, [billing.plans, hasLiveGateway]);

  const safeNext = nextPath.startsWith("/app") ? nextPath : "/app";
  const checkoutRawAmount = checkoutPlan ? (annual ? checkoutPlan.annualPrice : checkoutPlan.monthlyPrice) : 0;
  const selectedGatewayCurrency = billing.providers[provider]?.currency || "USD";
  const checkoutSettlementAmount = checkoutPlan
    ? convertCurrencyAmount(checkoutRawAmount, checkoutPlan.currency, selectedGatewayCurrency, billing.fx)
    : 0;

  async function activatePlanDirect(tier: SubscriptionPlanCard) {
    setActivatingId(tier.id);
    setError("");
    try {
      const res = await fetch("/api/payments/activate-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          planId: tier.id,
          billingCycle: annual ? "annual" : "monthly",
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.error || "Could not activate the selected plan.");
        setActivatingId(null);
        return;
      }
      window.location.assign(safeNext);
    } catch {
      setError("Could not reach the billing service. Please try again.");
      setActivatingId(null);
    }
  }

  async function startPaidCheckout(event: React.FormEvent) {
    event.preventDefault();
    if (!checkoutPlan || paying) return;
    setPaying(true);
    setPayError("");
    const cycle: BillingCycle = annual ? "annual" : "monthly";
    try {
      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          provider,
          planId: checkoutPlan.id,
          billingCycle: cycle,
          email: buyerEmail,
          name: buyerName,
          orgName: buyerOrg,
          orgId,
          origin: typeof window !== "undefined" ? window.location.origin : "",
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.checkoutUrl) {
        setPayError(data?.error || "Could not initialize checkout. Please try again.");
        setPaying(false);
        return;
      }
      window.location.assign(data.checkoutUrl);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Could not reach payment service.");
      setPaying(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store" }).catch(() => null);
    window.location.assign("/login");
  }

  return (
    <ThemeScope slug="generic" mode={mode} brand={SYSTEM_AUTH_BRAND} className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* Top onboarding header */}
      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[var(--surface)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-2xl ring-1 ring-[var(--line)]">
              <ShieldMark className="h-10 w-10" />
            </div>
            <div className="leading-tight">
              <span className="display block text-base font-bold sm:text-lg">Workforce Development &amp; Continuity</span>
              <span className="block text-[0.68rem] font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
                Final Step · Choose Subscription Plan
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--bg)] px-3.5 py-1.5 text-xs sm:inline-flex">
              <Building2 size={13} className="text-[var(--primary)]" />
              <span className="font-semibold text-[var(--ink)]">{orgName}</span>
              <span className="text-[var(--muted)]">·</span>
              <span className="text-[var(--muted)]">{userEmail}</span>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="btn ghost slim !text-xs"
            >
              <LogOut size={13} /> Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        {/* Progress banner */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="mx-auto max-w-3xl text-center"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={14} /> Account Created for {orgName}
          </span>
          <h1 className="display mt-4 text-3xl sm:text-5xl">
            Select your subscription plan to unlock your dashboard.
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)] sm:text-base">
            Pick the plan that fits your institution. Start free on Trial &amp; Sandbox or subscribe immediately using local or international payment methods.
          </p>

          {/* Billing cycle & currency switchers */}
          <div className="mt-7 flex flex-col items-center gap-3">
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
                <span>Instant checkout available with:</span>
                {readyProviders.map((prov) => {
                  const meta = GATEWAY_META[prov];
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
        </motion.div>

        {error && (
          <div className="mx-auto mt-6 flex max-w-2xl items-center gap-2.5 rounded-2xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]" role="alert">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Dynamic Subscription Plan Cards */}
        <div className={`mt-10 grid gap-6 ${billing.plans.length >= 4 ? "md:grid-cols-2 xl:grid-cols-4" : billing.plans.length === 2 ? "mx-auto max-w-4xl md:grid-cols-2" : "lg:grid-cols-3"}`}>
          {billing.plans.map((tier, index) => {
            const rawAmount = annual ? tier.annualPrice : tier.monthlyPrice;
            const shownAmount = convertCurrencyAmount(rawAmount, tier.currency, activeCurrency, billing.fx);
            const isFree = rawAmount <= 0;
            const isConverted = !isFree && tier.currency.toUpperCase() !== activeCurrency.toUpperCase();
            const requiresOnlinePay = !isFree && hasLiveGateway;
            const busy = activatingId === tier.id;

            return (
              <motion.article
                key={tier.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: index * 0.06 }}
                className="flex flex-col justify-between rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-7 shadow-sm transition hover:shadow-xl sm:p-8"
                style={
                  tier.featured
                    ? {
                        borderColor: "var(--primary)",
                        boxShadow: "0 24px 60px color-mix(in oklab, var(--primary) 18%, transparent)",
                        background: "linear-gradient(180deg, color-mix(in oklab, var(--primary) 9%, var(--surface)), var(--surface))",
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
                      {isFree ? "Free trial" : annual ? "/ year" : "/ month"}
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
                      {tier.entitlements.map((key) => {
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
                    </div>
                  )}

                  <ul className="mt-5 space-y-2.5 border-t border-[var(--line)] pt-5 text-sm">
                    {tier.features.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8">
                  {requiresOnlinePay ? (
                    <button
                      type="button"
                      disabled={Boolean(activatingId)}
                      onClick={() => {
                        setCheckoutPlan(tier);
                        setPayError("");
                      }}
                      className={`${tier.featured ? "btn" : "btn ghost"} w-full justify-center !min-h-[48px] !rounded-xl font-semibold`}
                    >
                      <CreditCard size={15} />
                      <span>Choose {tier.name} &amp; Pay</span>
                      <ArrowRight size={15} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(activatingId)}
                      onClick={() => void activatePlanDirect(tier)}
                      className={`${tier.featured || isFree ? "btn" : "btn ghost"} w-full justify-center !min-h-[48px] !rounded-xl font-semibold`}
                    >
                      {busy ? (
                        <>
                          <Loader2 size={15} className="animate-spin" />
                          <span>Activating {tier.name}…</span>
                        </>
                      ) : (
                        <>
                          <Sparkles size={15} />
                          <span>{isFree ? `Start ${tier.name} & Enter Dashboard` : `Start 14-Day ${tier.name} Trial`}</span>
                          <ArrowRight size={15} />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>

        <p className="mt-8 text-center text-xs text-[var(--muted)]">
          <ShieldCheck size={14} className="mr-1 inline-block text-[var(--accent)]" />
          You can upgrade or switch your plan anytime. Every payment is verified directly with your selected gateway.
        </p>
      </main>

      {/* Live Checkout Modal (Local + Foreign Gateways) */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                  Complete Subscription
                </p>
                <h2 className="display mt-1 text-2xl">
                  {checkoutPlan.name} · {formatMoney(checkoutSettlementAmount, selectedGatewayCurrency)}
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  {annual ? "Annual billing" : "Monthly billing"} · Up to {checkoutPlan.seats.toLocaleString()} seats
                  {checkoutPlan.currency.toUpperCase() !== selectedGatewayCurrency.toUpperCase()
                    ? ` · Base: ${formatMoney(checkoutRawAmount, checkoutPlan.currency)}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="icon-btn grid"
                aria-label="Close checkout"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={startPaidCheckout} className="mt-5 space-y-3.5">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Payment Gateway (Local &amp; Foreign)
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
                        className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                          provider === prov
                            ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_12%,var(--surface))] text-[var(--primary)]"
                            : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {meta.foreign ? (
                          <Globe2 size={15} className="mt-0.5 shrink-0" />
                        ) : prov === "rushpay" ? (
                          <Wallet size={15} className="mt-0.5 shrink-0" />
                        ) : (
                          <CreditCard size={15} className="mt-0.5 shrink-0" />
                        )}
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 font-bold">
                            {meta.label}
                            <span className="rounded-full bg-[var(--bg)] px-1.5 py-0.5 text-[0.58rem] uppercase text-[var(--muted)]">
                              {meta.foreign ? "Foreign" : "Local"}
                            </span>
                          </span>
                          <span className="block text-[0.65rem] text-[var(--muted)]">{meta.subtitle}</span>
                          <span className="mt-0.5 block font-bold text-[var(--ink)]">{formatMoney(gwAmt, gwCur)}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="field-label">
                Full Name
                <input className="field" required value={buyerName} onChange={(e) => setBuyerName(e.target.value)} />
              </label>
              <label className="field-label">
                Organisation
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

              <div className="space-y-2 pt-2">
                <button type="submit" disabled={paying} className="btn w-full justify-center !min-h-[46px] !rounded-xl">
                  {paying ? (
                    <>
                      <Loader2 size={15} className="animate-spin" /> Redirecting to {GATEWAY_META[provider].label}…
                    </>
                  ) : (
                    <>
                      Pay {formatMoney(checkoutSettlementAmount, selectedGatewayCurrency)} via{" "}
                      {GATEWAY_META[provider].label} <ArrowRight size={15} />
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={paying}
                  onClick={() => setCheckoutPlan(null)}
                  className="btn ghost w-full justify-center !min-h-[42px] !rounded-xl !text-xs"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ThemeScope>
  );
}
