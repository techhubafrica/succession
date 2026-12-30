export type PaymentProvider = "rushpay" | "paystack" | "stripe" | "paypal" | "flutterwave";
export type BillingCycle = "monthly" | "quarterly" | "annual";
export type PlanTierId = string;
export type DisplayCurrency = "GHS" | "USD" | "EUR" | "GBP";

export const DISPLAY_CURRENCIES: { code: DisplayCurrency; label: string; symbol: string }[] = [
  { code: "GHS", label: "Ghana Cedis (GHS)", symbol: "GH₵" },
  { code: "USD", label: "US Dollars (USD)", symbol: "$" },
  { code: "EUR", label: "Euros (EUR)", symbol: "€" },
  { code: "GBP", label: "British Pounds (GBP)", symbol: "£" },
];

export type FxSettings = {
  /** Public currency used by default on /pricing and /subscribe. */
  displayCurrency: DisplayCurrency;
  /** Exchange rate: 1 USD = X GHS (e.g., 15.5). */
  usdToGhs: number;
  /** Exchange rate: 1 USD = X EUR (e.g., 0.92). */
  usdToEur: number;
  /** Exchange rate: 1 USD = X GBP (e.g., 0.79). */
  usdToGbp: number;
  /** Whether public visitors can also switch display currency on /pricing & /subscribe. */
  allowVisitorSwitch: boolean;
  /** ISO timestamp when rates were last updated or fetched. */
  ratesUpdatedAt?: string;
};

export const DEFAULT_FX_SETTINGS: FxSettings = {
  displayCurrency: "GHS",
  usdToGhs: 15.5,
  usdToEur: 0.92,
  usdToGbp: 0.79,
  allowVisitorSwitch: true,
};

export function sanitizeFxSettings(raw?: unknown): FxSettings {
  const rec = (raw && typeof raw === "object" ? raw : {}) as Partial<FxSettings>;
  const dc = String(rec.displayCurrency ?? DEFAULT_FX_SETTINGS.displayCurrency).toUpperCase();
  const displayCurrency: DisplayCurrency =
    dc === "USD" || dc === "EUR" || dc === "GBP" ? dc : "GHS";
  const positive = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0.0001 && n < 100000 ? Math.round(n * 10000) / 10000 : fallback;
  };
  return {
    displayCurrency,
    usdToGhs: positive(rec.usdToGhs, DEFAULT_FX_SETTINGS.usdToGhs),
    usdToEur: positive(rec.usdToEur, DEFAULT_FX_SETTINGS.usdToEur),
    usdToGbp: positive(rec.usdToGbp, DEFAULT_FX_SETTINGS.usdToGbp),
    allowVisitorSwitch: rec.allowVisitorSwitch !== false,
    ratesUpdatedAt: typeof rec.ratesUpdatedAt === "string" ? rec.ratesUpdatedAt : undefined,
  };
}

/**
 * Converts an amount from one currency (GHS/USD/EUR/GBP/NGN/KES/ZAR) to another
 * using the configured FX settings (pivoted through USD).
 */
export function convertCurrencyAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  fx: FxSettings = DEFAULT_FX_SETTINGS,
): number {
  const from = (fromCurrency || "GHS").toUpperCase();
  const to = (toCurrency || "GHS").toUpperCase();
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (from === to) return Math.round(amount * 100) / 100;

  // Units per 1 USD
  const perUsd: Record<string, number> = {
    USD: 1,
    GHS: fx.usdToGhs || DEFAULT_FX_SETTINGS.usdToGhs,
    EUR: fx.usdToEur || DEFAULT_FX_SETTINGS.usdToEur,
    GBP: fx.usdToGbp || DEFAULT_FX_SETTINGS.usdToGbp,
    NGN: 1550,
    KES: 129,
    ZAR: 18.2,
  };

  const fromRate = perUsd[from] ?? 1;
  const toRate = perUsd[to] ?? 1;
  const inUsd = amount / fromRate;
  const converted = inUsd * toRate;
  // Clean rounding: nearest whole unit for large amounts >= 100, 2 decimals for smaller amounts
  return converted >= 100 ? Math.round(converted) : Math.round(converted * 100) / 100;
}

/**
 * Converts a SubscriptionPlanCard's stored monthly, quarterly & annual prices into targetCurrency.
 */
