import { createHash, randomBytes } from "crypto";
import { resolveAutoPlanningPeriod } from "./fiscal-year";
import { appendAudit, readStore, rechainAudit, updateStore } from "./store";
import { checkDbHealth, isDatabaseConfigured, type DbHealth } from "./db";
import { readSnapshotFromPg, writeSnapshotToPg } from "./pg-store";
import {
  archiveToTrashBin,
  deleteTrashBinItem,
  getTrashBinItem,
  listTrashBinItems,
  purgeOrganizationFromPg,
} from "./trash-store";
import { clearSession, getSession, setSession } from "./session";
import { can } from "./permissions";
import { normalizeApprovalSteps } from "./leave-engine";
import { validateImageDataUrl } from "./media";
import { managedUnitIds, peopleInScope, todayIso } from "./scope";
import { hashPassword } from "./password";
import { orgPortalCodeFor, portalCodeFor } from "./portal";
import { sanitizePublicContact, sanitizePublicContent, sanitizeSocialLinks } from "./social";
import { getPublicMailConfig, institutionMailScopeKey } from "./mail-store";
import { buildComposedEmailHtml, sendMailForScope } from "./mailer";
import {
  ALL_PLATFORM_PERMISSIONS,
  DEFAULT_PLATFORM_PERMISSIONS,
  canApprovePlan,
  canEditSuite,
  canReviewPlan,
  isDirectSuccessionApprover,
  defaultNoticePref,
  formatAccountExpiry,
  hasPlatformPermission,
  isAccountExpired,
  redactForPlatform,
  resolvePlatformConfig,
  sanitizeSnapshotForClient,
} from "./suite";
import { readPaymentConfig } from "./payment-store";
import { planDomainTier, resolvePlanForTenant } from "./payment-types";
import { buildDnsRecordsForDomain, defaultWhiteLabelConfig, validateCustomDomain, validateSubdomainSlug } from "./white-label";
import type {
  AnnouncementAudience,
  AnnouncementSeverity,
  BranchApprovalConfig,
  CompetencyItem,
  CriticalRole,
  CycleIndicator,
  WorkflowRule,
  DecisionMaker,
  NoticePref,
  OrgHat,
  OrgPolicy,
  OrgPolicyCategory,
  OrgSettings,
  PlatformAccount,
  PlatformConfig,
  PlatformPermission,
  PlatformRole,
  Snapshot,
  SuccessionApprovalStep,
  SystemAnnouncement,
  TrainingCourse,
  User,
  WhiteLabelConfig,
} from "./types";

async function gate() {
  const session = await getSession();
  if (!session) throw new Error("Sign in required.");
  const snapshot = await readStore();
  const account = snapshot.users.find((row) => row.id === session.id);
  const linked = (account?.personId ?? session.personId)
    ? snapshot.people.find((row) => row.id === (account?.personId ?? session.personId))
    : undefined;
  const revoked = typeof account?.sessionVersion === "number" && (session.sv ?? 0) < account.sessionVersion;
  if (!account || account.blocked || isAccountExpired(account) || linked?.status === "separated" || revoked) {
    await clearSession();
    if (isAccountExpired(account)) {
      throw new Error(
        `This testing account expired on ${formatAccountExpiry(account?.expiresAt)} and has been automatically disabled.`,
      );
    }
    throw new Error("This account session is closed or expired. Please sign in again.");
  }
  if (!account.platformRole && account.role !== "super_admin") {
    const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
    const targetOrgId = account.linkedOrgId === "ten-meridian" ? "org-meridian" : account.linkedOrgId;
    const org =
      (targetOrgId ? (snapshot.platformOrgs ?? []).find((o) => o.id === targetOrgId) : undefined) ??
      (snapshot.platformOrgs ?? []).find((o) => o.id === primaryOrgId || o.id === snapshot.tenant.id);
    if (org?.status === "suspended") {
      await clearSession("workspace");
      throw new Error("This organisation's workspace has been suspended. Contact platform support.");
    }
  }
  return {
    ...session,
    role: account.role,
    personId: account.personId,
    displayName: account.displayName,
    ...(account.linkedOrgId && !account.platformRole ? { orgId: account.linkedOrgId } : {}),
  };
}

