import { NextResponse } from "next/server";
import { verifyAndFulfillPayment } from "@/lib/payment-fulfill";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const ip = clientIpFromRequest(request);
    const rl = checkRateLimit(`pay-verify:${ip}`, { limit: 20, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many verification requests. Please wait ${rl.retryAfterSec}s.` },
        { status: 429, headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": String(rl.retryAfterSec) } },
      );
    }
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
    if (!result.ok) {
      return NextResponse.json(result, {
        status: 400,
        headers: { "Cache-Control": "no-store, max-age=0" },
      });
    }
    // Strip customer PII (email, name, checkoutUrl) from unauthenticated verification callback response
    const tx = result.transaction;
    return NextResponse.json(
      {
        ok: true,
        paid: result.paid,
        transaction: {
          reference: tx.reference,
          provider: tx.provider,
          planId: tx.planId,
          planName: tx.planName,
          billingCycle: tx.billingCycle,
          amount: tx.amount,
          currency: tx.currency,
          status: tx.status,
          verifiedAt: tx.verifiedAt,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not verify payment." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
