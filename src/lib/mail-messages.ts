import fs from "fs/promises";
import path from "path";
import { getPool, isDatabaseConfigured } from "./db";
import { ensurePgReady } from "./pg-store";
import type { MailCounts, MailDirection, MailMessageRecord } from "./mail-types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/mail-messages.ts must never be imported in browser/client code.");
}

const JSON_FILE = path.join(process.cwd(), "data", "mail-messages.json");

function normalizeRow(row: Record<string, unknown>): MailMessageRecord {
  const direction: MailDirection = String(row.direction) === "received" ? "received" : "sent";
  const rawStatus = String(row.status ?? (direction === "sent" ? "sent" : "unread"));
  const status =
    rawStatus === "failed" || rawStatus === "received" || rawStatus === "unread" || rawStatus === "read"
      ? rawStatus
      : "sent";

  return {
    id: String(row.id),
    scopeKey: String(row.scope_key ?? row.scopeKey ?? ""),
    direction,
    status,
    fromName: String(row.from_name ?? row.fromName ?? ""),
    fromEmail: String(row.from_email ?? row.fromEmail ?? ""),
    toEmails: String(row.to_emails ?? row.toEmails ?? ""),
    replyTo: String(row.reply_to ?? row.replyTo ?? ""),
    subject: String(row.subject ?? ""),
    bodyText: String(row.body_text ?? row.bodyText ?? ""),
    bodyHtml: String(row.body_html ?? row.bodyHtml ?? ""),
    messageId: String(row.message_id ?? row.messageId ?? ""),
    inReplyTo: String(row.in_reply_to ?? row.inReplyTo ?? ""),
    providerUid: String(row.provider_uid ?? row.providerUid ?? ""),
    deliveryMode: String(row.delivery_mode ?? row.deliveryMode ?? ""),
    errorMessage: row.error_message ? String(row.error_message) : row.errorMessage ? String(row.errorMessage) : undefined,
    readAt: row.read_at ? String(row.read_at) : row.readAt ? String(row.readAt) : undefined,
    sentBy: String(row.sent_by ?? row.sentBy ?? ""),
    createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
  };
}

