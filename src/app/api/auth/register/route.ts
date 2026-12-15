import { NextResponse } from "next/server";
import { registerAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Invalid registration payload." }, { status: 400 });
    }
    const result = await registerAction(body);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? "Could not create the account." },
        { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }
    return NextResponse.json(
      {
        ok: true,
        requiresSubscription: Boolean(result.requiresSubscription),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not create the account." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
