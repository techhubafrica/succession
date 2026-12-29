import { NextResponse } from "next/server";
import { importPeopleAction } from "@/lib/actions.server";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401, headers: { "Cache-Control": "no-store, max-age=0" } });
    }
    const body = await request.json().catch(() => null);
    if (!body || !Array.isArray(body.rows)) {
      return NextResponse.json({ ok: false, error: "Provide employee rows to import." }, { status: 400 });
    }
    if (body.rows.length > 1000) {
      return NextResponse.json({ ok: false, error: "Import batches are limited to 1,000 rows at a time." }, { status: 400 });
    }
    const result = await importPeopleAction(body.rows, {
      invite: Boolean(body.invite),
      createMissingUnits: body.createMissingUnits !== false,
      defaultUnitId: typeof body.defaultUnitId === "string" ? body.defaultUnitId : undefined,
      requireGhanaCard: Boolean(body.requireGhanaCard),
    });
    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Employee import failed.";
    const status = /sign in required|session is closed/i.test(msg) ? 401 : 500;
    return NextResponse.json(
      { ok: false, error: msg },
      { status, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
