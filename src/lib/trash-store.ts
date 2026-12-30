import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { getPool, isDatabaseConfigured } from "./db";
import type { PlatformTrashItem } from "./types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/trash-store.ts must never be imported in browser/client code.");
}

const RETENTION_DAYS = 30;
const TRASH_FILE = process.env.VERCEL
  ? path.join("/tmp", "platform-trash-bin.json")
  : path.join(process.cwd(), "data", "platform-trash-bin.json");

export type StoredTrashRecord = PlatformTrashItem & {
  payload: Record<string, unknown>;
};

async function ensureTrashTable() {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS platform_trash_bin (
      id TEXT PRIMARY KEY,
      item_type TEXT NOT NULL,
      item_id TEXT NOT NULL,
      org_id TEXT,
      org_name TEXT,
      title TEXT NOT NULL,
      summary TEXT,
      deleted_by TEXT NOT NULL,
      deleted_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb
    )
  `);
}

async function readJsonTrash(): Promise<StoredTrashRecord[]> {
  try {
    const raw = await readFile(TRASH_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredTrashRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeJsonTrash(items: StoredTrashRecord[]) {
  try {
    await mkdir(path.dirname(TRASH_FILE), { recursive: true });
    await writeFile(TRASH_FILE, JSON.stringify(items, null, 2), "utf8");
  } catch {
    // ignore read-only fs
  }
}

export async function archiveToTrashBin(input: {
  itemType: PlatformTrashItem["itemType"];
  itemId: string;
  orgId?: string;
  orgName?: string;
  title: string;
  summary?: string;
  deletedBy: string;
  payload: Record<string, unknown>;
}): Promise<PlatformTrashItem> {
  const now = new Date();
  const deletedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const id = `trash-${Date.now()}-${randomBytes(3).toString("hex")}`;

  const record: StoredTrashRecord = {
    id,
    itemType: input.itemType,
    itemId: input.itemId,
    orgId: input.orgId,
    orgName: input.orgName,
    title: input.title,
    summary: input.summary,
    deletedBy: input.deletedBy,
    deletedAt,
    expiresAt,
    payload: input.payload,
  };

  if (isDatabaseConfigured()) {
    try {
      await ensureTrashTable();
      await getPool().query(
        `INSERT INTO platform_trash_bin (
          id, item_type, item_id, org_id, org_name, title, summary, deleted_by, deleted_at, expires_at, payload
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
        [
          record.id,
          record.itemType,
          record.itemId,
          record.orgId ?? null,
          record.orgName ?? null,
          record.title,
          record.summary ?? null,
          record.deletedBy,
          record.deletedAt,
          record.expiresAt,
          JSON.stringify(record.payload ?? {}),
        ],
      );
      return {
        id: record.id,
        itemType: record.itemType,
        itemId: record.itemId,
        orgId: record.orgId,
        orgName: record.orgName,
        title: record.title,
        summary: record.summary,
        deletedBy: record.deletedBy,
        deletedAt: record.deletedAt,
        expiresAt: record.expiresAt,
      };
    } catch {
      // fallback to JSON
    }
  }

  const list = await readJsonTrash();
  list.unshift(record);
  await writeJsonTrash(list);
  const { payload: _omit, ...meta } = record;
  void _omit;
  return meta;
}

