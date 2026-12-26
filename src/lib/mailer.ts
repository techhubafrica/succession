import { createHash, randomUUID } from "crypto";
import nodemailer from "nodemailer";
import { recordMailMessage } from "./mail-messages";
import { readMailConfig } from "./mail-store";
import { assertSafeExternalHost, resolvePublicMx, resolvePublicTxt } from "./net-guard";
import { canonicalAppOrigin } from "./seo";
import {
  emailDomainOf,
  evaluateMailReadiness,
  isPublicMailboxDomain,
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

const MANAGED_MESSAGE_ID_HOST_RE =
  /(gmail\.com|googlemail\.com|google\.com|office365\.com|outlook\.com|hotmail\.com|live\.com|yahoo\.com|zoho\.com|brevo\.com|sendinblue\.com|mailgun\.org|sendgrid\.net|postmarkapp\.com|amazonaws\.com|resend\.com|mailjet\.com|sparkpostmail\.com)$/i;

/**
 * Returns true when the SMTP provider or public mailbox service should generate
 * its own authentic Message-ID. Injecting a custom "@gmail.com" or "@outlook.com"
 * Message-ID triggers FORGED_MUA_GMAIL / MSGID_FROM_MTA_HEADER spam penalties.
 */
export function shouldLetProviderGenerateMessageId(smtpHost: string, fromEmail: string): boolean {
  const host = String(smtpHost || "").trim().toLowerCase();
  const fromDomain = emailDomainOf(fromEmail);
  if (fromDomain && isPublicMailboxDomain(fromDomain)) return true;
  if (host && MANAGED_MESSAGE_ID_HOST_RE.test(host)) return true;
  return false;
}

/**
 * Resolves a valid, public FQDN for the SMTP EHLO/HELO greeting (`name` in nodemailer).
 * Connecting by resolved IP without a valid FQDN causes nodemailer to send `[127.0.0.1]`
 * or a local container hostname, which SpamAssassin and Gmail penalize.
 */
export function resolveEhloHostname(fromEmail: string, smtpHost: string): string {
  const fromDomain = emailDomainOf(fromEmail);
  if (fromDomain && !isPublicMailboxDomain(fromDomain) && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(fromDomain)) {
    return fromDomain;
  }
  try {
    const appHost = new URL(canonicalAppOrigin()).hostname.toLowerCase();
    if (appHost && appHost !== "localhost" && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(appHost)) {
      return appHost;
    }
  } catch {
    // ignore URL parse error
  }
  const cleanSmtp = String(smtpHost || "").trim().toLowerCase();
  if (cleanSmtp && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanSmtp)) {
    return cleanSmtp;
  }
  return "succession.techhubafrica.org";
}

