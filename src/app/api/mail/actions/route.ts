import { NextResponse } from "next/server";
import {
  checkDomainDnsAction,
  composeAndSendEmailAction,
  deleteMailMessageAction,
  disconnectSmtpAction,
  markMailReadAction,
  quickConnectGmailAction,
  saveAndVerifySmtpAction,
  saveMailIdentityAction,
  sendTestEmailAction,
  syncInboxAction,
} from "@/lib/mail-actions";
import type { MailScope } from "@/lib/mail-types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const scope: MailScope = body?.scope === "platform" ? "platform" : "institution";
    const action = String(body?.action ?? "");
    const payload = body?.payload ?? {};

    let result: unknown;
    switch (action) {
      case "saveIdentity":
        result = await saveMailIdentityAction(scope, payload);
        break;
      case "connectSmtp":
        result = await saveAndVerifySmtpAction(scope, payload);
        break;
      case "quickConnectGmail":
        result = await quickConnectGmailAction(scope, payload);
        break;
      case "disconnectSmtp":
        result = await disconnectSmtpAction(scope);
        break;
      case "sendTest":
        result = await sendTestEmailAction(scope, String(payload?.toEmail ?? ""));
        break;
      case "compose":
        result = await composeAndSendEmailAction(scope, {
          to: String(payload?.to ?? ""),
          subject: String(payload?.subject ?? ""),
          body: String(payload?.body ?? ""),
          inReplyTo: typeof payload?.inReplyTo === "string" ? payload.inReplyTo : undefined,
        });
        break;
      case "syncInbox":
        result = await syncInboxAction(scope);
        break;
      case "markRead":
        result = await markMailReadAction(scope, String(payload?.id ?? ""));
        break;
      case "deleteMessage":
        result = await deleteMailMessageAction(scope, String(payload?.id ?? ""));
        break;
      case "checkDns":
        result = await checkDomainDnsAction(scope, String(payload?.domain ?? ""), payload?.provider);
        break;
      default:
        return NextResponse.json({ ok: false, error: "Unsupported mail action." }, { status: 400 });
    }

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Mail action failed." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
