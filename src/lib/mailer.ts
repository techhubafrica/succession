import { createHash } from "crypto";
import nodemailer from "nodemailer";
import { recordMailMessage } from "./mail-messages";
import { readMailConfig } from "./mail-store";
import { assertSafeExternalHost, resolvePublicMx, resolvePublicTxt } from "./net-guard";
import {
  emailDomainOf,
  evaluateMailReadiness,
  isValidEmail,
  type DnsRecordGuide,
  type DomainDnsCheckResult,
  type MailDeliveryMode,
  type MailEncryption,
  type MailProviderId,
  type MailScope,
  type StoredMailConfig,
} from "./mail-types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/mailer.ts must never be imported in browser/client code.");
}

export type SmtpConnectionInput = {
  host: string;
  port: number;
  encryption: MailEncryption;
  username: string;
  password: string;
};

function friendlySmtpError(err: unknown, host?: string): string {
  const raw = err instanceof Error ? err.message : String(err || "SMTP connection failed.");
  const lower = raw.toLowerCase();
  const code = typeof err === "object" && err && "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  const responseCode =
    typeof err === "object" && err && "responseCode" in err
      ? Number((err as { responseCode?: unknown }).responseCode ?? 0)
      : 0;

  if (responseCode === 535 || code === "EAUTH" || lower.includes("535") || lower.includes("authentication failed") || lower.includes("invalid login")) {
    if (host && /gmail\.com|google\.com/i.test(host)) {
      return "Gmail rejected the username or password. Make sure 2-Step Verification is enabled and use a 16-character Google App Password (not your regular Gmail password).";
    }
    if (host && /office365|outlook/i.test(host)) {
      return "Microsoft 365 rejected the login. Verify SMTP AUTH is enabled for this mailbox and use an App Password if MFA is turned on.";
    }
    return "The mail server rejected the username or password (535 Authentication Failed). Double-check your SMTP login and password/API key.";
  }
  if (code === "ENOTFOUND" || lower.includes("getaddrinfo") || lower.includes("enotfound")) {
    return `Could not find mail server "${host || ""}". Check the SMTP host spelling (for example smtp.gmail.com or mail.yourdomain.com).`;
  }
  if (code === "ECONNREFUSED" || lower.includes("econnrefused")) {
    return `Connection refused by ${host || "the mail server"}. Verify the port (587 for STARTTLS or 465 for SSL/TLS) and security mode.`;
  }
  if (code === "ETIMEDOUT" || lower.includes("timeout") || lower.includes("timed out")) {
    return `Timed out connecting to ${host || "the mail server"}. The port may be blocked or the security mode (STARTTLS vs SSL/TLS) may not match the port.`;
  }
  if (lower.includes("wrong version number") || lower.includes("ssl routines")) {
    return "TLS/SSL handshake mismatch. Use STARTTLS for port 587, or SSL/TLS for port 465.";
  }
  return raw;
}

type CachedTransportEntry = {
  key: string;
  transport: nodemailer.Transporter;
  expiresAt: number;
};

const WARM_POOL_TTL_MS = 90_000;
const warmTransportCache = new Map<string, CachedTransportEntry>();

function transportFingerprint(input: {
  resolvedIp: string;
  host: string;
  port: number;
  encryption: MailEncryption;
  username: string;
  password: string;
  maxConnections: number;
}): string {
  const passHash = createHash("sha256").update(input.password).digest("hex").slice(0, 16);
  return `${input.resolvedIp}|${input.host}|${input.port}|${input.encryption}|${input.username}|${passHash}|${input.maxConnections}`;
}

function getWarmTransport(input: {
  scopeKey: string;
  resolvedIp: string;
  host: string;
  port: number;
  encryption: MailEncryption;
  username: string;
  password: string;
  maxConnections: number;
}) {
  const now = Date.now();
  const fp = transportFingerprint(input);
  const existing = warmTransportCache.get(input.scopeKey);
  if (existing && existing.key === fp && existing.expiresAt > now) {
    existing.expiresAt = now + WARM_POOL_TTL_MS;
    return existing.transport;
  }
  if (existing) {
    try {
      existing.transport.close();
    } catch {
      // ignore close errors
    }
    warmTransportCache.delete(input.scopeKey);
  }

  const secure = input.encryption === "ssl" || (input.port === 465 && input.encryption !== "none");
  const transport = nodemailer.createTransport({
    pool: true,
    maxConnections: input.maxConnections,
    maxMessages: 250,
    host: input.resolvedIp,
    port: Number(input.port) || (secure ? 465 : 587),
    secure,
    requireTLS: input.encryption === "tls",
    ignoreTLS: input.encryption === "none",
    tls:
      input.encryption === "none"
        ? undefined
        : { servername: input.host, minVersion: "TLSv1.2", rejectUnauthorized: true },
    auth: {
      user: input.username.trim(),
      pass: input.password,
    },
    connectionTimeout: 8_000,
    greetingTimeout: 7_000,
    socketTimeout: 12_000,
  });

  warmTransportCache.set(input.scopeKey, {
    key: fp,
    transport,
    expiresAt: now + WARM_POOL_TTL_MS,
  });
  return transport;
}

