import { NextResponse } from "next/server";
import { readPaymentConfig } from "@/lib/payment-store";
import { verifyRushPayWebhookSignature } from "@/lib/payment-gateways";
import { verifyAndFulfillPayment } from "@/lib/payment-fulfill";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-rushpay-signature") ?? "";
    const cfg = await readPaymentConfig();

    if (!cfg.rushpayWebhookSecret) {
      return NextResponse.json({ ok: false, error: "RushPay webhook secret is not configured." }, { status: 503 });
    }
    const valid = verifyRushPayWebhookSignature(rawBody, signature, cfg.rushpayWebhookSecret);
    if (!valid) {
      return NextResponse.json({ ok: false, error: "Invalid RushPay webhook signature." }, { status: 401 });
    }

    const payload = JSON.parse(rawBody || "{}");
    const data = payload?.data ?? payload ?? {};
    const ref = String(
      data?.payment_reference ?? data?.metadata?.local_ref ?? data?.reference ?? "",
    ).trim();
    if (ref) {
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
