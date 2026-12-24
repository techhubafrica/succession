import { NextResponse } from "next/server";
import { searchRegisteredOrgsAction } from "@/lib/actions.server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? "";
    const orgs = await searchRegisteredOrgsAction(q);
    return NextResponse.json(
      { ok: true, orgs },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, orgs: [], error: error instanceof Error ? error.message : "Could not search organisations." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
