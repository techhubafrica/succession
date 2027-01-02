import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import type { PoolClient } from "pg";
import { getPool, withTransaction } from "./db";
import { syncOrgRelationships } from "./org-sync";
import { resolveAutoFinancialYearStart, resolveAutoPlanningPeriod } from "./fiscal-year";
import type {
  AssignedTask,
  OrgUnit,
  Person,
  PlatformAccount,
  PlatformMember,
  PlatformPermission,
  PlatformUnit,
  Snapshot,
  SystemAnnouncement,
  Tenant,
  User,
} from "./types";

const ADVISORY_LOCK_KEY = 72819401;
let migrationsPromise: Promise<void> | null = null;

export async function runMigrations(): Promise<string[]> {
  const dir = path.join(process.cwd(), "db", "migrations");
  const files = (await fs.readdir(dir))
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const applied: string[] = [];
  await withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [ADVISORY_LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const existing = await client.query<{ id: string }>(`SELECT id FROM schema_migrations`);
    const done = new Set(existing.rows.map((r) => r.id));

    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await fs.readFile(path.join(dir, file), "utf8");
      await client.query(sql);
      await client.query(`INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT DO NOTHING`, [file]);
      applied.push(file);
    }
  });
  return applied;
}

export async function ensurePgReady() {
  if (!migrationsPromise) {
    migrationsPromise = runMigrations().then(() => undefined).catch((err) => {
      migrationsPromise = null;
      throw err;
    });
  }
  await migrationsPromise;
}

let hasAnyOrgCached = false;

export async function hasAnyOrgInPg(): Promise<boolean> {
  if (hasAnyOrgCached) return true;
  await ensurePgReady();
  const res = await getPool().query<{ exists: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM organizations LIMIT 1) AS exists`,
  );
  if (res.rows[0]?.exists) {
    hasAnyOrgCached = true;
    return true;
  }
  return false;
}

/**
 * Looks up a workspace user's linked organisation ID directly in PostgreSQL
 * (supports multi-tenant isolation even for cookies issued before orgId was embedded).
 */
export async function lookupUserOrgIdInPg(userId: string): Promise<string | undefined> {
  if (!userId) return undefined;
  await ensurePgReady();
  const res = await getPool().query<{ org_id: string | null; linked_org_id: string | null; platform_role: string | null }>(
    `SELECT organization_id AS org_id, prefs->>'__linkedOrgId' AS linked_org_id, platform_role
       FROM users
      WHERE id = $1
      LIMIT 1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row || row.platform_role) return undefined;
  return row.linked_org_id || row.org_id || undefined;
}

/**
 * Resolves which organisation owns an invitation token so unauthenticated
 * /join/[token] visits and acceptances always target the exact inviting organisation.
 */
export async function lookupInviteOrgIdInPg(token: string): Promise<string | undefined> {
  if (!token) return undefined;
  await ensurePgReady();
  const res = await getPool().query<{ organization_id: string | null }>(
    `SELECT organization_id FROM invites WHERE token = $1 LIMIT 1`,
    [token],
  );
  return res.rows[0]?.organization_id ?? undefined;
}

export type PgUserMfaContext = {
  id: string;
  username: string;
  email: string;
  displayName: string;
  passwordHash: string;
  platformRole: string | null;
  mfaEnabled: boolean;
  organizationId: string | null;
  orgName: string | null;
  prefs: Record<string, unknown>;
};

/**
 * Fast single-row lookup for authenticator setup/verification (~2ms instead of full 45-table readStore).
 */
export async function readUserMfaContextFromPg(userId: string): Promise<PgUserMfaContext | null> {
  if (!userId) return null;
  await ensurePgReady();
  const res = await getPool().query<{
    id: string;
    username: string;
    email: string;
    display_name: string;
    password_hash: string;
    platform_role: string | null;
    mfa_enabled: boolean;
    prefs: Record<string, unknown> | null;
    organization_id: string | null;
    org_name: string | null;
    org_brand: Record<string, unknown> | null;
  }>(
    `SELECT u.id, u.username, u.email, u.display_name, u.password_hash, u.platform_role,
            u.mfa_enabled, u.prefs, u.organization_id,
            o.name AS org_name, o.brand AS org_brand
       FROM users u
       LEFT JOIN organizations o
         ON o.id = COALESCE(u.prefs->>'__linkedOrgId', u.organization_id)
      WHERE u.id = $1
      LIMIT 1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row) return null;
  const brandName =
    row.org_brand && typeof row.org_brand.brandName === "string" && row.org_brand.brandName.trim()
      ? row.org_brand.brandName.trim()
      : null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    passwordHash: row.password_hash,
    platformRole: row.platform_role,
    mfaEnabled: Boolean(row.mfa_enabled),
    organizationId: row.organization_id,
    orgName: brandName || row.org_name,
    prefs: row.prefs && typeof row.prefs === "object" ? { ...row.prefs } : {},
  };
}

/**
 * Fast single-row MFA persistence + audit insert (~5ms instead of rewriting all 45+ tables).
 */
export async function updateUserMfaInPg(input: {
  userId: string;
  mfaEnabled: boolean;
  mfaSecret?: string;
  mfaBackupCodes?: string[];
  actorName: string;
  isPlatform: boolean;
  organizationId: string | null;
  auditAction: string;
  auditAfter?: string;
}): Promise<void> {
  await ensurePgReady();
  await withTransaction(async (client) => {
    const existing = await client.query<{ prefs: Record<string, unknown> | null }>(
      `SELECT prefs FROM users WHERE id = $1 FOR UPDATE`,
      [input.userId],
    );
    if (existing.rows.length === 0) throw new Error("Account not found.");
    const nextPrefs: Record<string, unknown> =
      existing.rows[0].prefs && typeof existing.rows[0].prefs === "object"
        ? { ...existing.rows[0].prefs }
        : {};
    if (input.mfaSecret) nextPrefs.__mfaSecret = input.mfaSecret;
    else delete nextPrefs.__mfaSecret;
    if (input.mfaBackupCodes && input.mfaBackupCodes.length > 0) {
      nextPrefs.__mfaBackupCodes = input.mfaBackupCodes;
    } else {
      delete nextPrefs.__mfaBackupCodes;
    }

    await client.query(
      `UPDATE users SET mfa_enabled = $1, prefs = $2::jsonb WHERE id = $3`,
      [Boolean(input.mfaEnabled), JSON.stringify(nextPrefs), input.userId],
    );

    const orgIdForAudit = input.isPlatform ? null : input.organizationId;
    const prevRes = await client.query<{ hash: string }>(
      orgIdForAudit
        ? `SELECT hash FROM audit_entries WHERE organization_id = $1 ORDER BY at DESC LIMIT 1`
        : `SELECT hash FROM audit_entries WHERE organization_id IS NULL ORDER BY at DESC LIMIT 1`,
      orgIdForAudit ? [orgIdForAudit] : [],
    );
    const prevHash = prevRes.rows[0]?.hash ?? "GENESIS";
    const id = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const at = new Date().toISOString();
    const entity = `user:${input.userId}`;
    const body = {
      id,
      at,
      actor: input.actorName,
      action: input.auditAction,
      entity,
      before: undefined,
      after: input.auditAfter,
    };
    const hash = createHash("sha256").update(prevHash + JSON.stringify(body)).digest("hex");
    await client.query(
      `INSERT INTO audit_entries (id, organization_id, at, actor, action, entity, before_val, after_val, hash, prev_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, orgIdForAudit, at, input.actorName, input.auditAction, entity, null, input.auditAfter ?? null, hash, prevHash],
    );
  });
}

const DEFAULT_ORG_LEAVE_TYPES: Snapshot["leaveTypes"] = [
  { key: "annual", name: "Annual", paid: true, requiresAttachment: false, entitlement: 21, accrual: "monthly", carryMax: 5, carryAllowed: true, probationRestricted: true, excludeWeekends: true, minNoticeDays: 7, maxDaysPerRequest: 15, minServiceMonths: 0, requiresReliever: true, protected: false },
  { key: "sick", name: "Sick", paid: true, requiresAttachment: true, entitlement: 14, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 0, maxDaysPerRequest: 14, minServiceMonths: 0, requiresReliever: false, protected: true },
  { key: "casual", name: "Casual", paid: true, requiresAttachment: false, entitlement: 5, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: true, excludeWeekends: true, minNoticeDays: 1, maxDaysPerRequest: 2, minServiceMonths: 0, requiresReliever: false, protected: false },
  { key: "maternity", name: "Maternity", paid: true, requiresAttachment: true, entitlement: 90, accrual: "none", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 30, maxDaysPerRequest: 90, minServiceMonths: 0, requiresReliever: false, protected: true },
  { key: "paternity", name: "Paternity", paid: true, requiresAttachment: false, entitlement: 5, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 14, maxDaysPerRequest: 5, minServiceMonths: 0, requiresReliever: true, protected: true },
  { key: "compassionate", name: "Compassionate", paid: true, requiresAttachment: true, entitlement: 5, accrual: "none", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 0, maxDaysPerRequest: 5, minServiceMonths: 0, requiresReliever: false, protected: false },
  { key: "study", name: "Study", paid: true, requiresAttachment: true, entitlement: 10, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: true, excludeWeekends: true, minNoticeDays: 14, maxDaysPerRequest: 30, minServiceMonths: 12, requiresReliever: true, protected: true },
  { key: "emergency", name: "Emergency", paid: true, requiresAttachment: false, entitlement: 3, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 0, maxDaysPerRequest: 3, minServiceMonths: 0, requiresReliever: true, protected: false },
];

function primaryOrgIdFor(snapshot: Snapshot): string {
  return snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
}

function asNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function asOptNum(v: unknown): number | undefined {
  if (v === null || v === undefined) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export async function readSnapshotFromPg(targetOrgId?: string): Promise<Snapshot | null> {
  await ensurePgReady();
  const pool = getPool();
  const orgRows = await pool.query(`SELECT * FROM organizations ORDER BY is_primary_workspace DESC, created_at ASC`);
  if (orgRows.rows.length === 0) return null;

  const primaryRow = orgRows.rows.find((r) => r.is_primary_workspace) ?? orgRows.rows[0];
  const normalizedTarget = targetOrgId === "ten-meridian" ? "org-meridian" : targetOrgId;
  const activeRow =
    (normalizedTarget ? orgRows.rows.find((r) => r.id === normalizedTarget) : undefined) ?? primaryRow;
  const orgId: string = activeRow.id;
  const isScopedTenantRead = Boolean(normalizedTarget && activeRow.id === normalizedTarget);

  const [
    unitsRes,
    peopleRes,
    usersRes,
    leaveTypesRes,
    holidaysRes,
    blackoutsRes,
    balancesRes,
    requestsRes,
    objectivesRes,
    goalsRes,
    kpisRes,
    appraisalsRes,
    checkinsRes,
    rolesRes,
    ratingsRes,
    devPlansRes,
    appointmentsRes,
    nineBoxRes,
    kudosRes,
    transfersRes,
    delegationsRes,
    pipsRes,
    assessmentsRes,
    feedbackRes,
    surveysRes,
    promotionsRes,
    talentRes,
    wellbeingRes,
    aiRes,
    noticesRes,
    auditRes,
    leadsRes,
    invitesRes,
    messagesRes,
    familiesRes,
    gradesRes,
    competenciesRes,
    cyclesRes,
    coursesRes,
    pathsRes,
    readinessRes,
    ticketsRes,
    sessionsRes,
    configRes,
    announcementsRes,
    assignedTasksRes,
    importedReportsRes,
    liveCountsRes,
  ] = await Promise.all([
    pool.query(`SELECT * FROM org_units ORDER BY sort_order ASC, id ASC`),
    pool.query(`SELECT * FROM people WHERE organization_id = $1 ORDER BY id ASC`, [orgId]),
    pool.query(`SELECT * FROM users ORDER BY id ASC`),
    pool.query(`SELECT * FROM leave_types WHERE organization_id = $1 ORDER BY sort_order ASC`, [orgId]),
    pool.query(`SELECT * FROM holidays WHERE organization_id = $1 ORDER BY date ASC`, [orgId]),
    pool.query(`SELECT * FROM blackouts WHERE organization_id = $1 ORDER BY start_date ASC`, [orgId]),
    pool.query(`SELECT * FROM leave_balances WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM leave_requests WHERE organization_id = $1 ORDER BY sort_order ASC, submitted_at DESC NULLS LAST`, [orgId]),
    pool.query(`SELECT * FROM objectives WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM goals WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM kpis WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM appraisals WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM checkins WHERE organization_id = $1 ORDER BY date DESC`, [orgId]),
    pool.query(`SELECT * FROM critical_roles WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM competency_ratings WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM development_plans WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM appointments WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM nine_box WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM kudos WHERE organization_id = $1 ORDER BY at DESC`, [orgId]),
    pool.query(`SELECT * FROM transfer_tasks WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM delegations WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM pips WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM assessments WHERE organization_id = $1 ORDER BY date DESC`, [orgId]),
    pool.query(`SELECT * FROM feedback_360 WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM surveys WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM promotions WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM talent_pool WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM wellbeing_notes WHERE organization_id = $1 ORDER BY at DESC`, [orgId]),
    pool.query(`SELECT * FROM ai_items WHERE organization_id = $1 ORDER BY created_at DESC`, [orgId]),
    pool.query(`SELECT * FROM notices ORDER BY at DESC`),
    isScopedTenantRead
      ? pool.query(`SELECT * FROM audit_entries WHERE organization_id = $1 ORDER BY seq ASC`, [orgId])
      : pool.query(`SELECT * FROM audit_entries ORDER BY seq ASC`),
    pool.query(`SELECT * FROM leads ORDER BY at DESC`),
    pool.query(`SELECT * FROM invites WHERE organization_id = $1 ORDER BY created_at DESC`, [orgId]),
    pool.query(`SELECT * FROM direct_messages WHERE organization_id = $1 ORDER BY at DESC`, [orgId]),
    pool.query(`SELECT * FROM job_families WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM job_grades WHERE organization_id = $1 ORDER BY level ASC`, [orgId]),
    pool.query(`SELECT * FROM competencies WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM succession_cycles WHERE organization_id = $1 ORDER BY opened_on DESC`, [orgId]),
    pool.query(`SELECT * FROM training_courses WHERE organization_id = $1 ORDER BY starts_on DESC`, [orgId]),
    pool.query(`SELECT * FROM career_paths WHERE organization_id = $1`, [orgId]),
    pool.query(`SELECT * FROM readiness_log WHERE organization_id = $1 ORDER BY at DESC`, [orgId]),
    pool.query(`SELECT * FROM support_tickets ORDER BY at DESC`),
    pool.query(`SELECT * FROM session_logs ORDER BY at DESC`),
    pool.query(`SELECT * FROM platform_config WHERE id = 'default'`),
    pool.query(`SELECT * FROM platform_announcements ORDER BY COALESCE(published_at, created_at) DESC`),
    pool.query(`SELECT * FROM assigned_tasks WHERE organization_id = $1 ORDER BY created_at DESC`, [orgId]).catch(() => ({ rows: [] })),
    pool.query(`SELECT * FROM imported_reports WHERE organization_id = $1 ORDER BY uploaded_at DESC`, [orgId]).catch(() => ({ rows: [] })),
    pool.query(`SELECT organization_id, unit_id, COUNT(*)::int AS cnt FROM people WHERE status <> 'separated' GROUP BY organization_id, unit_id`).catch(() => ({ rows: [] })),
  ]);

  const rawBrand = (activeRow.brand && typeof activeRow.brand === "object" ? { ...activeRow.brand } : {}) as Tenant["brand"];
  if (!rawBrand.logoDataUrl && activeRow.logo_url) rawBrand.logoDataUrl = activeRow.logo_url;
  if (!rawBrand.coverDataUrl && activeRow.cover_url) rawBrand.coverDataUrl = activeRow.cover_url;
  const defaultSettings: NonNullable<Tenant["settings"]> = {
    type: activeRow.org_type || "Organisation",
    industry: activeRow.sector_label || "Enterprise",
    contactEmail: activeRow.contact && activeRow.contact !== "pending" ? activeRow.contact : "",
    contactPhone: "",
    locations: Array.isArray(activeRow.locations) && activeRow.locations.length ? activeRow.locations : [activeRow.country || "Headquarters"],
    financialYearStart: "01-01",
    planningPeriod: resolveAutoPlanningPeriod(undefined),
    approvalOwner: "executive",
    retentionYears: 7,
    assessmentMethod: "Evidence-based position readiness assessment.",
  };

  const tenant: Tenant = {
    id: orgId === "org-meridian" ? "ten-meridian" : orgId,
    name: activeRow.name,
    sectorLabel: activeRow.sector_label || "Organisation",
    sectorTags: activeRow.sector_tags ?? [],
    packSlug: activeRow.pack_slug || "generic",
    packVersion: activeRow.pack_version || "1.0.0",
    country: activeRow.country || "Ghana",
    timezone: activeRow.timezone || "Africa/Accra",
    size: activeRow.size || "",
    plan: activeRow.plan || "standard",
    brand: rawBrand,
    terms: activeRow.terms ?? {},
    welcome: activeRow.welcome || `Welcome to ${activeRow.name}.`,
    workflow: activeRow.workflow ?? undefined,
    settings: activeRow.settings
      ? {
          ...defaultSettings,
          ...activeRow.settings,
          planningPeriod: resolveAutoPlanningPeriod(activeRow.settings.planningPeriod),
          financialYearStart: resolveAutoFinancialYearStart(activeRow.settings.financialYearStart),
        }
      : defaultSettings,
  };

  const units: OrgUnit[] = unitsRes.rows
    .filter((u) => u.organization_id === orgId)
    .map((u) => ({
      id: u.id,
      parentId: u.parent_id ?? null,
      name: u.name,
      kind: u.kind,
      headId: u.head_person_id ?? undefined,
      headcountTarget: u.headcount_target ?? undefined,
      archived: Boolean(u.archived),
    }));
  if (units.length === 0) {
    units.push({
      id: `${orgId}-root`,
      parentId: null,
      name: activeRow.name,
      kind: "organisation",
    });
  }

  const people: Person[] = peopleRes.rows.map((p) => ({
    id: p.id,
    staffId: p.staff_id,
    ghanaCardNumber: p.ghana_card_number ?? undefined,
    dateOfBirth: p.date_of_birth ?? undefined,
    firstName: p.first_name,
    lastName: p.last_name,
    sex: p.sex === "male" || p.sex === "female" ? p.sex : undefined,
    email: p.email,
    title: p.title,
    unitId: p.unit_id,
    role: p.role,
    supervisorId: p.supervisor_id ?? undefined,
    reviewerId: p.reviewer_id ?? undefined,
    hiredOn: p.hired_on,
    probationEnds: p.probation_ends ?? undefined,
    status: p.status,
    separatedAt: p.separated_at ?? undefined,
    potential: asNum(p.potential, 2) as 1 | 2 | 3,
    skills: p.skills ?? [],
    credentials: p.credentials ?? [],
    history: p.history?.length ? p.history : undefined,
    phone: p.phone ?? undefined,
    aspirations: p.aspirations ?? undefined,
    mobility: p.mobility ?? undefined,
    avatarDataUrl: p.avatar_data_url ?? undefined,
    cvFileName: p.cv_file_name ?? undefined,
    cvDataUrl: p.cv_data_url ?? undefined,
    cvMimeType: p.cv_mime_type ?? undefined,
    cvUploadedAt: p.cv_uploaded_at ?? undefined,
    education: p.education?.length ? p.education : undefined,
    priorEmployment: p.prior_employment?.length ? p.prior_employment : undefined,
    documents: p.documents?.length ? p.documents : undefined,
    customFields:
      p.custom_fields && typeof p.custom_fields === "object" && Object.keys(p.custom_fields).length
        ? (p.custom_fields as Record<string, string>)
        : undefined,
    leadershipPotential: p.leadership_potential ?? undefined,
    gradeId: p.grade_id ?? undefined,
  }));

  const prefs: Snapshot["prefs"] = {};
  const hats: Snapshot["hats"] = [];
  const noticePrefs: Snapshot["noticePrefs"] = [];

  const users: User[] = usersRes.rows.map((u) => {
    const rawPrefs = (u.prefs && typeof u.prefs === "object" ? { ...u.prefs } : {}) as Record<string, unknown>;
    const mfaSecret = typeof rawPrefs.__mfaSecret === "string" ? rawPrefs.__mfaSecret : undefined;
    const mfaBackupCodes = Array.isArray(rawPrefs.__mfaBackupCodes)
      ? rawPrefs.__mfaBackupCodes.filter((item): item is string => typeof item === "string")
      : undefined;
    const platformPermissions = Array.isArray(rawPrefs.__platformPermissions)
      ? rawPrefs.__platformPermissions.filter((item): item is PlatformPermission => typeof item === "string")
      : undefined;
    const personalCategory =
      rawPrefs.__personalCategory === "employee" ||
      rawPrefs.__personalCategory === "consultant" ||
      rawPrefs.__personalCategory === "job_seeker" ||
      rawPrefs.__personalCategory === "individual"
        ? rawPrefs.__personalCategory
        : undefined;
    const pendingOrgName = typeof rawPrefs.__pendingOrgName === "string" ? rawPrefs.__pendingOrgName : undefined;
    const pendingJobTitle = typeof rawPrefs.__pendingJobTitle === "string" ? rawPrefs.__pendingJobTitle : undefined;
    const linkedOrgId =
      typeof rawPrefs.__linkedOrgId === "string"
        ? rawPrefs.__linkedOrgId
        : !u.platform_role && u.organization_id && u.organization_id !== primaryRow.id
          ? u.organization_id
          : undefined;
    const isTestAccount = rawPrefs.__isTestAccount === true ? true : undefined;
    const testInstitutionName = typeof rawPrefs.__testInstitutionName === "string" ? rawPrefs.__testInstitutionName : undefined;
    const expiresAt = typeof rawPrefs.__expiresAt === "string" ? rawPrefs.__expiresAt : undefined;
    const testNotes = typeof rawPrefs.__testNotes === "string" ? rawPrefs.__testNotes : undefined;
    const userSex = rawPrefs.__sex === "male" || rawPrefs.__sex === "female" ? rawPrefs.__sex : undefined;
    const joinApprovalStatus =
      rawPrefs.__joinApprovalStatus === "pending" ||
      rawPrefs.__joinApprovalStatus === "approved" ||
      rawPrefs.__joinApprovalStatus === "rejected"
        ? rawPrefs.__joinApprovalStatus
        : undefined;
    const joinRequestedAt = typeof rawPrefs.__joinRequestedAt === "string" ? rawPrefs.__joinRequestedAt : undefined;
    const joinReviewedBy = typeof rawPrefs.__joinReviewedBy === "string" ? rawPrefs.__joinReviewedBy : undefined;
    const joinReviewedAt = typeof rawPrefs.__joinReviewedAt === "string" ? rawPrefs.__joinReviewedAt : undefined;
    const joinRejectionReason = typeof rawPrefs.__joinRejectionReason === "string" ? rawPrefs.__joinRejectionReason : undefined;
    delete rawPrefs.__mfaSecret;
    delete rawPrefs.__mfaBackupCodes;
    delete rawPrefs.__platformPermissions;
    delete rawPrefs.__personalCategory;
    delete rawPrefs.__pendingOrgName;
    delete rawPrefs.__pendingJobTitle;
    delete rawPrefs.__linkedOrgId;
    delete rawPrefs.__isTestAccount;
    delete rawPrefs.__testInstitutionName;
    delete rawPrefs.__expiresAt;
    delete rawPrefs.__testNotes;
    delete rawPrefs.__sex;
    delete rawPrefs.__joinApprovalStatus;
    delete rawPrefs.__joinRequestedAt;
    delete rawPrefs.__joinReviewedBy;
    delete rawPrefs.__joinReviewedAt;
    delete rawPrefs.__joinRejectionReason;
    if (Object.keys(rawPrefs).length > 0) prefs[u.id] = rawPrefs as Snapshot["prefs"][string];
    if (Array.isArray(u.hats) && u.hats.length > 0) hats.push({ userId: u.id, hats: u.hats });
    if (u.notice_prefs) noticePrefs.push({ userId: u.id, ...u.notice_prefs });
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      passwordHash: u.password_hash,
      role: u.role,
      personId: u.person_id ?? undefined,
      displayName: u.display_name,
      ...(userSex ? { sex: userSex } : {}),
      failedAttempts: asNum(u.failed_attempts, 0),
      lockedUntil: u.locked_until ?? undefined,
      portalCode: u.portal_code ?? undefined,
      avatarDataUrl: u.avatar_data_url ?? undefined,
      blocked: Boolean(u.blocked),
      blockedReason: u.blocked_reason ?? undefined,
      platformRole: u.platform_role ?? undefined,
      ...(platformPermissions?.length ? { platformPermissions } : {}),
      mfaEnabled: Boolean(u.mfa_enabled),
      ...(mfaSecret ? { mfaSecret } : {}),
      ...(mfaBackupCodes?.length ? { mfaBackupCodes } : {}),
      ...(personalCategory ? { personalCategory } : {}),
      ...(pendingOrgName ? { pendingOrgName } : {}),
      ...(pendingJobTitle ? { pendingJobTitle } : {}),
      ...(linkedOrgId ? { linkedOrgId } : {}),
      ...(joinApprovalStatus ? { joinApprovalStatus } : {}),
      ...(joinRequestedAt ? { joinRequestedAt } : {}),
      ...(joinReviewedBy ? { joinReviewedBy } : {}),
      ...(joinReviewedAt ? { joinReviewedAt } : {}),
      ...(joinRejectionReason ? { joinRejectionReason } : {}),
      ...(isTestAccount ? { isTestAccount } : {}),
      ...(testInstitutionName ? { testInstitutionName } : {}),
      ...(expiresAt ? { expiresAt } : {}),
      ...(testNotes ? { testNotes } : {}),
      sessionVersion: asNum(u.session_version, 0),
    };
  });

  const liveOrgCounts = new Map<string, number>();
  const liveUnitCounts = new Map<string, number>();
  for (const row of liveCountsRes.rows) {
    const oId = String(row.organization_id ?? "");
    const uId = String(row.unit_id ?? "");
    const cnt = asNum(row.cnt, 0);
    if (oId) liveOrgCounts.set(oId, (liveOrgCounts.get(oId) ?? 0) + cnt);
    if (oId && uId) liveUnitCounts.set(`${oId}:${uId}`, cnt);
  }

  const hasWorkspaceUsers = users.some((u) => !u.platformRole && !u.blocked);
  const platformOrgs: PlatformAccount[] = orgRows.rows
    .filter((o) => !(o.id === "ten-aegis" && !hasWorkspaceUsers && people.length === 0))
    .map((o) => {
    const rawOrgUnits = unitsRes.rows.filter((u) => u.organization_id === o.id && !u.archived);
    const childIdsMap = new Map<string, string[]>();
    for (const u of rawOrgUnits) {
      if (!u.parent_id) continue;
      const arr = childIdsMap.get(u.parent_id) ?? [];
      arr.push(u.id);
      childIdsMap.set(u.parent_id, arr);
    }
    const countSubtree = (uId: string, seen = new Set<string>()): number => {
      if (seen.has(uId)) return 0;
      seen.add(uId);
      const direct = liveUnitCounts.get(`${o.id}:${uId}`) ?? 0;
      const kids = (childIdsMap.get(uId) ?? []).reduce((s, cid) => s + countSubtree(cid, seen), 0);
      return direct + kids;
    };
    const orgUnits: PlatformUnit[] = rawOrgUnits.map((u) => ({
      id: u.id,
      parentId: u.parent_id ?? null,
      name: u.name,
      kind: u.kind,
      headcount: countSubtree(u.id),
      lead: u.lead_name ?? "",
    }));
    const members: PlatformMember[] = Array.isArray(o.platform_members) ? o.platform_members : [];
    const liveUsed = liveOrgCounts.has(o.id) ? (liveOrgCounts.get(o.id) ?? 0) : asNum(o.used_seats, 0);
    return {
      id: o.id,
      name: o.name,
      industry: o.sector_label,
      type: o.org_type,
      country: o.country,
      plan: o.plan,
      status: o.status,
      seats: asNum(o.seats, 25),
      usedSeats: liveUsed,
      renewsOn: o.renews_on,
      contact: o.contact,
      locations: o.locations ?? [],
      logoUrl: o.logo_url ?? undefined,
      coverUrl: o.cover_url ?? undefined,
      units: orgUnits,
      members,
    };
  });

  const cfg = configRes.rows[0];

  const snapshot: Snapshot = {
    version: 2,
    tenant,
    units,
    people,
    users,
    leaveTypes:
      leaveTypesRes.rows.length > 0
        ? leaveTypesRes.rows.map((r) => ({
            key: r.key,
            name: r.name,
            paid: Boolean(r.paid),
            requiresAttachment: Boolean(r.requires_attachment),
            entitlement: asNum(r.entitlement),
            accrual: r.accrual,
            carryMax: asNum(r.carry_max),
            carryAllowed: Boolean(r.carry_allowed),
            probationRestricted: Boolean(r.probation_restricted),
            excludeWeekends: Boolean(r.exclude_weekends),
            minNoticeDays: asNum(r.min_notice_days),
            maxDaysPerRequest: r.max_days_per_request === null ? null : asNum(r.max_days_per_request),
            minServiceMonths: asNum(r.min_service_months),
            requiresReliever: Boolean(r.requires_reliever),
            protected: Boolean(r.protected),
          }))
        : DEFAULT_ORG_LEAVE_TYPES,
    holidays: holidaysRes.rows.map((r) => ({ date: r.date, name: r.name })),
    blackouts: blackoutsRes.rows.map((r) => ({
      id: r.id,
      unitId: r.unit_id ?? undefined,
      start: r.start_date,
      end: r.end_date,
      reason: r.reason,
      minStaff: asNum(r.min_staff, 1),
    })),
    balances: balancesRes.rows.map((r) => ({
      personId: r.person_id,
      typeKey: r.type_key,
      year: asNum(r.year),
      opening: asNum(r.opening),
      carried: asNum(r.carried),
      used: asNum(r.used),
      encashed: asNum(r.encashed),
    })),
    requests: requestsRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      typeKey: r.type_key,
      start: r.start_date,
      end: r.end_date,
      days: asNum(r.days),
      halfDay: Boolean(r.half_day),
      reason: r.reason,
      handoff: r.handoff ?? {},
      relieverId: r.reliever_id ?? undefined,
      attachmentName: r.attachment_name ?? undefined,
      status: r.status,
      steps: r.steps ?? [],
      submittedAt: r.submitted_at ?? undefined,
      returnConfirmedAt: r.return_confirmed_at ?? undefined,
      pauseKpi: Boolean(r.pause_kpi),
      balancePosted: Boolean(r.balance_posted),
    })),
    objectives: objectivesRes.rows.map((r) => ({
      id: r.id,
      title: r.title,
      pillar: r.pillar,
      year: asNum(r.year),
      progress: asNum(r.progress),
      owner: r.owner,
    })),
    goals: goalsRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      objectiveId: r.objective_id ?? undefined,
      title: r.title,
      pillar: r.pillar,
      category: r.category,
      year: asNum(r.year),
      status: r.status,
      readiness: Boolean(r.readiness),
    })),
    kpis: kpisRes.rows.map((r) => ({
      id: r.id,
      goalId: r.goal_id,
      personId: r.person_id,
      name: r.name,
      category: r.category,
      weight: asNum(r.weight),
      target: asNum(r.target),
      actual: asNum(r.actual),
      unit: r.unit,
      direction: r.direction,
      period: r.period,
    })),
    appraisals: appraisalsRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      cycle: r.cycle,
      stage: r.stage,
      selfScore: asOptNum(r.self_score),
      selfComments: r.self_comments ?? undefined,
      managerScore: asOptNum(r.manager_score),
      managerComments: r.manager_comments ?? undefined,
      reviewerScore: asOptNum(r.reviewer_score),
      reviewerComments: r.reviewer_comments ?? undefined,
      hrComments: r.hr_comments ?? undefined,
      executiveComments: r.executive_comments ?? undefined,
      finalScore: asOptNum(r.final_score),
      grade: r.grade ?? undefined,
      employeeAcceptance:
        r.employee_acceptance === "accepted" || r.employee_acceptance === "review_requested" || r.employee_acceptance === "pending"
          ? r.employee_acceptance
          : undefined,
      employeeAcceptedAt: r.employee_accepted_at ?? undefined,
      employeeAcceptanceNote: r.employee_acceptance_note ?? undefined,
    })),
    checkins: checkinsRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      managerId: r.manager_id,
      date: r.date,
      kind: r.kind,
      notes: r.notes,
    })),
    roles: rolesRes.rows.map((r) => ({
      id: r.id,
      title: r.title,
      holderId: r.holder_id ?? undefined,
      unitId: r.unit_id,
      impact: asNum(r.impact, 3) as 1 | 2 | 3 | 4 | 5,
      vacancy: asNum(r.vacancy, 3) as 1 | 2 | 3 | 4 | 5,
      requirements: r.requirements ?? [],
      successors: r.successors ?? [],
      emergencyNote: r.emergency_note ?? undefined,
      description: r.description ?? undefined,
      responsibilities: r.responsibilities?.length ? r.responsibilities : undefined,
      gradeId: r.grade_id ?? undefined,
      familyId: r.family_id ?? undefined,
      criticality: r.criticality ?? undefined,
      retirementRisk: asOptNum(r.retirement_risk) as 1 | 2 | 3 | 4 | 5 | undefined,
      replacement: r.replacement ?? undefined,
      successionHistory: r.succession_history?.length ? r.succession_history : undefined,
    })),
    competencyRatings: ratingsRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      roleId: r.role_id,
      key: r.key,
      level: r.level,
      assessedOn: r.assessed_on,
      assessor: r.assessor,
      status: r.status,
      notes: r.notes ?? undefined,
    })),
    developmentPlans: devPlansRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      roleId: r.role_id,
      kind: r.kind,
      title: r.title,
      status: r.status,
      progress: asNum(r.progress),
      due: r.due ?? undefined,
      milestone: r.milestone ?? undefined,
      feedback: r.feedback ?? undefined,
    })),
    appointments: appointmentsRes.rows.map((r) => ({
      id: r.id,
      roleId: r.role_id,
      status: r.status,
      candidateIds: r.candidate_ids ?? [],
      appointedId: r.appointed_id ?? undefined,
      note: r.note,
    })),
    nineBox: nineBoxRes.rows.map((r) => ({
      personId: r.person_id,
      performance: r.performance,
      potential: r.potential,
      note: r.note,
    })),
    kudos: kudosRes.rows.map((r) => ({
      id: r.id,
      toId: r.to_id,
      fromId: r.from_id,
      badge: r.badge,
      message: r.message,
      points: asNum(r.points),
      at: r.at,
    })),
    transfers: transfersRes.rows.map((r) => ({
      id: r.id,
      roleId: r.role_id,
      personId: r.person_id,
      task: r.task,
      done: Boolean(r.done),
    })),
    tasks: assignedTasksRes.rows.map((r): AssignedTask => ({
      id: r.id,
      title: r.title,
      description: r.description ?? "",
      assigneePersonId: r.assignee_person_id,
      assignedByUserId: r.assigned_by_user_id,
      assignedByName: r.assigned_by_name ?? "",
      unitId: r.unit_id ?? undefined,
      category: (r.category ?? "operations") as AssignedTask["category"],
      priority: (r.priority ?? "normal") as AssignedTask["priority"],
      status: (r.status ?? "pending") as AssignedTask["status"],
      dueDate: r.due_date ?? undefined,
      createdAt: r.created_at,
      startedAt: r.started_at ?? undefined,
      completedAt: r.completed_at ?? undefined,
      completionNote: r.completion_note ?? undefined,
      onTime: typeof r.on_time === "boolean" ? r.on_time : undefined,
    })),
    delegations: delegationsRes.rows.map((r) => ({
      id: r.id,
      fromId: r.from_id,
      toId: r.to_id,
      start: r.start_date,
      end: r.end_date,
      scope: r.scope,
    })),
    pips: pipsRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      managerId: r.manager_id,
      start: r.start_date,
      end: r.end_date,
      reason: r.reason,
      targets: r.targets,
      outcome: r.outcome,
    })),
    assessments: assessmentsRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      roleId: r.role_id ?? undefined,
      kind: r.kind,
      category: r.category ?? undefined,
      score: asNum(r.score),
      date: r.date,
      notes: r.notes,
      assessor: r.assessor ?? undefined,
      status: r.status ?? undefined,
      evidence: r.evidence ?? undefined,
    })),
    feedback360: feedbackRes.rows.map((r) => ({
      id: r.id,
      subjectId: r.subject_id,
      raterId: r.rater_id,
      relationship: r.relationship,
      score: asNum(r.score),
      comments: r.comments,
    })),
    surveys: surveysRes.rows.map((r) => ({
      id: r.id,
      title: r.title,
      question: r.question,
      responses: r.responses ?? [],
    })),
    promotions: promotionsRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      fromTitle: r.from_title,
      toTitle: r.to_title,
      status: r.status,
      eligibility: asNum(r.eligibility),
      notes: r.notes,
      letterName: r.letter_name ?? undefined,
      letterDataUrl: r.letter_data_url ?? undefined,
      letterBody: r.letter_body ?? undefined,
      submittedAt: r.submitted_at ?? undefined,
      submittedByUserId: r.submitted_by_user_id ?? undefined,
      reviewedBy: r.reviewed_by ?? undefined,
      reviewedAt: r.reviewed_at ?? undefined,
      sentToEmployeeAt: r.sent_to_employee_at ?? undefined,
      employeeAcknowledgedAt: r.employee_acknowledged_at ?? undefined,
    })),
    talentPool: talentRes.rows.map((r) => ({
      personId: r.person_id,
      pool: r.pool,
      reason: r.reason,
    })),
    wellbeing: wellbeingRes.rows.map((r) => ({
      id: r.id,
      personId: r.person_id ?? undefined,
      kind: r.kind,
      body: r.body,
      at: r.at,
    })),
    ai: aiRes.rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      summary: r.summary,
      reasoning: r.reasoning ?? [],
      confidence: asNum(r.confidence),
      sources: r.sources ?? [],
      status: r.status,
      relatedId: r.related_id ?? undefined,
      suggestion: r.suggestion ?? undefined,
      createdAt: r.created_at,
    })),
    notices: noticesRes.rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      body: r.body,
      at: r.at,
      read: Boolean(r.read),
      href: r.href ?? undefined,
    })),
    audit: auditRes.rows.map((r) => ({
      id: r.id,
      at: r.at,
      actor: r.actor,
      action: r.action,
      entity: r.entity,
      before: r.before_val ?? undefined,
      after: r.after_val ?? undefined,
      hash: r.hash,
      prevHash: r.prev_hash,
    })),
    leads: leadsRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      organisation: r.organisation,
      sector: r.sector,
      size: r.size,
      note: r.note,
      at: r.at,
    })),
    invites: invitesRes.rows.map((r) => ({
      id: r.id,
      token: r.token,
      email: r.email,
      role: r.role,
      unitId: r.unit_id ?? undefined,
      supervisorId: r.supervisor_id ?? undefined,
      title: r.title ?? undefined,
      status: r.status,
      createdAt: r.created_at,
      sentAt: r.sent_at ?? undefined,
      registeredUserId: r.registered_user_id ?? undefined,
    })),
    messages: messagesRes.rows.map((r) => ({
      id: r.id,
      fromUserId: r.from_user_id,
      toUserId: r.to_user_id,
      body: r.body,
      at: r.at,
      read: Boolean(r.read),
      attachments: Array.isArray(r.attachments) && r.attachments.length ? r.attachments : undefined,
    })),
    prefs,
    families: familiesRes.rows.map((r) => ({ id: r.id, name: r.name, description: r.description })),
    grades: gradesRes.rows.map((r) => ({ id: r.id, name: r.name, level: asNum(r.level), familyId: r.family_id })),
    competencies: competenciesRes.rows.map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      category: r.category,
      description: r.description,
      source: r.source,
    })),
    cycles: cyclesRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      period: r.period,
      objective: r.objective,
      status: r.status,
      positionIds: r.position_ids ?? [],
      indicators: Array.isArray(r.indicators) ? r.indicators : [],
      openedOn: r.opened_on,
      approvedOn: r.approved_on ?? undefined,
      createdByRole: r.created_by_role ?? undefined,
      approvalRequired: Boolean(r.approval_required),
    })),
    courses: coursesRes.rows.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      provider: r.provider,
      description: r.description ?? undefined,
      imageDataUrl: r.image_data_url ?? undefined,
      startsOn: r.starts_on,
      endsOn: r.ends_on,
      budget: asNum(r.budget),
      seats: asNum(r.seats, 1),
      enrolments: r.enrolments ?? [],
    })),
    paths: pathsRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      familyId: r.family_id,
      rungs: r.rungs ?? [],
    })),
    readinessLog: readinessRes.rows.map((r) => ({
      id: r.id,
      roleId: r.role_id,
      personId: r.person_id,
      band: r.band,
      status: r.status,
      note: r.note,
      at: r.at,
      actor: r.actor,
    })),
    platformOrgs,
    tickets: ticketsRes.rows.map((r) => ({
      id: r.id,
      orgId: r.organization_id || "public-visitor",
      createdByUserId: r.created_by_user_id ?? undefined,
      createdByName: r.created_by_name ?? undefined,
      category: r.category ?? undefined,
      priority: r.priority ?? undefined,
      subject: r.subject,
      status: r.status,
      body: r.body,
      at: r.at,
      updatedAt: r.updated_at ?? undefined,
      messages: Array.isArray(r.messages) ? r.messages : [],
      ...(r.access_request ? { accessRequest: r.access_request } : {}),
      ...(Array.isArray(r.internal_notes) && r.internal_notes.length ? { internalNotes: r.internal_notes } : {}),
    })),
    hats,
    noticePrefs,
    sessions: sessionsRes.rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      at: r.at,
      result: r.result,
      note: r.note,
    })),
    platformConfig: cfg
      ? {
          ...(cfg.extras && typeof cfg.extras === "object" ? cfg.extras : {}),
          sessionMinutes: asNum(cfg.session_minutes, 480),
          retentionYears: asNum(cfg.retention_years, 7),
          exportRole: cfg.export_role,
          maintenanceNote: cfg.maintenance_note,
        }
      : {
          sessionMinutes: 480,
          retentionYears: 7,
          exportRole: "HR and auditors may export. Platform staff may not.",
          maintenanceNote: "",
        },
    announcements: announcementsRes.rows.map((r): SystemAnnouncement => ({
      id: r.id,
      title: r.title,
      body: r.body,
      severity: r.severity,
      audience: r.audience,
      status: r.status,
      pinned: Boolean(r.pinned),
      dismissible: r.dismissible !== false,
      ctaLabel: r.cta_label ?? undefined,
      ctaHref: r.cta_href ?? undefined,
      expiresAt: r.expires_at ?? undefined,
      publishedAt: r.published_at ?? undefined,
      createdAt: r.created_at,
      createdBy: r.created_by,
      acknowledgedBy: Array.isArray(r.acknowledged_by) ? r.acknowledged_by : [],
    })),
    importedReports: importedReportsRes.rows.map((r) => ({
      id: r.id,
      title: r.title,
      fileName: r.file_name,
      fileFormat: r.file_format || "csv",
      sheetName: r.sheet_name ?? undefined,
      reportYear: typeof r.report_year === "number" ? r.report_year : r.report_year ? Number(r.report_year) : undefined,
      detectedYears: Array.isArray(r.detected_years) ? r.detected_years : [],
      rowCount: asNum(r.row_count, 0),
      headers: Array.isArray(r.headers) ? r.headers : [],
      columnsMeta: Array.isArray(r.columns_meta) ? r.columns_meta : [],
      rows: Array.isArray(r.rows) ? r.rows : [],
      insights: Array.isArray(r.insights) ? r.insights : [],
      uploadedBy: r.uploaded_by,
      uploadedAt: r.uploaded_at,
      notes: r.notes ?? undefined,
    })),
  };

  return syncOrgRelationships(snapshot);
}