export function convertPlanCardCurrency(
  plan: SubscriptionPlanCard,
  targetCurrency: DisplayCurrency,
  fx: FxSettings = DEFAULT_FX_SETTINGS,
): SubscriptionPlanCard {
  const from = (plan.currency || "GHS").toUpperCase();
  if (from === targetCurrency) return plan;
  return {
    ...plan,
    currency: targetCurrency,
    monthlyPrice: convertCurrencyAmount(plan.monthlyPrice, from, targetCurrency, fx),
    quarterlyPrice: convertCurrencyAmount(planPriceForCycle(plan, "quarterly"), from, targetCurrency, fx),
    annualPrice: convertCurrencyAmount(plan.annualPrice, from, targetCurrency, fx),
  };
}

export function planPriceForCycle(plan: SubscriptionPlanCard, cycle: BillingCycle): number {
  if (cycle === "annual") return plan.annualPrice;
  if (cycle === "quarterly") {
    if (typeof plan.quarterlyPrice === "number" && plan.quarterlyPrice > 0) return plan.quarterlyPrice;
    return Math.round(plan.monthlyPrice * 3 * 0.95);
  }
  return plan.monthlyPrice;
}

export function billingCycleSuffix(cycle: BillingCycle): string {
  if (cycle === "annual") return "/ year";
  if (cycle === "quarterly") return "/ quarter";
  return "/ month";
}

export function billingCycleLabel(cycle: BillingCycle): string {
  if (cycle === "annual") return "Annual";
  if (cycle === "quarterly") return "Quarterly";
  return "Monthly";
}

export function normalizeBillingCycle(raw: unknown, fallback: BillingCycle = "monthly"): BillingCycle {
  const val = String(raw ?? "").trim().toLowerCase();
  if (val === "annual" || val === "yearly") return "annual";
  if (val === "quarterly" || val === "quarter") return "quarterly";
  if (val === "monthly" || val === "month") return "monthly";
  return fallback;
}

export type PlanDomainTier = "shared" | "subdomain" | "custom_domain";

export type PlanEntitlementKey =
  | "core_workspace"
  | "leave_management"
  | "performance_okrs"
  | "succession_ai"
  | "development_career"
  | "ai_autopilot"
  | "brand_studio"
  | "custom_subdomain"
  | "white_label_domain"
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
    label: "Core Workspace, Directory & Invites",
    shortLabel: "Core Directory",
    description: "Dashboard, organisation profile, structure, employees, employee invitations, notifications, support, and settings.",
    alwaysIncluded: true,
    routes: ["/app", "/app/organisation", "/app/org", "/app/people", "/app/invites", "/app/notifications", "/app/support", "/app/settings", "/app/admin"],
    navKeys: ["mod.dashboard", "mod.organisation", "mod.structure", "mod.employees", "app.invites", "mod.notices", "mod.support", "mod.settings", "app.admin"],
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
    description: "Strategic roles, required competencies, readiness slates, 9-box, and cross-department AI Selector.",
    routes: ["/app/succession", "/app/positions", "/app/competencies", "/app/readiness"],
    navKeys: ["mod.succession", "mod.positions", "mod.competency", "mod.readiness"],
  },
  {
    key: "development_career",
    label: "Development, Training & Career Progression",
    shortLabel: "Development & Career",
    description: "Gap-closing development plans, training courses, and structured career progression tracks.",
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
    label: "Company Setup & Brand Studio",
    shortLabel: "Company Setup",
    description: "Custom institution colours, logo, sidebar styling, system setup, and sector terminology.",
    routes: ["/app/brand", "/app/company-setup"],
    navKeys: ["app.brand", "app.companySetup"],
  },
  {
    key: "custom_subdomain",
    label: "Custom Subdomain (*.techhubafrica.org)",
    shortLabel: "Custom Subdomain",
    description: "Choose a custom company subdomain attached to techhubafrica.org (e.g. yourcompany.techhubafrica.org).",
    routes: [],
    navKeys: [],
  },
  {
    key: "white_label_domain",
    label: "White Labelling & Custom Domain DNS",
    shortLabel: "White Labelling",
    description: "Connect your own domain or company subdomain (e.g. samsuccession.com or succession.ghipps.com) with managed DNS & SSL.",
    routes: ["/app/white-label"],
    navKeys: ["app.whiteLabel"],
  },
  {
    key: "messaging_invites",
    label: "Direct Internal Messaging",
    shortLabel: "Direct Messaging",
    description: "Targeted single and multi-recipient internal direct messages across branches and teams.",
    routes: ["/app/messages"],
    navKeys: ["app.messages"],
  },
  {
    key: "institution_email",
    label: "Institution Email (cPanel, SMTP & Quick Gmail)",
    shortLabel: "Institution Email",
    description: "Custom institution cPanel/SMTP sending, Quick Gmail setup, and synced IMAP Sent & Received inbox.",
    alwaysIncluded: true,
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
  quarterlyPrice?: number;
  annualPrice: number;
  currency: string;
  seats: number;
  featured: boolean;
  ctaLabel: string;
  features: string[];
  entitlements: PlanEntitlementKey[];
  /** When true, this individual plan card is hidden from the public website (/ and /pricing). */
  hiddenFromPublic?: boolean;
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
  // International / Foreign Transaction Gateways
  stripeEnabled: boolean;
  stripeMode: "test" | "live";
  stripePublishableKey: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  stripeCurrency: string;
  paypalEnabled: boolean;
  paypalMode: "sandbox" | "live";
  paypalClientId: string;
  paypalClientSecret: string;
  paypalCurrency: string;
  flutterwaveEnabled: boolean;
  flutterwaveMode: "test" | "live";
  flutterwavePublicKey: string;
  flutterwaveSecretKey: string;
  flutterwaveWebhookHash: string;
  flutterwaveCurrency: string;
  fxSettings: FxSettings;
  plans: SubscriptionPlanCard[];
  /** Master switch: when false, subscription plans & Pricing links are hidden across the public site. */
  showPlansOnPublicSite: boolean;
  updatedAt: string;
  updatedBy: string;
};

