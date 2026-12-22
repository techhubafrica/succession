import { NextResponse } from "next/server";
import { readPaymentConfig } from "@/lib/payment-store";
import { verifyPaystackWebhookSignature } from "@/lib/payment-gateways";
import { verifyAndFulfillPayment } from "@/lib/payment-fulfill";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-paystack-signature") ?? "";
    const cfg = await readPaymentConfig();
    const secret = cfg.paystackWebhookSecret || cfg.paystackSecretKey;

    if (!secret) {
      return NextResponse.json({ ok: false, error: "Paystack webhook secret is not configured." }, { status: 503 });
    }
    const valid = verifyPaystackWebhookSignature(rawBody, signature, secret);
    if (!valid) {
      return NextResponse.json({ ok: false, error: "Invalid Paystack webhook signature." }, { status: 401 });
    }

    const payload = JSON.parse(rawBody || "{}");
    const ref = String(payload?.data?.reference ?? "").trim();
    if (ref && payload?.event === "charge.success") {
      await verifyAndFulfillPayment(ref);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Webhook processing failed." },
      { status: 400 },
    );
  }
}
