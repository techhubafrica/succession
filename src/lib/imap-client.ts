import net from "net";
import tls from "tls";
import type { MailEncryption } from "./mail-types";
import { assertSafeExternalHost } from "./net-guard";

if (typeof window !== "undefined") {
  throw new Error("src/lib/imap-client.ts must never be imported in browser/client code.");
}

export type ImapConfig = {
  host: string;
  port: number;
  encryption: MailEncryption;
  username: string;
  password: string;
};

export type ParsedIncomingEmail = {
  uid: string;
  fromName: string;
  fromEmail: string;
  toEmails: string;
  replyTo: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  messageId: string;
  inReplyTo: string;
  dateIso: string;
  seen: boolean;
};

function friendlyImapError(err: unknown, host: string): string {
  const raw = err instanceof Error ? err.message : String(err || "IMAP sync failed.");
  const lower = raw.toLowerCase();
  if (lower.includes("authenticationfailed") || lower.includes("invalid credentials") || lower.includes("login failed") || lower.includes("no [authenticationfailed")) {
    if (/gmail|google/i.test(host)) {
      return "Gmail IMAP login failed. Enable IMAP in Gmail settings and use your 16-character Google App Password.";
    }
    return "IMAP login was rejected by the mail server. Check your email username and password/App Password.";
  }
  if (lower.includes("enotfound") || lower.includes("getaddrinfo")) {
    return `Could not reach IMAP server "${host}". Verify the IMAP host in Email & SMTP settings (for example imap.gmail.com or mail.yourdomain.com).`;
  }
  if (lower.includes("econnrefused") || lower.includes("timed out") || lower.includes("timeout")) {
    return `Could not connect to IMAP server ${host}. Check that port 993 (SSL/TLS) is reachable and IMAP is enabled for this mailbox.`;
  }
  return raw;
}

