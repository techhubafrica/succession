import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { createHash } from "crypto";
import { cache } from "react";
import { isDatabaseConfigured } from "./db";
import { syncOrgRelationships } from "./org-sync";
import { hasAnyOrgInPg, lookupUserOrgIdInPg, readSnapshotFromPg, writeSnapshotToPg } from "./pg-store";
import { PLATFORM_ADMIN_EMAIL, PLATFORM_ADMIN_PASSWORD_HASH } from "./password";
import { portalCodeFor, withPortalCodes } from "./portal";
import { createCleanSnapshot } from "./seed";
import { getSession } from "./session";
import type { AuditEntry, Snapshot } from "./types";

const bundledFile = path.join(process.cwd(), "data", "aegis.json");
const writableFile = process.env.VERCEL ? path.join("/tmp", "aegis.json") : bundledFile;
let queue: Promise<unknown> = Promise.resolve();

declare global {
  var __aegisMemSnapshot: Snapshot | undefined;
}

async function persistJson(snapshot: Snapshot) {
  globalThis.__aegisMemSnapshot = snapshot;
  try {
    await mkdir(path.dirname(writableFile), { recursive: true });
    await writeFile(writableFile, JSON.stringify(snapshot, null, 2));
  } catch {
    if (writableFile !== path.join("/tmp", "aegis.json")) {
      try {
        await writeFile(path.join("/tmp", "aegis.json"), JSON.stringify(snapshot, null, 2));
      } catch {
        /* stay in memory if filesystem is strictly read-only */
      }
    }
  }
}

function normalizeSnapshot(parsed: Snapshot): { snapshot: Snapshot; dirty: boolean } {
  let dirty = false;
  const orgName = parsed.tenant?.brand?.brandName || parsed.tenant?.name || "";
  if (Array.isArray(parsed.users)) {
    const refreshed = withPortalCodes(parsed.users, orgName, parsed.platformOrgs);
    if (refreshed.some((u, idx) => u.portalCode !== parsed.users[idx]?.portalCode)) {
      parsed.users = refreshed;
      dirty = true;
    }
  }
  const arrayFields = [
    "units", "people", "users", "leaveTypes", "holidays", "blackouts", "balances",
    "requests", "objectives", "goals", "kpis", "appraisals", "checkins", "roles",
    "competencyRatings", "developmentPlans", "appointments", "nineBox", "kudos",
    "transfers", "delegations", "pips", "assessments", "feedback360", "surveys",
    "promotions", "talentPool", "wellbeing", "ai", "notices", "audit", "leads",
    "invites", "messages", "families", "grades", "competencies", "cycles",
    "courses", "paths", "readinessLog", "platformOrgs", "tickets", "hats",
    "noticePrefs", "sessions", "announcements", "importedReports",
  ] as const;
  for (const field of arrayFields) {
    if (!Array.isArray(parsed[field])) {
      (parsed as Record<string, unknown>)[field] = [];
      dirty = true;
    }
  }
  if (!parsed.prefs || typeof parsed.prefs !== "object") {
    parsed.prefs = {};
    dirty = true;
  }
  if (!parsed.platformConfig) {
    parsed.platformConfig = {
      sessionMinutes: 480,
      retentionYears: 7,
      exportRole: "HR and auditors may export. Platform staff may not.",
      maintenanceNote: "",
    };
    dirty = true;
  }
  const platform = parsed.users.find(
    (user) =>
      user.id === "user-platform" ||
      user.username === "platform" ||
      user.username.toLowerCase() === "events@techhubafrica.org" ||
      user.username.toLowerCase() === PLATFORM_ADMIN_EMAIL,
  );
  if (platform) {
    if (!platform.platformRole) {
      platform.platformRole = "super_admin";
      dirty = true;
    }
    if (
      platform.username === "platform" ||
      platform.email === "platform@aegis.local" ||
      platform.username.toLowerCase() === "events@techhubafrica.org" ||
      platform.email.toLowerCase() === "events@techhubafrica.org"
    ) {
      platform.username = PLATFORM_ADMIN_EMAIL;
      platform.email = PLATFORM_ADMIN_EMAIL;
      platform.passwordHash = PLATFORM_ADMIN_PASSWORD_HASH;
      platform.portalCode = portalCodeFor(PLATFORM_ADMIN_EMAIL, { displayName: platform.displayName, isPlatform: true });
      dirty = true;
    }
  }
  for (const user of parsed.users) {
    if (user.mfaEnabled && !user.mfaSecret) {
      user.mfaEnabled = false;
      dirty = true;
    }
  }
  syncOrgRelationships(parsed);
  return { snapshot: parsed, dirty };
}

export async function readJsonFileIfPresent(): Promise<Snapshot | null> {
  for (const candidate of writableFile === bundledFile ? [bundledFile] : [writableFile, bundledFile]) {
    try {
      const raw = await readFile(candidate, "utf8");
      const parsed = JSON.parse(raw) as Snapshot;
      if (parsed.version === 2 && parsed.tenant && parsed.transfers) {
        return normalizeSnapshot(parsed).snapshot;
      }
    } catch {
      /* try next */
    }
  }
  return null;
}

