import { NextResponse } from "next/server";
import { verifyAndFulfillPayment } from "@/lib/payment-fulfill";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const ref =
      url.searchParams.get("ref") ||
      url.searchParams.get("reference") ||
      url.searchParams.get("trxref") ||
      url.searchParams.get("tx_ref") ||
      url.searchParams.get("payment_reference") ||
      "";
    if (!ref.trim()) {
      return NextResponse.json({ ok: false, error: "Missing payment reference." }, { status: 400 });
    }
    const result = await verifyAndFulfillPayment(ref.trim());
    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not verify payment." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
