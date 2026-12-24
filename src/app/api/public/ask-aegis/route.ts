import { NextResponse } from "next/server";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import { resolvePlatformConfig } from "@/lib/suite";
import { getPublicMailConfig } from "@/lib/mail-store";
import { buildComposedEmailHtml, sendMailForScope } from "@/lib/mailer";
import { isValidEmail } from "@/lib/mail-types";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type TranscriptTurn = {
  role: "you" | "ai";
  text: string;
};

export async function POST(request: Request) {
  try {
    const ip = clientIpFromRequest(request);
    const rl = checkRateLimit(`public-ask-aegis:${ip}`, { limit: 6, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many messages sent recently. Please try again in ${rl.retryAfterSec}s.` },
        { status: 429, headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": String(rl.retryAfterSec) } },
      );
    }
    const body = await request.json().catch(() => ({}));
    const name = String(body?.name ?? "").trim().slice(0, 120);
    const email = String(body?.email ?? "").trim().toLowerCase().slice(0, 180);
    const organisation = String(body?.organisation ?? "").trim().slice(0, 140);
    const message = String(body?.message ?? "").trim().slice(0, 2000);
    const pageUrl = String(body?.pageUrl ?? "").trim().slice(0, 240);
    const rawTranscript: TranscriptTurn[] = Array.isArray(body?.transcript)
      ? body.transcript
          .slice(-20)
          .map((item: Record<string, unknown>) => ({
            role: item?.role === "you" ? "you" : "ai",
            text: String(item?.text ?? "").trim().slice(0, 600),
          }))
          .filter((item: TranscriptTurn) => Boolean(item.text))
      : [];

    if (name.length < 2 || !isValidEmail(email)) {
      return NextResponse.json(
        { ok: false, error: "Please enter your name and a valid email address so our team can reply." },
        { status: 400 },
      );
    }

    const transcriptText = rawTranscript
      .map((turn) => `${turn.role === "you" ? name : "Aegis"}: ${turn.text}`)
      .join("\n");

    const effectiveMessage =
      message ||
      rawTranscript
        .filter((t) => t.role === "you")
        .map((t) => t.text)
        .slice(-3)
        .join(" | ");

    if (!effectiveMessage) {
      return NextResponse.json(
        { ok: false, error: "Please enter a short message or question to send to our team." },
        { status: 400 },
      );
    }

    const now = new Date().toISOString();
    const ticketId = `tkt-pub-${Date.now()}`;
    const subject = `Ask Aegis Inquiry from ${name}${organisation ? ` (${organisation})` : ""}`;
    const fullTicketBody = [
      `Visitor: ${name} <${email}>`,
      organisation ? `Organisation: ${organisation}` : null,
      pageUrl ? `Page: ${pageUrl}` : null,
      "",
      "Message:",
      effectiveMessage,
      transcriptText ? `\n--- Recent Ask Aegis Conversation ---\n${transcriptText}` : null,
    ]
      .filter((line) => line !== null)
      .join("\n");

    await updateStore((draft) => {
      // 1. Save as public lead
      draft.leads.unshift({
        id: `lead-ask-${Date.now()}`,
        name,
        email,
        organisation: organisation || "Ask Aegis Visitor",
        sector: "Public Chat",
        size: "Ask Aegis",
        note: effectiveMessage,
        at: now,
      });

      // 2. Open a Support Ticket visible to Platform Admin
      draft.tickets = draft.tickets ?? [];
      draft.tickets.unshift({
        id: ticketId,
        orgId: "public-visitor",
        createdByName: `${name} (${email})`,
        category: "public_chat",
        priority: "normal",
        subject,
        status: "open",
        body: fullTicketBody,
        at: now,
        updatedAt: now,
        messages: [
          {
            id: `msg-${Date.now()}`,
            senderId: `public:${email}`,
            senderName: `${name} (${email})`,
            senderRole: "user",
            body: fullTicketBody,
            at: now,
            read: false,
            kind: "text",
          },
        ],
      });

      // 3. Notify Platform Admins so their notification bell updates immediately
      draft.notices = draft.notices ?? [];
      const platformAdmins = draft.users.filter(
        (u) => !u.blocked && (u.role === "super_admin" || Boolean(u.platformRole)),
      );
      const notifyIds = platformAdmins.length > 0 ? platformAdmins.map((u) => u.id) : ["user-platform"];
      for (const adminId of notifyIds) {
        draft.notices.unshift({
          id: `not-ask-${Date.now()}-${adminId}`,
          userId: adminId,
          title: `Ask Aegis message from ${name}`,
          body: `${name} (${email})${organisation ? ` · ${organisation}` : ""}: "${effectiveMessage.slice(0, 180)}"`,
          at: now,
          read: false,
          href: "/app/platform/support",
        });
      }

      // 4. Audit trail
      appendAudit(draft, {
        actor: name,
        action: "PUBLIC_ASK_AEGIS_INQUIRY",
        entity: "ticket",
        after: `${name} <${email}> · ${ticketId}`,
      });
    });

    // 5. Email Platform Admin's configured contact email (strictly isolated to platform scope)
    let emailDelivered = false;
    try {
      const snapshot = await readStore();
      const cfg = resolvePlatformConfig(snapshot.platformConfig);
      const defaults = {
        senderName: "Aegis Platform",
        contactEmail: cfg.publicContact.email || cfg.supportEmail,
      };
      const platformMail = await getPublicMailConfig("platform", "platform", defaults);
      const destination =
        platformMail.receiveEmail ||
        platformMail.replyToEmail ||
        cfg.publicContact.email ||
        cfg.supportEmail;

      if (platformMail.ready && isValidEmail(destination)) {
        const sent = await sendMailForScope({
          scopeKey: "platform",
          scope: "platform",
          to: destination,
          replyTo: email,
          subject,
          text: fullTicketBody,
          html: buildComposedEmailHtml({
            senderName: platformMail.senderName || "Aegis Platform",
            subject,
            bodyText: fullTicketBody,
          }),
          sentBy: `Ask Aegis (${name})`,
          defaults,
        });
        emailDelivered = sent.ok;
      }
    } catch {
      // Non-blocking: ticket, lead, and notification are already saved.
    }

    return NextResponse.json(
      { ok: true, ticketId, emailDelivered },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not send your message." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
