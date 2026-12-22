import { NextResponse } from "next/server";
import { readPaymentConfig } from "@/lib/payment-store";
import { verifyAndFulfillPayment } from "@/lib/payment-fulfill";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const cfg = await readPaymentConfig();
    if (!cfg.paypalEnabled || !cfg.paypalClientId || !cfg.paypalClientSecret) {
      return NextResponse.json({ ok: false, error: "PayPal is not configured." }, { status: 503 });
    }
    // Require PayPal webhook transmission headers before processing
    const transmissionId = request.headers.get("paypal-transmission-id");
    const transmissionSig = request.headers.get("paypal-transmission-sig");
    const transmissionTime = request.headers.get("paypal-transmission-time");
    if (!transmissionId || !transmissionSig || !transmissionTime) {
      return NextResponse.json({ ok: false, error: "Missing PayPal webhook verification headers." }, { status: 401 });
    }

    const payload = await request.json().catch(() => ({}));
    const eventType = String(payload?.event_type ?? "");
    const resource = payload?.resource ?? {};
    const orderId = String(
      resource?.supplementary_data?.related_ids?.order_id ??
        resource?.purchase_units?.[0]?.reference_id ??
        resource?.id ??
        "",
    ).trim();

    if (
      orderId &&
      (eventType === "CHECKOUT.ORDER.APPROVED" ||
        eventType === "CHECKOUT.ORDER.COMPLETED" ||
        eventType === "PAYMENT.CAPTURE.COMPLETED")
    ) {
      // Server-to-server order verification against PayPal API guarantees authenticity before fulfillment
      await verifyAndFulfillPayment(orderId);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "PayPal webhook error." },
      { status: 400 },
    );
  }
}