export type PublicPaymentConfig = Omit<
  StoredPaymentConfig,
  | "rushpayApiKey"
  | "rushpayWebhookSecret"
  | "paystackSecretKey"
  | "paystackWebhookSecret"
  | "stripeSecretKey"
  | "stripeWebhookSecret"
  | "paypalClientSecret"
  | "flutterwaveSecretKey"
  | "flutterwaveWebhookHash"
> & {
  hasRushpayApiKey: boolean;
  hasRushpayWebhookSecret: boolean;
  hasPaystackSecretKey: boolean;
  hasPaystackWebhookSecret: boolean;
  hasStripeSecretKey: boolean;
  hasStripeWebhookSecret: boolean;
  hasPaypalClientSecret: boolean;
  hasFlutterwaveSecretKey: boolean;
  hasFlutterwaveWebhookHash: boolean;
  rushpayReady: boolean;
  paystackReady: boolean;
  stripeReady: boolean;
  paypalReady: boolean;
  flutterwaveReady: boolean;
};

export type PublicBillingSummary = {
  plans: SubscriptionPlanCard[];
  showPlansOnPublicSite: boolean;
  fx: FxSettings;
  providers: {
    rushpay: { enabled: boolean; ready: boolean; mode: "sandbox" | "live"; currency: string };
    paystack: { enabled: boolean; ready: boolean; mode: "test" | "live"; currency: string; publicKey?: string };
    stripe: { enabled: boolean; ready: boolean; mode: "test" | "live"; currency: string; publishableKey?: string };
    paypal: { enabled: boolean; ready: boolean; mode: "sandbox" | "live"; currency: string };
    flutterwave: { enabled: boolean; ready: boolean; mode: "test" | "live"; currency: string };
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
    id: "standard",
    name: "Standard",
    tagline: "Essential succession planning, directory, leave routing, and company setup hosted on succession.techhubafrica.org.",
    badge: "Standard",
    monthlyPrice: 0,
    annualPrice: 0,
    currency: "GHS",
    seats: 50,
    featured: false,
    ctaLabel: "Start Standard",
    features: [
      "Hosted on succession.techhubafrica.org",
      "Up to 50 staff seats included",
      "Organization structure, employees, invitations & leave workflows",
      "Institution Email (cPanel, SMTP & Quick Gmail) included",
      "Company Setup (brand colours, logo & terminology)",
      "Analytics & CSV / Excel (.xlsx) exports",
    ],
    entitlements: [
      "core_workspace",
      "leave_management",
      "brand_studio",
      "institution_email",
      "analytics_reports",
    ],
  },
  {
    id: "premium",
    name: "Premium",
    tagline: "For growing institutions needing a branded subdomain under techhubafrica.org (e.g. sam.techhubafrica.org) plus full succession & performance.",
    badge: "Most Popular",
    monthlyPrice: 450,
    quarterlyPrice: 1250,
    annualPrice: 4500,
    currency: "GHS",
    seats: 250,
    featured: true,
    ctaLabel: "Subscribe to Premium",
    features: [
      "Custom subdomain on techhubafrica.org (e.g. sam.techhubafrica.org)",
      "Up to 250 staff seats across branches & regions",
      "Full Succession Planning & Cross-Department AI Selector",
      "Performance, Assessments, Development & Career Progression",
      "Institution Email (SMTP & Quick Gmail) + Messaging",
      "Everything in Standard included",
    ],
    entitlements: [
      "core_workspace",
      "leave_management",
      "performance_okrs",
      "succession_ai",
      "development_career",
      "brand_studio",
      "custom_subdomain",
      "messaging_invites",
      "institution_email",
      "analytics_reports",
    ],
  },
  {
    id: "comprehensive",
    name: "Comprehensive",
    tagline: "Full white-label suite where organisations connect their own custom domain (e.g. samsuccession.com) fully managed by TechHubAfrica.",
    badge: "White Label",
    monthlyPrice: 1250,
    quarterlyPrice: 3500,
    annualPrice: 12500,
    currency: "GHS",
    seats: 1000,
    featured: false,
    ctaLabel: "Subscribe to Comprehensive",
    features: [
      "White Labelling & Custom Domain DNS (e.g. samsuccession.com or succession.yourcompany.com)",
      "TechHubAfrica managed hosting, DNS verification & SSL",
      "Up to 1,000+ staff seats & multi-country tree",
      "Aegis AI Assistant & AutoPilot Inbox unlocked",
      "Governance, Security & hash-chained Audit Logs",
      "All modules & capabilities unlocked",
    ],
    entitlements: [...ALL_ENTITLEMENT_KEYS],
  },
];