function quoteImapString(val: string): string {
  const s = String(val);
  if (/[\r\n\0]/.test(s)) {
    throw new Error("Invalid control characters in IMAP credentials.");
  }
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function decodeRfc2047(input: string): string {
  if (!input) return "";
  return input.replace(/=\?([^?]+)\?([BQbq])\?([^?]+)\?=/g, (_match, charset, enc, text) => {
    try {
      const encoding = String(enc).toUpperCase();
      let buf: Buffer;
      if (encoding === "B") {
        buf = Buffer.from(text, "base64");
      } else {
        const replaced = String(text).replace(/_/g, " ");
        const bytes: number[] = [];
        for (let i = 0; i < replaced.length; i++) {
          if (replaced[i] === "=" && /^[0-9a-fA-F]{2}$/.test(replaced.slice(i + 1, i + 3))) {
            bytes.push(parseInt(replaced.slice(i + 1, i + 3), 16));
            i += 2;
          } else {
            bytes.push(replaced.charCodeAt(i));
          }
        }
        buf = Buffer.from(bytes);
      }
      const lower = String(charset).toLowerCase();
      if (lower.includes("iso-8859-1") || lower.includes("latin1")) {
        return buf.toString("latin1");
      }
      return buf.toString("utf8");
    } catch {
      return text;
    }
  });
}

export function decodeQuotedPrintable(input: string): string {
  const cleaned = input.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === "=" && /^[0-9a-fA-F]{2}$/.test(cleaned.slice(i + 1, i + 3))) {
      bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(cleaned.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

function decodeBody(raw: string, transferEncoding: string): string {
  const enc = transferEncoding.trim().toLowerCase();
  if (enc === "base64") {
    try {
      return Buffer.from(raw.replace(/\s+/g, ""), "base64").toString("utf8");
    } catch {
      return raw;
    }
  }
  if (enc === "quoted-printable") {
    return decodeQuotedPrintable(raw);
  }
  return raw;
}

export function parseAddressHeader(raw: string): { name: string; email: string } {
  const decoded = decodeRfc2047(String(raw || "").trim());
  const angle = decoded.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>/);
  if (angle) {
    const name = angle[1].trim().replace(/^["']|["']$/g, "");
    return { name, email: angle[2].trim().toLowerCase() };
  }
  const plain = decoded.match(/([^\s<>",;]+@[^\s<>",;]+)/);
  if (plain) {
    return { name: "", email: plain[1].trim().toLowerCase() };
  }
  return { name: decoded, email: "" };
}

function parseHeadersBlock(headerText: string): Record<string, string> {
  const lines = headerText.replace(/\r\n/g, "\n").split("\n");
  const unfolded: string[] = [];
  for (const line of lines) {
    if (/^[ \t]/.test(line) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += " " + line.trim();
    } else {
      unfolded.push(line);
    }
  }
  const headers: Record<string, string> = {};
  for (const line of unfolded) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (!(key in headers)) {
      headers[key] = val;
    }
  }
  return headers;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractMimeParts(contentType: string, transferEncoding: string, body: string): { text: string; html: string } {
  const ct = contentType || "text/plain";
  const boundaryMatch = ct.match(/boundary=(?:"([^"]+)"|([^\s;]+))/i);
  if (ct.toLowerCase().includes("multipart/") && boundaryMatch) {
    const boundary = boundaryMatch[1] || boundaryMatch[2];
    const parts = body.split(`--${boundary}`);
    let text = "";
    let html = "";
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];
      if (!part || part.trim().startsWith("--")) continue;
      const trimmed = part.replace(/^\r?\n/, "");
      const sep = trimmed.search(/\r?\n\r?\n/);
      if (sep < 0) continue;
      const partHeaders = parseHeadersBlock(trimmed.slice(0, sep));
      const partBody = trimmed.slice(sep).replace(/^\r?\n\r?\n/, "").replace(/\r?\n$/, "");
      const disp = (partHeaders["content-disposition"] || "").toLowerCase();
      if (disp.startsWith("attachment")) continue;
      const partCt = partHeaders["content-type"] || "text/plain";
      const partEnc = partHeaders["content-transfer-encoding"] || "7bit";
      const nested = extractMimeParts(partCt, partEnc, partBody);
      if (nested.text && !text) text = nested.text;
      if (nested.html && !html) html = nested.html;
    }
    return { text: text || (html ? stripHtmlTags(html) : ""), html };
  }

  const decoded = decodeBody(body, transferEncoding).trim();
  if (ct.toLowerCase().includes("text/html")) {
    return { text: stripHtmlTags(decoded), html: decoded };
  }
  return { text: decoded, html: "" };
}

export function parseRawRfc822Email(
  rawEmail: string,
  meta?: { uid?: string; internalDate?: string; seen?: boolean },
): ParsedIncomingEmail {
  const sepMatch = rawEmail.match(/\r?\n\r?\n/);
  const headerPart = sepMatch && sepMatch.index !== undefined ? rawEmail.slice(0, sepMatch.index) : rawEmail;
  const bodyPart = sepMatch && sepMatch.index !== undefined ? rawEmail.slice(sepMatch.index + sepMatch[0].length) : "";
  const headers = parseHeadersBlock(headerPart);

  const fromParsed = parseAddressHeader(headers["from"] || "");
  const replyParsed = parseAddressHeader(headers["reply-to"] || "");
  const subject = decodeRfc2047(headers["subject"] || "(No subject)").trim();
  const messageId = (headers["message-id"] || "").trim();
  const inReplyTo = (headers["in-reply-to"] || "").trim();
  const toRaw = decodeRfc2047(headers["to"] || "").trim();

  let dateIso = new Date().toISOString();
  const dateSource = headers["date"] || meta?.internalDate || "";
  if (dateSource) {
    const parsedDate = new Date(dateSource);
    if (!Number.isNaN(parsedDate.getTime())) {
      dateIso = parsedDate.toISOString();
    }
  }

  const { text, html } = extractMimeParts(
    headers["content-type"] || "text/plain",
    headers["content-transfer-encoding"] || "7bit",
    bodyPart,
  );

  return {
    uid: meta?.uid || "",
    fromName: fromParsed.name,
    fromEmail: fromParsed.email,
    toEmails: toRaw,
    replyTo: replyParsed.email || fromParsed.email,
    subject: subject || "(No subject)",
    bodyText: text.slice(0, 20_000),
    bodyHtml: html.slice(0, 40_000),
    messageId,
    inReplyTo,
    dateIso,
    seen: Boolean(meta?.seen),
  };
}

/**
 * Byte-accurate parser for an IMAP FETCH response buffer containing `{size}\r\n<raw bytes>` literals.
 */
export function parseImapFetchBuffer(buf: Buffer): Array<{
  uid: string;
  seen: boolean;
  internalDate: string;
  rawEmail: string;
}> {
  const results: Array<{ uid: string; seen: boolean; internalDate: string; rawEmail: string }> = [];
  let offset = 0;

  while (offset < buf.length) {
    const fetchIdx = buf.indexOf(" FETCH (", offset, "latin1");
    if (fetchIdx < 0) break;
    // Find literal marker `{digits}\r\n` after FETCH (
    const sliceAfterFetch = buf.subarray(fetchIdx, Math.min(buf.length, fetchIdx + 600)).toString("latin1");
    const litMatch = sliceAfterFetch.match(/\{(\d+)\}\r\n/);
    if (!litMatch || litMatch.index === undefined) {
      offset = fetchIdx + 8;
      continue;
    }
    const metaHeader = sliceAfterFetch.slice(0, litMatch.index);
    const literalSize = Number(litMatch[1]);
    const literalStart = fetchIdx + litMatch.index + litMatch[0].length;
    const literalEnd = Math.min(buf.length, literalStart + literalSize);
    const rawEmail = buf.subarray(literalStart, literalEnd).toString("utf8");

    const uidMatch = metaHeader.match(/UID\s+(\d+)/i);
    const dateMatch = metaHeader.match(/INTERNALDATE\s+"([^"]+)"/i);
    const flagsMatch = metaHeader.match(/FLAGS\s+\(([^)]*)\)/i);
    const seen = Boolean(flagsMatch && /\\Seen/i.test(flagsMatch[1]));

    results.push({
      uid: uidMatch ? uidMatch[1] : "",
      seen,
      internalDate: dateMatch ? dateMatch[1] : "",
      rawEmail,
    });
    offset = literalEnd;
  }

  return results;
}

