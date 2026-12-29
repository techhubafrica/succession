"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  Globe2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { Modal, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { useWorkspace } from "@/components/workspace/state";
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

const GATEWAY_META: Record<PaymentProvider, { label: string; subtitle: string }> = {
  rushpay: { label: "RushPay", subtitle: "MoMo, Cards, Wallet" },
  paystack: { label: "Paystack", subtitle: "Card, MoMo, Bank" },
  stripe: { label: "Stripe", subtitle: "International Visa, Mastercard, Amex" },
  paypal: { label: "PayPal", subtitle: "PayPal Wallet & Global Cards" },
  flutterwave: { label: "Flutterwave", subtitle: "Foreign Cards, Apple Pay & MoMo" },
};

export function SubscriptionUpgradePanel({ compact = false }: { compact?: boolean }) {
  const { data, user, orgName, activePlan } = useWorkspace();
  const [billing, setBilling] = useState<PublicBillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [annual, setAnnual] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>("GHS");
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  // Checkout modal state
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlanCard | null>(null);
  const [provider, setProvider] = useState<PaymentProvider>("paystack");
  const [buyerName, setBuyerName] = useState(user.displayName);
  const [buyerOrg, setBuyerOrg] = useState(orgName);
  const [buyerEmail, setBuyerEmail] = useState(() => {
    const account = data.users.find((u) => u.id === user.id);
    return account?.email || data.tenant.settings?.contactEmail || "";
  });
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");

  const isAdmin = user.role === "institution_admin";
  const primaryOrgId = data.tenant.id === "ten-meridian" ? "org-meridian" : data.tenant.id;
  const orgRecord = useMemo(
    () => data.platformOrgs?.find((o) => o.id === primaryOrgId || o.id === data.tenant.id),
    [data.platformOrgs, data.tenant.id, primaryOrgId],
  );
  const activeStaffCount = useMemo(
    () => data.people.filter((p) => p.status !== "separated").length,
    [data.people],
  );

  useEffect(() => {
    let alive = true;
    fetch("/api/payments/public?scope=workspace", { credentials: "same-origin", cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!alive) return;
        if (json?.ok && Array.isArray(json.plans)) {
          const summary: PublicBillingSummary = {
            plans: json.plans,
            showPlansOnPublicSite: json.showPlansOnPublicSite !== false,
            providers: json.providers,
            fx: json.fx,
          };
          setBilling(summary);
          setDisplayCurrency(summary.fx.displayCurrency);
          const ready = PROVIDER_ORDER.filter((p) => summary.providers[p]?.ready);
          if (ready[0]) setProvider(ready[0]);
        } else {
          setError(json?.error || "Could not load available subscription plans.");
        }
      })
      .catch(() => {
        if (alive) setError("Could not reach the billing service.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const readyProviders = billing ? PROVIDER_ORDER.filter((p) => billing.providers[p]?.ready) : [];
  const hasLiveGateway = readyProviders.length > 0;
  const activeCurrency: DisplayCurrency = billing
    ? billing.fx.allowVisitorSwitch
      ? displayCurrency
      : billing.fx.displayCurrency
    : "GHS";

  const currentPlanId = (activePlan.id || data.tenant.plan || "standard").toLowerCase();
  const seatLimit = Math.max(activePlan.seats || 0, orgRecord?.seats || 0);

  async function handleSelectPlan(tier: SubscriptionPlanCard) {
    if (!isAdmin) return;
    const rawAmount = annual ? tier.annualPrice : tier.monthlyPrice;
    if (rawAmount > 0 && hasLiveGateway) {
      setPayError("");
      setCheckoutPlan(tier);
      if (!readyProviders.includes(provider) && readyProviders[0]) {
        setProvider(readyProviders[0]);
      }
      return;
    }

    setActivatingId(tier.id);
    setError("");
    setSavedMsg("");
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
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error || "Could not upgrade to the selected plan.");
        setActivatingId(null);
        return;
      }
      setSavedMsg(`Plan updated to ${tier.name}. Reloading your workspace features…`);
      window.setTimeout(() => {
        window.location.reload();
      }, 650);
    } catch {
      setError("Could not reach the billing service. Please try again.");
      setActivatingId(null);
    }
  }

  async function handlePaidCheckout(event: React.FormEvent) {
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
          email: buyerEmail.trim(),
          name: buyerName.trim(),
          orgName: buyerOrg.trim(),
          orgId: orgRecord?.id || data.tenant.id,
          origin: typeof window !== "undefined" ? window.location.origin : "",
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !json?.checkoutUrl) {
        setPayError(json?.error || "Could not initialize payment checkout.");
        setPaying(false);
        return;
      }
      window.location.assign(json.checkoutUrl);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Could not reach payment service.");
      setPaying(false);
    }
  }

  const checkoutRawAmount = checkoutPlan ? (annual ? checkoutPlan.annualPrice : checkoutPlan.monthlyPrice) : 0;
  const selectedGatewayCurrency = billing?.providers[provider]?.currency || "USD";
  const checkoutSettlementAmount =
    checkoutPlan && billing
      ? convertCurrencyAmount(checkoutRawAmount, checkoutPlan.currency, selectedGatewayCurrency, billing.fx)
      : 0;

  return (
    <div className={compact ? "space-y-4" : "console-page studio-page"}>
      {!compact && (
        <PageHead
          icon={<CreditCard size={22} />}
          title="Subscription & Plan Upgrade"
          subtitle={`Manage ${orgName}'s active plan, seat capacity, unlocked workspace modules, and upgrades directly from your dashboard.`}
        />
      )}

      <FlashBanner tone="success" message={savedMsg} onClose={() => setSavedMsg("")} />
      <FlashBanner tone="error" message={error} onClose={() => setError("")} />

      <StatTiles
        items={[
          { label: "Current Plan", value: activePlan.name, note: activePlan.tagline, tone: "blue" },
          {
            label: "Active Seats Used",
            value: seatLimit ? `${activeStaffCount} / ${seatLimit}` : String(activeStaffCount),
            note: "Active employees",
            tone: seatLimit && activeStaffCount >= seatLimit ? "amber" : "green",
          },
          {
            label: "Modules Unlocked",
            value: `${activePlan.entitlements.length} / ${ALL_PLAN_ENTITLEMENTS.length}`,
            note: "Feature entitlements",
            tone: "teal",
          },
          {
            label: "Renewal / Status",
            value: orgRecord?.renewsOn ? orgRecord.renewsOn : "Active",
            note: orgRecord?.status ? `Status: ${orgRecord.status}` : "Workspace active",
            tone: "green",
          },
        ]}
      />

      {!isAdmin && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          Only your Organisation Administrator can complete a plan upgrade. You can review available tiers below.
        </div>
      )}

      <Panel
        title="Compare & Upgrade Subscription Plans"
        icon={<Sparkles size={16} />}
        extra={(
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--bg)] p-1">
              <button
                type="button"
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  !annual ? "bg-[var(--primary)] text-white" : "text-[var(--muted)]"
                }`}
                onClick={() => setAnnual(false)}
              >
                Monthly
              </button>
              <button
                type="button"
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  annual ? "bg-[var(--primary)] text-white" : "text-[var(--muted)]"
                }`}
                onClick={() => setAnnual(true)}
              >
                Annual
              </button>
            </div>

            {billing?.fx.allowVisitorSwitch && (
              <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--bg)] p-1">
                <span className="px-1.5 text-[var(--muted)]"><Globe2 size={12} /></span>
                {DISPLAY_CURRENCIES.map((cur) => (
                  <button
                    key={cur.code}
                    type="button"
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      activeCurrency === cur.code ? "bg-[var(--primary)] text-white" : "text-[var(--muted)]"
                    }`}
                    onClick={() => setDisplayCurrency(cur.code)}
                  >
                    {cur.code}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      >
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--muted)]">
            <Loader2 size={16} className="animate-spin" /> Loading live subscription plans…
          </div>
        ) : !billing || billing.plans.length === 0 ? (
          <p className="py-6 text-sm text-[var(--muted)]">No subscription plans are currently published.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {billing.plans.map((plan) => {
              const isCurrent = plan.id.toLowerCase() === currentPlanId;
              const rawPrice = annual ? plan.annualPrice : plan.monthlyPrice;
              const converted = convertCurrencyAmount(rawPrice, plan.currency, activeCurrency, billing.fx);
              const priceLabel = rawPrice <= 0 ? "Free" : formatMoney(converted, activeCurrency);
              const isUpgrade = (annual ? plan.annualPrice : plan.monthlyPrice) > (annual ? activePlan.annualPrice : activePlan.monthlyPrice);
              const busyThis = activatingId === plan.id;

              return (
                <article
                  key={plan.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                    isCurrent
                      ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_6%,var(--surface))] ring-1 ring-[var(--primary)]/40"
                      : plan.badge
                        ? "border-[var(--primary)]/45 bg-[var(--surface)] shadow-sm"
                        : "border-[var(--line)] bg-[var(--surface)]"
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-[var(--ink)]">{plan.name}</h3>
                      {isCurrent ? (
                        <span className="pill ok">Current Plan</span>
                      ) : plan.badge ? (
                        <span className="pill info">{plan.badge}</span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-[var(--muted)]">{plan.tagline}</p>

                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="text-3xl font-extrabold tracking-tight text-[var(--ink)]">{priceLabel}</span>
                      {rawPrice > 0 && (
                        <span className="text-xs text-[var(--muted)]">/ {annual ? "year" : "month"}</span>
                      )}
                    </div>
                    <p className="mt-1 text-xs font-medium text-[var(--muted)]">
                      Up to {plan.seats.toLocaleString()} seats · {plan.entitlements.length} modules included
                    </p>

                    <ul className="mt-4 space-y-2 border-t border-[var(--line)] pt-4 text-xs">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2 text-[var(--ink)]">
                          <Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 border-t border-[var(--line)] pt-4">
                    {isCurrent ? (
                      <button type="button" className="btn ghost w-full justify-center" disabled>
                        <CheckCircle2 size={15} /> Active on {orgName}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={isUpgrade || Boolean(plan.badge) ? "btn w-full justify-center" : "btn ghost w-full justify-center"}
                        disabled={!isAdmin || Boolean(activatingId)}
                        onClick={() => void handleSelectPlan(plan)}
                      >
                        {busyThis ? (
                          <>
                            <Loader2 size={14} className="animate-spin" /> Upgrading…
                          </>
                        ) : (
                          <>
                            {isUpgrade ? `Upgrade to ${plan.name}` : `Switch to ${plan.name}`}
                            <ArrowUpRight size={14} />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Panel>

      {checkoutPlan && billing && (
        <Modal
          title={`Upgrade to ${checkoutPlan.name}`}
          wide
          onClose={() => {
            if (!paying) setCheckoutPlan(null);
          }}
        >
          <form className="grid gap-4 md:grid-cols-2" onSubmit={handlePaidCheckout}>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/50 p-4 md:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                    {annual ? "Annual Subscription" : "Monthly Subscription"}
                  </p>
                  <h3 className="text-lg font-bold text-[var(--ink)]">{checkoutPlan.name}</h3>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-extrabold text-[var(--ink)]">
                    {formatMoney(checkoutSettlementAmount, selectedGatewayCurrency)}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    Settled via {GATEWAY_META[provider].label} ({selectedGatewayCurrency})
                  </p>
                </div>
              </div>
            </div>

            <div className="field-label md:col-span-2">
              <span>Choose Payment Gateway *</span>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {readyProviders.map((prov) => {
                  const selected = provider === prov;
                  return (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => setProvider(prov)}
                      className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                        selected
                          ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))]"
                          : "border-[var(--line)] bg-[var(--surface)]"
                      }`}
                    >
                      <Wallet size={16} className={selected ? "text-[var(--primary)]" : "text-[var(--muted)]"} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--ink)]">{GATEWAY_META[prov].label}</p>
                        <p className="truncate text-xs text-[var(--muted)]">{GATEWAY_META[prov].subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="field-label">
              Billing Contact Name *
              <input className="field" value={buyerName} onChange={(e) => setBuyerName(e.target.value)} required />
            </label>

            <label className="field-label">
              Organisation Name *
              <input className="field" value={buyerOrg} onChange={(e) => setBuyerOrg(e.target.value)} required />
            </label>

            <label className="field-label md:col-span-2">
              Receipt &amp; Billing Email *
              <input className="field" type="email" value={buyerEmail} onChange={(e) => setBuyerEmail(e.target.value)} required />
            </label>

            {payError && (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)] md:col-span-2">
                <AlertCircle size={15} /> {payError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3 md:col-span-2">
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
                <ShieldCheck size={14} className="text-emerald-600" /> Instant activation after verified payment
              </span>
              <div className="flex items-center gap-2">
                <button type="button" className="btn ghost" disabled={paying} onClick={() => setCheckoutPlan(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn" disabled={paying}>
                  {paying ? <><Loader2 size={14} className="animate-spin" /> Redirecting…</> : <><Building2 size={14} /> Continue to Payment</>}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
