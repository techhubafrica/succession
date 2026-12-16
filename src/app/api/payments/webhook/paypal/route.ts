import { NextResponse } from "next/server";
import { verifyAndFulfillPayment } from "@/lib/payment-fulfill";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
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
