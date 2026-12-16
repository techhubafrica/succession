export type PaymentProvider = "rushpay" | "paystack";
export type BillingCycle = "monthly" | "annual";
export type PlanTierId = string;

export type PlanEntitlementKey =
  | "core_workspace"
  | "leave_management"
  | "performance_okrs"
  | "succession_ai"
  | "development_career"
  | "ai_autopilot"
  | "brand_studio"
  | "messaging_invites"
  | "institution_email"
  | "analytics_reports"
  | "governance_audit";

export type PlanEntitlementDefinition = {
  key: PlanEntitlementKey;
  label: string;
  shortLabel: string;
  description: string;
  alwaysIncluded?: boolean;
  routes: string[];
  navKeys: string[];
};

export const ALL_PLAN_ENTITLEMENTS: PlanEntitlementDefinition[] = [
  {
    key: "core_workspace",
    label: "Core Workspace & Directory",
    shortLabel: "Core Directory",
    description: "Dashboard, organisation profile, structure, employees, notifications, support, and settings.",
    alwaysIncluded: true,
    routes: ["/app", "/app/organisation", "/app/org", "/app/people", "/app/notifications", "/app/support", "/app/settings", "/app/admin"],
    navKeys: ["mod.dashboard", "mod.organisation", "mod.structure", "mod.employees", "mod.notices", "mod.support", "mod.settings", "app.admin"],
  },
  {
    key: "leave_management",
    label: "Leave & Approval Workflows",
    shortLabel: "Leave & Workflows",
    description: "Leave requests, entitlement balances, blackout dates, and multi-step approval routing.",
    routes: ["/app/leave", "/app/workflows"],
    navKeys: ["app.leave", "mod.approvals"],
  },
  {
    key: "performance_okrs",
    label: "Performance, KPIs & OKRs",
    shortLabel: "Performance & OKRs",
    description: "Appraisal cycles, KPI scorecards, OKRs, calibration, and employee recognition.",
    routes: ["/app/performance", "/app/okr", "/app/calibration", "/app/talent"],
    navKeys: ["mod.assessment", "app.okr", "app.calibration", "mod.talent"],
  },
  {
    key: "succession_ai",
    label: "Succession Planning & AI Random Selector",
    shortLabel: "Succession & AI Selector",
    description: "Critical roles, competency profiles, readiness slates, 9-box, and AI Random Selector Engine.",
    routes: ["/app/succession", "/app/positions", "/app/competencies", "/app/readiness"],
    navKeys: ["mod.succession", "mod.positions", "mod.competency", "mod.readiness"],
  },
  {
    key: "development_career",
    label: "Development, Training & Career Paths",
    shortLabel: "Development & Career",
    description: "Gap-closing development plans, training courses, and structured career pathways.",
    routes: ["/app/development", "/app/training", "/app/career"],
    navKeys: ["mod.development", "mod.training", "mod.career"],
  },
  {
    key: "ai_autopilot",
    label: "Aegis AI Assistant & AutoPilot Inbox",
    shortLabel: "AI & AutoPilot",
    description: "Interactive Aegis AI assistant panel and automated AutoPilot draft recommendations.",
    routes: ["/app/inbox"],
    navKeys: ["app.inbox"],
  },
  {
    key: "brand_studio",
    label: "Brand Studio & White-Label Theming",
    shortLabel: "Brand Studio",
    description: "Custom institution colours, logo, sidebar styling, and sector terminology.",
    routes: ["/app/brand"],
    navKeys: ["app.brand"],
  },
  {
    key: "messaging_invites",
    label: "Direct Messaging & Workforce Invites",
    shortLabel: "Messaging & Invites",
    description: "Targeted single/multi-recipient internal messages and bulk employee invitations.",
    routes: ["/app/messages", "/app/invites"],
    navKeys: ["app.messages", "app.invites"],
  },
  {
    key: "institution_email",
    label: "Institution Email (SMTP & Quick Gmail)",
    shortLabel: "Institution Email",
    description: "Custom institution SMTP sending, Quick Gmail setup, and synced IMAP Sent & Received inbox.",
    routes: [],
    navKeys: [],
  },
  {
    key: "analytics_reports",
    label: "Analytics & Multi-Format Exports",
    shortLabel: "Analytics & Reports",
    description: "Executive workforce analytics and CSV, Excel (.xlsx), and JSON reporting exports.",
    routes: ["/app/analytics", "/app/reports"],
    navKeys: ["app.analytics", "mod.reports"],
  },
  {
    key: "governance_audit",
    label: "Governance, Security & Audit Logs",
    shortLabel: "Governance & Audit",
    description: "Hash-chained audit trails, compliance governance controls, and wellbeing indicators.",
    routes: ["/app/governance", "/app/security", "/app/audit", "/app/wellbeing"],
    navKeys: ["app.governance", "mod.security", "app.wellbeing"],
  },
];

