import fs from "fs/promises";
import path from "path";
import { getPool, isDatabaseConfigured } from "./db";
import { ensurePgReady } from "./pg-store";
import { sealMailSecret, unsealMailSecret } from "./mail-store";
import {
  DEFAULT_FX_SETTINGS,
  DEFAULT_SUBSCRIPTION_PLANS,
  sanitizeFxSettings,
  sanitizeSubscriptionPlans,
  type BillingCycle,
  type PaymentProvider,
  type PaymentTransactionRecord,
  type PlanTierId,
  type StoredPaymentConfig,
} from "./payment-types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/payment-store.ts must never be imported in browser/client code.");
}

const CONFIG_JSON = path.join(process.cwd(), "data", "payment-config.json");
const TX_JSON = path.join(process.cwd(), "data", "payment-transactions.json");

export function defaultPaymentConfig(): StoredPaymentConfig {
  return {
    rushpayEnabled: false,
    rushpayMode: "sandbox",
    rushpayApiBase: "https://core.rushpay.cash",
    rushpayApiKey: "",
    rushpayWebhookSecret: "",
    rushpayCurrency: "GHS",
    paystackEnabled: false,
    paystackMode: "test",
    paystackPublicKey: "",
    paystackSecretKey: "",
    paystackWebhookSecret: "",
    paystackCurrency: "GHS",
    stripeEnabled: false,
    stripeMode: "test",
    stripePublishableKey: "",
    stripeSecretKey: "",
    stripeWebhookSecret: "",
    stripeCurrency: "USD",
    paypalEnabled: false,
    paypalMode: "sandbox",
    paypalClientId: "",
    paypalClientSecret: "",
    paypalCurrency: "USD",
    flutterwaveEnabled: false,
    flutterwaveMode: "test",
    flutterwavePublicKey: "",
    flutterwaveSecretKey: "",
    flutterwaveWebhookHash: "",
    flutterwaveCurrency: "USD",
    fxSettings: { ...DEFAULT_FX_SETTINGS },
    plans: DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p, features: [...p.features], entitlements: [...p.entitlements] })),
    showPlansOnPublicSite: true,
    updatedAt: new Date().toISOString(),
    updatedBy: "",
  };
}

