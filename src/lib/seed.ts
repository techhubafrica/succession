import { createHash } from "crypto";
import { DEMO_PASSWORD_HASH, PLATFORM_ADMIN_EMAIL, PLATFORM_ADMIN_PASSWORD_HASH } from "./password";
import { withPortalCodes } from "./portal";
import { attachSuite } from "./suite-seed";
import type { AuditEntry, Person, Snapshot, User } from "./types";

function hashChain(entries: Omit<AuditEntry, "hash" | "prevHash">[]): AuditEntry[] {
  let prev = "GENESIS";
  return entries.map((entry) => {
    const hash = createHash("sha256").update(prev + JSON.stringify(entry)).digest("hex");
    const row = { ...entry, prevHash: prev, hash };
    prev = hash;
    return row;
  });
}

function user(person: Person, username: string): User {
  return {
    id: `user-${person.id}`,
    username,
    email: person.email,
    passwordHash: DEMO_PASSWORD_HASH,
    role: person.role,
    personId: person.id,
    displayName: `${person.firstName} ${person.lastName}`,
    failedAttempts: 0,
  };
}

export function createSeed(): Snapshot {
  const people: Person[] = [
    { id: "p-selorm", staffId: "MB-1001", firstName: "Selorm", lastName: "Adepa", email: "selorm.adepa@meridian.bank", title: "Chief Executive", unitId: "u-hq", role: "institution_admin", hiredOn: "2014-02-01", status: "active", potential: 3, skills: ["strategy", "governance"], credentials: [{ key: "aml", label: "AML certification", status: "valid", expiresOn: "2027-06-01" }], aspirations: "Keep the group one succession plan deep.", mobility: "Group" },
    { id: "p-akosua", staffId: "MB-1002", firstName: "Akosua", lastName: "Mensah", email: "akosua.mensah@meridian.bank", title: "HR Officer", unitId: "u-hr", role: "hr", supervisorId: "p-selorm", reviewerId: "p-selorm", hiredOn: "2016-06-01", status: "active", potential: 3, skills: ["policy", "coaching"], credentials: [{ key: "aml", label: "AML certification", status: "valid", expiresOn: "2027-01-12" }], mobility: "Accra" },
    { id: "p-kwame", staffId: "MB-1040", firstName: "Kwame", lastName: "Boateng", email: "kwame.boateng@meridian.bank", title: "Branch Manager", unitId: "u-airport", role: "branch_manager", supervisorId: "p-selorm", reviewerId: "p-selorm", hiredOn: "2015-04-12", status: "active", potential: 3, skills: ["lending", "leadership", "service"], credentials: [{ key: "aml", label: "AML certification", status: "valid", expiresOn: "2027-03-01" }, { key: "kyc", label: "KYC certification", status: "valid", expiresOn: "2027-03-01" }], aspirations: "Regional role in two years.", mobility: "West Africa" },
    { id: "p-efua", staffId: "MB-1108", firstName: "Efua", lastName: "Sarpong", email: "efua.sarpong@meridian.bank", title: "Retail Supervisor", unitId: "u-retail", role: "supervisor", supervisorId: "p-kwame", reviewerId: "p-kwame", hiredOn: "2018-01-09", status: "active", potential: 2, skills: ["service", "coaching", "cash"], credentials: [{ key: "aml", label: "AML certification", status: "valid", expiresOn: "2026-12-20" }, { key: "kyc", label: "KYC certification", status: "valid", expiresOn: "2027-08-01" }, { key: "cash", label: "Cash handling", status: "valid", expiresOn: "2027-08-01" }], mobility: "Accra" },
    { id: "p-nana", staffId: "MB-1180", firstName: "Nana", lastName: "Adjei", email: "nana.adjei@meridian.bank", title: "Head Teller", unitId: "u-tellers", role: "employee", supervisorId: "p-efua", reviewerId: "p-kwame", hiredOn: "2017-05-16", status: "active", potential: 3, skills: ["cash", "service", "coaching"], credentials: [{ key: "aml", label: "AML certification", status: "valid", expiresOn: "2027-09-01" }, { key: "kyc", label: "KYC certification", status: "valid", expiresOn: "2027-09-01" }, { key: "cash", label: "Cash handling", status: "valid", expiresOn: "2027-02-01" }], aspirations: "Retail supervisor, then personal banker lead.", mobility: "Ghana" },
    { id: "p-ama", staffId: "MB-1214", firstName: "Ama", lastName: "Darko", email: "ama.darko@meridian.bank", title: "Personal Banker", unitId: "u-retail", role: "employee", supervisorId: "p-efua", reviewerId: "p-kwame", hiredOn: "2019-08-20", status: "active", potential: 3, skills: ["lending", "service", "portfolio"], credentials: [{ key: "aml", label: "AML certification", status: "valid", expiresOn: "2027-04-04" }, { key: "kyc", label: "KYC certification", status: "expiring", expiresOn: "2026-12-18" }], aspirations: "Branch credit lead.", mobility: "Accra or Kumasi" },
    { id: "p-abena", staffId: "MB-1302", firstName: "Abena", lastName: "Owusu", email: "abena.owusu@meridian.bank", title: "Teller", unitId: "u-tellers", role: "employee", supervisorId: "p-efua", reviewerId: "p-kwame", hiredOn: "2022-03-14", status: "active", potential: 3, skills: ["cash", "service"], credentials: [{ key: "aml", label: "AML certification", status: "valid", expiresOn: "2027-05-01" }, { key: "kyc", label: "KYC certification", status: "valid", expiresOn: "2027-05-01" }, { key: "cash", label: "Cash handling", status: "valid", expiresOn: "2027-01-15" }], aspirations: "Head teller.", mobility: "Accra" },
    { id: "p-kofi", staffId: "MB-1410", firstName: "Kofi", lastName: "Asante", email: "kofi.asante@meridian.bank", title: "Teller", unitId: "u-tellers", role: "employee", supervisorId: "p-efua", reviewerId: "p-kwame", hiredOn: "2026-10-01", probationEnds: "2027-04-01", status: "probation", potential: 2, skills: ["service"], credentials: [{ key: "aml", label: "AML certification", status: "valid", expiresOn: "2027-10-01" }, { key: "cash", label: "Cash handling", status: "missing" }], aspirations: "Finish probation cleanly.", mobility: "Accra" },
    { id: "p-yaw", staffId: "MB-1177", firstName: "Yaw", lastName: "Mensah", email: "yaw.mensah@meridian.bank", title: "Compliance Associate", unitId: "u-compliance", role: "employee", supervisorId: "p-kwame", reviewerId: "p-selorm", hiredOn: "2021-11-02", status: "active", potential: 2, skills: ["aml", "kyc", "policy"], credentials: [{ key: "aml", label: "AML certification", status: "expired", expiresOn: "2026-11-01" }, { key: "kyc", label: "KYC certification", status: "valid", expiresOn: "2027-11-01" }], aspirations: "Compliance lead, once AML is renewed.", mobility: "Ghana" },
  ];

  const users: User[] = [
    { id: "user-platform", username: PLATFORM_ADMIN_EMAIL, email: PLATFORM_ADMIN_EMAIL, passwordHash: PLATFORM_ADMIN_PASSWORD_HASH, role: "super_admin", displayName: "Aegis Platform", failedAttempts: 0 },
    { id: "user-executive", username: "executive", email: "board@meridian.bank", passwordHash: DEMO_PASSWORD_HASH, role: "institution_admin", displayName: "Board Executive", failedAttempts: 0 },
    { id: "user-auditor", username: "auditor", email: "audit@meridian.bank", passwordHash: DEMO_PASSWORD_HASH, role: "auditor", displayName: "Internal Audit", failedAttempts: 0 },
    user(people[0], "admin"),
    user(people[1], "hr.officer"),
    user(people[2], "branch.manager"),
    user(people[3], "supervisor"),
    user(people[6], "employee"),
    user(people[4], "nana.adjei"),
    user(people[5], "ama.darko"),
    user(people[7], "kofi.asante"),
    user(people[8], "yaw.mensah"),
  ];
  const accounts = withPortalCodes(users);
  const nana = people.find((person) => person.id === "p-nana")!;
  const ama = people.find((person) => person.id === "p-ama")!;
  const abena = people.find((person) => person.id === "p-abena")!;
  nana.credentials.push({ key: "acca", label: "ACCA", status: "valid", expiresOn: "2028-06-01" });
  ama.credentials.push({ key: "acca", label: "ACCA", status: "valid", expiresOn: "2028-01-15" });
  nana.history = [
    { title: "Teller", unit: "Airport City Branch", from: "2017-05-16", to: "2021-03-01" },
    { title: "Head Teller", unit: "Tellers", from: "2021-03-01" },
  ];
  ama.history = [
    { title: "Teller", unit: "Airport City Branch", from: "2019-08-20", to: "2022-06-01" },
    { title: "Personal Banker", unit: "Retail Banking", from: "2022-06-01" },
  ];
  abena.history = [{ title: "Teller", unit: "Tellers", from: "2022-03-14" }];
  abena.phone = "+233 24 000 1302";
  nana.phone = "+233 24 000 1180";
  ama.phone = "+233 24 000 1214";

  const audit = hashChain([
    { id: "a1", at: "2026-11-02T09:00:00.000Z", actor: "Akosua Mensah", action: "LEAVE_POLICY_CONFIRMED", entity: "leave", after: "Annual 21, sick 14, casual 5, maternity 90" },
    { id: "a2", at: "2026-11-18T14:12:00.000Z", actor: "Efua Sarpong", action: "APPRAISAL_SELF_RECEIVED", entity: "appraisal:ap-abena", after: "Self score 4.1" },
    { id: "a3", at: "2026-12-01T08:40:00.000Z", actor: "Efua Sarpong", action: "LEAVE_DECLINED", entity: "leave:lv-yaw", before: "in_review", after: "declined" },
    { id: "a4", at: "2026-12-05T11:05:00.000Z", actor: "Aegis AutoPilot", action: "COVERAGE_SUGGESTED", entity: "ai:ai-cover", after: "Nana Adjei 86% — human approval required" },
  ]);

  const snapshot: Snapshot = {
    version: 2,
    tenant: {
      id: "ten-meridian",
      name: "Meridian Bank",
      sectorLabel: "Commercial banking",
      sectorTags: ["banking", "ghana"],
      packSlug: "banking",
      packVersion: "1.0.0",
      country: "Ghana",
      timezone: "Africa/Accra",
      size: "200–500",
      plan: "growth",
      brand: {
        brandName: "Meridian Bank",
        logoDataUrl: "/brand/meridian-mark.jpg",
        coverDataUrl: "/brand/meridian-hq.jpg",
      },
      terms: {},
      welcome: "The vault is open. Every critical chair has a name beside it, or a gap you can see.",
    },
    users: accounts,
    units: [
      { id: "u-group", parentId: null, name: "Meridian Bank", kind: "organisation", headId: "p-selorm" },
      { id: "u-gh", parentId: "u-group", name: "Ghana", kind: "country", headId: "p-selorm" },
      { id: "u-accra", parentId: "u-gh", name: "Greater Accra", kind: "region", headId: "p-kwame" },
      { id: "u-ashanti", parentId: "u-gh", name: "Ashanti", kind: "region" },
      { id: "u-hq", parentId: "u-accra", name: "Head Office", kind: "branch", headId: "p-selorm", headcountTarget: 40 },
      { id: "u-hr", parentId: "u-hq", name: "Human Resources", kind: "department", headId: "p-akosua", headcountTarget: 6 },
      { id: "u-airport", parentId: "u-accra", name: "Airport City Branch", kind: "branch", headId: "p-kwame", headcountTarget: 18 },
      { id: "u-retail", parentId: "u-airport", name: "Retail Banking", kind: "department", headId: "p-efua", headcountTarget: 10 },
      { id: "u-tellers", parentId: "u-retail", name: "Tellers", kind: "team", headId: "p-nana", headcountTarget: 4 },
      { id: "u-compliance", parentId: "u-airport", name: "Compliance", kind: "department", headcountTarget: 3 },
      { id: "u-kumasi", parentId: "u-ashanti", name: "Kumasi Branch", kind: "branch", headcountTarget: 14 },
    ],
    people,
    leaveTypes: [
      { key: "annual", name: "Annual", paid: true, requiresAttachment: false, entitlement: 21, accrual: "monthly", carryMax: 5, carryAllowed: true, probationRestricted: true, excludeWeekends: true, minNoticeDays: 7, maxDaysPerRequest: 15, minServiceMonths: 0, requiresReliever: true, protected: false },
      { key: "sick", name: "Sick", paid: true, requiresAttachment: true, entitlement: 14, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 0, maxDaysPerRequest: 14, minServiceMonths: 0, requiresReliever: false, protected: true },
      { key: "casual", name: "Casual", paid: true, requiresAttachment: false, entitlement: 5, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: true, excludeWeekends: true, minNoticeDays: 1, maxDaysPerRequest: 2, minServiceMonths: 0, requiresReliever: false, protected: false },
      { key: "maternity", name: "Maternity", paid: true, requiresAttachment: true, entitlement: 90, accrual: "none", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 30, maxDaysPerRequest: 90, minServiceMonths: 0, requiresReliever: false, protected: true },
      { key: "paternity", name: "Paternity", paid: true, requiresAttachment: false, entitlement: 5, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 14, maxDaysPerRequest: 5, minServiceMonths: 0, requiresReliever: true, protected: true },
      { key: "compassionate", name: "Compassionate", paid: true, requiresAttachment: true, entitlement: 5, accrual: "none", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 0, maxDaysPerRequest: 5, minServiceMonths: 0, requiresReliever: false, protected: false },
      { key: "study", name: "Study", paid: true, requiresAttachment: true, entitlement: 10, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: true, excludeWeekends: true, minNoticeDays: 14, maxDaysPerRequest: 30, minServiceMonths: 12, requiresReliever: true, protected: true },
      { key: "emergency", name: "Emergency", paid: true, requiresAttachment: false, entitlement: 3, accrual: "annual", carryMax: 0, carryAllowed: false, probationRestricted: false, excludeWeekends: true, minNoticeDays: 0, maxDaysPerRequest: 3, minServiceMonths: 0, requiresReliever: true, protected: false },
    ],
    holidays: [
      { date: "2026-01-01", name: "New Year's Day" },
      { date: "2026-03-06", name: "Independence Day" },
      { date: "2026-05-01", name: "Workers' Day" },
      { date: "2026-12-25", name: "Christmas Day" },
      { date: "2026-12-26", name: "Boxing Day" },
    ],
    blackouts: [
      { id: "bk-peak", unitId: "u-retail", start: "2026-12-20", end: "2026-12-31", reason: "Year-end counter peak", minStaff: 3 },
    ],
    balances: [
      { personId: "p-abena", typeKey: "annual", year: 2026, opening: 0, carried: 4, used: 6, encashed: 0 },
      { personId: "p-abena", typeKey: "sick", year: 2026, opening: 0, carried: 0, used: 1, encashed: 0 },
      { personId: "p-abena", typeKey: "casual", year: 2026, opening: 0, carried: 0, used: 1, encashed: 0 },
      { personId: "p-kofi", typeKey: "annual", year: 2026, opening: 0, carried: 0, used: 0, encashed: 0 },
      { personId: "p-kofi", typeKey: "sick", year: 2026, opening: 0, carried: 0, used: 0, encashed: 0 },
      { personId: "p-nana", typeKey: "annual", year: 2026, opening: 0, carried: 5, used: 10, encashed: 0 },
      { personId: "p-ama", typeKey: "annual", year: 2026, opening: 0, carried: 2, used: 4, encashed: 0 },
      { personId: "p-efua", typeKey: "annual", year: 2026, opening: 0, carried: 3, used: 8, encashed: 0 },
      { personId: "p-yaw", typeKey: "casual", year: 2026, opening: 0, carried: 0, used: 0, encashed: 0 },
      { personId: "p-yaw", typeKey: "annual", year: 2026, opening: 0, carried: 1, used: 5, encashed: 0 },
      { personId: "p-kwame", typeKey: "annual", year: 2026, opening: 0, carried: 5, used: 7, encashed: 0 },
    ],
    requests: [
      {
        id: "lv-abena",
        personId: "p-abena",
        typeKey: "annual",
        start: "2026-12-14",
        end: "2026-12-18",
        days: 5,
        halfDay: false,
        reason: "Family travel after the branch stock-take.",
        handoff: { annual: "Nana will reconcile the drawer at close. Queue sheet is in the teller folder." },
        status: "in_review",
        steps: [
          { order: 1, role: "supervisor", assigneeId: "p-efua" },
          { order: 2, role: "branch_manager", assigneeId: "p-kwame" },
          { order: 3, role: "hr", assigneeId: "p-akosua" },
        ],
        submittedAt: "2026-12-05T11:02:00.000Z",
        pauseKpi: false,
      },
      {
        id: "lv-kofi",
        personId: "p-kofi",
        typeKey: "sick",
        start: "2026-12-07",
        end: "2026-12-08",
        days: 2,
        halfDay: false,
        reason: "Fever. Clinic note attached.",
        handoff: {},
        attachmentName: "clinic-note.pdf",
        status: "in_progress",
        steps: [{ order: 1, role: "supervisor", assigneeId: "p-efua", decision: "approved", decidedAt: "2026-12-07T07:40:00.000Z", comment: "Covered. Get well." }],
        submittedAt: "2026-12-07T07:12:00.000Z",
        pauseKpi: true,
      },
      {
        id: "lv-ama",
        personId: "p-ama",
        typeKey: "study",
        start: "2027-01-11",
        end: "2027-01-15",
        days: 5,
        halfDay: false,
        reason: "Chartered banker exam sitting.",
        handoff: { study: "Efua holds the portfolio reviews. Credit files are tagged AMA-HANDOFF." },
        relieverId: "p-efua",
        attachmentName: "exam-timetable.pdf",
        status: "in_review",
        steps: [
          { order: 1, role: "supervisor", assigneeId: "p-efua", decision: "approved", decidedAt: "2026-12-02T10:00:00.000Z", comment: "Exam is in the development plan." },
          { order: 2, role: "branch_manager", assigneeId: "p-kwame", decision: "approved", decidedAt: "2026-12-03T09:12:00.000Z" },
          { order: 3, role: "hr", assigneeId: "p-akosua" },
        ],
        submittedAt: "2026-12-01T15:00:00.000Z",
        pauseKpi: true,
      },
      {
        id: "lv-yaw",
        personId: "p-yaw",
        typeKey: "casual",
        start: "2026-12-09",
        end: "2026-12-09",
        days: 1,
        halfDay: false,
        reason: "Personal appointment.",
        handoff: {},
        status: "declined",
        steps: [{ order: 1, role: "supervisor", assigneeId: "p-kwame", decision: "declined", decidedAt: "2026-12-01T08:40:00.000Z", comment: "Compliance review is that morning. Please move it by a day." }],
        submittedAt: "2026-11-30T16:20:00.000Z",
        pauseKpi: false,
      },
      {
        id: "lv-nana",
        personId: "p-nana",
        typeKey: "annual",
        start: "2026-11-02",
        end: "2026-11-06",
        days: 5,
        halfDay: false,
        reason: "Rest after the half-year close.",
        handoff: { annual: "Abena ran the drawer. Variance log signed." },
        relieverId: "p-abena",
        status: "completed",
        steps: [
          { order: 1, role: "supervisor", assigneeId: "p-efua", decision: "approved", decidedAt: "2026-10-20T09:00:00.000Z" },
          { order: 2, role: "branch_manager", assigneeId: "p-kwame", decision: "approved", decidedAt: "2026-10-20T15:00:00.000Z" },
          { order: 3, role: "hr", assigneeId: "p-akosua", decision: "approved", decidedAt: "2026-10-21T11:00:00.000Z" },
        ],
        submittedAt: "2026-10-18T08:00:00.000Z",
        returnConfirmedAt: "2026-11-09T08:30:00.000Z",
        pauseKpi: false,
      },
    ],
    objectives: [
      { id: "ob-deposits", title: "Grow retail deposits 18%", pillar: "FINANCIAL_GROWTH", year: 2026, progress: 0.71, owner: "Group" },
      { id: "ob-service", title: "Cut counter wait below 8 minutes", pillar: "CUSTOMER_EXPERIENCE", year: 2026, progress: 0.64, owner: "Retail" },
      { id: "ob-risk", title: "Close every lapsed AML certificate", pillar: "RISK_COMPLIANCE", year: 2026, progress: 0.82, owner: "Compliance" },
    ],
    goals: [
      { id: "g-abena", personId: "p-abena", objectiveId: "ob-service", title: "Run a calm, accurate teller window", pillar: "CUSTOMER_EXPERIENCE", category: "CUSTOMER", year: 2026, status: "active" },
      { id: "g-abena-ready", personId: "p-abena", objectiveId: "ob-deposits", title: "Shadow head-teller close twice a week", pillar: "PEOPLE_CULTURE", category: "LEARNING_GROWTH", year: 2026, status: "active", readiness: true },
      { id: "g-nana", personId: "p-nana", objectiveId: "ob-deposits", title: "Lift funded new accounts without raising variance", pillar: "FINANCIAL_GROWTH", category: "FINANCIAL", year: 2026, status: "active", readiness: true },
      { id: "g-ama", personId: "p-ama", objectiveId: "ob-deposits", title: "Deepen the affluent portfolio", pillar: "FINANCIAL_GROWTH", category: "FINANCIAL", year: 2026, status: "active" },
      { id: "g-yaw", personId: "p-yaw", objectiveId: "ob-risk", title: "Renew AML and clear the exception queue", pillar: "RISK_COMPLIANCE", category: "COMPLIANCE", year: 2026, status: "active" },
      { id: "g-kofi", personId: "p-kofi", title: "Complete probation and cash-handling sign-off", pillar: "PEOPLE_CULTURE", category: "LEARNING_GROWTH", year: 2026, status: "active" },
    ],
    kpis: [
      { id: "k1", goalId: "g-abena", personId: "p-abena", name: "Average counter wait", category: "customer", weight: 30, target: 8, actual: 11, unit: "Minutes", direction: "LOWER_IS_BETTER", period: "Q4" },
      { id: "k2", goalId: "g-abena", personId: "p-abena", name: "New funded accounts", category: "financial", weight: 25, target: 40, actual: 28, unit: "Accounts", direction: "HIGHER_IS_BETTER", period: "Q4" },
      { id: "k3", goalId: "g-abena", personId: "p-abena", name: "Cash variance", category: "risk", weight: 25, target: 50, actual: 40, unit: "GHS", direction: "LOWER_IS_BETTER", period: "Q4" },
      { id: "k4", goalId: "g-abena", personId: "p-abena", name: "Training hours", category: "learning_growth", weight: 20, target: 12, actual: 12, unit: "Hours", direction: "HIGHER_IS_BETTER", period: "ANNUAL" },
      { id: "k5", goalId: "g-nana", personId: "p-nana", name: "Teller team funded accounts", category: "financial", weight: 40, target: 120, actual: 132, unit: "Accounts", direction: "HIGHER_IS_BETTER", period: "Q4" },
      { id: "k6", goalId: "g-nana", personId: "p-nana", name: "Team cash variance", category: "risk", weight: 30, target: 100, actual: 70, unit: "GHS", direction: "LOWER_IS_BETTER", period: "Q4" },
      { id: "k7", goalId: "g-nana", personId: "p-nana", name: "Coaching hours delivered", category: "learning_growth", weight: 30, target: 16, actual: 18, unit: "Hours", direction: "HIGHER_IS_BETTER", period: "Q4" },
      { id: "k8", goalId: "g-ama", personId: "p-ama", name: "Portfolio growth", category: "financial", weight: 50, target: 15, actual: 12, unit: "%", direction: "HIGHER_IS_BETTER", period: "ANNUAL" },
      { id: "k9", goalId: "g-ama", personId: "p-ama", name: "Complaint-free reviews", category: "customer", weight: 50, target: 24, actual: 26, unit: "Count", direction: "HIGHER_IS_BETTER", period: "ANNUAL" },
      { id: "k10", goalId: "g-yaw", personId: "p-yaw", name: "Open AML exceptions", category: "compliance", weight: 70, target: 0, actual: 4, unit: "Count", direction: "LOWER_IS_BETTER", period: "Q4" },
      { id: "k11", goalId: "g-yaw", personId: "p-yaw", name: "Review turnaround", category: "internal_process", weight: 30, target: 2, actual: 3, unit: "Days", direction: "LOWER_IS_BETTER", period: "Q4" },
    ],
    appraisals: [
      { id: "ap-abena", personId: "p-abena", cycle: "2026 Mid-year", stage: "supervisor", selfScore: 4.1, selfComments: "Wait time is the gap. Variance and training are where I want them. I have started head-teller shadowing." },
      { id: "ap-nana", personId: "p-nana", cycle: "2026 Mid-year", stage: "finalized", selfScore: 4.6, managerScore: 4.7, reviewerScore: 4.5, hrComments: "Ready for a broader retail role.", executiveComments: "Agreed. Keep her on the supervisor slate.", finalScore: 4.6, grade: "Outstanding" },
      { id: "ap-ama", personId: "p-ama", cycle: "2026 Mid-year", stage: "hr", selfScore: 4.2, managerScore: 4.3, reviewerScore: 4.0, reviewerComments: "Portfolio is healthy. KYC renewal is the only flag." },
      { id: "ap-kofi", personId: "p-kofi", cycle: "2026 Probation", stage: "self" },
      { id: "ap-yaw", personId: "p-yaw", cycle: "2026 Mid-year", stage: "reviewer", selfScore: 3.2, managerScore: 3.0, managerComments: "Judgement is sound. The expired AML certificate has to close before any wider role." },
    ],
    checkins: [
      { id: "c1", personId: "p-abena", managerId: "p-efua", date: "2026-12-02", kind: "monthly", notes: "Agreed two shadow closes a week. Wait-time experiment starts Monday: pre-stage deposits." },
      { id: "c2", personId: "p-nana", managerId: "p-efua", date: "2026-11-09", kind: "return", notes: "Welcome back. Drawer process held. What you missed: new cash-limit circular." },
      { id: "c3", personId: "p-kofi", managerId: "p-efua", date: "2026-11-20", kind: "weekly", notes: "Cash-handling sign-off still open. Buddy him with Nana on the late till." },
    ],
    roles: [
      {
        id: "cr-bm",
        title: "Airport City Branch Manager",
        holderId: "p-kwame",
        unitId: "u-airport",
        impact: 5,
        vacancy: 3,
        emergencyNote: "If Kwame is unavailable today, Efua chairs the branch and Nana runs the floor.",
        requirements: [
          { key: "leadership", label: "Leadership", kind: "competency", required: "advanced", weight: 30 },
          { key: "lending", label: "Credit and lending", kind: "competency", required: "advanced", weight: 25 },
          { key: "service", label: "Service leadership", kind: "competency", required: "intermediate", weight: 20 },
          { key: "aml", label: "AML certification", kind: "qualification", required: "required", weight: 25 },
        ],
        successors: [
          { personId: "p-nana", readiness: "ready_1_2", note: "Runs the teller floor. Needs credit exposure.", developmentPlan: "Two credit shadow weeks and a Kumasi visit." },
          { personId: "p-ama", readiness: "ready_3_5", note: "Strong portfolio. Not yet a people manager.", developmentPlan: "Lead one teller huddle a week for a quarter." },
        ],
      },
      {
        id: "cr-sup",
        title: "Retail Supervisor",
        holderId: "p-efua",
        unitId: "u-retail",
        impact: 4,
        vacancy: 2,
        emergencyNote: "Nana Adjei is the acting supervisor the same morning.",
        requirements: [
          { key: "cash", label: "Cash operations", kind: "competency", required: "advanced", weight: 30 },
          { key: "coaching", label: "Coaching", kind: "competency", required: "advanced", weight: 25 },
          { key: "service", label: "Service", kind: "competency", required: "intermediate", weight: 20 },
          { key: "aml", label: "AML certification", kind: "qualification", required: "required", weight: 25 },
        ],
        successors: [{ personId: "p-nana", readiness: "ready_now", note: "Already acts when Efua is out. Team trusts her close.", developmentPlan: "Keep the acting log. Confirm cash-limit circular ownership." }],
      },
      {
        id: "cr-kumasi",
        title: "Kumasi Branch Manager",
        unitId: "u-kumasi",
        impact: 5,
        vacancy: 5,
        requirements: [
          { key: "leadership", label: "Leadership", kind: "competency", required: "advanced", weight: 35 },
          { key: "lending", label: "Credit and lending", kind: "competency", required: "intermediate", weight: 25 },
          { key: "aml", label: "AML certification", kind: "qualification", required: "required", weight: 40 },
        ],
        successors: [],
      },
      {
        id: "cr-finance",
        title: "Finance Director",
        unitId: "u-hq",
        impact: 5,
        vacancy: 4,
        emergencyNote: "The chair is vacant. Only a Ready now assessment can be appointed.",
        requirements: [
          { key: "financial", label: "Financial management", kind: "competency", required: "advanced", weight: 25 },
          { key: "leadership", label: "Leadership", kind: "competency", required: "advanced", weight: 25 },
          { key: "risk", label: "Risk management", kind: "competency", required: "intermediate", weight: 15 },
          { key: "strategy", label: "Strategic planning", kind: "competency", required: "advanced", weight: 20 },
          { key: "acca", label: "Professional qualifications", kind: "qualification", required: "required", weight: 15 },
        ],
        successors: [
          { personId: "p-nana", readiness: "ready_now", note: "Meets every approved requirement for this position." },
          { personId: "p-ama", readiness: "ready_1_2", note: "One level short on financial management and leadership." },
          { personId: "p-abena", readiness: "ready_3_5", note: "Strategic planning and the professional qualification are still open." },
        ],
      },
    ],
    competencyRatings: [
      { id: "cr-n-fin", personId: "p-nana", roleId: "cr-finance", key: "financial", level: "advanced", assessedOn: "2026-11-20", assessor: "Akosua Mensah", status: "approved" },
      { id: "cr-n-lead", personId: "p-nana", roleId: "cr-finance", key: "leadership", level: "advanced", assessedOn: "2026-11-20", assessor: "Akosua Mensah", status: "approved" },
      { id: "cr-n-risk", personId: "p-nana", roleId: "cr-finance", key: "risk", level: "intermediate", assessedOn: "2026-11-20", assessor: "Akosua Mensah", status: "approved" },
      { id: "cr-n-str", personId: "p-nana", roleId: "cr-finance", key: "strategy", level: "advanced", assessedOn: "2026-11-20", assessor: "Akosua Mensah", status: "approved" },
      { id: "cr-a-fin", personId: "p-ama", roleId: "cr-finance", key: "financial", level: "intermediate", assessedOn: "2026-11-18", assessor: "Akosua Mensah", status: "approved" },
      { id: "cr-a-lead", personId: "p-ama", roleId: "cr-finance", key: "leadership", level: "intermediate", assessedOn: "2026-11-18", assessor: "Akosua Mensah", status: "approved" },
      { id: "cr-a-risk", personId: "p-ama", roleId: "cr-finance", key: "risk", level: "intermediate", assessedOn: "2026-11-18", assessor: "Akosua Mensah", status: "approved" },
      { id: "cr-a-str", personId: "p-ama", roleId: "cr-finance", key: "strategy", level: "advanced", assessedOn: "2026-11-18", assessor: "Akosua Mensah", status: "approved" },
      { id: "cr-b-fin", personId: "p-abena", roleId: "cr-finance", key: "financial", level: "intermediate", assessedOn: "2026-11-12", assessor: "Efua Sarpong", status: "approved" },
      { id: "cr-b-lead", personId: "p-abena", roleId: "cr-finance", key: "leadership", level: "advanced", assessedOn: "2026-11-12", assessor: "Efua Sarpong", status: "approved" },
      { id: "cr-b-risk", personId: "p-abena", roleId: "cr-finance", key: "risk", level: "intermediate", assessedOn: "2026-11-12", assessor: "Efua Sarpong", status: "approved" },
      { id: "cr-b-str", personId: "p-abena", roleId: "cr-finance", key: "strategy", level: "basic", assessedOn: "2026-11-12", assessor: "Efua Sarpong", status: "approved" },
      { id: "cr-n-cash", personId: "p-nana", roleId: "cr-sup", key: "cash", level: "advanced", assessedOn: "2026-10-02", assessor: "Efua Sarpong", status: "approved" },
      { id: "cr-n-coach", personId: "p-nana", roleId: "cr-sup", key: "coaching", level: "advanced", assessedOn: "2026-10-02", assessor: "Efua Sarpong", status: "approved" },
      { id: "cr-n-svc", personId: "p-nana", roleId: "cr-sup", key: "service", level: "advanced", assessedOn: "2026-10-02", assessor: "Efua Sarpong", status: "approved" },
    ],
    developmentPlans: [
      { id: "dp-ama-fin", personId: "p-ama", roleId: "cr-finance", kind: "training", title: "Financial management: intermediate to advanced", status: "in_progress", progress: 40, due: "2027-06-30" },
      { id: "dp-ama-lead", personId: "p-ama", roleId: "cr-finance", kind: "mentorship", title: "Leadership mentorship with the branch manager", status: "planned", progress: 0, due: "2027-03-31" },
      { id: "dp-abena-str", personId: "p-abena", roleId: "cr-finance", kind: "assignment", title: "Strategic planning assignment on the branch plan", status: "planned", progress: 10, due: "2028-12-01" },
      { id: "dp-abena-acca", personId: "p-abena", roleId: "cr-finance", kind: "certification", title: "Start ACCA — professional qualification is required", status: "planned", progress: 0, due: "2029-06-01" },
    ],
    appointments: [
      { id: "apt-finance", roleId: "cr-finance", status: "in_review", candidateIds: ["p-nana", "p-ama", "p-abena"], note: "Finance Director is vacant. Only Ready now can be appointed." },
      { id: "apt-kumasi", roleId: "cr-kumasi", status: "open", candidateIds: [], note: "Kumasi has no assessed successor. Appointment waits on a slate." },
    ],
    nineBox: [
      { personId: "p-nana", performance: "high", potential: "high", note: "Star. Ready now for supervisor." },
      { personId: "p-ama", performance: "high", potential: "medium", note: "High professional. Needs a people stretch." },
      { personId: "p-abena", performance: "medium", potential: "high", note: "Growth bet. Readiness goals are live." },
      { personId: "p-efua", performance: "high", potential: "medium", note: "Anchor of the floor." },
      { personId: "p-yaw", performance: "medium", potential: "medium", note: "Blocked on AML renewal." },
      { personId: "p-kofi", performance: "low", potential: "medium", note: "Probation. Too early to place firmly." },
      { personId: "p-kwame", performance: "high", potential: "high", note: "Bench for a regional chair is thin above him." },
    ],
    transfers: [
      { id: "tt1", roleId: "cr-bm", personId: "p-nana", task: "Shadow the Monday credit meeting", done: true },
      { id: "tt2", roleId: "cr-bm", personId: "p-nana", task: "Write the branch continuity note", done: false },
      { id: "tt3", roleId: "cr-sup", personId: "p-nana", task: "Run Friday close without Efua in the room", done: false },
      { id: "tt4", roleId: "cr-kumasi", personId: "p-ama", task: "Spend two days in Kumasi with the acting team", done: false },
    ],
    delegations: [
      { id: "dg1", fromId: "p-kwame", toId: "p-efua", start: "2026-12-20", end: "2026-12-31", scope: "Leave approvals while the branch manager travels" },
    ],
    pips: [
      { id: "pip1", personId: "p-kofi", managerId: "p-efua", start: "2026-11-01", end: "2027-01-31", reason: "Cash-handling sign-off still open after eight weeks.", targets: "Complete the sign-off and two observed closes with zero variance.", outcome: "open" },
    ],
    assessments: [
      { id: "as1", personId: "p-nana", kind: "Leadership", score: 4.4, date: "2026-10-12", notes: "Calm under a variance. Ready to be seen as a supervisor." },
      { id: "as2", personId: "p-abena", kind: "Service", score: 3.8, date: "2026-09-02", notes: "Warm with customers. Speed is the development edge." },
      { id: "as3", personId: "p-yaw", kind: "Compliance", score: 3.1, date: "2026-11-03", notes: "Judgement is sound. Certificate is the blocker." },
    ],
    feedback360: [
      { id: "f1", subjectId: "p-efua", raterId: "p-nana", relationship: "subordinate", score: 4.5, comments: "She protects the floor and still teaches." },
      { id: "f2", subjectId: "p-efua", raterId: "p-kwame", relationship: "manager", score: 4.2, comments: "Reliable. Could delegate the close more often." },
      { id: "f3", subjectId: "p-nana", raterId: "p-abena", relationship: "peer", score: 4.6, comments: "The person I want beside me at close." },
    ],
    surveys: [
      { id: "sv1", title: "December pulse", question: "I can name who covers my chair if I am away tomorrow.", responses: [
        { personId: "p-abena", score: 4, comment: "Nana, and it is written down." },
        { personId: "p-kofi", score: 3, comment: "I think Efua, but I have not asked." },
        { personId: "p-ama", score: 5, comment: "The portfolio note is in the folder." },
      ] },
    ],
    promotions: [
      { id: "pr1", personId: "p-nana", fromTitle: "Head Teller", toTitle: "Retail Supervisor", status: "pending", eligibility: 86, notes: "Ready-now for the supervisor chair. AML and cash credentials are current. Needs the credit shadow before a branch manager slate." },
      { id: "pr2", personId: "p-yaw", fromTitle: "Compliance Associate", toTitle: "Compliance Lead", status: "declined", eligibility: 41, notes: "Blocked until AML is renewed. The model does not recommend promotion." },
    ],
    talentPool: [
      { personId: "p-nana", pool: "High potential", reason: "Ready now for supervisor. Acts already." },
      { personId: "p-abena", pool: "Growth", reason: "High potential, medium performance. Readiness goals are live." },
      { personId: "p-ama", pool: "High professional", reason: "Portfolio strength. Mobility to Kumasi." },
    ],
    wellbeing: [
      { id: "w1", personId: "p-kofi", kind: "indicator", body: "Probation load is high and cash sign-off is still open.", at: "2026-12-01" },
      { id: "w2", kind: "anonymous", body: "Year-end close is crowding the floor. Please protect one quiet hour.", at: "2026-12-03" },
    ],
    kudos: [
      { id: "ku1", toId: "p-abena", fromId: "p-efua", badge: "Service Hero", message: "Stayed with a distressed customer until the debit card was reissued. No escalation.", points: 120, at: "2026-12-04T13:10:00.000Z" },
      { id: "ku2", toId: "p-nana", fromId: "p-kwame", badge: "Risk Excellence", message: "Caught a variance pattern before close and retrained the window.", points: 150, at: "2026-11-28T17:40:00.000Z" },
      { id: "ku3", toId: "p-ama", fromId: "p-efua", badge: "Customer Champion", message: "Three dormant accounts funded again after her review calls.", points: 100, at: "2026-11-12T10:00:00.000Z" },
    ],
    ai: [
      {
        id: "ai-cover",
        kind: "coverage",
        title: "Cover for Abena Owusu, 14–18 Dec",
        summary: "Nana Adjei is the strongest cover. She already knows the drawer and is not approved off.",
        reasoning: ["Same teller team.", "Cash, service and coaching skills overlap.", "Credentials current.", "Not already acting as reliever."],
        confidence: 86,
        sources: ["Team roster", "Credential register", "Approved leave"],
        status: "pending",
        relatedId: "lv-abena",
        suggestion: { relieverId: "p-nana" },
        createdAt: "2026-12-05T11:05:00.000Z",
      },
      {
        id: "ai-kumasi",
        kind: "successor",
        title: "Kumasi Branch Manager has no successor",
        summary: "The chair is vacant and the slate is empty. This is a single point of failure for Ashanti.",
        reasoning: ["Impact 5, vacancy likelihood 5.", "No ready-now, 1–2 year, or 3–5 year name.", "Ama Darko is mobile to Kumasi but not ready now."],
        confidence: 91,
        sources: ["Critical roles", "Mobility notes", "9-box"],
        status: "pending",
        relatedId: "cr-kumasi",
        suggestion: { personId: "p-ama", readiness: "ready_3_5" },
        createdAt: "2026-12-06T08:00:00.000Z",
      },
      {
        id: "ai-yaw",
        kind: "review_draft",
        title: "Draft note for Yaw Mensah's review",
        summary: "Judgement is steady. The expired AML certificate should stay in the development plan, not in the score as a surprise.",
        reasoning: ["Manager score 3.0 matches exception backlog.", "Language check: no trait words, only work evidence.", "Promotion must wait on the certificate. The draft does not recommend one."],
        confidence: 78,
        sources: ["KPIs", "Credentials", "Manager comments"],
        status: "pending",
        relatedId: "ap-yaw",
        createdAt: "2026-12-06T09:30:00.000Z",
      },
    ],
    notices: [
      { id: "n1", userId: "user-p-efua", title: "Leave waiting on you", body: "Abena Owusu's annual leave is at the supervisor step.", at: "2026-12-05T11:02:00.000Z", read: false, href: "/app/leave" },
      { id: "n2", userId: "user-p-akosua", title: "Study leave at HR", body: "Ama Darko's exam leave cleared the branch and needs HR.", at: "2026-12-03T09:12:00.000Z", read: false, href: "/app/leave" },
      { id: "n3", userId: "user-p-akosua", title: "AutoPilot drafted 3 items", body: "Coverage, a vacant chair, and a review note are waiting. Nothing has been decided.", at: "2026-12-06T09:30:00.000Z", read: false, href: "/app/inbox" },
      { id: "n4", userId: "user-p-abena", title: "Your leave is with Efua", body: "Annual leave 14–18 Dec is at the supervisor step.", at: "2026-12-05T11:02:00.000Z", read: true, href: "/app/leave" },
    ],
    audit,
    leads: [],
    messages: [],
    invites: [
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
    ],
    prefs: {},
    families: [],
    grades: [],
    competencies: [],
    cycles: [],
    courses: [],
    paths: [],
    readinessLog: [],
    platformOrgs: [],
    tickets: [],
    hats: [],
    noticePrefs: [],
    sessions: [],
    platformConfig: { sessionMinutes: 480, retentionYears: 7, exportRole: "HR and auditors may export. Platform staff may not.", maintenanceNote: "" },
  };
  attachSuite(snapshot);
  return snapshot;
}
