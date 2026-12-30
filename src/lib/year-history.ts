import type {
  Appraisal,
  Assessment,
  AssignedTask,
  AuditEntry,
  EmployeeExitRecord,
  Goal,
  Invite,
  Kpi,
  LeaveRequest,
  Objective,
  Person,
  ReadinessDecision,
  SessionUser,
  Snapshot,
  SuccessionCycle,
  TrainingCourse,
} from "@/lib/types";
import { activePeopleInScope, fullName } from "@/lib/scope";
import { weightedScore } from "@/lib/performance-engine";

export type YearSelection = number | "all";

export type YearlyAuditCategory = "Created" | "Updated" | "Removed" | "Security" | "System";

export type YearlyActivityItem = {
  id: string;
  at: string;
  monthIndex: number; // 0-11
  actor: string;
  action: string;
  category: YearlyAuditCategory;
  module: string;
  summary: string;
  entity: string;
};

export type MonthlyActivityPoint = {
  monthIndex: number;
  label: string;
  total: number;
  hires: number;
  exits: number;
  leave: number;
  assessments: number;
  training: number;
  tasks: number;
  audit: number;
};

export type YearlyOrgSummary = {
  year: YearSelection;
  label: string;
  isHistorical: boolean;
  currentYear: number;
  /** Active employees hired on or before end of selected year (or all active if "all"). */
  headcountInScope: number;
  hiredInYear: Person[];
  exitsInYear: EmployeeExitRecord[];
  leaveRequests: LeaveRequest[];
  approvedLeaveCount: number;
  totalLeaveDays: number;
  assessments: Assessment[];
  averageAssessmentScore: number | null;
  appraisals: Appraisal[];
  finalizedAppraisals: number;
  kpis: Kpi[];
  averageKpiScore: number | null;
  goals: Goal[];
  objectives: Objective[];
  courses: TrainingCourse[];
  totalEnrolments: number;
  tasks: AssignedTask[];
  completedTasks: number;
  cycles: SuccessionCycle[];
  readinessDecisions: ReadinessDecision[];
  invites: Invite[];
  auditEvents: YearlyActivityItem[];
  monthly: MonthlyActivityPoint[];
  totalActivities: number;
  comparison?: {
    previousYear: number;
    totalActivitiesDelta: number;
    hiresDelta: number;
    exitsDelta: number;
    leaveDelta: number;
    assessmentsDelta: number;
    trainingDelta: number;
  };
};

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function extractYear(value?: string | number | null): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const rounded = Math.trunc(value);
    return rounded >= 1990 && rounded <= 2100 ? rounded : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/(?:^|[^0-9])(199[0-9]|20[0-9]{2}|2100)(?:[^0-9]|$)/);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getUTCFullYear();
    if (y >= 1990 && y <= 2100) return y;
  }
  return null;
}

export function extractMonthIndex(value?: string | null): number {
  if (!value) return 0;
  const isoMatch = value.trim().match(/^\d{4}-(\d{2})/);
  if (isoMatch) {
    const m = Number(isoMatch[1]) - 1;
    if (m >= 0 && m <= 11) return m;
  }
  const d = new Date(value);
  if (!Number.isNaN(d.getTime())) {
    return d.getUTCMonth();
  }
  return 0;
}

export function matchesYear(value: string | number | null | undefined, year: YearSelection): boolean {
  if (year === "all") return true;
  const extracted = extractYear(value);
  return extracted === year;
}

function isWorkspaceAuditEntry(entry: AuditEntry): boolean {
  return (
    !entry.action.startsWith("PLATFORM_") &&
    !entry.action.startsWith("PUBLIC_") &&
    !entry.action.startsWith("PAYMENT_")
  );
}

function classifyAuditCategory(action: string): YearlyAuditCategory {
  const u = action.toUpperCase();
  if (/DELETE|REMOV|SEPARAT|DECLIN|REJECT|BLOCK|SUSPEND|DISMISS|SACK/.test(u)) return "Removed";
  if (/MFA|2FA|LOCK|FAILED|AUTH|SECURITY|CONFIG|LOGIN|SESSION/.test(u)) return "Security";
  if (/CREATE|ADD|OPEN|SUBMIT|INVITE|REGISTER|NOMINAT|ENROL|SEND|POST|NEW|HIRE|IMPORT/.test(u)) return "Created";
  if (/UPDAT|EDIT|SAV|APPROV|ASSIGN|PROMOT|COMPLET|CHANG/.test(u)) return "Updated";
  return "System";
}