function evictWarmTransport(scopeKey: string) {
  const existing = warmTransportCache.get(scopeKey);
  if (existing) {
    try {
      existing.transport.close();
    } catch {
      // ignore
    }
    warmTransportCache.delete(scopeKey);
  }
}

function isTransientSocketError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err ?? "").toLowerCase();
  const code = typeof err === "object" && err && "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  return (
    code === "ECONNRESET" ||
    code === "EPIPE" ||
    code === "ESOCKET" ||
    code === "ETIMEDOUT" ||
    msg.includes("socket close") ||
    msg.includes("connection closed") ||
    msg.includes("econnreset")
  );
}

function createTransport(input: SmtpConnectionInput & { resolvedIp?: string }) {
  const secure = input.encryption === "ssl" || (input.port === 465 && input.encryption !== "none");
  const servername = input.host.trim();
  const connectHost = input.resolvedIp?.trim() || servername;
  return nodemailer.createTransport({
    host: connectHost,
    port: Number(input.port) || (secure ? 465 : 587),
    secure,
    requireTLS: input.encryption === "tls",
    ignoreTLS: input.encryption === "none",
    tls:
      input.encryption === "none"
        ? undefined
        : {
            servername,
            minVersion: "TLSv1.2",
            rejectUnauthorized: true,
          },
    auth: {
      user: input.username.trim(),
      pass: input.password,
    },
    connectionTimeout: 12_000,
    greetingTimeout: 10_000,
    socketTimeout: 18_000,
  });
}

export async function verifySmtpConnection(input: SmtpConnectionInput): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!input.host.trim()) return { ok: false, error: "Enter the SMTP server host." };
  if (!Number.isFinite(input.port) || input.port < 1 || input.port > 65535) {
    return { ok: false, error: "Enter a valid SMTP port (usually 587 or 465)." };
  }
  if (!input.username.trim()) return { ok: false, error: "Enter your SMTP username or mailbox address." };
  if (!input.password) return { ok: false, error: "Enter your SMTP password or key." };

  const hostCheck = await assertSafeExternalHost(input.host, "SMTP host");
  if (!hostCheck.ok) return { ok: false, error: hostCheck.error };

  const transport = createTransport({ ...input, host: hostCheck.host, resolvedIp: hostCheck.resolvedIp });
  try {
    await transport.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: friendlySmtpError(err, input.host) };
  } finally {
    transport.close();
  }
}