async function readJsonList(): Promise<MailMessageRecord[]> {
  try {
    const raw = await fs.readFile(JSON_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((row) => normalizeRow(row)) : [];
  } catch {
    return [];
  }
}

async function writeJsonList(items: MailMessageRecord[]): Promise<void> {
  await fs.mkdir(path.dirname(JSON_FILE), { recursive: true });
  const temp = `${JSON_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(items.slice(0, 1000), null, 2), "utf8");
  await fs.rename(temp, JSON_FILE);
}

export async function recordMailMessage(msg: MailMessageRecord): Promise<{ inserted: boolean; record: MailMessageRecord }> {
  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const pool = getPool();

      // Deduplicate received emails by messageId or providerUid
      if (msg.direction === "received") {
        if (msg.messageId) {
          const dup = await pool.query<{ id: string }>(
            `SELECT id FROM mail_messages WHERE scope_key = $1 AND direction = 'received' AND message_id = $2 LIMIT 1`,
            [msg.scopeKey, msg.messageId],
          );
          if (dup.rows[0]) return { inserted: false, record: msg };
        } else if (msg.providerUid) {
          const dup = await pool.query<{ id: string }>(
            `SELECT id FROM mail_messages WHERE scope_key = $1 AND direction = 'received' AND provider_uid = $2 LIMIT 1`,
            [msg.scopeKey, msg.providerUid],
          );
          if (dup.rows[0]) return { inserted: false, record: msg };
        }
      }

      await pool.query(
        `
        INSERT INTO mail_messages (
          id, scope_key, direction, status, from_name, from_email, to_emails,
          reply_to, subject, body_text, body_html, message_id, in_reply_to,
          provider_uid, delivery_mode, error_message, read_at, sent_by, created_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12, $13,
          $14, $15, $16, $17, $18, $19
        )
        ON CONFLICT (id) DO NOTHING
        `,
        [
          msg.id,
          msg.scopeKey,
          msg.direction,
          msg.status,
          msg.fromName,
          msg.fromEmail,
          msg.toEmails,
          msg.replyTo,
          msg.subject,
          msg.bodyText,
          msg.bodyHtml,
          msg.messageId,
          msg.inReplyTo,
          msg.providerUid,
          msg.deliveryMode,
          msg.errorMessage ?? null,
          msg.readAt ?? null,
          msg.sentBy,
          msg.createdAt,
        ],
      );
      return { inserted: true, record: msg };
    } catch (error) {
      console.warn("[aegis-mail-messages] PG write fallback to JSON:", error instanceof Error ? error.message : error);
    }
  }

  const list = await readJsonList();
  if (msg.direction === "received") {
    const exists = list.some(
      (item) =>
        item.scopeKey === msg.scopeKey &&
        item.direction === "received" &&
        ((msg.messageId && item.messageId === msg.messageId) || (msg.providerUid && item.providerUid === msg.providerUid)),
    );
    if (exists) return { inserted: false, record: msg };
  }
  list.unshift(msg);
  await writeJsonList(list);
  return { inserted: true, record: msg };
}

export async function listMailMessages(
  scopeKey: string,
  options?: { direction?: MailDirection | "all"; search?: string; limit?: number },
): Promise<MailMessageRecord[]> {
  const limit = Math.min(200, Math.max(1, options?.limit ?? 80));
  const search = (options?.search ?? "").trim().toLowerCase();
  const direction = options?.direction && options.direction !== "all" ? options.direction : undefined;

  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const params: unknown[] = [scopeKey];
      let where = `scope_key = $1`;
      if (direction) {
        params.push(direction);
        where += ` AND direction = $${params.length}`;
      }
      if (search) {
        params.push(`%${search}%`);
        const p = `$${params.length}`;
        where += ` AND (LOWER(subject) LIKE ${p} OR LOWER(from_email) LIKE ${p} OR LOWER(to_emails) LIKE ${p} OR LOWER(body_text) LIKE ${p})`;
      }
      params.push(limit);
      const res = await getPool().query<Record<string, unknown>>(
        `SELECT * FROM mail_messages WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
        params,
      );
      return res.rows.map(normalizeRow);
    } catch (error) {
      console.warn("[aegis-mail-messages] PG read fallback to JSON:", error instanceof Error ? error.message : error);
    }
  }

  const list = await readJsonList();
  return list
    .filter((item) => {
      if (item.scopeKey !== scopeKey) return false;
      if (direction && item.direction !== direction) return false;
      if (search) {
        const hay = `${item.subject} ${item.fromEmail} ${item.fromName} ${item.toEmails} ${item.bodyText}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}

export async function getMailCounts(scopeKey: string): Promise<MailCounts> {
  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const res = await getPool().query<{ sent: string; received: string; unread: string }>(
        `
        SELECT
          COUNT(*) FILTER (WHERE direction = 'sent')::text AS sent,
          COUNT(*) FILTER (WHERE direction = 'received')::text AS received,
          COUNT(*) FILTER (WHERE direction = 'received' AND read_at IS NULL AND status = 'unread')::text AS unread
        FROM mail_messages
        WHERE scope_key = $1
        `,
        [scopeKey],
      );
      const row = res.rows[0];
      return {
        sent: Number(row?.sent ?? 0),
        received: Number(row?.received ?? 0),
        unread: Number(row?.unread ?? 0),
      };
    } catch (error) {
      console.warn("[aegis-mail-messages] PG count fallback to JSON:", error instanceof Error ? error.message : error);
    }
  }

  const list = (await readJsonList()).filter((item) => item.scopeKey === scopeKey);
  return {
    sent: list.filter((i) => i.direction === "sent").length,
    received: list.filter((i) => i.direction === "received").length,
    unread: list.filter((i) => i.direction === "received" && !i.readAt && i.status === "unread").length,
  };
}

export async function markMailMessageRead(scopeKey: string, id: string): Promise<void> {
  const now = new Date().toISOString();
  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      await getPool().query(
        `UPDATE mail_messages SET status = 'read', read_at = COALESCE(read_at, $3) WHERE scope_key = $1 AND id = $2 AND direction = 'received'`,
        [scopeKey, id, now],
      );
      return;
    } catch {
      // fallback
    }
  }
  const list = await readJsonList();
  for (const item of list) {
    if (item.scopeKey === scopeKey && item.id === id && item.direction === "received") {
      item.status = "read";
      item.readAt = item.readAt ?? now;
    }
  }
  await writeJsonList(list);
}

export async function deleteMailMessage(scopeKey: string, id: string): Promise<void> {
  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      await getPool().query(`DELETE FROM mail_messages WHERE scope_key = $1 AND id = $2`, [scopeKey, id]);
      return;
    } catch {
      // fallback
    }
  }
  const list = await readJsonList();
  await writeJsonList(list.filter((item) => !(item.scopeKey === scopeKey && item.id === id)));
}