function classifyAuditModule(action: string, entity: string): string {
  const combined = `${action} ${entity}`.toUpperCase();
  if (/PERSON|PEOPLE|EMPLOYEE|STAFF|INVITE|TRANSFER|PROMOT|SEPARAT/.test(combined)) return "Employees";
  if (/LEAVE|HOLIDAY|BLACKOUT|DELEGAT/.test(combined)) return "Leave";
  if (/KPI|APPRAISAL|PERFORMANCE|GOAL|OBJECTIVE|PIP|CHECKIN|ASSESS/.test(combined)) return "Performance";
  if (/TRAIN|COURSE|ENROL/.test(combined)) return "Training";
  if (/TASK/.test(combined)) return "Tasks";
  if (/SUCCESSION|ROLE|READINESS|DEVELOPMENT|CAREER|COMPETENC|CYCLE|APPOINT|TALENT/.test(combined)) return "Succession";
  if (/ORG|UNIT|TENANT|BRAND|PLAN|SUBSCRIPTION|POLICY|WORKFLOW|CHAIN/.test(combined)) return "Organisation";
  if (/REPORT|EXPORT/.test(combined)) return "Reports";
  return "System";
}

function formatAuditSummary(entry: AuditEntry): string {
  const label = entry.action.replaceAll("_", " ").toLowerCase();
  const niceLabel = label.charAt(0).toUpperCase() + label.slice(1);
  if (entry.before && entry.after) return `${niceLabel}: ${entry.before} → ${entry.after}`;
  if (entry.after) return `${niceLabel}: ${entry.after}`;
  if (entry.before) return `${niceLabel}: ${entry.before}`;
  return `${niceLabel} (${entry.entity})`;
}

/**
 * Collects all selectable years for an institution: always includes the current
 * year plus at least the previous 4 years, and extends back to any earlier year
 * found in the organisation's records or foundedYear (clamped to sensible bounds).
 */
export function getAvailableYears(data: Snapshot, referenceYear = new Date().getFullYear()): number[] {
  const years = new Set<number>();
  for (let offset = 0; offset < 5; offset += 1) {
    years.add(referenceYear - offset);
  }

  const recordYear = (val?: string | number | null) => {
    const y = extractYear(val);
    if (y !== null && y <= referenceYear && y >= referenceYear - 15) {
      years.add(y);
    }
  };

  for (const p of data.people) recordYear(p.hiredOn);
  for (const ex of data.tenant.settings?.exitRecords ?? []) {
    recordYear(ex.year);
    recordYear(ex.removedAt);
  }
  for (const a of data.audit) {
    if (isWorkspaceAuditEntry(a)) recordYear(a.at);
  }
  for (const r of data.requests) {
    recordYear(r.submittedAt);
    recordYear(r.start);
  }
  for (const asmt of data.assessments) recordYear(asmt.date);
  for (const app of data.appraisals) recordYear(app.cycle);
  for (const kpi of data.kpis) recordYear(kpi.period);
  for (const g of data.goals) recordYear(g.year);
  for (const o of data.objectives) recordYear(o.year);
  for (const c of data.courses) {
    recordYear(c.startsOn);
    recordYear(c.endsOn);
  }
  for (const t of data.tasks ?? []) {
    recordYear(t.createdAt);
    recordYear(t.completedAt);
    recordYear(t.dueDate);
  }
  for (const cyc of data.cycles) {
    recordYear(cyc.openedOn);
    recordYear(cyc.approvedOn);
    recordYear(cyc.period);
  }
  for (const rl of data.readinessLog) recordYear(rl.at);
  for (const inv of data.invites) recordYear(inv.createdAt);
  for (const rep of data.importedReports ?? []) {
    if (rep.reportYear) recordYear(rep.reportYear);
    for (const y of rep.detectedYears ?? []) recordYear(y);
  }

  const founded = extractYear(data.tenant.settings?.foundedYear);
  if (founded !== null && founded <= referenceYear && founded >= referenceYear - 10) {
    for (let y = founded; y <= referenceYear; y += 1) {
      years.add(y);
    }
  }

  return [...years].sort((a, b) => b - a);
}

/**
 * Combines structured `exitRecords` with any historical `PERSON_REMOVED` /
 * `PERSON_SEPARATED` audit log entries that predate structured exit tracking.
 */