async function ensureJson(): Promise<Snapshot> {
  if (globalThis.__aegisMemSnapshot && process.env.VERCEL) {
    return globalThis.__aegisMemSnapshot;
  }
  for (const candidate of writableFile === bundledFile ? [bundledFile] : [writableFile, bundledFile]) {
    try {
      const raw = await readFile(candidate, "utf8");
      const parsed = JSON.parse(raw) as Snapshot;
      if (parsed.version === 2 && parsed.tenant && parsed.transfers) {
        const { snapshot, dirty } = normalizeSnapshot(parsed);
        globalThis.__aegisMemSnapshot = snapshot;
        if (dirty || candidate !== writableFile) {
          await persistJson(snapshot);
        }
        return snapshot;
      }
    } catch {
      /* first run or missing file */
    }
  }
  const seed = syncOrgRelationships(createCleanSnapshot());
  await persistJson(seed);
  return seed;
}

async function resolveRequestOrgId(): Promise<string | undefined> {
  try {
    const session = await getSession();
    if (!session || session.role === "super_admin") return undefined;
    if (session.orgId) return session.orgId;
    if (isDatabaseConfigured()) {
      return await lookupUserOrgIdInPg(session.id);
    }
  } catch {
    // Outside Next.js request context (unit tests / scripts)
  }
  return undefined;
}

async function ensurePg(targetOrgId?: string): Promise<Snapshot> {
  const populated = await hasAnyOrgInPg();
  if (!populated) {
    const existingJson = await readJsonFileIfPresent();
    const initial = existingJson ?? syncOrgRelationships(createCleanSnapshot());
    await writeSnapshotToPg(initial);
    return initial;
  }
  const snap = await readSnapshotFromPg(targetOrgId);
  if (snap) {
    const { snapshot, dirty } = normalizeSnapshot(snap);
    if (dirty) await writeSnapshotToPg(snapshot, targetOrgId);
    return snapshot;
  }
  const seed = syncOrgRelationships(createCleanSnapshot());
  await writeSnapshotToPg(seed);
  return seed;
}

async function ensure(targetOrgId?: string): Promise<Snapshot> {
  if (isDatabaseConfigured()) {
    return ensurePg(targetOrgId);
  }
  return ensureJson();
}

export async function readStore(orgIdOverride?: string) {
  const targetOrgId = orgIdOverride ?? (await resolveRequestOrgId());
  return ensure(targetOrgId);
}

/**
 * Request-scoped deduplicated readStore for RSC layouts and pages where both
 * generateMetadata() and the page/layout component read the snapshot in the
 * same render pass.
 */
export const readStoreCached = cache(async (orgIdOverride?: string) => {
  return readStore(orgIdOverride);
});

export async function updateStore(mutate: (draft: Snapshot) => void, orgIdOverride?: string) {
  const targetOrgId = orgIdOverride ?? (await resolveRequestOrgId());
  const run = queue.then(async () => {
    const draft = await ensure(targetOrgId);
    mutate(draft);
    const orgName = draft.tenant?.brand?.brandName || draft.tenant?.name || "";
    if (Array.isArray(draft.users)) {
      draft.users = withPortalCodes(draft.users, orgName, draft.platformOrgs);
    }
    syncOrgRelationships(draft);
    if (isDatabaseConfigured()) {
      await writeSnapshotToPg(draft, targetOrgId);
    } else {
      await persistJson(draft);
    }
    return draft;
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function appendAudit(snapshot: Snapshot, entry: Omit<AuditEntry, "hash" | "prevHash" | "id" | "at"> & { id?: string }) {
  const prev = snapshot.audit.at(-1)?.hash ?? "GENESIS";
  const body = {
    id: entry.id ?? `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    actor: entry.actor,
    action: entry.action,
    entity: entry.entity,
    before: entry.before,
    after: entry.after,
  };
  const hash = createHash("sha256").update(prev + JSON.stringify(body)).digest("hex");
  snapshot.audit.push({ ...body, prevHash: prev, hash });
}

export function rechainAudit(snapshot: Snapshot) {
  let prev = "GENESIS";
  snapshot.audit = snapshot.audit.map((entry) => {
    const body = {
      id: entry.id,
      at: entry.at,
      actor: entry.actor,
      action: entry.action,
      entity: entry.entity,
      before: entry.before,
      after: entry.after,
    };
    const hash = createHash("sha256").update(prev + JSON.stringify(body)).digest("hex");
    const next = { ...body, prevHash: prev, hash };
    prev = hash;
    return next;
  });
}

export async function resetStore() {
  const seed = syncOrgRelationships(createCleanSnapshot());
  if (isDatabaseConfigured()) {
    await writeSnapshotToPg(seed);
  } else {
    await persistJson(seed);
  }
  return seed;
}
