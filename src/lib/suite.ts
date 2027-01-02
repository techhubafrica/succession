import { can } from "./permissions";
import { managedUnitIds, peopleInScope } from "./scope";
import {
  DEFAULT_PUBLIC_CONTACT,
  DEFAULT_PUBLIC_CONTENT,
  DEFAULT_SOCIAL_LINKS,
  sanitizePublicContact,
  sanitizePublicContent,
  sanitizeSocialLinks,
} from "./social";
import type {
  NoticePref,
  OrgHat,
  PlatformConfig,
  PlatformFeatureFlags,
  PlatformPermission,
  PlatformRole,
  Role,
  SessionUser,
  Snapshot,
  SystemAnnouncement,
  User,
} from "./types";
import { assessSuccessor } from "./succession-engine";

export const HAT_LABEL: Record<OrgHat, string> = {
  org_admin: "Organisation Administrator",
  hr_director: "HR Director",
  hr_manager: "HR Manager",
  hr_officer: "HR Officer",
  department_head: "Department Head",
  line_manager: "Line Manager",
  assessment_officer: "Assessment Officer",
  training_coordinator: "Training Coordinator",
  succession_committee: "Succession Committee Member",
  executive: "Executive Management",
  employee: "Employee",
  auditor: "Auditor",
};

export const PLATFORM_LABEL = {
  super_admin: "Super Administrator",
  support: "Platform Support Officer",
  subscription_admin: "Subscription Administrator",
  platform_auditor: "Platform Monitor / Auditor",
} as const;

export const ALL_PLATFORM_PERMISSIONS: PlatformPermission[] = [
  "platform.dashboard",
  "platform.orgs.view",
  "platform.orgs.manage",
  "platform.subscriptions",
  "platform.support.chat",
  "platform.support.assist",
  "platform.usage",
  "platform.announcements",
  "platform.audit",
  "platform.staff.manage",
  "platform.config",
];

export const PLATFORM_PERMISSION_META: Record<PlatformPermission, { label: string; description: string; group: "Monitoring" | "Operations" | "Support" | "Governance" }> = {
  "platform.dashboard": { label: "System Dashboard", description: "View live platform overview, health, and KPIs", group: "Monitoring" },
  "platform.orgs.view": { label: "View Organisations", description: "Inspect organisations and structural trees", group: "Monitoring" },
  "platform.usage": { label: "Usage & Reports", description: "View seat utilisation and platform reports", group: "Monitoring" },
  "platform.audit": { label: "Audit Logs & Sessions", description: "Inspect audit chain and sign-in history", group: "Monitoring" },
  "platform.orgs.manage": { label: "Manage Organisations", description: "Register, activate, suspend, edit, or delete organisations", group: "Operations" },
  "platform.subscriptions": { label: "Manage Subscriptions", description: "Update plans, seat quotas, and renewals", group: "Operations" },
  "platform.announcements": { label: "Publish Announcements", description: "Create, publish, and manage system-wide announcements", group: "Operations" },
  "platform.support.chat": { label: "Support Messaging", description: "Read and reply to organisation support tickets", group: "Support" },
  "platform.support.assist": { label: "Assisted Account Login", description: "Request user permission and log in to fix issues", group: "Support" },
  "platform.staff.manage": { label: "Manage Platform Team", description: "Add monitors, edit access controls, suspend or remove staff", group: "Governance" },
  "platform.config": { label: "Global Settings & Security", description: "Edit security policies, feature flags, and maintenance mode", group: "Governance" },
};

export const DEFAULT_PLATFORM_PERMISSIONS: Record<PlatformRole, PlatformPermission[]> = {
  super_admin: [...ALL_PLATFORM_PERMISSIONS],
  support: [
    "platform.dashboard",
    "platform.orgs.view",
    "platform.support.chat",
    "platform.support.assist",
  ],
  subscription_admin: [
    "platform.dashboard",
    "platform.orgs.view",
    "platform.orgs.manage",
    "platform.subscriptions",
    "platform.usage",
  ],
  platform_auditor: [
    "platform.dashboard",
    "platform.orgs.view",
    "platform.usage",
    "platform.audit",
  ],
};

