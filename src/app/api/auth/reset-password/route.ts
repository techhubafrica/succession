import { NextResponse } from "next/server";
import { completePasswordResetAction, verifyResetTokenAction } from "@/lib/actions.server";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const ip = clientIpFromRequest(request);
    const rl = checkRateLimit(`reset-verify:${ip}`, { limit: 20, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many requests. Please wait ${rl.retryAfterSec}s.` },
        { status: 429, headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": String(rl.retryAfterSec) } },
      );
    }
    const url = new URL(request.url);
    const token = url.searchParams.get("token") ?? "";
    const result = await verifyResetTokenAction(token);
    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not verify reset link." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}

export async function POST(request: Request) {
  try {
    const ip = clientIpFromRequest(request);
    const rl = checkRateLimit(`reset-complete:${ip}`, { limit: 10, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many password reset attempts. Please wait ${rl.retryAfterSec}s.` },
        { status: 429, headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": String(rl.retryAfterSec) } },
      );
    }
    const body = await request.json().catch(() => ({}));
    const result = await completePasswordResetAction({
      token: String(body?.token ?? ""),
      newPassword: String(body?.newPassword ?? ""),
      confirmPassword: String(body?.confirmPassword ?? ""),
    });
    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not reset password." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
