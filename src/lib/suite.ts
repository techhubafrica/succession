import type {
  CareerPath,
  CompetencyItem,
  CriticalRole,
  HatGrant,
  JobFamily,
  JobGrade,
  NoticePref,
  OrgHat,
  OrgSettings,
  PlatformAccount,
  PlatformMember,
  PlatformUnit,
  PlatformConfig,
  Role,
  SessionLog,
  SessionUser,
  Snapshot,
  SuccessionCycle,
  SupportTicket,
  TrainingCourse,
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

const ROLE_HATS: Partial<Record<Role, OrgHat[]>> = {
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

function families(): JobFamily[] {
  return [
    { id: "fam-retail", name: "Retail banking", description: "Customer-facing branch roles, from teller to branch manager." },
    { id: "fam-finance", name: "Finance", description: "Financial management, reporting, and control." },
    { id: "fam-people", name: "People and culture", description: "HR, talent, and succession administration." },
    { id: "fam-tech", name: "Technology", description: "Specialist technology roles. Not every chair is on the strategic slate." },
  ];
}

function grades(): JobGrade[] {
  return [
    { id: "g1", name: "Career level 1", level: 1, familyId: "fam-retail" },
    { id: "g2", name: "Career level 2", level: 2, familyId: "fam-retail" },
    { id: "g3", name: "Career level 3", level: 3, familyId: "fam-retail" },
    { id: "g4", name: "Career level 4", level: 4, familyId: "fam-retail" },
    { id: "g5", name: "Career level 5", level: 5, familyId: "fam-finance" },
    { id: "g-tech", name: "Specialist", level: 2, familyId: "fam-tech" },
  ];
}

function library(): CompetencyItem[] {
  const rows: [string, string, string, string][] = [
    ["leadership", "Leadership", "Leadership", "Ability to lead teams"],
    ["strategy", "Strategic thinking", "Leadership", "Ability to plan long-term"],
    ["service", "Communication", "Behaviour", "Effective communication with customers and colleagues"],
    ["financial", "Financial management", "Technical", "Managing financial resources"],
    ["decision", "Decision-making", "Leadership", "Making informed decisions"],
    ["cash", "Technical expertise", "Technical", "Role-specific professional skills"],
    ["risk", "Risk management", "Risk", "Identifying and managing risks"],
    ["lending", "Credit and lending", "Technical", "Sound credit judgement"],
    ["coaching", "Coaching", "Leadership", "Developing other people"],
  ];
  return rows.map(([key, name, category, description]) => ({
    id: `comp-${key}`,
    key,
    name,
    category,
    description,
    source: "template" as const,
  }));
}

function settings(snapshot: Snapshot): OrgSettings {
  return {
    type: "Bank",
    industry: snapshot.tenant.sectorLabel || "Commercial banking",
    contactEmail: "akosua.mensah@meridian.bank",
    contactPhone: "+233 30 000 0000",
    locations: [snapshot.tenant.country || "Ghana", "Accra", "Kumasi"].filter((value, index, list) => list.indexOf(value) === index),
    financialYearStart: "01-01",
    planningPeriod: "FY2026",
    approvalOwner: "executive",
    retentionYears: 7,
    assessmentMethod: "Each position keeps its own evidence. The workspace does not impose one scoring formula.",
  };
}

function personName(snapshot: Snapshot, id?: string) {
  if (!id) return "";
  const person = snapshot.people.find((row) => row.id === id);
  return person ? `${person.firstName} ${person.lastName}` : "";
}

const PORTRAIT: Record<string, string> = {
  "p-selorm": "/portraits/selorm.jpg",
  "p-akosua": "/portraits/akosua.jpg",
  "p-kwame": "/portraits/kwame.jpg",
  "p-efua": "/portraits/efua.jpg",
  "p-nana": "/portraits/nana.jpg",
  "p-ama": "/portraits/ama.jpg",
  "p-abena": "/portraits/abena.jpg",
  "p-kofi": "/portraits/kofi.jpg",
  "p-yaw": "/portraits/yaw.jpg",
};

function tenantDirectory(snapshot: Snapshot): PlatformMember[] {
  return snapshot.people
    .filter((person) => person.status !== "separated")
    .map((person) => ({
      id: person.id,
      name: `${person.firstName} ${person.lastName}`,
      title: person.title,
      unitId: person.unitId,
      photo: PORTRAIT[person.id],
    }));
}

function tenantStructure(snapshot: Snapshot): PlatformUnit[] {
  const active = snapshot.units.filter((unit) => !unit.archived);
  const peopleIn = (id: string) => snapshot.people.filter((person) => person.unitId === id && person.status !== "separated").length;
  const children = new Map<string, string[]>();
  for (const unit of active) {
    if (!unit.parentId) continue;
    const list = children.get(unit.parentId) ?? [];
    list.push(unit.id);
    children.set(unit.parentId, list);
  }
  const totals = new Map<string, number>();
  const total = (id: string): number => {
    const cached = totals.get(id);
    if (cached != null) return cached;
    const value = peopleIn(id) + (children.get(id) ?? []).reduce((sum, child) => sum + total(child), 0);
    totals.set(id, value);
    return value;
  };
  return active.map((unit) => ({
    id: unit.id,
    parentId: unit.parentId,
    name: unit.name,
    kind: unit.kind,
    headcount: unit.headcountTarget ?? total(unit.id),
    lead: personName(snapshot, unit.headId),
  }));
}

function orgs(snapshot: Snapshot): PlatformAccount[] {
  return [
    {
      id: "org-meridian",
      name: snapshot.tenant.name || "Meridian Bank",
      industry: snapshot.tenant.sectorLabel || "Commercial banking",
      type: "Bank",
      country: snapshot.tenant.country || "Ghana",
      plan: snapshot.tenant.plan,
      status: "active",
      seats: 250,
      usedSeats: snapshot.people.length,
      renewsOn: "2027-03-01",
      contact: "akosua.mensah@meridian.bank",
      locations: ["Accra", "Kumasi"],
      logoUrl: "/brand/meridian-mark.jpg",
      coverUrl: "/brand/meridian-hq.jpg",
      units: tenantStructure(snapshot),
      members: tenantDirectory(snapshot),
    },
    {
      id: "org-harbour",
      name: "Harbour Clinics",
      industry: "Healthcare",
      type: "Hospital group",
      country: "Ghana",
      plan: "trial",
      status: "pending",
      seats: 40,
      usedSeats: 4,
      renewsOn: "2027-01-15",
      contact: "hello@harbour.example",
      locations: ["Tema"],
      logoUrl: "/brand/harbour-mark.jpg",
      coverUrl: "/brand/harbour-cover.jpg",
      units: [
        { id: "org-harbour-root", parentId: null, name: "Harbour Clinics", kind: "organisation", headcount: 40, lead: "" },
        { id: "org-harbour-gh", parentId: "org-harbour-root", name: "Ghana", kind: "country", headcount: 40, lead: "" },
        { id: "org-harbour-accra", parentId: "org-harbour-gh", name: "Greater Accra", kind: "region", headcount: 40, lead: "" },
        { id: "org-harbour-tema", parentId: "org-harbour-accra", name: "Tema Hospital", kind: "branch", headcount: 28, lead: "Adwoa Nyarko" },
        { id: "org-harbour-nursing", parentId: "org-harbour-tema", name: "Nursing", kind: "department", headcount: 16, lead: "Kojo Annan" },
        { id: "org-harbour-community", parentId: "org-harbour-accra", name: "Community Clinic", kind: "branch", headcount: 12, lead: "Maame Serwaa" },
      ],
      members: [
        { id: "hc-adwoa", name: "Adwoa Nyarko", title: "Medical Director", unitId: "org-harbour-tema", photo: "/portraits/adwoa.jpg" },
        { id: "hc-kojo", name: "Kojo Annan", title: "Nurse Manager", unitId: "org-harbour-nursing", photo: "/portraits/kojo.jpg" },
        { id: "hc-esi", name: "Esi Quaye", title: "Midwife", unitId: "org-harbour-nursing", photo: "/portraits/esi.jpg" },
        { id: "hc-yaa", name: "Maame Serwaa", title: "Clinic Lead", unitId: "org-harbour-community", photo: "/portraits/yaa.jpg" },
      ],
    },
    {
      id: "org-north",
      name: "Northline Logistics",
      industry: "Industrial",
      type: "Private company",
      country: "Kenya",
      plan: "enterprise",
      status: "suspended",
      seats: 800,
      usedSeats: 640,
      renewsOn: "2026-12-01",
      contact: "people@northline.example",
      locations: ["Nairobi", "Mombasa"],
      logoUrl: "/brand/northline-mark.jpg",
      coverUrl: "/brand/northline-cover.jpg",
      units: [
        { id: "org-north-root", parentId: null, name: "Northline Logistics", kind: "organisation", headcount: 640, lead: "" },
        { id: "org-north-ke", parentId: "org-north-root", name: "Kenya", kind: "country", headcount: 640, lead: "James Otieno" },
        { id: "org-north-nairobi", parentId: "org-north-ke", name: "Nairobi", kind: "region", headcount: 420, lead: "" },
        { id: "org-north-coast", parentId: "org-north-ke", name: "Coast", kind: "region", headcount: 220, lead: "" },
        { id: "org-north-hub", parentId: "org-north-nairobi", name: "Nairobi Hub", kind: "branch", headcount: 420, lead: "James Otieno" },
        { id: "org-north-fleet", parentId: "org-north-hub", name: "Fleet", kind: "department", headcount: 180, lead: "Amina Hassan" },
        { id: "org-north-warehouse", parentId: "org-north-hub", name: "Warehouse", kind: "department", headcount: 90, lead: "Peter Mwangi" },
        { id: "org-north-port", parentId: "org-north-coast", name: "Mombasa Port", kind: "branch", headcount: 220, lead: "Fatuma Ali" },
      ],
      members: [
        { id: "nl-james", name: "James Otieno", title: "Country Director", unitId: "org-north-hub", photo: "/portraits/james.jpg" },
        { id: "nl-amina", name: "Amina Hassan", title: "Fleet Lead", unitId: "org-north-fleet", photo: "/portraits/amina.jpg" },
        { id: "nl-peter", name: "Peter Mwangi", title: "Warehouse Supervisor", unitId: "org-north-warehouse", photo: "/portraits/peter.jpg" },
        { id: "nl-fatuma", name: "Fatuma Ali", title: "Port Manager", unitId: "org-north-port", photo: "/portraits/fatuma.jpg" },
      ],
    },
  ];
}

function tickets(): SupportTicket[] {
  return [
    { id: "tk-1", orgId: "org-harbour", subject: "Onboarding checklist", status: "open", body: "Harbour Clinics asked for a walkthrough before activation. No employee file has been uploaded.", at: "2026-12-08T09:00:00.000Z" },
    { id: "tk-2", orgId: "org-north", subject: "Subscription lapsed", status: "waiting", body: "Enterprise renewal was due on 1 December 2026. The workspace is suspended. Employee records stay with the organisation.", at: "2026-12-02T11:20:00.000Z" },
  ];
}

function cycles(roles: CriticalRole[]): SuccessionCycle[] {
  const ids = ["cr-finance", "cr-bm", "cr-sup", "cr-kumasi"].filter((id) => roles.some((role) => role.id === id));
  return [{
    id: "cyc-fy26",
    name: "FY2026 leadership slate",
    period: "FY2026",
    objective: "Prepare future leaders for Finance, HR, Operations, and the branch network.",
    status: "in_review",
    positionIds: ids,
    openedOn: "2026-10-01",
  }];
}

function courses(): TrainingCourse[] {
  return [
    {
      id: "tr-fin",
      title: "Advanced financial management",
      category: "Finance",
      provider: "Institute of Chartered Accountants",
      startsOn: "2026-11-01",
      endsOn: "2027-06-30",
      budget: 18000,
      seats: 12,
      enrolments: [{ personId: "p-ama", attendance: "attended", score: 4 }],
    },
    {
      id: "tr-lead",
      title: "Leadership programme",
      category: "Leadership",
      provider: "Internal academy",
      startsOn: "2027-01-15",
      endsOn: "2027-03-31",
      budget: 9000,
      seats: 16,
      enrolments: [{ personId: "p-ama", attendance: "enrolled" }, { personId: "p-nana", attendance: "completed", score: 5 }],
    },
    {
      id: "tr-risk",
      title: "Risk management certification",
      category: "Risk",
      provider: "Risk faculty",
      startsOn: "2027-04-01",
      endsOn: "2027-09-30",
      budget: 12000,
      seats: 10,
      enrolments: [{ personId: "p-abena", attendance: "enrolled" }],
    },
  ];
}

function paths(): CareerPath[] {
  return [
    {
      id: "path-retail",
      name: "Retail leadership",
      familyId: "fam-retail",
      rungs: [
        { level: 1, title: "Teller", gradeId: "g1" },
        { level: 2, title: "Head Teller", gradeId: "g2" },
        { level: 3, title: "Retail Supervisor", gradeId: "g3" },
        { level: 4, title: "Branch Manager", gradeId: "g4" },
      ],
    },
    {
      id: "path-finance",
      name: "Finance leadership",
      familyId: "fam-finance",
      rungs: [
        { level: 3, title: "Finance Business Partner", gradeId: "g3" },
        { level: 4, title: "Finance Manager", gradeId: "g4" },
        { level: 5, title: "Finance Director", gradeId: "g5" },
      ],
    },
  ];
}

function config(): PlatformConfig {
  return {
    sessionMinutes: 480,
    retentionYears: 7,
    exportRole: "HR and auditors may export. Platform staff may not.",
    maintenanceNote: "No maintenance window this week.",
  };
}

const ROLE_COPY: Record<string, Partial<CriticalRole>> = {
  "cr-finance": {
    description: "Owns the finance function. Vacant until an approved ready-now successor is appointed through the employment process.",
    responsibilities: ["Financial statements", "Capital planning", "Control environment", "Board reporting"],
    gradeId: "g5",
    familyId: "fam-finance",
    criticality: "strategic",
    retirementRisk: 4,
    replacement: "One ready-now successor, then the organisation's appointment process. The system does not appoint.",
    successionHistory: [{ at: "2026-10-01", event: "Chair added to the FY2026 slate while vacant." }],
  },
  "cr-bm": {
    description: "Runs Airport City Branch and is accountable for credit, service, and conduct.",
    responsibilities: ["Branch performance", "Credit quality", "People leadership", "Conduct"],
    gradeId: "g4",
    familyId: "fam-retail",
    criticality: "strategic",
    retirementRisk: 2,
    replacement: "Acting branch lead, then a reviewed appointment.",
  },
  "cr-sup": {
    description: "Runs the retail floor and the teller bench.",
    responsibilities: ["Floor control", "Coaching", "Cash discipline"],
    gradeId: "g3",
    familyId: "fam-retail",
    criticality: "operational",
    retirementRisk: 2,
    replacement: "Ready-now head teller can act the same morning.",
  },
  "cr-kumasi": {
    description: "Strategic branch with no named successor. This is a coverage gap, not an appointment.",
    responsibilities: ["Branch performance", "Regional conduct", "Credit"],
    gradeId: "g4",
    familyId: "fam-retail",
    criticality: "strategic",
    retirementRisk: 5,
    replacement: "No successor is recorded. Do not treat mobility notes as a nomination.",
  },
};

function enrichPeople(snapshot: Snapshot) {
  const nana = snapshot.people.find((person) => person.id === "p-nana");
  if (nana && !nana.education?.length) {
    nana.education = [{ qualification: "BSc Accounting", institution: "University of Ghana", year: "2016" }];
    nana.priorEmployment = [{ employer: "City Savings", title: "Teller", from: "2016-01", to: "2017-04" }];
    nana.documents = [{ name: "ACCA certificate", kind: "Certification" }];
    nana.leadershipPotential = "high";
    nana.gradeId = "g2";
  }
  const ama = snapshot.people.find((person) => person.id === "p-ama");
  if (ama && !ama.education?.length) {
    ama.education = [{ qualification: "BCom", institution: "KNUST", year: "2018" }];
    ama.priorEmployment = [{ employer: "Harbour Microfinance", title: "Credit officer", from: "2018-06", to: "2019-07" }];
    ama.documents = [{ name: "Portfolio review, Q3", kind: "Evidence" }];
    ama.leadershipPotential = "medium";
    ama.gradeId = "g2";
  }
  const abena = snapshot.people.find((person) => person.id === "p-abena");
  if (abena && !abena.education?.length) {
    abena.education = [{ qualification: "HND Accounting", institution: "Accra Technical University", year: "2021" }];
    abena.documents = [{ name: "Cash-handling sign-off", kind: "Evidence" }];
    abena.leadershipPotential = "high";
    abena.gradeId = "g1";
  }
}

function enrichRoles(snapshot: Snapshot) {
  for (const role of snapshot.roles) {
    const copy = ROLE_COPY[role.id];
    if (!copy) continue;
    if (!role.description && copy.description) role.description = copy.description;
    if (!role.responsibilities?.length && copy.responsibilities) role.responsibilities = copy.responsibilities;
    if (!role.gradeId && copy.gradeId) role.gradeId = copy.gradeId;
    if (!role.familyId && copy.familyId) role.familyId = copy.familyId;
    if (!role.criticality && copy.criticality) role.criticality = copy.criticality;
    if (!role.retirementRisk && copy.retirementRisk) role.retirementRisk = copy.retirementRisk;
    if (!role.replacement && copy.replacement) role.replacement = copy.replacement;
    if (!role.successionHistory?.length && copy.successionHistory) role.successionHistory = copy.successionHistory;
    role.successors.forEach((successor, index) => {
      if (!successor.rank) successor.rank = index + 1;
    });
  }
  if (snapshot.units.some((unit) => unit.id === "u-hq") && !snapshot.units.some((unit) => unit.id === "u-finance")) {
    snapshot.units.push(
      { id: "u-finance", parentId: "u-hq", name: "Finance", kind: "division", headcountTarget: 8 },
      { id: "u-ops", parentId: "u-hq", name: "Operations", kind: "division", headcountTarget: 12 },
      { id: "u-it", parentId: "u-ops", name: "Information Technology", kind: "department", headcountTarget: 6 },
      { id: "u-tema", parentId: "u-accra", name: "Tema Agency", kind: "office", headcountTarget: 5 },
    );
  }
  if (snapshot.units.some((unit) => unit.id === "u-it") && !snapshot.roles.some((role) => role.id === "cr-it")) {
    snapshot.roles.push({
      id: "cr-it",
      title: "IT Support Analyst",
      unitId: "u-it",
      impact: 2,
      vacancy: 2,
      description: "A specialist chair. The organisation has not marked it for succession planning.",
      responsibilities: ["Branch systems", "Access requests"],
      gradeId: "g-tech",
      familyId: "fam-tech",
      criticality: "specialist",
      retirementRisk: 1,
      replacement: "Covered by the vendor contract. No successor slate.",
      requirements: [{ key: "cash", label: "Technical expertise", kind: "competency", required: "intermediate", weight: 100 }],
      successors: [],
    });
  }
}

function platformUsers(snapshot: Snapshot) {
  const platform = snapshot.users.find((user) => user.username === "platform");
  if (platform) {
    platform.platformRole = platform.platformRole ?? "super_admin";
    platform.mfaEnabled = platform.mfaEnabled ?? false;
  }
  const extras = [
    { id: "user-support", username: "support", email: "support@aegis.local", displayName: "Platform Support", platformRole: "support" as const },
    { id: "user-billing", username: "billing", email: "billing@aegis.local", displayName: "Subscription Desk", platformRole: "subscription_admin" as const },
    { id: "user-paudit", username: "platform.audit", email: "audit@aegis.local", displayName: "Platform Auditor", platformRole: "platform_auditor" as const },
  ];
  const hash = snapshot.users[0]?.passwordHash;
  if (!hash) return;
  for (const extra of extras) {
    if (snapshot.users.some((user) => user.username === extra.username)) continue;
    snapshot.users.push({
      ...extra,
      passwordHash: hash,
      role: "super_admin",
      failedAttempts: 0,
      mfaEnabled: false,
    });
  }
}

function hats(snapshot: Snapshot): HatGrant[] {
  return snapshot.users.filter((user) => !user.platformRole).map((user) => ({
    userId: user.id,
    hats: user.username === "executive" ? ["succession_committee"] : (ROLE_HATS[user.role] ?? ["employee"]),
  }));
}

function sessions(): SessionLog[] {
  return [
    { id: "ses-seed-1", userId: "user-platform", at: "2026-12-08T07:40:00.000Z", result: "success", note: "Platform console. Employee records were not opened." },
    { id: "ses-seed-2", userId: "user-p-akosua", at: "2026-12-08T08:05:00.000Z", result: "success", note: "Organisation workspace." },
  ];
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

/** Fills succession-suite collections on an existing snapshot. Returns whether anything was written. */
export function attachSuite(snapshot: Snapshot) {
  let changed = false;
  const fill = <K extends keyof Snapshot>(key: K, value: Snapshot[K]) => {
    const current = snapshot[key];
    if (current == null || (Array.isArray(current) && current.length === 0 && Array.isArray(value) && value.length > 0)) {
      snapshot[key] = value;
      changed = true;
    }
  };
  if (!snapshot.families) snapshot.families = [];
  if (!snapshot.grades) snapshot.grades = [];
  if (!snapshot.competencies) snapshot.competencies = [];
  if (!snapshot.cycles) snapshot.cycles = [];
  if (!snapshot.courses) snapshot.courses = [];
  if (!snapshot.paths) snapshot.paths = [];
  if (!snapshot.readinessLog) snapshot.readinessLog = [];
  if (!snapshot.platformOrgs) snapshot.platformOrgs = [];
  if (!snapshot.tickets) snapshot.tickets = [];
  if (!snapshot.hats) snapshot.hats = [];
  if (!snapshot.noticePrefs) snapshot.noticePrefs = [];
  if (!snapshot.sessions) snapshot.sessions = [];
  if (!snapshot.platformConfig) {
    snapshot.platformConfig = config();
    changed = true;
  }
  const userMarker = snapshot.users.map((user) => `${user.username}:${user.platformRole ?? ""}:${user.mfaEnabled ? 1 : 0}`).join("|");
  platformUsers(snapshot);
  if (userMarker !== snapshot.users.map((user) => `${user.username}:${user.platformRole ?? ""}:${user.mfaEnabled ? 1 : 0}`).join("|")) changed = true;
  fill("families", families());
  fill("grades", grades());
  fill("competencies", library());
  fill("cycles", cycles(snapshot.roles));
  fill("courses", courses());
  fill("paths", paths());
  fill("platformOrgs", orgs(snapshot));
  fill("tickets", tickets());
  fill("hats", hats(snapshot));
  fill("sessions", sessions());
  if (!snapshot.notices.some((row) => row.userId === "user-platform")) {
    snapshot.notices.unshift({
      id: "n-platform-renewal",
      userId: "user-platform",
      title: "Northline renewal has lapsed",
      body: "Enterprise seats were due on 1 December 2026. The workspace is suspended. Employee records stay with the organisation.",
      at: "2026-12-02T11:30:00.000Z",
      read: false,
      href: "/app/platform/subscriptions",
    });
    changed = true;
  }
  if (!snapshot.readinessLog.length && snapshot.roles.some((role) => role.id === "cr-finance")) {
    snapshot.readinessLog = [
      { id: "rd-nana", roleId: "cr-finance", personId: "p-nana", band: "ready_now", status: "approved", note: "Meets the finance director requirements.", at: "2026-11-21T10:00:00.000Z", actor: "Akosua Mensah" },
      { id: "rd-ama", roleId: "cr-finance", personId: "p-ama", band: "ready_1_2", status: "approved", note: "Developing. One level short on financial management and leadership.", at: "2026-11-21T10:05:00.000Z", actor: "Akosua Mensah" },
      { id: "rd-abena", roleId: "cr-finance", personId: "p-abena", band: "ready_3_5", status: "approved", note: "Long-term. Strategic planning and the qualification are still open.", at: "2026-11-21T10:08:00.000Z", actor: "Akosua Mensah" },
      { id: "rd-kofi", roleId: "cr-finance", personId: "p-kofi", band: "not_ready", status: "approved", note: "Probation. Does not meet the readiness requirements for this position.", at: "2026-11-22T09:00:00.000Z", actor: "Akosua Mensah" },
    ];
    changed = true;
  }
  if (!snapshot.tenant.settings) {
    snapshot.tenant.settings = settings(snapshot);
    changed = true;
  }
  const beforeRoles = JSON.stringify(snapshot.roles.map((role) => role.description ?? ""));
  const beforePeople = JSON.stringify(snapshot.people.map((person) => person.education?.length ?? 0));
  const beforeUnits = snapshot.units.length;
  const beforeUsers = snapshot.users.length;
  enrichPeople(snapshot);
  enrichRoles(snapshot);
  if (beforeRoles !== JSON.stringify(snapshot.roles.map((role) => role.description ?? ""))) changed = true;
  if (beforePeople !== JSON.stringify(snapshot.people.map((person) => person.education?.length ?? 0))) changed = true;
  if (snapshot.units.length !== beforeUnits || snapshot.users.length !== beforeUsers) changed = true;
  const finance = snapshot.developmentPlans?.find((plan) => plan.id === "dp-ama-fin");
  if (finance && !finance.milestone) {
    finance.milestone = "Complete";
    finance.feedback = "Coursework is underway. Not a promotion.";
    const lead = snapshot.developmentPlans.find((plan) => plan.id === "dp-ama-lead");
    if (lead) {
      lead.milestone = "In progress";
      lead.feedback = "Branch manager is the mentor.";
    }
    const risk = snapshot.developmentPlans.find((plan) => plan.id === "dp-abena-acca");
    if (risk) risk.milestone = "Pending";
    const strategy = snapshot.developmentPlans.find((plan) => plan.id === "dp-abena-str");
    if (strategy) {
      strategy.milestone = "Pending";
      strategy.title = "Strategic planning assignment";
    }
    changed = true;
  }
  const templates = orgs(snapshot);
  for (const template of templates) {
    const org = snapshot.platformOrgs.find((row) => row.id === template.id);
    if (!org) continue;
    if (!org.units) org.units = [];
    const known = new Set(org.units.map((unit) => unit.id));
    for (const unit of template.units) {
      if (!known.has(unit.id)) {
        org.units.push(unit);
        changed = true;
        continue;
      }
      const current = org.units.find((row) => row.id === unit.id);
      if (current && !current.lead && unit.lead) {
        current.lead = unit.lead;
        changed = true;
      }
    }
    if (!org.logoUrl && template.logoUrl) {
      org.logoUrl = template.logoUrl;
      changed = true;
    }
    if (!org.coverUrl && template.coverUrl) {
      org.coverUrl = template.coverUrl;
      changed = true;
    }
    if (!org.members?.length && template.members?.length) {
      org.members = template.members;
      if (!org.usedSeats) org.usedSeats = template.usedSeats;
      changed = true;
    }
  }
  for (const org of snapshot.platformOrgs) {
    if (org.units?.length) continue;
    org.units = [{ id: `${org.id}-root`, parentId: null, name: org.name, kind: "organisation", headcount: org.usedSeats || org.seats, lead: "" }];
    changed = true;
  }
  return changed;
}
