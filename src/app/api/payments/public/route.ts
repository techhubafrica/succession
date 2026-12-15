import { NextResponse } from "next/server";
import { readPaymentConfig } from "@/lib/payment-store";
import { toPublicBillingSummary } from "@/lib/payment-types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cfg = await readPaymentConfig();
    return NextResponse.json(
      { ok: true, ...toPublicBillingSummary(cfg) },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not load plans." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