export function planDomainTier(plan: SubscriptionPlanCard | null | undefined): PlanDomainTier {
  if (!plan) return "shared";
  const id = (plan.id ?? "").toLowerCase();
  if (planAllowsEntitlement(plan, "white_label_domain") || id === "comprehensive") {
    return "custom_domain";
  }
  if (planAllowsEntitlement(plan, "custom_subdomain") || id === "premium") {
    return "subdomain";
  }
  return "shared";
}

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
  const preset = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.id === id.toLowerCase());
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

export function sanitizeEntitlements(raw: unknown, fallbackId = "premium"): PlanEntitlementKey[] {
  const validSet = new Set<string>(ALL_ENTITLEMENT_KEYS);
  const picked = Array.isArray(raw)
    ? raw.map((item) => String(item)).filter((item): item is PlanEntitlementKey => validSet.has(item))
    : defaultEntitlementsForPlanId(fallbackId);
  const unique = Array.from(new Set<PlanEntitlementKey>(["core_workspace", "institution_email", ...picked]));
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
    const defaultQuarterly = base?.quarterlyPrice ?? (monthlyPrice > 0 ? Math.round(monthlyPrice * 3 * 0.95) : 0);
    const rawQuarterly = rec.quarterlyPrice !== undefined && Number(rec.quarterlyPrice) > 0 ? Number(rec.quarterlyPrice) : defaultQuarterly;
    const quarterlyPrice = Math.max(0, rawQuarterly || 0);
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
      quarterlyPrice,
      annualPrice,
      currency,
      seats,
      featured: rec.featured !== undefined ? Boolean(rec.featured) : Boolean(base?.featured),
      ctaLabel,
      features: features.length ? features : [`Up to ${seats.toLocaleString()} seats included`],
      entitlements,
      ...(rec.hiddenFromPublic ? { hiddenFromPublic: true } : {}),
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
  return safePlans.find((p) => p.id === "standard") ?? safePlans[0];
}