class SimpleImapSession {
  private socket: net.Socket | tls.TLSSocket;
  private buffer: Buffer = Buffer.alloc(0);
  private tagCounter = 0;

  private constructor(socket: net.Socket | tls.TLSSocket) {
    this.socket = socket;
  }

  static async connect(cfg: ImapConfig): Promise<SimpleImapSession> {
    const hostCheck = await assertSafeExternalHost(cfg.host, "IMAP host");
    if (!hostCheck.ok) {
      throw new Error(hostCheck.error);
    }
    const host = hostCheck.host;
    const connectIp = hostCheck.resolvedIp;
    const port = Number(cfg.port) || (cfg.encryption === "ssl" ? 993 : 143);
    const useTls = cfg.encryption === "ssl";

    const socket = await new Promise<net.Socket | tls.TLSSocket>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`IMAP connection to ${host}:${port} timed out.`));
      }, 12_000);

      const onConnect = () => {
        clearTimeout(timer);
        resolve(sock);
      };
      const onError = (err: Error) => {
        clearTimeout(timer);
        reject(err);
      };

      const sock = useTls
        ? tls.connect({ host: connectIp, port, servername: host, minVersion: "TLSv1.2", rejectUnauthorized: true }, onConnect)
        : net.connect({ host: connectIp, port }, onConnect);
      sock.once("error", onError);
    });

    const session = new SimpleImapSession(socket);
    // Read initial server greeting line
    await session.readGreeting();

    if (!useTls && cfg.encryption === "tls") {
      await session.command("STARTTLS");
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          session.socket.destroy();
          reject(new Error("IMAP STARTTLS handshake timed out."));
        }, 10_000);
        const tlsSock = tls.connect(
          { socket: session.socket, servername: host, minVersion: "TLSv1.2", rejectUnauthorized: true },
          () => {
            clearTimeout(timer);
            session.socket = tlsSock;
            resolve();
          },
        );
        tlsSock.once("error", (err) => {
          clearTimeout(timer);
          session.socket.destroy();
          reject(err);
        });
      });
    }

    return session;
  }

  private readGreeting(): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("IMAP server did not send a greeting.")), 10_000);
      const onData = (chunk: Buffer) => {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        const idx = this.buffer.indexOf("\r\n");
        if (idx >= 0) {
          clearTimeout(timer);
          this.socket.off("data", onData);
          this.socket.off("error", onError);
          const line = this.buffer.subarray(0, idx).toString("utf8");
          this.buffer = this.buffer.subarray(idx + 2);
          resolve(line);
        }
      };
      const onError = (err: Error) => {
        clearTimeout(timer);
        reject(err);
      };
      this.socket.on("data", onData);
      this.socket.once("error", onError);
    });
  }

  command(cmd: string, timeoutMs = 20_000): Promise<{ ok: boolean; statusLine: string; raw: Buffer }> {
    const tag = `A${String(++this.tagCounter).padStart(3, "0")}`;
    const okMarker = Buffer.from(`\r\n${tag} `);
    const startMarker = Buffer.from(`${tag} `);

    return new Promise((resolve, reject) => {
      let acc = this.buffer;
      this.buffer = Buffer.alloc(0);

      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`IMAP command timed out (${cmd.split(" ")[0]}).`));
      }, timeoutMs);

      const cleanup = () => {
        clearTimeout(timer);
        this.socket.off("data", onData);
        this.socket.off("error", onError);
        this.socket.off("close", onClose);
      };

      const checkComplete = () => {
        let tagPos = -1;
        if (acc.subarray(0, startMarker.length).equals(startMarker)) {
          tagPos = 0;
        } else {
          const found = acc.indexOf(okMarker);
          if (found >= 0) tagPos = found + 2;
        }
        if (tagPos >= 0) {
          const lineEnd = acc.indexOf("\r\n", tagPos);
          if (lineEnd >= 0) {
            const statusLine = acc.subarray(tagPos, lineEnd).toString("utf8");
            const payload = acc.subarray(0, tagPos);
            this.buffer = acc.subarray(lineEnd + 2);
            cleanup();
            const ok = statusLine.startsWith(`${tag} OK`);
            resolve({ ok, statusLine, raw: payload });
            return true;
          }
        }
        return false;
      };

      const onData = (chunk: Buffer) => {
        acc = Buffer.concat([acc, chunk]);
        checkComplete();
      };
      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };
      const onClose = () => {
        cleanup();
        if (!checkComplete()) {
          reject(new Error("IMAP connection closed unexpectedly."));
        }
      };

      this.socket.on("data", onData);
      this.socket.once("error", onError);
      this.socket.once("close", onClose);
      this.socket.write(`${tag} ${cmd}\r\n`);
    });
  }

  async close() {
    try {
      await this.command("LOGOUT", 4000).catch(() => undefined);
    } finally {
      this.socket.destroy();
    }
  }
}

