"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Lock,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { Face, PageHead, ProgressBar, StatTiles } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { platformOrgAction } from "@/lib/suite-actions";
import { TODAY } from "@/lib/scope";
import {
  ALL_PLAN_ENTITLEMENTS,
  DEFAULT_SUBSCRIPTION_PLANS,
  formatMoney,
  slugifyPlanId,
  type PaymentTransactionRecord,
  type PlanEntitlementKey,
  type PublicPaymentConfig,
  type SubscriptionPlanCard,
} from "@/lib/payment-types";
import type { PlatformAccount, Snapshot } from "@/lib/types";

type Runner = (pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }>) => Promise<boolean>;

function planDisplayName(planId: string, plans: SubscriptionPlanCard[]): string {
  const match = plans.find((p) => p.id === planId);
  if (match) return match.name;
  if (planId === "trial") return "Starter";
  if (planId === "growth") return "Growth";
  if (planId === "enterprise") return "Enterprise";
  return planId;
}

function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function plusYear(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
}

function StatusPill({ status }: { status: PlatformAccount["status"] }) {
  const cls = status === "active" ? "ok" : status === "suspended" ? "bad" : "wait";
  return <span className={`pill ${cls}`}>{status}</span>;
}

type BillingTab = "plans" | "gateways" | "organisations" | "transactions";

