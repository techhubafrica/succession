import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { createHash } from "crypto";
import { isDatabaseConfigured } from "./db";
import { syncOrgRelationships } from "./org-sync";
import { hasAnyOrgInPg, readSnapshotFromPg, writeSnapshotToPg } from "./pg-store";
import { withPortalCodes } from "./portal";
import { createSeed } from "./seed";
import { attachSuite } from "./suite-seed";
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
  if (parsed.users?.some((user) => !user.portalCode)) {
    parsed.users = withPortalCodes(parsed.users);
    dirty = true;
  }
  if (!Array.isArray(parsed.messages)) {
    parsed.messages = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.competencyRatings) || !parsed.roles?.some((role) => role.id === "cr-finance")) {
    const seed = createSeed();
    if (!Array.isArray(parsed.competencyRatings)) parsed.competencyRatings = seed.competencyRatings;
    if (!Array.isArray(parsed.developmentPlans)) parsed.developmentPlans = seed.developmentPlans;
    if (!Array.isArray(parsed.appointments)) parsed.appointments = seed.appointments;
    for (const role of seed.roles) {
      const current = parsed.roles.find((item) => item.id === role.id);
      if (!current) parsed.roles.push(role);
      else if (!current.requirements?.length && role.requirements) current.requirements = role.requirements;
    }
    for (const person of seed.people) {
      const current = parsed.people.find((item) => item.id === person.id);
      if (!current) continue;
      if (!current.history?.length && person.history) current.history = person.history;
      if (person.phone && !current.phone) current.phone = person.phone;
      for (const credential of person.credentials) {
        if (!current.credentials.some((item) => item.key === credential.key)) current.credentials.push(credential);
      }
    }
    dirty = true;
  }
  if (!parsed.invites) {
    parsed.invites = [
      {
        id: "inv-yaa",
        token: "meridian-yaa-boateng",
        email: "yaa.boateng@meridian.bank",
        role: "employee",
        unitId: "u-tellers",
        supervisorId: "p-efua",
        title: "Teller",
        status: "pending",
        createdAt: "2026-12-07T08:00:00.000Z",
      },
    ];
    dirty = true;
  }
  if (attachSuite(parsed)) dirty = true;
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
  const seed = syncOrgRelationships(createSeed());
  await persistJson(seed);
  return seed;
}

async function ensurePg(): Promise<Snapshot> {
  const populated = await hasAnyOrgInPg();
  if (!populated) {
    const existingJson = await readJsonFileIfPresent();
    const initial = existingJson ?? syncOrgRelationships(createSeed());
    await writeSnapshotToPg(initial);
    return initial;
  }
  const snap = await readSnapshotFromPg();
  if (snap) {
    const { snapshot, dirty } = normalizeSnapshot(snap);
    if (dirty) await writeSnapshotToPg(snapshot);
    return snapshot;
  }
  const seed = syncOrgRelationships(createSeed());
  await writeSnapshotToPg(seed);
  return seed;
}

async function ensure(): Promise<Snapshot> {
  if (isDatabaseConfigured()) {
    return ensurePg();
  }
  return ensureJson();
}

export async function readStore() {
  return ensure();
}

export async function updateStore(mutate: (draft: Snapshot) => void) {
  const run = queue.then(async () => {
    const draft = await ensure();
    mutate(draft);
    if (draft.users?.some((user) => !user.portalCode)) {
      draft.users = withPortalCodes(draft.users);
    }
    syncOrgRelationships(draft);
    if (isDatabaseConfigured()) {
      await writeSnapshotToPg(draft);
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

export async function resetStore() {
  const seed = syncOrgRelationships(createSeed());
  if (isDatabaseConfigured()) {
    await writeSnapshotToPg(seed);
  } else {
    await persistJson(seed);
  }
  return seed;
}
