import { createHash, randomBytes } from "crypto";
import fs from "fs/promises";
import path from "path";
import { getPool, isDatabaseConfigured } from "./db";
import { ensurePgReady } from "./pg-store";

if (typeof window !== "undefined") {
  throw new Error("src/lib/password-reset-store.ts must never be imported in browser/client code.");
}

const JSON_FILE = path.join(process.cwd(), "data", "password-resets.json");

export type PasswordResetRecord = {
  tokenHash: string;
  userId: string;
  email: string;
  returnTo: string;
  expiresAt: string;
  usedAt?: string;
  createdAt: string;
};

export function hashResetToken(rawToken: string): string {
  return createHash("sha256").update(String(rawToken || "").trim()).digest("hex");
}

async function readJsonRecords(): Promise<PasswordResetRecord[]> {
  try {
    const raw = await fs.readFile(JSON_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeJsonRecords(rows: PasswordResetRecord[]): Promise<void> {
  await fs.mkdir(path.dirname(JSON_FILE), { recursive: true });
  const temp = `${JSON_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(rows.slice(0, 500), null, 2), "utf8");
  await fs.rename(temp, JSON_FILE);
}

export async function createPasswordResetToken(params: {
  userId: string;
  email: string;
  returnTo?: string;
  ttlMinutes?: number;
}): Promise<{ rawToken: string; expiresAt: string }> {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(rawToken);
  const now = new Date();
  const ttl = Math.max(5, Math.min(120, params.ttlMinutes ?? 30));
  const expiresAt = new Date(now.getTime() + ttl * 60_000).toISOString();
  const createdAt = now.toISOString();
  const returnTo = params.returnTo && /^\/(admin|login|portal\/[a-zA-Z0-9_-]+)$/.test(params.returnTo)
    ? params.returnTo
    : "/login";

  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const pool = getPool();
      // Invalidate any previous unused reset links for this user
      await pool.query(
        `UPDATE password_resets SET used_at = $2 WHERE user_id = $1 AND used_at IS NULL`,
        [params.userId, createdAt],
      );
      await pool.query(
        `
        INSERT INTO password_resets (token_hash, user_id, email, return_to, expires_at, used_at, created_at)
        VALUES ($1, $2, $3, $4, $5, NULL, $6)
        `,
        [tokenHash, params.userId, params.email.toLowerCase(), returnTo, expiresAt, createdAt],
      );
      return { rawToken, expiresAt };
    } catch (error) {
      console.warn("[aegis-reset] PG write fallback to JSON:", error instanceof Error ? error.message : error);
    }
  }

  const list = await readJsonRecords();
  for (const row of list) {
    if (row.userId === params.userId && !row.usedAt) row.usedAt = createdAt;
  }
  list.unshift({
    tokenHash,
    userId: params.userId,
    email: params.email.toLowerCase(),
    returnTo,
    expiresAt,
    createdAt,
  });
  await writeJsonRecords(list);
  return { rawToken, expiresAt };
}

export async function findValidPasswordReset(
  rawToken: string,
): Promise<{ valid: true; record: PasswordResetRecord } | { valid: false; reason: string }> {
  const trimmed = String(rawToken || "").trim();
  if (trimmed.length < 20) {
    return { valid: false, reason: "This password reset link is invalid." };
  }
  const tokenHash = hashResetToken(trimmed);
  let record: PasswordResetRecord | null = null;

  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const res = await getPool().query<Record<string, unknown>>(
        `SELECT * FROM password_resets WHERE token_hash = $1 LIMIT 1`,
        [tokenHash],
      );
      if (res.rows[0]) {
        const r = res.rows[0];
        record = {
          tokenHash: String(r.token_hash),
          userId: String(r.user_id),
          email: String(r.email),
          returnTo: String(r.return_to || "/login"),
          expiresAt: String(r.expires_at),
          usedAt: r.used_at ? String(r.used_at) : undefined,
          createdAt: String(r.created_at),
        };
      }
    } catch (error) {
      console.warn("[aegis-reset] PG read fallback to JSON:", error instanceof Error ? error.message : error);
    }
  }

  if (!record) {
    const list = await readJsonRecords();
    record = list.find((item) => item.tokenHash === tokenHash) ?? null;
  }

  if (!record) {
    return { valid: false, reason: "This password reset link is invalid or no longer exists." };
  }
  if (record.usedAt) {
    return { valid: false, reason: "This password reset link has already been used. Request a new one if needed." };
  }
  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    return { valid: false, reason: "This password reset link has expired. Please request a new reset link." };
  }
  return { valid: true, record };
}

export async function consumePasswordReset(rawToken: string, userId: string): Promise<void> {
  const tokenHash = hashResetToken(rawToken);
  const now = new Date().toISOString();

  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      const res = await getPool().query(
        `UPDATE password_resets SET used_at = $3 WHERE token_hash = $1 OR (user_id = $2 AND used_at IS NULL)`,
        [tokenHash, userId, now],
      );
      if ((res.rowCount ?? 0) > 0) return;
    } catch {
      // fallback
    }
  }

  const list = await readJsonRecords();
  for (const row of list) {
    if (row.tokenHash === tokenHash || (row.userId === userId && !row.usedAt)) {
      row.usedAt = now;
    }
  }
  await writeJsonRecords(list);
}