function normalizeConfigRow(row: Record<string, unknown>): StoredPaymentConfig {
  const extra = (
    row.extra_gateways && typeof row.extra_gateways === "object"
      ? row.extra_gateways
      : row.extraGateways && typeof row.extraGateways === "object"
        ? row.extraGateways
        : {}
  ) as Record<string, unknown>;
  const hiddenPlanIdSet = new Set(
    Array.isArray(extra.hiddenPlanIds) ? extra.hiddenPlanIds.map((id) => String(id)) : [],
  );
  const rawPlans = sanitizeSubscriptionPlans(row.plans_json ?? row.plans).map((p) =>
    hiddenPlanIdSet.has(p.id) ? { ...p, hiddenFromPublic: true } : p,
  );
  const showPlansRaw =
    extra.showPlansOnPublicSite !== undefined
      ? extra.showPlansOnPublicSite
      : row.showPlansOnPublicSite;

  return {
    rushpayEnabled: Boolean(row.rushpay_enabled ?? row.rushpayEnabled ?? false),
    rushpayMode: String(row.rushpay_mode ?? row.rushpayMode) === "live" ? "live" : "sandbox",
    rushpayApiBase: String(row.rushpay_api_base ?? row.rushpayApiBase ?? "https://core.rushpay.cash").trim() || "https://core.rushpay.cash",
    rushpayApiKey: unsealMailSecret(String(row.rushpay_api_key ?? row.rushpayApiKey ?? "")),
    rushpayWebhookSecret: unsealMailSecret(String(row.rushpay_webhook_secret ?? row.rushpayWebhookSecret ?? "")),
    rushpayCurrency: String(row.rushpay_currency ?? row.rushpayCurrency ?? "GHS").toUpperCase(),
    paystackEnabled: Boolean(row.paystack_enabled ?? row.paystackEnabled ?? false),
    paystackMode: String(row.paystack_mode ?? row.paystackMode) === "live" ? "live" : "test",
    paystackPublicKey: String(row.paystack_public_key ?? row.paystackPublicKey ?? "").trim(),
    paystackSecretKey: unsealMailSecret(String(row.paystack_secret_key ?? row.paystackSecretKey ?? "")),
    paystackWebhookSecret: unsealMailSecret(String(row.paystack_webhook_secret ?? row.paystackWebhookSecret ?? "")),
    paystackCurrency: String(row.paystack_currency ?? row.paystackCurrency ?? "GHS").toUpperCase(),
    stripeEnabled: Boolean(extra.stripeEnabled ?? row.stripeEnabled ?? false),
    stripeMode: String(extra.stripeMode ?? row.stripeMode) === "live" ? "live" : "test",
    stripePublishableKey: String(extra.stripePublishableKey ?? row.stripePublishableKey ?? "").trim(),
    stripeSecretKey: unsealMailSecret(String(extra.stripeSecretKey ?? row.stripeSecretKey ?? "")),
    stripeWebhookSecret: unsealMailSecret(String(extra.stripeWebhookSecret ?? row.stripeWebhookSecret ?? "")),
    stripeCurrency: String(extra.stripeCurrency ?? row.stripeCurrency ?? "USD").toUpperCase(),
    paypalEnabled: Boolean(extra.paypalEnabled ?? row.paypalEnabled ?? false),
    paypalMode: String(extra.paypalMode ?? row.paypalMode) === "live" ? "live" : "sandbox",
    paypalClientId: String(extra.paypalClientId ?? row.paypalClientId ?? "").trim(),
    paypalClientSecret: unsealMailSecret(String(extra.paypalClientSecret ?? row.paypalClientSecret ?? "")),
    paypalCurrency: String(extra.paypalCurrency ?? row.paypalCurrency ?? "USD").toUpperCase(),
    flutterwaveEnabled: Boolean(extra.flutterwaveEnabled ?? row.flutterwaveEnabled ?? false),
    flutterwaveMode: String(extra.flutterwaveMode ?? row.flutterwaveMode) === "live" ? "live" : "test",
    flutterwavePublicKey: String(extra.flutterwavePublicKey ?? row.flutterwavePublicKey ?? "").trim(),
    flutterwaveSecretKey: unsealMailSecret(String(extra.flutterwaveSecretKey ?? row.flutterwaveSecretKey ?? "")),
    flutterwaveWebhookHash: unsealMailSecret(String(extra.flutterwaveWebhookHash ?? row.flutterwaveWebhookHash ?? "")),
    flutterwaveCurrency: String(extra.flutterwaveCurrency ?? row.flutterwaveCurrency ?? "USD").toUpperCase(),
    fxSettings: sanitizeFxSettings(row.fx_settings ?? row.fxSettings),
    plans: rawPlans,
    showPlansOnPublicSite: showPlansRaw !== false,
    updatedAt: String(row.updated_at ?? row.updatedAt ?? new Date().toISOString()),
    updatedBy: String(row.updated_by ?? row.updatedBy ?? ""),
  };
}

function normalizeTxRow(row: Record<string, unknown>): PaymentTransactionRecord {
  const rawProv = String(row.provider ?? "paystack").toLowerCase();
  const provider: PaymentProvider =
    rawProv === "rushpay" || rawProv === "stripe" || rawProv === "paypal" || rawProv === "flutterwave"
      ? rawProv
      : "paystack";
  const planId: PlanTierId = String(row.plan_id ?? row.planId ?? "premium").trim() || "premium";
  const rawCycle = String(row.billing_cycle ?? row.billingCycle ?? "").toLowerCase();
  const billingCycle: BillingCycle =
    rawCycle === "annual" ? "annual" : rawCycle === "quarterly" ? "quarterly" : "monthly";
  const rawStatusVal = String(row.status ?? "pending");
  const status: PaymentTransactionRecord["status"] =
    rawStatusVal === "completed" || rawStatusVal === "failed" || rawStatusVal === "cancelled"
      ? rawStatusVal
      : "pending";
  return {
    id: String(row.id),
    reference: String(row.reference),
    providerReference: String(row.provider_reference ?? row.providerReference ?? ""),
    provider,
    orgId: String(row.org_id ?? row.orgId ?? ""),
    orgName: String(row.org_name ?? row.orgName ?? ""),
    planId,
    planName: String(row.plan_name ?? row.planName ?? ""),
    billingCycle,
    amount: Number(row.amount ?? 0),
    currency: String(row.currency ?? "GHS"),
    customerEmail: String(row.customer_email ?? row.customerEmail ?? ""),
    customerName: String(row.customer_name ?? row.customerName ?? ""),
    status,
    checkoutUrl: String(row.checkout_url ?? row.checkoutUrl ?? ""),
    rawStatus: String(row.raw_status ?? row.rawStatus ?? ""),
    verifiedAt: row.verified_at ? String(row.verified_at) : row.verifiedAt ? String(row.verifiedAt) : undefined,
    createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? row.updatedAt ?? new Date().toISOString()),
  };
}

