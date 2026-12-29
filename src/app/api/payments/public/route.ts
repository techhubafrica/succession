import { NextResponse } from "next/server";
import { readPaymentConfig } from "@/lib/payment-store";
import { toPublicBillingSummary } from "@/lib/payment-types";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const wantsWorkspace = url.searchParams.get("scope") === "workspace";
    const session = wantsWorkspace ? await getSession("workspace") : null;
    const cfg = await readPaymentConfig();
    return NextResponse.json(
      { ok: true, ...toPublicBillingSummary(cfg, { includeHidden: Boolean(session) }) },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not load billing plans." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
