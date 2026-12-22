import { NextResponse, type NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/app") && !request.cookies.get("aegis_session")) {
    const targetPath = request.nextUrl.pathname.startsWith("/app/platform") ? "/admin" : "/login";
    const url = request.nextUrl.clone();
    url.pathname = targetPath;
    url.search = "";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app", "/app/:path*"] };
