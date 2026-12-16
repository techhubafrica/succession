"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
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
  formatMoney,
  type BillingCycle,
  type PaymentProvider,
  type PublicBillingSummary,
  type SubscriptionPlanCard,
} from "@/lib/payment-types";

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
  const [annual, setAnnual] = useState(true);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  // Paid checkout modal state
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlanCard | null>(null);
  const [provider, setProvider] = useState<PaymentProvider>(
    billing.providers.rushpay.ready && !billing.providers.paystack.ready ? "rushpay" : "paystack",
  );
  const [buyerName, setBuyerName] = useState(userName);
  const [buyerOrg, setBuyerOrg] = useState(orgName);
  const [buyerEmail, setBuyerEmail] = useState(userEmail);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");

  const hasLiveGateway = billing.providers.rushpay.ready || billing.providers.paystack.ready;
  const safeNext = nextPath.startsWith("/app") ? nextPath : "/app";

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
              <span className="display block text-xl font-bold">Aegis</span>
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
            Pick the plan that fits your institution. Start free on Trial &amp; Sandbox or subscribe immediately via RushPay or Paystack to enter your workspace.
          </p>

          {/* Billing cycle switcher */}
          <div className="mt-7 flex flex-col items-center gap-3">
            <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-sm">
              <button
                type="button"
                onClick={() => setAnnual(true)}
                className="rounded-full px-5 py-2 text-xs font-bold transition"
                style={{ background: annual ? "var(--primary)" : "transparent", color: annual ? "#ffffff" : "var(--muted)" }}
              >
                Annual billing
              </button>
              <button
                type="button"
                onClick={() => setAnnual(false)}
                className="rounded-full px-5 py-2 text-xs font-bold transition"
                style={{ background: !annual ? "var(--primary)" : "transparent", color: !annual ? "#ffffff" : "var(--muted)" }}
              >
                Monthly billing
              </button>
            </div>
            {hasLiveGateway && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--muted)]">
                <span>Instant checkout available with:</span>
                {billing.providers.rushpay.ready && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                    <Wallet size={12} /> RushPay
                  </span>
                )}
                {billing.providers.paystack.ready && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 font-semibold text-sky-700 dark:text-sky-300">
                    <CreditCard size={12} /> Paystack
                  </span>
                )}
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
            const amount = annual ? tier.annualPrice : tier.monthlyPrice;
            const isFree = amount <= 0;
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
                    <p className="display text-4xl font-bold sm:text-5xl">{formatMoney(amount, tier.currency)}</p>
                    <span className="text-xs font-medium text-[var(--muted)]">
                      {isFree ? "Free trial" : annual ? "/ year" : "/ month"}
                    </span>
                  </div>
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

      {/* Live Checkout Modal (RushPay & Paystack) */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                  Complete Subscription
                </p>
                <h2 className="display mt-1 text-2xl">
                  {checkoutPlan.name} · {formatMoney(annual ? checkoutPlan.annualPrice : checkoutPlan.monthlyPrice, checkoutPlan.currency)}
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  {annual ? "Annual billing" : "Monthly billing"} · Up to {checkoutPlan.seats.toLocaleString()} seats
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
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Payment Gateway</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {billing.providers.rushpay.ready && (
                    <button
                      type="button"
                      onClick={() => setProvider("rushpay")}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold transition ${
                        provider === "rushpay"
                          ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_12%,var(--surface))] text-[var(--primary)]"
                          : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <Wallet size={15} /> RushPay
                    </button>
                  )}
                  {billing.providers.paystack.ready && (
                    <button
                      type="button"
                      onClick={() => setProvider("paystack")}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold transition ${
                        provider === "paystack"
                          ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_12%,var(--surface))] text-[var(--primary)]"
                          : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <CreditCard size={15} /> Paystack
                    </button>
                  )}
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
                      <Loader2 size={15} className="animate-spin" /> Redirecting to {provider === "rushpay" ? "RushPay" : "Paystack"}…
                    </>
                  ) : (
                    <>
                      Pay {formatMoney(annual ? checkoutPlan.annualPrice : checkoutPlan.monthlyPrice, checkoutPlan.currency)} via{" "}
                      {provider === "rushpay" ? "RushPay" : "Paystack"} <ArrowRight size={15} />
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