function htmlToPlainTextFallback(html: string): string {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function buildDeliverableMailPayload(params: {
  fromName: string;
  fromEmail: string;
  to: string[];
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
  smtpHost: string;
  inReplyTo?: string;
  references?: string;
}): {
  payload: nodemailer.SendMailOptions;
  fallbackMessageId: string;
} {
  const cleanFrom = params.fromEmail.trim().toLowerCase();
  const cleanReply = params.replyTo?.trim().toLowerCase() || "";
  const cleanSubject = String(params.subject || "").replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim();
  const cleanText = params.text?.trim() || htmlToPlainTextFallback(params.html);
  const domain = emailDomainOf(cleanFrom) || resolveEhloHostname(cleanFrom, params.smtpHost);
  const generatedMessageId = `<${randomUUID()}@${domain}>`;
  const letProviderGenId = shouldLetProviderGenerateMessageId(params.smtpHost, cleanFrom);

  // Only set Reply-To when it genuinely differs from From (duplicate Freemail Reply-To triggers FREEMAIL_REPLYTO spam score)
  const includeReplyTo = Boolean(cleanReply && isValidEmail(cleanReply) && cleanReply !== cleanFrom);

  const headers: Record<string, string> = {
    "X-Auto-Response-Suppress": "OOF, AutoReply",
    "Content-Language": "en",
  };
  if (!letProviderGenId) {
    headers["X-Entity-Ref-ID"] = randomUUID();
  }

  const payload: nodemailer.SendMailOptions = {
    from: formatAddress(params.fromName, cleanFrom),
    to: params.to.join(", "),
    envelope: {
      from: cleanFrom,
      to: params.to,
    },
    ...(includeReplyTo ? { replyTo: formatAddress(params.fromName, cleanReply) } : {}),
    subject: cleanSubject,
    text: cleanText,
    html: params.html,
    date: new Date(),
    headers,
    ...(!letProviderGenId ? { messageId: generatedMessageId } : {}),
    ...(params.inReplyTo?.trim() ? { inReplyTo: params.inReplyTo.trim() } : {}),
    ...(params.references?.trim() || params.inReplyTo?.trim()
      ? { references: params.references?.trim() || params.inReplyTo?.trim() }
      : {}),
  };

  return { payload, fallbackMessageId: generatedMessageId };
}

function transportFingerprint(input: {
  resolvedIp: string;
  host: string;
  port: number;
  encryption: MailEncryption;
  username: string;
  password: string;
  maxConnections: number;
  ehloName: string;
}): string {
  const passHash = createHash("sha256").update(input.password).digest("hex").slice(0, 16);
  return `${input.resolvedIp}|${input.host}|${input.port}|${input.encryption}|${input.username}|${passHash}|${input.maxConnections}|${input.ehloName}`;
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
  ehloName: string;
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
    name: input.ehloName,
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
  const ehloName = resolveEhloHostname(input.username, servername);
  return nodemailer.createTransport({
    name: ehloName,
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

  const hostCheck = await assertSafeExternalHost(smtpSource.smtpHost, "SMTP host");
  if (!hostCheck.ok) {
    return { ok: false, error: hostCheck.error };
  }

  const ehloName = resolveEhloHostname(fromEmail, hostCheck.host);
  let transport = getWarmTransport({
    scopeKey: params.scopeKey,
    resolvedIp: hostCheck.resolvedIp,
    host: hostCheck.host,
    port: Number(smtpSource.smtpPort) || 587,
    encryption: smtpSource.smtpEncryption,
    username: smtpSource.smtpUsername.trim(),
    password: smtpSource.smtpPassword,
    maxConnections: 5,
    ehloName,
  });

  const { payload: mailPayload, fallbackMessageId: generatedMessageId } = buildDeliverableMailPayload({
    fromName,
    fromEmail,
    to: recipients,
    replyTo,
    subject: params.subject,
    text: params.text,
    html: params.html,
    smtpHost: hostCheck.host,
    inReplyTo: params.inReplyTo,
    references: params.references,
  });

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
        ehloName,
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
  const maxConns = Math.min(8, Math.max(2, validItems.length));
  const ehloName = resolveEhloHostname(fromEmail, hostCheck.host);

  let transport = getWarmTransport({
    scopeKey: params.scopeKey,
    resolvedIp: hostCheck.resolvedIp,
    host: hostCheck.host,
    port: Number(config.smtpPort) || 587,
    encryption: config.smtpEncryption,
    username: config.smtpUsername.trim(),
    password: config.smtpPassword,
    maxConnections: maxConns,
    ehloName,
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
        const { payload: mailPayload, fallbackMessageId: generatedMessageId } = buildDeliverableMailPayload({
          fromName,
          fromEmail,
          to: [item.to],
          replyTo,
          subject: item.subject,
          text: item.text,
          html: item.html,
          smtpHost: hostCheck.host,
        });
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
              ehloName,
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

function wrapTransactionalEmailHtml(params: {
  title: string;
  preheader: string;
  kicker: string;
  heading: string;
  bodyHtml: string;
  footerNote: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1.0" />
    <meta name="x-apple-disable-message-reformatting" />
    <title>${escapeHtml(params.title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#172620;-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(params.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6f8;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:20px 24px;background-color:#172620;color:#ffffff;">
                <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#d1d5db;font-weight:700;">${escapeHtml(params.kicker)}</div>
                <div style="margin-top:6px;font-size:18px;line-height:1.35;font-weight:700;color:#ffffff;">${escapeHtml(params.heading)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;font-size:14px;line-height:1.65;color:#1f2937;">
                ${params.bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;background-color:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.5;color:#6b7280;">
                ${escapeHtml(params.footerNote)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildComposedEmailHtml(params: { senderName: string; subject: string; bodyText: string }): string {
  const paragraphs = params.bodyText
    .trim()
    .split(/\n{2,}/)
    .map((block) => `<p style="margin:0 0 12px;">${escapeHtml(block).replace(/\n/g, "<br />")}</p>`)
    .join("");
  const preview = params.bodyText.trim().replace(/\s+/g, " ").slice(0, 110);
  return wrapTransactionalEmailHtml({
    title: params.subject,
    preheader: preview || params.subject,
    kicker: params.senderName,
    heading: params.subject,
    bodyHtml: paragraphs,
    footerNote: `Sent by ${params.senderName}. Reply directly to this message if you have any questions.`,
  });
}

export function buildTestEmail(params: {
  orgName: string;
  scope: MailScope;
  effectiveMode: MailDeliveryMode;
  effectiveFrom: string;
  effectiveReplyTo: string;
  receiveEmail?: string;
}): { subject: string; html: string; text: string } {
  const title =
    params.scope === "platform"
      ? "Aegis Platform — Email Delivery Confirmation"
      : `${params.orgName} — Email Delivery Confirmation`;
  const modeLabel =
    params.effectiveMode === "platform"
      ? "Platform Mail Server (SMTP)"
      : params.effectiveMode === "own"
        ? "Institution Mail Server (SMTP)"
        : "Shared Workspace Mail Server";

  const text = [
    title,
    "",
    `Hello ${params.orgName} team,`,
    "",
    "This message confirms that your outgoing email connection is active and delivering messages properly.",
    "",
    `Delivery route: ${modeLabel}`,
    `Sent from: ${params.effectiveFrom}`,
    `Replies go to: ${params.effectiveReplyTo}`,
    params.receiveEmail ? `Receiving inbox: ${params.receiveEmail}` : "",
    "",
    "To confirm inbound delivery as well, reply to this email and click Sync Inbox inside the Received Emails tab.",
    "",
    `Sent as an account notification for ${params.orgName}.`,
  ]
    .filter(Boolean)
    .join("\n");

  const bodyHtml = `
    <p style="margin:0 0 12px;">Hello ${escapeHtml(params.orgName)} team,</p>
    <p style="margin:0 0 14px;">This message confirms that your outgoing mail server and sender identity are connected and delivering properly.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:16px 0;font-size:13px;">
      <tr>
        <td style="padding:8px 0;color:#6b7280;border-bottom:1px solid #f0f1f3;">Delivery route</td>
        <td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f0f1f3;color:#111827;">${escapeHtml(modeLabel)}</td>
      </tr>
      <tr>
        <td style="padding:8px 0;color:#6b7280;border-bottom:1px solid #f0f1f3;">Sent-from address</td>
        <td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f0f1f3;color:#111827;">${escapeHtml(params.effectiveFrom)}</td>
      </tr>
      <tr>
        <td style="padding:8px 0;color:#6b7280;border-bottom:1px solid #f0f1f3;">Reply-To address</td>
        <td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f0f1f3;color:#111827;">${escapeHtml(params.effectiveReplyTo)}</td>
      </tr>
      ${
        params.receiveEmail
          ? `<tr>
        <td style="padding:8px 0;color:#6b7280;">Receiving inbox</td>
        <td style="padding:8px 0;font-weight:600;text-align:right;color:#111827;">${escapeHtml(params.receiveEmail)}</td>
      </tr>`
          : ""
      }
    </table>
    <p style="margin:14px 0 0;color:#4b5563;font-size:13px;">To confirm inbound delivery as well, reply to this email and click <strong>Sync Inbox</strong> inside the Received Emails tab.</p>
  `;

  const html = wrapTransactionalEmailHtml({
    title,
    preheader: `Your email settings for ${params.orgName} are connected and ready to deliver.`,
    kicker: "Email Connection Confirmed",
    heading: title,
    bodyHtml,
    footerNote: `This confirmation was requested from the Email & SMTP settings of ${params.orgName}.`,
  });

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
  const subject = `Invitation to join ${params.orgName}`;
  const roleLine = params.title && params.title.toLowerCase() !== params.roleLabel.toLowerCase()
    ? `${params.roleLabel} (${params.title})`
    : params.roleLabel;

  const text = [
    greeting,
    "",
    `Your team at ${params.orgName} has prepared a staff account for you in the workforce and succession workspace.`,
    "",
    `Organisation: ${params.orgName}`,
    `Assigned role: ${roleLine}`,
    "",
    "Once you complete your account setup, you will be able to access your profile, assigned tasks, leave requests, performance goals, and development plan.",
    "",
    "Complete your account setup using your personal onboarding link:",
    params.inviteUrl,
    "",
    `If you were not expecting this workplace invitation from ${params.orgName}, you can safely ignore this message or reply to contact your administrator.`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 12px;">Your team at <strong>${escapeHtml(params.orgName)}</strong> has prepared a staff account for you in the workforce and succession workspace.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0;background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;">
      <tr>
        <td style="padding:12px 16px;font-size:13px;line-height:1.6;color:#374151;">
          <div><strong>Organisation:</strong> ${escapeHtml(params.orgName)}</div>
          <div><strong>Assigned role:</strong> ${escapeHtml(roleLine)}</div>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 16px;">Once you complete your setup, you can sign in to view your profile, assigned tasks, leave requests, performance goals, and development plan.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;">
      <tr>
        <td style="border-radius:8px;background-color:#172620;">
          <a href="${escapeHtml(params.inviteUrl)}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">Complete Account Setup</a>
        </td>
      </tr>
    </table>
    <p style="margin:14px 0 0;font-size:12px;line-height:1.5;color:#6b7280;word-break:break-all;">If the button above does not open in your email client, copy and paste this personal link into your browser:<br />${escapeHtml(params.inviteUrl)}</p>
  `;

  const html = wrapTransactionalEmailHtml({
    title: subject,
    preheader: `Complete your staff account setup for ${params.orgName} (${roleLine}).`,
    kicker: "Staff Account Invitation",
    heading: params.orgName,
    bodyHtml,
    footerNote: `You received this transactional invitation because an administrator at ${params.orgName} added your email to their staff directory. If this was unexpected, you may safely ignore this message.`,
  });

  return { subject, html, text };
}

export function buildPasswordResetEmail(params: {
  orgName: string;
  recipientName: string;
  resetUrl: string;
  ttlMinutes?: number;
}): { subject: string; html: string; text: string } {
  const ttl = params.ttlMinutes ?? 30;
  const subject = `Password reset instructions for ${params.orgName}`;
  const text = [
    `Hello ${params.recipientName},`,
    "",
    `We received a request to reset the password for your ${params.orgName} account.`,
    "",
    `Use the one-time link below within ${ttl} minutes to choose a new password:`,
    params.resetUrl,
    "",
    "For your security, this link can only be used once and will expire automatically.",
    "If you did not request a password reset, no action is needed and your current password will remain unchanged.",
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(params.recipientName)}</strong>,</p>
    <p style="margin:0 0 14px;">We received a request to reset the password for your <strong>${escapeHtml(params.orgName)}</strong> account. Select the button below to choose a new password. For your security, this link expires in <strong>${ttl} minutes</strong> and can only be used once.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;">
      <tr>
        <td style="border-radius:8px;background-color:#172620;">
          <a href="${escapeHtml(params.resetUrl)}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">Reset Password</a>
        </td>
      </tr>
    </table>
    <p style="margin:14px 0 10px;font-size:12px;line-height:1.5;color:#6b7280;word-break:break-all;">If the button above does not open, copy and paste this link into your browser:<br />${escapeHtml(params.resetUrl)}</p>
    <p style="margin:10px 0 0;font-size:12px;color:#6b7280;">If you did not request a password reset, you can safely ignore this message and your current password will remain unchanged.</p>
  `;

  const html = wrapTransactionalEmailHtml({
    title: subject,
    preheader: `Use this one-time link within ${ttl} minutes to reset your ${params.orgName} password.`,
    kicker: "Account Security",
    heading: params.orgName,
    bodyHtml,
    footerNote: `This security notification was sent for your account at ${params.orgName}.`,
  });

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

const COMMON_DKIM_SELECTORS = [
  "default",
  "google",
  "selector1",
  "selector2",
  "brevo1",
  "brevo2",
  "mail",
  "dkim",
  "k1",
  "s1",
  "s2",
  "zmail",
  "mg",
] as const;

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
      dkimOk: false,
      dmarcOk: false,
      mxOk: false,
      mxHosts: [],
      records: [],
      warnings: [],
      inboxScore: "low",
      checkedAt,
      error: "Enter a valid domain name such as yourorganization.org.",
    };
  }

  let spfRecords: string[] = [];
  let dmarcRecord = "";
  let mxHosts: string[] = [];
  const warnings: string[] = [];

  try {
    const txtRows = await resolvePublicTxt(domain);
    const flat = txtRows.map((parts) => parts.join(""));
    spfRecords = flat.filter((line) => /^v=spf1\b/i.test(line.trim()));
  } catch {
    spfRecords = [];
  }
  const spfRecord = spfRecords[0] ?? "";
  if (spfRecords.length > 1) {
    warnings.push("Multiple SPF (v=spf1) TXT records detected. Merge them into a single SPF record or receivers will fail SPF (PermError) and route mail to Spam.");
  }
  if (/\+all\b/i.test(spfRecord)) {
    warnings.push("Your SPF record ends with +all, which allows any server to spoof your domain. Change it to ~all or -all.");
  }
  if (provider === "brevo" && spfRecord && !/spf\.brevo\.com|sendinblue/i.test(spfRecord)) {
    warnings.push("Brevo is selected, but your SPF record does not include spf.brevo.com. Add include:spf.brevo.com to your SPF record.");
  }
  if (provider === "google" && spfRecord && !/_spf\.google\.com/i.test(spfRecord)) {
    warnings.push("Google SMTP is selected, but your SPF record does not include _spf.google.com.");
  }
  if (provider === "microsoft" && spfRecord && !/spf\.protection\.outlook\.com/i.test(spfRecord)) {
    warnings.push("Microsoft 365 is selected, but your SPF record does not include spf.protection.outlook.com.");
  }

  try {
    const dmarcRows = await resolvePublicTxt(`_dmarc.${domain}`);
    const flat = dmarcRows.map((parts) => parts.join(""));
    dmarcRecord = flat.find((line) => /^v=DMARC1\b/i.test(line.trim())) ?? "";
  } catch {
    dmarcRecord = "";
  }
  if (dmarcRecord && /\bp=none\b/i.test(dmarcRecord)) {
    warnings.push("Your DMARC policy is set to p=none (monitoring only). Moving to p=quarantine once SPF & DKIM pass improves inbox trust.");
  }

  try {
    const mxRows = await resolvePublicMx(domain);
    mxHosts = mxRows.sort((a, b) => a.priority - b.priority).map((r) => r.exchange);
  } catch {
    mxHosts = [];
  }

  // Probe real DKIM TXT records across common selectors in parallel
  let dkimSelector = "";
  let dkimObserved = "";
  const dkimProbes = await Promise.allSettled(
    COMMON_DKIM_SELECTORS.map(async (sel) => {
      const rows = await resolvePublicTxt(`${sel}._domainkey.${domain}`);
      const flat = rows.map((parts) => parts.join(""));
      const hit = flat.find((line) => /(?:^|;\s*)(?:v=DKIM1|p=[A-Za-z0-9+/=]{20,})/i.test(line));
      return hit ? { sel, value: hit } : null;
    }),
  );
  for (const probe of dkimProbes) {
    if (probe.status === "fulfilled" && probe.value) {
      dkimSelector = probe.value.sel;
      dkimObserved = probe.value.value;
      break;
    }
  }
  if (dkimObserved && /[\r\n]/.test(dkimObserved)) {
    warnings.push(`Your DKIM record at ${dkimSelector}._domainkey.${domain} contains an embedded newline inside the TXT value. Re-saving it as a clean single-line public key avoids strict DKIM parser failures.`);
  }

  const spfOk = Boolean(spfRecord) && spfRecords.length === 1 && !/\+all\b/i.test(spfRecord);
  const dkimOk = Boolean(dkimObserved);
  const dmarcOk = Boolean(dmarcRecord);
  const mxOk = mxHosts.length > 0;
  const inboxScore: "high" | "medium" | "low" =
    spfOk && dkimOk && dmarcOk && mxOk && warnings.length === 0
      ? "high"
      : spfOk && (dkimOk || dmarcOk) && mxOk
        ? "medium"
        : "low";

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
      label: dkimOk ? `DKIM (Verified · selector "${dkimSelector}")` : "DKIM (Digital signature from your mail provider)",
      host: `${dkimSelector || "default"}._domainkey.${domain}`,
      value: "Enable DKIM in your email host (cPanel Email Deliverability, Google Workspace, Microsoft 365, or Brevo) and publish the TXT/CNAME record.",
      status: dkimOk ? "found" : "missing",
      observed: dkimObserved ? `${dkimObserved.slice(0, 120)}${dkimObserved.length > 120 ? "…" : ""}` : undefined,
    },
    {
      type: "TXT",
      label: "DMARC (Protects against spoofing & improves inbox placement)",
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
  ];

  return {
    ok: true,
    domain,
    spfOk,
    dkimOk,
    dkimSelector: dkimSelector || undefined,
    dmarcOk,
    mxOk,
    mxHosts,
    records,
    warnings,
    inboxScore,
    checkedAt,
  };
}