export function platformPermissionsFor(user: Pick<User, "platformRole" | "platformPermissions" | "blocked"> | undefined): PlatformPermission[] {
  if (!user || !user.platformRole || user.blocked) return [];
  if (user.platformRole === "super_admin") return [...ALL_PLATFORM_PERMISSIONS];
  if (Array.isArray(user.platformPermissions) && user.platformPermissions.length > 0) {
    return user.platformPermissions;
  }
  return [...(DEFAULT_PLATFORM_PERMISSIONS[user.platformRole] ?? [])];
}

export function hasPlatformPermission(
  user: Pick<User, "platformRole" | "platformPermissions" | "blocked"> | undefined,
  permission: PlatformPermission,
): boolean {
  return platformPermissionsFor(user).includes(permission);
}

export const DEFAULT_PLATFORM_FEATURES: PlatformFeatureFlags = {
  aiAssistant: true,
  selfRegistration: true,
  supportAssistedAccess: true,
  dataExports: true,
  publicPortalLinks: true,
  multiLanguage: true,
};

export function resolvePlatformConfig(config?: Partial<PlatformConfig>): Required<PlatformConfig> {
  return {
    sessionMinutes: config?.sessionMinutes ?? 480,
    idleTimeoutMinutes: Math.min(240, Math.max(1, Number(config?.idleTimeoutMinutes ?? 15) || 15)),
    retentionYears: config?.retentionYears ?? 7,
    exportRole: config?.exportRole ?? "HR and auditors may export. Platform staff may not.",
    maintenanceNote: config?.maintenanceNote ?? "",
    maintenanceMode: Boolean(config?.maintenanceMode),
    requireMfaForPlatformStaff: Boolean(config?.requireMfaForPlatformStaff),
    maxFailedLoginAttempts: config?.maxFailedLoginAttempts ?? 5,
    lockoutMinutes: config?.lockoutMinutes ?? 15,
    passwordMinLength: config?.passwordMinLength ?? 8,
    allowSelfRegistration: config?.allowSelfRegistration ?? true,
    allowSupportImpersonation: config?.allowSupportImpersonation ?? true,
    maxImpersonationMinutes: config?.maxImpersonationMinutes ?? 60,
    defaultTrialDays: config?.defaultTrialDays ?? 30,
    defaultTrialSeats: config?.defaultTrialSeats ?? 25,
    supportEmail: config?.supportEmail ?? DEFAULT_PUBLIC_CONTACT.email,
    features: {
      ...DEFAULT_PLATFORM_FEATURES,
      ...(config?.features ?? {}),
    },
    publicContact: config?.publicContact ? sanitizePublicContact(config.publicContact) : DEFAULT_PUBLIC_CONTACT,
    socialLinks: config?.socialLinks !== undefined ? sanitizeSocialLinks(config.socialLinks) : DEFAULT_SOCIAL_LINKS,
    publicContent: config?.publicContent ? sanitizePublicContent(config.publicContent) : { ...DEFAULT_PUBLIC_CONTENT },
  };
}

export function visibleAnnouncementsForUser(snapshot: Snapshot, user: SessionUser, nowIso = new Date().toISOString()): SystemAnnouncement[] {
  const list = snapshot.announcements ?? [];
  return list.filter((ann) => {
    if (ann.status !== "published") return false;
    if (ann.expiresAt && ann.expiresAt < nowIso) return false;
    if (ann.dismissible !== false && ann.acknowledgedBy?.includes(user.id)) return false;
    if (ann.audience === "workspace_users" && user.role === "super_admin") return false;
    if (ann.audience === "admins_only" && !["super_admin", "institution_admin", "hr"].includes(user.role)) return false;
    return true;
  });
}

export const ROLE_HATS: Partial<Record<Role, OrgHat[]>> = {
  institution_admin: ["org_admin"],
  hr: ["hr_director", "hr_manager", "hr_officer", "assessment_officer", "training_coordinator"],
  branch_manager: ["department_head"],
  regional_director: ["succession_committee"],
  supervisor: ["line_manager"],
  employee: ["employee"],
  auditor: ["auditor"],
};