export async function listTrashBinItems(): Promise<PlatformTrashItem[]> {
  const nowIso = new Date().toISOString();
  if (isDatabaseConfigured()) {
    try {
      await ensureTrashTable();
      // Auto-purge items past 30-day expiry
      await getPool().query(`DELETE FROM platform_trash_bin WHERE expires_at < $1`, [nowIso]);
      const res = await getPool().query<Record<string, unknown>>(
        `SELECT id, item_type, item_id, org_id, org_name, title, summary, deleted_by, deleted_at, expires_at
         FROM platform_trash_bin
         ORDER BY deleted_at DESC`,
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        itemType: (r.item_type === "organization" || r.item_type === "person" ? r.item_type : "record") as PlatformTrashItem["itemType"],
        itemId: String(r.item_id),
        orgId: r.org_id ? String(r.org_id) : undefined,
        orgName: r.org_name ? String(r.org_name) : undefined,
        title: String(r.title),
        summary: r.summary ? String(r.summary) : undefined,
        deletedBy: String(r.deleted_by),
        deletedAt: String(r.deleted_at),
        expiresAt: String(r.expires_at),
      }));
    } catch {
      // fallback to JSON
    }
  }

  const all = await readJsonTrash();
  const valid = all.filter((item) => item.expiresAt >= nowIso);
  if (valid.length !== all.length) await writeJsonTrash(valid);
  return valid.map(({ payload: _omit, ...meta }) => {
    void _omit;
    return meta;
  });
}

export async function getTrashBinItem(trashId: string): Promise<StoredTrashRecord | null> {
  if (isDatabaseConfigured()) {
    try {
      await ensureTrashTable();
      const res = await getPool().query<Record<string, unknown>>(
        `SELECT * FROM platform_trash_bin WHERE id = $1 LIMIT 1`,
        [trashId],
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        itemType: (r.item_type === "organization" || r.item_type === "person" ? r.item_type : "record") as PlatformTrashItem["itemType"],
        itemId: String(r.item_id),
        orgId: r.org_id ? String(r.org_id) : undefined,
        orgName: r.org_name ? String(r.org_name) : undefined,
        title: String(r.title),
        summary: r.summary ? String(r.summary) : undefined,
        deletedBy: String(r.deleted_by),
        deletedAt: String(r.deleted_at),
        expiresAt: String(r.expires_at),
        payload: (r.payload && typeof r.payload === "object" ? r.payload : {}) as Record<string, unknown>,
      };
    } catch {
      // fallback
    }
  }

  const all = await readJsonTrash();
  return all.find((item) => item.id === trashId) ?? null;
}

export async function deleteTrashBinItem(trashId: string): Promise<boolean> {
  if (isDatabaseConfigured()) {
    try {
      await ensureTrashTable();
      const res = await getPool().query(`DELETE FROM platform_trash_bin WHERE id = $1`, [trashId]);
      return (res.rowCount ?? 0) > 0;
    } catch {
      // fallback
    }
  }

  const all = await readJsonTrash();
  const next = all.filter((item) => item.id !== trashId);
  if (next.length === all.length) return false;
  await writeJsonTrash(next);
  return true;
}

export async function purgeOrganizationFromPg(orgId: string): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tables = [
      "imported_reports",
      "assigned_tasks",
      "readiness_log",
      "career_paths",
      "training_courses",
      "succession_cycles",
      "competencies",
      "job_grades",
      "job_families",
      "direct_messages",
      "invites",
      "audit_entries",
      "ai_items",
      "wellbeing_notes",
      "talent_pool",
      "promotions",
      "surveys",
      "feedback_360",
      "assessments",
      "pips",
      "delegations",
      "transfer_tasks",
      "kudos",
      "nine_box",
      "appointments",
      "development_plans",
      "competency_ratings",
      "critical_roles",
      "checkins",
      "appraisals",
      "kpis",
      "goals",
      "objectives",
      "leave_requests",
      "leave_balances",
      "blackouts",
      "holidays",
      "leave_types",
      "support_tickets",
      "people",
      "org_units",
    ];
    for (const tbl of tables) {
      await client.query(`DELETE FROM ${tbl} WHERE organization_id = $1`, [orgId]).catch(() => null);
    }
    await client.query(`DELETE FROM users WHERE organization_id = $1 AND platform_role IS NULL`, [orgId]).catch(() => null);
    await client.query(`DELETE FROM organizations WHERE id = $1 AND is_primary_workspace = FALSE`, [orgId]).catch(() => null);
    await client.query("COMMIT");
  } catch {
    await client.query("ROLLBACK").catch(() => null);
  } finally {
    client.release();
  }
}
