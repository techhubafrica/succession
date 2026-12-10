import { NextResponse, type NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/app") && !request.cookies.get("aegis_session")) {
    const url = request.nextUrl.clone();
    url.pathname = request.nextUrl.pathname.startsWith("/app/platform") ? "/login/platform" : "/login";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app", "/app/:path*"] };
