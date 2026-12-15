export type PaymentProvider = "rushpay" | "paystack";
export type BillingCycle = "monthly" | "annual";
export type PlanTierId = "trial" | "growth" | "enterprise";

export type SubscriptionPlanCard = {
  id: PlanTierId;
  name: string;
  tagline: string;
  badge?: string;
  monthlyPrice: number;
  annualPrice: number;
  currency: string;
  seats: number;
  featured: boolean;
  ctaLabel: string;
  features: string[];
};

export type StoredPaymentConfig = {
  rushpayEnabled: boolean;
  rushpayMode: "sandbox" | "live";
  rushpayApiBase: string;
  rushpayApiKey: string;
  rushpayWebhookSecret: string;
  rushpayCurrency: string;
  paystackEnabled: boolean;
  paystackMode: "test" | "live";
  paystackPublicKey: string;
  paystackSecretKey: string;
  paystackWebhookSecret: string;
  paystackCurrency: string;
  plans: SubscriptionPlanCard[];
  updatedAt: string;
  updatedBy: string;
};

export type PublicPaymentConfig = Omit<
  StoredPaymentConfig,
  "rushpayApiKey" | "rushpayWebhookSecret" | "paystackSecretKey" | "paystackWebhookSecret"
> & {
  hasRushpayApiKey: boolean;
  hasRushpayWebhookSecret: boolean;
  hasPaystackSecretKey: boolean;
  hasPaystackWebhookSecret: boolean;
  rushpayReady: boolean;
  paystackReady: boolean;
};

export type PublicBillingSummary = {
  plans: SubscriptionPlanCard[];
  providers: {
    rushpay: { enabled: boolean; ready: boolean; mode: "sandbox" | "live"; currency: string };
    paystack: { enabled: boolean; ready: boolean; mode: "test" | "live"; currency: string; publicKey?: string };
  };
};

export type PaymentTransactionRecord = {
  id: string;
  reference: string;
  providerReference: string;
  provider: PaymentProvider;
  orgId: string;
  orgName: string;
  planId: PlanTierId;
  planName: string;
  billingCycle: BillingCycle;
  amount: number;
  currency: string;
  customerEmail: string;
  customerName: string;
  status: "pending" | "completed" | "failed" | "cancelled";
  checkoutUrl: string;
  rawStatus: string;
  verifiedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlanCard[] = [
  {
    id: "trial",
    name: "Starter",
    tagline: "Start exploring succession, leave routing, branding, and personal sign-in portals immediately.",
    badge: "Quick Start",
    monthlyPrice: 0,
    annualPrice: 0,
    currency: "GHS",
    seats: 25,
    featured: false,
    ctaLabel: "Start Free Trial",
    features: [
      "Up to 25 staff seats included",
      "Custom organisation name, logo & colours",
      "Unique personal portal sign-in links",
      "10 workspace languages (incl. Arabic RTL)",
      "CSV, Excel (.xlsx) & JSON exports",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    tagline: "Built for multi-branch banks, schools, clinics, and institutions standardising people continuity.",
    badge: "Most Popular",
    monthlyPrice: 450,
    annualPrice: 4500,
    currency: "GHS",
    seats: 150,
    featured: true,
    ctaLabel: "Subscribe to Growth",
    features: [
      "Up to 150 staff seats across branches",
      "Full Brand Studio & sidebar theming",
      "Custom leave chains & approval workflows",
      "9-Box succession & competency framework",
      "Institution Email (SMTP & Quick Gmail)",
      "Direct & multi-recipient messaging",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    tagline: "For regulated groups, universities, ministries, and multi-country operations with governance needs.",
    badge: "Full Scale",
    monthlyPrice: 1250,
    annualPrice: 12500,
    currency: "GHS",
    seats: 1000,
    featured: false,
    ctaLabel: "Subscribe to Enterprise",
    features: [
      "Up to 1,000+ staff seats & multi-country tree",
      "Dedicated PostgreSQL & row-level isolation",
      "Authenticator 2FA & hash-chained audit logs",
      "Priority consent-gated support access",
      "Custom sector packs & SLA governance",
      "RushPay & Paystack annual or monthly billing",
    ],
  },
];

export function sanitizeSubscriptionPlans(raw?: unknown): SubscriptionPlanCard[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p, features: [...p.features] }));
  }
  const byId = new Map<PlanTierId, SubscriptionPlanCard>();
  for (const def of DEFAULT_SUBSCRIPTION_PLANS) {
    byId.set(def.id, { ...def, features: [...def.features] });
  }
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<SubscriptionPlanCard>;
    const id: PlanTierId = rec.id === "growth" || rec.id === "enterprise" ? rec.id : "trial";
    const base = byId.get(id)!;
    const monthlyPrice = Math.max(0, Number(rec.monthlyPrice ?? base.monthlyPrice) || 0);
    const annualPrice = Math.max(0, Number(rec.annualPrice ?? base.annualPrice) || 0);
    const seats = Math.max(5, Math.min(100000, Math.round(Number(rec.seats ?? base.seats) || base.seats)));
    const features = Array.isArray(rec.features)
      ? rec.features.map((f) => String(f || "").trim()).filter(Boolean).slice(0, 10)
      : base.features;
    byId.set(id, {
      id,
      name: String(rec.name ?? base.name).trim() || base.name,
      tagline: String(rec.tagline ?? base.tagline).trim() || base.tagline,
      badge: rec.badge !== undefined ? String(rec.badge).trim() : base.badge,
      monthlyPrice,
      annualPrice,
      currency: String(rec.currency ?? base.currency).trim().toUpperCase().slice(0, 5) || "GHS",
      seats,
      featured: rec.featured !== undefined ? Boolean(rec.featured) : base.featured,
      ctaLabel: String(rec.ctaLabel ?? base.ctaLabel).trim() || base.ctaLabel,
      features: features.length ? features : base.features,
    });
  }
  // Always return exactly 3 cards in canonical order: trial -> growth -> enterprise
  return [byId.get("trial")!, byId.get("growth")!, byId.get("enterprise")!];
}

