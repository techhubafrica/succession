import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import fs from "fs/promises";
import path from "path";
import { getPool, isDatabaseConfigured } from "./db";
import { ensurePgReady } from "./pg-store";
import {
  detectSmtpProvider,
  toPublicMailConfig,
  type MailDeliveryMode,
  type MailEncryption,
  type MailProviderId,
  type MailScope,
  type PublicMailConfig,
  type StoredMailConfig,
} from "./mail-types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/mail-store.ts must never be imported in browser/client code.");
}

const JSON_FILE = path.join(process.cwd(), "data", "mail-configs.json");
const ENC_PREFIX = "enc:v1:";

function deriveCipherKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

function mailCipherKey(): Buffer {
  const primary =
    process.env.AEGIS_ENCRYPTION_KEY?.trim() ||
    process.env.AEGIS_MAIL_SECRET?.trim() ||
    process.env.AEGIS_SESSION_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim();
  if (primary) return deriveCipherKey(primary);
  if (process.env.NODE_ENV === "production") {
    throw new Error("AEGIS_ENCRYPTION_KEY or AEGIS_SESSION_SECRET must be set in production.");
  }
  return deriveCipherKey("aegis-mail-config-local-key-v1");
}

function fallbackCipherKeys(): Buffer[] {
  const candidates = [
    process.env.AEGIS_ENCRYPTION_KEY?.trim(),
    process.env.AEGIS_MAIL_SECRET?.trim(),
    process.env.AEGIS_SESSION_SECRET?.trim(),
    process.env.SESSION_SECRET?.trim(),
    process.env.DATABASE_URL?.trim(),
    "aegis-mail-config-local-key-v1",
  ].filter((v): v is string => Boolean(v));
  const unique = Array.from(new Set(candidates));
  return unique.map(deriveCipherKey);
}

export function sealMailSecret(plain: string): string {
  if (!plain) return "";
  if (plain.startsWith(ENC_PREFIX)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", mailCipherKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function unsealMailSecret(stored: string): string {
  if (!stored) return "";
  if (!stored.startsWith(ENC_PREFIX)) return stored;
  const parts = stored.slice(ENC_PREFIX.length).split(":");
  if (parts.length !== 3) return "";
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const data = Buffer.from(dataB64, "base64");
  for (const key of fallbackCipherKeys()) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
      return decrypted.toString("utf8");
    } catch {
      // try legacy key candidate for seamless rotation
    }
  }
  return "";
}

export function defaultMailConfig(
  scopeKey: string,
  scope: MailScope,
  defaults?: { senderName?: string; contactEmail?: string },
): StoredMailConfig {
  const contact = defaults?.contactEmail?.trim() || "";
  return {
    scopeKey,
    deliveryMode: scope === "platform" ? "platform" : "own",
    senderName: defaults?.senderName?.trim() || (scope === "platform" ? "Aegis Platform" : "Institution Workspace"),
    fromEmail: contact,
    replyToEmail: contact,
    noreplyEmail: "",
    receiveEmail: contact,
    provider: "webmail",
    smtpHost: "",
    smtpPort: 587,
    smtpEncryption: "tls",
    smtpUsername: "",
    smtpPassword: "",
    imapHost: "",
    imapPort: 993,
    imapEncryption: "ssl",
    imapUsername: "",
    imapPassword: "",
    allowSharedRelay: false,
    enabled: true,
    autoSendInvites: true,
    updatedAt: new Date().toISOString(),
    updatedBy: "",
  };
}

