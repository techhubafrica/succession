import { NextResponse } from "next/server";
import { clearSession, getSession } from "@/lib/session";
import { readStore, updateStore } from "@/lib/store";
import { isAccountExpired, redactForPlatform } from "@/lib/suite";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
    }
    const checkSnap = await readStore();
    const checkUser = checkSnap.users.find((u) => u.id === session.id);
    if (!checkUser || checkUser.blocked || isAccountExpired(checkUser)) {
      await clearSession();
      return NextResponse.json({ ok: false, error: "This account is disabled or has expired." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "");

    if (action === "markAllRead") {
      const snapshot = await updateStore((draft) => {
        for (const notice of draft.notices) {
          if (notice.userId === session.id) notice.read = true;
        }
      });
      const out = session.role === "super_admin" ? redactForPlatform(snapshot) : snapshot;
      return NextResponse.json({ ok: true, snapshot: out }, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    if (action === "markRead") {
      const noticeId = String(body?.noticeId ?? "").trim();
      const read = body?.read === undefined ? true : Boolean(body.read);
      if (!noticeId) {
        return NextResponse.json({ ok: false, error: "Notification ID is required." }, { status: 400 });
      }
      const snapshot = await updateStore((draft) => {
        const target = draft.notices.find((n) => n.id === noticeId && n.userId === session.id);
        if (target) target.read = read;
      });
      const out = session.role === "super_admin" ? redactForPlatform(snapshot) : snapshot;
      return NextResponse.json({ ok: true, snapshot: out }, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    if (action === "delete") {
      const ids: string[] = Array.isArray(body?.ids)
        ? body.ids.map((id: unknown) => String(id)).filter(Boolean)
        : body?.noticeId
          ? [String(body.noticeId)]
          : [];
      if (!ids.length) {
        return NextResponse.json({ ok: false, error: "Select at least one notification to delete." }, { status: 400 });
      }
      const idSet = new Set(ids);
      const snapshot = await updateStore((draft) => {
        draft.notices = draft.notices.filter((n) => !(n.userId === session.id && idSet.has(n.id)));
      });
      const out = session.role === "super_admin" ? redactForPlatform(snapshot) : snapshot;
      return NextResponse.json({ ok: true, snapshot: out }, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    return NextResponse.json({ ok: false, error: "Unsupported notification action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Notification update failed." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
