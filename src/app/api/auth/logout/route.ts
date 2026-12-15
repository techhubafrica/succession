import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

function safeRedirectTarget(raw?: string, role?: string): string {
  const value = String(raw ?? "").trim();
  if (value === "/admin" || value === "/login") return value;
  if (/^\/portal\/[a-zA-Z0-9_-]+$/.test(value)) return value;
  return role === "super_admin" ? "/admin" : "/login";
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

export async function POST() {
  const session = await getSession();
  const redirectTo = safeRedirectTarget(session?.loginOrigin, session?.role);
  const res = NextResponse.json(
    { ok: true, redirectTo },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
  return expireSessionCookie(res);
}

export async function GET(request: Request) {
  const session = await getSession();
  const redirectTo = safeRedirectTarget(session?.loginOrigin, session?.role);
  const res = NextResponse.redirect(new URL(redirectTo, request.url));
  return expireSessionCookie(res);
}