async function writeAtomicJson(file: string, data: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tmp, file);
}

export async function readPaymentConfig(): Promise<StoredPaymentConfig> {
  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const res = await getPool().query<Record<string, unknown>>(
        `SELECT * FROM payment_configs WHERE id = 'default' LIMIT 1`,
      );
        if (res.rows[0]) {
          const cfg = normalizeConfigRow(res.rows[0]);
          const hiddenFromExtra = new Set(
            cfg.plans.filter((p) => p.hiddenFromPublic).map((p) => p.id),
          );
          // Also prefer normalized subscription_plans rows if populated
          try {
            const planRows = await getPool().query<Record<string, unknown>>(
              `SELECT * FROM subscription_plans ORDER BY sort_order ASC, id ASC`,
            );
            if (planRows.rows.length > 0) {
              cfg.plans = sanitizeSubscriptionPlans(
                planRows.rows.map((p) => {
                  const id = String(p.id);
                  return {
                    id,
                    name: String(p.name),
                    tagline: String(p.tagline ?? ""),
                    badge: String(p.badge ?? ""),
                    monthlyPrice: Number(p.monthly_price ?? 0),
                    quarterlyPrice: Number(p.quarterly_price ?? 0) || undefined,
                    annualPrice: Number(p.annual_price ?? 0),
                    currency: String(p.currency ?? "GHS"),
                    seats: Number(p.seats ?? 25),
                    featured: Boolean(p.featured),
                    ctaLabel: String(p.cta_label ?? "Choose Plan"),
                    features: Array.isArray(p.features) ? p.features : [],
                    entitlements: Array.isArray(p.entitlements) ? p.entitlements : undefined,
                    ...(hiddenFromExtra.has(id) ? { hiddenFromPublic: true } : {}),
                  };
                }),
              );
            }
          } catch {
            // subscription_plans table not migrated yet; fall back cleanly to payment_configs.plans_json
          }
          return cfg;
        }
      return defaultPaymentConfig();
    } catch (error) {
      console.warn("[aegis-payments] PG read fallback to JSON:", error instanceof Error ? error.message : error);
    }
  }
  try {
    const raw = await fs.readFile(CONFIG_JSON, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? normalizeConfigRow(parsed) : defaultPaymentConfig();
  } catch {
    return defaultPaymentConfig();
  }
}