export const ALL_ENTITLEMENT_KEYS: PlanEntitlementKey[] = ALL_PLAN_ENTITLEMENTS.map((e) => e.key);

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
  entitlements: PlanEntitlementKey[];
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
    tagline: "Start exploring organisation structure, leave routing, branding, and personal sign-in portals immediately.",
    badge: "Quick Start",
    monthlyPrice: 0,
    annualPrice: 0,
    currency: "GHS",
    seats: 25,
    featured: false,
    ctaLabel: "Start Free Trial",
    features: [
      "Up to 25 staff seats included",
      "Organisation directory, structure & leave management",
      "Custom organisation name, logo & colours (Brand Studio)",
      "Unique personal portal sign-in links & 10 languages",
      "Analytics & CSV / Excel (.xlsx) exports",
    ],
    entitlements: [
      "core_workspace",
      "leave_management",
      "brand_studio",
      "analytics_reports",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    tagline: "Built for multi-branch banks, schools, clinics, and institutions standardising succession & performance.",
    badge: "Most Popular",
    monthlyPrice: 450,
    annualPrice: 4500,
    currency: "GHS",
    seats: 150,
    featured: true,
    ctaLabel: "Subscribe to Growth",
    features: [
      "Up to 150 staff seats across branches",
      "Full Succession Planning & AI Random Selector Engine",
      "Performance appraisals, KPIs, OKRs & calibration",
      "Development plans, training & career paths",
      "Institution Email (SMTP & Quick Gmail) + Messaging",
      "Everything in Starter included",
    ],
    entitlements: [
      "core_workspace",
      "leave_management",
      "performance_okrs",
      "succession_ai",
      "development_career",
      "brand_studio",
      "messaging_invites",
      "institution_email",
      "analytics_reports",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    tagline: "For regulated groups, universities, ministries, and multi-country operations with AI & governance needs.",
    badge: "Full Scale",
    monthlyPrice: 1250,
    annualPrice: 12500,
    currency: "GHS",
    seats: 1000,
    featured: false,
    ctaLabel: "Subscribe to Enterprise",
    features: [
      "Up to 1,000+ staff seats & multi-country tree",
      "Aegis AI Assistant & AutoPilot Inbox unlocked",
      "Governance, Security & hash-chained Audit Logs",
      "Dedicated PostgreSQL & row-level isolation",
      "Priority consent-gated support access",
      "All modules & capabilities unlocked",
    ],
    entitlements: [...ALL_ENTITLEMENT_KEYS],
  },
];

export function slugifyPlanId(value: string, fallbackIndex = 0): string {
  const clean = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return clean || `plan-${fallbackIndex + 1}`;
}

export function defaultEntitlementsForPlanId(id: string): PlanEntitlementKey[] {
  const preset = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.id === id);
  if (preset) return [...preset.entitlements];
  return [
    "core_workspace",
    "leave_management",
    "performance_okrs",
    "succession_ai",
    "brand_studio",
    "analytics_reports",
  ];
}

export function sanitizeEntitlements(raw: unknown, fallbackId = "growth"): PlanEntitlementKey[] {
  const validSet = new Set<string>(ALL_ENTITLEMENT_KEYS);
  const picked = Array.isArray(raw)
    ? raw.map((item) => String(item)).filter((item): item is PlanEntitlementKey => validSet.has(item))
    : defaultEntitlementsForPlanId(fallbackId);
  const unique = Array.from(new Set<PlanEntitlementKey>(["core_workspace", ...picked]));
  return ALL_ENTITLEMENT_KEYS.filter((k) => unique.includes(k));
}

