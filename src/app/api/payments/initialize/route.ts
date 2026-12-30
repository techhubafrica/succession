import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { publicOriginFromRequest } from "@/lib/seo";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";
import { readStore } from "@/lib/store";
import { isValidEmail } from "@/lib/mail-types";
import {
  initializeFlutterwavePayment,
  initializePayPalPayment,
  initializePaystackPayment,
  initializeRushPayPayment,
  initializeStripePayment,
} from "@/lib/payment-gateways";
import { readPaymentConfig, savePaymentTransaction } from "@/lib/payment-store";
import {
  billingCycleLabel,
  convertCurrencyAmount,
  normalizeBillingCycle,
  planPriceForCycle,
  toPublicPaymentConfig,
  type BillingCycle,
  type PaymentProvider,
  type PlanTierId,
} from "@/lib/payment-types";

export const dynamic = "force-dynamic";

const VALID_PROVIDERS: PaymentProvider[] = ["rushpay", "paystack", "stripe", "paypal", "flutterwave"];

export async function POST(request: Request) {
  try {
    const ip = clientIpFromRequest(request);
    const rl = checkRateLimit(`pay-init:${ip}`, { limit: 12, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many checkout attempts. Please wait ${rl.retryAfterSec}s.` },
        { status: 429, headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": String(rl.retryAfterSec) } },
      );
    }
    const body = await request.json().catch(() => ({}));
    const rawProv = String(body?.provider ?? "paystack").toLowerCase() as PaymentProvider;
    const provider: PaymentProvider = VALID_PROVIDERS.includes(rawProv) ? rawProv : "paystack";
    const planId: PlanTierId = String(body?.planId ?? "premium").trim().toLowerCase() || "premium";
    const billingCycle: BillingCycle = normalizeBillingCycle(body?.billingCycle, "monthly");
    const customerEmail = String(body?.email ?? "").trim().toLowerCase();
    const customerName = String(body?.name ?? "").trim();
    const orgNameInput = String(body?.orgName ?? "").trim();

    if (!isValidEmail(customerEmail)) {
      return NextResponse.json({ ok: false, error: "Enter a valid billing email address." }, { status: 400 });
    }

    const cfg = await readPaymentConfig();
    const pub = toPublicPaymentConfig(cfg);
    const plan = cfg.plans.find((p) => p.id.toLowerCase() === planId);
    if (!plan) {
      return NextResponse.json({ ok: false, error: "Selected subscription plan was not found." }, { status: 400 });
    }

    const rawAmount = planPriceForCycle(plan, billingCycle);
    if (rawAmount <= 0) {
      return NextResponse.json(
        { ok: false, error: "This plan is free — activate it directly without online checkout." },
        { status: 400 },
      );
    }

    const readiness: Record<PaymentProvider, { ready: boolean; label: string; currency: string }> = {
      rushpay: { ready: pub.rushpayReady, label: "RushPay", currency: cfg.rushpayCurrency || "GHS" },
      paystack: { ready: pub.paystackReady, label: "Paystack", currency: cfg.paystackCurrency || "GHS" },
      stripe: { ready: pub.stripeReady, label: "Stripe", currency: cfg.stripeCurrency || "USD" },
      paypal: { ready: pub.paypalReady, label: "PayPal", currency: cfg.paypalCurrency || "USD" },
      flutterwave: { ready: pub.flutterwaveReady, label: "Flutterwave", currency: cfg.flutterwaveCurrency || "USD" },
    };

    const gw = readiness[provider];
    if (!gw.ready) {
      return NextResponse.json(
        { ok: false, error: `${gw.label} is not enabled or configured yet. Please pick another payment method or contact the platform administrator.` },
        { status: 400 },
      );
    }

    const session = await getSession();
    const snapshot = await readStore();
    const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
    const orgId = session && session.role !== "super_admin" ? primaryOrgId : "";
    const orgName =
      orgNameInput ||
      (session && session.role !== "super_admin" ? snapshot.tenant.brand.brandName || snapshot.tenant.name : "");

    const origin = publicOriginFromRequest(request);

    const reference = `AEG-${provider.slice(0, 2).toUpperCase()}-${randomBytes(8).toString("hex").toUpperCase()}`;

    // Convert plan price into the selected gateway's settlement currency automatically!
    const currency = gw.currency.toUpperCase();
    const amount = convertCurrencyAmount(rawAmount, plan.currency, currency, cfg.fxSettings);

    const returnUrl = `${origin}/billing/callback?provider=${provider}&ref=${encodeURIComponent(reference)}`;
    const cancelUrl = session ? `${origin}/subscribe?cancelled=1` : `${origin}/pricing?cancelled=1`;
    const description = `Workforce Development & Continuity ${plan.name} Plan (${billingCycleLabel(billingCycle)})`;

    const init =
      provider === "rushpay"
        ? await initializeRushPayPayment({
            config: cfg,
            amount,
            description,
            callbackUrl: `${origin}/api/payments/webhook/rushpay`,
            returnUrl,
            metadata: {
              local_ref: reference,
              plan_id: plan.id,
              billing_cycle: billingCycle,
              org_id: orgId,
              org_name: orgName,
              customer_email: customerEmail,
              customer_name: customerName,
            },
          })
        : provider === "stripe"
          ? await initializeStripePayment({
              config: cfg,
              email: customerEmail,
              amount,
              currency,
              description,
              reference,
              successUrl: returnUrl,
              cancelUrl,
              metadata: {
                local_ref: reference,
                plan_id: plan.id,
                billing_cycle: billingCycle,
                org_id: orgId,
                org_name: orgName,
                customer_name: customerName,
              },
            })
          : provider === "paypal"
            ? await initializePayPalPayment({
                config: cfg,
                amount,
                currency,
                description,
                reference,
                returnUrl,
                cancelUrl,
              })
            : provider === "flutterwave"
              ? await initializeFlutterwavePayment({
                  config: cfg,
                  email: customerEmail,
                  name: customerName,
                  amount,
                  currency,
                  description,
                  reference,
                  redirectUrl: returnUrl,
                  metadata: {
                    local_ref: reference,
                    plan_id: plan.id,
                    billing_cycle: billingCycle,
                    org_id: orgId,
                    org_name: orgName,
                  },
                })
              : await initializePaystackPayment({
                  config: cfg,
                  email: customerEmail,
                  amount,
                  currency,
                  reference,
                  callbackUrl: returnUrl,
                  metadata: {
                    local_ref: reference,
                    plan_id: plan.id,
                    billing_cycle: billingCycle,
                    org_id: orgId,
                    org_name: orgName,
                    customer_name: customerName,
                  },
                });

    if (!init.ok) {
      return NextResponse.json({ ok: false, error: init.error }, { status: 400 });
    }

    const now = new Date().toISOString();
    await savePaymentTransaction({
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      reference,
      providerReference: init.providerReference,
      provider,
      orgId,
      orgName,
      planId: plan.id,
      planName: plan.name,
      billingCycle,
      amount,
      currency,
      customerEmail,
      customerName,
      status: "pending",
      checkoutUrl: init.checkoutUrl,
      rawStatus: init.rawStatus,
      createdAt: now,
      updatedAt: now,
    });

    return NextResponse.json(
      {
        ok: true,
        reference,
        providerReference: init.providerReference,
        checkoutUrl: init.checkoutUrl,
        amount,
        currency,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not initialize checkout." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