export function PlatformBillingHub({
  orgs,
  lapsed,
  due,
  canWrite,
  onRun,
  initialTab = "plans",
}: {
  orgs: PlatformAccount[];
  lapsed: PlatformAccount[];
  due: PlatformAccount[];
  canWrite: boolean;
  onRun: Runner;
  initialTab?: BillingTab;
}) {
  const [tab, setTab] = useState<BillingTab>(initialTab);
  const [annualPreview, setAnnualPreview] = useState(false);
  const [editingPlans, setEditingPlans] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [config, setConfig] = useState<PublicPaymentConfig | null>(null);
  const [transactions, setTransactions] = useState<PaymentTransactionRecord[]>([]);
  const [canEditBilling, setCanEditBilling] = useState(canWrite);

  // Editable 3 plan cards
  const [plans, setPlans] = useState<SubscriptionPlanCard[]>(DEFAULT_SUBSCRIPTION_PLANS);
  const [savingPlans, setSavingPlans] = useState(false);
  const [plansMsg, setPlansMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // RushPay gateway fields
  const [rushpayEnabled, setRushpayEnabled] = useState(false);
  const [rushpayMode, setRushpayMode] = useState<"sandbox" | "live">("sandbox");
  const [rushpayApiBase, setRushpayApiBase] = useState("https://core.rushpay.cash");
  const [rushpayApiKey, setRushpayApiKey] = useState("");
  const [rushpayWebhookSecret, setRushpayWebhookSecret] = useState("");
  const [rushpayCurrency, setRushpayCurrency] = useState("GHS");
  const [showRushKey, setShowRushKey] = useState(false);
  const [testingRush, setTestingRush] = useState(false);
  const [rushTestMsg, setRushTestMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Paystack gateway fields
  const [paystackEnabled, setPaystackEnabled] = useState(false);
  const [paystackMode, setPaystackMode] = useState<"test" | "live">("test");
  const [paystackPublicKey, setPaystackPublicKey] = useState("");
  const [paystackSecretKey, setPaystackSecretKey] = useState("");
  const [paystackWebhookSecret, setPaystackWebhookSecret] = useState("");
  const [paystackCurrency, setPaystackCurrency] = useState("GHS");
  const [showPaySecret, setShowPaySecret] = useState(false);
  const [testingPaystack, setTestingPaystack] = useState(false);
  const [paystackTestMsg, setPaystackTestMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const [savingGateways, setSavingGateways] = useState(false);
  const [gatewayMsg, setGatewayMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [verifyingRef, setVerifyingRef] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [origin, setOrigin] = useState("https://succession.techhubafrica.org");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
      const qTab = new URLSearchParams(window.location.search).get("tab");
      if (qTab === "plans" || qTab === "gateways" || qTab === "organisations" || qTab === "transactions") {
        setTab(qTab);
      }
    }
  }, []);

  const hydrate = useCallback((cfg: PublicPaymentConfig) => {
    setConfig(cfg);
    setPlans(cfg.plans);
    setRushpayEnabled(cfg.rushpayEnabled);
    setRushpayMode(cfg.rushpayMode);
    setRushpayApiBase(cfg.rushpayApiBase || "https://core.rushpay.cash");
    setRushpayApiKey("");
    setRushpayWebhookSecret("");
    setRushpayCurrency(cfg.rushpayCurrency || "GHS");

    setPaystackEnabled(cfg.paystackEnabled);
    setPaystackMode(cfg.paystackMode);
    setPaystackPublicKey(cfg.paystackPublicKey || "");
    setPaystackSecretKey("");
    setPaystackWebhookSecret("");
    setPaystackCurrency(cfg.paystackCurrency || "GHS");
  }, []);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch("/api/payments/config", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) {
        setLoadError(data?.error || "Could not load billing configuration.");
        return;
      }
      setCanEditBilling(Boolean(data.canEdit));
      hydrate(data.config);
      setTransactions(data.transactions ?? []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load billing configuration.");
    } finally {
      setLoading(false);
    }
  }, [hydrate]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  async function saveGateways(event: React.FormEvent) {
    event.preventDefault();
    if (!canEditBilling || savingGateways) return;
    setSavingGateways(true);
    setGatewayMsg(null);
    try {
      const res = await fetch("/api/payments/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          action: "saveGateways",
          payload: {
            rushpayEnabled,
            rushpayMode,
            rushpayApiBase,
            rushpayApiKey,
            rushpayWebhookSecret,
            rushpayCurrency,
            paystackEnabled,
            paystackMode,
            paystackPublicKey,
            paystackSecretKey,
            paystackWebhookSecret,
            paystackCurrency,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) {
        setGatewayMsg({ tone: "err", text: data?.error || "Could not save payment gateways." });
        return;
      }
      hydrate(data.config);
      setGatewayMsg({
        tone: "ok",
        text: "Payment gateway credentials saved securely. Enabled gateways are immediately active on the subscription checkout.",
      });
    } catch (err) {
      setGatewayMsg({ tone: "err", text: err instanceof Error ? err.message : "Save failed." });
    } finally {
      setSavingGateways(false);
    }
  }

  async function testRushpay() {
    setTestingRush(true);
    setRushTestMsg(null);
    try {
      const res = await fetch("/api/payments/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "testRushpay",
          payload: { rushpayApiBase, rushpayApiKey },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) setRushTestMsg({ tone: "err", text: data?.error || "RushPay check failed." });
      else {
        setRushpayMode(data.mode);
        setRushTestMsg({ tone: "ok", text: data.message });
      }
    } catch (err) {
      setRushTestMsg({ tone: "err", text: err instanceof Error ? err.message : "RushPay check failed." });
    } finally {
      setTestingRush(false);
    }
  }

  async function testPaystack() {
    setTestingPaystack(true);
    setPaystackTestMsg(null);
    try {
      const res = await fetch("/api/payments/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "testPaystack",
          payload: { paystackSecretKey },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) setPaystackTestMsg({ tone: "err", text: data?.error || "Paystack check failed." });
      else {
        setPaystackMode(data.mode);
        setPaystackTestMsg({ tone: "ok", text: data.message });
      }
    } catch (err) {
      setPaystackTestMsg({ tone: "err", text: err instanceof Error ? err.message : "Paystack check failed." });
    } finally {
      setTestingPaystack(false);
    }
  }

  function addNewPlanCard() {
    const nextNum = plans.length + 1;
    const newId = slugifyPlanId(`custom-plan-${nextNum}-${Date.now().toString(36).slice(-3)}`, nextNum);
    const created: SubscriptionPlanCard = {
      id: newId,
      name: `Custom Plan ${nextNum}`,
      tagline: "Tailored institutional plan with custom seat capacity and module access.",
      badge: "New Tier",
      monthlyPrice: 750,
      annualPrice: 7500,
      currency: "GHS",
      seats: 300,
      featured: false,
      ctaLabel: `Subscribe to Plan ${nextNum}`,
      features: [
        "Up to 300 staff seats included",
        "Succession Planning & AI Random Selector",
        "Performance appraisals & OKRs",
        "Institution Email & Direct Messaging",
      ],
      entitlements: [
        "core_workspace",
        "leave_management",
        "performance_okrs",
        "succession_ai",
        "brand_studio",
        "messaging_invites",
        "analytics_reports",
      ],
    };
    setPlans((prev) => [...prev, created]);
    setEditingPlans(true);
    setPlansMsg({ tone: "ok", text: "New plan card added below — customize its name, price, features, and access permissions, then click Save Plans." });
  }

  function removePlanCard(index: number) {
    if (plans.length <= 1) return;
    const target = plans[index];
    if (!window.confirm(`Remove the "${target.name}" plan card? Click Save Plans afterwards to apply.`)) return;
    setPlans((prev) => prev.filter((_, i) => i !== index));
  }

  function togglePlanEntitlement(planIndex: number, key: PlanEntitlementKey) {
    if (key === "core_workspace") return;
    setPlans((prev) =>
      prev.map((p, i) => {
        if (i !== planIndex) return p;
        const has = (p.entitlements ?? []).includes(key);
        const nextEnts = has
          ? p.entitlements.filter((k) => k !== key)
          : [...(p.entitlements ?? ["core_workspace"]), key];
        return { ...p, entitlements: nextEnts };
      }),
    );
  }

  async function savePlans(event: React.FormEvent) {
    event.preventDefault();
    if (!canEditBilling || savingPlans) return;
    setSavingPlans(true);
    setPlansMsg(null);
    try {
      const res = await fetch("/api/payments/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action: "savePlans", payload: { plans } }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) {
        setPlansMsg({ tone: "err", text: data?.error || "Could not save plans." });
        return;
      }
      hydrate(data.config);
      setEditingPlans(false);
      setPlansMsg({
        tone: "ok",
        text: `Saved ${data.config.plans.length} subscription plan card${data.config.plans.length === 1 ? "" : "s"} and their live workspace access rules.`,
      });
    } catch (err) {
      setPlansMsg({ tone: "err", text: err instanceof Error ? err.message : "Could not save plans." });
    } finally {
      setSavingPlans(false);
    }
  }

  async function verifyTransaction(reference: string) {
    setVerifyingRef(reference);
    try {
      await fetch(`/api/payments/verify?ref=${encodeURIComponent(reference)}`, { cache: "no-store" });
      await loadBilling();
    } finally {
      setVerifyingRef(null);
    }
  }

  async function copyVal(key: string, val: string) {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  }

  const activeCount = orgs.filter((o) => o.status === "active").length;
  const paidTxCount = transactions.filter((t) => t.status === "completed").length;

  return (
    <div className="space-y-5">
      <PageHead
        icon={<CreditCard size={22} />}
        title="Subscriptions & Payments"
        subtitle="Manage your 3 subscription plan cards, configure RushPay and Paystack payment gateways, and monitor organisation renewals and transactions."
        actions={
          <ExportMenu
            getData={() => ({
              filename: "platform-subscriptions",
              sheetName: "Subscriptions",
              headers: ["Organisation", "Plan", "Status", "Used Seats", "Total Seats", "Renews On"],
              rows: orgs.map((o) => [o.name, planDisplayName(o.plan, plans), o.status, o.usedSeats, o.seats, o.renewsOn]),
            })}
          />
        }
      />

      <StatTiles
        items={[
          { label: "Active Plans", value: String(activeCount), tone: "green" },
          { label: "Due in 60 Days", value: String(due.length), tone: due.length ? "amber" : "green" },
          {
            label: "Active Gateways",
            value: `${(config?.rushpayReady ? 1 : 0) + (config?.paystackReady ? 1 : 0)} / 2`,
            tone: config?.rushpayReady || config?.paystackReady ? "teal" : "amber",
          },
          { label: "Verified Payments", value: String(paidTxCount), tone: "blue" },
        ]}
      />

      {/* Section Tabs */}
      <div className="flex flex-nowrap gap-2 overflow-x-auto border-b border-[var(--line)] pb-3 sm:flex-wrap" role="tablist">
        {[
          { id: "plans" as const, label: "Subscription Plans (3 Cards)", icon: Layers },
          {
            id: "gateways" as const,
            label: "Payment Methods (RushPay & Paystack)",
            icon: Wallet,
            badge: (config?.rushpayReady ? 1 : 0) + (config?.paystackReady ? 1 : 0),
          },
          { id: "organisations" as const, label: "Organisation Renewals", icon: CreditCard, badge: orgs.length },
          { id: "transactions" as const, label: "Transactions", icon: Receipt, badge: transactions.length },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? "bg-[var(--primary)] text-white shadow-sm"
                  : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <Icon size={14} />
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[0.65rem] ${
                    active ? "bg-white/20 text-white" : "bg-[var(--primary)]/10 text-[var(--primary)]"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading && (
        <div className="panel flex items-center justify-center gap-2 py-8 text-sm text-[var(--muted)]">
          <Loader2 size={16} className="animate-spin text-[var(--primary)]" />
          Loading billing &amp; gateway settings...
        </div>
      )}

      {loadError && (
        <div className="panel flex items-center justify-between gap-3 text-sm text-[var(--danger)]">
          <span>{loadError}</span>
          <button type="button" className="btn ghost slim" onClick={() => void loadBilling()}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* ==================== TAB 1: 3 SUBSCRIPTION PLAN CARDS ==================== */}
      {!loading && tab === "plans" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1">
              <button
                type="button"
                onClick={() => setAnnualPreview(false)}
                className="rounded-full px-4 py-1.5 text-xs font-bold transition"
                style={{ background: !annualPreview ? "var(--primary)" : "transparent", color: !annualPreview ? "#fff" : "var(--muted)" }}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setAnnualPreview(true)}
                className="rounded-full px-4 py-1.5 text-xs font-bold transition"
                style={{ background: annualPreview ? "var(--primary)" : "transparent", color: annualPreview ? "#fff" : "var(--muted)" }}
              >
                Annual
              </button>
            </div>

            {canEditBilling && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn ghost slim"
                  onClick={addNewPlanCard}
                >
                  <Plus size={14} /> Add New Plan Card
                </button>
                <button
                  type="button"
                  className={editingPlans ? "btn ghost slim" : "btn slim"}
                  onClick={() => setEditingPlans((v) => !v)}
                >
                  <Edit3 size={14} /> {editingPlans ? "Close Plan Editor" : `Edit Plans (${plans.length})`}
                </button>
              </div>
            )}
          </div>

          {plansMsg && (
            <div
              className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs sm:text-sm ${
                plansMsg.tone === "ok"
                  ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                  : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
              }`}
            >
              {plansMsg.tone === "ok" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertCircle size={16} className="mt-0.5 shrink-0" />}
              <span>{plansMsg.text}</span>
            </div>
          )}

          {/* Dynamic Subscription Plan Cards */}
          <div className={`grid gap-5 ${plans.length >= 4 ? "md:grid-cols-2 xl:grid-cols-4" : "lg:grid-cols-3"}`}>
            {plans.map((card, idx) => {
              const price = annualPreview ? card.annualPrice : card.monthlyPrice;
              return (
                <motion.article
                  key={card.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, delay: idx * 0.05 }}
                  className="relative flex flex-col justify-between rounded-3xl border p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                  style={
                    card.featured
                      ? {
                          borderColor: "var(--primary)",
                          background: "linear-gradient(180deg, color-mix(in oklab, var(--primary) 10%, var(--surface)), var(--surface))",
                          boxShadow: "0 20px 44px color-mix(in oklab, var(--primary) 16%, transparent)",
                        }
                      : {
                          borderColor: "var(--line)",
                          background: "var(--surface)",
                        }
                  }
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
                        {card.name}
                      </span>
                      {card.badge && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider ${
                            card.featured
                              ? "bg-[var(--primary)] text-white"
                              : "border border-[var(--line)] bg-[var(--bg)] text-[var(--muted)]"
                          }`}
                        >
                          {card.badge}
                        </span>
                      )}
                    </div>

                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="display text-4xl font-bold text-[var(--ink)]">
                        {formatMoney(price, card.currency)}
                      </span>
                      <span className="text-xs text-[var(--muted)]">
                        {price <= 0 ? "Free trial" : annualPreview ? "/ year" : "/ month"}
                      </span>
                    </div>

                    <p className="mt-2 text-xs font-semibold text-[var(--accent)]">
                      Up to {card.seats.toLocaleString()} seats · {(card.entitlements ?? []).length} module pack{(card.entitlements ?? []).length === 1 ? "" : "s"}
                    </p>
                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--muted)]">{card.tagline}</p>

                    {/* Active capability access badges */}
                    <div className="mt-4 flex flex-wrap gap-1">
                      {(card.entitlements ?? []).map((key) => {
                        const def = ALL_PLAN_ENTITLEMENTS.find((e) => e.key === key);
                        if (!def) return null;
                        return (
                          <span
                            key={key}
                            className="rounded-full border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 text-[0.62rem] font-semibold text-[var(--ink)]"
                          >
                            {def.shortLabel}
                          </span>
                        );
                      })}
                    </div>

                    <ul className="mt-4 space-y-2 border-t border-[var(--line)] pt-4 text-xs">
                      {card.features.map((feat, fi) => (
                        <li key={fi} className="flex items-start gap-2 text-[var(--ink)]">
                          <Check size={14} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 flex items-center justify-between gap-2 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
                    <span>
                      {orgs.filter((o) => o.plan === card.id).length} org
                      {orgs.filter((o) => o.plan === card.id).length === 1 ? "" : "s"} on this tier
                    </span>
                    <span className="font-semibold text-[var(--primary)]">{card.ctaLabel}</span>
                  </div>
                </motion.article>
              );
            })}
          </div>

          {/* Dynamic Plan Cards & Capabilities Editor */}
          {editingPlans && canEditBilling && (
            <form onSubmit={savePlans} className="panel space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[var(--ink)]">
                    Add, Edit &amp; Configure Plan Cards ({plans.length})
                  </h3>
                  <p className="text-xs text-[var(--muted)]">
                    Define pricing, seat caps, feature bullets, and exact workspace access permissions for each plan. Changes sync live to /pricing, /subscribe, and workspace access enforcement.
                  </p>
                </div>
                <button type="button" className="btn ghost slim" onClick={addNewPlanCard}>
                  <Plus size={14} /> Add Another Plan Card
                </button>
              </div>
              <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
                {plans.map((card, index) => (
                  <div
                    key={card.id}
                    className="space-y-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                        Card {index + 1} · {card.id}
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 rounded accent-[var(--primary)]"
                            checked={card.featured}
                            onChange={(e) =>
                              setPlans((prev) =>
                                prev.map((p, i) => (i === index ? { ...p, featured: e.target.checked } : p)),
                              )
                            }
                          />
                          Highlight
                        </label>
                        {plans.length > 1 && (
                          <button
                            type="button"
                            className="icon-btn grid text-[var(--danger)]"
                            title="Delete plan card"
                            aria-label={`Delete ${card.name}`}
                            onClick={() => removePlanCard(index)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="field-label">
                        Plan Name
                        <input
                          className="field"
                          required
                          value={card.name}
                          onChange={(e) =>
                            setPlans((prev) => prev.map((p, i) => (i === index ? { ...p, name: e.target.value } : p)))
                          }
                        />
                      </label>
                      <label className="field-label">
                        Badge
                        <input
                          className="field"
                          value={card.badge ?? ""}
                          onChange={(e) =>
                            setPlans((prev) => prev.map((p, i) => (i === index ? { ...p, badge: e.target.value } : p)))
                          }
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="field-label">
                        Monthly Price
                        <input
                          className="field"
                          type="number"
                          min={0}
                          step="0.01"
                          value={card.monthlyPrice}
                          onChange={(e) =>
                            setPlans((prev) =>
                              prev.map((p, i) => (i === index ? { ...p, monthlyPrice: Number(e.target.value) } : p)),
                            )
                          }
                        />
                      </label>
                      <label className="field-label">
                        Annual Price
                        <input
                          className="field"
                          type="number"
                          min={0}
                          step="0.01"
                          value={card.annualPrice}
                          onChange={(e) =>
                            setPlans((prev) =>
                              prev.map((p, i) => (i === index ? { ...p, annualPrice: Number(e.target.value) } : p)),
                            )
                          }
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="field-label">
                        Currency
                        <select
                          className="field"
                          value={card.currency}
                          onChange={(e) =>
                            setPlans((prev) => prev.map((p, i) => (i === index ? { ...p, currency: e.target.value } : p)))
                          }
                        >
                          <option value="GHS">GHS (GH₵)</option>
                          <option value="USD">USD ($)</option>
                          <option value="NGN">NGN (₦)</option>
                          <option value="KES">KES</option>
                          <option value="ZAR">ZAR</option>
                        </select>
                      </label>
                      <label className="field-label">
                        Included Seats
                        <input
                          className="field"
                          type="number"
                          min={1}
                          value={card.seats}
                          onChange={(e) =>
                            setPlans((prev) =>
                              prev.map((p, i) => (i === index ? { ...p, seats: Number(e.target.value) } : p)),
                            )
                          }
                        />
                      </label>
                    </div>
                    <label className="field-label">
                      CTA Button Label
                      <input
                        className="field"
                        value={card.ctaLabel}
                        onChange={(e) =>
                          setPlans((prev) => prev.map((p, i) => (i === index ? { ...p, ctaLabel: e.target.value } : p)))
                        }
                      />
                    </label>
                    <label className="field-label">
                      Description
                      <textarea
                        className="field min-h-14"
                        value={card.tagline}
                        onChange={(e) =>
                          setPlans((prev) => prev.map((p, i) => (i === index ? { ...p, tagline: e.target.value } : p)))
                        }
                      />
                    </label>
                    <label className="field-label">
                      Display Features (one per line)
                      <textarea
                        className="field min-h-20 text-xs"
                        value={card.features.join("\n")}
                        onChange={(e) =>
                          setPlans((prev) =>
                            prev.map((p, i) =>
                              i === index
                                ? { ...p, features: e.target.value.split("\n").map((l) => l.trim()).filter(Boolean) }
                                : p,
                            ),
                          )
                        }
                      />
                    </label>

                    {/* Per-Plan Enforced Workspace Access & Capabilities */}
                    <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                      <p className="flex items-center gap-1.5 text-[0.7rem] font-bold uppercase tracking-[0.12em] text-[var(--primary)]">
                        <Lock size={12} /> What This Plan Can Access &amp; Do
                      </p>
                      <div className="grid gap-1.5">
                        {ALL_PLAN_ENTITLEMENTS.map((ent) => {
                          const enabled = ent.alwaysIncluded || (card.entitlements ?? []).includes(ent.key);
                          return (
                            <label
                              key={ent.key}
                              className={`flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1 text-xs transition ${
                                enabled ? "bg-[color-mix(in_oklab,var(--primary)_7%,transparent)]" : "opacity-75 hover:opacity-100"
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded accent-[var(--primary)]"
                                checked={enabled}
                                disabled={ent.alwaysIncluded}
                                onChange={() => togglePlanEntitlement(index, ent.key)}
                              />
                              <span className="min-w-0 leading-snug">
                                <strong className="block text-[var(--ink)]">{ent.shortLabel}</strong>
                                <span className="block text-[0.68rem] text-[var(--muted)]">{ent.description}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className="btn" disabled={savingPlans}>
                  {savingPlans ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                  {savingPlans ? "Saving plans..." : `Save All ${plans.length} Subscription Plan${plans.length === 1 ? "" : "s"}`}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ==================== TAB 2: RUSHPAY & PAYSTACK GATEWAY CONFIG ==================== */}
      {!loading && tab === "gateways" && (
        <form onSubmit={saveGateways} className="space-y-5">
          <div className="grid gap-5 xl:grid-cols-2">
            {/* RUSHPAY CONFIGURATION CARD */}
            <section className="panel space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-600/15 text-emerald-600">
                      <Sparkles size={17} />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-[var(--ink)]">RushPay</h3>
                      <p className="text-xs text-[var(--muted)]">Mobile Money, Cards, Gift Cards &amp; RushPay Wallet</p>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`pill ${config?.rushpayReady ? "ok" : "wait"}`}>
                    {config?.rushpayReady ? `Active (${config.rushpayMode})` : "Not Active"}
                  </span>
                  <a
                    href="https://rushpay.cash/api-docs"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                  >
                    API Docs <ExternalLink size={12} />
                  </a>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[var(--ink)]">Enable RushPay on subscription checkout</span>
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-[var(--primary)]"
                  checked={rushpayEnabled}
                  disabled={!canEditBilling}
                  onChange={(e) => setRushpayEnabled(e.target.checked)}
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="field-label">
                  Environment Mode
                  <select
                    className="field"
                    disabled={!canEditBilling}
                    value={rushpayMode}
                    onChange={(e) => setRushpayMode(e.target.value === "live" ? "live" : "sandbox")}
                  >
                    <option value="sandbox">Sandbox (rp_test_...)</option>
                    <option value="live">Live Production (rp_...)</option>
                  </select>
                </label>

                <label className="field-label">
                  Currency
                  <select
                    className="field"
                    disabled={!canEditBilling}
                    value={rushpayCurrency}
                    onChange={(e) => setRushpayCurrency(e.target.value)}
                  >
                    <option value="GHS">GHS (Ghana Cedi)</option>
                  </select>
                </label>
              </div>

              <label className="field-label">
                RushPay Core API Base URL
                <input
                  className="field font-mono text-xs"
                  disabled={!canEditBilling}
                  value={rushpayApiBase}
                  onChange={(e) => setRushpayApiBase(e.target.value)}
                  placeholder="https://core.rushpay.cash"
                />
              </label>

              <label className="field-label">
                Merchant API Key (X-API-Key)
                <div className="relative">
                  <input
                    className="field pr-10 font-mono text-xs"
                    type={showRushKey ? "text" : "password"}
                    disabled={!canEditBilling}
                    autoComplete="new-password"
                    value={rushpayApiKey}
                    onChange={(e) => setRushpayApiKey(e.target.value)}
                    placeholder={
                      config?.hasRushpayApiKey
                        ? "Encrypted & saved — leave blank to keep current key"
                        : "rp_test_... or rp_..."
                    }
                  />
                  <button
                    type="button"
                    aria-label="Toggle RushPay API key"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)]"
                    onClick={() => setShowRushKey((v) => !v)}
                  >
                    {showRushKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>

              <label className="field-label">
                Webhook Signing Secret (X-RushPay-Signature · HMAC-SHA256)
                <input
                  className="field font-mono text-xs"
                  type="password"
                  disabled={!canEditBilling}
                  autoComplete="new-password"
                  value={rushpayWebhookSecret}
                  onChange={(e) => setRushpayWebhookSecret(e.target.value)}
                  placeholder={
                    config?.hasRushpayWebhookSecret
                      ? "Encrypted & saved — leave blank to keep"
                      : "whsec_..."
                  }
                />
              </label>

              <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3 text-xs">
                <div className="flex items-center justify-between gap-2 text-[var(--muted)]">
                  <span>RushPay Webhook Endpoint (paste in RushPay Developers)</span>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                    onClick={() => void copyVal("rush-wh", `${origin}/api/payments/webhook/rushpay`)}
                  >
                    {copiedKey === "rush-wh" ? <Check size={12} /> : <Copy size={12} />}
                    {copiedKey === "rush-wh" ? "Copied" : "Copy"}
                  </button>
                </div>
                <code className="mt-1 block break-all font-mono text-[0.72rem] text-[var(--ink)]">
                  {origin}/api/payments/webhook/rushpay
                </code>
              </div>

              {rushTestMsg && (
                <div
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                    rushTestMsg.tone === "ok"
                      ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                      : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                  }`}
                >
                  {rushTestMsg.tone === "ok" ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <AlertCircle size={14} className="mt-0.5 shrink-0" />}
                  <span>{rushTestMsg.text}</span>
                </div>
              )}

              {canEditBilling && (
                <button
                  type="button"
                  className="btn ghost slim"
                  disabled={testingRush}
                  onClick={() => void testRushpay()}
                >
                  {testingRush ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                  {testingRush ? "Testing RushPay..." : "Test RushPay Connection"}
                </button>
              )}
            </section>

            {/* PAYSTACK CONFIGURATION CARD */}
            <section className="panel space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-500/15 text-sky-600">
                    <CreditCard size={17} />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-[var(--ink)]">Paystack</h3>
                    <p className="text-xs text-[var(--muted)]">Cards, Mobile Money, Bank Transfers &amp; Apple Pay</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`pill ${config?.paystackReady ? "ok" : "wait"}`}>
                    {config?.paystackReady ? `Active (${config.paystackMode})` : "Not Active"}
                  </span>
                  <a
                    href="https://paystack.com/docs/api/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                  >
                    API Docs <ExternalLink size={12} />
                  </a>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[var(--ink)]">Enable Paystack on subscription checkout</span>
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-[var(--primary)]"
                  checked={paystackEnabled}
                  disabled={!canEditBilling}
                  onChange={(e) => setPaystackEnabled(e.target.checked)}
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="field-label">
                  Environment Mode
                  <select
                    className="field"
                    disabled={!canEditBilling}
                    value={paystackMode}
                    onChange={(e) => setPaystackMode(e.target.value === "live" ? "live" : "test")}
                  >
                    <option value="test">Test Mode (sk_test_...)</option>
                    <option value="live">Live Mode (sk_live_...)</option>
                  </select>
                </label>

                <label className="field-label">
                  Currency
                  <select
                    className="field"
                    disabled={!canEditBilling}
                    value={paystackCurrency}
                    onChange={(e) => setPaystackCurrency(e.target.value)}
                  >
                    <option value="GHS">GHS (Ghana Cedi)</option>
                    <option value="NGN">NGN (Nigerian Naira)</option>
                    <option value="USD">USD (US Dollar)</option>
                    <option value="KES">KES (Kenyan Shilling)</option>
                    <option value="ZAR">ZAR (South African Rand)</option>
                  </select>
                </label>
              </div>

              <label className="field-label">
                Paystack Public Key
                <input
                  className="field font-mono text-xs"
                  disabled={!canEditBilling}
                  value={paystackPublicKey}
                  onChange={(e) => setPaystackPublicKey(e.target.value)}
                  placeholder="pk_test_... or pk_live_..."
                />
              </label>

              <label className="field-label">
                Paystack Secret Key (Authorization: Bearer)
                <div className="relative">
                  <input
                    className="field pr-10 font-mono text-xs"
                    type={showPaySecret ? "text" : "password"}
                    disabled={!canEditBilling}
                    autoComplete="new-password"
                    value={paystackSecretKey}
                    onChange={(e) => setPaystackSecretKey(e.target.value)}
                    placeholder={
                      config?.hasPaystackSecretKey
                        ? "Encrypted & saved — leave blank to keep current secret"
                        : "sk_test_... or sk_live_..."
                    }
                  />
                  <button
                    type="button"
                    aria-label="Toggle Paystack secret key"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)]"
                    onClick={() => setShowPaySecret((v) => !v)}
                  >
                    {showPaySecret ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>

              <label className="field-label">
                Webhook Secret (Optional — defaults to Secret Key for HMAC-SHA512)
                <input
                  className="field font-mono text-xs"
                  type="password"
                  disabled={!canEditBilling}
                  autoComplete="new-password"
                  value={paystackWebhookSecret}
                  onChange={(e) => setPaystackWebhookSecret(e.target.value)}
                  placeholder={
                    config?.hasPaystackWebhookSecret
                      ? "Encrypted & saved — leave blank to keep"
                      : "Optional override"
                  }
                />
              </label>

              <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3 text-xs">
                <div className="flex items-center justify-between gap-2 text-[var(--muted)]">
                  <span>Paystack Webhook URL (paste in Paystack Settings → API Keys &amp; Webhooks)</span>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                    onClick={() => void copyVal("pay-wh", `${origin}/api/payments/webhook/paystack`)}
                  >
                    {copiedKey === "pay-wh" ? <Check size={12} /> : <Copy size={12} />}
                    {copiedKey === "pay-wh" ? "Copied" : "Copy"}
                  </button>
                </div>
                <code className="mt-1 block break-all font-mono text-[0.72rem] text-[var(--ink)]">
                  {origin}/api/payments/webhook/paystack
                </code>
              </div>

              {paystackTestMsg && (
                <div
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                    paystackTestMsg.tone === "ok"
                      ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                      : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                  }`}
                >
                  {paystackTestMsg.tone === "ok" ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <AlertCircle size={14} className="mt-0.5 shrink-0" />}
                  <span>{paystackTestMsg.text}</span>
                </div>
              )}

              {canEditBilling && (
                <button
                  type="button"
                  className="btn ghost slim"
                  disabled={testingPaystack}
                  onClick={() => void testPaystack()}
                >
                  {testingPaystack ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                  {testingPaystack ? "Testing Paystack..." : "Test Paystack Connection"}
                </button>
              )}
            </section>
          </div>

          {gatewayMsg && (
            <div
              className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs sm:text-sm ${
                gatewayMsg.tone === "ok"
                  ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                  : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
              }`}
            >
              {gatewayMsg.tone === "ok" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertCircle size={16} className="mt-0.5 shrink-0" />}
              <span>{gatewayMsg.text}</span>
            </div>
          )}

          {canEditBilling && (
            <div>
              <button type="submit" className="btn" disabled={savingGateways}>
                {savingGateways ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                {savingGateways ? "Saving payment gateways..." : "Save Payment Gateway Configuration"}
              </button>
            </div>
          )}
        </form>
      )}

      {/* ==================== TAB 3: ORGANISATION RENEWALS ==================== */}
      {!loading && tab === "organisations" && (
        <div className="suite-card overflow-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Organisation</th>
                <th>Plan</th>
                <th>Status</th>
                <th>Seat Utilisation</th>
                <th>Renews</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {orgs.map((org) => {
                const pct = org.seats ? Math.round((org.usedSeats / org.seats) * 100) : 0;
                return (
                  <tr key={org.id}>
                    <td>
                      <span className="inline-flex items-center gap-2.5">
                        {org.logoUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img className="org-logo" src={org.logoUrl} alt="" />
                        ) : (
                          <Face name={org.name} mark="place" size={32} />
                        )}
                        <span className="font-semibold">{org.name}</span>
                      </span>
                    </td>
                    <td>
                      {canWrite ? (
                        <select
                          className="field"
                          aria-label={`Plan for ${org.name}`}
                          value={org.plan}
                          onChange={(event) =>
                            void onRun(
                              platformOrgAction({
                                id: org.id,
                                plan: event.target.value as PlatformAccount["plan"],
                              }),
                            )
                          }
                        >
                          {plans.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                          {!plans.some((p) => p.id === org.plan) && (
                            <option value={org.plan}>{planDisplayName(org.plan, plans)}</option>
                          )}
                        </select>
                      ) : (
                        <span className="pill muted">{planDisplayName(org.plan, plans)}</span>
                      )}
                    </td>
                    <td>
                      <StatusPill status={org.status} />
                    </td>
                    <td style={{ minWidth: 145 }}>
                      <div className="text-xs font-semibold">
                        {org.usedSeats} / {org.seats} ({pct}%)
                      </div>
                      <div className="mt-1">
                        <ProgressBar value={pct} color={pct >= 85 ? "#F59E0B" : "#2563EB"} height={5} />
                      </div>
                    </td>
                    <td>
                      <span
                        className={
                          org.renewsOn < TODAY ? "pill bad" : org.renewsOn <= addDays(TODAY, 60) ? "pill wait" : "text-sm"
                        }
                      >
                        {org.renewsOn}
                        {org.renewsOn < TODAY ? " · lapsed" : org.renewsOn <= addDays(TODAY, 60) ? " · due" : ""}
                      </span>
                    </td>
                    <td>
                      {canWrite && (
                        <button
                          type="button"
                          className="btn ghost slim"
                          onClick={() =>
                            void onRun(
                              platformOrgAction({
                                id: org.id,
                                renewsOn: plusYear(org.renewsOn < TODAY ? TODAY : org.renewsOn),
                              }),
                            )
                          }
                        >
                          Record renewal
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ==================== TAB 4: PAYMENT TRANSACTIONS ==================== */}
      {!loading && tab === "transactions" && (
        <div className="suite-card space-y-3 overflow-auto">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--ink)]">Recent RushPay &amp; Paystack Transactions</h3>
            <button type="button" className="btn ghost slim" onClick={() => void loadBilling()}>
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
          {transactions.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--muted)]">
              No payment transactions recorded yet. Once an organisation checks out via RushPay or Paystack, every transaction appears here.
            </p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Customer / Org</th>
                  <th>Plan</th>
                  <th>Gateway</th>
                  <th>Amount</th>
                  <th>Reference</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="text-xs text-[var(--muted)]">{new Date(tx.createdAt).toLocaleString()}</td>
                    <td className="text-xs">
                      <strong className="block text-[var(--ink)]">{tx.orgName || tx.customerName || "—"}</strong>
                      <span className="text-[var(--muted)]">{tx.customerEmail}</span>
                    </td>
                    <td className="text-xs font-semibold">
                      {tx.planName} ({tx.billingCycle})
                    </td>
                    <td>
                      <span className="pill muted uppercase">{tx.provider}</span>
                    </td>
                    <td className="text-xs font-bold">{formatMoney(tx.amount, tx.currency)}</td>
                    <td className="font-mono text-[0.7rem]">{tx.reference}</td>
                    <td>
                      <span
                        className={`pill ${
                          tx.status === "completed" ? "ok" : tx.status === "failed" ? "bad" : "wait"
                        }`}
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td>
                      {tx.status === "pending" && (
                        <button
                          type="button"
                          className="btn ghost slim"
                          disabled={verifyingRef === tx.reference}
                          onClick={() => void verifyTransaction(tx.reference)}
                        >
                          {verifyingRef === tx.reference ? <Loader2 size={12} className="animate-spin" /> : "Verify"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Compact, live Payment Methods (RushPay & Paystack) & Plan Cards configuration panel
 * rendered directly on the Platform Admin Dashboard home screen.
 */
export function DashboardPaymentMethodsWidget({ canEdit }: { canEdit: boolean }) {
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [config, setConfig] = useState<PublicPaymentConfig | null>(null);

  const [rushpayEnabled, setRushpayEnabled] = useState(false);
  const [rushpayMode, setRushpayMode] = useState<"sandbox" | "live">("sandbox");
  const [rushpayApiBase, setRushpayApiBase] = useState("https://core.rushpay.cash");
  const [rushpayApiKey, setRushpayApiKey] = useState("");
  const [rushpayWebhookSecret, setRushpayWebhookSecret] = useState("");
  const [rushpayCurrency, setRushpayCurrency] = useState("GHS");

  const [paystackEnabled, setPaystackEnabled] = useState(false);
  const [paystackMode, setPaystackMode] = useState<"test" | "live">("test");
  const [paystackPublicKey, setPaystackPublicKey] = useState("");
  const [paystackSecretKey, setPaystackSecretKey] = useState("");
  const [paystackWebhookSecret, setPaystackWebhookSecret] = useState("");
  const [paystackCurrency, setPaystackCurrency] = useState("GHS");

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<"rushpay" | "paystack" | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const hydrate = useCallback((cfg: PublicPaymentConfig) => {
    setConfig(cfg);
    setRushpayEnabled(cfg.rushpayEnabled);
    setRushpayMode(cfg.rushpayMode);
    setRushpayApiBase(cfg.rushpayApiBase || "https://core.rushpay.cash");
    setRushpayApiKey("");
    setRushpayWebhookSecret("");
    setRushpayCurrency(cfg.rushpayCurrency || "GHS");
    setPaystackEnabled(cfg.paystackEnabled);
    setPaystackMode(cfg.paystackMode);
    setPaystackPublicKey(cfg.paystackPublicKey || "");
    setPaystackSecretKey("");
    setPaystackWebhookSecret("");
    setPaystackCurrency(cfg.paystackCurrency || "GHS");
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/payments/config", { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.ok && data.config) hydrate(data.config);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hydrate]);

  async function saveQuickGateways(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/payments/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          action: "saveGateways",
          payload: {
            rushpayEnabled,
            rushpayMode,
            rushpayApiBase,
            rushpayApiKey,
            rushpayWebhookSecret,
            rushpayCurrency,
            paystackEnabled,
            paystackMode,
            paystackPublicKey,
            paystackSecretKey,
            paystackWebhookSecret,
            paystackCurrency,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) {
        setMsg({ tone: "err", text: data?.error || "Could not save payment methods." });
      } else {
        hydrate(data.config);
        setMsg({ tone: "ok", text: "Payment methods updated and active immediately across subscription checkout." });
      }
    } catch {
      setMsg({ tone: "err", text: "Could not reach billing service." });
    } finally {
      setSaving(false);
    }
  }

  async function testGateway(provider: "rushpay" | "paystack") {
    setTesting(provider);
    setMsg(null);
    try {
      const res = await fetch("/api/payments/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(
          provider === "rushpay"
            ? { action: "testRushpay", payload: { rushpayApiBase, rushpayApiKey } }
            : { action: "testPaystack", payload: { paystackSecretKey } },
        ),
      });
      const data = await res.json().catch(() => null);
      setMsg({
        tone: data?.ok ? "ok" : "err",
        text: data?.ok ? data.message : data?.error || `Could not verify ${provider}.`,
      });
    } finally {
      setTesting(null);
    }
  }

  return (
    <section className="panel space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]">
            <Wallet size={19} />
          </span>
          <div>
            <h2 className="text-base font-bold text-[var(--ink)]">Payment Methods &amp; Subscription Plans</h2>
            <p className="text-xs text-[var(--muted)]">
              Configure RushPay &amp; Paystack credentials directly here, or add and edit subscription plan cards.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/app/platform/subscriptions?tab=plans" className="btn ghost slim">
            <Layers size={14} /> Manage Plan Cards ({config?.plans.length ?? 3})
          </Link>
          {canEdit && (
            <button
              type="button"
              className={expanded ? "btn ghost slim" : "btn slim"}
              onClick={() => setExpanded((v) => !v)}
            >
              <CreditCard size={14} /> {expanded ? "Hide Gateway Form" : "Configure Payment Methods"}
            </button>
          )}
        </div>
      </div>

      {/* Live status cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3.5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">RushPay</p>
            <p className="mt-0.5 text-sm font-bold text-[var(--ink)]">
              {loading ? "Checking…" : config?.rushpayReady ? `Active · ${config.rushpayMode.toUpperCase()} (${config.rushpayCurrency})` : "Not configured"}
            </p>
          </div>
          <span className={`pill ${config?.rushpayReady ? "ok" : "wait"}`}>
            {config?.rushpayReady ? "Live" : "Setup"}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3.5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Paystack</p>
            <p className="mt-0.5 text-sm font-bold text-[var(--ink)]">
              {loading ? "Checking…" : config?.paystackReady ? `Active · ${config.paystackMode.toUpperCase()} (${config.paystackCurrency})` : "Not configured"}
            </p>
          </div>
          <span className={`pill ${config?.paystackReady ? "ok" : "wait"}`}>
            {config?.paystackReady ? "Live" : "Setup"}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3.5 sm:col-span-2 lg:col-span-1">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Active Plan Cards</p>
            <p className="mt-0.5 text-sm font-bold text-[var(--ink)]">
              {loading ? "Loading…" : `${config?.plans.length ?? 3} plans · Role-enforced access`}
            </p>
          </div>
          <Link href="/app/platform/subscriptions?tab=plans" className="text-xs font-bold text-[var(--primary)] hover:underline">
            Edit / Add →
          </Link>
        </div>
      </div>

      {/* Inline Gateway Configuration directly on the Platform Admin Dashboard */}
      {expanded && canEdit && (
        <form onSubmit={saveQuickGateways} className="space-y-4 border-t border-[var(--line)] pt-4">
          <div className="grid gap-4 xl:grid-cols-2">
            {/* RushPay */}
            <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--ink)]">RushPay Configuration</span>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded accent-[var(--primary)]"
                    checked={rushpayEnabled}
                    onChange={(e) => setRushpayEnabled(e.target.checked)}
                  />
                  Enable RushPay
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="field-label">
                  Mode
                  <select className="field" value={rushpayMode} onChange={(e) => setRushpayMode(e.target.value as "sandbox" | "live")}>
                    <option value="sandbox">Sandbox</option>
                    <option value="live">Live</option>
                  </select>
                </label>
                <label className="field-label">
                  Currency
                  <select className="field" value={rushpayCurrency} onChange={(e) => setRushpayCurrency(e.target.value)}>
                    <option value="GHS">GHS</option>
                    <option value="USD">USD</option>
                    <option value="NGN">NGN</option>
                  </select>
                </label>
              </div>
              <label className="field-label">
                API Base URL
                <input className="field" value={rushpayApiBase} onChange={(e) => setRushpayApiBase(e.target.value)} />
              </label>
              <label className="field-label">
                RushPay Secret API Key
                <input
                  className="field"
                  type="password"
                  autoComplete="new-password"
                  value={rushpayApiKey}
                  placeholder={config?.hasRushpayApiKey ? "Saved (leave blank to keep)" : "rp_live_... or rp_test_..."}
                  onChange={(e) => setRushpayApiKey(e.target.value)}
                />
              </label>
              <label className="field-label">
                Webhook Secret
                <input
                  className="field"
                  type="password"
                  autoComplete="new-password"
                  value={rushpayWebhookSecret}
                  placeholder={config?.hasRushpayWebhookSecret ? "Saved (leave blank to keep)" : "whsec_..."}
                  onChange={(e) => setRushpayWebhookSecret(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn ghost slim"
                disabled={testing === "rushpay"}
                onClick={() => void testGateway("rushpay")}
              >
                {testing === "rushpay" ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
                Test RushPay Connection
              </button>
            </div>

            {/* Paystack */}
            <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--ink)]">Paystack Configuration</span>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded accent-[var(--primary)]"
                    checked={paystackEnabled}
                    onChange={(e) => setPaystackEnabled(e.target.checked)}
                  />
                  Enable Paystack
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="field-label">
                  Mode
                  <select className="field" value={paystackMode} onChange={(e) => setPaystackMode(e.target.value as "test" | "live")}>
                    <option value="test">Test</option>
                    <option value="live">Live</option>
                  </select>
                </label>
                <label className="field-label">
                  Currency
                  <select className="field" value={paystackCurrency} onChange={(e) => setPaystackCurrency(e.target.value)}>
                    <option value="GHS">GHS</option>
                    <option value="NGN">NGN</option>
                    <option value="USD">USD</option>
                    <option value="KES">KES</option>
                    <option value="ZAR">ZAR</option>
                  </select>
                </label>
              </div>
              <label className="field-label">
                Paystack Public Key
                <input
                  className="field"
                  value={paystackPublicKey}
                  placeholder="pk_live_... or pk_test_..."
                  onChange={(e) => setPaystackPublicKey(e.target.value)}
                />
              </label>
              <label className="field-label">
                Paystack Secret Key
                <input
                  className="field"
                  type="password"
                  autoComplete="new-password"
                  value={paystackSecretKey}
                  placeholder={config?.hasPaystackSecretKey ? "Saved (leave blank to keep)" : "sk_live_... or sk_test_..."}
                  onChange={(e) => setPaystackSecretKey(e.target.value)}
                />
              </label>
              <label className="field-label">
                Webhook Secret (optional)
                <input
                  className="field"
                  type="password"
                  autoComplete="new-password"
                  value={paystackWebhookSecret}
                  placeholder={config?.hasPaystackWebhookSecret ? "Saved (leave blank to keep)" : "Optional override"}
                  onChange={(e) => setPaystackWebhookSecret(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn ghost slim"
                disabled={testing === "paystack"}
                onClick={() => void testGateway("paystack")}
              >
                {testing === "paystack" ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
                Test Paystack Connection
              </button>
            </div>
          </div>

          {msg && (
            <div
              className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
                msg.tone === "ok"
                  ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                  : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
              }`}
            >
              {msg.tone === "ok" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}
              <span>{msg.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="submit" className="btn slim" disabled={saving}>
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              {saving ? "Saving Payment Methods…" : "Save Payment Methods"}
            </button>
            <Link href="/app/platform/subscriptions?tab=gateways" className="text-xs font-semibold text-[var(--primary)] hover:underline">
              Open Full Billing &amp; Webhook URLs →
            </Link>
          </div>
        </form>
      )}
    </section>
  );
}