export function collectExitRecords(data: Snapshot): EmployeeExitRecord[] {
  const structured = [...(data.tenant.settings?.exitRecords ?? [])];
  const seenKeys = new Set<string>();
  for (const rec of structured) {
    seenKeys.add(`${rec.personId}|${rec.removedAt.slice(0, 10)}`);
    if (rec.email) seenKeys.add(`${rec.email.toLowerCase()}|${rec.removedAt.slice(0, 10)}`);
  }

  for (const entry of data.audit) {
    if (!isWorkspaceAuditEntry(entry)) continue;
    const upper = entry.action.toUpperCase();
    if (!["PERSON_REMOVED", "PERSON_SEPARATED", "EMPLOYEE_REMOVED", "EMPLOYEE_TERMINATED"].includes(upper)) {
      continue;
    }
    const dayKey = entry.at.slice(0, 10);
    const personId = entry.entity.startsWith("person:") ? entry.entity.slice("person:".length) : entry.entity;
    const afterVal = (entry.after ?? "").trim();
    const emailMatch = afterVal.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const email = emailMatch ? emailMatch[0].toLowerCase() : "";

    if (seenKeys.has(`${personId}|${dayKey}`) || (email && seenKeys.has(`${email}|${dayKey}`))) {
      continue;
    }
    const year = extractYear(entry.at) ?? new Date().getFullYear();
    const nameGuess =
      afterVal && afterVal !== email
        ? afterVal.replace(email, "").replace(/[()·—-]+/g, " ").trim() || email || personId
        : email || personId;
    structured.push({
      id: `audit-exit-${entry.id}`,
      personId,
      staffId: "—",
      name: nameGuess,
      email: email || "—",
      title: "Former Employee",
      unitName: "Organisation",
      role: "employee",
      removedAt: entry.at,
      year,
      removedBy: entry.actor,
      reason: "Removed from organisation",
    });
    seenKeys.add(`${personId}|${dayKey}`);
    if (email) seenKeys.add(`${email}|${dayKey}`);
  }

  return structured.sort((a, b) => b.removedAt.localeCompare(a.removedAt));
}

