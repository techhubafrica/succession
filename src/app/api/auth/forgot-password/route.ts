import { NextResponse } from "next/server";
import { requestPasswordResetAction } from "@/lib/actions.server";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";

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
    const ip = clientIpFromRequest(request);
    const rl = checkRateLimit(`forgot-password:${ip}`, { limit: 8, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many password reset attempts. Please try again in ${Math.ceil(rl.retryAfterSec / 60)} minute(s).` },
        { status: 429, headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": String(rl.retryAfterSec) } },
      );
    }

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
