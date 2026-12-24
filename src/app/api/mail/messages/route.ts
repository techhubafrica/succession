import { NextResponse } from "next/server";
import { listMailMessagesAction } from "@/lib/mail-actions.server";
import type { MailDirection, MailScope } from "@/lib/mail-types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const scope: MailScope = url.searchParams.get("scope") === "platform" ? "platform" : "institution";
    const dirParam = url.searchParams.get("direction");
    const direction: MailDirection | "all" =
      dirParam === "sent" || dirParam === "received" ? dirParam : "all";
    const search = url.searchParams.get("search") ?? "";
    const result = await listMailMessagesAction(scope, direction, search);
    const errStatus = !result.ok && /sign in required|unavailable/i.test(result.error) ? 401 : !result.ok && /reserved|required|access/i.test(result.error) ? 403 : 400;
    return NextResponse.json(result, {
      status: result.ok ? 200 : errStatus,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not load emails." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