async function deleteMissing(client: PoolClient, table: string, ids: string[], extraWhere = "", extraParams: unknown[] = []) {
  if (ids.length === 0) {
    await client.query(`DELETE FROM ${table}${extraWhere ? ` WHERE ${extraWhere}` : ""}`, extraParams);
  } else {
    const paramIdx = extraParams.length + 1;
    await client.query(
      `DELETE FROM ${table} WHERE ${extraWhere ? `${extraWhere} AND ` : ""}NOT (id = ANY($${paramIdx}::text[]))`,
      [...extraParams, ids],
    );
  }
}

export async function writeSnapshotToPg(snapshot: Snapshot, targetOrgId?: string): Promise<Snapshot> {
  await ensurePgReady();
  syncOrgRelationships(snapshot);
  const normalizedTarget = targetOrgId === "ten-meridian" ? "org-meridian" : targetOrgId;
  const primaryId = normalizedTarget || primaryOrgIdFor(snapshot);
  const isScopedTenantWrite = Boolean(normalizedTarget);

  await withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [ADVISORY_LOCK_KEY]);
    await client.query(`SET CONSTRAINTS ALL DEFERRED`);

    // Resolve which organization row is the persistent primary workspace anchor so secondary org writes never hijack it
    const existingPrimaryRes = await client.query<{ id: string }>(
      `SELECT id FROM organizations WHERE is_primary_workspace = TRUE LIMIT 1`,
    );
    const dbPrimaryWorkspaceId = existingPrimaryRes.rows[0]?.id ?? primaryId;

    // 1. Organizations (always persist the active workspace org row in PG even when 0 real orgs exist)
    const orgsToPersist: PlatformAccount[] = snapshot.platformOrgs.some((o) => o.id === primaryId)
      ? snapshot.platformOrgs
      : [
          {
            id: primaryId,
            name: snapshot.tenant.name || "Aegis Workspace",
            industry: snapshot.tenant.sectorLabel || "Enterprise",
            type: snapshot.tenant.settings?.type || "Organisation",
            country: snapshot.tenant.country || "Ghana",
            plan: snapshot.tenant.plan || "standard",
            status: "pending",
            seats: 25,
            usedSeats: 0,
            renewsOn: "2027-03-01",
            contact: snapshot.tenant.settings?.contactEmail || "",
            locations: snapshot.tenant.settings?.locations ?? ["Headquarters"],
            units: [],
            members: [],
          },
          ...snapshot.platformOrgs,
        ];
    const orgIds = orgsToPersist.map((o) => o.id);
    for (const org of orgsToPersist) {
      const isActiveOrg = org.id === primaryId;
      const isPrimaryAnchor = org.id === dbPrimaryWorkspaceId;
      if (isActiveOrg) {
        await client.query(
          `INSERT INTO organizations (
            id, name, is_primary_workspace, sector_label, sector_tags, org_type,
            pack_slug, pack_version, country, timezone, size, plan, status,
            seats, used_seats, renews_on, contact, locations, logo_url, cover_url,
            brand, terms, welcome, workflow, settings, platform_members, updated_at
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,NOW()
          )
          ON CONFLICT (id) DO UPDATE SET
            name=EXCLUDED.name,
            is_primary_workspace=organizations.is_primary_workspace,
            sector_label=EXCLUDED.sector_label, sector_tags=EXCLUDED.sector_tags,
            org_type=EXCLUDED.org_type, pack_slug=EXCLUDED.pack_slug,
            pack_version=EXCLUDED.pack_version, country=EXCLUDED.country,
            timezone=EXCLUDED.timezone, size=EXCLUDED.size, plan=EXCLUDED.plan,
            status=EXCLUDED.status, seats=EXCLUDED.seats, used_seats=EXCLUDED.used_seats,
            renews_on=EXCLUDED.renews_on, contact=EXCLUDED.contact, locations=EXCLUDED.locations,
            logo_url=EXCLUDED.logo_url, cover_url=EXCLUDED.cover_url, brand=EXCLUDED.brand,
            terms=EXCLUDED.terms, welcome=EXCLUDED.welcome, workflow=EXCLUDED.workflow,
            settings=EXCLUDED.settings, platform_members=EXCLUDED.platform_members, updated_at=NOW()`,
          [
            org.id,
            snapshot.tenant.name || org.name,
            isPrimaryAnchor,
            snapshot.tenant.sectorLabel || org.industry,
            JSON.stringify(snapshot.tenant.sectorTags ?? []),
            org.type,
            snapshot.tenant.packSlug || "generic",
            snapshot.tenant.packVersion || "1.0.0",
            snapshot.tenant.country || org.country,
            snapshot.tenant.timezone || "Africa/Accra",
            snapshot.tenant.size || "",
            org.plan,
            org.status,
            org.seats,
            org.usedSeats,
            org.renewsOn,
            org.contact,
            JSON.stringify(org.locations ?? []),
            snapshot.tenant.brand?.logoDataUrl ?? org.logoUrl ?? null,
            snapshot.tenant.brand?.coverDataUrl ?? org.coverUrl ?? null,
            JSON.stringify(snapshot.tenant.brand ?? {}),
            JSON.stringify(snapshot.tenant.terms ?? {}),
            snapshot.tenant.welcome ?? "",
            snapshot.tenant.workflow ? JSON.stringify(snapshot.tenant.workflow) : null,
            snapshot.tenant.settings ? JSON.stringify(snapshot.tenant.settings) : null,
            JSON.stringify(org.members ?? []),
          ],
        );
      } else {
        // Non-active organisation: NEVER wipe its brand, terms, welcome, workflow, or settings!
        await client.query(
          `INSERT INTO organizations (
            id, name, is_primary_workspace, sector_label, sector_tags, org_type,
            pack_slug, pack_version, country, timezone, size, plan, status,
            seats, used_seats, renews_on, contact, locations, logo_url, cover_url,
            brand, terms, welcome, workflow, settings, platform_members, updated_at
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,NOW()
          )
          ON CONFLICT (id) DO UPDATE SET
            name=EXCLUDED.name,
            sector_label=EXCLUDED.sector_label,
            org_type=EXCLUDED.org_type,
            country=EXCLUDED.country,
            plan=EXCLUDED.plan,
            status=EXCLUDED.status,
            seats=EXCLUDED.seats,
            used_seats=EXCLUDED.used_seats,
            renews_on=EXCLUDED.renews_on,
            contact=EXCLUDED.contact,
            locations=EXCLUDED.locations,
            logo_url=COALESCE(EXCLUDED.logo_url, organizations.logo_url),
            cover_url=COALESCE(EXCLUDED.cover_url, organizations.cover_url),
            platform_members=EXCLUDED.platform_members,
            updated_at=NOW()`,
          [
            org.id,
            org.name,
            isPrimaryAnchor,
            org.industry,
            JSON.stringify([]),
            org.type,
            "generic",
            "1.0.0",
            org.country,
            "Africa/Accra",
            "",
            org.plan,
            org.status,
            org.seats,
            org.usedSeats,
            org.renewsOn,
            org.contact,
            JSON.stringify(org.locations ?? []),
            org.logoUrl ?? null,
            org.coverUrl ?? null,
            JSON.stringify({
              brandName: org.name,
              primary: "#D76909",
              accent: "#11924D",
              secondary: "#0E7A40",
              sidebarColor: "#0E7A40",
            }),
            JSON.stringify({}),
            `Welcome to ${org.name}.`,
            null,
            null,
            JSON.stringify(org.members ?? []),
          ],
        );
      }
    }

    // 2. Org units (active org + platform-level secondary org units only on global/platform writes)
    const peopleNameById = new Map(snapshot.people.map((p) => [p.id, `${p.firstName} ${p.lastName}`]));
    const activeUnitIds: string[] = [];

    for (let i = 0; i < snapshot.units.length; i++) {
      const u = snapshot.units[i];
      activeUnitIds.push(u.id);
      await client.query(
        `INSERT INTO org_units (id, organization_id, parent_id, name, kind, head_person_id, lead_name, headcount_target, archived, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET
           organization_id=EXCLUDED.organization_id, parent_id=EXCLUDED.parent_id,
           name=EXCLUDED.name, kind=EXCLUDED.kind, head_person_id=EXCLUDED.head_person_id,
           lead_name=EXCLUDED.lead_name, headcount_target=EXCLUDED.headcount_target,
           archived=EXCLUDED.archived, sort_order=EXCLUDED.sort_order`,
        [
          u.id,
          primaryId,
          u.parentId ?? null,
          u.name,
          u.kind,
          u.headId ?? null,
          u.headId ? peopleNameById.get(u.headId) ?? "" : "",
          u.headcountTarget ?? null,
          Boolean(u.archived),
          i,
        ],
      );
    }

    if (!isScopedTenantWrite) {
      for (const org of snapshot.platformOrgs) {
        if (org.id === primaryId) continue;
        const secUnitIds: string[] = [];
        for (let i = 0; i < (org.units ?? []).length; i++) {
          const u = org.units[i];
          secUnitIds.push(u.id);
          await client.query(
            `INSERT INTO org_units (id, organization_id, parent_id, name, kind, head_person_id, lead_name, headcount_target, archived, sort_order)
             VALUES ($1,$2,$3,$4,$5,NULL,$6,$7,FALSE,$8)
             ON CONFLICT (id) DO UPDATE SET
               organization_id=EXCLUDED.organization_id, parent_id=EXCLUDED.parent_id,
               name=EXCLUDED.name, kind=EXCLUDED.kind, lead_name=EXCLUDED.lead_name,
               headcount_target=EXCLUDED.headcount_target, sort_order=EXCLUDED.sort_order`,
            [u.id, org.id, u.parentId ?? null, u.name, u.kind, u.lead ?? "", u.headcount ?? 0, i],
          );
        }
        if (secUnitIds.length > 0) {
          await deleteMissing(client, "org_units", secUnitIds, "organization_id = $1 AND archived = FALSE", [org.id]);
        }
      }
    }

    // 3. People (delete removed people first so unique (organization_id, email / staff_id) never collides when re-adding)
    await client.query(`ALTER TABLE people ADD COLUMN IF NOT EXISTS ghana_card_number TEXT`);
    await client.query(`ALTER TABLE people ADD COLUMN IF NOT EXISTS date_of_birth TEXT`);
    await client.query(`ALTER TABLE people ADD COLUMN IF NOT EXISTS cv_file_name TEXT`);
    await client.query(`ALTER TABLE people ADD COLUMN IF NOT EXISTS cv_data_url TEXT`);
    await client.query(`ALTER TABLE people ADD COLUMN IF NOT EXISTS cv_mime_type TEXT`);
    await client.query(`ALTER TABLE people ADD COLUMN IF NOT EXISTS cv_uploaded_at TEXT`);
    await client.query(`ALTER TABLE people ADD COLUMN IF NOT EXISTS separated_at TEXT`);
    await client.query(`ALTER TABLE people ADD COLUMN IF NOT EXISTS custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb`);
    const personIds = snapshot.people.map((p) => p.id);
    await deleteMissing(client, "people", personIds, "organization_id = $1", [primaryId]);
    for (const p of snapshot.people) {
      await client.query(
        `INSERT INTO people (
          id, organization_id, staff_id, ghana_card_number, date_of_birth, first_name, last_name, sex, email, title, unit_id, role,
          supervisor_id, reviewer_id, hired_on, probation_ends, status, separated_at, potential,
          skills, credentials, history, phone, aspirations, mobility, avatar_data_url,
          cv_file_name, cv_data_url, cv_mime_type, cv_uploaded_at,
          education, prior_employment, documents, custom_fields, leadership_potential, grade_id
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36
        )
        ON CONFLICT (id) DO UPDATE SET
          organization_id=EXCLUDED.organization_id, staff_id=EXCLUDED.staff_id,
          ghana_card_number=EXCLUDED.ghana_card_number, date_of_birth=EXCLUDED.date_of_birth,
          first_name=EXCLUDED.first_name, last_name=EXCLUDED.last_name, sex=EXCLUDED.sex, email=EXCLUDED.email,
          title=EXCLUDED.title, unit_id=EXCLUDED.unit_id, role=EXCLUDED.role,
          supervisor_id=EXCLUDED.supervisor_id, reviewer_id=EXCLUDED.reviewer_id,
          hired_on=EXCLUDED.hired_on, probation_ends=EXCLUDED.probation_ends,
          status=EXCLUDED.status, separated_at=EXCLUDED.separated_at, potential=EXCLUDED.potential, skills=EXCLUDED.skills,
          credentials=EXCLUDED.credentials, history=EXCLUDED.history, phone=EXCLUDED.phone,
          aspirations=EXCLUDED.aspirations, mobility=EXCLUDED.mobility,
          avatar_data_url=EXCLUDED.avatar_data_url,
          cv_file_name=EXCLUDED.cv_file_name, cv_data_url=EXCLUDED.cv_data_url,
          cv_mime_type=EXCLUDED.cv_mime_type, cv_uploaded_at=EXCLUDED.cv_uploaded_at,
          education=EXCLUDED.education,
          prior_employment=EXCLUDED.prior_employment, documents=EXCLUDED.documents,
          custom_fields=EXCLUDED.custom_fields,
          leadership_potential=EXCLUDED.leadership_potential, grade_id=EXCLUDED.grade_id`,
        [
          p.id, primaryId, p.staffId, p.ghanaCardNumber ?? null, p.dateOfBirth ?? null, p.firstName, p.lastName, p.sex ?? null, p.email, p.title, p.unitId, p.role,
          p.supervisorId ?? null, p.reviewerId ?? null, p.hiredOn, p.probationEnds ?? null,
          p.status, p.separatedAt ?? null, p.potential, JSON.stringify(p.skills ?? []), JSON.stringify(p.credentials ?? []),
          JSON.stringify(p.history ?? []), p.phone ?? null, p.aspirations ?? null, p.mobility ?? null,
          p.avatarDataUrl ?? null, p.cvFileName ?? null, p.cvDataUrl ?? null, p.cvMimeType ?? null, p.cvUploadedAt ?? null,
          JSON.stringify(p.education ?? []), JSON.stringify(p.priorEmployment ?? []),
          JSON.stringify(p.documents ?? []), JSON.stringify(p.customFields ?? {}), p.leadershipPotential ?? null, p.gradeId ?? null,
        ],
      );
    }

    // 4. Users (remove obsolete users first so unique username / portal_code never collides)
    const knownOrgIds = new Set<string>(orgIds);
    const hatsByUser = new Map((snapshot.hats ?? []).map((h) => [h.userId, h.hats]));
    const noticePrefByUser = new Map((snapshot.noticePrefs ?? []).map((n) => [n.userId, n]));
    const userIds = snapshot.users.map((u) => u.id);
    await deleteMissing(client, "users", userIds);
    for (const u of snapshot.users) {
      const userOrgId = u.platformRole
        ? null
        : u.linkedOrgId && knownOrgIds.has(u.linkedOrgId)
          ? u.linkedOrgId
          : dbPrimaryWorkspaceId;
      await client.query(
        `INSERT INTO users (
          id, organization_id, person_id, username, email, password_hash, role, display_name,
          failed_attempts, locked_until, portal_code, avatar_data_url, blocked, blocked_reason,
          platform_role, mfa_enabled, prefs, hats, notice_prefs, session_version
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20
        )
        ON CONFLICT (id) DO UPDATE SET
          organization_id=EXCLUDED.organization_id, person_id=EXCLUDED.person_id,
          username=EXCLUDED.username, email=EXCLUDED.email, password_hash=EXCLUDED.password_hash,
          role=EXCLUDED.role, display_name=EXCLUDED.display_name, failed_attempts=EXCLUDED.failed_attempts,
          locked_until=EXCLUDED.locked_until, portal_code=EXCLUDED.portal_code,
          avatar_data_url=EXCLUDED.avatar_data_url, blocked=EXCLUDED.blocked,
          blocked_reason=EXCLUDED.blocked_reason, platform_role=EXCLUDED.platform_role,
          mfa_enabled=EXCLUDED.mfa_enabled, prefs=EXCLUDED.prefs, hats=EXCLUDED.hats,
          notice_prefs=EXCLUDED.notice_prefs, session_version=EXCLUDED.session_version`,
        [
          u.id,
          userOrgId,
          u.personId ?? null,
          u.username,
          u.email,
          u.passwordHash,
          u.role,
          u.displayName,
          u.failedAttempts ?? 0,
          u.lockedUntil ?? null,
          u.portalCode ?? null,
          u.avatarDataUrl ?? null,
          Boolean(u.blocked),
          u.blockedReason ?? null,
          u.platformRole ?? null,
          Boolean(u.mfaEnabled),
          JSON.stringify({
            ...(snapshot.prefs?.[u.id] ?? {}),
            ...(u.mfaSecret ? { __mfaSecret: u.mfaSecret } : {}),
            ...(u.mfaBackupCodes?.length ? { __mfaBackupCodes: u.mfaBackupCodes } : {}),
            ...(u.platformPermissions?.length ? { __platformPermissions: u.platformPermissions } : {}),
            ...(u.personalCategory ? { __personalCategory: u.personalCategory } : {}),
            ...(u.pendingOrgName ? { __pendingOrgName: u.pendingOrgName } : {}),
            ...(u.pendingJobTitle ? { __pendingJobTitle: u.pendingJobTitle } : {}),
            ...(u.linkedOrgId ? { __linkedOrgId: u.linkedOrgId } : {}),
            ...(u.joinApprovalStatus ? { __joinApprovalStatus: u.joinApprovalStatus } : {}),
            ...(u.joinRequestedAt ? { __joinRequestedAt: u.joinRequestedAt } : {}),
            ...(u.joinReviewedBy ? { __joinReviewedBy: u.joinReviewedBy } : {}),
            ...(u.joinReviewedAt ? { __joinReviewedAt: u.joinReviewedAt } : {}),
            ...(u.joinRejectionReason ? { __joinRejectionReason: u.joinRejectionReason } : {}),
            ...(u.isTestAccount ? { __isTestAccount: true } : {}),
            ...(u.testInstitutionName ? { __testInstitutionName: u.testInstitutionName } : {}),
            ...(u.expiresAt ? { __expiresAt: u.expiresAt } : {}),
            ...(u.testNotes ? { __testNotes: u.testNotes } : {}),
            ...(u.sex === "male" || u.sex === "female" ? { __sex: u.sex } : {}),
          }),
          JSON.stringify(hatsByUser.get(u.id) ?? []),
          noticePrefByUser.has(u.id) ? JSON.stringify(noticePrefByUser.get(u.id)) : null,
          asNum(u.sessionVersion, 0),
        ],
      );
    }

    // 5. Leave domain
    await client.query(`DELETE FROM leave_types WHERE organization_id = $1`, [primaryId]);
    for (let i = 0; i < snapshot.leaveTypes.length; i++) {
      const lt = snapshot.leaveTypes[i];
      await client.query(
        `INSERT INTO leave_types (
          organization_id, key, name, paid, requires_attachment, entitlement, accrual,
          carry_max, carry_allowed, probation_restricted, exclude_weekends, min_notice_days,
          max_days_per_request, min_service_months, requires_reliever, protected, sort_order
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          primaryId, lt.key, lt.name, lt.paid, lt.requiresAttachment, lt.entitlement, lt.accrual,
          lt.carryMax, lt.carryAllowed, lt.probationRestricted, lt.excludeWeekends, lt.minNoticeDays,
          lt.maxDaysPerRequest, lt.minServiceMonths, lt.requiresReliever, lt.protected, i,
        ],
      );
    }

    await client.query(`DELETE FROM holidays WHERE organization_id = $1`, [primaryId]);
    for (const h of snapshot.holidays) {
      await client.query(`INSERT INTO holidays (organization_id, date, name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [primaryId, h.date, h.name]);
    }

    await deleteMissing(client, "blackouts", snapshot.blackouts.map((b) => b.id), "organization_id = $1", [primaryId]);
    for (const b of snapshot.blackouts) {
      await client.query(
        `INSERT INTO blackouts (id, organization_id, unit_id, start_date, end_date, reason, min_staff)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET unit_id=EXCLUDED.unit_id, start_date=EXCLUDED.start_date, end_date=EXCLUDED.end_date, reason=EXCLUDED.reason, min_staff=EXCLUDED.min_staff`,
        [b.id, primaryId, b.unitId ?? null, b.start, b.end, b.reason, b.minStaff],
      );
    }

    await client.query(`DELETE FROM leave_balances WHERE organization_id = $1`, [primaryId]);
    for (const b of snapshot.balances) {
      await client.query(
        `INSERT INTO leave_balances (organization_id, person_id, type_key, year, opening, carried, used, encashed)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (organization_id, person_id, type_key, year) DO UPDATE SET opening=EXCLUDED.opening, carried=EXCLUDED.carried, used=EXCLUDED.used, encashed=EXCLUDED.encashed`,
        [primaryId, b.personId, b.typeKey, b.year, b.opening, b.carried, b.used, b.encashed],
      );
    }

    await deleteMissing(client, "leave_requests", snapshot.requests.map((r) => r.id), "organization_id = $1", [primaryId]);
    for (let i = 0; i < snapshot.requests.length; i++) {
      const r = snapshot.requests[i];
      await client.query(
        `INSERT INTO leave_requests (
          id, organization_id, person_id, type_key, start_date, end_date, days, half_day,
          reason, handoff, reliever_id, attachment_name, status, steps, submitted_at,
          return_confirmed_at, pause_kpi, balance_posted, sort_order
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        ON CONFLICT (id) DO UPDATE SET
          person_id=EXCLUDED.person_id, type_key=EXCLUDED.type_key, start_date=EXCLUDED.start_date,
          end_date=EXCLUDED.end_date, days=EXCLUDED.days, half_day=EXCLUDED.half_day,
          reason=EXCLUDED.reason, handoff=EXCLUDED.handoff, reliever_id=EXCLUDED.reliever_id,
          attachment_name=EXCLUDED.attachment_name, status=EXCLUDED.status, steps=EXCLUDED.steps,
          submitted_at=EXCLUDED.submitted_at, return_confirmed_at=EXCLUDED.return_confirmed_at,
          pause_kpi=EXCLUDED.pause_kpi, balance_posted=EXCLUDED.balance_posted, sort_order=EXCLUDED.sort_order`,
        [
          r.id, primaryId, r.personId, r.typeKey, r.start, r.end, r.days, r.halfDay,
          r.reason, JSON.stringify(r.handoff ?? {}), r.relieverId ?? null, r.attachmentName ?? null,
          r.status, JSON.stringify(r.steps ?? []), r.submittedAt ?? null,
          r.returnConfirmedAt ?? null, r.pauseKpi, Boolean(r.balancePosted), i,
        ],
      );
    }

    // 6. Performance domain
    await deleteMissing(client, "kpis", snapshot.kpis.map((k) => k.id), "organization_id = $1", [primaryId]);
    await deleteMissing(client, "goals", snapshot.goals.map((g) => g.id), "organization_id = $1", [primaryId]);
    await deleteMissing(client, "objectives", snapshot.objectives.map((o) => o.id), "organization_id = $1", [primaryId]);

    for (const o of snapshot.objectives) {
      await client.query(
        `INSERT INTO objectives (id, organization_id, title, pillar, year, progress, owner)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, pillar=EXCLUDED.pillar, year=EXCLUDED.year, progress=EXCLUDED.progress, owner=EXCLUDED.owner`,
        [o.id, primaryId, o.title, o.pillar, o.year, o.progress, o.owner],
      );
    }
    for (const g of snapshot.goals) {
      await client.query(
        `INSERT INTO goals (id, organization_id, person_id, objective_id, title, pillar, category, year, status, readiness)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET objective_id=EXCLUDED.objective_id, title=EXCLUDED.title, pillar=EXCLUDED.pillar, category=EXCLUDED.category, year=EXCLUDED.year, status=EXCLUDED.status, readiness=EXCLUDED.readiness`,
        [g.id, primaryId, g.personId, g.objectiveId ?? null, g.title, g.pillar, g.category, g.year, g.status, Boolean(g.readiness)],
      );
    }
    for (const k of snapshot.kpis) {
      await client.query(
        `INSERT INTO kpis (id, organization_id, goal_id, person_id, name, category, weight, target, actual, unit, direction, period)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, weight=EXCLUDED.weight, target=EXCLUDED.target, actual=EXCLUDED.actual, unit=EXCLUDED.unit, direction=EXCLUDED.direction, period=EXCLUDED.period`,
        [k.id, primaryId, k.goalId, k.personId, k.name, k.category, k.weight, k.target, k.actual, k.unit, k.direction, k.period],
      );
    }

    await client.query(`ALTER TABLE appraisals ADD COLUMN IF NOT EXISTS employee_acceptance TEXT`);
    await client.query(`ALTER TABLE appraisals ADD COLUMN IF NOT EXISTS employee_accepted_at TEXT`);
    await client.query(`ALTER TABLE appraisals ADD COLUMN IF NOT EXISTS employee_acceptance_note TEXT`);
    await deleteMissing(client, "appraisals", snapshot.appraisals.map((a) => a.id), "organization_id = $1", [primaryId]);
    for (const a of snapshot.appraisals) {
      await client.query(
        `INSERT INTO appraisals (
          id, organization_id, person_id, cycle, stage, self_score, self_comments,
          manager_score, manager_comments, reviewer_score, reviewer_comments,
          hr_comments, executive_comments, final_score, grade,
          employee_acceptance, employee_accepted_at, employee_acceptance_note
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        ON CONFLICT (id) DO UPDATE SET
          stage=EXCLUDED.stage, self_score=EXCLUDED.self_score, self_comments=EXCLUDED.self_comments,
          manager_score=EXCLUDED.manager_score, manager_comments=EXCLUDED.manager_comments,
          reviewer_score=EXCLUDED.reviewer_score, reviewer_comments=EXCLUDED.reviewer_comments,
          hr_comments=EXCLUDED.hr_comments, executive_comments=EXCLUDED.executive_comments,
          final_score=EXCLUDED.final_score, grade=EXCLUDED.grade,
          employee_acceptance=EXCLUDED.employee_acceptance,
          employee_accepted_at=EXCLUDED.employee_accepted_at,
          employee_acceptance_note=EXCLUDED.employee_acceptance_note`,
        [
          a.id, primaryId, a.personId, a.cycle, a.stage,
          a.selfScore ?? null, a.selfComments ?? null,
          a.managerScore ?? null, a.managerComments ?? null,
          a.reviewerScore ?? null, a.reviewerComments ?? null,
          a.hrComments ?? null, a.executiveComments ?? null,
          a.finalScore ?? null, a.grade ?? null,
          a.employeeAcceptance ?? null, a.employeeAcceptedAt ?? null, a.employeeAcceptanceNote ?? null,
        ],
      );
    }

    await deleteMissing(client, "checkins", snapshot.checkins.map((c) => c.id), "organization_id = $1", [primaryId]);
    for (const c of snapshot.checkins) {
      await client.query(
        `INSERT INTO checkins (id, organization_id, person_id, manager_id, date, kind, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET date=EXCLUDED.date, kind=EXCLUDED.kind, notes=EXCLUDED.notes`,
        [c.id, primaryId, c.personId, c.managerId, c.date, c.kind, c.notes],
      );
    }

    // 7. Succession, career & talent domain
    await deleteMissing(client, "job_grades", snapshot.grades.map((g) => g.id), "organization_id = $1", [primaryId]);
    await deleteMissing(client, "job_families", snapshot.families.map((f) => f.id), "organization_id = $1", [primaryId]);
    for (const f of snapshot.families) {
      await client.query(
        `INSERT INTO job_families (id, organization_id, name, description) VALUES ($1,$2,$3,$4)
         ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description`,
        [f.id, primaryId, f.name, f.description],
      );
    }
    for (const g of snapshot.grades) {
      await client.query(
        `INSERT INTO job_grades (id, organization_id, name, level, family_id) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, level=EXCLUDED.level, family_id=EXCLUDED.family_id`,
        [g.id, primaryId, g.name, g.level, g.familyId],
      );
    }

    await deleteMissing(client, "competencies", snapshot.competencies.map((c) => c.id), "organization_id = $1", [primaryId]);
    for (const c of snapshot.competencies) {
      await client.query(
        `INSERT INTO competencies (id, organization_id, key, name, category, description, source) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET key=EXCLUDED.key, name=EXCLUDED.name, category=EXCLUDED.category, description=EXCLUDED.description, source=EXCLUDED.source`,
        [c.id, primaryId, c.key, c.name, c.category, c.description, c.source],
      );
    }

    await deleteMissing(client, "competency_ratings", snapshot.competencyRatings.map((r) => r.id), "organization_id = $1", [primaryId]);
    await deleteMissing(client, "development_plans", snapshot.developmentPlans.map((d) => d.id), "organization_id = $1", [primaryId]);
    await deleteMissing(client, "appointments", snapshot.appointments.map((a) => a.id), "organization_id = $1", [primaryId]);
    await deleteMissing(client, "transfer_tasks", snapshot.transfers.map((t) => t.id), "organization_id = $1", [primaryId]);
    await deleteMissing(client, "critical_roles", snapshot.roles.map((r) => r.id), "organization_id = $1", [primaryId]);

    for (const r of snapshot.roles) {
      await client.query(
        `INSERT INTO critical_roles (
          id, organization_id, title, holder_id, unit_id, impact, vacancy,
          requirements, successors, emergency_note, description, responsibilities,
          grade_id, family_id, criticality, retirement_risk, replacement, succession_history
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        ON CONFLICT (id) DO UPDATE SET
          title=EXCLUDED.title, holder_id=EXCLUDED.holder_id, unit_id=EXCLUDED.unit_id,
          impact=EXCLUDED.impact, vacancy=EXCLUDED.vacancy, requirements=EXCLUDED.requirements,
          successors=EXCLUDED.successors, emergency_note=EXCLUDED.emergency_note,
          description=EXCLUDED.description, responsibilities=EXCLUDED.responsibilities,
          grade_id=EXCLUDED.grade_id, family_id=EXCLUDED.family_id, criticality=EXCLUDED.criticality,
          retirement_risk=EXCLUDED.retirement_risk, replacement=EXCLUDED.replacement,
          succession_history=EXCLUDED.succession_history`,
        [
          r.id, primaryId, r.title, r.holderId ?? null, r.unitId, r.impact, r.vacancy,
          JSON.stringify(r.requirements ?? []), JSON.stringify(r.successors ?? []),
          r.emergencyNote ?? null, r.description ?? null, JSON.stringify(r.responsibilities ?? []),
          r.gradeId ?? null, r.familyId ?? null, r.criticality ?? null,
          r.retirementRisk ?? null, r.replacement ?? null, JSON.stringify(r.successionHistory ?? []),
        ],
      );
    }

    for (const r of snapshot.competencyRatings) {
      await client.query(
        `INSERT INTO competency_ratings (id, organization_id, person_id, role_id, key, level, assessed_on, assessor, status, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET level=EXCLUDED.level, assessed_on=EXCLUDED.assessed_on, assessor=EXCLUDED.assessor, status=EXCLUDED.status, notes=EXCLUDED.notes`,
        [r.id, primaryId, r.personId, r.roleId, r.key, r.level, r.assessedOn, r.assessor, r.status, r.notes ?? null],
      );
    }

    for (const d of snapshot.developmentPlans) {
      await client.query(
        `INSERT INTO development_plans (id, organization_id, person_id, role_id, kind, title, status, progress, due, milestone, feedback)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status, progress=EXCLUDED.progress, due=EXCLUDED.due, milestone=EXCLUDED.milestone, feedback=EXCLUDED.feedback`,
        [d.id, primaryId, d.personId, d.roleId, d.kind, d.title, d.status, d.progress, d.due ?? null, d.milestone ?? null, d.feedback ?? null],
      );
    }

    for (const a of snapshot.appointments) {
      await client.query(
        `INSERT INTO appointments (id, organization_id, role_id, status, candidate_ids, appointed_id, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status, candidate_ids=EXCLUDED.candidate_ids, appointed_id=EXCLUDED.appointed_id, note=EXCLUDED.note`,
        [a.id, primaryId, a.roleId, a.status, JSON.stringify(a.candidateIds ?? []), a.appointedId ?? null, a.note],
      );
    }

    for (const t of snapshot.transfers) {
      await client.query(
        `INSERT INTO transfer_tasks (id, organization_id, role_id, person_id, task, done)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO UPDATE SET task=EXCLUDED.task, done=EXCLUDED.done`,
        [t.id, primaryId, t.roleId, t.personId, t.task, t.done],
      );
    }

    const assignedTasks = snapshot.tasks ?? [];
    await deleteMissing(client, "assigned_tasks", assignedTasks.map((t) => t.id), "organization_id = $1", [primaryId]);
    for (const t of assignedTasks) {
      await client.query(
        `INSERT INTO assigned_tasks (
           id, organization_id, title, description, assignee_person_id, assigned_by_user_id,
           assigned_by_name, unit_id, category, priority, status, due_date, created_at,
           started_at, completed_at, completion_note, on_time
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         ON CONFLICT (id) DO UPDATE SET
           title=EXCLUDED.title,
           description=EXCLUDED.description,
           assignee_person_id=EXCLUDED.assignee_person_id,
           unit_id=EXCLUDED.unit_id,
           category=EXCLUDED.category,
           priority=EXCLUDED.priority,
           status=EXCLUDED.status,
           due_date=EXCLUDED.due_date,
           started_at=EXCLUDED.started_at,
           completed_at=EXCLUDED.completed_at,
           completion_note=EXCLUDED.completion_note,
           on_time=EXCLUDED.on_time`,
        [
          t.id,
          primaryId,
          t.title,
          t.description ?? "",
          t.assigneePersonId,
          t.assignedByUserId,
          t.assignedByName ?? "",
          t.unitId ?? null,
          t.category ?? "operations",
          t.priority ?? "normal",
          t.status ?? "pending",
          t.dueDate ?? null,
          t.createdAt,
          t.startedAt ?? null,
          t.completedAt ?? null,
          t.completionNote ?? null,
          typeof t.onTime === "boolean" ? t.onTime : null,
        ],
      );
    }

    await client.query(`DELETE FROM nine_box WHERE organization_id = $1`, [primaryId]);
    for (const n of snapshot.nineBox) {
      await client.query(
        `INSERT INTO nine_box (organization_id, person_id, performance, potential, note) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (organization_id, person_id) DO UPDATE SET performance=EXCLUDED.performance, potential=EXCLUDED.potential, note=EXCLUDED.note`,
        [primaryId, n.personId, n.performance, n.potential, n.note],
      );
    }

    await deleteMissing(client, "delegations", snapshot.delegations.map((d) => d.id), "organization_id = $1", [primaryId]);
    for (const d of snapshot.delegations) {
      await client.query(
        `INSERT INTO delegations (id, organization_id, from_id, to_id, start_date, end_date, scope) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET start_date=EXCLUDED.start_date, end_date=EXCLUDED.end_date, scope=EXCLUDED.scope`,
        [d.id, primaryId, d.fromId, d.toId, d.start, d.end, d.scope],
      );
    }

    await deleteMissing(client, "pips", snapshot.pips.map((p) => p.id), "organization_id = $1", [primaryId]);
    for (const p of snapshot.pips) {
      await client.query(
        `INSERT INTO pips (id, organization_id, person_id, manager_id, start_date, end_date, reason, targets, outcome) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE SET outcome=EXCLUDED.outcome, targets=EXCLUDED.targets, reason=EXCLUDED.reason`,
        [p.id, primaryId, p.personId, p.managerId, p.start, p.end, p.reason, p.targets, p.outcome],
      );
    }

    await deleteMissing(client, "assessments", snapshot.assessments.map((a) => a.id), "organization_id = $1", [primaryId]);
    for (const a of snapshot.assessments) {
      await client.query(
        `INSERT INTO assessments (id, organization_id, person_id, role_id, kind, category, score, date, notes, assessor, status, evidence)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (id) DO UPDATE SET score=EXCLUDED.score, notes=EXCLUDED.notes, status=EXCLUDED.status, evidence=EXCLUDED.evidence`,
        [a.id, primaryId, a.personId, a.roleId ?? null, a.kind, a.category ?? null, a.score, a.date, a.notes, a.assessor ?? null, a.status ?? null, a.evidence ?? null],
      );
    }

    await deleteMissing(client, "feedback_360", snapshot.feedback360.map((f) => f.id), "organization_id = $1", [primaryId]);
    for (const f of snapshot.feedback360) {
      await client.query(
        `INSERT INTO feedback_360 (id, organization_id, subject_id, rater_id, relationship, score, comments)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET score=EXCLUDED.score, comments=EXCLUDED.comments`,
        [f.id, primaryId, f.subjectId, f.raterId, f.relationship, f.score, f.comments],
      );
    }

    await deleteMissing(client, "surveys", snapshot.surveys.map((s) => s.id), "organization_id = $1", [primaryId]);
    for (const s of snapshot.surveys) {
      await client.query(
        `INSERT INTO surveys (id, organization_id, title, question, responses) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, question=EXCLUDED.question, responses=EXCLUDED.responses`,
        [s.id, primaryId, s.title, s.question, JSON.stringify(s.responses ?? [])],
      );
    }

    await client.query(`ALTER TABLE promotions ADD COLUMN IF NOT EXISTS letter_name TEXT`);
    await client.query(`ALTER TABLE promotions ADD COLUMN IF NOT EXISTS letter_data_url TEXT`);
    await client.query(`ALTER TABLE promotions ADD COLUMN IF NOT EXISTS letter_body TEXT`);
    await client.query(`ALTER TABLE promotions ADD COLUMN IF NOT EXISTS submitted_at TEXT`);
    await client.query(`ALTER TABLE promotions ADD COLUMN IF NOT EXISTS submitted_by_user_id TEXT`);
    await client.query(`ALTER TABLE promotions ADD COLUMN IF NOT EXISTS reviewed_by TEXT`);
    await client.query(`ALTER TABLE promotions ADD COLUMN IF NOT EXISTS reviewed_at TEXT`);
    await client.query(`ALTER TABLE promotions ADD COLUMN IF NOT EXISTS sent_to_employee_at TEXT`);
    await client.query(`ALTER TABLE promotions ADD COLUMN IF NOT EXISTS employee_acknowledged_at TEXT`);
    await deleteMissing(client, "promotions", snapshot.promotions.map((p) => p.id), "organization_id = $1", [primaryId]);
    for (const p of snapshot.promotions) {
      await client.query(
        `INSERT INTO promotions (
          id, organization_id, person_id, from_title, to_title, status, eligibility, notes,
          letter_name, letter_data_url, letter_body, submitted_at, submitted_by_user_id, reviewed_by, reviewed_at,
          sent_to_employee_at, employee_acknowledged_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
        ON CONFLICT (id) DO UPDATE SET
          status=EXCLUDED.status,
          eligibility=EXCLUDED.eligibility,
          notes=EXCLUDED.notes,
          letter_name=EXCLUDED.letter_name,
          letter_data_url=EXCLUDED.letter_data_url,
          letter_body=EXCLUDED.letter_body,
          submitted_at=EXCLUDED.submitted_at,
          submitted_by_user_id=EXCLUDED.submitted_by_user_id,
          reviewed_by=EXCLUDED.reviewed_by,
          reviewed_at=EXCLUDED.reviewed_at,
          sent_to_employee_at=EXCLUDED.sent_to_employee_at,
          employee_acknowledged_at=EXCLUDED.employee_acknowledged_at`,
        [
          p.id, primaryId, p.personId, p.fromTitle, p.toTitle, p.status, p.eligibility, p.notes,
          p.letterName ?? null, p.letterDataUrl ?? null, p.letterBody ?? null,
          p.submittedAt ?? null, p.submittedByUserId ?? null, p.reviewedBy ?? null, p.reviewedAt ?? null,
          p.sentToEmployeeAt ?? null, p.employeeAcknowledgedAt ?? null,
        ],
      );
    }

    // Imported historical reports & analytics (schema-free)
    await client.query(
      `CREATE TABLE IF NOT EXISTS imported_reports (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        title TEXT NOT NULL,
        file_name TEXT NOT NULL,
        file_format TEXT NOT NULL DEFAULT 'csv',
        sheet_name TEXT,
        report_year INTEGER,
        detected_years JSONB NOT NULL DEFAULT '[]'::jsonb,
        row_count INTEGER NOT NULL DEFAULT 0,
        headers JSONB NOT NULL DEFAULT '[]'::jsonb,
        columns_meta JSONB NOT NULL DEFAULT '[]'::jsonb,
        rows JSONB NOT NULL DEFAULT '[]'::jsonb,
        insights JSONB NOT NULL DEFAULT '[]'::jsonb,
        uploaded_by TEXT NOT NULL,
        uploaded_at TEXT NOT NULL,
        notes TEXT
      )`,
    );
    const importedReports = snapshot.importedReports ?? [];
    await deleteMissing(client, "imported_reports", importedReports.map((r) => r.id), "organization_id = $1", [primaryId]);
    for (const r of importedReports) {
      await client.query(
        `INSERT INTO imported_reports (
          id, organization_id, title, file_name, file_format, sheet_name, report_year,
          detected_years, row_count, headers, columns_meta, rows, insights, uploaded_by, uploaded_at, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        ON CONFLICT (id) DO UPDATE SET
          title=EXCLUDED.title, file_name=EXCLUDED.file_name, file_format=EXCLUDED.file_format,
          sheet_name=EXCLUDED.sheet_name, report_year=EXCLUDED.report_year,
          detected_years=EXCLUDED.detected_years, row_count=EXCLUDED.row_count,
          headers=EXCLUDED.headers, columns_meta=EXCLUDED.columns_meta, rows=EXCLUDED.rows,
          insights=EXCLUDED.insights, uploaded_by=EXCLUDED.uploaded_by, uploaded_at=EXCLUDED.uploaded_at, notes=EXCLUDED.notes`,
        [
          r.id,
          primaryId,
          r.title,
          r.fileName,
          r.fileFormat || "csv",
          r.sheetName ?? null,
          r.reportYear ?? null,
          JSON.stringify(r.detectedYears ?? []),
          r.rowCount ?? 0,
          JSON.stringify(r.headers ?? []),
          JSON.stringify(r.columnsMeta ?? []),
          JSON.stringify(r.rows ?? []),
          JSON.stringify(r.insights ?? []),
          r.uploadedBy,
          r.uploadedAt,
          r.notes ?? null,
        ],
      );
    }

    await client.query(`DELETE FROM talent_pool WHERE organization_id = $1`, [primaryId]);
    for (const t of snapshot.talentPool) {
      await client.query(
        `INSERT INTO talent_pool (organization_id, person_id, pool, reason) VALUES ($1,$2,$3,$4)
         ON CONFLICT (organization_id, person_id) DO UPDATE SET pool=EXCLUDED.pool, reason=EXCLUDED.reason`,
        [primaryId, t.personId, t.pool, t.reason],
      );
    }

    await deleteMissing(client, "succession_cycles", snapshot.cycles.map((c) => c.id), "organization_id = $1", [primaryId]);
    for (const c of snapshot.cycles) {
      await client.query(
        `INSERT INTO succession_cycles (id, organization_id, name, period, objective, status, position_ids, indicators, opened_on, approved_on, created_by_role, approval_required)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, period=EXCLUDED.period, objective=EXCLUDED.objective, status=EXCLUDED.status, position_ids=EXCLUDED.position_ids, indicators=EXCLUDED.indicators, approved_on=EXCLUDED.approved_on, created_by_role=EXCLUDED.created_by_role, approval_required=EXCLUDED.approval_required`,
        [
          c.id,
          primaryId,
          c.name,
          c.period,
          c.objective,
          c.status,
          JSON.stringify(c.positionIds ?? []),
          JSON.stringify(c.indicators ?? []),
          c.openedOn,
          c.approvedOn ?? null,
          c.createdByRole ?? null,
          Boolean(c.approvalRequired),
        ],
      );
    }

    await client.query(`ALTER TABLE training_courses ADD COLUMN IF NOT EXISTS image_data_url TEXT`);
    await client.query(`ALTER TABLE training_courses ADD COLUMN IF NOT EXISTS description TEXT`);
    await deleteMissing(client, "training_courses", snapshot.courses.map((c) => c.id), "organization_id = $1", [primaryId]);
    for (const c of snapshot.courses) {
      await client.query(
        `INSERT INTO training_courses (id, organization_id, title, category, provider, description, image_data_url, starts_on, ends_on, budget, seats, enrolments)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (id) DO UPDATE SET
           title=EXCLUDED.title,
           category=EXCLUDED.category,
           provider=EXCLUDED.provider,
           description=EXCLUDED.description,
           image_data_url=EXCLUDED.image_data_url,
           starts_on=EXCLUDED.starts_on,
           ends_on=EXCLUDED.ends_on,
           enrolments=EXCLUDED.enrolments,
           seats=EXCLUDED.seats,
           budget=EXCLUDED.budget`,
        [c.id, primaryId, c.title, c.category, c.provider, c.description ?? null, c.imageDataUrl ?? null, c.startsOn, c.endsOn, c.budget, c.seats, JSON.stringify(c.enrolments ?? [])],
      );
    }

    await deleteMissing(client, "career_paths", snapshot.paths.map((p) => p.id), "organization_id = $1", [primaryId]);
    for (const p of snapshot.paths) {
      await client.query(
        `INSERT INTO career_paths (id, organization_id, name, family_id, rungs) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, rungs=EXCLUDED.rungs`,
        [p.id, primaryId, p.name, p.familyId, JSON.stringify(p.rungs ?? [])],
      );
    }

    await deleteMissing(client, "readiness_log", snapshot.readinessLog.map((r) => r.id), "organization_id = $1", [primaryId]);
    for (const r of snapshot.readinessLog) {
      await client.query(
        `INSERT INTO readiness_log (id, organization_id, role_id, person_id, band, status, note, at, actor)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [r.id, primaryId, r.roleId, r.personId, r.band, r.status, r.note, r.at, r.actor],
      );
    }

    // 8. Engagement, communication, AI, notices, invites, platform
    await deleteMissing(client, "kudos", snapshot.kudos.map((k) => k.id), "organization_id = $1", [primaryId]);
    for (const k of snapshot.kudos) {
      await client.query(
        `INSERT INTO kudos (id, organization_id, to_id, from_id, badge, message, points, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO NOTHING`,
        [k.id, primaryId, k.toId, k.fromId, k.badge, k.message, k.points, k.at],
      );
    }

    await deleteMissing(client, "wellbeing_notes", snapshot.wellbeing.map((w) => w.id), "organization_id = $1", [primaryId]);
    for (const w of snapshot.wellbeing) {
      await client.query(
        `INSERT INTO wellbeing_notes (id, organization_id, person_id, kind, body, at) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO NOTHING`,
        [w.id, primaryId, w.personId ?? null, w.kind, w.body, w.at],
      );
    }

    await deleteMissing(client, "ai_items", snapshot.ai.map((a) => a.id), "organization_id = $1", [primaryId]);
    for (const a of snapshot.ai) {
      await client.query(
        `INSERT INTO ai_items (id, organization_id, kind, title, summary, reasoning, confidence, sources, status, related_id, suggestion, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status, suggestion=EXCLUDED.suggestion`,
        [
          a.id, primaryId, a.kind, a.title, a.summary, JSON.stringify(a.reasoning ?? []),
          a.confidence, JSON.stringify(a.sources ?? []), a.status, a.relatedId ?? null,
          a.suggestion ? JSON.stringify(a.suggestion) : null, a.createdAt,
        ],
      );
    }

    const userOrgMap = new Map(
      snapshot.users.map((u) => [
        u.id,
        u.platformRole
          ? null
          : u.linkedOrgId && knownOrgIds.has(u.linkedOrgId)
            ? u.linkedOrgId
            : dbPrimaryWorkspaceId,
      ]),
    );
    const validNotices = snapshot.notices.filter((n) => userOrgMap.has(n.userId));
    await deleteMissing(client, "notices", validNotices.map((n) => n.id));
    for (const n of validNotices) {
      await client.query(
        `INSERT INTO notices (id, organization_id, user_id, title, body, at, read, href) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO UPDATE SET read=EXCLUDED.read, title=EXCLUDED.title, body=EXCLUDED.body, href=EXCLUDED.href`,
        [n.id, userOrgMap.get(n.userId) ?? null, n.userId, n.title, n.body, n.at, Boolean(n.read), n.href ?? null],
      );
    }

    const validMessages = (snapshot.messages ?? []).filter(
      (m) => userOrgMap.has(m.fromUserId) && (userOrgMap.has(m.toUserId) || m.toUserId.startsWith("person:")),
    );
    await deleteMissing(client, "direct_messages", validMessages.map((m) => m.id), "organization_id = $1", [primaryId]);
    for (const m of validMessages) {
      await client.query(
        `INSERT INTO direct_messages (id, organization_id, from_user_id, to_user_id, body, at, read, attachments) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO UPDATE SET read=EXCLUDED.read, attachments=EXCLUDED.attachments`,
        [m.id, primaryId, m.fromUserId, m.toUserId, m.body, m.at, Boolean(m.read), JSON.stringify(m.attachments ?? [])],
      );
    }

    await deleteMissing(client, "invites", (snapshot.invites ?? []).map((i) => i.id), "organization_id = $1", [primaryId]);
    for (const inv of snapshot.invites ?? []) {
      await client.query(
        `INSERT INTO invites (id, organization_id, token, email, role, unit_id, supervisor_id, title, status, created_at, sent_at, registered_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (id) DO UPDATE SET role=EXCLUDED.role, unit_id=EXCLUDED.unit_id, supervisor_id=EXCLUDED.supervisor_id, title=EXCLUDED.title, status=EXCLUDED.status, sent_at=EXCLUDED.sent_at, registered_user_id=EXCLUDED.registered_user_id`,
        [inv.id, primaryId, inv.token, inv.email, inv.role, inv.unitId ?? null, inv.supervisorId ?? null, inv.title ?? null, inv.status, inv.createdAt, inv.sentAt ?? null, inv.registeredUserId && userOrgMap.has(inv.registeredUserId) ? inv.registeredUserId : null],
      );
    }

    await deleteMissing(client, "leads", snapshot.leads.map((l) => l.id));
    for (const l of snapshot.leads) {
      await client.query(
        `INSERT INTO leads (id, name, email, organisation, sector, size, note, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO NOTHING`,
        [l.id, l.name, l.email, l.organisation, l.sector, l.size, l.note, l.at],
      );
    }

    await deleteMissing(client, "support_tickets", snapshot.tickets.map((t) => t.id));
    for (const t of snapshot.tickets) {
      const pgOrgId = t.orgId && t.orgId !== "public-visitor" && knownOrgIds.has(t.orgId) ? t.orgId : null;
      await client.query(
        `INSERT INTO support_tickets (id, organization_id, created_by_user_id, created_by_name, category, priority, subject, status, body, at, updated_at, messages, access_request, internal_notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (id) DO UPDATE SET
           status=EXCLUDED.status,
           subject=EXCLUDED.subject,
           body=EXCLUDED.body,
           category=EXCLUDED.category,
           priority=EXCLUDED.priority,
           updated_at=EXCLUDED.updated_at,
           messages=EXCLUDED.messages,
           access_request=EXCLUDED.access_request,
           internal_notes=EXCLUDED.internal_notes`,
        [
          t.id,
          pgOrgId,
          t.createdByUserId ?? null,
          t.createdByName ?? null,
          t.category ?? "General",
          t.priority ?? "normal",
          t.subject,
          t.status,
          t.body,
          t.at,
          t.updatedAt ?? t.at,
          JSON.stringify(t.messages ?? []),
          t.accessRequest ? JSON.stringify(t.accessRequest) : null,
          JSON.stringify(t.internalNotes ?? []),
        ],
      );
    }

    await deleteMissing(client, "platform_announcements", (snapshot.announcements ?? []).map((a) => a.id));
    for (const a of snapshot.announcements ?? []) {
      await client.query(
        `INSERT INTO platform_announcements (
           id, title, body, severity, audience, status, pinned, dismissible,
           cta_label, cta_href, expires_at, published_at, created_at, created_by, acknowledged_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         ON CONFLICT (id) DO UPDATE SET
           title=EXCLUDED.title,
           body=EXCLUDED.body,
           severity=EXCLUDED.severity,
           audience=EXCLUDED.audience,
           status=EXCLUDED.status,
           pinned=EXCLUDED.pinned,
           dismissible=EXCLUDED.dismissible,
           cta_label=EXCLUDED.cta_label,
           cta_href=EXCLUDED.cta_href,
           expires_at=EXCLUDED.expires_at,
           published_at=EXCLUDED.published_at,
           acknowledged_by=EXCLUDED.acknowledged_by`,
        [
          a.id,
          a.title,
          a.body,
          a.severity,
          a.audience,
          a.status,
          Boolean(a.pinned),
          a.dismissible !== false,
          a.ctaLabel ?? null,
          a.ctaHref ?? null,
          a.expiresAt ?? null,
          a.publishedAt ?? null,
          a.createdAt,
          a.createdBy,
          JSON.stringify(a.acknowledgedBy ?? []),
        ],
      );
    }

    const validSessions = (snapshot.sessions ?? []).filter((s) => userOrgMap.has(s.userId));
    await deleteMissing(client, "session_logs", validSessions.map((s) => s.id));
    for (const s of validSessions) {
      await client.query(
        `INSERT INTO session_logs (id, user_id, at, result, note) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
        [s.id, s.userId, s.at, s.result, s.note],
      );
    }

    if (isScopedTenantWrite) {
      await deleteMissing(client, "audit_entries", snapshot.audit.map((a) => a.id), "organization_id = $1", [primaryId]);
    } else {
      await deleteMissing(client, "audit_entries", snapshot.audit.map((a) => a.id));
    }
    for (const a of snapshot.audit) {
      const isPlatform = a.action.startsWith("PLATFORM_");
      await client.query(
        `INSERT INTO audit_entries (id, organization_id, at, actor, action, entity, before_val, after_val, hash, prev_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET hash=EXCLUDED.hash, prev_hash=EXCLUDED.prev_hash`,
        [a.id, isPlatform ? null : primaryId, a.at, a.actor, a.action, a.entity, a.before ?? null, a.after ?? null, a.hash, a.prevHash],
      );
    }

    const {
      sessionMinutes: cfgSessionMin,
      retentionYears: cfgRetentionYrs,
      exportRole: cfgExportRole,
      maintenanceNote: cfgMaintNote,
      ...cfgExtras
    } = snapshot.platformConfig;
    await client.query(
      `INSERT INTO platform_config (id, session_minutes, retention_years, export_role, maintenance_note, extras)
       VALUES ('default',$1,$2,$3,$4,$5)
       ON CONFLICT (id) DO UPDATE SET
         session_minutes=EXCLUDED.session_minutes,
         retention_years=EXCLUDED.retention_years,
         export_role=EXCLUDED.export_role,
         maintenance_note=EXCLUDED.maintenance_note,
         extras=EXCLUDED.extras`,
      [
        cfgSessionMin,
        cfgRetentionYrs,
        cfgExportRole,
        cfgMaintNote,
        JSON.stringify(cfgExtras),
      ],
    );

    // 9. Clean up removed users, people, org_units, organizations last (safe FK order)
    await deleteMissing(client, "users", userIds);
    await deleteMissing(client, "people", personIds, "organization_id = $1", [primaryId]);
    await deleteMissing(client, "org_units", activeUnitIds, "organization_id = $1", [primaryId]);
    if (!isScopedTenantWrite) {
      await deleteMissing(client, "organizations", orgIds);
    }
  });

  return snapshot;
}