function computeSummaryBase(
  data: Snapshot,
  user: SessionUser,
  year: YearSelection,
  currentYear: number,
): YearlyOrgSummary {
  const scopedPeople = activePeopleInScope(data, user);
  const scopedIds = new Set(scopedPeople.map((p) => p.id));

  const headcountInScope =
    year === "all"
      ? scopedPeople.length
      : scopedPeople.filter((p) => {
          const hy = extractYear(p.hiredOn);
          return hy === null || hy <= year;
        }).length;

  const hiredInYear = scopedPeople
    .filter((p) => matchesYear(p.hiredOn, year))
    .sort((a, b) => (b.hiredOn ?? "").localeCompare(a.hiredOn ?? ""));

  const allExits = collectExitRecords(data);
  const exitsInYear = allExits.filter((ex) => year === "all" || ex.year === year || matchesYear(ex.removedAt, year));

  const leaveRequests = data.requests.filter((r) => {
    if (!scopedIds.has(r.personId) && !exitsInYear.some((ex) => ex.personId === r.personId)) return false;
    return matchesYear(r.start, year) || matchesYear(r.submittedAt, year);
  });
  const approvedLeave = leaveRequests.filter((r) => ["approved", "in_progress", "completed"].includes(r.status));
  const totalLeaveDays = approvedLeave.reduce((sum, r) => sum + (Number(r.days) || 0), 0);

  const assessments = data.assessments.filter(
    (a) => scopedIds.has(a.personId) && matchesYear(a.date, year),
  );
  const averageAssessmentScore = assessments.length
    ? Math.round((assessments.reduce((sum, a) => sum + a.score, 0) / assessments.length) * 10) / 10
    : null;

  const appraisals = data.appraisals.filter(
    (a) => scopedIds.has(a.personId) && (year === "all" || matchesYear(a.cycle, year)),
  );
  const finalizedAppraisals = appraisals.filter((a) => a.stage === "finalized").length;

  const kpis = data.kpis.filter(
    (k) => scopedIds.has(k.personId) && (year === "all" || matchesYear(k.period, year)),
  );
  const averageKpiScore = kpis.length ? weightedScore(kpis) : null;

  const goals = data.goals.filter((g) => scopedIds.has(g.personId) && matchesYear(g.year, year));
  const objectives = data.objectives.filter((o) => matchesYear(o.year, year));

  const courses = (data.courses ?? []).filter(
    (c) => matchesYear(c.startsOn, year) || matchesYear(c.endsOn, year),
  );
  const totalEnrolments = courses.reduce((sum, c) => sum + (c.enrolments?.length ?? 0), 0);

  const tasks = (data.tasks ?? []).filter(
    (t) =>
      scopedIds.has(t.assigneePersonId) &&
      (matchesYear(t.createdAt, year) || matchesYear(t.completedAt, year) || matchesYear(t.dueDate, year)),
  );
  const completedTasks = tasks.filter((t) => t.status === "completed").length;

  const cycles = (data.cycles ?? []).filter(
    (c) => matchesYear(c.openedOn, year) || matchesYear(c.approvedOn, year) || matchesYear(c.period, year),
  );

  const readinessDecisions = (data.readinessLog ?? []).filter((r) => matchesYear(r.at, year));
  const invites = (data.invites ?? []).filter((inv) => matchesYear(inv.createdAt, year));

  const auditEvents: YearlyActivityItem[] = data.audit
    .filter((entry) => isWorkspaceAuditEntry(entry) && matchesYear(entry.at, year))
    .map((entry) => ({
      id: entry.id,
      at: entry.at,
      monthIndex: extractMonthIndex(entry.at),
      actor: entry.actor,
      action: entry.action,
      category: classifyAuditCategory(entry.action),
      module: classifyAuditModule(entry.action, entry.entity),
      summary: formatAuditSummary(entry),
      entity: entry.entity,
    }))
    .sort((a, b) => b.at.localeCompare(a.at));

  const monthly: MonthlyActivityPoint[] = MONTH_LABELS.map((label, monthIndex) => ({
    monthIndex,
    label,
    total: 0,
    hires: 0,
    exits: 0,
    leave: 0,
    assessments: 0,
    training: 0,
    tasks: 0,
    audit: 0,
  }));

  for (const p of hiredInYear) {
    const m = extractMonthIndex(p.hiredOn);
    monthly[m].hires += 1;
    monthly[m].total += 1;
  }
  for (const ex of exitsInYear) {
    const m = extractMonthIndex(ex.removedAt);
    monthly[m].exits += 1;
    monthly[m].total += 1;
  }
  for (const req of leaveRequests) {
    const m = extractMonthIndex(req.submittedAt ?? req.start);
    monthly[m].leave += 1;
    monthly[m].total += 1;
  }
  for (const asmt of assessments) {
    const m = extractMonthIndex(asmt.date);
    monthly[m].assessments += 1;
    monthly[m].total += 1;
  }
  for (const course of courses) {
    const m = extractMonthIndex(course.startsOn);
    monthly[m].training += 1;
    monthly[m].total += 1;
  }
  for (const task of tasks) {
    const m = extractMonthIndex(task.createdAt);
    monthly[m].tasks += 1;
    monthly[m].total += 1;
  }
  for (const ev of auditEvents) {
    monthly[ev.monthIndex].audit += 1;
    monthly[ev.monthIndex].total += 1;
  }

  const totalActivities =
    auditEvents.length +
    hiredInYear.length +
    exitsInYear.length +
    leaveRequests.length +
    assessments.length +
    courses.length +
    tasks.length;

  return {
    year,
    label: year === "all" ? "All Years" : String(year),
    isHistorical: typeof year === "number" && year < currentYear,
    currentYear,
    headcountInScope,
    hiredInYear,
    exitsInYear,
    leaveRequests,
    approvedLeaveCount: approvedLeave.length,
    totalLeaveDays,
    assessments,
    averageAssessmentScore,
    appraisals,
    finalizedAppraisals,
    kpis,
    averageKpiScore,
    goals,
    objectives,
    courses,
    totalEnrolments,
    tasks,
    completedTasks,
    cycles,
    readinessDecisions,
    invites,
    auditEvents,
    monthly,
    totalActivities,
  };
}

export function buildYearlyOrgSummary(
  data: Snapshot,
  user: SessionUser,
  year: YearSelection,
  referenceYear = new Date().getFullYear(),
): YearlyOrgSummary {
  const current = computeSummaryBase(data, user, year, referenceYear);
  if (typeof year === "number") {
    const prev = computeSummaryBase(data, user, year - 1, referenceYear);
    current.comparison = {
      previousYear: year - 1,
      totalActivitiesDelta: current.totalActivities - prev.totalActivities,
      hiresDelta: current.hiredInYear.length - prev.hiredInYear.length,
      exitsDelta: current.exitsInYear.length - prev.exitsInYear.length,
      leaveDelta: current.leaveRequests.length - prev.leaveRequests.length,
      assessmentsDelta: current.assessments.length - prev.assessments.length,
      trainingDelta: current.courses.length - prev.courses.length,
    };
  }
  return current;
}

export function formatPersonSummaryRow(p: Person, unitName: string) {
  return [p.staffId, fullName(p), p.email, p.title, unitName, p.role, p.hiredOn];
}