export async function verifyImapConnection(
  cfg: ImapConfig,
): Promise<{ ok: true; totalInMailbox: number; message: string } | { ok: false; error: string }> {
  if (!cfg.host.trim()) {
    return { ok: false, error: "Enter the IMAP server host (for example imap.gmail.com or mail.yourdomain.com)." };
  }
  if (!Number.isFinite(cfg.port) || cfg.port < 1 || cfg.port > 65535) {
    return { ok: false, error: "Enter a valid IMAP port (usually 993 for SSL/TLS or 143 for STARTTLS)." };
  }
  if (!cfg.username.trim() || !cfg.password) {
    return { ok: false, error: "IMAP username and password are required to test inbox receiving." };
  }

  let session: SimpleImapSession | null = null;
  try {
    session = await SimpleImapSession.connect(cfg);
    const login = await session.command(`LOGIN ${quoteImapString(cfg.username.trim())} ${quoteImapString(cfg.password)}`);
    if (!login.ok) {
      return { ok: false, error: friendlyImapError(login.statusLine, cfg.host) };
    }
    const examine = await session.command("EXAMINE INBOX");
    if (!examine.ok) {
      return { ok: false, error: friendlyImapError(examine.statusLine, cfg.host) };
    }
    const existsMatch = examine.raw.toString("latin1").match(/\*\s+(\d+)\s+EXISTS/i);
    const total = existsMatch ? Number(existsMatch[1]) : 0;
    return {
      ok: true,
      totalInMailbox: total,
      message: `IMAP receiving verified on ${cfg.host}:${cfg.port} (${total} message${total === 1 ? "" : "s"} in INBOX).`,
    };
  } catch (err) {
    return { ok: false, error: friendlyImapError(err, cfg.host) };
  } finally {
    if (session) {
      await session.close().catch(() => undefined);
    }
  }
}