function notice(snapshot: Snapshot, userId: string, title: string, body: string, href?: string) {
  snapshot.notices.unshift({
    id: `nt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    title,
    body,
    at: new Date().toISOString(),
    read: false,
    href,
  });
}

function platformActor(snapshot: Snapshot, userId: string, required?: PlatformPermission): User {
  const user = snapshot.users.find((row) => row.id === userId);
  if (!user || user.role !== "super_admin" || !user.platformRole || user.blocked) {
    throw new Error("Platform console access is required.");
  }
  if (required && !hasPlatformPermission(user, required)) {
    throw new Error("Your platform access level does not allow this action.");
  }
  return user;
}

export async function saveOrgMediaAction(input: { logoDataUrl?: string; coverDataUrl?: string }) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "org.settings") && session.role !== "institution_admin") throw new Error("Organisation settings are for the organisation administrator and HR.");
    const logoCheck = validateImageDataUrl(input.logoDataUrl, "The logo", 1_800_000);
    if (!logoCheck.ok) throw new Error(logoCheck.error);
    const coverCheck = validateImageDataUrl(input.coverDataUrl, "The cover photo", 1_800_000);
    if (!coverCheck.ok) throw new Error(coverCheck.error);
    if (input.logoDataUrl !== undefined) {
      draft.tenant.brand.logoDataUrl = input.logoDataUrl || undefined;
    }
    if (input.coverDataUrl !== undefined) {
      draft.tenant.brand.coverDataUrl = input.coverDataUrl || undefined;
    }
    const activeOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
    const platOrg = draft.platformOrgs?.find(
      (org) => org.id === session.orgId || org.id === activeOrgId || org.id === draft.tenant.id,
    );
    if (platOrg) {
      if (input.logoDataUrl !== undefined) platOrg.logoUrl = input.logoDataUrl || undefined;
      if (input.coverDataUrl !== undefined) platOrg.coverUrl = input.coverDataUrl || undefined;
    }
    appendAudit(draft, { actor: session.displayName, action: "ORG_MEDIA_SAVED", entity: "tenant", after: draft.tenant.name });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveOrgSettingsAction(input: OrgSettings) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "org.settings") && session.role !== "institution_admin") throw new Error("Organisation settings are for the organisation administrator and HR.");
    const existing = draft.tenant.settings;
    const cleanedMethods = Array.isArray(input.assessmentMethods)
      ? Array.from(new Set(input.assessmentMethods.map((item) => item.trim()).filter(Boolean)))
      : existing?.assessmentMethods;
    const primaryMethod =
      input.assessmentMethod?.trim() ||
      cleanedMethods?.[0] ||
      existing?.assessmentMethod ||
      "Evidence-based position readiness assessment.";
    const mergedMethods = cleanedMethods?.length
      ? cleanedMethods
      : primaryMethod
        ? [primaryMethod]
        : [];
    draft.tenant.settings = {
      ...existing,
      ...input,
      assessmentMethod: primaryMethod,
      assessmentMethods: mergedMethods,
      locations: input.locations.map((item) => item.trim()).filter(Boolean),
      approvalOwner: input.approvalOwner === "committee" ? "committee" : "executive",
      retentionYears: Math.min(25, Math.max(1, Number(input.retentionYears) || 7)),
      policies: input.policies ?? existing?.policies ?? [],
      decisionMakers: input.decisionMakers ?? existing?.decisionMakers ?? [],
      successionChain: input.successionChain ?? existing?.successionChain,
      defaultCycleIndicators: input.defaultCycleIndicators ?? existing?.defaultCycleIndicators,
      whiteLabel: input.whiteLabel ?? existing?.whiteLabel,
    };
    draft.tenant.sectorLabel = input.industry || draft.tenant.sectorLabel;
    draft.tenant.country = input.locations[0] || draft.tenant.country;
    if (input.timezone) draft.tenant.timezone = input.timezone;
    appendAudit(draft, { actor: session.displayName, action: "ORG_SETTINGS_SAVED", entity: "tenant", after: input.approvalOwner });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

const VALID_POLICY_CATEGORIES: OrgPolicyCategory[] = [
  "hr_conduct",
  "leave_attendance",
  "succession_promotion",
  "performance_tasks",
  "security_confidentiality",
  "operations_governance",
];

function ensureTenantSettings(draft: Snapshot): OrgSettings {
  if (!draft.tenant.settings) {
    draft.tenant.settings = {
      type: "Organisation",
      industry: draft.tenant.sectorLabel || "General",
      contactEmail: "",
      contactPhone: "",
      locations: [draft.tenant.country || "Headquarters"],
      financialYearStart: "01-01",
      planningPeriod: resolveAutoPlanningPeriod(undefined),
      approvalOwner: "executive",
      retentionYears: 7,
      assessmentMethod: "Evidence-based position readiness assessment.",
      policies: [],
    };
  }
  if (!Array.isArray(draft.tenant.settings.policies)) {
    draft.tenant.settings.policies = [];
  }
  return draft.tenant.settings;
}

export async function saveOrgPolicyAction(input: {
  id?: string;
  title: string;
  category: OrgPolicyCategory;
  summary: string;
  body: string;
  version?: string;
  effectiveDate?: string;
  status: "draft" | "published" | "archived";
  audience: "all" | "managers" | "hr_exec";
  requiresAcknowledgement: boolean;
}) {
  const session = await gate();
  if (!can(session.role, "org.settings") && session.role !== "institution_admin" && session.role !== "hr") {
    return { ok: false as const, error: "Only administrators and HR can create or update organisation policies." };
  }
  const title = String(input.title ?? "").trim();
  const summary = String(input.summary ?? "").trim();
  const body = String(input.body ?? "").trim();
  if (title.length < 3) return { ok: false as const, error: "Enter a clear policy title (at least 3 characters)." };
  if (body.length < 10) return { ok: false as const, error: "Write the policy terms or guidelines (at least 10 characters)." };

  const category: OrgPolicyCategory = VALID_POLICY_CATEGORIES.includes(input.category)
    ? input.category
    : "operations_governance";
  const status = input.status === "draft" || input.status === "archived" ? input.status : "published";
  const audience = input.audience === "managers" || input.audience === "hr_exec" ? input.audience : "all";
  const version = String(input.version ?? "").trim() || "v1.0";
  const effectiveDate = String(input.effectiveDate ?? "").trim() || todayIso();

  return updateStore((draft) => {
    const settings = ensureTenantSettings(draft);
    const list = settings.policies ?? [];
    const now = new Date().toISOString();
    const existingIdx = input.id ? list.findIndex((p) => p.id === input.id) : -1;
    const wasPublished = existingIdx >= 0 && list[existingIdx].status === "published";

    const policy: OrgPolicy = {
      id: existingIdx >= 0 ? list[existingIdx].id : `pol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      category,
      summary: summary || body.slice(0, 140),
      body,
      version,
      effectiveDate,
      status,
      audience,
      requiresAcknowledgement: Boolean(input.requiresAcknowledgement),
      acknowledgedBy: existingIdx >= 0 ? (list[existingIdx].acknowledgedBy ?? []) : [],
      updatedAt: now,
      updatedBy: session.displayName,
    };

    if (existingIdx >= 0) {
      list[existingIdx] = policy;
    } else {
      list.unshift(policy);
    }
    settings.policies = list;

    // Notify staff when a policy is newly published
    if (status === "published" && !wasPublished) {
      const targetRoles =
        audience === "hr_exec"
          ? new Set(["institution_admin", "hr", "auditor"])
          : audience === "managers"
            ? new Set(["institution_admin", "hr", "regional_director", "branch_manager", "supervisor"])
            : null;
      for (const u of draft.users) {
        if (u.platformRole || u.blocked || u.id === session.id) continue;
        if (targetRoles && !targetRoles.has(u.role)) continue;
        notice(
          draft,
          u.id,
          `New organisation policy: ${title}`,
          `${session.displayName} published "${title}" (${version}).${policy.requiresAcknowledgement ? " Please review and acknowledge it." : ""}`,
          "/app/organisation?tab=policies",
        );
      }
    }

    appendAudit(draft, {
      actor: session.displayName,
      action: existingIdx >= 0 ? "ORG_POLICY_UPDATED" : "ORG_POLICY_CREATED",
      entity: `policy:${policy.id}`,
      after: `${title} (${version}, ${status})`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function deleteOrgPolicyAction(policyId: string) {
  const session = await gate();
  if (!can(session.role, "org.settings") && session.role !== "institution_admin" && session.role !== "hr") {
    return { ok: false as const, error: "Only administrators and HR can delete organisation policies." };
  }
  return updateStore((draft) => {
    const settings = ensureTenantSettings(draft);
    const before = (settings.policies ?? []).find((p) => p.id === policyId);
    if (!before) throw new Error("Policy not found.");
    settings.policies = (settings.policies ?? []).filter((p) => p.id !== policyId);
    appendAudit(draft, {
      actor: session.displayName,
      action: "ORG_POLICY_DELETED",
      entity: `policy:${policyId}`,
      before: before.title,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function acknowledgeOrgPolicyAction(policyId: string) {
  const session = await gate();
  return updateStore((draft) => {
    const settings = ensureTenantSettings(draft);
    const policy = (settings.policies ?? []).find((p) => p.id === policyId);
    if (!policy) throw new Error("Policy not found.");
    if (policy.status !== "published") throw new Error("Only published policies can be acknowledged.");
    if (!Array.isArray(policy.acknowledgedBy)) policy.acknowledgedBy = [];
    if (!policy.acknowledgedBy.some((row) => row.userId === session.id)) {
      policy.acknowledgedBy.push({
        userId: session.id,
        name: session.displayName,
        at: new Date().toISOString(),
      });
      appendAudit(draft, {
        actor: session.displayName,
        action: "ORG_POLICY_ACKNOWLEDGED",
        entity: `policy:${policyId}`,
        after: policy.title,
      });
    }
  })
    .then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function addFamilyAction(name: string, description: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot change the structure.");
    const label = name.trim();
    if (label.length < 2) throw new Error("Name the job family.");
    draft.families.push({ id: `fam-${Date.now()}`, name: label, description: description.trim() });
    appendAudit(draft, { actor: session.displayName, action: "JOB_FAMILY_ADDED", entity: "family", after: label });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function addGradeAction(name: string, level: number, familyId: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot change grades.");
    if (!draft.families.some((family) => family.id === familyId)) throw new Error("Choose a job family.");
    draft.grades.push({ id: `grade-${Date.now()}`, name: name.trim() || `Level ${level}`, level: Math.min(20, Math.max(1, level)), familyId });
    appendAudit(draft, { actor: session.displayName, action: "JOB_GRADE_ADDED", entity: "grade", after: name });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function savePositionAction(input: {
  id?: string;
  title: string;
  unitId: string;
  description: string;
  responsibilities: string;
  criticality: NonNullable<CriticalRole["criticality"]>;
  impact: number;
  vacancy: number;
  retirementRisk: number;
  gradeId?: string;
  familyId?: string;
  replacement: string;
}) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "succession.edit")) throw new Error("You cannot edit positions.");
    const title = input.title.trim();
    if (title.length < 2) throw new Error("Name the position.");
    if (!draft.units.some((unit) => unit.id === input.unitId)) throw new Error("Choose a unit that exists.");
    const band = (value: number) => Math.min(5, Math.max(1, Math.round(value))) as 1 | 2 | 3 | 4 | 5;
    const existing = input.id ? draft.roles.find((role) => role.id === input.id) : undefined;
    if (existing) {
      existing.title = title;
      existing.unitId = input.unitId;
      existing.description = input.description.trim();
      existing.responsibilities = input.responsibilities.split("\n").map((line) => line.trim()).filter(Boolean);
      existing.criticality = input.criticality;
      existing.impact = band(input.impact);
      existing.vacancy = band(input.vacancy);
      existing.retirementRisk = band(input.retirementRisk);
      existing.gradeId = input.gradeId || existing.gradeId;
      existing.familyId = input.familyId || existing.familyId;
      existing.replacement = input.replacement.trim();
      existing.successionHistory = [...(existing.successionHistory ?? []), { at: new Date().toISOString().slice(0, 10), event: "Position requirements updated." }];
    } else {
      draft.roles.push({
        id: `cr-${Date.now()}`,
        title,
        unitId: input.unitId,
        impact: band(input.impact),
        vacancy: band(input.vacancy),
        description: input.description.trim(),
        responsibilities: input.responsibilities.split("\n").map((line) => line.trim()).filter(Boolean),
        criticality: input.criticality,
        retirementRisk: band(input.retirementRisk),
        gradeId: input.gradeId,
        familyId: input.familyId,
        replacement: input.replacement.trim(),
        requirements: [],
        successors: [],
        successionHistory: [{ at: new Date().toISOString().slice(0, 10), event: "Position established." }],
      });
    }
    appendAudit(draft, { actor: session.displayName, action: "POSITION_SAVED", entity: `role:${title}`, after: input.criticality });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function addCompetencyAction(input: { name: string; category: string; description: string }) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot edit the competency library.");
    const name = input.name.trim();
    if (name.length < 2) throw new Error("Name the competency.");
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `c-${Date.now()}`;
    const item: CompetencyItem = {
      id: `comp-${Date.now()}`,
      key,
      name,
      category: input.category.trim() || "Organisation",
      description: input.description.trim(),
      source: "organisation",
    };
    draft.competencies.push(item);
    appendAudit(draft, { actor: session.displayName, action: "COMPETENCY_ADDED", entity: item.id, after: name });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveCycleAction(input: {
  id?: string;
  name?: string;
  period?: string;
  objective?: string;
  positionIds?: string[];
  indicators?: CycleIndicator[];
  saveIndicatorsAsDefault?: boolean;
  status?: "draft" | "open" | "in_review" | "approved" | "archived";
  comment?: string;
}) {
  const session = await gate();
  return updateStore((draft) => {
    if (input.id && input.status) {
      const cycle = draft.cycles.find((row) => row.id === input.id);
      if (!cycle) throw new Error("That plan is not on file.");
      const next = input.status;
      const directApprover = isDirectSuccessionApprover(draft, session);
      const allowed =
        (cycle.status === "draft" && next === "open" && canEditSuite(draft, session))
        || (cycle.status === "open" && next === "in_review" && canEditSuite(draft, session))
        || (cycle.status === "in_review" && next === "open" && (canReviewPlan(draft, session) || directApprover))
        || ((cycle.status === "in_review" || cycle.status === "open" || cycle.status === "draft") && next === "approved" && (canApprovePlan(draft, session) || directApprover))
        || (cycle.status === "approved" && next === "archived" && canEditSuite(draft, session));
      if (!allowed) throw new Error("Your role cannot make that decision on this plan.");
      const previous = cycle.status;
      cycle.status = next;
      if (next === "approved") {
        cycle.approvedOn = new Date().toISOString().slice(0, 10);
        cycle.approvalRequired = false;
      }
      appendAudit(draft, { actor: session.displayName, action: "SUCCESSION_PLAN_STATUS", entity: cycle.id, before: previous, after: `${next}${input.comment ? ` · ${input.comment}` : ""}` });
      const hr = draft.users.find((user) => user.role === "hr");
      if (hr) notice(draft, hr.id, "Succession plan updated", `${cycle.name} is now ${next.replaceAll("_", " ")}.`, "/app/succession");
      return;
    }
    if (!canEditSuite(draft, session)) throw new Error("You cannot open a planning cycle.");
    const name = input.name?.trim() ?? "";
    if (name.length < 2) throw new Error("Name the succession plan.");
    const cleanIndicators: CycleIndicator[] = (input.indicators ?? [])
      .map((item, idx) => ({
        id: item.id || `ind-${Date.now()}-${idx}`,
        label: String(item.label ?? "").trim().slice(0, 120),
        category: item.category || "skill",
        required: item.required !== false,
      }))
      .filter((item) => item.label.length >= 2);

    // Save indicators to org settings so they appear as pre-configured options in future cycles
    if (input.saveIndicatorsAsDefault !== false && cleanIndicators.length > 0) {
      const settings = ensureTenantSettings(draft);
      const existing = settings.defaultCycleIndicators ?? [];
      const merged: CycleIndicator[] = [...existing];
      for (const ind of cleanIndicators) {
        if (!merged.some((m) => m.label.toLowerCase() === ind.label.toLowerCase())) {
          merged.push(ind);
        }
      }
      settings.defaultCycleIndicators = merged.slice(0, 24);
    }

    const today = new Date().toISOString().slice(0, 10);
    // Admin and HR auto-approve their own succession plans; branch/regional managers require HR or Executive approval
    const autoApproved = isDirectSuccessionApprover(draft, session);
    const cycleId = `cyc-${Date.now()}`;
    draft.cycles.unshift({
      id: cycleId,
      name,
      period: input.period?.trim() || resolveAutoPlanningPeriod(draft.tenant.settings?.planningPeriod),
      objective: input.objective?.trim() || "Identify and prepare successors across departments based on competencies.",
      status: autoApproved ? "approved" : "in_review",
      positionIds: (input.positionIds ?? []).filter((id) => draft.roles.some((role) => role.id === id)),
      indicators: cleanIndicators,
      openedOn: today,
      approvedOn: autoApproved ? today : undefined,
      createdByRole: session.role,
      approvalRequired: !autoApproved,
    });

    if (!autoApproved) {
      // Notify HR for final approval (Institution Administrators monitor operations but do not approve)
      const approverUsers = draft.users.filter(
        (u) =>
          !u.blocked &&
          !u.platformRole &&
          u.id !== session.id &&
          u.role === "hr",
      );
      for (const approver of approverUsers) {
        notice(
          draft,
          approver.id,
          "Succession plan awaiting HR approval",
          `${session.displayName} (${session.role.replaceAll("_", " ")}) submitted "${name}" for final HR approval.`,
          "/app/succession",
        );
      }
    }

    appendAudit(draft, {
      actor: session.displayName,
      action: autoApproved ? "SUCCESSION_PLAN_APPROVED" : "SUCCESSION_PLAN_SUBMITTED",
      entity: cycleId,
      after: `${name} (${cleanIndicators.length} indicators · ${autoApproved ? "approved by HR" : "pending final HR approval"})`,
    });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveDecisionMakersAction(decisionMakers: DecisionMaker[]) {
  const session = await gate();
  return updateStore((draft) => {
    if (session.role !== "institution_admin" && !can(session.role, "workflow.edit") && !can(session.role, "org.settings")) {
      throw new Error("Only the organisation administrator or HR can configure decision makers.");
    }
    const settings = ensureTenantSettings(draft);
    const cleaned: DecisionMaker[] = (decisionMakers ?? [])
      .map((item, idx) => {
        const unit = item.unitId ? draft.units.find((u) => u.id === item.unitId) : undefined;
        const person = item.personId ? draft.people.find((p) => p.id === item.personId) : undefined;
        const personName = person
          ? `${person.firstName} ${person.lastName}`.trim()
          : String(item.personName ?? "").trim();
        return {
          id: item.id || `dm-${Date.now()}-${idx}`,
          level: item.level || "organization",
          unitId: unit?.id,
          unitName: unit?.name ?? item.unitName?.trim() ?? (item.level === "organization" ? draft.tenant.name : undefined),
          personId: person?.id,
          userId: item.userId || (person ? draft.users.find((u) => u.personId === person.id)?.id : undefined),
          personName: personName.slice(0, 90),
          title: (String(item.title ?? "").trim() || person?.title || "Decision Maker").slice(0, 90),
          domains: Array.isArray(item.domains) && item.domains.length ? item.domains : (["all"] as DecisionMaker["domains"]),
          canFinalApprove: Boolean(item.canFinalApprove),
        };
      })
      .filter((item) => item.personName.length >= 2);
    settings.decisionMakers = cleaned;
    appendAudit(draft, {
      actor: session.displayName,
      action: "DECISION_MAKERS_UPDATED",
      entity: "tenant",
      after: `${cleaned.length} decision maker(s) configured`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveSuccessionChainAction(steps: SuccessionApprovalStep[]) {
  const session = await gate();
  return updateStore((draft) => {
    if (session.role !== "institution_admin" && !can(session.role, "workflow.edit")) {
      throw new Error("Only the organisation administrator or HR can set the approval chain.");
    }
    const settings = ensureTenantSettings(draft);
    const cleaned: SuccessionApprovalStep[] = (steps ?? [])
      .map((step, idx) => {
        const normalizedRole = step.role === "executive" ? "hr" : (step.role || "hr");
        return {
          id: step.id || `sstep-${Date.now()}-${idx}`,
          order: idx + 1,
          label: String(step.label ?? "").trim().slice(0, 80) || `Approval Step ${idx + 1}`,
          role: normalizedRole,
          decisionMakerId: step.decisionMakerId || undefined,
          approverName: step.approverName?.trim() || undefined,
        };
      })
      .slice(0, 10);
    if (!cleaned.length) throw new Error("Add at least one step to the approval chain.");
    if (cleaned[cleaned.length - 1].role !== "hr") {
      cleaned.push({
        id: `sstep-hr-${Date.now()}`,
        order: cleaned.length + 1,
        label: "HR Final Approval",
        role: "hr",
      });
    }
    settings.successionChain = cleaned.map((s, idx) => ({ ...s, order: idx + 1 }));
    appendAudit(draft, {
      actor: session.displayName,
      action: "SUCCESSION_CHAIN_UPDATED",
      entity: "workflow",
      after: settings.successionChain.map((s) => s.label).join(" -> "),
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveBranchApprovalConfigAction(input: {
  unitId: string;
  leaveRules?: WorkflowRule[];
  successionChain?: SuccessionApprovalStep[];
  clear?: boolean;
}) {
  const session = await gate();
  return updateStore((draft) => {
    const unit = draft.units.find((u) => u.id === input.unitId && !u.archived);
    if (!unit) throw new Error("Select a valid active branch or unit.");

    const isOrgWideManager = session.role === "hr" || session.role === "institution_admin";
    const isBranchOrRegionLead = session.role === "branch_manager" || session.role === "regional_director";
    if (!isOrgWideManager && !isBranchOrRegionLead) {
      throw new Error("Only Branch Managers, Regional Directors, HR, or the Institution Administrator can configure branch approval chains.");
    }
    if (!isOrgWideManager) {
      const allowedUnits = managedUnitIds(draft, session);
      if (allowedUnits && !allowedUnits.has(unit.id)) {
        throw new Error(`You can only configure approval chains for your own branch or units under your leadership.`);
      }
    }

    const settings = ensureTenantSettings(draft);
    const existing = settings.branchWorkflows ?? [];

    if (input.clear) {
      settings.branchWorkflows = existing.filter((entry) => entry.unitId !== unit.id);
      appendAudit(draft, {
        actor: session.displayName,
        action: "BRANCH_APPROVAL_CHAIN_CLEARED",
        entity: `unit:${unit.id}`,
        after: `${unit.name} reverted to institution default approval chain`,
      });
      return;
    }

    const cleanedLeaveRules: WorkflowRule[] | undefined =
      Array.isArray(input.leaveRules) && input.leaveRules.length > 0
        ? input.leaveRules
            .map((rule, idx) => ({
              id: rule.id || `bwf-${unit.id}-${Date.now()}-${idx}`,
              label: String(rule.label ?? "").trim().slice(0, 90) || `${unit.name} Approval Chain ${idx + 1}`,
              typeKeys: Array.isArray(rule.typeKeys)
                ? rule.typeKeys.map((k) => String(k).trim().toLowerCase()).filter(Boolean)
                : undefined,
              minDays: rule.minDays != null && Number.isFinite(Number(rule.minDays)) && Number(rule.minDays) > 0 ? Number(rule.minDays) : undefined,
              maxDays: rule.maxDays != null && Number.isFinite(Number(rule.maxDays)) && Number(rule.maxDays) > 0 ? Number(rule.maxDays) : undefined,
              steps: normalizeApprovalSteps(rule.steps?.length ? rule.steps : ["supervisor", "branch_manager", "hr"], true),
              unitId: unit.id,
              unitName: unit.name,
            }))
            .slice(0, 12)
        : undefined;

    const cleanedSuccessionChain: SuccessionApprovalStep[] | undefined =
      Array.isArray(input.successionChain) && input.successionChain.length > 0
        ? (() => {
            const list: SuccessionApprovalStep[] = input.successionChain
              .map((step, idx) => ({
                id: step.id || `bsstep-${unit.id}-${Date.now()}-${idx}`,
                order: idx + 1,
                label: String(step.label ?? "").trim().slice(0, 80) || `Approval Step ${idx + 1}`,
                role: step.role === "executive" ? "hr" : (step.role || "hr"),
                decisionMakerId: step.decisionMakerId || undefined,
                approverName: step.approverName?.trim() || undefined,
              }))
              .slice(0, 10);
            if (list[list.length - 1].role !== "hr") {
              list.push({
                id: `bsstep-hr-${Date.now()}`,
                order: list.length + 1,
                label: "HR Final Approval",
                role: "hr",
              });
            }
            return list.map((s, i) => ({ ...s, order: i + 1 }));
          })()
        : undefined;

    if (!cleanedLeaveRules && !cleanedSuccessionChain) {
      throw new Error("Add at least one leave rule or succession approval step for this branch.");
    }

    const nextEntry: BranchApprovalConfig = {
      unitId: unit.id,
      unitName: unit.name,
      leaveRules: cleanedLeaveRules,
      successionChain: cleanedSuccessionChain,
      updatedAt: new Date().toISOString(),
      updatedBy: session.displayName,
    };

    const idx = existing.findIndex((entry) => entry.unitId === unit.id);
    if (idx >= 0) {
      settings.branchWorkflows = existing.map((entry, i) => (i === idx ? nextEntry : entry));
    } else {
      settings.branchWorkflows = [...existing, nextEntry];
    }

    appendAudit(draft, {
      actor: session.displayName,
      action: "BRANCH_APPROVAL_CHAIN_UPDATED",
      entity: `unit:${unit.id}`,
      after: `${unit.name}: ${cleanedLeaveRules?.length ?? 0} leave chain(s), ${cleanedSuccessionChain?.length ?? 0} succession step(s)`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveWhiteLabelAction(input: {
  serviceModel?: "managed_service" | "self_owned";
  domainMode?: "techhub_subdomain" | "custom_domain";
  subdomainSlug?: string;
  customDomain?: string;
  hidePlatformBranding?: boolean;
  customPortalTitle?: string;
  customLoginHeadline?: string;
  customSupportEmail?: string;
  customFooterText?: string;
}) {
  const session = await gate();
  if (session.role !== "institution_admin") {
    return { ok: false as const, error: "Only the company administrator can manage domain and white-label settings." };
  }
  const paymentCfg = await readPaymentConfig();
  return updateStore((draft) => {
    const activePlan = resolvePlanForTenant(paymentCfg.plans, draft.tenant.plan);
    const tier = planDomainTier(activePlan);
    const settings = ensureTenantSettings(draft);
    const current: WhiteLabelConfig = settings.whiteLabel ?? defaultWhiteLabelConfig();

    let nextSubdomain = current.subdomainSlug ?? "";
    if (input.subdomainSlug !== undefined) {
      const cleaned = input.subdomainSlug.trim();
      if (!cleaned) {
        nextSubdomain = "";
      } else {
        if (tier === "shared") {
          throw new Error("Standard plan is restricted to succession.techhubafrica.org. Upgrade to Premium or Comprehensive to set a custom subdomain.");
        }
        const check = validateSubdomainSlug(cleaned);
        if (!check.ok) throw new Error(check.error);
        nextSubdomain = check.slug;
      }
    }

    let nextCustomDomain = current.customDomain ?? "";
    let nextToken = current.verificationToken;
    let nextDnsRecords = current.dnsRecords ?? [];
    let nextDnsStatus = current.dnsStatus;
    let nextSslStatus = current.sslStatus;
    let nextDnsMsg = current.dnsLastMessage;

    if (input.customDomain !== undefined) {
      const cleaned = input.customDomain.trim();
      if (!cleaned) {
        nextCustomDomain = "";
        nextDnsRecords = [];
        nextDnsStatus = "not_configured";
        nextSslStatus = "pending";
        nextDnsMsg = undefined;
      } else {
        if (tier !== "custom_domain") {
          throw new Error("White labelling and custom domains are available exclusively on the Comprehensive plan.");
        }
        const check = validateCustomDomain(cleaned);
        if (!check.ok) throw new Error(check.error);
        const domainChanged = check.domain !== (current.customDomain ?? "");
        nextCustomDomain = check.domain;
        if (!nextToken || domainChanged) {
          nextToken = randomBytes(10).toString("hex");
          nextDnsRecords = buildDnsRecordsForDomain(check.domain, nextToken);
          nextDnsStatus = "pending_dns";
          nextSslStatus = "pending";
          nextDnsMsg = "Add the DNS records below at your domain registrar, then click Verify DNS Records.";
        }
      }
    }

    if (
      (input.hidePlatformBranding !== undefined ||
        input.customPortalTitle !== undefined ||
        input.customLoginHeadline !== undefined ||
        input.customSupportEmail !== undefined ||
        input.customFooterText !== undefined ||
        input.serviceModel !== undefined) &&
      tier !== "custom_domain" &&
      input.subdomainSlug === undefined
    ) {
      throw new Error("White labelling options require the Comprehensive plan.");
    }

    settings.whiteLabel = {
      ...current,
      serviceModel: input.serviceModel ?? current.serviceModel ?? "managed_service",
      domainMode:
        input.domainMode ??
        current.domainMode ??
        (nextCustomDomain ? "custom_domain" : "techhub_subdomain"),
      subdomainSlug: nextSubdomain,
      customDomain: nextCustomDomain,
      verificationToken: nextToken,
      dnsRecords: nextDnsRecords,
      dnsStatus: nextDnsStatus,
      sslStatus: nextSslStatus,
      dnsLastMessage: nextDnsMsg,
      hidePlatformBranding:
        tier === "custom_domain" && input.hidePlatformBranding !== undefined
          ? Boolean(input.hidePlatformBranding)
          : current.hidePlatformBranding ?? false,
      customPortalTitle:
        tier === "custom_domain" && input.customPortalTitle !== undefined
          ? input.customPortalTitle.trim().slice(0, 100)
          : current.customPortalTitle ?? "",
      customLoginHeadline:
        tier === "custom_domain" && input.customLoginHeadline !== undefined
          ? input.customLoginHeadline.trim().slice(0, 140)
          : current.customLoginHeadline ?? "",
      customSupportEmail:
        tier === "custom_domain" && input.customSupportEmail !== undefined
          ? input.customSupportEmail.trim().slice(0, 120)
          : current.customSupportEmail ?? "",
      customFooterText:
        tier === "custom_domain" && input.customFooterText !== undefined
          ? input.customFooterText.trim().slice(0, 160)
          : current.customFooterText ?? "",
    };

    appendAudit(draft, {
      actor: session.displayName,
      action: "WHITE_LABEL_UPDATED",
      entity: "tenant",
      after: nextCustomDomain || (nextSubdomain ? `${nextSubdomain}.techhubafrica.org` : "succession.techhubafrica.org"),
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function setReadinessAction(roleId: string, personId: string, band: "ready_now" | "ready_1_2" | "ready_3_5" | "not_ready", note: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canReviewPlan(draft, session) && !can(session.role, "succession.edit")) throw new Error("Readiness is recorded by HR or an authorised assessor.");
    if (session.role === "employee" || session.role === "auditor" || session.role === "super_admin") throw new Error("You cannot set readiness.");
    const role = draft.roles.find((item) => item.id === roleId);
    const person = draft.people.find((item) => item.id === personId);
    if (!role || !person) throw new Error("Choose a position and a person already in the organisation.");
    const row = role.successors.find((item) => item.personId === personId);
    if (!row) throw new Error("Nominate the person before setting readiness. A rating is not a nomination.");
    row.readiness = band;
    row.provisional = false;
    row.note = note.trim() || row.note;
    draft.readinessLog.unshift({
      id: `rd-${Date.now()}`,
      roleId,
      personId,
      band,
      status: "approved",
      note: note.trim() || "Readiness updated for this position only.",
      at: new Date().toISOString(),
      actor: session.displayName,
    });
    appendAudit(draft, { actor: session.displayName, action: "READINESS_SET", entity: `${roleId}:${personId}`, after: band });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function rankSuccessorAction(roleId: string, personId: string, rank: number) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "succession.edit")) throw new Error("You cannot rank successors.");
    const role = draft.roles.find((item) => item.id === roleId);
    const row = role?.successors.find((item) => item.personId === personId);
    if (!row) throw new Error("That nomination is not on the slate.");
    row.rank = Math.min(9, Math.max(1, Math.round(rank)));
    appendAudit(draft, { actor: session.displayName, action: "SUCCESSOR_RANKED", entity: `${roleId}:${personId}`, after: String(row.rank) });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveCourseAction(input: {
  title: string;
  category: string;
  provider: string;
  description?: string;
  imageDataUrl: string;
  startsOn: string;
  endsOn: string;
  budget: number;
  seats: number;
}) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("Training registration is for HR, managers, and administrators.");
    const title = input.title.trim();
    if (title.length < 2) throw new Error("Please enter a programme title.");
    if (!input.startsOn || !input.endsOn) throw new Error("Please choose both start and end dates.");
    if (input.endsOn < input.startsOn) throw new Error("End date cannot be earlier than the start date.");
    const image = (input.imageDataUrl ?? "").trim();
    if (!image) throw new Error("A training cover image is required. Please upload a PNG, JPEG, or WebP image.");
    const imgCheck = validateImageDataUrl(image, "Training cover image", 2_800_000);
    if (!imgCheck.ok) throw new Error(imgCheck.error);
    const course: TrainingCourse = {
      id: `tr-${Date.now()}`,
      title,
      category: input.category.trim() || "General",
      provider: input.provider.trim() || "Internal",
      description: input.description?.trim() || undefined,
      imageDataUrl: image,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      budget: Math.max(0, Number(input.budget) || 0),
      seats: Math.max(1, Number(input.seats) || 1),
      enrolments: [],
    };
    draft.courses.unshift(course);
    // Notify all active organization members so everyone can see and choose to enrol
    for (const account of draft.users) {
      if (account.platformRole || account.blocked || account.id === session.id) continue;
      const linked = account.personId ? draft.people.find((p) => p.id === account.personId) : undefined;
      if (linked?.status === "separated") continue;
      notice(
        draft,
        account.id,
        "New training programme open",
        `"${course.title}" (${course.startsOn} to ${course.endsOn}) is now open for enrolment.`,
        "/app/training",
      );
    }
    appendAudit(draft, { actor: session.displayName, action: "TRAINING_REGISTERED", entity: course.id, after: title });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function enrolTrainingAction(courseId: string, personId?: string) {
  const session = await gate();
  return updateStore((draft) => {
    const targetPersonId = (personId || session.personId || "").trim();
    if (!targetPersonId) throw new Error("Select an active employee to enrol.");
    const isSelf = Boolean(session.personId && targetPersonId === session.personId && session.role !== "super_admin");
    if (!isSelf && !canEditSuite(draft, session)) throw new Error("You cannot enrol other employees.");
    const targetPerson = draft.people.find((p) => p.id === targetPersonId && p.status !== "separated");
    if (!targetPerson) throw new Error("That employee is not active in the organisation.");
    if (!isSelf && !peopleInScope(draft, session).some((p) => p.id === targetPerson.id)) {
      throw new Error("That employee is outside your authorised scope.");
    }
    const course = draft.courses.find((item) => item.id === courseId);
    if (!course) throw new Error("That programme is not registered.");
    const activeIds = new Set(draft.people.filter((p) => p.status !== "separated").map((p) => p.id));
    course.enrolments = course.enrolments.filter((row) => activeIds.has(row.personId));
    if (course.enrolments.some((row) => row.personId === targetPerson.id)) throw new Error("Already enrolled in this programme.");
    if (course.enrolments.length >= course.seats) throw new Error("This programme is full.");
    course.enrolments.push({ personId: targetPerson.id, attendance: "enrolled" });
    const account = draft.users.find((user) => user.personId === targetPerson.id);
    if (account && account.id !== session.id) {
      notice(draft, account.id, "Training enrolment", `You are enrolled on ${course.title}.`, "/app/training");
    }
    appendAudit(draft, { actor: session.displayName, action: "TRAINING_ENROLLED", entity: courseId, after: targetPerson.id });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function unenrolTrainingAction(courseId: string, personId?: string) {
  const session = await gate();
  return updateStore((draft) => {
    const targetPersonId = (personId || session.personId || "").trim();
    if (!targetPersonId) throw new Error("No employee selected.");
    const isSelf = Boolean(session.personId && targetPersonId === session.personId && session.role !== "super_admin");
    if (!isSelf && !canEditSuite(draft, session)) throw new Error("You cannot withdraw other employees.");
    const course = draft.courses.find((item) => item.id === courseId);
    if (!course) throw new Error("That programme is not registered.");
    const existing = course.enrolments.find((row) => row.personId === targetPersonId);
    if (!existing) throw new Error("Not enrolled in this programme.");
    if (isSelf && existing.attendance === "completed") {
      throw new Error("Completed training records cannot be withdrawn.");
    }
    course.enrolments = course.enrolments.filter((row) => row.personId !== targetPersonId);
    appendAudit(draft, { actor: session.displayName, action: "TRAINING_UNENROLLED", entity: courseId, after: targetPersonId });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function markAttendanceAction(courseId: string, personId: string, attendance: "enrolled" | "attended" | "completed" | "absent", score?: number) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot mark attendance.");
    const course = draft.courses.find((item) => item.id === courseId);
    const row = course?.enrolments.find((item) => item.personId === personId);
    if (!course || !row) throw new Error("That enrolment is not on the register.");
    row.attendance = attendance;
    if (score != null && !Number.isNaN(score)) row.score = Math.min(5, Math.max(1, score));
    appendAudit(draft, { actor: session.displayName, action: "TRAINING_ATTENDANCE", entity: courseId, after: `${personId} ${attendance}` });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function savePathAction(name: string, familyId: string, titles: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot edit career paths.");
    const rungs = titles.split("\n").map((line) => line.trim()).filter(Boolean);
    if (rungs.length < 2) throw new Error("A path needs at least two titles, one per line.");
    draft.paths.push({
      id: `path-${Date.now()}`,
      name: name.trim() || "Career path",
      familyId,
      rungs: rungs.map((title, index) => ({ level: index + 1, title, gradeId: draft.grades[index]?.id ?? draft.grades[0]?.id ?? "g1" })),
    });
    appendAudit(draft, { actor: session.displayName, action: "CAREER_PATH_ADDED", entity: "path", after: name });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveAssessmentAction(input: { personId: string; roleId?: string; category: string; kind: string; score: number; notes: string; evidence: string }) {
  const session = await gate();
  return updateStore((draft) => {
    if (session.role === "super_admin" || session.role === "auditor" || session.role === "employee") {
      throw new Error("Only supervisors, managers, HR, and administrators can submit employee assessments.");
    }
    const categories = ["performance", "competency", "leadership", "potential", "experience", "qualifications", "development"] as const;
    const category = categories.find((item) => item === input.category) ?? "performance";
    if (!peopleInScope(draft, session).some((person) => person.id === input.personId && person.status !== "separated")) {
      throw new Error("Choose an active employee inside your authorized scope.");
    }
    draft.assessments.unshift({
      id: `as-${Date.now()}`,
      personId: input.personId,
      roleId: input.roleId,
      category,
      kind: input.kind.trim() || category,
      score: Math.min(5, Math.max(1, Number(input.score) || 1)),
      date: new Date().toISOString().slice(0, 10),
      notes: input.notes.trim(),
      evidence: input.evidence.trim(),
      assessor: session.displayName,
      status: "submitted",
    });
    appendAudit(draft, { actor: session.displayName, action: "ASSESSMENT_SUBMITTED", entity: input.personId, after: category });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function decideAssessmentAction(id: string, status: "approved" | "draft") {
  const session = await gate();
  return updateStore((draft) => {
    if (session.role === "institution_admin" || !canReviewPlan(draft, session)) {
      throw new Error("Only HR can approve assessments. Institution Administrators monitor operations.");
    }
    const row = draft.assessments.find((item) => item.id === id);
    if (!row) throw new Error("That assessment is not on file.");
    row.status = status;
    appendAudit(draft, { actor: session.displayName, action: "ASSESSMENT_DECIDED", entity: id, after: status });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveNoticePrefAction(pref: Omit<NoticePref, "userId">) {
  const session = await gate();
  return updateStore((draft) => {
    const next = { ...defaultNoticePref(session.id), ...pref, userId: session.id };
    const index = draft.noticePrefs.findIndex((row) => row.userId === session.id);
    if (index >= 0) draft.noticePrefs[index] = next;
    else draft.noticePrefs.push(next);
    appendAudit(draft, { actor: session.displayName, action: "NOTICE_PREFS_SAVED", entity: session.id, after: next.email ? "email on" : "email off" });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function setHatsAction(userId: string, hats: OrgHat[]) {
  const session = await gate();
  return updateStore((draft) => {
    if (session.role !== "institution_admin") throw new Error("Only the organisation administrator assigns roles.");
    if (draft.users.some((user) => user.id === userId && user.platformRole)) throw new Error("Platform roles are not assigned inside an organisation.");
    const grant = draft.hats.find((row) => row.userId === userId);
    const unique = [...new Set(hats)];
    if (grant) grant.hats = unique;
    else draft.hats.push({ userId, hats: unique });
    appendAudit(draft, { actor: session.displayName, action: "HATS_UPDATED", entity: userId, after: unique.join(", ") });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function transferPersonAction(personId: string, unitId: string, title: string, supervisorId?: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "people.edit")) throw new Error("Transfers are an HR action.");
    const person = draft.people.find((item) => item.id === personId && item.status !== "separated");
    const unit = draft.units.find((item) => item.id === unitId && !item.archived);
    if (!person || !unit) throw new Error("Choose an active person and an active unit.");
    const previous = person.title;
    const oldUnitId = person.unitId;
    person.history = [...(person.history ?? []), { title: previous, unit: draft.units.find((item) => item.id === oldUnitId)?.name ?? oldUnitId, from: person.hiredOn, to: new Date().toISOString().slice(0, 10) }];
    person.unitId = unitId;
    if (title.trim()) person.title = title.trim();
    if (supervisorId !== undefined) {
      if (supervisorId === "") {
        person.supervisorId = undefined;
      } else if (supervisorId !== person.id && draft.people.some((p) => p.id === supervisorId && p.status !== "separated")) {
        person.supervisorId = supervisorId;
      }
    } else if (unit.headId && unit.headId !== person.id) {
      person.supervisorId = unit.headId;
    }
    if (oldUnitId !== unitId) {
      const oldUnit = draft.units.find((u) => u.id === oldUnitId);
      if (oldUnit?.headId === person.id) oldUnit.headId = undefined;
    }
    draft.promotions.unshift({
      id: `pr-${Date.now()}`,
      personId,
      fromTitle: previous,
      toTitle: person.title,
      status: "pending",
      eligibility: 0,
      notes: `Transfer into ${unit.name}. This records the move. It is not an appointment.`,
    });
    appendAudit(draft, { actor: session.displayName, action: "EMPLOYEE_TRANSFERRED", entity: personId, before: previous, after: `${person.title} · ${unit.name}` });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function addDevelopmentFeedbackAction(id: string, feedback: string, progress: number) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "succession.edit") && session.role !== "supervisor") throw new Error("Supervisors and HR record development feedback.");
    const plan = draft.developmentPlans.find((item) => item.id === id);
    if (!plan) throw new Error("That development plan is not on file.");
    plan.feedback = feedback.trim();
    plan.progress = Math.min(100, Math.max(0, Math.round(progress)));
    if (plan.progress >= 100) plan.status = "completed";
    else if (plan.progress > 0) plan.status = "in_progress";
    appendAudit(draft, { actor: session.displayName, action: "DEVELOPMENT_FEEDBACK", entity: id, after: String(plan.progress) });
  }).then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

const ORG_STATUSES = ["pending", "active", "suspended"] as const;

function enumValue<T extends string>(value: string | undefined, allowed: readonly T[], label: string) {
  if (value == null || value === "") return undefined;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  throw new Error(`${label} is not a platform value.`);
}

function cleanLine(value: string | undefined, fallback: string, limit = 80) {
  const text = value?.trim() ?? "";
  if (!text) return fallback;
  return text.slice(0, limit);
}

function plusOneYear(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${Number(year) + 1}-${month}-${day}`;
}

export type ProvisionedOrgAdminCredentials = {
  userId: string;
  displayName: string;
  username: string;
  email: string;
  password: string;
  orgId: string;
  orgName: string;
  orgPortalUrl: string;
  personalPortalUrl: string;
  loginUrl: string;
};

function makeUniqueOrgAdminUsername(draft: Snapshot, preferred: string, email: string, name: string): string {
  const baseRaw =
    preferred.trim() ||
    email.split("@")[0] ||
    name.trim() ||
    "orgadmin";
  const base =
    baseRaw
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, ".")
      .replace(/^\.+|\.+$/g, "")
      .slice(0, 28) || "orgadmin";
  let candidate = base;
  let counter = 1;
  while (draft.users.some((u) => u.username.toLowerCase() === candidate)) {
    counter += 1;
    candidate = `${base}${counter}`;
  }
  return candidate;
}

export async function platformOrgAction(input: {
  id?: string;
  name?: string;
  status?: (typeof ORG_STATUSES)[number];
  plan?: string;
  industry?: string;
  type?: string;
  country?: string;
  seats?: number;
  contact?: string;
  renewsOn?: string;
  locations?: string;
  adminName?: string;
  adminEmail?: string;
  adminUsername?: string;
  adminPassword?: string;
  activateNow?: boolean;
}) {
  const session = await gate();
  let createdAdmin: ProvisionedOrgAdminCredentials | undefined;
  return updateStore((draft) => {
    const actor = platformActor(draft, session.id);
    const isSubscriptionOnly = Boolean(input.id && !input.name && !input.industry && !input.type && !input.country && !input.contact && !input.locations && !input.status && (input.plan || input.renewsOn || input.seats != null));
    const allowed = isSubscriptionOnly
      ? hasPlatformPermission(actor, "platform.subscriptions") || hasPlatformPermission(actor, "platform.orgs.manage")
      : hasPlatformPermission(actor, "platform.orgs.manage");
    if (!allowed) throw new Error("Your platform role cannot change organisation accounts or subscriptions.");
    const plan = input.plan?.trim()
      ? input.plan.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 32)
      : undefined;
    const status = enumValue(input.status, ORG_STATUSES, "Status");
    if (input.renewsOn && !/^\d{4}-\d{2}-\d{2}$/.test(input.renewsOn)) throw new Error("Renewal date needs a calendar day.");
    if (input.id) {
      const org = draft.platformOrgs.find((row) => row.id === input.id);
      if (!org) throw new Error("That organisation is not registered.");
      if (input.name?.trim()) org.name = cleanLine(input.name, org.name, 80);
      if (status) org.status = status;
      if (plan) {
        org.plan = plan;
        const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
        if (org.id === primaryOrgId || org.id === draft.tenant.id) {
          draft.tenant.plan = plan;
        }
      }
      if (input.industry != null) org.industry = cleanLine(input.industry, org.industry);
      if (input.type != null) org.type = cleanLine(input.type, org.type);
      if (input.country != null) org.country = cleanLine(input.country, org.country);
      if (input.contact != null) org.contact = cleanLine(input.contact, org.contact, 120);
      if (input.locations != null) org.locations = input.locations.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 8);
      if (input.seats != null) org.seats = seatCount(input.seats, org.usedSeats);
      if (input.renewsOn) org.renewsOn = input.renewsOn;
      const notes = [org.name];
      if (status) notes.push(status);
      if (plan) notes.push(plan);
      if (input.renewsOn) notes.push(`renews ${input.renewsOn}`);
      appendAudit(draft, { actor: session.displayName, action: "PLATFORM_ORG_UPDATED", entity: org.id, after: notes.join(" · ") });
      return;
    }
    const name = input.name?.trim() ?? "";
    if (name.length < 2) throw new Error("Name the organisation.");
    if (draft.platformOrgs.some((org) => org.name.toLowerCase() === name.toLowerCase())) throw new Error("That organisation is already registered.");

    const rawAdminEmail = (input.adminEmail ?? "").trim().toLowerCase();
    const rawAdminPassword = String(input.adminPassword ?? "");
    const rawAdminName = (input.adminName ?? "").trim();
    const wantsAdmin = Boolean(rawAdminEmail || rawAdminPassword || rawAdminName || input.adminUsername?.trim());
    if (wantsAdmin) {
      if (!rawAdminEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawAdminEmail)) {
        throw new Error("Enter a valid admin email address for the organisation's login account.");
      }
      if (rawAdminPassword.length < 6) {
        throw new Error("Set an admin password of at least 6 characters so the organisation can sign in.");
      }
      if (draft.users.some((u) => u.email.toLowerCase() === rawAdminEmail)) {
        throw new Error("That admin email is already used by another account. Choose a unique email.");
      }
    }

    const id = `org-${Date.now()}`;
    const orgNameClean = cleanLine(name, name, 80);
    const org: PlatformAccount = {
      id,
      name: orgNameClean,
      industry: cleanLine(input.industry, "Not set"),
      type: cleanLine(input.type, "Organisation"),
      country: cleanLine(input.country, "Not set"),
      plan: plan ?? "standard",
      status: input.activateNow ? "active" : "pending",
      seats: seatCount(input.seats ?? 25, 0),
      usedSeats: wantsAdmin ? 1 : 0,
      renewsOn: input.renewsOn && /^\d{4}-\d{2}-\d{2}$/.test(input.renewsOn) ? input.renewsOn : plusOneYear(todayIso()),
      contact: cleanLine(input.contact || rawAdminEmail, "pending", 120),
      locations: (input.locations ?? "").split(",").map((item) => item.trim()).filter(Boolean).slice(0, 8),
      units: [{ id: `${id}-root`, parentId: null, name: orgNameClean, kind: "organisation", headcount: seatCount(input.seats ?? 25, 0), lead: rawAdminName }],
      members: [],
    };
    draft.platformOrgs.push(org);

    if (wantsAdmin) {
      const adminDisplay = cleanLine(rawAdminName || `${orgNameClean} Admin`, `${orgNameClean} Admin`, 80);
      const username = makeUniqueOrgAdminUsername(draft, input.adminUsername ?? "", rawAdminEmail, adminDisplay);
      const userId = `u-org-${Date.now()}`;
      const personalCode = portalCodeFor(username, { orgName: orgNameClean, displayName: adminDisplay });
      draft.users.push({
        id: userId,
        username,
        email: rawAdminEmail,
        displayName: adminDisplay,
        passwordHash: hashPassword(rawAdminPassword),
        role: "institution_admin",
        linkedOrgId: org.id,
        portalCode: personalCode,
        failedAttempts: 0,
        sessionVersion: 0,
      });
      draft.hats.push({ userId, hats: ["org_admin", "executive"] });
      createdAdmin = {
        userId,
        displayName: adminDisplay,
        username,
        email: rawAdminEmail,
        password: rawAdminPassword,
        orgId: org.id,
        orgName: orgNameClean,
        orgPortalUrl: `/portal/${orgPortalCodeFor(orgNameClean)}`,
        personalPortalUrl: `/portal/${personalCode}`,
        loginUrl: "/login",
      };
    }

    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_ORG_REGISTERED",
      entity: org.id,
      after: createdAdmin ? `${orgNameClean} (admin: ${createdAdmin.username})` : orgNameClean,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot), createdAdmin }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformProvisionOrgAdminAction(input: {
  orgId: string;
  mode: "create" | "reset";
  userId?: string;
  displayName?: string;
  email?: string;
  username?: string;
  password: string;
  activateOrg?: boolean;
}) {
  const session = await gate();
  let credentials: ProvisionedOrgAdminCredentials | undefined;
  return updateStore((draft) => {
    const actor = platformActor(draft, session.id);
    if (!hasPlatformPermission(actor, "platform.orgs.manage") && !hasPlatformPermission(actor, "platform.staff.manage")) {
      throw new Error("Your platform role cannot create or reset organisation admin logins.");
    }
    const org = draft.platformOrgs.find((o) => o.id === input.orgId);
    if (!org) throw new Error("That organisation is not registered.");
    const password = String(input.password ?? "");
    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters long.");
    }
    if (input.activateOrg && org.status !== "active") {
      org.status = "active";
    }

    if (input.mode === "reset") {
      const target = draft.users.find(
        (u) =>
          u.id === input.userId &&
          !u.platformRole &&
          u.role !== "super_admin",
      );
      if (!target) throw new Error("Organisation administrator account was not found.");
      target.passwordHash = hashPassword(password);
      target.failedAttempts = 0;
      target.lockedUntil = undefined;
      target.blocked = false;
      target.blockedReason = undefined;
      target.sessionVersion = (target.sessionVersion ?? 0) + 1;
      if (!target.linkedOrgId) target.linkedOrgId = org.id;
      const personalCode =
        target.portalCode ||
        portalCodeFor(target.username, { orgName: org.name, displayName: target.displayName });
      target.portalCode = personalCode;
      credentials = {
        userId: target.id,
        displayName: target.displayName,
        username: target.username,
        email: target.email,
        password,
        orgId: org.id,
        orgName: org.name,
        orgPortalUrl: `/portal/${orgPortalCodeFor(org.name)}`,
        personalPortalUrl: `/portal/${personalCode}`,
        loginUrl: "/login",
      };
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_ORG_ADMIN_PASSWORD_RESET",
        entity: target.id,
        after: `${org.name} (${target.username})`,
      });
      return;
    }

    const email = (input.email ?? "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Enter a valid email address for the organisation administrator.");
    }
    if (draft.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error("That email is already linked to another account. Use Reset Password on the existing account or enter a different email.");
    }
    const displayName = cleanLine(input.displayName || `${org.name} Admin`, `${org.name} Admin`, 80);
    const username = makeUniqueOrgAdminUsername(draft, input.username ?? "", email, displayName);
    const userId = `u-org-${Date.now()}`;
    const personalCode = portalCodeFor(username, { orgName: org.name, displayName });
    draft.users.push({
      id: userId,
      username,
      email,
      displayName,
      passwordHash: hashPassword(password),
      role: "institution_admin",
      linkedOrgId: org.id,
      portalCode: personalCode,
      failedAttempts: 0,
      sessionVersion: 0,
    });
    draft.hats.push({ userId, hats: ["org_admin", "executive"] });
    if (org.usedSeats < 1) org.usedSeats = 1;
    if (!org.contact || org.contact === "pending") org.contact = email;

    credentials = {
      userId,
      displayName,
      username,
      email,
      password,
      orgId: org.id,
      orgName: org.name,
      orgPortalUrl: `/portal/${orgPortalCodeFor(org.name)}`,
      personalPortalUrl: `/portal/${personalCode}`,
      loginUrl: "/login",
    };
    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_ORG_ADMIN_CREATED",
      entity: userId,
      after: `${org.name} (${username})`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot), credentials }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

function seatCount(value: number, used: number) {
  const seats = Math.round(Number(value));
  if (!Number.isFinite(seats)) throw new Error("Seats need a number.");
  if (seats < Math.max(1, used)) throw new Error("Purchased seats cannot fall below seats already in use.");
  return Math.min(100000, seats);
}

export async function platformTicketAction(id: string, status: "open" | "waiting" | "closed") {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.support.chat");
    const ticket = draft.tickets.find((row) => row.id === id);
    if (!ticket) throw new Error("That case is not open.");
    ticket.status = status;
    ticket.updatedAt = new Date().toISOString();
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_TICKET", entity: id, after: status });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformNoticeAction(input: { title: string; body: string }) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.announcements");
    const title = input.title.trim().slice(0, 80);
    const body = input.body.trim().slice(0, 280);
    if (title.length < 3) throw new Error("Give the notice a title.");
    if (body.length < 3) throw new Error("Write what platform staff should know.");
    const staff = draft.users.filter((user) => user.platformRole && !user.blocked);
    if (!staff.length) throw new Error("No platform staff are on the system.");
    for (const user of staff) notice(draft, user.id, title, body, "/app/platform");
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_NOTICE", entity: "platform", after: title });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformConfigAction(input: Partial<PlatformConfig>) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.config");
    const current = resolvePlatformConfig(draft.platformConfig);
    const mergedFeatures = {
      ...current.features,
      ...(input.features ?? {}),
    };
    const allowSelfRegistration =
      input.allowSelfRegistration !== undefined
        ? Boolean(input.allowSelfRegistration)
        : input.features?.selfRegistration !== undefined
          ? Boolean(input.features.selfRegistration)
          : current.allowSelfRegistration;
    const allowSupportImpersonation =
      input.allowSupportImpersonation !== undefined
        ? Boolean(input.allowSupportImpersonation)
        : input.features?.supportAssistedAccess !== undefined
          ? Boolean(input.features.supportAssistedAccess)
          : current.allowSupportImpersonation;
    mergedFeatures.selfRegistration = allowSelfRegistration;
    mergedFeatures.supportAssistedAccess = allowSupportImpersonation;

    draft.platformConfig = {
      ...current,
      sessionMinutes: Math.min(1440, Math.max(15, Number(input.sessionMinutes ?? current.sessionMinutes) || 480)),
      idleTimeoutMinutes: Math.min(240, Math.max(1, Number(input.idleTimeoutMinutes ?? current.idleTimeoutMinutes) || 15)),
      retentionYears: Math.min(25, Math.max(1, Number(input.retentionYears ?? current.retentionYears) || 7)),
      exportRole: (input.exportRole ?? current.exportRole).trim() || current.exportRole,
      maintenanceNote: (input.maintenanceNote ?? current.maintenanceNote).trim(),
      maintenanceMode: input.maintenanceMode !== undefined ? Boolean(input.maintenanceMode) : current.maintenanceMode,
      requireMfaForPlatformStaff: input.requireMfaForPlatformStaff !== undefined ? Boolean(input.requireMfaForPlatformStaff) : current.requireMfaForPlatformStaff,
      maxFailedLoginAttempts: Math.min(20, Math.max(3, Number(input.maxFailedLoginAttempts ?? current.maxFailedLoginAttempts) || 5)),
      lockoutMinutes: Math.min(120, Math.max(1, Number(input.lockoutMinutes ?? current.lockoutMinutes) || 10)),
      passwordMinLength: Math.min(24, Math.max(6, Number(input.passwordMinLength ?? current.passwordMinLength) || 8)),
      allowSelfRegistration,
      allowSupportImpersonation,
      maxImpersonationMinutes: Math.min(180, Math.max(5, Number(input.maxImpersonationMinutes ?? current.maxImpersonationMinutes) || 60)),
      defaultTrialDays: Math.min(365, Math.max(7, Number(input.defaultTrialDays ?? current.defaultTrialDays) || 30)),
      defaultTrialSeats: Math.min(10000, Math.max(5, Number(input.defaultTrialSeats ?? current.defaultTrialSeats) || 25)),
      supportEmail: (input.supportEmail ?? current.supportEmail).trim() || current.supportEmail,
      features: mergedFeatures,
      publicContact: input.publicContact !== undefined ? sanitizePublicContact(input.publicContact) : current.publicContact,
      socialLinks: input.socialLinks !== undefined ? sanitizeSocialLinks(input.socialLinks) : current.socialLinks,
      publicContent: input.publicContent !== undefined ? sanitizePublicContent(input.publicContent) : current.publicContent,
    };
    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_CONFIG_SAVED",
      entity: "platform",
      after: `session ${draft.platformConfig.sessionMinutes}m · maintenance ${draft.platformConfig.maintenanceMode ? "on" : "off"}`,
    });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

const UNIT_KINDS = ["country", "region", "branch", "division", "department", "office", "team"] as const;

export async function platformUnitAction(input: {
  orgId: string;
  unitId?: string;
  parentId?: string | null;
  name?: string;
  kind?: string;
  headcount?: number;
  lead?: string;
  remove?: boolean;
}) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.orgs.manage");
    const org = draft.platformOrgs.find((row) => row.id === input.orgId);
    if (!org) throw new Error("That organisation is not registered.");
    org.units = org.units ?? [];
    if (input.remove) {
      const unit = org.units.find((row) => row.id === input.unitId);
      if (!unit) throw new Error("That unit is not on this organisation.");
      if (!unit.parentId) throw new Error("The organisation itself stays on the tree.");
      if (org.units.some((row) => row.parentId === unit.id)) throw new Error("Remove the units inside it first.");
      org.units = org.units.filter((row) => row.id !== unit.id);
      appendAudit(draft, { actor: session.displayName, action: "PLATFORM_UNIT_REMOVED", entity: org.id, after: unit.name });
      return;
    }
    if (input.unitId) {
      const unit = org.units.find((row) => row.id === input.unitId);
      if (!unit) throw new Error("That unit is not on this organisation.");
      if (input.name != null) unit.name = cleanLine(input.name, unit.name, 80);
      if (input.lead != null) unit.lead = cleanLine(input.lead, "", 80);
      if (input.headcount != null && Number.isFinite(Number(input.headcount))) unit.headcount = Math.max(0, Math.round(Number(input.headcount)));
      appendAudit(draft, { actor: session.displayName, action: "PLATFORM_UNIT_UPDATED", entity: org.id, after: unit.name });
      return;
    }
    const name = input.name?.trim() ?? "";
    if (name.length < 2) throw new Error("Name the unit.");
    const parentId = input.parentId ?? null;
    if (!parentId || !org.units.some((row) => row.id === parentId)) throw new Error("Choose a parent that is already on this organisation.");
    const kind = enumValue(input.kind, UNIT_KINDS, "Kind") ?? "branch";
    const headcount = Number.isFinite(Number(input.headcount)) ? Math.max(0, Math.round(Number(input.headcount))) : 0;
    org.units.push({
      id: `pu-${Date.now()}`,
      parentId,
      name: cleanLine(name, name, 80),
      kind,
      headcount,
      lead: cleanLine(input.lead, "", 80),
    });
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_UNIT_ADDED", entity: org.id, after: `${name} · ${kind}` });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformDeleteTicketsAction(ids: string[]) {
  const session = await gate();
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return { ok: false as const, error: "Select at least one support case." };
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.support.chat");
    draft.tickets = draft.tickets.filter((t) => !uniqueIds.includes(t.id));
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_TICKET", entity: "support", after: `Deleted ${uniqueIds.length} case(s)` });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformDeleteNoticesAction(ids: string[]) {
  const session = await gate();
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return { ok: false as const, error: "Select at least one notice." };
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.announcements");
    draft.notices = draft.notices.filter((n) => !uniqueIds.includes(n.id));
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_NOTICE", entity: "platform", after: `Deleted ${uniqueIds.length} notice(s)` });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformDeleteUnitsAction(orgId: string, unitIds: string[]) {
  const session = await gate();
  const uniqueIds = [...new Set(unitIds.filter(Boolean))];
  if (!uniqueIds.length) return { ok: false as const, error: "Select at least one unit." };
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.orgs.manage");
    const org = draft.platformOrgs.find((row) => row.id === orgId);
    if (!org) throw new Error("Organisation not found.");
    const toRemove = new Set(uniqueIds);
    for (const id of uniqueIds) {
      const unit = (org.units ?? []).find((u) => u.id === id);
      if (!unit) continue;
      if (!unit.parentId) throw new Error("The root organisation unit cannot be deleted.");
      // Re-parent any surviving child units to this unit's parent
      for (const u of org.units ?? []) {
        if (u.parentId === unit.id && !toRemove.has(u.id)) u.parentId = unit.parentId;
      }
      for (const m of org.members ?? []) {
        if (m.unitId === unit.id && unit.parentId) m.unitId = unit.parentId;
      }
    }
    org.units = (org.units ?? []).filter((u) => !toRemove.has(u.id));
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_UNIT_REMOVED", entity: org.id, after: `Removed ${uniqueIds.length} unit(s)` });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformDeleteOrgsAction(ids: string[]) {
  const session = await gate();
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return { ok: false as const, error: "Select at least one organisation." };
  try {
    const pre = await readStore();
    platformActor(pre, session.id, "platform.orgs.manage");
    const primaryOrgId = pre.tenant.id === "ten-meridian" ? "org-meridian" : pre.tenant.id;
    const blocked = uniqueIds.find((id) => id === primaryOrgId);
    if (blocked) {
      return { ok: false as const, error: "The active primary workspace organisation cannot be deleted." };
    }

    // Archive each company's complete workspace & accounts into the 30-day Trash Can BEFORE deleting
    for (const orgId of uniqueIds) {
      const orgMeta = pre.platformOrgs.find((o) => o.id === orgId);
      if (!orgMeta) continue;
      let orgSnapshot: Snapshot | null = null;
      if (isDatabaseConfigured()) {
        try {
          orgSnapshot = await readSnapshotFromPg(orgId);
        } catch {
          orgSnapshot = null;
        }
      }
      const orgUsers = pre.users.filter((u) => !u.platformRole && u.linkedOrgId === orgId);
      const orgTickets = pre.tickets.filter((t) => t.orgId === orgId);
      await archiveToTrashBin({
        itemType: "organization",
        itemId: orgId,
        orgId,
        orgName: orgMeta.name,
        title: orgMeta.name,
        summary: `${orgMeta.industry || orgMeta.type || "Organisation"} · ${orgUsers.length} account(s) · ${orgSnapshot?.people.length ?? orgMeta.usedSeats} staff · Moved to 30-day Trash Can`,
        deletedBy: session.displayName,
        payload: {
          platformOrg: orgMeta,
          users: orgUsers,
          tickets: orgTickets,
          snapshot: orgSnapshot,
        },
      });
    }

    // Wipe company data in one click from main store + PostgreSQL tenant tables
    const snapshot = await updateStore((draft) => {
      platformActor(draft, session.id, "platform.orgs.manage");
      draft.platformOrgs = draft.platformOrgs.filter((org) => !uniqueIds.includes(org.id));
      draft.users = draft.users.filter((u) => u.platformRole || !u.linkedOrgId || !uniqueIds.includes(u.linkedOrgId));
      draft.tickets = draft.tickets.filter((t) => !uniqueIds.includes(t.orgId));
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_ORG_TRASHED",
        entity: "platform",
        after: `Moved ${uniqueIds.length} organisation(s) to 30-day Trash Can and wiped active workspace data`,
      });
    });

    for (const orgId of uniqueIds) {
      await purgeOrganizationFromPg(orgId);
    }

    return { ok: true as const, snapshot: redactForPlatform(snapshot) };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Could not delete organisation." };
  }
}

export async function platformListTrashAction() {
  const session = await gate();
  try {
    const stored = await readStore();
    platformActor(stored, session.id, "platform.orgs.manage");
    const items = await listTrashBinItems();
    return { ok: true as const, items };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Could not load Trash Can." };
  }
}

export async function platformRestoreTrashItemAction(trashId: string) {
  const session = await gate();
  try {
    const stored = await readStore();
    platformActor(stored, session.id, "platform.orgs.manage");
    const item = await getTrashBinItem(trashId);
    if (!item) {
      return { ok: false as const, error: "Trash item was not found or has expired after 30 days." };
    }

    if (item.itemType === "organization") {
      const payload = item.payload as {
        platformOrg?: PlatformAccount;
        users?: Snapshot["users"];
        tickets?: Snapshot["tickets"];
        snapshot?: Snapshot | null;
      };
      const orgMeta = payload.platformOrg;
      if (!orgMeta) {
        return { ok: false as const, error: "Archived organisation metadata is missing." };
      }
      const restoredSnapshot = await updateStore((draft) => {
        if (!draft.platformOrgs.some((o) => o.id === orgMeta.id)) {
          draft.platformOrgs.push(orgMeta);
        }
        for (const u of payload.users ?? []) {
          if (!draft.users.some((existing) => existing.id === u.id || existing.username.toLowerCase() === u.username.toLowerCase())) {
            draft.users.push(u);
          }
        }
        for (const t of payload.tickets ?? []) {
          if (!draft.tickets.some((existing) => existing.id === t.id)) {
            draft.tickets.push(t);
          }
        }
        appendAudit(draft, {
          actor: session.displayName,
          action: "PLATFORM_TRASH_RESTORED",
          entity: `org:${orgMeta.id}`,
          after: `Recovered deleted organisation "${orgMeta.name}" from 30-day Trash Can`,
        });
      });
      if (payload.snapshot && isDatabaseConfigured()) {
        try {
          await writeSnapshotToPg(payload.snapshot, orgMeta.id);
        } catch {
          // best-effort full workspace restore
        }
      }
      await deleteTrashBinItem(trashId);
      const items = await listTrashBinItems();
      return { ok: true as const, snapshot: redactForPlatform(restoredSnapshot), items, message: `Recovered organisation "${orgMeta.name}" and all its data.` };
    }

    if (item.itemType === "person") {
      const payload = item.payload as {
        person?: Snapshot["people"][number];
        users?: Snapshot["users"];
        orgId?: string;
      };
      if (!payload.person) {
        return { ok: false as const, error: "Archived employee record is missing." };
      }
      const restoredPerson = { ...payload.person, status: "active" as const, separatedAt: undefined };
      const targetOrgId = payload.orgId || item.orgId;
      if (targetOrgId && isDatabaseConfigured()) {
        try {
          const orgSnap = await readSnapshotFromPg(targetOrgId);
          if (orgSnap) {
            if (!orgSnap.people.some((p) => p.id === restoredPerson.id)) {
              orgSnap.people.push(restoredPerson);
            }
            for (const u of payload.users ?? []) {
              if (!orgSnap.users.some((ex) => ex.id === u.id)) {
                orgSnap.users.push({ ...u, blocked: false, blockedReason: undefined });
              }
            }
            appendAudit(orgSnap, {
              actor: session.displayName,
              action: "PLATFORM_TRASH_RESTORED",
              entity: `person:${restoredPerson.id}`,
              after: `Platform Admin recovered deleted employee ${restoredPerson.firstName} ${restoredPerson.lastName}`,
            });
            await writeSnapshotToPg(orgSnap, targetOrgId);
          }
        } catch {
          // fallback handled below
        }
      }
      const refreshed = await updateStore((draft) => {
        const activePrimaryId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
        if (!targetOrgId || targetOrgId === activePrimaryId) {
          if (!draft.people.some((p) => p.id === restoredPerson.id)) {
            draft.people.push(restoredPerson);
          }
        }
        for (const u of payload.users ?? []) {
          if (!draft.users.some((ex) => ex.id === u.id || ex.username.toLowerCase() === u.username.toLowerCase())) {
            draft.users.push({ ...u, blocked: false, blockedReason: undefined });
          }
        }
        appendAudit(draft, {
          actor: session.displayName,
          action: "PLATFORM_TRASH_RESTORED",
          entity: `person:${restoredPerson.id}`,
          after: `Recovered deleted employee "${item.title}" from 30-day Trash Can`,
        });
      });
      await deleteTrashBinItem(trashId);
      const items = await listTrashBinItems();
      return { ok: true as const, snapshot: redactForPlatform(refreshed), items, message: `Recovered employee "${item.title}".` };
    }

    await deleteTrashBinItem(trashId);
    const items = await listTrashBinItems();
    return { ok: true as const, items, message: `Recovered "${item.title}".` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Could not recover item." };
  }
}

export async function platformPurgeTrashItemAction(trashId: string) {
  const session = await gate();
  try {
    const stored = await readStore();
    platformActor(stored, session.id, "platform.orgs.manage");
    const item = await getTrashBinItem(trashId);
    await deleteTrashBinItem(trashId);
    const snapshot = await updateStore((draft) => {
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_TRASH_PURGED",
        entity: `trash:${trashId}`,
        after: item ? `Permanently purged "${item.title}" from Trash Can` : `Permanently purged item ${trashId}`,
      });
    });
    const items = await listTrashBinItems();
    return { ok: true as const, snapshot: redactForPlatform(snapshot), items };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Could not permanently delete item." };
  }
}

export async function getDbHealthAction(): Promise<DbHealth> {
  const session = await gate();
  const stored = await readStore();
  platformActor(stored, session.id, "platform.dashboard");
  const raw = await checkDbHealth();
  return {
    ...raw,
    host: undefined,
    port: undefined,
    error: raw.error ? "Database health check failed." : undefined,
  };
}

export async function createSupportTicketAction(input: {
  subject: string;
  category?: string;
  priority?: "low" | "normal" | "high" | "urgent";
  body: string;
}) {
  const session = await gate();
  if (session.role === "super_admin") {
    return { ok: false as const, error: "Platform administrators reply to support cases from the Platform Support inbox." };
  }
  const subject = input.subject.trim().slice(0, 120);
  const body = input.body.trim().slice(0, 2000);
  const category = (input.category?.trim() || "General").slice(0, 48);
  const priority = (["low", "normal", "high", "urgent"] as const).includes(input.priority ?? "normal")
    ? (input.priority ?? "normal")
    : "normal";
  if (subject.length < 3) return { ok: false as const, error: "Give your support request a short subject." };
  if (body.length < 3) return { ok: false as const, error: "Describe the support you need." };

  let createdId = "";
  return updateStore((draft) => {
    const now = new Date().toISOString();
    createdId = `tk-${Date.now()}`;
    const orgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
    const orgName = draft.tenant.brand?.brandName || draft.tenant.name || "Workspace";
    draft.tickets.unshift({
      id: createdId,
      orgId,
      createdByUserId: session.id,
      createdByName: session.displayName,
      category,
      priority,
      subject,
      status: "open",
      body,
      at: now,
      updatedAt: now,
      messages: [
        {
          id: `sm-${Date.now()}`,
          senderId: session.id,
          senderName: session.displayName,
          senderRole: "user",
          body,
          at: now,
          read: false,
        },
      ],
    });
    const admins = draft.users.filter((u) => u.platformRole === "super_admin" || u.platformRole === "support");
    const preview = body.length > 110 ? `${body.slice(0, 110)}…` : body;
    for (const admin of admins) {
      notice(
        draft,
        admin.id,
        `New support request · ${subject}`,
        `${session.displayName} (${orgName}): ${preview}`,
        `/app/platform/support?ticket=${createdId}`,
      );
    }
    appendAudit(draft, {
      actor: session.displayName,
      action: "SUPPORT_TICKET_OPENED",
      entity: createdId,
      after: `${subject} (${priority})`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session), ticketId: createdId }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function replySupportTicketAction(input: { ticketId: string; body: string }) {
  const session = await gate();
  const body = input.body.trim().slice(0, 2000);
  if (body.length < 1) return { ok: false as const, error: "Type a message to send." };

  const isPlatform = session.role === "super_admin";
  return updateStore((draft) => {
    const ticket = draft.tickets.find((t) => t.id === input.ticketId);
    if (!ticket) throw new Error("That support conversation could not be found.");

    if (isPlatform) {
      platformActor(draft, session.id, "platform.support.chat");
    } else {
      const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
      if (ticket.orgId !== primaryOrgId && ticket.createdByUserId !== session.id) {
        throw new Error("You can only reply to your organisation's support conversations.");
      }
    }

    const now = new Date().toISOString();
    const senderRole: "user" | "platform_admin" = isPlatform ? "platform_admin" : "user";
    if (!Array.isArray(ticket.messages)) {
      ticket.messages = ticket.body
        ? [
            {
              id: `sm-init-${ticket.id}`,
              senderId: ticket.createdByUserId ?? "org",
              senderName: ticket.createdByName ?? "Organisation",
              senderRole: "user",
              body: ticket.body,
              at: ticket.at,
              read: true,
            },
          ]
        : [];
    }
    for (const msg of ticket.messages) {
      if (msg.senderRole !== senderRole) msg.read = true;
    }
    ticket.messages.push({
      id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      senderId: session.id,
      senderName: session.displayName,
      senderRole,
      body,
      at: now,
      read: false,
    });
    ticket.updatedAt = now;
    const preview = body.length > 110 ? `${body.slice(0, 110)}…` : body;

    if (isPlatform) {
      if (ticket.status === "open") ticket.status = "waiting";
      // Never notify primary tenant admins/HR on public website visitor tickets!
      if (ticket.orgId !== "public-visitor") {
        const recipients = new Set<string>();
        if (ticket.createdByUserId) recipients.add(ticket.createdByUserId);
        if (recipients.size === 0) {
          for (const u of draft.users) {
            if (!u.platformRole && (u.role === "institution_admin" || u.role === "hr")) {
              recipients.add(u.id);
            }
          }
        }
        for (const uid of recipients) {
          notice(
            draft,
            uid,
            `Support reply · ${ticket.subject}`,
            `${session.displayName}: ${preview}`,
            `/app/support?ticket=${ticket.id}`,
          );
        }
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_TICKET",
        entity: ticket.id,
        after: `Replied · ${ticket.subject}`,
      });
    } else {
      ticket.status = "open";
      const orgName = draft.tenant.brand?.brandName || draft.tenant.name || "Workspace";
      const admins = draft.users.filter((u) => u.platformRole === "super_admin" || u.platformRole === "support");
      for (const admin of admins) {
        notice(
          draft,
          admin.id,
          `Support message · ${ticket.subject}`,
          `${session.displayName} (${orgName}): ${preview}`,
          `/app/platform/support?ticket=${ticket.id}`,
        );
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: "SUPPORT_REPLY_SENT",
        entity: ticket.id,
        after: ticket.subject,
      });
    }
  })
    .then(async (snapshot) => {
      // Best-effort email notification using the sender's configured email (non-blocking)
      try {
        const ticket = snapshot.tickets.find((t) => t.id === input.ticketId);
        if (ticket) {
          if (isPlatform) {
            const pCfg = resolvePlatformConfig(snapshot.platformConfig);
            const defaults = { senderName: "Aegis Platform", contactEmail: pCfg.supportEmail };
            const mail = await getPublicMailConfig("platform", "platform", defaults);
            let toEmail = "";
            if (ticket.orgId === "public-visitor") {
              const firstPublicMsg = (ticket.messages ?? []).find((m) => m.senderId?.startsWith("public:"));
              const extracted = firstPublicMsg?.senderId?.slice("public:".length).trim() ?? "";
              if (extracted.includes("@")) toEmail = extracted;
              else {
                const emailInBody = ticket.body.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/)?.[0] ?? "";
                toEmail = emailInBody;
              }
            } else {
              const requester = snapshot.users.find((u) => u.id === ticket.createdByUserId);
              toEmail = requester?.email || snapshot.tenant.settings?.contactEmail || "";
            }
            if (mail.ready && toEmail) {
              const subject = `Re: ${ticket.subject} [Support]`;
              void sendMailForScope({
                scopeKey: "platform",
                scope: "platform",
                to: toEmail,
                subject,
                text: `${session.displayName} replied to your support conversation:\n\n${body}`,
                html: buildComposedEmailHtml({
                  senderName: mail.senderName || "Aegis Platform",
                  subject,
                  bodyText: `${session.displayName} replied to your support conversation:\n\n${body}`,
                }),
                sentBy: session.displayName,
                defaults,
              });
            }
          } else {
            const orgName = snapshot.tenant.brand?.brandName || snapshot.tenant.name || "Workspace";
            const defaults = { senderName: orgName, contactEmail: snapshot.tenant.settings?.contactEmail || "" };
            const instScopeKey = institutionMailScopeKey(snapshot.tenant.id);
            const mail = await getPublicMailConfig(instScopeKey, "institution", defaults);
            const pCfg = resolvePlatformConfig(snapshot.platformConfig);
            const pMail = await getPublicMailConfig("platform", "platform");
            const toEmail = pMail.receiveEmail || pCfg.publicContact.email || pCfg.supportEmail || "";
            if (mail.ready && toEmail) {
              const subject = `Support message: ${ticket.subject} (${orgName})`;
              void sendMailForScope({
                scopeKey: instScopeKey,
                scope: "institution",
                to: toEmail,
                subject,
                text: `${session.displayName} (${orgName}) sent a support message:\n\n${body}`,
                html: buildComposedEmailHtml({
                  senderName: mail.senderName || orgName,
                  subject,
                  bodyText: `${session.displayName} (${orgName}) sent a support message:\n\n${body}`,
                }),
                sentBy: session.displayName,
                defaults,
              });
            }
          }
        }
      } catch {
        // Non-blocking: support reply is already persisted in-app.
      }
      return {
        ok: true as const,
        snapshot: isPlatform ? redactForPlatform(snapshot, session.id) : sanitizeSnapshotForClient(snapshot, session),
      };
    })
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function markSupportTicketReadAction(ticketId: string) {
  const session = await gate();
  const isPlatform = session.role === "super_admin";
  const myRole: "user" | "platform_admin" = isPlatform ? "platform_admin" : "user";
  return updateStore((draft) => {
    const ticket = draft.tickets.find((t) => t.id === ticketId);
    const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
    const ownsTicket =
      isPlatform ||
      Boolean(ticket && (ticket.orgId === primaryOrgId || ticket.orgId === draft.tenant.id || ticket.createdByUserId === session.id));
    if (ticket && ownsTicket && Array.isArray(ticket.messages)) {
      for (const msg of ticket.messages) {
        if (msg.senderRole !== myRole) msg.read = true;
      }
    }
    for (const item of draft.notices) {
      if (item.userId === session.id && !item.read && item.href?.includes(ticketId)) {
        item.read = true;
      }
    }
  })
    .then((snapshot) => ({
      ok: true as const,
      snapshot: isPlatform ? redactForPlatform(snapshot, session.id) : sanitizeSnapshotForClient(snapshot, session),
    }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function syncWorkspaceSnapshotAction() {
  const session = await gate();
  const stored = await readStore();
  if (session.impersonation) {
    const ticket = stored.tickets.find((t) => t.id === session.impersonation?.ticketId);
    const req = ticket?.accessRequest;
    const expired = !req || !req.expiresAt || new Date(req.expiresAt).getTime() <= Date.now();
    const stillValid = Boolean(req && req.id === session.impersonation.accessRequestId && req.status === "active" && !expired);
    if (!stillValid) {
      const admin = stored.users.find((u) => u.id === session.impersonation?.adminId && u.platformRole && !u.blocked);
      if (admin) {
        await setSession({
          id: admin.id,
          username: admin.username,
          displayName: admin.displayName,
          role: "super_admin",
          ...(session.impersonation.adminLoginOrigin ? { loginOrigin: session.impersonation.adminLoginOrigin } : {}),
        });
      }
      return {
        ok: true as const,
        snapshot: redactForPlatform(stored),
        impersonationEnded: true as const,
        redirectTo: `/app/platform/support?ticket=${session.impersonation.ticketId}`,
      };
    }
  }
  return {
    ok: true as const,
    snapshot: sanitizeSnapshotForClient(stored, session),
    impersonationEnded: false as const,
  };
}

// ============================================================================
// Platform Team & Granular Access Control (RBAC)
// ============================================================================

const VALID_PLATFORM_ROLES: readonly PlatformRole[] = [
  "super_admin",
  "support",
  "subscription_admin",
  "platform_auditor",
];

function sanitizePlatformPermissions(role: PlatformRole, raw?: PlatformPermission[]): PlatformPermission[] {
  if (role === "super_admin") return [...ALL_PLATFORM_PERMISSIONS];
  const valid = new Set(ALL_PLATFORM_PERMISSIONS);
  const filtered = [...new Set((raw ?? []).filter((p): p is PlatformPermission => valid.has(p)))];
  return filtered.length > 0 ? filtered : [...DEFAULT_PLATFORM_PERMISSIONS[role]];
}

export async function platformCreateStaffAction(input: {
  displayName: string;
  email: string;
  username?: string;
  password: string;
  platformRole: PlatformRole;
  permissions?: PlatformPermission[];
}) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.staff.manage");
    const displayName = input.displayName.trim().slice(0, 80);
    const email = input.email.trim().toLowerCase().slice(0, 120);
    const username = (input.username?.trim().toLowerCase() || email).slice(0, 120);
    const password = input.password;
    const minLen = resolvePlatformConfig(draft.platformConfig).passwordMinLength;

    if (displayName.length < 2) throw new Error("Enter the staff member's full name.");
    if (!email.includes("@") || email.length < 5) throw new Error("Enter a valid email address.");
    if (password.length < minLen) throw new Error(`Password must be at least ${minLen} characters.`);
    if (!VALID_PLATFORM_ROLES.includes(input.platformRole)) throw new Error("Choose a valid platform role.");
    if (draft.users.some((u) => u.username.toLowerCase() === username || u.email.toLowerCase() === email)) {
      throw new Error("An account with that email or username already exists.");
    }

    const perms = sanitizePlatformPermissions(input.platformRole, input.permissions);
    const created: User = {
      id: `user-plat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      username,
      email,
      passwordHash: hashPassword(password),
      role: "super_admin",
      displayName,
      failedAttempts: 0,
      portalCode: portalCodeFor(username, { displayName, isPlatform: true }),
      platformRole: input.platformRole,
      platformPermissions: perms,
      mfaEnabled: false,
      blocked: false,
    };
    draft.users.push(created);
    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_STAFF_ADDED",
      entity: created.id,
      after: `${displayName} (${input.platformRole} · ${perms.length} permissions)`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformUpdateStaffAction(input: {
  userId: string;
  displayName?: string;
  platformRole?: PlatformRole;
  permissions?: PlatformPermission[];
  blocked?: boolean;
  blockedReason?: string;
  newPassword?: string;
  resetMfa?: boolean;
}) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.staff.manage");
    const target = draft.users.find((u) => u.id === input.userId && Boolean(u.platformRole));
    if (!target) throw new Error("That platform staff account could not be found.");

    const isPrimaryAdmin = target.id === "user-platform";
    if (isPrimaryAdmin && (input.blocked || (input.platformRole && input.platformRole !== "super_admin"))) {
      throw new Error("The primary platform super administrator cannot be downgraded or suspended.");
    }
    if (target.id === session.id && input.blocked) {
      throw new Error("You cannot suspend your own signed-in account.");
    }

    const changes: string[] = [];
    if (input.displayName !== undefined) {
      const next = input.displayName.trim().slice(0, 80);
      if (next.length < 2) throw new Error("Name must be at least 2 characters.");
      target.displayName = next;
      changes.push(`name=${next}`);
    }
    if (input.platformRole !== undefined) {
      if (!VALID_PLATFORM_ROLES.includes(input.platformRole)) throw new Error("Invalid platform role.");
      const actorUser = draft.users.find((u) => u.id === session.id);
      if (actorUser?.platformRole !== "super_admin" && (input.platformRole === "super_admin" || target.platformRole === "super_admin")) {
        throw new Error("Only a Super Administrator can assign or modify Super Administrator accounts.");
      }
      target.platformRole = input.platformRole;
      target.platformPermissions = sanitizePlatformPermissions(input.platformRole, input.permissions ?? target.platformPermissions);
      target.sessionVersion = (target.sessionVersion ?? 0) + 1;
      changes.push(`role=${input.platformRole}`);
    } else if (input.permissions !== undefined && target.platformRole) {
      const actorUser = draft.users.find((u) => u.id === session.id);
      if (actorUser?.platformRole !== "super_admin" && target.platformRole === "super_admin") {
        throw new Error("Only a Super Administrator can modify another Super Administrator's permissions.");
      }
      target.platformPermissions = sanitizePlatformPermissions(target.platformRole, input.permissions);
      changes.push(`${target.platformPermissions.length} perms`);
    }
    if (input.blocked !== undefined) {
      target.blocked = Boolean(input.blocked);
      target.blockedReason = target.blocked ? (input.blockedReason?.trim() || "Suspended by platform administrator") : undefined;
      if (!target.blocked) {
        target.failedAttempts = 0;
        target.lockedUntil = undefined;
      }
      changes.push(target.blocked ? "suspended" : "active");
    }
    if (input.newPassword) {
      const minLen = resolvePlatformConfig(draft.platformConfig).passwordMinLength;
      if (input.newPassword.length < minLen) throw new Error(`Password must be at least ${minLen} characters.`);
      target.passwordHash = hashPassword(input.newPassword);
      target.failedAttempts = 0;
      target.lockedUntil = undefined;
      changes.push("password reset");
    }
    if (input.resetMfa) {
      target.mfaEnabled = false;
      target.mfaSecret = undefined;
      target.mfaBackupCodes = undefined;
      changes.push("2FA reset");
    }

    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_STAFF_UPDATED",
      entity: target.id,
      after: `${target.displayName}${changes.length ? ` · ${changes.join(", ")}` : ""}`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformRemoveStaffAction(userId: string) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.staff.manage");
    const target = draft.users.find((u) => u.id === userId && Boolean(u.platformRole));
    if (!target) throw new Error("That platform staff account could not be found.");
    if (target.id === "user-platform") throw new Error("The primary super administrator cannot be removed.");
    if (target.id === session.id) throw new Error("You cannot remove your own active account.");

    draft.users = draft.users.filter((u) => u.id !== userId);
    draft.notices = draft.notices.filter((n) => n.userId !== userId);
    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_STAFF_REMOVED",
      entity: userId,
      after: `${target.displayName} (${target.username})`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

// ============================================================================
// System-Wide Announcements
// ============================================================================

const VALID_SEVERITIES: readonly AnnouncementSeverity[] = ["info", "success", "warning", "critical"];
const VALID_AUDIENCES: readonly AnnouncementAudience[] = ["all", "workspace_users", "admins_only"];

function announcementRecipients(draft: Snapshot, audience: AnnouncementAudience): User[] {
  return draft.users.filter((u) => {
    if (u.blocked) return false;
    if (audience === "workspace_users") return !u.platformRole;
    if (audience === "admins_only") return Boolean(u.platformRole) || u.role === "institution_admin" || u.role === "hr";
    return true;
  });
}

function fanoutAnnouncementNotices(draft: Snapshot, ann: SystemAnnouncement) {
  const recipients = announcementRecipients(draft, ann.audience);
  const prefix = ann.severity === "critical" ? "[URGENT] " : ann.severity === "warning" ? "[Notice] " : "";
  for (const recipient of recipients) {
    notice(
      draft,
      recipient.id,
      `${prefix}${ann.title}`,
      ann.body.slice(0, 260),
      recipient.platformRole ? "/app/platform/configuration?tab=announcements" : "/app/notifications",
    );
  }
}

export async function platformSaveAnnouncementAction(input: {
  id?: string;
  title: string;
  body: string;
  severity: AnnouncementSeverity;
  audience: AnnouncementAudience;
  status: "draft" | "published" | "archived";
  pinned?: boolean;
  dismissible?: boolean;
  ctaLabel?: string;
  ctaHref?: string;
  expiresAt?: string;
}) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.announcements");
    const title = input.title.trim().slice(0, 120);
    const body = input.body.trim().slice(0, 1500);
    if (title.length < 3) throw new Error("Give the announcement a clear headline.");
    if (body.length < 5) throw new Error("Write the announcement message.");

    const severity = VALID_SEVERITIES.includes(input.severity) ? input.severity : "info";
    const audience = VALID_AUDIENCES.includes(input.audience) ? input.audience : "all";
    const status = (["draft", "published", "archived"] as const).includes(input.status) ? input.status : "draft";
    const ctaLabel = input.ctaLabel?.trim().slice(0, 40) || undefined;
    const ctaHrefRaw = input.ctaHref?.trim().slice(0, 200) || undefined;
    const ctaHref = ctaHrefRaw && (ctaHrefRaw.startsWith("/") || ctaHrefRaw.startsWith("https://")) ? ctaHrefRaw : undefined;
    const expiresAt = input.expiresAt?.trim() || undefined;
    const now = new Date().toISOString();

    draft.announcements = draft.announcements ?? [];
    const existing = input.id ? draft.announcements.find((a) => a.id === input.id) : undefined;
    const newlyPublished = status === "published" && existing?.status !== "published";

    if (existing) {
      existing.title = title;
      existing.body = body;
      existing.severity = severity;
      existing.audience = audience;
      existing.status = status;
      existing.pinned = Boolean(input.pinned);
      existing.dismissible = input.dismissible !== false;
      existing.ctaLabel = ctaLabel;
      existing.ctaHref = ctaHref;
      existing.expiresAt = expiresAt;
      if (newlyPublished) {
        existing.publishedAt = now;
        existing.acknowledgedBy = [];
        fanoutAnnouncementNotices(draft, existing);
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: newlyPublished ? "PLATFORM_ANNOUNCEMENT_PUBLISHED" : "PLATFORM_ANNOUNCEMENT_SAVED",
        entity: existing.id,
        after: `${title} (${status} · ${audience})`,
      });
    } else {
      const created: SystemAnnouncement = {
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title,
        body,
        severity,
        audience,
        status,
        pinned: Boolean(input.pinned),
        dismissible: input.dismissible !== false,
        ctaLabel,
        ctaHref,
        expiresAt,
        publishedAt: status === "published" ? now : undefined,
        createdAt: now,
        createdBy: session.displayName,
        acknowledgedBy: [],
      };
      draft.announcements.unshift(created);
      if (status === "published") {
        fanoutAnnouncementNotices(draft, created);
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: status === "published" ? "PLATFORM_ANNOUNCEMENT_PUBLISHED" : "PLATFORM_ANNOUNCEMENT_SAVED",
        entity: created.id,
        after: `${title} (${status} · ${audience})`,
      });
    }
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformAnnouncementStatusAction(id: string, status: "draft" | "published" | "archived") {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.announcements");
    const ann = (draft.announcements ?? []).find((a) => a.id === id);
    if (!ann) throw new Error("That announcement could not be found.");
    const prev = ann.status;
    ann.status = status;
    if (status === "published" && prev !== "published") {
      ann.publishedAt = new Date().toISOString();
      ann.acknowledgedBy = [];
      fanoutAnnouncementNotices(draft, ann);
    }
    appendAudit(draft, {
      actor: session.displayName,
      action: status === "published" ? "PLATFORM_ANNOUNCEMENT_PUBLISHED" : "PLATFORM_ANNOUNCEMENT_SAVED",
      entity: ann.id,
      before: prev,
      after: `${ann.title} · ${status}`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformDeleteAnnouncementAction(id: string) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.announcements");
    const ann = (draft.announcements ?? []).find((a) => a.id === id);
    if (!ann) throw new Error("That announcement could not be found.");
    draft.announcements = (draft.announcements ?? []).filter((a) => a.id !== id);
    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_ANNOUNCEMENT_DELETED",
      entity: id,
      after: ann.title,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function acknowledgeAnnouncementAction(id: string) {
  const session = await gate();
  const isPlatform = session.role === "super_admin";
  return updateStore((draft) => {
    const ann = (draft.announcements ?? []).find((a) => a.id === id);
    if (!ann) return;
    if (!Array.isArray(ann.acknowledgedBy)) ann.acknowledgedBy = [];
    if (!ann.acknowledgedBy.includes(session.id)) {
      ann.acknowledgedBy.push(session.id);
    }
  })
    .then((snapshot) => ({
      ok: true as const,
      snapshot: isPlatform ? redactForPlatform(snapshot, session.id) : sanitizeSnapshotForClient(snapshot, session),
    }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

// ============================================================================
// Consent-Gated Assisted Support Login & Support Tools
// ============================================================================

export async function requestSupportAccessAction(input: {
  ticketId: string;
  targetUserId?: string;
  reason: string;
  durationMinutes?: number;
}) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.support.assist");
    const cfg = resolvePlatformConfig(draft.platformConfig);
    if (!cfg.allowSupportImpersonation || !cfg.features.supportAssistedAccess) {
      throw new Error("Assisted support account login is currently disabled in Platform Settings.");
    }

    const ticket = draft.tickets.find((t) => t.id === input.ticketId);
    if (!ticket) throw new Error("That support ticket could not be found.");
    if (ticket.status === "closed") throw new Error("Re-open the ticket before requesting account access.");

    const candidateUserId = input.targetUserId || ticket.createdByUserId;
    const targetUser = candidateUserId
      ? draft.users.find((u) => u.id === candidateUserId && !u.platformRole)
      : draft.users.find((u) => !u.platformRole && !u.blocked && u.role === "institution_admin");

    if (!targetUser) {
      throw new Error("No workspace user account is linked to this support case.");
    }
    if (targetUser.blocked) {
      throw new Error("This user account is currently blocked and cannot be accessed.");
    }

    const reason = input.reason.trim().slice(0, 300);
    if (reason.length < 5) throw new Error("Provide a brief reason explaining what you will help fix.");

    const durationMinutes = Math.min(
      cfg.maxImpersonationMinutes,
      Math.max(5, Math.round(Number(input.durationMinutes) || 30)),
    );
    const now = new Date().toISOString();
    const requestId = `sar-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

    ticket.accessRequest = {
      id: requestId,
      ticketId: ticket.id,
      requestedByAdminId: session.id,
      requestedByAdminName: session.displayName,
      targetUserId: targetUser.id,
      targetUserName: targetUser.displayName,
      reason,
      durationMinutes,
      status: "pending",
      requestedAt: now,
    };
    if (!Array.isArray(ticket.messages)) ticket.messages = [];
    ticket.messages.push({
      id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      senderId: session.id,
      senderName: session.displayName,
      senderRole: "platform_admin",
      kind: "access_request",
      body: `Requested temporary account access (${durationMinutes} min) to assist ${targetUser.displayName}: ${reason}`,
      at: now,
      read: false,
    });
    ticket.updatedAt = now;
    if (ticket.status === "open") ticket.status = "waiting";

    notice(
      draft,
      targetUser.id,
      `Support permission requested · ${ticket.subject}`,
      `${session.displayName} (Platform Support) is asking for ${durationMinutes}-minute permission to log in to your account to help: ${reason}`,
      `/app/support?ticket=${ticket.id}`,
    );

    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_SUPPORT_ACCESS_REQUESTED",
      entity: ticket.id,
      after: `Target: ${targetUser.displayName} (${durationMinutes}m) · ${reason}`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function respondSupportAccessAction(input: {
  ticketId: string;
  decision: "approved" | "declined";
}) {
  const session = await gate();
  if (session.role === "super_admin") {
    return { ok: false as const, error: "Only the workspace user can approve or decline access to their account." };
  }
  return updateStore((draft) => {
    const ticket = draft.tickets.find((t) => t.id === input.ticketId);
    const req = ticket?.accessRequest;
    if (!ticket || !req) throw new Error("No active support access request was found on this case.");
    if (req.status !== "pending") throw new Error("This access request has already been decided.");
    if (req.targetUserId !== session.id && session.role !== "institution_admin") {
      throw new Error("Only the requested account holder (or organisation admin) can respond.");
    }

    const now = new Date();
    const nowIso = now.toISOString();
    req.status = input.decision;
    req.decidedAt = nowIso;
    if (input.decision === "approved") {
      req.expiresAt = new Date(now.getTime() + req.durationMinutes * 60 * 1000).toISOString();
    }

    if (!Array.isArray(ticket.messages)) ticket.messages = [];
    ticket.messages.push({
      id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      senderId: session.id,
      senderName: session.displayName,
      senderRole: "user",
      kind: input.decision === "approved" ? "access_approved" : "access_declined",
      body:
        input.decision === "approved"
          ? `Approved assisted account access for ${req.durationMinutes} minutes. You may now log in to help resolve this issue.`
          : `Declined the request for assisted account access. Let's continue resolving this over chat.`,
      at: nowIso,
      read: false,
    });
    ticket.updatedAt = nowIso;
    ticket.status = "open";

    notice(
      draft,
      req.requestedByAdminId,
      input.decision === "approved"
        ? `Access approved · ${ticket.subject}`
        : `Access declined · ${ticket.subject}`,
      input.decision === "approved"
        ? `${session.displayName} approved your assisted support login (${req.durationMinutes} min). Open Support to enter their workspace.`
        : `${session.displayName} declined assisted access on "${ticket.subject}".`,
      `/app/platform/support?ticket=${ticket.id}`,
    );

    appendAudit(draft, {
      actor: session.displayName,
      action: input.decision === "approved" ? "SUPPORT_ACCESS_APPROVED" : "SUPPORT_ACCESS_DECLINED",
      entity: ticket.id,
      after: `${req.requestedByAdminName} (${req.durationMinutes}m)`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function revokeSupportAccessAction(ticketId: string) {
  const session = await gate();
  const isPlatform = session.role === "super_admin";
  return updateStore((draft) => {
    const ticket = draft.tickets.find((t) => t.id === ticketId);
    const req = ticket?.accessRequest;
    if (!ticket || !req) throw new Error("No support access session found.");
    if (!isPlatform && req.targetUserId !== session.id && session.role !== "institution_admin") {
      throw new Error("You cannot revoke this support access session.");
    }
    if (isPlatform) {
      platformActor(draft, session.id, "platform.support.assist");
    }

    const nowIso = new Date().toISOString();
    req.status = "revoked";
    req.endedAt = nowIso;
    if (!Array.isArray(ticket.messages)) ticket.messages = [];
    ticket.messages.push({
      id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      senderId: session.id,
      senderName: session.displayName,
      senderRole: isPlatform ? "platform_admin" : "user",
      kind: "access_revoked",
      body: isPlatform
        ? "Cancelled the assisted account access request."
        : "Revoked assisted account access immediately.",
      at: nowIso,
      read: false,
    });
    ticket.updatedAt = nowIso;

    const notifyTarget = isPlatform ? req.targetUserId : req.requestedByAdminId;
    notice(
      draft,
      notifyTarget,
      `Support access revoked · ${ticket.subject}`,
      `${session.displayName} revoked the assisted support session.`,
      isPlatform ? `/app/support?ticket=${ticket.id}` : `/app/platform/support?ticket=${ticket.id}`,
    );

    appendAudit(draft, {
      actor: session.displayName,
      action: "SUPPORT_ACCESS_REVOKED",
      entity: ticket.id,
      after: `Revoked by ${session.displayName}`,
    });
  })
    .then((snapshot) => ({
      ok: true as const,
      snapshot: isPlatform ? redactForPlatform(snapshot, session.id) : sanitizeSnapshotForClient(snapshot, session),
    }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function enterSupportAccessAction(ticketId: string) {
  const session = await gate();
  let targetSessionPayload: Parameters<typeof setSession>[0] | null = null;

  const result = await updateStore((draft) => {
    platformActor(draft, session.id, "platform.support.assist");
    const cfg = resolvePlatformConfig(draft.platformConfig);
    if (!cfg.allowSupportImpersonation || !cfg.features.supportAssistedAccess) {
      throw new Error("Assisted support account login is disabled in Platform Settings.");
    }

    const ticket = draft.tickets.find((t) => t.id === ticketId);
    const req = ticket?.accessRequest;
    if (!ticket || !req) throw new Error("No support access request exists for this case.");
    if (req.status !== "approved" && req.status !== "active") {
      throw new Error("User permission must be approved before logging in to their account.");
    }
    const now = new Date();
    const nowIso = now.toISOString();
    if (!req.expiresAt || new Date(req.expiresAt).getTime() <= now.getTime()) {
      req.status = "expired";
      throw new Error("This approved access window has expired. Request a new window from the user.");
    }

    const targetUser = draft.users.find((u) => u.id === req.targetUserId && !u.platformRole);
    if (!targetUser || targetUser.blocked) {
      throw new Error("The target workspace account is unavailable or blocked.");
    }

    const isFirstEntry = req.status !== "active";
    req.status = "active";
    if (!req.startedAt) req.startedAt = nowIso;

    if (isFirstEntry) {
      if (!Array.isArray(ticket.messages)) ticket.messages = [];
      ticket.messages.push({
        id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        senderId: session.id,
        senderName: session.displayName,
        senderRole: "platform_admin",
        kind: "access_started",
        body: `${session.displayName} entered ${targetUser.displayName}'s workspace in audited Assisted Support Mode.`,
        at: nowIso,
        read: false,
      });
      ticket.updatedAt = nowIso;
      notice(
        draft,
        targetUser.id,
        `Assisted support session started`,
        `${session.displayName} has logged in to help on "${ticket.subject}". You can revoke access anytime from Support.`,
        `/app/support?ticket=${ticket.id}`,
      );
    }

    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_SUPPORT_ACCESS_STARTED",
      entity: ticket.id,
      after: `Entered ${targetUser.displayName} (${targetUser.role}) until ${req.expiresAt}`,
    });

    targetSessionPayload = {
      id: targetUser.id,
      username: targetUser.username,
      displayName: targetUser.displayName,
      role: targetUser.role,
      personId: targetUser.personId,
      impersonation: {
        adminId: session.id,
        adminUsername: session.username,
        adminDisplayName: session.displayName,
        adminLoginOrigin: session.loginOrigin,
        ticketId: ticket.id,
        accessRequestId: req.id,
        expiresAt: req.expiresAt,
        startedAt: req.startedAt,
      },
    };
  })
    .then(async () => {
      if (!targetSessionPayload) throw new Error("Failed to establish assisted session.");
      await setSession(targetSessionPayload);
      return { ok: true as const, redirectTo: "/app" };
    })
    .catch((error: Error) => ({ ok: false as const, error: error.message }));

  return result;
}

export async function exitSupportAccessAction(summaryNote?: string) {
  const session = await gate();
  if (!session.impersonation) {
    return { ok: false as const, error: "No assisted support session is active." };
  }
  const imp = session.impersonation;
  const noteText = summaryNote?.trim().slice(0, 500);

  let restoredSession: Parameters<typeof setSession>[0] | null = null;
  const result = await updateStore((draft) => {
    const admin = draft.users.find((u) => u.id === imp.adminId && u.platformRole && !u.blocked);
    if (!admin) throw new Error("Could not locate your original platform administrator account.");

    const ticket = draft.tickets.find((t) => t.id === imp.ticketId);
    const nowIso = new Date().toISOString();
    if (ticket?.accessRequest && ticket.accessRequest.id === imp.accessRequestId) {
      if (ticket.accessRequest.status === "active" || ticket.accessRequest.status === "approved") {
        ticket.accessRequest.status = "ended";
      }
      ticket.accessRequest.endedAt = nowIso;
      if (noteText) ticket.accessRequest.summaryNote = noteText;

      if (!Array.isArray(ticket.messages)) ticket.messages = [];
      ticket.messages.push({
        id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        senderId: admin.id,
        senderName: admin.displayName,
        senderRole: "platform_admin",
        kind: "access_ended",
        body: noteText
          ? `Assisted support session ended. Summary: ${noteText}`
          : `Assisted support session ended by ${admin.displayName}.`,
        at: nowIso,
        read: false,
      });
      ticket.updatedAt = nowIso;

      notice(
        draft,
        ticket.accessRequest.targetUserId,
        `Assisted support session ended · ${ticket.subject}`,
        noteText
          ? `${admin.displayName} finished assisting your account: ${noteText}`
          : `${admin.displayName} has exited your workspace.`,
        `/app/support?ticket=${ticket.id}`,
      );
    }

    appendAudit(draft, {
      actor: admin.displayName,
      action: "PLATFORM_SUPPORT_ACCESS_ENDED",
      entity: imp.ticketId,
      after: noteText ? `Exited ${session.displayName} · ${noteText}` : `Exited ${session.displayName}`,
    });

    restoredSession = {
      id: admin.id,
      username: admin.username,
      displayName: admin.displayName,
      role: "super_admin",
      ...(imp.adminLoginOrigin ? { loginOrigin: imp.adminLoginOrigin } : {}),
    };
  })
    .then(async () => {
      if (restoredSession) await setSession(restoredSession);
      return { ok: true as const, redirectTo: `/app/platform/support?ticket=${imp.ticketId}` };
    })
    .catch((error: Error) => ({ ok: false as const, error: error.message }));

  return result;
}

export async function platformSupportAddNoteAction(ticketId: string, body: string) {
  const session = await gate();
  const text = body.trim().slice(0, 1000);
  if (text.length < 2) return { ok: false as const, error: "Write an internal note." };
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.support.chat");
    const ticket = draft.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error("Support conversation not found.");
    if (!Array.isArray(ticket.internalNotes)) ticket.internalNotes = [];
    ticket.internalNotes.unshift({
      id: `sn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      authorId: session.id,
      authorName: session.displayName,
      body: text,
      at: new Date().toISOString(),
    });
    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_TICKET",
      entity: ticket.id,
      after: "Internal support note added",
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformSupportUpdateMetaAction(input: {
  ticketId: string;
  priority?: "low" | "normal" | "high" | "urgent";
  category?: string;
  status?: "open" | "waiting" | "closed";
}) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.support.chat");
    const ticket = draft.tickets.find((t) => t.id === input.ticketId);
    if (!ticket) throw new Error("Support conversation not found.");
    const updates: string[] = [];
    if (input.priority && (["low", "normal", "high", "urgent"] as const).includes(input.priority)) {
      ticket.priority = input.priority;
      updates.push(`priority=${input.priority}`);
    }
    if (input.category?.trim()) {
      ticket.category = input.category.trim().slice(0, 48);
      updates.push(`category=${ticket.category}`);
    }
    if (input.status && (["open", "waiting", "closed"] as const).includes(input.status)) {
      ticket.status = input.status;
      updates.push(`status=${input.status}`);
    }
    ticket.updatedAt = new Date().toISOString();
    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_TICKET",
      entity: ticket.id,
      after: updates.join(" · ") || "Updated metadata",
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformSupportAccountToolAction(input: {
  ticketId: string;
  targetUserId: string;
  tool: "unlock" | "reset_mfa" | "temp_password";
}) {
  const session = await gate();
  let issuedPassword: string | undefined;

  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.support.assist");
    const ticket = draft.tickets.find((t) => t.id === input.ticketId);
    if (!ticket) throw new Error("Support ticket not found.");
    const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
    const target = draft.users.find((u) => u.id === input.targetUserId && !u.platformRole);
    if (!target) throw new Error("Target workspace user not found.");
    const isTicketOwner = ticket.createdByUserId === target.id || ticket.accessRequest?.targetUserId === target.id;
    const sameOrg =
      ticket.orgId === primaryOrgId ||
      ticket.orgId === draft.tenant.id ||
      (target.linkedOrgId && target.linkedOrgId === ticket.orgId);
    if (!isTicketOwner && !sameOrg) {
      throw new Error("Target user does not belong to this support ticket's organisation.");
    }

    const nowIso = new Date().toISOString();
    if (!Array.isArray(ticket.messages)) ticket.messages = [];

    if (input.tool === "unlock") {
      target.failedAttempts = 0;
      target.lockedUntil = undefined;
      target.blocked = false;
      target.blockedReason = undefined;
      ticket.messages.push({
        id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        senderId: session.id,
        senderName: session.displayName,
        senderRole: "platform_admin",
        kind: "system",
        body: `Account unlocked for ${target.displayName} by Platform Support.`,
        at: nowIso,
        read: false,
      });
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_USER_UNLOCKED",
        entity: target.id,
        after: `Unlocked via ticket ${ticket.id}`,
      });
    } else if (input.tool === "reset_mfa") {
      target.mfaEnabled = false;
      target.mfaSecret = undefined;
      target.mfaBackupCodes = undefined;
      ticket.messages.push({
        id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        senderId: session.id,
        senderName: session.displayName,
        senderRole: "platform_admin",
        kind: "system",
        body: `Two-factor authenticator (2FA) was reset for ${target.displayName}. Please re-enable 2FA in Settings once signed in.`,
        at: nowIso,
        read: false,
      });
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_USER_MFA_RESET",
        entity: target.id,
        after: `2FA reset via ticket ${ticket.id}`,
      });
    } else if (input.tool === "temp_password") {
      const temp = `Aegis-${randomBytes(4).toString("hex").toUpperCase()}!`;
      issuedPassword = temp;
      target.passwordHash = hashPassword(temp);
      target.failedAttempts = 0;
      target.lockedUntil = undefined;
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_USER_PASSWORD_RESET",
        entity: target.id,
        after: `Temporary password issued via ticket ${ticket.id}`,
      });
    }
    ticket.updatedAt = nowIso;
  })
    .then((snapshot) => ({
      ok: true as const,
      snapshot: redactForPlatform(snapshot),
      ...(issuedPassword ? { tempPassword: issuedPassword } : {}),
    }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

// ============================================================================
// System Health, Audit Integrity & Maintenance Utilities
// ============================================================================

export async function verifyAuditChainAction() {
  const session = await gate();
  const stored = await readStore();
  platformActor(stored, session.id, "platform.audit");
  let prev = "GENESIS";
  const brokenIds: string[] = [];
  for (const row of stored.audit) {
    const body = {
      id: row.id,
      at: row.at,
      actor: row.actor,
      action: row.action,
      entity: row.entity,
      before: row.before,
      after: row.after,
    };
    const expected = createHash("sha256").update(prev + JSON.stringify(body)).digest("hex");
    if (row.prevHash !== prev || row.hash !== expected) {
      brokenIds.push(row.id);
    }
    prev = row.hash;
  }
  return {
    ok: true as const,
    total: stored.audit.length,
    verified: stored.audit.length - brokenIds.length,
    intact: brokenIds.length === 0,
    brokenIds,
    checkedAt: new Date().toISOString(),
  };
}

export async function platformUnlockUserAction(userId: string) {
  const session = await gate();
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.config");
    const target = draft.users.find((u) => u.id === userId);
    if (!target) throw new Error("User account not found.");
    target.failedAttempts = 0;
    target.lockedUntil = undefined;
    target.blocked = false;
    target.blockedReason = undefined;
    appendAudit(draft, {
      actor: session.displayName,
      action: "PLATFORM_USER_UNLOCKED",
      entity: target.id,
      after: target.displayName,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformCleanupAction(kind: "purge_closed_tickets" | "clear_read_notices") {
  const session = await gate();
  let removed = 0;
  return updateStore((draft) => {
    platformActor(draft, session.id, "platform.config");
    if (kind === "purge_closed_tickets") {
      const before = draft.tickets.length;
      draft.tickets = draft.tickets.filter((t) => t.status !== "closed");
      removed = before - draft.tickets.length;
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_MAINTENANCE_CLEANUP",
        entity: "tickets",
        after: `Purged ${removed} resolved support case(s)`,
      });
    } else {
      const before = draft.notices.length;
      draft.notices = draft.notices.filter((n) => !n.read);
      removed = before - draft.notices.length;
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_MAINTENANCE_CLEANUP",
        entity: "notices",
        after: `Cleared ${removed} read notification(s)`,
      });
    }
  })
    .then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot), removed }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function deleteAuditLogsAction(ids: string[], scope: "workspace" | "platform" = "workspace") {
  const session = await gate();
  const uniqueIds = [...new Set(ids.map((v) => String(v || "").trim()).filter(Boolean))];
  if (!uniqueIds.length) {
    return { ok: false as const, error: "Select at least one audit log entry to delete." };
  }
  let removed = 0;
  return updateStore((draft) => {
    if (scope === "platform") {
      platformActor(draft, session.id, "platform.audit");
    } else if (session.role !== "institution_admin" && session.role !== "hr" && session.role !== "super_admin") {
      throw new Error("Only Organisation Administrators and HR can delete workspace audit logs.");
    }

    const sessionIdsToRemove = new Set(
      uniqueIds.filter((id) => id.startsWith("ses-")).map((id) => id.slice(4)),
    );
    const auditIdsToRemove = new Set(uniqueIds.filter((id) => !id.startsWith("ses-")));

    const allowedUserIds = new Set(
      draft.users
        .filter((u) => (scope === "platform" ? Boolean(u.platformRole) : !u.platformRole))
        .map((u) => u.id),
    );

    if (sessionIdsToRemove.size > 0 && Array.isArray(draft.sessions)) {
      const beforeSes = draft.sessions.length;
      draft.sessions = draft.sessions.filter(
        (s) => !(sessionIdsToRemove.has(s.id) && allowedUserIds.has(s.userId)),
      );
      removed += beforeSes - draft.sessions.length;
    }

    if (auditIdsToRemove.size > 0) {
      const beforeAudit = draft.audit.length;
      const isPlatformAction = (action: string) =>
        action.startsWith("PLATFORM_") ||
        action.startsWith("SUPPORT_") ||
        action.startsWith("PUBLIC_") ||
        action.startsWith("PAYMENT_") ||
        action.startsWith("SUBSCRIPTION_");

      draft.audit = draft.audit.filter((entry) => {
        if (!auditIdsToRemove.has(entry.id)) return true;
        if (scope === "platform") return !isPlatformAction(entry.action);
        // Workspace scope may never delete platform/public/payment entries
        if (entry.action.startsWith("PLATFORM_") || entry.action.startsWith("PUBLIC_") || entry.action.startsWith("PAYMENT_")) {
          return true;
        }
        return false;
      });
      removed += beforeAudit - draft.audit.length;
      if (beforeAudit !== draft.audit.length) {
        rechainAudit(draft);
      }
    }

    if (removed === 0) {
      throw new Error("No matching audit log entries could be deleted.");
    }
  })
    .then((snapshot) => ({
      ok: true as const,
      removed,
      snapshot: scope === "platform" ? redactForPlatform(snapshot) : sanitizeSnapshotForClient(snapshot, session),
    }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}


