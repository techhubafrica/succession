import type { ApproverRole, IndustryPack, LeaveRequest, LeaveStep, LeaveType, Person, Snapshot, WorkflowRule } from "./types";

export function parseISO(value: string) {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatISO(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function eachDate(start: string, end: string) {
  const dates: string[] = [];
  const cursor = parseISO(start);
  const last = parseISO(end);
  while (cursor.getTime() <= last.getTime()) {
    dates.push(formatISO(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function businessDays(start: string, end: string, holidays: string[], excludeWeekends: boolean) {
  const holidaySet = new Set(holidays);
  return eachDate(start, end).filter((iso) => {
    if (holidaySet.has(iso)) return false;
    if (!excludeWeekends) return true;
    const day = parseISO(iso).getUTCDay();
    return day !== 0 && day !== 6;
  }).length;
}

export function monthsBetween(from: string, to: string) {
  const a = parseISO(from);
  const b = parseISO(to);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}

export function accruedDays(type: LeaveType, hiredOn: string, year: number, asOf: string) {
  if (type.accrual === "none" || type.entitlement <= 0) return 0;
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const start = hiredOn > yearStart ? hiredOn : yearStart;
  if (asOf < start) return 0;
  if (type.accrual === "annual") return type.entitlement;
  const end = asOf < yearEnd ? asOf : yearEnd;
  const months = Math.min(12, monthsBetween(start, end) + 1);
  return Math.round((type.entitlement / 12) * months * 100) / 100;
}

export function closingBalance(input: {
  type: LeaveType;
  hiredOn: string;
  year: number;
  asOf: string;
  opening: number;
  carried: number;
  used: number;
  encashed: number;
}) {
  const accrued = input.type.accrual === "none" ? input.type.entitlement : accruedDays(input.type, input.hiredOn, input.year, input.asOf);
  const carried = Math.min(input.carried, input.type.carryAllowed ? input.type.carryMax : 0);
  return Math.round((input.opening + accrued + carried - input.used - input.encashed) * 100) / 100;
}

export function matchWorkflow(pack: IndustryPack, typeKey: string, days: number) {
  return (
    pack.workflow.find((rule) => {
      if (rule.typeKeys && !rule.typeKeys.includes(typeKey)) return false;
      if (rule.minDays != null && days < rule.minDays) return false;
      if (rule.maxDays != null && days > rule.maxDays) return false;
      return true;
    }) ?? pack.workflow[pack.workflow.length - 1]
  );
}

type UnitLink = { id: string; parentId: string | null };

function activePerson(people: Person[], id?: string) {
  return people.find((row) => row.id === id && row.status !== "separated");
}

/** Walks the person’s unit upward and returns the first active holder of that role, never the requester. */
function findAlongChain(person: Person, people: Person[], units: UnitLink[], role: Person["role"]) {
  const seen = new Set<string>();
  let unitId: string | null | undefined = person.unitId;
  while (unitId && !seen.has(unitId)) {
    seen.add(unitId);
    const found = people.find((row) => row.role === role && row.unitId === unitId && row.id !== person.id && row.status !== "separated");
    if (found) return found.id;
    unitId = units.find((unit) => unit.id === unitId)?.parentId;
  }
  return undefined;
}

export function normalizeApprovalSteps(steps: ApproverRole[], ensureHrLast = false): ApproverRole[] {
  const out: ApproverRole[] = [];
  for (const raw of steps) {
    // Institution Administrators do not approve; any legacy "executive" step maps to HR (the final approver).
    const role: ApproverRole = raw === "executive" ? "hr" : raw;
    if (out[out.length - 1] !== role) out.push(role);
  }
  if (ensureHrLast && out.length > 0 && out[out.length - 1] !== "hr") {
    out.push("hr");
  }
  return out.length > 0 ? out : ["hr"];
}

/**
 * Resolves the effective leave workflow rules for an employee:
 * Walks upward from the employee's unit to find the closest branch/unit custom approval chain,
 * falling back to the institution-wide workflow rules (or pack default).
 */
export function resolveWorkflowRulesForPerson(
  snapshot: Snapshot,
  pack: IndustryPack,
  person: Pick<Person, "unitId">,
): { rules: WorkflowRule[]; sourceUnitId?: string; sourceUnitName?: string } {
  const branchConfigs = snapshot.tenant.settings?.branchWorkflows ?? [];
  const institutionRules = (snapshot.tenant.workflow?.length ? snapshot.tenant.workflow : pack.workflow).filter(
    (r) => !r.unitId,
  );
  const unitScopedLegacyRules = (snapshot.tenant.workflow ?? []).filter((r) => Boolean(r.unitId));

  const seen = new Set<string>();
  let cursor: string | null | undefined = person.unitId;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const branchCfg = branchConfigs.find((b) => b.unitId === cursor && (b.leaveRules?.length ?? 0) > 0);
    if (branchCfg?.leaveRules?.length) {
      const unitName = branchCfg.unitName || snapshot.units.find((u) => u.id === cursor)?.name;
      return { rules: branchCfg.leaveRules, sourceUnitId: cursor, sourceUnitName: unitName };
    }
    const matchingScoped = unitScopedLegacyRules.filter((r) => r.unitId === cursor);
    if (matchingScoped.length > 0) {
      const unitName = snapshot.units.find((u) => u.id === cursor)?.name;
      return { rules: matchingScoped, sourceUnitId: cursor, sourceUnitName: unitName };
    }
    cursor = snapshot.units.find((u) => u.id === cursor)?.parentId;
  }

  return {
    rules: institutionRules.length > 0 ? institutionRules : pack.workflow,
  };
}

export function assigneeFor(role: ApproverRole, person: Person, people: Person[], units: UnitLink[] = []): string | undefined {
  if (role === "supervisor") {
    const named = activePerson(people, person.supervisorId);
    if (named && named.id !== person.id && named.role !== "institution_admin") return named.id;
    return findAlongChain(person, people, units, "supervisor");
  }
  if (role === "branch_manager") {
    const named = activePerson(people, person.reviewerId);
    if (named && named.id !== person.id && named.role !== "institution_admin") return named.id;
    return findAlongChain(person, people, units, "branch_manager");
  }
  if (role === "regional_hr") {
    return findAlongChain(person, people, units, "regional_director") ?? people.find((row) => row.role === "hr" && row.status !== "separated" && row.id !== person.id)?.id;
  }
  // HR is the final approver; Institution Administrator is never assigned as an operational approver.
  if (role === "hr" || role === "executive") {
    return people.find((row) => row.role === "hr" && row.status !== "separated" && row.id !== person.id)?.id;
  }
  return undefined;
}

export function buildSteps(pack: IndustryPack, person: Person, people: Person[], typeKey: string, days: number, units: UnitLink[] = []): LeaveStep[] {
  const rule = matchWorkflow(pack, typeKey, days);
  const normalizedRoles = normalizeApprovalSteps(rule.steps);
  const result: LeaveStep[] = [];
  for (const role of normalizedRoles) {
    const assigneeId = assigneeFor(role, person, people, units);
    if (!assigneeId) continue;
    // Avoid assigning two consecutive steps to the same person
    if (result.length > 0 && result[result.length - 1].assigneeId === assigneeId && result[result.length - 1].role === role) {
      continue;
    }
    result.push({ order: result.length + 1, role, assigneeId });
  }
  return result;
}

export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  return aStart <= bEnd && bStart <= aEnd;
}

export function validateLeave(input: {
  snapshot: Snapshot;
  person: Person;
  type: LeaveType;
  start: string;
  end: string;
  halfDay: boolean;
  relieverId?: string;
  attachmentName?: string;
  asOf: string;
  ignoreId?: string;
}) {
  const errors: string[] = [];
  if (input.end < input.start) errors.push("The end date is before the start date.");
  const holidayDates = input.snapshot.holidays.map((h) => h.date);
  const days = input.halfDay ? 0.5 : businessDays(input.start, input.end, holidayDates, input.type.excludeWeekends);
  if (days <= 0) errors.push("That range has no working days after weekends and holidays.");
  const notice = businessDays(input.asOf, input.start, [], true) - 1;
  if (input.type.minNoticeDays > 0 && notice < input.type.minNoticeDays && input.type.key !== "emergency") {
    errors.push(`${input.type.name} needs ${input.type.minNoticeDays} days of notice.`);
  }
  if (input.type.maxDaysPerRequest && days > input.type.maxDaysPerRequest) {
    errors.push(`${input.type.name} allows at most ${input.type.maxDaysPerRequest} days per request.`);
  }
  if (input.person.status === "probation" && input.type.probationRestricted) {
    errors.push(`${input.type.name} is not available during probation.`);
  }
  const service = monthsBetween(input.person.hiredOn, input.asOf);
  if (service < input.type.minServiceMonths) {
    errors.push(`${input.type.name} needs ${input.type.minServiceMonths} months of service.`);
  }
  if (input.type.requiresReliever && !input.relieverId) errors.push("Name the person who will cover you.");
  if (input.type.requiresAttachment && !input.attachmentName) errors.push("This leave type needs a supporting document.");
  const clash = input.snapshot.requests.find(
    (r) =>
      r.id !== input.ignoreId &&
      r.personId === input.person.id &&
      !["declined", "cancelled"].includes(r.status) &&
      overlaps(r.start, r.end, input.start, input.end),
  );
  if (clash) errors.push("Those dates overlap another leave request.");
  if (input.type.paid) {
    const reqYear = Number(input.start.slice(0, 4));
    const balance = input.snapshot.balances.find((b) => b.personId === input.person.id && b.typeKey === input.type.key && b.year === reqYear);
    const pendingDays = input.snapshot.requests
      .filter(
        (r) =>
          r.id !== input.ignoreId &&
          r.personId === input.person.id &&
          r.typeKey === input.type.key &&
          Number(r.start.slice(0, 4)) === reqYear &&
          !r.balancePosted &&
          ["in_review", "submitted", "approved", "in_progress"].includes(r.status),
      )
      .reduce((sum, r) => sum + (Number(r.days) || 0), 0);
    const available = closingBalance({
      type: input.type,
      hiredOn: input.person.hiredOn,
      year: reqYear,
      asOf: input.asOf,
      opening: balance?.opening ?? 0,
      carried: balance?.carried ?? 0,
      used: (balance?.used ?? 0) + pendingDays,
      encashed: balance?.encashed ?? 0,
    });
    if (days > available) errors.push(`Balance is ${available} days. This request needs ${days}.`);
  }
  const unit = input.snapshot.units.find((u) => u.id === input.person.unitId);
  const blackout = input.snapshot.blackouts.find((b) => (!b.unitId || b.unitId === input.person.unitId || b.unitId === unit?.parentId) && overlaps(b.start, b.end, input.start, input.end));
  if (blackout) {
    const off = input.snapshot.requests.filter(
      (r) =>
        ["approved", "in_progress", "in_review", "submitted"].includes(r.status) &&
        input.snapshot.people.find((p) => p.id === r.personId)?.unitId === input.person.unitId &&
        overlaps(r.start, r.end, input.start, input.end),
    ).length;
    const staff = input.snapshot.people.filter((p) => p.unitId === input.person.unitId && p.status !== "leave" && p.status !== "separated").length;
    if (staff - off - 1 < blackout.minStaff) {
      errors.push(`${blackout.reason} Minimum staffing would fall below ${blackout.minStaff}.`);
    }
  }
  return { ok: errors.length === 0, errors, days };
}

export function currentStep(request: LeaveRequest) {
  return request.steps.find((step) => !step.decision);
}

export function requestStatusAfter(steps: LeaveStep[], start: string, end: string, asOf: string): LeaveRequest["status"] {
  if (steps.some((s) => s.decision === "declined")) return "declined";
  if (steps.some((s) => !s.decision)) return "in_review";
  if (asOf < start) return "approved";
  if (asOf > end) return "completed";
  return "in_progress";
}

export function onLeaveDuring(requests: LeaveRequest[], personId: string, start: string, end: string) {
  return requests.some(
    (r) => r.personId === personId && ["approved", "in_progress"].includes(r.status) && overlaps(r.start, r.end, start, end),
  );
}

export type CoverageSuggestion = {
  personId: string;
  name: string;
  confidence: number;
  reasons: string[];
};

export function suggestCoverage(snapshot: Snapshot, person: Person, start: string, end: string): CoverageSuggestion[] {
  return snapshot.people
    .filter((candidate) => candidate.id !== person.id && candidate.status !== "leave" && candidate.status !== "separated")
    .map((candidate) => {
      const reasons: string[] = [];
      let score = 40;
      if (candidate.unitId === person.unitId) {
        score += 25;
        reasons.push("Same team, so the work stays in the unit.");
      }
      const shared = candidate.skills.filter((skill) => person.skills.includes(skill));
      if (shared.length) {
        score += Math.min(20, shared.length * 8);
        reasons.push(`Shares ${shared.join(", ")}.`);
      }
      const missing = candidate.credentials.filter((c) => c.status === "missing" || c.status === "expired");
      if (missing.length) {
        score -= 15;
        reasons.push(`Credential gap: ${missing.map((c) => c.label).join(", ")}.`);
      } else if (candidate.credentials.length) {
        score += 8;
        reasons.push("Required credentials are current.");
      }
      if (onLeaveDuring(snapshot.requests, candidate.id, start, end)) {
        score -= 40;
        reasons.push("Already approved off across these dates.");
      } else {
        reasons.push("Not already approved off.");
      }
      const load = snapshot.requests.filter((r) => r.relieverId === candidate.id && ["approved", "in_review", "in_progress"].includes(r.status)).length;
      if (load) {
        score -= load * 6;
        reasons.push(`Already covering ${load} other request${load > 1 ? "s" : ""}.`);
      }
      return {
        personId: candidate.id,
        name: `${candidate.firstName} ${candidate.lastName}`,
        confidence: Math.max(5, Math.min(96, score)),
        reasons,
      };
    })
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3);
}