export function hatsFor(snapshot: Snapshot, userId: string): OrgHat[] {
  const user = snapshot.users.find((row) => row.id === userId);
  if (!user || user.platformRole || user.role === "super_admin") return [];
  const grant = snapshot.hats?.find((row) => row.userId === userId);
  if (grant) return grant.hats;
  if (user.username === "executive") return ["succession_committee"];
  return ROLE_HATS[user.role] ?? [];
}

/**
 * HR is the final operational approver. Institution Administrators monitor all operations
 * and configure governance, but do not approve succession plans or assessments.
 */
export function isDirectSuccessionApprover(snapshot: Snapshot, session: SessionUser) {
  if (
    session.role === "super_admin" ||
    session.role === "institution_admin" ||
    session.role === "auditor" ||
    session.role === "employee"
  ) {
    return false;
  }
  if (session.role === "hr") return true;
  const hats = hatsFor(snapshot, session.id);
  return hats.some((hat) => ["hr_director", "hr_manager", "succession_committee"].includes(hat));
}

export function canApprovePlan(snapshot: Snapshot, session: SessionUser) {
  if (
    session.role === "super_admin" ||
    session.role === "institution_admin" ||
    session.role === "auditor" ||
    session.role === "employee"
  ) {
    return false;
  }
  if (session.role === "hr") return true;
  const owner = snapshot.tenant.settings?.approvalOwner ?? "executive";
  const hats = hatsFor(snapshot, session.id);
  if (owner === "committee") return hats.includes("succession_committee");
  return hats.includes("hr_director") || hats.includes("hr_manager");
}

export function canReviewPlan(snapshot: Snapshot, session: SessionUser) {
  if (
    session.role === "super_admin" ||
    session.role === "institution_admin" ||
    session.role === "auditor"
  ) {
    return false;
  }
  if (session.role === "hr") return true;
  const hats = hatsFor(snapshot, session.id);
  return hats.some((hat) => hat === "hr_director" || hat === "hr_manager" || hat === "hr_officer" || hat === "assessment_officer");
}

export function canEditSuite(snapshot: Snapshot, session: SessionUser) {
  if (session.role === "super_admin" || session.role === "auditor" || session.role === "employee") return false;
  const hats = hatsFor(snapshot, session.id);
  return hats.some((hat) => ["org_admin", "hr_director", "hr_manager", "hr_officer", "department_head", "training_coordinator", "assessment_officer", "executive"].includes(hat))
    || session.role === "hr"
    || session.role === "institution_admin"
    || session.role === "regional_director"
    || session.role === "branch_manager"
    || session.role === "supervisor";
}

/** One person named on more than one critical chair. */
export function successionConflicts(snapshot: Snapshot) {
  const activeIds = new Set(snapshot.people.filter((p) => p.status !== "separated").map((p) => p.id));
  const map = new Map<string, { roleId: string; title: string; readiness: string }[]>();
  for (const role of snapshot.roles) {
    for (const successor of role.successors) {
      if (!activeIds.has(successor.personId)) continue;
      const list = map.get(successor.personId) ?? [];
      list.push({ roleId: role.id, title: role.title, readiness: successor.readiness });
      map.set(successor.personId, list);
    }
  }
  return [...map.entries()]
    .filter(([, posts]) => posts.length > 1)
    .map(([personId, posts]) => ({ personId, posts }));
}

export function competencyGaps(snapshot: Snapshot) {
  const rows: { personId: string; roleId: string; role: string; gap: string; actual: string; required: string }[] = [];
  for (const role of snapshot.roles) {
    for (const successor of role.successors) {
      const person = snapshot.people.find((item) => item.id === successor.personId && item.status !== "separated");
      if (!person) continue;
      const result = assessSuccessor(role, person, snapshot.competencyRatings);
      for (const gap of result.gaps) {
        rows.push({ personId: person.id, roleId: role.id, role: role.title, gap: gap.label, actual: gap.actual, required: gap.required });
      }
    }
  }
  return rows;
}

export function defaultNoticePref(userId: string): NoticePref {
  return {
    userId,
    inApp: true,
    email: true,
    assessments: true,
    approvals: true,
    training: true,
    development: true,
    succession: true,
    subscription: false,
  };
}