export async function writePaymentConfig(config: StoredPaymentConfig): Promise<StoredPaymentConfig> {
  const now = new Date().toISOString();
  const next: StoredPaymentConfig = {
    ...config,
    fxSettings: sanitizeFxSettings(config.fxSettings),
    plans: sanitizeSubscriptionPlans(config.plans),
    updatedAt: now,
  };
  const sealedRushKey = sealMailSecret(next.rushpayApiKey);
  const sealedRushWh = sealMailSecret(next.rushpayWebhookSecret);
  const sealedPayKey = sealMailSecret(next.paystackSecretKey);
  const sealedPayWh = sealMailSecret(next.paystackWebhookSecret);
  const sealedExtra = {
    stripeEnabled: Boolean(next.stripeEnabled),
    stripeMode: next.stripeMode === "live" ? "live" : "test",
    stripePublishableKey: next.stripePublishableKey.trim(),
    stripeSecretKey: sealMailSecret(next.stripeSecretKey),
    stripeWebhookSecret: sealMailSecret(next.stripeWebhookSecret),
    stripeCurrency: next.stripeCurrency.trim().toUpperCase() || "USD",
    paypalEnabled: Boolean(next.paypalEnabled),
    paypalMode: next.paypalMode === "live" ? "live" : "sandbox",
    paypalClientId: next.paypalClientId.trim(),
    paypalClientSecret: sealMailSecret(next.paypalClientSecret),
    paypalCurrency: next.paypalCurrency.trim().toUpperCase() || "USD",
    flutterwaveEnabled: Boolean(next.flutterwaveEnabled),
    flutterwaveMode: next.flutterwaveMode === "live" ? "live" : "test",
    flutterwavePublicKey: next.flutterwavePublicKey.trim(),
    flutterwaveSecretKey: sealMailSecret(next.flutterwaveSecretKey),
    flutterwaveWebhookHash: sealMailSecret(next.flutterwaveWebhookHash),
    flutterwaveCurrency: next.flutterwaveCurrency.trim().toUpperCase() || "USD",
    showPlansOnPublicSite: next.showPlansOnPublicSite !== false,
    hiddenPlanIds: next.plans.filter((p) => p.hiddenFromPublic).map((p) => p.id),
  };

  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      await getPool().query(
        `
        INSERT INTO payment_configs (
          id, rushpay_enabled, rushpay_mode, rushpay_api_base, rushpay_api_key, rushpay_webhook_secret, rushpay_currency,
          paystack_enabled, paystack_mode, paystack_public_key, paystack_secret_key, paystack_webhook_secret, paystack_currency,
          plans_json, extra_gateways, fx_settings, updated_at, updated_by
        ) VALUES (
          'default', $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13::jsonb, $14::jsonb, $15::jsonb, $16, $17
        )
        ON CONFLICT (id) DO UPDATE SET
          rushpay_enabled = EXCLUDED.rushpay_enabled,
          rushpay_mode = EXCLUDED.rushpay_mode,
          rushpay_api_base = EXCLUDED.rushpay_api_base,
          rushpay_api_key = EXCLUDED.rushpay_api_key,
          rushpay_webhook_secret = EXCLUDED.rushpay_webhook_secret,
          rushpay_currency = EXCLUDED.rushpay_currency,
          paystack_enabled = EXCLUDED.paystack_enabled,
          paystack_mode = EXCLUDED.paystack_mode,
          paystack_public_key = EXCLUDED.paystack_public_key,
          paystack_secret_key = EXCLUDED.paystack_secret_key,
          paystack_webhook_secret = EXCLUDED.paystack_webhook_secret,
          paystack_currency = EXCLUDED.paystack_currency,
          plans_json = EXCLUDED.plans_json,
          extra_gateways = EXCLUDED.extra_gateways,
          fx_settings = EXCLUDED.fx_settings,
          updated_at = EXCLUDED.updated_at,
          updated_by = EXCLUDED.updated_by
        `,
        [
          next.rushpayEnabled,
          next.rushpayMode,
          next.rushpayApiBase,
          sealedRushKey,
          sealedRushWh,
          next.rushpayCurrency,
          next.paystackEnabled,
          next.paystackMode,
          next.paystackPublicKey,
          sealedPayKey,
          sealedPayWh,
          next.paystackCurrency,
          JSON.stringify(next.plans),
          JSON.stringify(sealedExtra),
          JSON.stringify(next.fxSettings),
          next.updatedAt,
          next.updatedBy,
        ],
      );
      // Sync normalized subscription_plans table (non-blocking if migration 010 hasn't run yet)
      try {
        const pool = getPool();
        await pool.query(`ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS quarterly_price NUMERIC(14, 2) NOT NULL DEFAULT 0`);
        const ids = next.plans.map((p) => p.id);
        if (ids.length > 0) {
          await pool.query(`DELETE FROM subscription_plans WHERE NOT (id = ANY($1::text[]))`, [ids]);
        }
        for (let i = 0; i < next.plans.length; i++) {
          const p = next.plans[i];
          await pool.query(
            `
            INSERT INTO subscription_plans (
              id, name, tagline, badge, monthly_price, quarterly_price, annual_price, currency,
              seats, featured, cta_label, features, entitlements, sort_order, updated_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14,$15)
            ON CONFLICT (id) DO UPDATE SET
              name = EXCLUDED.name,
              tagline = EXCLUDED.tagline,
              badge = EXCLUDED.badge,
              monthly_price = EXCLUDED.monthly_price,
              quarterly_price = EXCLUDED.quarterly_price,
              annual_price = EXCLUDED.annual_price,
              currency = EXCLUDED.currency,
              seats = EXCLUDED.seats,
              featured = EXCLUDED.featured,
              cta_label = EXCLUDED.cta_label,
              features = EXCLUDED.features,
              entitlements = EXCLUDED.entitlements,
              sort_order = EXCLUDED.sort_order,
              updated_at = EXCLUDED.updated_at
            `,
            [
              p.id,
              p.name,
              p.tagline,
              p.badge ?? "",
              p.monthlyPrice,
              p.quarterlyPrice ?? Math.round(p.monthlyPrice * 3 * 0.95),
              p.annualPrice,
              p.currency,
              p.seats,
              Boolean(p.featured),
              p.ctaLabel,
              JSON.stringify(p.features ?? []),
              JSON.stringify(p.entitlements ?? []),
              i,
              next.updatedAt,
            ],
          );
        }
      } catch {
        // non-blocking if subscription_plans table does not exist yet
      }
      return next;
    } catch (error) {
      console.warn("[aegis-payments] PG write fallback to JSON:", error instanceof Error ? error.message : error);
    }
  }

  await writeAtomicJson(CONFIG_JSON, {
    ...next,
    rushpayApiKey: sealedRushKey,
    rushpayWebhookSecret: sealedRushWh,
    paystackSecretKey: sealedPayKey,
    paystackWebhookSecret: sealedPayWh,
    extraGateways: sealedExtra,
    stripeSecretKey: sealedExtra.stripeSecretKey,
    stripeWebhookSecret: sealedExtra.stripeWebhookSecret,
    paypalClientSecret: sealedExtra.paypalClientSecret,
    flutterwaveSecretKey: sealedExtra.flutterwaveSecretKey,
    flutterwaveWebhookHash: sealedExtra.flutterwaveWebhookHash,
  });
  return next;
}

