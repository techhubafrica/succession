import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { readStore } from "@/lib/store";
import { isValidEmail } from "@/lib/mail-types";
import { initializePaystackPayment, initializeRushPayPayment } from "@/lib/payment-gateways";
import { readPaymentConfig, savePaymentTransaction } from "@/lib/payment-store";
import { toPublicPaymentConfig, type BillingCycle, type PaymentProvider, type PlanTierId } from "@/lib/payment-types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const provider: PaymentProvider = body?.provider === "rushpay" ? "rushpay" : "paystack";
    const planId: PlanTierId =
      body?.planId === "enterprise" ? "enterprise" : body?.planId === "trial" ? "trial" : "growth";
    const billingCycle: BillingCycle = body?.billingCycle === "annual" ? "annual" : "monthly";
    const customerEmail = String(body?.email ?? "").trim().toLowerCase();
    const customerName = String(body?.name ?? "").trim();
    const orgNameInput = String(body?.orgName ?? "").trim();

    if (!isValidEmail(customerEmail)) {
      return NextResponse.json({ ok: false, error: "Enter a valid billing email address." }, { status: 400 });
    }

    const cfg = await readPaymentConfig();
    const pub = toPublicPaymentConfig(cfg);
    const plan = cfg.plans.find((p) => p.id === planId);
    if (!plan) {
      return NextResponse.json({ ok: false, error: "Selected subscription plan was not found." }, { status: 400 });
    }

    const amount = billingCycle === "annual" ? plan.annualPrice : plan.monthlyPrice;
    if (amount <= 0) {
      return NextResponse.json(
        { ok: false, error: "This plan is free — start your trial directly from the registration page." },
        { status: 400 },
      );
    }

    if (provider === "rushpay" && !pub.rushpayReady) {
      return NextResponse.json(
        { ok: false, error: "RushPay is not enabled or configured yet. Please contact the platform administrator." },
        { status: 400 },
      );
    }
    if (provider === "paystack" && !pub.paystackReady) {
      return NextResponse.json(
        { ok: false, error: "Paystack is not enabled or configured yet. Please contact the platform administrator." },
        { status: 400 },
      );
    }

    const session = await getSession();
    const snapshot = await readStore();
    const orgId = session && session.role !== "super_admin" ? snapshot.tenant.id : String(body?.orgId ?? "");
    const orgName =
      orgNameInput ||
      (session && session.role !== "super_admin" ? snapshot.tenant.brand.brandName || snapshot.tenant.name : "");

    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || request.headers.get("host");
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    const origin =
      (typeof body?.origin === "string" && body.origin.trim().replace(/\/+$/, "")) ||
      (host ? `${proto}://${host}` : "https://succession.techhubafrica.org");

    const reference = `AEG-${provider.slice(0, 2).toUpperCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const currency = provider === "rushpay" ? cfg.rushpayCurrency || plan.currency : cfg.paystackCurrency || plan.currency;
    const returnUrl = `${origin}/billing/callback?provider=${provider}&ref=${encodeURIComponent(reference)}`;

    const init =
      provider === "rushpay"
        ? await initializeRushPayPayment({
            config: cfg,
            amount,
            description: `Aegis ${plan.name} Plan (${billingCycle === "annual" ? "Annual" : "Monthly"})`,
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
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not initialize payment." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
