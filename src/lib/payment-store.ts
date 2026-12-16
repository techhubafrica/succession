import fs from "fs/promises";
import path from "path";
import { getPool, isDatabaseConfigured } from "./db";
import { ensurePgReady } from "./pg-store";
import { sealMailSecret, unsealMailSecret } from "./mail-store";
import {
  DEFAULT_SUBSCRIPTION_PLANS,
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
    plans: DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p, features: [...p.features] })),
    updatedAt: new Date().toISOString(),
    updatedBy: "",
  };
}

function normalizeConfigRow(row: Record<string, unknown>): StoredPaymentConfig {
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
    plans: sanitizeSubscriptionPlans(row.plans_json ?? row.plans),
    updatedAt: String(row.updated_at ?? row.updatedAt ?? new Date().toISOString()),
    updatedBy: String(row.updated_by ?? row.updatedBy ?? ""),
  };
}

function normalizeTxRow(row: Record<string, unknown>): PaymentTransactionRecord {
  const provider: PaymentProvider = String(row.provider) === "rushpay" ? "rushpay" : "paystack";
  const planId: PlanTierId = String(row.plan_id ?? row.planId ?? "growth").trim() || "growth";
  const billingCycle: BillingCycle =
    String(row.billing_cycle ?? row.billingCycle) === "annual" ? "annual" : "monthly";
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
        // Also prefer normalized subscription_plans rows if populated
        try {
          const planRows = await getPool().query<Record<string, unknown>>(
            `SELECT * FROM subscription_plans ORDER BY sort_order ASC, id ASC`,
          );
          if (planRows.rows.length > 0) {
            cfg.plans = sanitizeSubscriptionPlans(
              planRows.rows.map((p) => ({
                id: String(p.id),
                name: String(p.name),
                tagline: String(p.tagline ?? ""),
                badge: String(p.badge ?? ""),
                monthlyPrice: Number(p.monthly_price ?? 0),
                annualPrice: Number(p.annual_price ?? 0),
                currency: String(p.currency ?? "GHS"),
                seats: Number(p.seats ?? 25),
                featured: Boolean(p.featured),
                ctaLabel: String(p.cta_label ?? "Choose Plan"),
                features: Array.isArray(p.features) ? p.features : [],
                entitlements: Array.isArray(p.entitlements) ? p.entitlements : undefined,
              })),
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
    plans: sanitizeSubscriptionPlans(config.plans),
    updatedAt: now,
  };
  const sealedRushKey = sealMailSecret(next.rushpayApiKey);
  const sealedRushWh = sealMailSecret(next.rushpayWebhookSecret);
  const sealedPayKey = sealMailSecret(next.paystackSecretKey);
  const sealedPayWh = sealMailSecret(next.paystackWebhookSecret);

  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      await getPool().query(
        `
        INSERT INTO payment_configs (
          id, rushpay_enabled, rushpay_mode, rushpay_api_base, rushpay_api_key, rushpay_webhook_secret, rushpay_currency,
          paystack_enabled, paystack_mode, paystack_public_key, paystack_secret_key, paystack_webhook_secret, paystack_currency,
          plans_json, updated_at, updated_by
        ) VALUES (
          'default', $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13::jsonb, $14, $15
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
          next.updatedAt,
          next.updatedBy,
        ],
      );
      // Sync normalized subscription_plans table (non-blocking if migration 010 hasn't run yet)
      try {
        const pool = getPool();
        const ids = next.plans.map((p) => p.id);
        if (ids.length > 0) {
          await pool.query(`DELETE FROM subscription_plans WHERE NOT (id = ANY($1::text[]))`, [ids]);
        }
        for (let i = 0; i < next.plans.length; i++) {
          const p = next.plans[i];
          await pool.query(
            `
            INSERT INTO subscription_plans (
              id, name, tagline, badge, monthly_price, annual_price, currency,
              seats, featured, cta_label, features, entitlements, sort_order, updated_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13,$14)
            ON CONFLICT (id) DO UPDATE SET
              name = EXCLUDED.name,
              tagline = EXCLUDED.tagline,
              badge = EXCLUDED.badge,
              monthly_price = EXCLUDED.monthly_price,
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
