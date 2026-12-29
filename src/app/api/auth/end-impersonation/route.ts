import { NextResponse } from "next/server";
import { publicOriginFromRequest } from "@/lib/seo";
import { clearSession, getSession, setSession } from "@/lib/session";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Safely exits an expired or revoked assisted support impersonation session
 * from a Route Handler (Next.js 15 prohibits mutating cookies inside RSC layouts).
 */
export async function GET(request: Request) {
  const origin = publicOriginFromRequest(request);
  const session = await getSession("workspace");
  if (session?.impersonation) {
    const stored = await readStore();
    const admin = stored.users.find(
      (u) => u.id === session.impersonation?.adminId && Boolean(u.platformRole) && !u.blocked,
    );
    await clearSession("workspace");
    if (admin) {
      await setSession({
        id: admin.id,
        username: admin.username,
        displayName: admin.displayName,
        role: "super_admin",
        ...(session.impersonation.adminLoginOrigin ? { loginOrigin: session.impersonation.adminLoginOrigin } : {}),
      });
      const ticketId = encodeURIComponent(session.impersonation.ticketId);
      return NextResponse.redirect(new URL(`/app/platform/support?ticket=${ticketId}`, origin));
    }
  }
  await clearSession("workspace");
  return NextResponse.redirect(new URL("/admin", origin));
}
