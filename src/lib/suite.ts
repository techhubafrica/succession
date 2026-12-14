import type {
  NoticePref,
  OrgHat,
  Role,
  SessionUser,
  Snapshot,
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
  platform_auditor: "Platform Auditor",
} as const;

export const ROLE_HATS: Partial<Record<Role, OrgHat[]>> = {
  institution_admin: ["org_admin", "executive"],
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

export function canApprovePlan(snapshot: Snapshot, session: SessionUser) {
  if (session.role === "super_admin" || session.role === "auditor" || session.role === "employee") return false;
  const owner = snapshot.tenant.settings?.approvalOwner ?? "executive";
  const hats = hatsFor(snapshot, session.id);
  if (owner === "committee") return hats.includes("succession_committee");
  return hats.includes("executive");
}

export function canReviewPlan(snapshot: Snapshot, session: SessionUser) {
  if (session.role === "super_admin" || session.role === "auditor") return false;
  const hats = hatsFor(snapshot, session.id);
  return hats.some((hat) => hat === "hr_director" || hat === "hr_manager" || hat === "hr_officer" || hat === "assessment_officer");
}

export function canEditSuite(snapshot: Snapshot, session: SessionUser) {
  if (session.role === "super_admin" || session.role === "auditor" || session.role === "employee") return false;
  const hats = hatsFor(snapshot, session.id);
  return hats.some((hat) => ["org_admin", "hr_director", "hr_manager", "hr_officer", "department_head", "training_coordinator", "assessment_officer"].includes(hat))
    || session.role === "hr"
    || session.role === "institution_admin"
    || session.role === "branch_manager";
}

/** One person named on more than one critical chair. */
export function successionConflicts(snapshot: Snapshot) {
  const map = new Map<string, { roleId: string; title: string; readiness: string }[]>();
  for (const role of snapshot.roles) {
    for (const successor of role.successors) {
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
      const person = snapshot.people.find((item) => item.id === successor.personId);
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

/** Platform staff receive organisation names, plans, and counts. Not employee records. */
export function redactForPlatform(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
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
    delegations: [],
    units: [],
    courses: snapshot.courses.map((course) => ({ ...course, enrolments: [] })),
    readinessLog: [],
    notices: snapshot.notices.filter((notice) => snapshot.users.some((user) => user.id === notice.userId && user.platformRole)),
  };
}