function normalizeRow(row: Record<string, unknown>, scopeKey: string, scope: MailScope): StoredMailConfig {
  const rawMode = String(row.delivery_mode ?? row.deliveryMode ?? (scope === "platform" ? "platform" : "shared"));
  const deliveryMode: MailDeliveryMode =
    scope === "platform" ? "platform" : rawMode === "own" ? "own" : "shared";
  const rawEnc = String(row.smtp_encryption ?? row.smtpEncryption ?? "tls");
  const smtpEncryption: MailEncryption = rawEnc === "ssl" || rawEnc === "none" ? rawEnc : "tls";
  const rawImapEnc = String(row.imap_encryption ?? row.imapEncryption ?? "ssl");
  const imapEncryption: MailEncryption = rawImapEnc === "tls" || rawImapEnc === "none" ? rawImapEnc : "ssl";
  const host = String(row.smtp_host ?? row.smtpHost ?? "");
  const rawProvider = String(row.provider ?? "") as MailProviderId;
  const provider: MailProviderId = ["webmail", "google", "microsoft", "brevo", "mailgun", "zoho"].includes(rawProvider)
    ? rawProvider
    : detectSmtpProvider(host);
  const rawPass = String(row.smtp_password ?? row.smtpPassword ?? "");
  const rawImapPass = String(row.imap_password ?? row.imapPassword ?? "");
  const port = Number(row.smtp_port ?? row.smtpPort ?? 587);
  const imapPort = Number(row.imap_port ?? row.imapPort ?? 993);

  return {
    scopeKey,
    deliveryMode,
    senderName: String(row.sender_name ?? row.senderName ?? ""),
    fromEmail: String(row.from_email ?? row.fromEmail ?? ""),
    replyToEmail: String(row.reply_to_email ?? row.replyToEmail ?? ""),
    noreplyEmail: String(row.noreply_email ?? row.noreplyEmail ?? ""),
    receiveEmail: String(row.receive_email ?? row.receiveEmail ?? ""),
    provider,
    smtpHost: host,
    smtpPort: Number.isFinite(port) && port > 0 && port <= 65535 ? port : 587,
    smtpEncryption,
    smtpUsername: String(row.smtp_username ?? row.smtpUsername ?? ""),
    smtpPassword: unsealMailSecret(rawPass),
    imapHost: String(row.imap_host ?? row.imapHost ?? ""),
    imapPort: Number.isFinite(imapPort) && imapPort > 0 && imapPort <= 65535 ? imapPort : 993,
    imapEncryption,
    imapUsername: String(row.imap_username ?? row.imapUsername ?? ""),
    imapPassword: unsealMailSecret(rawImapPass),
    lastSyncAt: row.last_sync_at ? String(row.last_sync_at) : row.lastSyncAt ? String(row.lastSyncAt) : undefined,
    lastSyncError: row.last_sync_error ? String(row.last_sync_error) : row.lastSyncError ? String(row.lastSyncError) : undefined,
    allowSharedRelay: row.allow_shared_relay !== undefined ? Boolean(row.allow_shared_relay) : row.allowSharedRelay !== false,
    enabled: row.enabled !== undefined ? Boolean(row.enabled) : true,
    autoSendInvites: row.auto_send_invites !== undefined ? Boolean(row.auto_send_invites) : row.autoSendInvites !== false,
    verifiedAt: row.verified_at ? String(row.verified_at) : row.verifiedAt ? String(row.verifiedAt) : undefined,
    lastError: row.last_error ? String(row.last_error) : row.lastError ? String(row.lastError) : undefined,
    updatedAt: String(row.updated_at ?? row.updatedAt ?? new Date().toISOString()),
    updatedBy: String(row.updated_by ?? row.updatedBy ?? ""),
  };
}

