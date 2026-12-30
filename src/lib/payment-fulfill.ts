import { appendAudit, updateStore } from "./store";
import { findPaymentTransaction, readPaymentConfig, savePaymentTransaction } from "./payment-store";
import {
  verifyFlutterwavePayment,
  verifyPayPalPayment,
  verifyPaystackPayment,
  verifyRushPayPayment,
  verifyStripePayment,
} from "./payment-gateways";
import type { PaymentTransactionRecord } from "./payment-types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/payment-fulfill.ts must never be imported in browser/client code.");
}

const inFlightVerifications = new Map<
  string,
  Promise<{ ok: true; paid: boolean; transaction: PaymentTransactionRecord } | { ok: false; error: string }>
>();

function addPeriodIso(cycle: "monthly" | "quarterly" | "annual"): string {
  const d = new Date();
  const monthsToAdd = cycle === "annual" ? 12 : cycle === "quarterly" ? 3 : 1;
  const rawMonth = d.getUTCMonth() + monthsToAdd;
  const targetYear = d.getUTCFullYear() + Math.floor(rawMonth / 12);
  const targetMonth = rawMonth % 12;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const safeDay = Math.min(d.getUTCDate(), maxDay);
  return new Date(Date.UTC(targetYear, targetMonth, safeDay)).toISOString().slice(0, 10);
}

export async function applySubscriptionFulfillment(tx: PaymentTransactionRecord) {
  const cfg = await readPaymentConfig();
  const planCard = cfg.plans.find((p) => p.id === tx.planId);
  const nextRenewal = addPeriodIso(tx.billingCycle);

  await updateStore((draft) => {
    const list = draft.platformOrgs ?? [];
    const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
    const normalizedTxOrgId = tx.orgId === "ten-meridian" ? "org-meridian" : tx.orgId;
    const targetOrg =
      list.find((o) => o.id === normalizedTxOrgId || o.id === tx.orgId) ??
      list.find((o) => tx.orgName && o.name.toLowerCase() === tx.orgName.toLowerCase()) ??
      list.find((o) => tx.customerEmail && o.contact.toLowerCase() === tx.customerEmail.toLowerCase()) ??
      (normalizedTxOrgId === primaryOrgId || tx.orgId === draft.tenant.id ? list.find((o) => o.id === primaryOrgId) : undefined);

    if (targetOrg) {
      targetOrg.plan = tx.planId;
      targetOrg.status = "active";
      if (planCard && planCard.seats > targetOrg.seats) {
        targetOrg.seats = planCard.seats;
      }
      targetOrg.renewsOn = nextRenewal;
      if (targetOrg.id === primaryOrgId || targetOrg.id === draft.tenant.id) {
        draft.tenant.plan = tx.planId;
      }
    }

    appendAudit(draft, {
      actor: tx.customerName || tx.customerEmail || "Billing Checkout",
      action: "SUBSCRIPTION_PAYMENT_COMPLETED",
      entity: targetOrg?.id || tx.reference,
      after: `${tx.provider.toUpperCase()} ${tx.currency} ${tx.amount} · ${tx.planName} (${tx.billingCycle})`,
    });
  });
}

async function verifyAndFulfillPaymentInternal(reference: string): Promise<
  | { ok: true; paid: boolean; transaction: PaymentTransactionRecord }
  | { ok: false; error: string }
> {
  const tx = await findPaymentTransaction(reference);
  if (!tx) {
    return { ok: false, error: "Payment transaction reference was not found." };
  }
  if (tx.status === "completed") {
    return { ok: true, paid: true, transaction: tx };
  }

  const cfg = await readPaymentConfig();
  const lookupRef = tx.providerReference || tx.reference;
  const check =
    tx.provider === "rushpay"
      ? await verifyRushPayPayment(cfg, lookupRef)
      : tx.provider === "stripe"
        ? await verifyStripePayment(cfg, lookupRef)
        : tx.provider === "paypal"
          ? await verifyPayPalPayment(cfg, lookupRef)
          : tx.provider === "flutterwave"
            ? await verifyFlutterwavePayment(cfg, tx.reference)
            : await verifyPaystackPayment(cfg, lookupRef);

  if (!check.ok) {
    return { ok: false, error: check.error };
  }

  const now = new Date().toISOString();
  if (check.paid) {
    // Verify paid amount matches expected transaction amount within rounding tolerance
    if (typeof check.amount === "number" && Number.isFinite(check.amount) && check.amount + 0.01 < tx.amount) {
      return {
        ok: false,
        error: `Verified payment amount (${check.amount}) does not cover expected invoice total (${tx.amount} ${tx.currency}).`,
      };
    }

    // Re-read transaction right before writing to guard against concurrent completion
    const latest = await findPaymentTransaction(tx.reference);
    if (latest?.status === "completed") {
      return { ok: true, paid: true, transaction: latest };
    }

    const updated: PaymentTransactionRecord = {
      ...tx,
      status: "completed",
      rawStatus: check.rawStatus,
      verifiedAt: now,
      updatedAt: now,
    };
    await savePaymentTransaction(updated);
    await applySubscriptionFulfillment(updated);
    return { ok: true, paid: true, transaction: updated };
  }

  const failedStates = ["failed", "abandoned", "reversed", "cancelled", "expired"];
  const nextStatus: PaymentTransactionRecord["status"] = failedStates.includes(check.rawStatus.toLowerCase())
    ? "failed"
    : "pending";
  const updated: PaymentTransactionRecord = {
    ...tx,
    status: nextStatus,
    rawStatus: check.rawStatus,
    updatedAt: now,
  };
  await savePaymentTransaction(updated);
  return { ok: true, paid: false, transaction: updated };
}

export async function verifyAndFulfillPayment(reference: string): Promise<
  | { ok: true; paid: boolean; transaction: PaymentTransactionRecord }
  | { ok: false; error: string }
> {
  const key = reference.trim();
  const existing = inFlightVerifications.get(key);
  if (existing) return existing;
  const promise = verifyAndFulfillPaymentInternal(key).finally(() => {
    inFlightVerifications.delete(key);
  });
  inFlightVerifications.set(key, promise);
  return promise;
}