/** Strips password hashes, TOTP secrets, and plaintext backup codes before sending users to the client. */
export function sanitizeUsersForClient(users: Snapshot["users"], currentUserId?: string): Snapshot["users"] {
  return users.map((u) => {
    const isSelf = Boolean(currentUserId && u.id === currentUserId);
    const hasMfaSecret = Boolean(u.hasMfaSecret || u.mfaSecret);
    const mfaBackupCodeCount = typeof u.mfaBackupCodeCount === "number"
      ? u.mfaBackupCodeCount
      : u.mfaBackupCodes?.length ?? 0;
    const { passwordHash: _ph, mfaSecret: _ms, mfaBackupCodes: _mb, ...rest } = u;
    void _ph;
    void _ms;
    void _mb;
    return {
      ...rest,
      passwordHash: "",
      ...(isSelf ? { hasMfaSecret, mfaBackupCodeCount } : { hasMfaSecret }),
    };
  });
}

/**
 * Strips secrets, internal notes, raw invite tokens, other users' private messages/notices,
 * and out-of-scope HR PII before returning a Snapshot to a client session.
 */
export function sanitizeSnapshotForClient(
  snapshot: Snapshot,
  session?: Partial<SessionUser> | null,
): Snapshot {
  const isPlatform = session?.role === "super_admin";
  if (isPlatform) {
    return redactForPlatform(snapshot, session?.id);
  }

  const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const role: Role = session?.role ?? "employee";
  const userId = session?.id ?? "";
  const signedAccount = userId ? snapshot.users.find((u) => u.id === userId) : undefined;
  const activeOrgId =
    signedAccount?.linkedOrgId === "ten-meridian"
      ? "org-meridian"
      : signedAccount?.linkedOrgId || primaryOrgId;
  const isSecondaryView = activeOrgId !== primaryOrgId && activeOrgId !== snapshot.tenant.id;
  const fullSession: SessionUser = {
    id: userId,
    username: session?.username ?? "",
    displayName: session?.displayName ?? "",
    role,
    personId: session?.personId,
  };

  const scopedPeople = peopleInScope(snapshot, fullSession);
  const scopedIds = new Set(scopedPeople.map((p) => p.id));
  const managedUnits = managedUnitIds(snapshot, fullSession);
  const orgWideHr = role === "institution_admin" || role === "hr" || role === "auditor";
  const canViewInvites = can(role, "invites.manage") || can(role, "people.edit") || role === "institution_admin";
  const canViewAudit = can(role, "audit.view");

  // Keep only the current user's own organisation entry in platformOrgs (never leak other companies)
  const ownPlatformOrgs = (snapshot.platformOrgs ?? []).filter(
    (o) => o.id === activeOrgId || (!isSecondaryView && o.id === snapshot.tenant.id),
  );

  // Scope invites strictly to managers/HR within their managed units
  const safeInvites = canViewInvites
    ? (snapshot.invites ?? []).filter((inv) => !managedUnits || !inv.unitId || managedUnits.has(inv.unitId))
    : [];

  // Scope messages strictly to conversations involving the signed-in user
  const safeMessages = userId
    ? (snapshot.messages ?? []).filter(
        (m) =>
          m.fromUserId === userId ||
          m.toUserId === userId ||
          (session?.personId && m.toUserId === `person:${session.personId}`),
      )
    : [];

  // Scope notifications strictly to the signed-in user
  const safeNotices = userId ? (snapshot.notices ?? []).filter((n) => n.userId === userId) : [];

  // Scope support tickets strictly to this organisation or created by this user, stripping internalNotes
  const safeTickets = (snapshot.tickets ?? [])
    .filter(
      (t) =>
        t.orgId === activeOrgId ||
        (!isSecondaryView && t.orgId === snapshot.tenant.id) ||
        (userId && t.createdByUserId === userId),
    )
    .map((t) => {
      const { internalNotes: _in, ...rest } = t;
      void _in;
      return { ...rest, internalNotes: [] };
    });

  // Scope sensitive HR records to peopleInScope
  const inScopePerson = (personId?: string) => orgWideHr || (Boolean(personId) && scopedIds.has(personId as string));

  // Filter out platform-staff accounts and users belonging to OTHER organisations, and strip all secrets
  const visibleUsers = sanitizeUsersForClient(
    snapshot.users.filter((u) => {
      if (u.id === userId) return true;
      if (u.platformRole || u.role === "super_admin") return false;
      const uOrg = u.linkedOrgId === "ten-meridian" ? "org-meridian" : u.linkedOrgId;
      if (uOrg) return uOrg === activeOrgId;
      return !isSecondaryView;
    }),
    userId,
  );

  return {
    ...snapshot,
    users: visibleUsers,
    invites: safeInvites,
    messages: safeMessages,
    notices: safeNotices,
    tickets: safeTickets,
    leads: [],
    sessions: userId ? (snapshot.sessions ?? []).filter((s) => s.userId === userId) : [],
    platformOrgs: ownPlatformOrgs,
    audit: canViewAudit ? snapshot.audit : [],
    appraisals: (snapshot.appraisals ?? []).filter((a) => inScopePerson(a.personId)),
    pips: (snapshot.pips ?? []).filter((p) => inScopePerson(p.personId)),
    wellbeing: (snapshot.wellbeing ?? []).filter((w) => inScopePerson(w.personId)),
    feedback360: (snapshot.feedback360 ?? []).filter((f) => inScopePerson(f.subjectId) || f.raterId === session?.personId),
    requests: (snapshot.requests ?? []).filter((r) => inScopePerson(r.personId)),
    balances: (snapshot.balances ?? []).filter((b) => inScopePerson(b.personId)),
    kpis: (snapshot.kpis ?? []).filter((k) => inScopePerson(k.personId)),
    tasks: (snapshot.tasks ?? []).filter(
      (t) => inScopePerson(t.assigneePersonId) || (userId && t.assignedByUserId === userId),
    ),
  };
}