export async function fetchRecentInboxMessages(
  cfg: ImapConfig,
  limit = 20,
): Promise<{ ok: true; messages: ParsedIncomingEmail[]; totalInMailbox: number } | { ok: false; error: string }> {
  if (!cfg.host.trim()) {
    return { ok: false, error: "IMAP host is not configured. Enter your IMAP server host (e.g. imap.gmail.com or mail.yourdomain.com)." };
  }
  if (!cfg.username.trim() || !cfg.password) {
    return { ok: false, error: "IMAP username and password are required to sync received emails." };
  }

  let session: SimpleImapSession | null = null;
  try {
    session = await SimpleImapSession.connect(cfg);
    const login = await session.command(`LOGIN ${quoteImapString(cfg.username.trim())} ${quoteImapString(cfg.password)}`);
    if (!login.ok) {
      return { ok: false, error: friendlyImapError(login.statusLine, cfg.host) };
    }

    const examine = await session.command("EXAMINE INBOX");
    if (!examine.ok) {
      return { ok: false, error: friendlyImapError(examine.statusLine, cfg.host) };
    }

    const existsMatch = examine.raw.toString("latin1").match(/\*\s+(\d+)\s+EXISTS/i);
    const total = existsMatch ? Number(existsMatch[1]) : 0;
    if (total <= 0) {
      return { ok: true, messages: [], totalInMailbox: 0 };
    }

    const safeLimit = Math.min(35, Math.max(1, limit));
    const start = Math.max(1, total - safeLimit + 1);
    const fetchRes = await session.command(`FETCH ${start}:${total} (UID FLAGS INTERNALDATE BODY.PEEK[])`, 30_000);
    if (!fetchRes.ok) {
      return { ok: false, error: friendlyImapError(fetchRes.statusLine, cfg.host) };
    }

    const rawEntries = parseImapFetchBuffer(fetchRes.raw);
    const parsed = rawEntries
      .map((entry) =>
        parseRawRfc822Email(entry.rawEmail, {
          uid: entry.uid,
          internalDate: entry.internalDate,
          seen: entry.seen,
        }),
      )
      .sort((a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime());

    return { ok: true, messages: parsed, totalInMailbox: total };
  } catch (err) {
    return { ok: false, error: friendlyImapError(err, cfg.host) };
  } finally {
    if (session) {
      await session.close().catch(() => undefined);
    }
  }
}
