import { NextResponse } from "next/server";
import { importPeopleAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || !Array.isArray(body.rows)) {
      return NextResponse.json({ ok: false, error: "Provide employee rows to import." }, { status: 400 });
    }
    const result = await importPeopleAction(body.rows, {
      invite: Boolean(body.invite),
      createMissingUnits: body.createMissingUnits !== false,
      defaultUnitId: typeof body.defaultUnitId === "string" ? body.defaultUnitId : undefined,
    });
    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Employee import failed." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
