import { NextResponse } from "next/server";
import { readPaymentConfig } from "@/lib/payment-store";
import { verifyFlutterwaveWebhookHash } from "@/lib/payment-gateways";
import { verifyAndFulfillPayment } from "@/lib/payment-fulfill";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const verifHash = request.headers.get("verif-hash") ?? "";
    const cfg = await readPaymentConfig();
    if (!cfg.flutterwaveWebhookHash) {
      return NextResponse.json({ ok: false, error: "Flutterwave webhook hash is not configured." }, { status: 503 });
    }
    if (!verifyFlutterwaveWebhookHash(verifHash, cfg.flutterwaveWebhookHash)) {
      return NextResponse.json({ ok: false, error: "Invalid Flutterwave webhook hash." }, { status: 401 });
    }
    const payload = JSON.parse(rawBody || "{}");
    const txRef = String(payload?.data?.tx_ref ?? payload?.txRef ?? "").trim();
    if (txRef) {
      await verifyAndFulfillPayment(txRef);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Flutterwave webhook error." },
      { status: 400 },
    );
  }
}
