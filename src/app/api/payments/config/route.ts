import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import { hasPlatformPermission } from "@/lib/suite";
import { listPaymentTransactions, readPaymentConfig, writePaymentConfig } from "@/lib/payment-store";
import {
  testFlutterwaveConnection,
  testPayPalConnection,
  testPaystackConnection,
  testRushPayConnection,
  testStripeConnection,
} from "@/lib/payment-gateways";
import { sanitizeFxSettings, sanitizeSubscriptionPlans, toPublicPaymentConfig } from "@/lib/payment-types";
import { validateSafeHttpsBaseUrl } from "@/lib/net-guard";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

async function authorizePlatformBilling(requireWrite = false) {
  const session = await getSession("platform");
  if (!session) throw new Error("Sign in required.");
  const snapshot = await readStore();
  const user = snapshot.users.find((u) => u.id === session.id);
  if (!user || user.role !== "super_admin" || !user.platformRole || user.blocked) {
    throw new Error("Platform administrator access is required.");
  }
  const canEdit =
    hasPlatformPermission(user, "platform.subscriptions") ||
    hasPlatformPermission(user, "platform.config");
  if (requireWrite && !canEdit) {
    throw new Error("Your platform access level does not allow changing payment settings.");
  }
  return { session, user, canEdit };
}

