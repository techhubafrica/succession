import { NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { clearSession, getSession } from "@/lib/session";
import { readStore, updateStore } from "@/lib/store";
import { isAccountExpired } from "@/lib/suite";

export const dynamic = "force-dynamic";

const VALID_MODES = new Set(["light", "dark"]);
const VALID_DENSITIES = new Set(["compact", "comfortable", "spacious"]);
const VALID_LOCALES = new Set(["en", "fr", "es", "pt", "de", "ar", "sw", "ha", "yo", "zh"]);

/**
 * Fast 1-row user preference persistence (mode, locale, density) without rewriting all snapshot tables.
 */
export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
    }
    const snap = await readStore();
    const account = snap.users.find((u) => u.id === session.id);
    const linked = account?.personId ? snap.people.find((p) => p.id === account.personId) : undefined;
    const revoked = typeof account?.sessionVersion === "number" && (session.sv ?? 0) < account.sessionVersion;
    if (!account || account.blocked || isAccountExpired(account) || linked?.status === "separated" || revoked) {
      await clearSession();
      return NextResponse.json({ ok: false, error: "Session closed or account unavailable." }, { status: 401 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      mode?: string;
      locale?: string;
      density?: string;
    };
    const patch: Record<string, string> = {};
    if (body.mode && VALID_MODES.has(body.mode)) patch.mode = body.mode;
    if (body.locale && VALID_LOCALES.has(body.locale)) patch.locale = body.locale;
    if (body.density && VALID_DENSITIES.has(body.density)) patch.density = body.density;

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ ok: false, error: "No valid preference fields supplied." }, { status: 400 });
    }

    if (isDatabaseConfigured()) {
      const pool = getPool();
      await pool.query(
        `UPDATE users SET prefs = COALESCE(prefs, '{}'::jsonb) || $2::jsonb WHERE id = $1`,
        [session.id, JSON.stringify(patch)],
      );
    } else {
      await updateStore((draft) => {
        draft.prefs[session.id] = {
          ...draft.prefs[session.id],
          ...(patch as { mode?: "light" | "dark"; locale?: "en" | "fr" | "es" | "pt" | "de" | "ar" | "sw" | "ha" | "yo" | "zh"; density?: "compact" | "comfortable" | "spacious" }),
        };
      });
    }

    return NextResponse.json({ ok: true, prefs: patch }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not save preferences." },
      { status: 500 },
    );
  }
}
