import type { Role } from "./types";

const ALL = [
  "leave.request",
  "leave.approve",
  "leave.admin",
  "people.view",
  "people.edit",
  "people.import",
  "people.remove",
  "kpi.view",
  "kpi.edit",
  "appraisal.self",
  "appraisal.review",
  "appraisal.hr",
  "appraisal.finalize",
  "succession.view",
  "succession.edit",
  "org.manage",
  "org.settings",
  "mail.manage",
  "brand.edit",
  "audit.view",
  "ai.review",
  "workflow.edit",
  "tenant.manage",
  "insights.view",
  "calibration.view",
  "governance.view",
  "invites.manage",
  "messages.use",
] as const;

export type Permission = (typeof ALL)[number];

const MATRIX: Record<Role, Permission[]> = {
  employee: ["leave.request", "kpi.view", "appraisal.self", "messages.use"],
  supervisor: [
    "leave.request",
    "leave.approve",
    "people.view",
    "people.remove",
    "kpi.view",
    "appraisal.self",
    "appraisal.review",
    "succession.view",
    "succession.edit",
    "insights.view",
    "invites.manage",
    "messages.use",
  ],
  branch_manager: [
    "leave.request",
    "leave.approve",
    "people.view",
    "people.import",
    "people.remove",
    "kpi.view",
    "kpi.edit",
    "appraisal.self",
    "appraisal.review",
    "succession.view",
    "succession.edit",
    "org.manage",
    "insights.view",
    "invites.manage",
    "messages.use",
  ],
  regional_director: [
    "leave.request",
    "leave.approve",
    "people.view",
    "people.import",
    "people.remove",
    "kpi.view",
    "kpi.edit",
    "appraisal.self",
    "appraisal.review",
    "succession.view",
    "succession.edit",
    "insights.view",
    "invites.manage",
    "messages.use",
  ],
  hr: [
    "leave.request",
    "leave.approve",
    "leave.admin",
    "people.view",
    "people.edit",
    "people.import",
    "kpi.view",
    "kpi.edit",
    "appraisal.self",
    "appraisal.review",
    "appraisal.hr",
    "appraisal.finalize",
    "succession.view",
    "succession.edit",
    "org.manage",
    "org.settings",
    "mail.manage",
    "ai.review",
    "workflow.edit",
    "audit.view",
    "insights.view",
    "calibration.view",
    "invites.manage",
    "messages.use",
    "people.remove",
  ],
  auditor: ["people.view", "kpi.view", "succession.view", "insights.view", "audit.view", "governance.view", "messages.use"],
  // Institution Administrators monitor and oversee all operations & configuration,
  // but do NOT approve operational requests (leave, appraisals, promotions, succession, AI drafts). HR is the final approver.
  institution_admin: ALL.filter(
    (p) =>
      p !== "tenant.manage" &&
      p !== "leave.approve" &&
      p !== "appraisal.review" &&
      p !== "appraisal.hr" &&
      p !== "appraisal.finalize" &&
      p !== "ai.review",
  ),
  super_admin: ["tenant.manage", "audit.view", "ai.review"],
};

export function can(role: Role, permission: Permission) {
  return MATRIX[role].includes(permission);
}

export function permissionsFor(role: Role) {
  return MATRIX[role];
}

export const ROLE_RANK: Record<Role, number> = {
  employee: 1,
  auditor: 2,
  supervisor: 3,
  branch_manager: 4,
  regional_director: 5,
  hr: 6,
  institution_admin: 7,
  super_admin: 8,
};

/**
 * Enforces strict vertical role hierarchy:
 * - Only `institution_admin` (or `super_admin`) may assign `hr` or `institution_admin`.
 * - Non-admins may only assign roles strictly below their own rank (never equal or higher).
 * - Nobody in a workspace may ever assign `super_admin`.
 */
export function canAssignRole(actorRole: Role, targetRole: Role): boolean {
  if (targetRole === "super_admin") return false;
  if (actorRole === "super_admin") return true;
  if (actorRole === "institution_admin") return true;
  if (targetRole === "institution_admin" || targetRole === "hr") return false;
  return ROLE_RANK[actorRole] > ROLE_RANK[targetRole];
}