export function planAllowsEntitlement(plan: SubscriptionPlanCard | null | undefined, key: PlanEntitlementKey): boolean {
  if (key === "core_workspace" || key === "institution_email") return true;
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
  const symbol =
    cur === "GHS"
      ? "GH₵"
      : cur === "USD"
        ? "$"
        : cur === "EUR"
          ? "€"
          : cur === "GBP"
            ? "£"
            : cur === "NGN"
              ? "₦"
              : `${cur} `;
  if (amount <= 0) return `${symbol}0`;
  return `${symbol}${amount.toLocaleString(undefined, { minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function toPublicPaymentConfig(cfg: StoredPaymentConfig): PublicPaymentConfig {
  const {
    rushpayApiKey,
    rushpayWebhookSecret,
    paystackSecretKey,
    paystackWebhookSecret,
    stripeSecretKey,
    stripeWebhookSecret,
    paypalClientSecret,
    flutterwaveSecretKey,
    flutterwaveWebhookHash,
    ...rest
  } = cfg;
  const hasRushpayApiKey = Boolean(rushpayApiKey && rushpayApiKey.trim().length > 0);
  const hasPaystackSecretKey = Boolean(paystackSecretKey && paystackSecretKey.trim().length > 0);
  const hasStripeSecretKey = Boolean(stripeSecretKey && stripeSecretKey.trim().length > 0);
  const hasPaypalClientSecret = Boolean(paypalClientSecret && paypalClientSecret.trim().length > 0);
  const hasFlutterwaveSecretKey = Boolean(flutterwaveSecretKey && flutterwaveSecretKey.trim().length > 0);

  return {
    ...rest,
    hasRushpayApiKey,
    hasRushpayWebhookSecret: Boolean(rushpayWebhookSecret && rushpayWebhookSecret.trim().length > 0),
    hasPaystackSecretKey,
    hasPaystackWebhookSecret: Boolean(paystackWebhookSecret && paystackWebhookSecret.trim().length > 0),
    hasStripeSecretKey,
    hasStripeWebhookSecret: Boolean(stripeWebhookSecret && stripeWebhookSecret.trim().length > 0),
    hasPaypalClientSecret,
    hasFlutterwaveSecretKey,
    hasFlutterwaveWebhookHash: Boolean(flutterwaveWebhookHash && flutterwaveWebhookHash.trim().length > 0),
    rushpayReady: Boolean(cfg.rushpayEnabled && hasRushpayApiKey && cfg.rushpayApiBase.trim()),
    paystackReady: Boolean(cfg.paystackEnabled && hasPaystackSecretKey),
    stripeReady: Boolean(cfg.stripeEnabled && hasStripeSecretKey),
    paypalReady: Boolean(cfg.paypalEnabled && cfg.paypalClientId.trim() && hasPaypalClientSecret),
    flutterwaveReady: Boolean(cfg.flutterwaveEnabled && hasFlutterwaveSecretKey),
  };
}

export function toPublicBillingSummary(
  cfg: StoredPaymentConfig,
  opts?: { includeHidden?: boolean },
): PublicBillingSummary {
  const pub = toPublicPaymentConfig(cfg);
  const showPlansOnPublicSite = pub.showPlansOnPublicSite !== false;
  const visiblePlans = opts?.includeHidden
    ? pub.plans
    : showPlansOnPublicSite
      ? pub.plans.filter((p) => !p.hiddenFromPublic)
      : [];
  return {
    plans: visiblePlans,
    showPlansOnPublicSite: showPlansOnPublicSite && (opts?.includeHidden ? true : visiblePlans.length > 0),
    fx: sanitizeFxSettings(pub.fxSettings),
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
      stripe: {
        enabled: pub.stripeEnabled,
        ready: pub.stripeReady,
        mode: pub.stripeMode,
        currency: pub.stripeCurrency,
        publishableKey: pub.stripeReady ? pub.stripePublishableKey || undefined : undefined,
      },
      paypal: {
        enabled: pub.paypalEnabled,
        ready: pub.paypalReady,
        mode: pub.paypalMode,
        currency: pub.paypalCurrency,
      },
      flutterwave: {
        enabled: pub.flutterwaveEnabled,
        ready: pub.flutterwaveReady,
        mode: pub.flutterwaveMode,
        currency: pub.flutterwaveCurrency,
      },
    },
  };
}
