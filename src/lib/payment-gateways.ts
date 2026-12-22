import { createHmac, timingSafeEqual } from "crypto";
import type { StoredPaymentConfig } from "./payment-types";
import { resilientFetch, validateSafeHttpsBaseUrl } from "./net-guard";

if (typeof window !== "undefined") {
  throw new Error("src/lib/payment-gateways.ts must never be imported in browser/client code.");
}

/* ==================== RUSHPAY (https://core.rushpay.cash) ==================== */

export async function testRushPayConnection(cfg: {
  apiBase: string;
  apiKey: string;
}): Promise<{ ok: true; message: string; mode: "sandbox" | "live" } | { ok: false; error: string }> {
  const apiKey = cfg.apiKey.trim();
  if (!apiKey) return { ok: false, error: "Enter your RushPay Merchant API key (rp_... or rp_test_...)." };
  const safeBase = await validateSafeHttpsBaseUrl(cfg.apiBase, "https://core.rushpay.cash", "RushPay API Base URL");
  if (!safeBase.ok) return { ok: false, error: safeBase.error };
  const base = safeBase.url;
  try {
    const res = await resilientFetch(`${base}/api/v1/merchant/transactions?limit=1`, {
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
  const safeBase = await validateSafeHttpsBaseUrl(params.config.rushpayApiBase, "https://core.rushpay.cash", "RushPay API Base URL");
  if (!safeBase.ok) return { ok: false, error: safeBase.error };
  const base = safeBase.url;
  try {
    const res = await resilientFetch(`${base}/api/v1/merchant/payments/create`, {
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
  const safeBase = await validateSafeHttpsBaseUrl(config.rushpayApiBase, "https://core.rushpay.cash", "RushPay API Base URL");
  if (!safeBase.ok) return { ok: false, error: safeBase.error };
  const base = safeBase.url;
  try {
    const res = await resilientFetch(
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
    const res = await resilientFetch("https://api.paystack.co/transaction?perPage=1", {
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
    const res = await resilientFetch("https://api.paystack.co/transaction/initialize", {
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
    const res = await resilientFetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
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

/* ==================== STRIPE (https://api.stripe.com/v1) ==================== */

export async function testStripeConnection(cfg: {
  secretKey: string;
}): Promise<{ ok: true; message: string; mode: "test" | "live" } | { ok: false; error: string }> {
  const secretKey = cfg.secretKey.trim();
  if (!secretKey) return { ok: false, error: "Enter your Stripe Secret Key (sk_test_... or sk_live_...)." };
  try {
    const res = await resilientFetch("https://api.stripe.com/v1/balance", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: String(data?.error?.message || `Stripe rejected credentials (HTTP ${res.status}).`) };
    }
    const isLive = secretKey.startsWith("sk_live_");
    return {
      ok: true,
      mode: isLive ? "live" : "test",
      message: `Connected to Stripe (${isLive ? "Live" : "Test"} mode verified).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Could not reach Stripe API: ${err.message}` : "Could not reach Stripe API.",
    };
  }
}

export async function initializeStripePayment(params: {
  config: StoredPaymentConfig;
  email: string;
  amount: number;
  currency: string;
  description: string;
  reference: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<
  | { ok: true; providerReference: string; checkoutUrl: string; rawStatus: string }
  | { ok: false; error: string }
> {
  const secretKey = params.config.stripeSecretKey.trim();
  if (!secretKey) return { ok: false, error: "Stripe secret key is not configured yet." };
  const unitAmount = Math.round(params.amount * 100);
  if (unitAmount < 50) {
    return { ok: false, error: "Stripe requires a minimum payment amount of 0.50." };
  }
  const currency = (params.currency || params.config.stripeCurrency || "USD").toLowerCase();
  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("success_url", params.successUrl);
  form.set("cancel_url", params.cancelUrl);
  form.set("client_reference_id", params.reference);
  form.set("customer_email", params.email.trim().toLowerCase());
  form.set("line_items[0][quantity]", "1");
  form.set("line_items[0][price_data][currency]", currency);
  form.set("line_items[0][price_data][unit_amount]", String(unitAmount));
  form.set("line_items[0][price_data][product_data][name]", params.description);
  for (const [k, v] of Object.entries(params.metadata)) {
    if (v) form.set(`metadata[${k}]`, String(v));
  }

  try {
    const res = await resilientFetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: form.toString(),
      cache: "no-store",
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || !payload?.id || !payload?.url) {
      return {
        ok: false,
        error: String(payload?.error?.message || `Stripe checkout failed (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      providerReference: String(payload.id),
      checkoutUrl: String(payload.url),
      rawStatus: String(payload.payment_status ?? "unpaid"),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Stripe request failed: ${err.message}` : "Stripe request failed.",
    };
  }
}

export async function verifyStripePayment(
  config: StoredPaymentConfig,
  sessionId: string,
): Promise<{ ok: true; paid: boolean; rawStatus: string; amount?: number } | { ok: false; error: string }> {
  const secretKey = config.stripeSecretKey.trim();
  if (!secretKey) return { ok: false, error: "Stripe secret key is not configured." };
  try {
    const res = await resilientFetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: String(payload?.error?.message || `Stripe verify failed (HTTP ${res.status}).`) };
    }
    const status = String(payload?.payment_status ?? payload?.status ?? "").toLowerCase();
    const paid = status === "paid";
    const amount = payload?.amount_total !== undefined ? Number(payload.amount_total) / 100 : undefined;
    return { ok: true, paid, rawStatus: status || "pending", amount };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not verify Stripe session." };
  }
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
  options?: { maxAgeSec?: number },
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  let t = "";
  const v1List: string[] = [];
  for (const item of signatureHeader.split(",")) {
    const idx = item.indexOf("=");
    if (idx < 0) continue;
    const key = item.slice(0, idx).trim();
    const val = item.slice(idx + 1).trim();
    if (key === "t" && val) t = val;
    else if (key === "v1" && val) v1List.push(val.toLowerCase());
  }
  if (!t || !v1List.length) return false;
  if (options?.maxAgeSec && options.maxAgeSec > 0) {
    const tsSec = Number(t);
    if (!Number.isFinite(tsSec) || Math.abs(Date.now() / 1000 - tsSec) > options.maxAgeSec) {
      return false;
    }
  }
  const expected = createHmac("sha256", webhookSecret).update(`${t}.${rawBody}`, "utf8").digest("hex").toLowerCase();
  const b = Buffer.from(expected);
  return v1List.some((sig) => {
    const a = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

/* ==================== PAYPAL (REST v2 Orders API) ==================== */

function paypalBase(mode: "sandbox" | "live"): string {
  return mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
}

async function getPayPalAccessToken(cfg: {
  mode: "sandbox" | "live";
  clientId: string;
  clientSecret: string;
}): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const clientId = cfg.clientId.trim();
  const clientSecret = cfg.clientSecret.trim();
  if (!clientId || !clientSecret) {
    return { ok: false, error: "Enter both your PayPal Client ID and Client Secret." };
  }
  try {
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const res = await resilientFetch(`${paypalBase(cfg.mode)}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: "grant_type=client_credentials",
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.access_token) {
      return { ok: false, error: String(data?.error_description || data?.message || `PayPal rejected credentials (HTTP ${res.status}).`) };
    }
    return { ok: true, token: String(data.access_token) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Could not reach PayPal API: ${err.message}` : "Could not reach PayPal API.",
    };
  }
}

export async function testPayPalConnection(cfg: {
  mode: "sandbox" | "live";
  clientId: string;
  clientSecret: string;
}): Promise<{ ok: true; message: string; mode: "sandbox" | "live" } | { ok: false; error: string }> {
  const auth = await getPayPalAccessToken(cfg);
  if (!auth.ok) return auth;
  return {
    ok: true,
    mode: cfg.mode,
    message: `Connected to PayPal (${cfg.mode === "live" ? "Live" : "Sandbox"} OAuth verified).`,
  };
}

export async function initializePayPalPayment(params: {
  config: StoredPaymentConfig;
  amount: number;
  currency: string;
  description: string;
  reference: string;
  returnUrl: string;
  cancelUrl: string;
}): Promise<
  | { ok: true; providerReference: string; checkoutUrl: string; rawStatus: string }
  | { ok: false; error: string }
> {
  const auth = await getPayPalAccessToken({
    mode: params.config.paypalMode,
    clientId: params.config.paypalClientId,
    clientSecret: params.config.paypalClientSecret,
  });
  if (!auth.ok) return auth;
  const currency = (params.currency || params.config.paypalCurrency || "USD").toUpperCase();
  try {
    const res = await resilientFetch(`${paypalBase(params.config.paypalMode)}/v2/checkout/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [
          {
            reference_id: params.reference,
            description: params.description.slice(0, 127),
            amount: {
              currency_code: currency,
              value: params.amount.toFixed(2),
            },
          },
        ],
        application_context: {
          brand_name: "Aegis",
          landing_page: "BILLING",
          user_action: "PAY_NOW",
          return_url: params.returnUrl,
          cancel_url: params.cancelUrl,
        },
      }),
      cache: "no-store",
    });
    const payload = await res.json().catch(() => null);
    const links: { rel?: string; href?: string }[] = Array.isArray(payload?.links) ? payload.links : [];
    const approveLink = links.find((l) => l.rel === "approve" || l.rel === "payer-action")?.href;
    if (!res.ok || !payload?.id || !approveLink) {
      return {
        ok: false,
        error: String(payload?.message || payload?.details?.[0]?.description || `PayPal order creation failed (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      providerReference: String(payload.id),
      checkoutUrl: String(approveLink),
      rawStatus: String(payload.status ?? "CREATED").toLowerCase(),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? `PayPal request failed: ${err.message}` : "PayPal request failed." };
  }
}

export async function verifyPayPalPayment(
  config: StoredPaymentConfig,
  orderId: string,
): Promise<{ ok: true; paid: boolean; rawStatus: string; amount?: number } | { ok: false; error: string }> {
  const auth = await getPayPalAccessToken({
    mode: config.paypalMode,
    clientId: config.paypalClientId,
    clientSecret: config.paypalClientSecret,
  });
  if (!auth.ok) return auth;
  const base = paypalBase(config.paypalMode);
  try {
    let res = await resilientFetch(`${base}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${auth.token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    let payload = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: String(payload?.message || `PayPal verify failed (HTTP ${res.status}).`) };
    }
    let status = String(payload?.status ?? "").toUpperCase();
    // If buyer approved on PayPal, automatically capture the order now
    if (status === "APPROVED") {
      res = await resilientFetch(`${base}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${auth.token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        cache: "no-store",
      });
      payload = await res.json().catch(() => null);
      if (res.ok && payload?.status) {
        status = String(payload.status).toUpperCase();
      }
    }
    const paid = status === "COMPLETED";
    const amountVal = payload?.purchase_units?.[0]?.amount?.value;
    const amount = amountVal !== undefined ? Number(amountVal) : undefined;
    return { ok: true, paid, rawStatus: status.toLowerCase() || "pending", amount };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not verify PayPal order." };
  }
}

/* ==================== FLUTTERWAVE (https://api.flutterwave.com/v3) ==================== */

export async function testFlutterwaveConnection(cfg: {
  secretKey: string;
}): Promise<{ ok: true; message: string; mode: "test" | "live" } | { ok: false; error: string }> {
  const secretKey = cfg.secretKey.trim();
  if (!secretKey) return { ok: false, error: "Enter your Flutterwave Secret Key (FLWSECK_TEST-... or FLWSECK-...)." };
  try {
    const res = await resilientFetch("https://api.flutterwave.com/v3/balances", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status !== "success") {
      return { ok: false, error: String(data?.message || `Flutterwave rejected credentials (HTTP ${res.status}).`) };
    }
    const isTest = secretKey.toUpperCase().includes("TEST");
    return {
      ok: true,
      mode: isTest ? "test" : "live",
      message: `Connected to Flutterwave (${isTest ? "Test" : "Live"} mode verified).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Could not reach Flutterwave API: ${err.message}` : "Could not reach Flutterwave API.",
    };
  }
}

export async function initializeFlutterwavePayment(params: {
  config: StoredPaymentConfig;
  email: string;
  name: string;
  amount: number;
  currency: string;
  description: string;
  reference: string;
  redirectUrl: string;
  metadata: Record<string, unknown>;
}): Promise<
  | { ok: true; providerReference: string; checkoutUrl: string; rawStatus: string }
  | { ok: false; error: string }
> {
  const secretKey = params.config.flutterwaveSecretKey.trim();
  if (!secretKey) return { ok: false, error: "Flutterwave secret key is not configured yet." };
  const currency = (params.currency || params.config.flutterwaveCurrency || "USD").toUpperCase();
  try {
    const res = await resilientFetch("https://api.flutterwave.com/v3/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        tx_ref: params.reference,
        amount: Number(params.amount.toFixed(2)),
        currency,
        redirect_url: params.redirectUrl,
        customer: {
          email: params.email.trim().toLowerCase(),
          name: params.name || "Aegis Subscriber",
        },
        customizations: {
          title: "Aegis Subscription",
          description: params.description,
        },
        meta: params.metadata,
      }),
      cache: "no-store",
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || payload?.status !== "success" || !payload?.data?.link) {
      return {
        ok: false,
        error: String(payload?.message || `Flutterwave checkout failed (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      providerReference: params.reference,
      checkoutUrl: String(payload.data.link),
      rawStatus: "pending",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Flutterwave request failed: ${err.message}` : "Flutterwave request failed.",
    };
  }
}

export async function verifyFlutterwavePayment(
  config: StoredPaymentConfig,
  txRef: string,
): Promise<{ ok: true; paid: boolean; rawStatus: string; amount?: number } | { ok: false; error: string }> {
  const secretKey = config.flutterwaveSecretKey.trim();
  if (!secretKey) return { ok: false, error: "Flutterwave secret key is not configured." };
  try {
    const res = await resilientFetch(
      `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: "application/json",
        },
        cache: "no-store",
      },
    );
    const payload = await res.json().catch(() => null);
    if (!res.ok || payload?.status !== "success") {
      return { ok: false, error: String(payload?.message || `Flutterwave verify failed (HTTP ${res.status}).`) };
    }
    const status = String(payload?.data?.status ?? "").toLowerCase();
    const paid = status === "successful";
    const amount = payload?.data?.amount !== undefined ? Number(payload.data.amount) : undefined;
    return { ok: true, paid, rawStatus: status || "pending", amount };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not verify Flutterwave transaction." };
  }
}

export function verifyFlutterwaveWebhookHash(headerHash: string, expectedHash: string): boolean {
  if (!headerHash || !expectedHash) return false;
  const a = Buffer.from(headerHash.trim());
  const b = Buffer.from(expectedHash.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}
