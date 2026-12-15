import { createHmac, timingSafeEqual } from "crypto";
import type { StoredPaymentConfig } from "./payment-types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/payment-gateways.ts must never be imported in browser/client code.");
}

function cleanBaseUrl(url: string, fallback: string): string {
  const raw = String(url || fallback).trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(raw) ? raw : fallback;
}

/* ==================== RUSHPAY (https://core.rushpay.cash) ==================== */

export async function testRushPayConnection(cfg: {
  apiBase: string;
  apiKey: string;
}): Promise<{ ok: true; message: string; mode: "sandbox" | "live" } | { ok: false; error: string }> {
  const apiKey = cfg.apiKey.trim();
  if (!apiKey) return { ok: false, error: "Enter your RushPay Merchant API key (rp_... or rp_test_...)." };
  const base = cleanBaseUrl(cfg.apiBase, "https://core.rushpay.cash");
  try {
    const res = await fetch(`${base}/api/v1/merchant/transactions?limit=1`, {
      method: "GET",
      headers: {
        "X-API-Key": apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.message || data?.error || `RushPay rejected credentials (HTTP ${res.status}).`;
      return { ok: false, error: String(msg) };
    }
    const isSandbox = apiKey.startsWith("rp_test_");
    return {
      ok: true,
      mode: isSandbox ? "sandbox" : "live",
      message: `Connected to RushPay (${isSandbox ? "Sandbox" : "Live"} mode verified).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Could not reach RushPay API: ${err.message}` : "Could not reach RushPay API.",
    };
  }
}

export async function initializeRushPayPayment(params: {
  config: StoredPaymentConfig;
  amount: number;
  description: string;
  callbackUrl: string;
  returnUrl: string;
  metadata: Record<string, unknown>;
}): Promise<
  | { ok: true; providerReference: string; checkoutUrl: string; rawStatus: string }
  | { ok: false; error: string }
> {
  const apiKey = params.config.rushpayApiKey.trim();
  if (!apiKey) return { ok: false, error: "RushPay API key is not configured yet." };
  if (params.amount < 1) {
    return { ok: false, error: "RushPay requires a minimum payment amount of GH₵1.00." };
  }
  const base = cleanBaseUrl(params.config.rushpayApiBase, "https://core.rushpay.cash");
  try {
    const res = await fetch(`${base}/api/v1/merchant/payments/create`, {
      method: "POST",
      headers: {
        "X-API-Key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        amount: params.amount.toFixed(2),
        description: params.description,
        callback_url: params.callbackUrl,
        return_url: params.returnUrl,
        metadata: params.metadata,
      }),
      cache: "no-store",
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || payload?.success === false) {
      const msg = payload?.message || payload?.error || `RushPay checkout error (HTTP ${res.status}).`;
      return { ok: false, error: String(msg) };
    }
    const inner = payload?.data ?? payload ?? {};
    const providerReference = String(
      inner.payment_reference ?? inner.reference ?? inner.paymentReference ?? "",
    ).trim();
    const checkoutUrl = String(
      inner.checkout_url ??
        inner.payment_url ??
        inner.hosted_url ??
        inner.url ??
        (providerReference ? `https://rushpay.cash/checkout/${encodeURIComponent(providerReference)}` : ""),
    ).trim();

    if (!providerReference || !checkoutUrl) {
      return { ok: false, error: "RushPay did not return a payment reference or checkout URL." };
    }
    return {
      ok: true,
      providerReference,
      checkoutUrl,
      rawStatus: String(inner.status ?? "pending"),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `RushPay request failed: ${err.message}` : "RushPay request failed.",
    };
  }
}

export async function verifyRushPayPayment(
  config: StoredPaymentConfig,
  paymentReference: string,
): Promise<{ ok: true; paid: boolean; rawStatus: string; amount?: number } | { ok: false; error: string }> {
  const apiKey = config.rushpayApiKey.trim();
  if (!apiKey) return { ok: false, error: "RushPay API key is not configured." };
  const base = cleanBaseUrl(config.rushpayApiBase, "https://core.rushpay.cash");
  try {
    const res = await fetch(
      `${base}/api/v1/merchant/payments/status?payment_reference=${encodeURIComponent(paymentReference)}`,
      {
        method: "GET",
        headers: {
          "X-API-Key": apiKey,
          Accept: "application/json",
        },
        cache: "no-store",
      },
    );
    const payload = await res.json().catch(() => null);
    if (!res.ok || payload?.success === false) {
      return { ok: false, error: String(payload?.message || payload?.error || `RushPay verify failed (HTTP ${res.status}).`) };
    }
    const inner = payload?.data ?? payload ?? {};
    const status = String(inner.status ?? "").toLowerCase();
    // Per RushPay OpenAPI spec: fulfill only when status === "completed" (and paid && verified if provided)
    const paid =
      status === "completed" &&
      (inner.paid === undefined || Boolean(inner.paid)) &&
      (inner.verified === undefined || Boolean(inner.verified));
    const amount = inner.amount !== undefined ? Number(inner.amount) : undefined;
    return { ok: true, paid, rawStatus: status || "pending", amount };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not verify RushPay transaction.",
    };
  }
}

export function verifyRushPayWebhookSignature(rawBody: string, signatureHeader: string, webhookSecret: string): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const expected = createHmac("sha256", webhookSecret).update(rawBody, "utf8").digest("hex").toLowerCase();
  const actual = signatureHeader.trim().toLowerCase().replace(/^sha256=/, "");
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ==================== PAYSTACK (https://api.paystack.co) ==================== */

export async function testPaystackConnection(cfg: {
  secretKey: string;
}): Promise<{ ok: true; message: string; mode: "test" | "live" } | { ok: false; error: string }> {
  const secretKey = cfg.secretKey.trim();
  if (!secretKey) return { ok: false, error: "Enter your Paystack Secret Key (sk_test_... or sk_live_...)." };
  try {
    const res = await fetch("https://api.paystack.co/transaction?perPage=1", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.status) {
      return { ok: false, error: String(data?.message || `Paystack rejected the secret key (HTTP ${res.status}).`) };
    }
    const isLive = secretKey.startsWith("sk_live_");
    return {
      ok: true,
      mode: isLive ? "live" : "test",
      message: `Connected to Paystack (${isLive ? "Live" : "Test"} mode verified).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Could not reach Paystack API: ${err.message}` : "Could not reach Paystack API.",
    };
  }
}

export async function initializePaystackPayment(params: {
  config: StoredPaymentConfig;
  email: string;
  amount: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, unknown>;
}): Promise<
  | { ok: true; providerReference: string; checkoutUrl: string; rawStatus: string }
  | { ok: false; error: string }
> {
  const secretKey = params.config.paystackSecretKey.trim();
  if (!secretKey) return { ok: false, error: "Paystack secret key is not configured yet." };
  const amountSubunits = Math.round(params.amount * 100);
  if (amountSubunits < 100) {
    return { ok: false, error: "Payment amount must be at least 1.00 in your billing currency." };
  }
  try {
    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: params.email.trim().toLowerCase(),
        amount: amountSubunits,
        currency: (params.currency || params.config.paystackCurrency || "GHS").toUpperCase(),
        reference: params.reference,
        callback_url: params.callbackUrl,
        metadata: params.metadata,
      }),
      cache: "no-store",
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || !payload?.status || !payload?.data?.authorization_url) {
      return {
        ok: false,
        error: String(payload?.message || `Paystack could not initialize checkout (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      providerReference: String(payload.data.reference || params.reference),
      checkoutUrl: String(payload.data.authorization_url),
      rawStatus: "pending",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Paystack request failed: ${err.message}` : "Paystack request failed.",
    };
  }
}

export async function verifyPaystackPayment(
  config: StoredPaymentConfig,
  reference: string,
): Promise<{ ok: true; paid: boolean; rawStatus: string; amount?: number } | { ok: false; error: string }> {
  const secretKey = config.paystackSecretKey.trim();
  if (!secretKey) return { ok: false, error: "Paystack secret key is not configured." };
  try {
    const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || !payload?.status) {
      return { ok: false, error: String(payload?.message || `Paystack verify failed (HTTP ${res.status}).`) };
    }
    const status = String(payload?.data?.status ?? "").toLowerCase();
    const paid = status === "success";
    const amount = payload?.data?.amount !== undefined ? Number(payload.data.amount) / 100 : undefined;
    return { ok: true, paid, rawStatus: status || "pending", amount };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not verify Paystack transaction.",
    };
  }
}

export function verifyPaystackWebhookSignature(rawBody: string, signatureHeader: string, secret: string): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = createHmac("sha512", secret).update(rawBody, "utf8").digest("hex").toLowerCase();
  const actual = signatureHeader.trim().toLowerCase();
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