function formatAddress(name: string, email: string): string {
  const cleanEmail = email.trim();
  const cleanName = name.replace(/[\r\n"]/g, "").trim();
  return cleanName ? `"${cleanName}" <${cleanEmail}>` : cleanEmail;
}

export async function sendMailForScope(params: {
  scopeKey: string;
  scope: MailScope;
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  inReplyTo?: string;
  references?: string;
  useNoreply?: boolean;
  sentBy?: string;
  defaults?: { senderName?: string; contactEmail?: string };
}): Promise<
  | { ok: true; messageId: string; effectiveFrom: string; effectiveReplyTo: string; effectiveMode: MailDeliveryMode }
  | { ok: false; error: string }
> {
  const recipients = (Array.isArray(params.to) ? params.to : [params.to])
    .map((item) => item.trim().toLowerCase())
    .filter((item) => isValidEmail(item));
  if (!recipients.length) {
    return { ok: false, error: "Provide at least one valid recipient email address." };
  }

  const config = await readMailConfig(params.scopeKey, params.scope, params.defaults);
  // Strict isolation: Platform Admin email serves platform & public pages only; each institution uses only its own config
  const readiness = evaluateMailReadiness(config, params.scope, params.scope === "platform" ? config : null);

  if (!readiness.ready) {
    return { ok: false, error: readiness.problem || "Email delivery is not configured yet." };
  }

  const smtpSource: StoredMailConfig = config;

  // Always send strictly under the configured email for this platform or institution
  const fromEmail =
    params.useNoreply &&
    config.noreplyEmail.trim() &&
    readiness.effectiveMode !== "shared" &&
    emailDomainOf(config.noreplyEmail) === emailDomainOf(readiness.effectiveFrom)
      ? config.noreplyEmail.trim()
      : readiness.effectiveFrom;

  const fromName =
    config.senderName.trim() ||
    params.defaults?.senderName?.trim() ||
    (params.scope === "platform" ? "Aegis Platform" : "Institution Workspace");

  // Replies always go back to the institution's configured Reply-To / receiving email (same email by default)
  const replyTo = params.replyTo?.trim() || readiness.effectiveReplyTo || fromEmail;
  const domain = emailDomainOf(fromEmail) || "aegis.local";
  const generatedMessageId = `<aegis-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@${domain}>`;

  const hostCheck = await assertSafeExternalHost(smtpSource.smtpHost, "SMTP host");
  if (!hostCheck.ok) {
    return { ok: false, error: hostCheck.error };
  }

  let transport = getWarmTransport({
    scopeKey: params.scopeKey,
    resolvedIp: hostCheck.resolvedIp,
    host: hostCheck.host,
    port: Number(smtpSource.smtpPort) || 587,
    encryption: smtpSource.smtpEncryption,
    username: smtpSource.smtpUsername.trim(),
    password: smtpSource.smtpPassword,
    maxConnections: 5,
  });

  const mailPayload = {
    from: formatAddress(fromName, fromEmail),
    to: recipients.join(", "),
    replyTo: replyTo && isValidEmail(replyTo) ? formatAddress(fromName, replyTo) : undefined,
    subject: params.subject,
    text: params.text,
    html: params.html,
    messageId: generatedMessageId,
    inReplyTo: params.inReplyTo?.trim() || undefined,
    references: params.references?.trim() || params.inReplyTo?.trim() || undefined,
  };

  try {
    let info;
    try {
      info = await transport.sendMail(mailPayload);
    } catch (firstErr) {
      if (!isTransientSocketError(firstErr)) throw firstErr;
      evictWarmTransport(params.scopeKey);
      transport = getWarmTransport({
        scopeKey: params.scopeKey,
        resolvedIp: hostCheck.resolvedIp,
        host: hostCheck.host,
        port: Number(smtpSource.smtpPort) || 587,
        encryption: smtpSource.smtpEncryption,
        username: smtpSource.smtpUsername.trim(),
        password: smtpSource.smtpPassword,
        maxConnections: 5,
      });
      info = await transport.sendMail(mailPayload);
    }

    const finalMessageId = info.messageId || generatedMessageId;

    void recordMailMessage({
      id: `ml-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      scopeKey: params.scopeKey,
      direction: "sent",
      status: "sent",
      fromName,
      fromEmail,
      toEmails: recipients.join(", "),
      replyTo,
      subject: params.subject,
      bodyText: params.text,
      bodyHtml: params.html,
      messageId: finalMessageId,
      inReplyTo: params.inReplyTo?.trim() || "",
      providerUid: "",
      deliveryMode: readiness.effectiveMode,
      sentBy: params.sentBy || fromName,
      createdAt: new Date().toISOString(),
    });

    return {
      ok: true,
      messageId: finalMessageId,
      effectiveFrom: fromEmail,
      effectiveReplyTo: replyTo,
      effectiveMode: readiness.effectiveMode,
    };
  } catch (err) {
    const errorText = friendlySmtpError(err, smtpSource.smtpHost);
    void recordMailMessage({
      id: `ml-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      scopeKey: params.scopeKey,
      direction: "sent",
      status: "failed",
      fromName,
      fromEmail,
      toEmails: recipients.join(", "),
      replyTo,
      subject: params.subject,
      bodyText: params.text,
      bodyHtml: params.html,
      messageId: generatedMessageId,
      inReplyTo: params.inReplyTo?.trim() || "",
      providerUid: "",
      deliveryMode: readiness.effectiveMode,
      errorMessage: errorText,
      sentBy: params.sentBy || fromName,
      createdAt: new Date().toISOString(),
    });
    return { ok: false, error: errorText };
  }
}

export type BatchMailItem = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export type BatchMailFailure = {
  email: string;
  reason: string;
};

/**
 * High-speed SMTP batch sender:
 * - For 1-2 emails: uses a direct single connection (no pool overhead, ~1-2s latency).
 * - For 3+ emails: uses up to 8 concurrent authenticated TLS connections in parallel.
 * - Defers PostgreSQL audit/mail log writes until after SMTP handoffs complete so DB I/O never slows delivery.
 */
export async function sendBatchMailForScope(params: {
  scopeKey: string;
  scope: MailScope;
  items: BatchMailItem[];
  sentBy?: string;
  defaults?: { senderName?: string; contactEmail?: string };
  maxBatch?: number;
}): Promise<{
  ok: boolean;
  sent: number;
  failed: number;
  sentEmails: string[];
  failedEmails: string[];
  failures: BatchMailFailure[];
  fromEmail: string;
  durationMs: number;
  error?: string;
}> {
  const started = Date.now();
  const validItems = params.items
    .map((item) => ({ ...item, to: item.to.trim().toLowerCase() }))
    .filter((item) => isValidEmail(item.to))
    .slice(0, params.maxBatch ?? 250);

  if (!validItems.length) {
    return {
      ok: true,
      sent: 0,
      failed: 0,
      sentEmails: [],
      failedEmails: [],
      failures: [],
      fromEmail: "",
      durationMs: Date.now() - started,
    };
  }

  const config = await readMailConfig(params.scopeKey, params.scope, params.defaults);
  const readiness = evaluateMailReadiness(config, params.scope, params.scope === "platform" ? config : null);
  if (!readiness.ready) {
    const errText = readiness.problem || "Email delivery is not configured yet.";
    return {
      ok: false,
      sent: 0,
      failed: validItems.length,
      sentEmails: [],
      failedEmails: validItems.map((i) => i.to),
      failures: validItems.map((i) => ({ email: i.to, reason: errText })),
      fromEmail: readiness.effectiveFrom,
      durationMs: Date.now() - started,
      error: errText,
    };
  }

  const hostCheck = await assertSafeExternalHost(config.smtpHost, "SMTP host");
  if (!hostCheck.ok) {
    return {
      ok: false,
      sent: 0,
      failed: validItems.length,
      sentEmails: [],
      failedEmails: validItems.map((i) => i.to),
      failures: validItems.map((i) => ({ email: i.to, reason: hostCheck.error })),
      fromEmail: readiness.effectiveFrom,
      durationMs: Date.now() - started,
      error: hostCheck.error,
    };
  }

  const fromEmail = readiness.effectiveFrom;
  const fromName =
    config.senderName.trim() ||
    params.defaults?.senderName?.trim() ||
    (params.scope === "platform" ? "Aegis Platform" : "Institution Workspace");
  const replyTo = readiness.effectiveReplyTo || fromEmail;
  const domain = emailDomainOf(fromEmail) || "aegis.local";
  const maxConns = Math.min(8, Math.max(2, validItems.length));

  let transport = getWarmTransport({
    scopeKey: params.scopeKey,
    resolvedIp: hostCheck.resolvedIp,
    host: hostCheck.host,
    port: Number(config.smtpPort) || 587,
    encryption: config.smtpEncryption,
    username: config.smtpUsername.trim(),
    password: config.smtpPassword,
    maxConnections: maxConns,
  });

  let sent = 0;
  let failed = 0;
  const sentEmails: string[] = [];
  const failedEmails: string[] = [];
  const failures: BatchMailFailure[] = [];
  const logQueue: Parameters<typeof recordMailMessage>[0][] = [];
  const CONCURRENCY = Math.min(8, validItems.length);

  for (let i = 0; i < validItems.length; i += CONCURRENCY) {
    const chunk = validItems.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map(async (item) => {
        const generatedMessageId = `<aegis-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@${domain}>`;
        const mailPayload = {
          from: formatAddress(fromName, fromEmail),
          to: item.to,
          replyTo: replyTo && isValidEmail(replyTo) ? formatAddress(fromName, replyTo) : undefined,
          subject: item.subject,
          text: item.text,
          html: item.html,
          messageId: generatedMessageId,
        };
        try {
          let info;
          try {
            info = await transport.sendMail(mailPayload);
          } catch (firstErr) {
            if (!isTransientSocketError(firstErr)) throw firstErr;
            evictWarmTransport(params.scopeKey);
            transport = getWarmTransport({
              scopeKey: params.scopeKey,
              resolvedIp: hostCheck.resolvedIp,
              host: hostCheck.host,
              port: Number(config.smtpPort) || 587,
              encryption: config.smtpEncryption,
              username: config.smtpUsername.trim(),
              password: config.smtpPassword,
              maxConnections: maxConns,
            });
            info = await transport.sendMail(mailPayload);
          }
          logQueue.push({
            id: `ml-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            scopeKey: params.scopeKey,
            direction: "sent",
            status: "sent",
            fromName,
            fromEmail,
            toEmails: item.to,
            replyTo,
            subject: item.subject,
            bodyText: item.text,
            bodyHtml: item.html,
            messageId: info.messageId || generatedMessageId,
            inReplyTo: "",
            providerUid: "",
            deliveryMode: readiness.effectiveMode,
            sentBy: params.sentBy || fromName,
            createdAt: new Date().toISOString(),
          });
          return { ok: true as const, to: item.to };
        } catch (err) {
          const errorText = friendlySmtpError(err, config.smtpHost);
          logQueue.push({
            id: `ml-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            scopeKey: params.scopeKey,
            direction: "sent",
            status: "failed",
            fromName,
            fromEmail,
            toEmails: item.to,
            replyTo,
            subject: item.subject,
            bodyText: item.text,
            bodyHtml: item.html,
            messageId: generatedMessageId,
            inReplyTo: "",
            providerUid: "",
            deliveryMode: readiness.effectiveMode,
            errorMessage: errorText,
            sentBy: params.sentBy || fromName,
            createdAt: new Date().toISOString(),
          });
          return { ok: false as const, to: item.to, reason: errorText };
        }
      }),
    );
    for (const r of settled) {
      if (r.status === "fulfilled" && r.value.ok) {
        sent += 1;
        sentEmails.push(r.value.to);
      } else {
        failed += 1;
        if (r.status === "fulfilled" && !r.value.ok) {
          failedEmails.push(r.value.to);
          failures.push({ email: r.value.to, reason: r.value.reason });
        }
      }
    }
  }

  // Persist mail history logs asynchronously so DB logging never delays the user response
  if (logQueue.length > 0) {
    void Promise.allSettled(logQueue.map((rec) => recordMailMessage(rec)));
  }

  return {
    ok: sent > 0 || failed === 0,
    sent,
    failed,
    sentEmails,
    failedEmails,
    failures,
    fromEmail,
    durationMs: Date.now() - started,
  };
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildComposedEmailHtml(params: { senderName: string; subject: string; bodyText: string }): string {
  const paragraphs = params.bodyText
    .trim()
    .split(/\n{2,}/)
    .map((block) => `<p style="margin:0 0 12px;white-space:pre-wrap;">${escapeHtml(block).replace(/\n/g, "<br/>")}</p>`)
    .join("");
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#172620;">
    <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
      <div style="padding:18px 24px;background:#172620;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;opacity:0.75;font-weight:700;">${escapeHtml(params.senderName)}</div>
        <div style="margin-top:4px;font-size:17px;font-weight:700;">${escapeHtml(params.subject)}</div>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.65;">
        ${paragraphs}
      </div>
    </div>
  </body>
</html>`;
}

export function buildTestEmail(params: {
  orgName: string;
  scope: MailScope;
  effectiveMode: MailDeliveryMode;
  effectiveFrom: string;
  effectiveReplyTo: string;
  receiveEmail?: string;
}): { subject: string; html: string; text: string } {
  const title = params.scope === "platform" ? "Aegis Platform Mail Relay Test" : `${params.orgName} — Email Configuration Test`;
  const modeLabel =
    params.effectiveMode === "platform"
      ? "Platform SMTP Relay"
      : params.effectiveMode === "own"
        ? "Institution Own Mail Server (SMTP)"
        : "Shared Platform Relay";

  const text = [
    title,
    "",
    "Your email sending and receiving configuration is working properly.",
    `Delivery route: ${modeLabel}`,
    `Sent from: ${params.effectiveFrom}`,
    `Replies go to: ${params.effectiveReplyTo}`,
    params.receiveEmail ? `Inbound / receiving address: ${params.receiveEmail}` : "",
    "",
    "Reply directly to this email and then click Sync Inbox in the Received Emails tab to see the reply arrive.",
  ]
    .filter(Boolean)
    .join("\n");

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#172620;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
      <div style="padding:20px 24px;background:#172620;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;opacity:0.75;font-weight:700;">Aegis Mail Verification</div>
        <div style="margin-top:6px;font-size:19px;font-weight:700;">${escapeHtml(title)}</div>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 14px;">This test email confirms that your SMTP server and sender settings are connected and ready to deliver messages.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">
          <tr>
            <td style="padding:8px 0;color:#6b7280;border-bottom:1px solid #f0f1f3;">Delivery route</td>
            <td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f0f1f3;">${escapeHtml(modeLabel)}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#6b7280;border-bottom:1px solid #f0f1f3;">Sent-from address</td>
            <td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f0f1f3;">${escapeHtml(params.effectiveFrom)}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#6b7280;border-bottom:1px solid #f0f1f3;">Reply-To address</td>
            <td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f0f1f3;">${escapeHtml(params.effectiveReplyTo)}</td>
          </tr>
          ${
            params.receiveEmail
              ? `<tr>
            <td style="padding:8px 0;color:#6b7280;">Receiving inbox</td>
            <td style="padding:8px 0;font-weight:600;text-align:right;">${escapeHtml(params.receiveEmail)}</td>
          </tr>`
              : ""
          }
        </table>
        <p style="margin:14px 0 0;color:#4b5563;font-size:13px;">Reply directly to this email and click <strong>Sync Inbox</strong> in your Received Emails tab to verify end-to-end replies.</p>
      </div>
    </div>
  </body>
</html>`;

  return { subject: title, html, text };
}

export function buildInviteEmail(params: {
  orgName: string;
  inviteUrl: string;
  roleLabel: string;
  title?: string;
  personName?: string;
}): { subject: string; html: string; text: string } {
  const greeting = params.personName?.trim() ? `Hello ${params.personName.trim()},` : "Hello,";
  const subject = `You're invited to join ${params.orgName} on Aegis`;
  const text = [
    greeting,
    "",
    `You have been invited to join ${params.orgName} on Aegis.`,
    `Role: ${params.roleLabel}${params.title ? ` (${params.title})` : ""}`,
    "",
    `Accept your personal invitation and set up your account here:`,
    params.inviteUrl,
  ].join("\n");

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#172620;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
      <div style="padding:20px 24px;background:#172620;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;opacity:0.75;font-weight:700;">Workspace Invitation</div>
        <div style="margin-top:6px;font-size:19px;font-weight:700;">${escapeHtml(params.orgName)}</div>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 10px;">${escapeHtml(greeting)}</p>
        <p style="margin:0 0 12px;">You have been invited to join <strong>${escapeHtml(params.orgName)}</strong> as <strong>${escapeHtml(params.roleLabel)}</strong>${params.title ? ` (${escapeHtml(params.title)})` : ""}.</p>
        <p style="margin:18px 0;">
          <a href="${escapeHtml(params.inviteUrl)}" style="display:inline-block;padding:11px 20px;border-radius:999px;background:#D76909;color:#ffffff;font-weight:700;text-decoration:none;">Accept Invitation</a>
        </p>
        <p style="margin:0;font-size:12px;color:#6b7280;word-break:break-all;">Or open this personal link directly: ${escapeHtml(params.inviteUrl)}</p>
      </div>
    </div>
  </body>
</html>`;
  return { subject, html, text };
}

export function buildPasswordResetEmail(params: {
  orgName: string;
  recipientName: string;
  resetUrl: string;
  ttlMinutes?: number;
}): { subject: string; html: string; text: string } {
  const ttl = params.ttlMinutes ?? 30;
  const subject = `Reset your ${params.orgName} password`;
  const text = [
    `Hello ${params.recipientName},`,
    "",
    `We received a request to reset your password for ${params.orgName}.`,
    `Open the link below within ${ttl} minutes to choose a new password:`,
    params.resetUrl,
    "",
    "If you did not request a password reset, you can safely ignore this email and your current password will remain unchanged.",
  ].join("\n");

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#172620;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
      <div style="padding:20px 24px;background:#172620;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;opacity:0.75;font-weight:700;">Password Reset</div>
        <div style="margin-top:6px;font-size:19px;font-weight:700;">${escapeHtml(params.orgName)}</div>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(params.recipientName)}</strong>,</p>
        <p style="margin:0 0 14px;">We received a request to reset your password. Click the button below to set a new password. This link expires in <strong>${ttl} minutes</strong> and can only be used once.</p>
        <p style="margin:20px 0;">
          <a href="${escapeHtml(params.resetUrl)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#D76909;color:#ffffff;font-weight:700;text-decoration:none;">Reset My Password</a>
        </p>
        <p style="margin:0 0 12px;font-size:12px;color:#6b7280;word-break:break-all;">If the button doesn&apos;t work, copy and paste this link into your browser:<br/>${escapeHtml(params.resetUrl)}</p>
        <p style="margin:14px 0 0;font-size:12px;color:#6b7280;">If you didn&apos;t request this, you can safely ignore this email.</p>
      </div>
    </div>
  </body>
</html>`;

  return { subject, html, text };
}

function spfIncludeForProvider(provider?: MailProviderId): string {
  switch (provider) {
    case "google":
      return "v=spf1 include:_spf.google.com ~all";
    case "microsoft":
      return "v=spf1 include:spf.protection.outlook.com -all";
    case "brevo":
      return "v=spf1 include:spf.brevo.com ~all";
    case "mailgun":
      return "v=spf1 include:mailgun.org ~all";
    case "zoho":
      return "v=spf1 include:zoho.com ~all";
    default:
      return "v=spf1 mx a ~all";
  }
}

export async function checkDomainDns(rawDomain: string, provider?: MailProviderId): Promise<DomainDnsCheckResult> {
  const domain = String(rawDomain || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^www\./, "");

  const checkedAt = new Date().toISOString();
  if (!domain || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain)) {
    return {
      ok: false,
      domain,
      spfOk: false,
      dmarcOk: false,
      mxOk: false,
      mxHosts: [],
      records: [],
      checkedAt,
      error: "Enter a valid domain name such as yourorganization.org.",
    };
  }

  let spfRecord = "";
  let dmarcRecord = "";
  let mxHosts: string[] = [];

  try {
    const txtRows = await resolvePublicTxt(domain);
    const flat = txtRows.map((parts) => parts.join(""));
    spfRecord = flat.find((line) => /^v=spf1\b/i.test(line.trim())) ?? "";
  } catch {
    spfRecord = "";
  }

  try {
    const dmarcRows = await resolvePublicTxt(`_dmarc.${domain}`);
    const flat = dmarcRows.map((parts) => parts.join(""));
    dmarcRecord = flat.find((line) => /^v=DMARC1\b/i.test(line.trim())) ?? "";
  } catch {
    dmarcRecord = "";
  }

  try {
    const mxRows = await resolvePublicMx(domain);
    mxHosts = mxRows.sort((a, b) => a.priority - b.priority).map((r) => r.exchange);
  } catch {
    mxHosts = [];
  }

  const spfOk = Boolean(spfRecord);
  const dmarcOk = Boolean(dmarcRecord);
  const mxOk = mxHosts.length > 0;

  const records: DnsRecordGuide[] = [
    {
      type: "TXT",
      label: "SPF (Authorizes your mail server)",
      host: domain,
      value: spfIncludeForProvider(provider),
      status: spfOk ? "found" : "missing",
      observed: spfRecord || undefined,
    },
    {
      type: "TXT",
      label: "DMARC (Protects against spoofing)",
      host: `_dmarc.${domain}`,
      value: `v=DMARC1; p=quarantine; rua=mailto:dmarc@${domain}; adkim=r; aspf=r`,
      status: dmarcOk ? "found" : "missing",
      observed: dmarcRecord || undefined,
    },
    {
      type: "MX",
      label: "MX (Enables receiving replies & inbound mail)",
      host: domain,
      value: mxOk ? mxHosts.slice(0, 2).join(", ") : `mail.${domain} (Priority 10)`,
      status: mxOk ? "found" : "missing",
      observed: mxOk ? mxHosts.join(", ") : undefined,
    },
    {
      type: "TXT",
      label: "DKIM (Digital signature from your mail provider)",
      host: `default._domainkey.${domain}`,
      value: "Copy the DKIM public key record from your email provider (cPanel, Google Workspace, Microsoft 365, or Brevo).",
      status: "manual",
    },
  ];

  return {
    ok: true,
    domain,
    spfOk,
    dmarcOk,
    mxOk,
    mxHosts,
    records,
    checkedAt,
  };
}