/** Platform staff receive organisation names, plans, and counts. Not employee records. */
export function redactForPlatform(snapshot: Snapshot, currentUserId?: string): Snapshot {
  return {
    ...snapshot,
    users: sanitizeUsersForClient(snapshot.users, currentUserId),
    people: [],
    roles: [],
    competencyRatings: [],
    developmentPlans: [],
    appointments: [],
    appraisals: [],
    kpis: [],
    goals: [],
    objectives: [],
    requests: [],
    balances: [],
    assessments: [],
    feedback360: [],
    talentPool: [],
    nineBox: [],
    checkins: [],
    pips: [],
    promotions: [],
    kudos: [],
    messages: [],
    invites: [],
    wellbeing: [],
    ai: [],
    surveys: [],
    transfers: [],
    tasks: [],
    delegations: [],
    units: [],
    courses: snapshot.courses.map((course) => ({ ...course, enrolments: [] })),
    readinessLog: [],
    notices: snapshot.notices.filter((notice) => snapshot.users.some((user) => user.id === notice.userId && user.platformRole)),
  };
}

/**
 * Normalizes a date or datetime string into an ISO-8601 UTC expiry timestamp.
 * Date-only values (`YYYY-MM-DD`) expire at the end of that day (`23:59:59.999Z`).
 */
export function normalizeExpiryInput(raw?: string | null): string | undefined {
  const value = String(raw ?? "").trim();
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const ms = Date.parse(`${value}T23:59:59.999Z`);
    return Number.isNaN(ms) ? undefined : new Date(ms).toISOString();
  }
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? undefined : new Date(ms).toISOString();
}

export function parseAccountExpiryMs(expiresAt?: string | null): number | null {
  if (!expiresAt) return null;
  const trimmed = expiresAt.trim();
  if (!trimmed) return null;
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T23:59:59.999Z` : trimmed;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/** Returns true when a time-limited/testing account's auto-disable date has passed. */
export function isAccountExpired(
  user?: { expiresAt?: string | null } | null,
  nowMs: number = Date.now(),
): boolean {
  const expiryMs = parseAccountExpiryMs(user?.expiresAt);
  return expiryMs !== null && expiryMs <= nowMs;
}

export function formatAccountExpiry(expiresAt?: string | null): string {
  const ms = parseAccountExpiryMs(expiresAt);
  if (ms === null) return "";
  const d = new Date(ms);
  return d.toISOString().slice(0, 10);
}
