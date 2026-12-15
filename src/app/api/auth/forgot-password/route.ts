import { NextResponse } from "next/server";
import { requestPasswordResetAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body?.email ?? "");
    const returnTo = typeof body?.returnTo === "string" ? body.returnTo : undefined;
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || request.headers.get("host");
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    const inferredOrigin = host ? `${forwardedProto}://${host}` : undefined;
    const origin = typeof body?.origin === "string" && body.origin.trim() ? body.origin.trim() : inferredOrigin;

    const result = await requestPasswordResetAction({ email, origin, returnTo });
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not process password reset request." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
