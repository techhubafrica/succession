import { NextResponse } from "next/server";
import { requestPasswordResetAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

function resolveTrustedOrigin(request: Request): string {
  const configured = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  try {
    return new URL(request.url).origin;
  } catch {
    return "https://succession.techhubafrica.org";
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body?.email ?? "");
    const returnTo = typeof body?.returnTo === "string" ? body.returnTo : undefined;
    const origin = resolveTrustedOrigin(request);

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