export function sanitizeSubscriptionPlans(raw?: unknown): SubscriptionPlanCard[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({
      ...p,
      features: [...p.features],
      entitlements: [...p.entitlements],
    }));
  }

  const defaultsById = new Map(DEFAULT_SUBSCRIPTION_PLANS.map((d) => [d.id, d]));
  const result: SubscriptionPlanCard[] = [];
  const seenIds = new Set<string>();

  for (let idx = 0; idx < raw.length && result.length < 12; idx++) {
    const item = raw[idx];
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<SubscriptionPlanCard>;
    const rawId = String(rec.id ?? rec.name ?? "").trim();
    let id = slugifyPlanId(rawId, idx);
    while (seenIds.has(id)) {
      id = `${id}-${result.length + 1}`;
    }
    seenIds.add(id);

    const base = defaultsById.get(id);
    const name = String(rec.name ?? base?.name ?? `Plan ${result.length + 1}`).trim() || `Plan ${result.length + 1}`;
    const tagline = String(rec.tagline ?? base?.tagline ?? "Custom institutional plan.").trim();
    const badge = rec.badge !== undefined ? String(rec.badge).trim() : base?.badge ?? "";
    const monthlyPrice = Math.max(0, Number(rec.monthlyPrice ?? base?.monthlyPrice ?? 0) || 0);
    const annualPrice = Math.max(0, Number(rec.annualPrice ?? base?.annualPrice ?? monthlyPrice * 10) || 0);
    const seats = Math.max(1, Math.min(100000, Math.round(Number(rec.seats ?? base?.seats ?? 50) || 50)));
    const currency = String(rec.currency ?? base?.currency ?? "GHS").trim().toUpperCase().slice(0, 5) || "GHS";
    const ctaLabel =
      String(rec.ctaLabel ?? base?.ctaLabel ?? (monthlyPrice <= 0 && annualPrice <= 0 ? `Start ${name}` : `Subscribe to ${name}`)).trim() ||
      `Choose ${name}`;
    const features = Array.isArray(rec.features)
      ? rec.features.map((f) => String(f || "").trim()).filter(Boolean).slice(0, 12)
      : base?.features
        ? [...base.features]
        : [`Up to ${seats.toLocaleString()} seats included`];
    const entitlements = sanitizeEntitlements(rec.entitlements, id);

    result.push({
      id,
      name,
      tagline,
      badge,
      monthlyPrice,
      annualPrice,
      currency,
      seats,
      featured: rec.featured !== undefined ? Boolean(rec.featured) : Boolean(base?.featured),
      ctaLabel,
      features: features.length ? features : [`Up to ${seats.toLocaleString()} seats included`],
      entitlements,
    });
  }

  return result.length
    ? result
    : DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({
        ...p,
        features: [...p.features],
        entitlements: [...p.entitlements],
      }));
}

export function resolvePlanForTenant(plans: SubscriptionPlanCard[], tenantPlanId?: string | null): SubscriptionPlanCard {
  const safePlans = plans.length ? plans : DEFAULT_SUBSCRIPTION_PLANS;
  const target = (tenantPlanId ?? "").trim().toLowerCase();
  const exact = safePlans.find((p) => p.id.toLowerCase() === target);
  if (exact) return exact;
  return safePlans.find((p) => p.id === "trial") ?? safePlans[0];
}

export function planAllowsEntitlement(plan: SubscriptionPlanCard | null | undefined, key: PlanEntitlementKey): boolean {
  if (key === "core_workspace") return true;
  if (!plan) return true;
  return (plan.entitlements ?? []).includes(key);
}

export function requiredEntitlementForNavKey(navKey: string): PlanEntitlementKey | null {
  for (const def of ALL_PLAN_ENTITLEMENTS) {
    if (def.navKeys.includes(navKey)) return def.key;
  }
  return null;
}

export function requiredEntitlementForPath(pathname: string): PlanEntitlementDefinition | null {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/app" || clean.startsWith("/app/platform")) return null;
  for (const def of ALL_PLAN_ENTITLEMENTS) {
    if (def.alwaysIncluded) continue;
    for (const route of def.routes) {
      if (clean === route || clean.startsWith(`${route}/`)) return def;
    }
  }
  return null;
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
