import { NextResponse, type NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/app") && !request.cookies.get("aegis_session")) {
    const targetPath = request.nextUrl.pathname.startsWith("/app/platform") ? "/admin" : "/login";
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || request.headers.get("host");
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto = forwardedProto || request.nextUrl.protocol.replace(":", "") || "https";
    const url = host ? new URL(targetPath, `${proto}://${host}`) : request.nextUrl.clone();
    url.pathname = targetPath;
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app", "/app/:path*"] };
