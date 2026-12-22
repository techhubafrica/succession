import { NextResponse } from "next/server";
import { publicOriginFromRequest } from "@/lib/seo";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

function safeRedirectTarget(raw?: string, role?: string): string {
  const value = String(raw ?? "").trim();
  if (
    value === "/admin" ||
    value === "/login" ||
    value === "/login?expired=1" ||
    value === "/login?closed=1" ||
    value === "/login?timeout=1" ||
    value === "/admin?timeout=1"
  ) {
    return value;
  }
  if (/^\/portal\/[a-zA-Z0-9_-]+(?:\?timeout=1)?$/.test(value)) return value;
  return role === "super_admin" ? "/admin" : "/login";
}

function appendTimeoutParam(target: string): string {
  if (target.includes("timeout=1")) return target;
  return target.includes("?") ? `${target}&timeout=1` : `${target}?timeout=1`;
}

function expireSessionCookie(res: NextResponse) {
  res.cookies.set("aegis_session", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  return res;
}

export async function POST(request: Request) {
  const session = await getSession();
  const body = await request.json().catch(() => ({}));
  const isTimeout = body?.reason === "timeout";
  const baseTarget = safeRedirectTarget(session?.loginOrigin, session?.role);
  const redirectTo = isTimeout ? appendTimeoutParam(baseTarget) : baseTarget;
  const res = NextResponse.json(
    { ok: true, redirectTo },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
  return expireSessionCookie(res);
}

export async function GET(request: Request) {
  const session = await getSession();
  const url = new URL(request.url);
  const requestedNext = url.searchParams.get("next") ?? undefined;
  const isTimeout = url.searchParams.get("timeout") === "1";
  const baseTarget = safeRedirectTarget(requestedNext ?? session?.loginOrigin, session?.role);
  const redirectTo = isTimeout ? appendTimeoutParam(baseTarget) : baseTarget;
  const res = NextResponse.redirect(new URL(redirectTo, publicOriginFromRequest(request)));
  return expireSessionCookie(res);
}
