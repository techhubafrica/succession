import { NextResponse } from "next/server";
import { clearSession, getSession, setSession } from "@/lib/session";
import { readStore } from "@/lib/store";
import { isAccountExpired, resolvePlatformConfig } from "@/lib/suite";

export const dynamic = "force-dynamic";

/**
 * Refreshes the active user's sliding idle timestamp (`lastActive`) inside the
 * signed HttpOnly session cookie while the user is actively interacting.
 */
export async function POST(request: Request) {
  try {
    const hdr = request.headers.get("x-aegis-surface");
    const surface = hdr === "platform" || hdr === "workspace" ? hdr : undefined;
    const session = await getSession(surface);
    if (!session) {
      return NextResponse.json({ ok: false, expired: true }, { status: 401 });
    }
    const resolvedSurface = surface ?? (session.role === "super_admin" ? "platform" : "workspace");
    const stored = await readStore();
    const cfg = resolvePlatformConfig(stored.platformConfig);
    const account = stored.users.find((u) => u.id === session.id);
    const linked = account?.personId
      ? stored.people.find((p) => p.id === account.personId)
      : undefined;
    const sessionRevoked = typeof account?.sessionVersion === "number" && (session.sv ?? 0) < account.sessionVersion;
    if (
      !account ||
      account.blocked ||
      isAccountExpired(account) ||
      linked?.status === "separated" ||
      sessionRevoked ||
      account.joinApprovalStatus === "rejected"
    ) {
      await clearSession(resolvedSurface);
      return NextResponse.json({ ok: false, expired: true }, { status: 401 });
    }

    const idleMs = cfg.idleTimeoutMinutes * 60 * 1000;
    if (typeof session.lastActive === "number" && Date.now() - session.lastActive > idleMs + 30_000) {
      await clearSession(resolvedSurface);
      return NextResponse.json({ ok: false, timedOut: true }, { status: 401 });
    }

    await setSession({ ...session, lastActive: Date.now() }, cfg.sessionMinutes);
    return NextResponse.json(
      { ok: true, idleTimeoutMinutes: cfg.idleTimeoutMinutes },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
