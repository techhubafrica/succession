import { NextResponse } from "next/server";
import { publicOriginFromRequest } from "@/lib/seo";
import { getSession, PLATFORM_COOKIE, WORKSPACE_COOKIE, type SessionSurface } from "@/lib/session";

export const dynamic = "force-dynamic";

function safeRedirectTarget(raw?: string, role?: string): string {
  const value = String(raw ?? "").trim();
  if (
    value === "/admin" ||
    value === "/login" ||
    value === "/login?expired=1" ||
    value === "/login?closed=1" ||
    value === "/login?rejected=1" ||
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

function expireCookie(res: NextResponse, name: string) {
  res.cookies.set(name, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

function inferSurface(request: Request, explicit?: unknown, nextHint?: string): SessionSurface | undefined {
  if (explicit === "platform" || explicit === "workspace") return explicit;
  const header = request.headers.get("x-aegis-surface");
  if (header === "platform" || header === "workspace") return header;
  if (nextHint?.startsWith("/admin")) return "platform";
  if (nextHint?.startsWith("/login")) return "workspace";
  const referer = request.headers.get("referer") ?? "";
  if (referer) {
    try {
      const refPath = new URL(referer).pathname;
      if (refPath.startsWith("/app/platform") || refPath === "/admin") return "platform";
      if (refPath.startsWith("/app")) return "workspace";
    } catch {
      // ignore
    }
  }
  return undefined;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const surface = inferSurface(request, body?.surface);
  const session = await getSession(surface);
  const resolvedSurface: SessionSurface = surface ?? (session?.role === "super_admin" ? "platform" : "workspace");
  const isTimeout = body?.reason === "timeout";
  const baseTarget = safeRedirectTarget(session?.loginOrigin, resolvedSurface === "platform" ? "super_admin" : session?.role);
  const redirectTo = isTimeout ? appendTimeoutParam(baseTarget) : baseTarget;
  const res = NextResponse.json(
    { ok: true, redirectTo },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
  expireCookie(res, resolvedSurface === "platform" ? PLATFORM_COOKIE : WORKSPACE_COOKIE);
  return res;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestedNext = url.searchParams.get("next") ?? undefined;
  const surface = inferSurface(request, url.searchParams.get("surface"), requestedNext);
  const session = await getSession(surface);
  const resolvedSurface: SessionSurface = surface ?? (session?.role === "super_admin" ? "platform" : "workspace");
  const isTimeout = url.searchParams.get("timeout") === "1";
  const baseTarget = safeRedirectTarget(
    requestedNext ?? session?.loginOrigin,
    resolvedSurface === "platform" ? "super_admin" : session?.role,
  );
  const redirectTo = isTimeout ? appendTimeoutParam(baseTarget) : baseTarget;
  const res = NextResponse.redirect(new URL(redirectTo, publicOriginFromRequest(request)));
  expireCookie(res, resolvedSurface === "platform" ? PLATFORM_COOKIE : WORKSPACE_COOKIE);
  return res;
}
