import { NextResponse } from "next/server";
import { readPaymentConfig } from "@/lib/payment-store";
import { verifyStripeWebhookSignature } from "@/lib/payment-gateways";
import { verifyAndFulfillPayment } from "@/lib/payment-fulfill";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const sig = request.headers.get("stripe-signature") ?? "";
    const cfg = await readPaymentConfig();
    if (!cfg.stripeWebhookSecret) {
      return NextResponse.json({ ok: false, error: "Stripe webhook secret is not configured." }, { status: 503 });
    }
    if (!verifyStripeWebhookSignature(rawBody, sig, cfg.stripeWebhookSecret, { maxAgeSec: 300 })) {
      return NextResponse.json({ ok: false, error: "Invalid Stripe signature." }, { status: 401 });
    }
    const payload = JSON.parse(rawBody || "{}");
    const eventType = String(payload?.type ?? "");
    const obj = payload?.data?.object ?? {};
    const reference = String(obj?.client_reference_id ?? obj?.metadata?.local_ref ?? obj?.id ?? "").trim();

    if ((eventType === "checkout.session.completed" || eventType === "checkout.session.async_payment_succeeded") && reference) {
      await verifyAndFulfillPayment(reference);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Stripe webhook error." },
      { status: 400 },
    );
  }
}