async function readTxJson(): Promise<PaymentTransactionRecord[]> {
  try {
    const raw = await fs.readFile(TX_JSON, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeTxRow) : [];
  } catch {
    return [];
  }
}

export async function savePaymentTransaction(tx: PaymentTransactionRecord): Promise<PaymentTransactionRecord> {
  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      await getPool().query(
        `
        INSERT INTO payment_transactions (
          id, reference, provider_reference, provider, org_id, org_name,
          plan_id, plan_name, billing_cycle, amount, currency,
          customer_email, customer_name, status, checkout_url, raw_status,
          verified_at, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11,
          $12, $13, $14, $15, $16,
          $17, $18, $19
        )
        ON CONFLICT (reference) DO UPDATE SET
          provider_reference = EXCLUDED.provider_reference,
          status = EXCLUDED.status,
          checkout_url = EXCLUDED.checkout_url,
          raw_status = EXCLUDED.raw_status,
          verified_at = EXCLUDED.verified_at,
          updated_at = EXCLUDED.updated_at
        `,
        [
          tx.id,
          tx.reference,
          tx.providerReference,
          tx.provider,
          tx.orgId,
          tx.orgName,
          tx.planId,
          tx.planName,
          tx.billingCycle,
          tx.amount,
          tx.currency,
          tx.customerEmail,
          tx.customerName,
          tx.status,
          tx.checkoutUrl,
          tx.rawStatus,
          tx.verifiedAt ?? null,
          tx.createdAt,
          tx.updatedAt,
        ],
      );
      return tx;
    } catch (error) {
      console.warn("[aegis-payments] PG tx write fallback:", error instanceof Error ? error.message : error);
    }
  }

  const list = await readTxJson();
  const idx = list.findIndex((item) => item.reference === tx.reference);
  if (idx >= 0) list[idx] = tx;
  else list.unshift(tx);
  await writeAtomicJson(TX_JSON, list.slice(0, 500));
  return tx;
}

export async function findPaymentTransaction(reference: string): Promise<PaymentTransactionRecord | null> {
  const ref = String(reference || "").trim();
  if (!ref) return null;
  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const res = await getPool().query<Record<string, unknown>>(
        `SELECT * FROM payment_transactions WHERE reference = $1 OR provider_reference = $1 LIMIT 1`,
        [ref],
      );
      return res.rows[0] ? normalizeTxRow(res.rows[0]) : null;
    } catch {
      // fallback
    }
  }
  const list = await readTxJson();
  return list.find((item) => item.reference === ref || item.providerReference === ref) ?? null;
}

export async function listPaymentTransactions(limit = 50): Promise<PaymentTransactionRecord[]> {
  const safeLimit = Math.min(200, Math.max(1, limit));
  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const res = await getPool().query<Record<string, unknown>>(
        `SELECT * FROM payment_transactions ORDER BY created_at DESC LIMIT $1`,
        [safeLimit],
      );
      return res.rows.map(normalizeTxRow);
    } catch {
      // fallback
    }
  }
  const list = await readTxJson();
  return list.slice(0, safeLimit);
}