export async function GET() {
  try {
    const auth = await authorizePlatformBilling(false);
    const [cfg, transactions] = await Promise.all([readPaymentConfig(), listPaymentTransactions(50)]);
    return NextResponse.json(
      {
        ok: true,
        config: toPublicPaymentConfig(cfg),
        transactions,
        canEdit: auth.canEdit,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Could not load payment settings.";
    const status = /sign in required/i.test(msg) ? 401 : /access|required|allow/i.test(msg) ? 403 : 400;
    return NextResponse.json(
      { ok: false, error: msg },
      { status, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authorizePlatformBilling(true);
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "");
    const payload = body?.payload ?? {};
    const current = await readPaymentConfig();

    if (action.startsWith("test") || action === "fetchLiveRates") {
      const ip = clientIpFromRequest(request);
      const rl = checkRateLimit(`billing:${action}:${ip}`, { limit: 20, windowMs: 60_000 });
      if (!rl.allowed) {
        return NextResponse.json(
          { ok: false, error: `Too many gateway check requests. Please wait ${rl.retryAfterSec}s.` },
          { status: 429, headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": String(rl.retryAfterSec) } },
        );
      }
    }

    if (action === "testRushpay") {
      const apiBase = String(payload?.rushpayApiBase ?? current.rushpayApiBase).trim() || "https://core.rushpay.cash";
      const apiKey =
        typeof payload?.rushpayApiKey === "string" && payload.rushpayApiKey.trim().length > 0
          ? payload.rushpayApiKey.trim()
          : current.rushpayApiKey;
      const check = await testRushPayConnection({ apiBase, apiKey });
      return NextResponse.json(check, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    if (action === "testPaystack") {
      const secretKey =
        typeof payload?.paystackSecretKey === "string" && payload.paystackSecretKey.trim().length > 0
          ? payload.paystackSecretKey.trim()
          : current.paystackSecretKey;
      const check = await testPaystackConnection({ secretKey });
      return NextResponse.json(check, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    if (action === "testStripe") {
      const secretKey =
        typeof payload?.stripeSecretKey === "string" && payload.stripeSecretKey.trim().length > 0
          ? payload.stripeSecretKey.trim()
          : current.stripeSecretKey;
      const check = await testStripeConnection({ secretKey });
      return NextResponse.json(check, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    if (action === "testPaypal") {
      const mode =
        payload?.paypalMode === "live" || payload?.paypalMode === "sandbox"
          ? payload.paypalMode
          : current.paypalMode;
      const clientId =
        typeof payload?.paypalClientId === "string" && payload.paypalClientId.trim().length > 0
          ? payload.paypalClientId.trim()
          : current.paypalClientId;
      const clientSecret =
        typeof payload?.paypalClientSecret === "string" && payload.paypalClientSecret.trim().length > 0
          ? payload.paypalClientSecret.trim()
          : current.paypalClientSecret;
      const check = await testPayPalConnection({ mode, clientId, clientSecret });
      return NextResponse.json(check, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    if (action === "testFlutterwave") {
      const secretKey =
        typeof payload?.flutterwaveSecretKey === "string" && payload.flutterwaveSecretKey.trim().length > 0
          ? payload.flutterwaveSecretKey.trim()
          : current.flutterwaveSecretKey;
      const check = await testFlutterwaveConnection({ secretKey });
      return NextResponse.json(check, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    if (action === "fetchLiveRates") {
      try {
        const res = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        const rates = data?.rates;
        if (res.ok && rates && typeof rates.GHS === "number" && rates.GHS > 0) {
          return NextResponse.json(
            {
              ok: true,
              usdToGhs: Math.round(rates.GHS * 100) / 100,
              usdToEur: typeof rates.EUR === "number" ? Math.round(rates.EUR * 1000) / 1000 : current.fxSettings.usdToEur,
              usdToGbp: typeof rates.GBP === "number" ? Math.round(rates.GBP * 1000) / 1000 : current.fxSettings.usdToGbp,
              ratesUpdatedAt: new Date().toISOString(),
              message: `Fetched live FX rates: 1 USD = ${rates.GHS.toFixed(2)} GHS.`,
            },
            { headers: { "Cache-Control": "no-store, max-age=0" } },
          );
        }
        return NextResponse.json(
          { ok: false, error: "Live FX feed did not return valid rates. You can enter your preferred rate manually." },
          { status: 400 },
        );
      } catch {
        return NextResponse.json(
          { ok: false, error: "Could not reach live FX rate service. Enter your custom rate manually instead." },
          { status: 400 },
        );
      }
    }

    if (action === "saveFx") {
      const fxSettings = sanitizeFxSettings({
        ...current.fxSettings,
        ...payload,
        ratesUpdatedAt: new Date().toISOString(),
      });
      const next = await writePaymentConfig({
        ...current,
        fxSettings,
        updatedBy: auth.session.displayName,
      });
      await updateStore((draft) => {
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "SUBSCRIPTION_FX_SAVED",
          entity: "billing",
          after: `Public display: ${fxSettings.displayCurrency} · 1 USD = ${fxSettings.usdToGhs} GHS`,
        });
      });
      return NextResponse.json(
        { ok: true, config: toPublicPaymentConfig(next) },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    if (action === "saveGateways") {
      const keepSecret = (incoming: unknown, existing: string) =>
        typeof incoming === "string" && incoming.trim().length > 0 ? incoming.trim() : existing;

      const rawRushBase = String(payload?.rushpayApiBase ?? current.rushpayApiBase).trim() || "https://core.rushpay.cash";
      const safeRushBase = await validateSafeHttpsBaseUrl(rawRushBase, "https://core.rushpay.cash", "RushPay API Base URL");
      if (!safeRushBase.ok) {
        return NextResponse.json({ ok: false, error: safeRushBase.error }, { status: 400 });
      }

      const next = await writePaymentConfig({
        ...current,
        rushpayEnabled: payload?.rushpayEnabled !== undefined ? Boolean(payload.rushpayEnabled) : current.rushpayEnabled,
        rushpayMode: payload?.rushpayMode !== undefined ? (payload.rushpayMode === "live" ? "live" : "sandbox") : current.rushpayMode,
        rushpayApiBase: safeRushBase.url,
        rushpayApiKey: keepSecret(payload?.rushpayApiKey, current.rushpayApiKey),
        rushpayWebhookSecret: keepSecret(payload?.rushpayWebhookSecret, current.rushpayWebhookSecret),
        rushpayCurrency: String(payload?.rushpayCurrency ?? current.rushpayCurrency).trim().toUpperCase() || "GHS",
        paystackEnabled: payload?.paystackEnabled !== undefined ? Boolean(payload.paystackEnabled) : current.paystackEnabled,
        paystackMode: payload?.paystackMode !== undefined ? (payload.paystackMode === "live" ? "live" : "test") : current.paystackMode,
        paystackPublicKey:
          payload?.paystackPublicKey !== undefined ? String(payload.paystackPublicKey).trim() : current.paystackPublicKey,
        paystackSecretKey: keepSecret(payload?.paystackSecretKey, current.paystackSecretKey),
        paystackWebhookSecret: keepSecret(payload?.paystackWebhookSecret, current.paystackWebhookSecret),
        paystackCurrency: String(payload?.paystackCurrency ?? current.paystackCurrency).trim().toUpperCase() || "GHS",
        stripeEnabled: payload?.stripeEnabled !== undefined ? Boolean(payload.stripeEnabled) : current.stripeEnabled,
        stripeMode: payload?.stripeMode !== undefined ? (payload.stripeMode === "live" ? "live" : "test") : current.stripeMode,
        stripePublishableKey:
          payload?.stripePublishableKey !== undefined ? String(payload.stripePublishableKey).trim() : current.stripePublishableKey,
        stripeSecretKey: keepSecret(payload?.stripeSecretKey, current.stripeSecretKey),
        stripeWebhookSecret: keepSecret(payload?.stripeWebhookSecret, current.stripeWebhookSecret),
        stripeCurrency: String(payload?.stripeCurrency ?? current.stripeCurrency).trim().toUpperCase() || "USD",
        paypalEnabled: payload?.paypalEnabled !== undefined ? Boolean(payload.paypalEnabled) : current.paypalEnabled,
        paypalMode: payload?.paypalMode !== undefined ? (payload.paypalMode === "live" ? "live" : "sandbox") : current.paypalMode,
        paypalClientId:
          payload?.paypalClientId !== undefined ? String(payload.paypalClientId).trim() : current.paypalClientId,
        paypalClientSecret: keepSecret(payload?.paypalClientSecret, current.paypalClientSecret),
        paypalCurrency: String(payload?.paypalCurrency ?? current.paypalCurrency).trim().toUpperCase() || "USD",
        flutterwaveEnabled:
          payload?.flutterwaveEnabled !== undefined ? Boolean(payload.flutterwaveEnabled) : current.flutterwaveEnabled,
        flutterwaveMode:
          payload?.flutterwaveMode !== undefined ? (payload.flutterwaveMode === "live" ? "live" : "test") : current.flutterwaveMode,
        flutterwavePublicKey:
          payload?.flutterwavePublicKey !== undefined ? String(payload.flutterwavePublicKey).trim() : current.flutterwavePublicKey,
        flutterwaveSecretKey: keepSecret(payload?.flutterwaveSecretKey, current.flutterwaveSecretKey),
        flutterwaveWebhookHash: keepSecret(payload?.flutterwaveWebhookHash, current.flutterwaveWebhookHash),
        flutterwaveCurrency: String(payload?.flutterwaveCurrency ?? current.flutterwaveCurrency).trim().toUpperCase() || "USD",
        updatedBy: auth.session.displayName,
      });

      await updateStore((draft) => {
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PAYMENT_GATEWAYS_SAVED",
          entity: "billing",
          after: [
            `RushPay:${next.rushpayEnabled ? next.rushpayMode : "off"}`,
            `Paystack:${next.paystackEnabled ? next.paystackMode : "off"}`,
            `Stripe:${next.stripeEnabled ? next.stripeMode : "off"}`,
            `PayPal:${next.paypalEnabled ? next.paypalMode : "off"}`,
            `Flutterwave:${next.flutterwaveEnabled ? next.flutterwaveMode : "off"}`,
          ].join(" · "),
        });
      });

      return NextResponse.json(
        { ok: true, config: toPublicPaymentConfig(next) },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    if (action === "setPublicVisibility") {
      const nextShowPublic =
        payload?.showPlansOnPublicSite !== undefined
          ? Boolean(payload.showPlansOnPublicSite)
          : current.showPlansOnPublicSite !== false;
      const togglePlanId = typeof payload?.togglePlanId === "string" ? payload.togglePlanId.trim() : "";
      const nextPlans = togglePlanId
        ? current.plans.map((p) =>
            p.id === togglePlanId
              ? {
                  ...p,
                  hiddenFromPublic:
                    payload?.hiddenFromPublic !== undefined
                      ? Boolean(payload.hiddenFromPublic)
                      : !p.hiddenFromPublic,
                }
              : p,
          )
        : current.plans;

      const next = await writePaymentConfig({
        ...current,
        showPlansOnPublicSite: nextShowPublic,
        plans: nextPlans,
        updatedBy: auth.session.displayName,
      });

      await updateStore((draft) => {
        const targetPlan = togglePlanId ? next.plans.find((p) => p.id === togglePlanId) : undefined;
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "SUBSCRIPTION_PUBLIC_VISIBILITY_UPDATED",
          entity: "billing",
          after: targetPlan
            ? `${targetPlan.name} ${targetPlan.hiddenFromPublic ? "hidden from" : "shown on"} public site`
            : `Public site subscription plans ${next.showPlansOnPublicSite ? "visible" : "hidden"}`,
        });
      });

      return NextResponse.json(
        { ok: true, config: toPublicPaymentConfig(next) },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    if (action === "savePlans") {
      const plans = sanitizeSubscriptionPlans(payload?.plans);
      const fxSettings = payload?.fxSettings
        ? sanitizeFxSettings({ ...current.fxSettings, ...payload.fxSettings, ratesUpdatedAt: new Date().toISOString() })
        : current.fxSettings;
      const showPlansOnPublicSite =
        payload?.showPlansOnPublicSite !== undefined
          ? Boolean(payload.showPlansOnPublicSite)
          : current.showPlansOnPublicSite !== false;
      const next = await writePaymentConfig({
        ...current,
        plans,
        fxSettings,
        showPlansOnPublicSite,
        updatedBy: auth.session.displayName,
      });
      await updateStore((draft) => {
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "SUBSCRIPTION_PLANS_SAVED",
          entity: "billing",
          after: plans.map((p) => `${p.name} (${p.currency} ${p.monthlyPrice}/mo)`).join(" · "),
        });
      });
      return NextResponse.json(
        { ok: true, config: toPublicPaymentConfig(next) },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    return NextResponse.json({ ok: false, error: "Unsupported billing action." }, { status: 400 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Could not update payment settings.";
    const status = /sign in required/i.test(msg) ? 401 : /access|required|allow/i.test(msg) ? 403 : 400;
    return NextResponse.json(
      { ok: false, error: msg },
      { status, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