async function readJsonMap(): Promise<Record<string, Record<string, unknown>>> {
  try {
    const raw = await fs.readFile(JSON_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeJsonMap(map: Record<string, Record<string, unknown>>): Promise<void> {
  await fs.mkdir(path.dirname(JSON_FILE), { recursive: true });
  const temp = `${JSON_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(map, null, 2), "utf8");
  await fs.rename(temp, JSON_FILE);
}

export async function readMailConfig(
  scopeKey: string,
  scope: MailScope,
  defaults?: { senderName?: string; contactEmail?: string },
): Promise<StoredMailConfig> {
  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const res = await getPool().query<Record<string, unknown>>(
        `SELECT * FROM mail_configs WHERE scope_key = $1 LIMIT 1`,
        [scopeKey],
      );
      if (res.rows[0]) {
        return normalizeRow(res.rows[0], scopeKey, scope);
      }
      return defaultMailConfig(scopeKey, scope, defaults);
    } catch (error) {
      console.warn("[aegis-mail] PostgreSQL read fallback to JSON:", error instanceof Error ? error.message : error);
    }
  }

  const map = await readJsonMap();
  if (map[scopeKey]) {
    return normalizeRow(map[scopeKey], scopeKey, scope);
  }
  return defaultMailConfig(scopeKey, scope, defaults);
}

export async function writeMailConfig(config: StoredMailConfig): Promise<StoredMailConfig> {
  const sealedPassword = sealMailSecret(config.smtpPassword);
  const sealedImapPassword = sealMailSecret(config.imapPassword);
  const now = new Date().toISOString();
  const next: StoredMailConfig = { ...config, updatedAt: now };

  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      await getPool().query(
        `
        INSERT INTO mail_configs (
          scope_key, delivery_mode, sender_name, from_email, reply_to_email,
          noreply_email, receive_email, provider, smtp_host, smtp_port,
          smtp_encryption, smtp_username, smtp_password,
          imap_host, imap_port, imap_encryption, imap_username, imap_password,
          last_sync_at, last_sync_error,
          allow_shared_relay, enabled, auto_send_invites, verified_at, last_error,
          updated_at, updated_by
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $10,
          $11, $12, $13,
          $14, $15, $16, $17, $18,
          $19, $20,
          $21, $22, $23, $24, $25,
          $26, $27
        )
        ON CONFLICT (scope_key) DO UPDATE SET
          delivery_mode = EXCLUDED.delivery_mode,
          sender_name = EXCLUDED.sender_name,
          from_email = EXCLUDED.from_email,
          reply_to_email = EXCLUDED.reply_to_email,
          noreply_email = EXCLUDED.noreply_email,
          receive_email = EXCLUDED.receive_email,
          provider = EXCLUDED.provider,
          smtp_host = EXCLUDED.smtp_host,
          smtp_port = EXCLUDED.smtp_port,
          smtp_encryption = EXCLUDED.smtp_encryption,
          smtp_username = EXCLUDED.smtp_username,
          smtp_password = EXCLUDED.smtp_password,
          imap_host = EXCLUDED.imap_host,
          imap_port = EXCLUDED.imap_port,
          imap_encryption = EXCLUDED.imap_encryption,
          imap_username = EXCLUDED.imap_username,
          imap_password = EXCLUDED.imap_password,
          last_sync_at = EXCLUDED.last_sync_at,
          last_sync_error = EXCLUDED.last_sync_error,
          allow_shared_relay = EXCLUDED.allow_shared_relay,
          enabled = EXCLUDED.enabled,
          auto_send_invites = EXCLUDED.auto_send_invites,
          verified_at = EXCLUDED.verified_at,
          last_error = EXCLUDED.last_error,
          updated_at = EXCLUDED.updated_at,
          updated_by = EXCLUDED.updated_by
        `,
        [
          next.scopeKey,
          next.deliveryMode,
          next.senderName,
          next.fromEmail,
          next.replyToEmail,
          next.noreplyEmail,
          next.receiveEmail,
          next.provider,
          next.smtpHost,
          next.smtpPort,
          next.smtpEncryption,
          next.smtpUsername,
          sealedPassword,
          next.imapHost,
          next.imapPort,
          next.imapEncryption,
          next.imapUsername,
          sealedImapPassword,
          next.lastSyncAt ?? null,
          next.lastSyncError ?? null,
          next.allowSharedRelay,
          next.enabled,
          next.autoSendInvites,
          next.verifiedAt ?? null,
          next.lastError ?? null,
          next.updatedAt,
          next.updatedBy,
        ],
      );
      return next;
    } catch (error) {
      console.warn("[aegis-mail] PostgreSQL write fallback to JSON:", error instanceof Error ? error.message : error);
    }
  }

  const map = await readJsonMap();
  map[next.scopeKey] = {
    ...next,
    smtpPassword: sealedPassword,
    imapPassword: sealedImapPassword,
  };
  await writeJsonMap(map);
  return next;
}

export function institutionMailScopeKey(orgId: string): string {
  const clean = String(orgId || "").trim();
  if (!clean || clean === "platform") return "inst:default";
  return clean.startsWith("inst:") ? clean : `inst:${clean}`;
}

export async function getPublicMailConfig(
  scopeKey: string,
  scope: MailScope,
  defaults?: { senderName?: string; contactEmail?: string },
): Promise<PublicMailConfig> {
  const cfg = await readMailConfig(scopeKey, scope, defaults);
  // Strict isolation: Platform Admin mail config is exclusively for platform & public pages and never affects institutions
  return toPublicMailConfig(cfg, scope, scope === "platform" ? cfg : null);
}
