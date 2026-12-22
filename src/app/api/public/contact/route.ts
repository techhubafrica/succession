import { NextResponse } from "next/server";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import { resolvePlatformConfig } from "@/lib/suite";
import { getPublicMailConfig } from "@/lib/mail-store";
import { buildComposedEmailHtml, sendMailForScope } from "@/lib/mailer";
import { isValidEmail } from "@/lib/mail-types";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ip = clientIpFromRequest(request);
    const rl = checkRateLimit(`public-contact:${ip}`, { limit: 10, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many inquiries submitted recently. Please wait ${Math.ceil(rl.retryAfterSec / 60)} minute(s) before trying again.` },
        { status: 429, headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": String(rl.retryAfterSec) } },
      );
    }

    const body = await request.json().catch(() => ({}));
    const name = String(body?.name ?? "").trim();
    const email = String(body?.email ?? "").trim().toLowerCase();
    const organisation = String(body?.organisation ?? "").trim();
    const sector = String(body?.sector ?? "").trim();
    const size = String(body?.size ?? "50-200").trim();
    const note = String(body?.note ?? "").trim();
    const mode = body?.mode === "contact" ? "contact" : "demo";

    if (name.length < 2 || !isValidEmail(email)) {
      return NextResponse.json({ ok: false, error: "Please enter your name and a valid email address." }, { status: 400 });
    }

    await updateStore((draft) => {
      const now = new Date().toISOString();
      const stamp = Date.now();
      const subjectLabel =
        mode === "contact"
          ? `Contact inquiry · ${name}${organisation ? ` (${organisation})` : ""}`
          : `Walkthrough booking · ${name}${organisation ? ` (${organisation})` : ""}`;
      const bodyText = [
        `Name: ${name}`,
        `Email: ${email}`,
        `Organisation: ${organisation || "Not specified"}`,
        `Sector: ${sector || "Not specified"}`,
        `Team Size: ${size}`,
        "",
        note || "(No additional note)",
      ].join("\n");

      draft.leads.unshift({
        id: `lead-${stamp}`,
        name,
        email,
        organisation: organisation || "Not specified",
        sector: sector || "General",
        size,
        note,
        at: now,
      });

      const ticketId = `tk-pub-${stamp}`;
      draft.tickets = draft.tickets ?? [];
      draft.tickets.unshift({
        id: ticketId,
        orgId: "public-visitor",
        createdByName: `${name} (${email})`,
        category: mode === "contact" ? "Public Inquiry" : "Demo Request",
        priority: "normal",
        subject: subjectLabel,
        status: "open",
        body: bodyText,
        at: now,
        updatedAt: now,
        messages: [
          {
            id: `sm-${stamp}`,
            senderId: `public:${email}`,
            senderName: name,
            senderRole: "user",
            body: bodyText,
            at: now,
            read: false,
          },
        ],
      });

      const platformStaff = draft.users.filter((u) => Boolean(u.platformRole) && !u.blocked);
      for (const staff of platformStaff) {
        draft.notices.unshift({
          id: `nt-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
          userId: staff.id,
          title: subjectLabel,
          body: `${name} (${email}) submitted a ${mode === "contact" ? "contact inquiry" : "walkthrough booking"}.`,
          at: now,
          read: false,
          href: `/app/platform/support?ticket=${ticketId}`,
        });
      }

      appendAudit(draft, {
        actor: name,
        action: mode === "contact" ? "PUBLIC_CONTACT_SUBMITTED" : "PUBLIC_DEMO_BOOKED",
        entity: ticketId,
        after: `${name} <${email}> · ${organisation || "Public inquiry"}`,
      });
    });

    // Deliver using ONLY Platform Admin's configured email (strictly isolated from institution users)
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
        const subject =
          mode === "contact"
            ? `Public Contact Inquiry from ${name}${organisation ? ` (${organisation})` : ""}`
            : `Walkthrough Request from ${name}${organisation ? ` (${organisation})` : ""}`;
        const textBody = [
          `New ${mode === "contact" ? "contact message" : "walkthrough booking"} submitted on the public website:`,
          "",
          `Name: ${name}`,
          `Email: ${email}`,
          `Organisation: ${organisation || "Not specified"}`,
          `Sector: ${sector || "Not specified"}`,
          `Team Size: ${size}`,
          "",
          "Message:",
          note || "(No additional note)",
        ].join("\n");

        const sent = await sendMailForScope({
          scopeKey: "platform",
          scope: "platform",
          to: destination,
          replyTo: email,
          subject,
          text: textBody,
          html: buildComposedEmailHtml({
            senderName: platformMail.senderName || "Aegis Platform",
            subject,
            bodyText: textBody,
          }),
          sentBy: `Public Form (${name})`,
          defaults,
        });
        emailDelivered = sent.ok;
      }
    } catch {
      // Non-blocking: lead is already saved in the database.
    }

    return NextResponse.json(
      { ok: true, emailDelivered },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not submit your request." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
