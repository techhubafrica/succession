import { NextResponse, type NextRequest } from "next/server";
import { publicOriginFromRequest } from "@/lib/seo";

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-aegis-pathname", pathname);

  if (pathname.startsWith("/app")) {
    const isPlatform = pathname.startsWith("/app/platform");
    const hasPlatformCookie = Boolean(request.cookies.get("aegis_platform_session"));
    const hasWorkspaceCookie = Boolean(request.cookies.get("aegis_session"));
    const hasCookie = isPlatform
      ? hasPlatformCookie || hasWorkspaceCookie
      : hasWorkspaceCookie || hasPlatformCookie;

    if (!hasCookie) {
      const targetPath = isPlatform ? "/admin" : "/login";
      const origin = publicOriginFromRequest(request);
      const url = new URL(targetPath, origin);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}

export const config = {
  matcher: ["/app", "/app/:path*", "/admin", "/login/:path*", "/api/:path*"],
};