export function formatMoney(amount: number, currency = "GHS"): string {
  const cur = (currency || "GHS").toUpperCase();
  if (amount <= 0) return `${cur === "GHS" ? "GH₵" : cur === "USD" ? "$" : `${cur} `}0`;
  const symbol = cur === "GHS" ? "GH₵" : cur === "USD" ? "$" : cur === "NGN" ? "₦" : cur === "EUR" ? "€" : `${cur} `;
  return `${symbol}${amount.toLocaleString(undefined, { minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function toPublicPaymentConfig(cfg: StoredPaymentConfig): PublicPaymentConfig {
  const {
    rushpayApiKey,
    rushpayWebhookSecret,
    paystackSecretKey,
    paystackWebhookSecret,
    ...rest
  } = cfg;
  const hasRushpayApiKey = Boolean(rushpayApiKey && rushpayApiKey.trim().length > 0);
  const hasPaystackSecretKey = Boolean(paystackSecretKey && paystackSecretKey.trim().length > 0);
  return {
    ...rest,
    hasRushpayApiKey,
    hasRushpayWebhookSecret: Boolean(rushpayWebhookSecret && rushpayWebhookSecret.trim().length > 0),
    hasPaystackSecretKey,
    hasPaystackWebhookSecret: Boolean(paystackWebhookSecret && paystackWebhookSecret.trim().length > 0),
    rushpayReady: Boolean(cfg.rushpayEnabled && hasRushpayApiKey && cfg.rushpayApiBase.trim()),
    paystackReady: Boolean(cfg.paystackEnabled && hasPaystackSecretKey),
  };
}

export function toPublicBillingSummary(cfg: StoredPaymentConfig): PublicBillingSummary {
  const pub = toPublicPaymentConfig(cfg);
  return {
    plans: pub.plans,
    providers: {
      rushpay: {
        enabled: pub.rushpayEnabled,
        ready: pub.rushpayReady,
        mode: pub.rushpayMode,
        currency: pub.rushpayCurrency,
      },
      paystack: {
        enabled: pub.paystackEnabled,
        ready: pub.paystackReady,
        mode: pub.paystackMode,
        currency: pub.paystackCurrency,
        publicKey: pub.paystackReady ? pub.paystackPublicKey || undefined : undefined,
      },
    },
  };
}
