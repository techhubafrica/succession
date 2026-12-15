import { NextResponse } from "next/server";
import { getMailConfigAction } from "@/lib/mail-actions";
import type { MailScope } from "@/lib/mail-types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const scopeParam = url.searchParams.get("scope");
    const scope: MailScope = scopeParam === "platform" ? "platform" : "institution";
    const result = await getMailConfigAction(scope);
    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not load email configuration." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
