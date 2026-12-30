import type { CriticalRole, EmployeeExitRecord, Person, Snapshot } from "./types";

export const DEFAULT_RETIREMENT_AGE = 60;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export type RetirementProfile = {
  ageYears: number;
  retirementAge: number;
  retirementDateIso: string;
  retirementMonth: string;
  retirementYear: number;
  retirementLabel: string; // e.g. "March 2027"
  monthsRemaining: number;
  yearsRemaining: number;
  countdownLabel: string; // e.g. "1 yr, 3 mos left" or "Overdue by 2 mos"
  urgency: "overdue" | "imminent" | "approaching" | "planning" | "normal";
};

function parseIsoDate(raw?: string): { year: number; month: number; day: number } | null {
  if (!raw) return null;
  const cleaned = raw.trim().slice(0, 10);
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(cleaned);
  if (!m) {
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return null;
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1920 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function formatMonthYear(raw?: string): string {
  const parsed = parseIsoDate(raw);
  if (!parsed) return raw ? raw.slice(0, 7) : "Date not recorded";
  return `${MONTH_NAMES[parsed.month - 1]} ${parsed.year}`;
}

export function computeRetirementProfile(
  dateOfBirth?: string,
  retirementAge = DEFAULT_RETIREMENT_AGE,
  asOfDate = new Date(),
): RetirementProfile | null {
  const dob = parseIsoDate(dateOfBirth);
  if (!dob) return null;
  const targetAge = Number.isFinite(retirementAge) && retirementAge >= 45 && retirementAge <= 80
    ? Math.round(retirementAge)
    : DEFAULT_RETIREMENT_AGE;

  const nowY = asOfDate.getUTCFullYear();
  const nowM = asOfDate.getUTCMonth() + 1;
  const nowD = asOfDate.getUTCDate();

  let ageYears = nowY - dob.year;
  if (nowM < dob.month || (nowM === dob.month && nowD < dob.day)) {
    ageYears -= 1;
  }

  const retirementYear = dob.year + targetAge;
  const retirementMonthIdx = dob.month - 1;
  const retirementMonth = MONTH_NAMES[retirementMonthIdx] ?? "January";
  const mm = String(dob.month).padStart(2, "0");
  const dd = String(Math.min(dob.day, 28)).padStart(2, "0");
  const retirementDateIso = `${retirementYear}-${mm}-${dd}`;

  const monthsRemaining = (retirementYear - nowY) * 12 + (dob.month - nowM);
  const yearsRemaining = Math.round((monthsRemaining / 12) * 10) / 10;

  let countdownLabel: string;
  if (monthsRemaining < 0) {
    const past = Math.abs(monthsRemaining);
    const y = Math.floor(past / 12);
    const mo = past % 12;
    countdownLabel = y > 0 ? `${y} yr${y === 1 ? "" : "s"}${mo ? `, ${mo} mo${mo === 1 ? "" : "s"}` : ""} past retirement` : `${mo} mo${mo === 1 ? "" : "s"} past retirement`;
  } else if (monthsRemaining === 0) {
    countdownLabel = "Retiring this month";
  } else {
    const y = Math.floor(monthsRemaining / 12);
    const mo = monthsRemaining % 12;
    if (y === 0) countdownLabel = `${mo} month${mo === 1 ? "" : "s"} remaining`;
    else if (mo === 0) countdownLabel = `${y} year${y === 1 ? "" : "s"} remaining`;
    else countdownLabel = `${y} yr${y === 1 ? "" : "s"}, ${mo} mo${mo === 1 ? "" : "s"} remaining`;
  }

  let urgency: RetirementProfile["urgency"] = "normal";
  if (monthsRemaining <= 0) urgency = "overdue";
  else if (monthsRemaining <= 12) urgency = "imminent";
  else if (monthsRemaining <= 36) urgency = "approaching";
  else if (monthsRemaining <= 60) urgency = "planning";

  return {
    ageYears: Math.max(0, ageYears),
    retirementAge: targetAge,
    retirementDateIso,
    retirementMonth,
    retirementYear,
    retirementLabel: `${retirementMonth} ${retirementYear}`,
    monthsRemaining,
    yearsRemaining,
    countdownLabel,
    urgency,
  };
}

export type LegacyHolderAlert = {
  id: string;
  kind: "retiring" | "departed";
  severity: "critical" | "warning";
  personId: string;
  personName: string;
  roleId?: string;
  roleTitle: string;
  unitName: string;
  ageYears?: number;
  monthYear: string; // e.g. "March 2027" or "August 2026"
  detail: string;
  readySuccessorCount: number;
  monthsRemaining?: number;
};

export function collectLegacyHolderAlerts(
  snapshot: Pick<Snapshot, "people" | "roles" | "units" | "tenant">,
  options?: { horizonMonths?: number; peopleList?: Person[]; rolesList?: CriticalRole[] },
): LegacyHolderAlert[] {
  const retirementAge = snapshot.tenant.settings?.retirementAge ?? DEFAULT_RETIREMENT_AGE;
  const horizonMonths = options?.horizonMonths ?? 60; // Alert within 5 years of retirement
  const people = options?.peopleList ?? snapshot.people;
  const roles = options?.rolesList ?? snapshot.roles;
  const unitsById = new Map(snapshot.units.map((u) => [u.id, u.name]));
  const peopleById = new Map(snapshot.people.map((p) => [p.id, p]));
  const exitsByPersonId = new Map<string, EmployeeExitRecord>(
    (snapshot.tenant.settings?.exitRecords ?? []).map((ex) => [ex.personId, ex]),
  );

  const alerts: LegacyHolderAlert[] = [];
  const seenKey = new Set<string>();

  // 1. Check every strategic / critical role legacy holder
  for (const role of roles) {
    const unitName = unitsById.get(role.unitId) ?? "Organisation";
    const readyCount = role.successors.filter((s) => s.readiness === "ready_now" && !s.provisional).length;
    if (!role.holderId) continue;

    const holder = peopleById.get(role.holderId);
    const exitRec = exitsByPersonId.get(role.holderId);

    // Case A: Holder has left the company (separated or removed with exit record)
    if (!holder || holder.status === "separated") {
      const leftDate = holder?.separatedAt || exitRec?.removedAt;
      const monthYear = formatMonthYear(leftDate);
      const name = holder ? `${holder.firstName} ${holder.lastName}`.trim() : exitRec?.name || "Former Holder";
      const key = `departed:${role.id}:${role.holderId}`;
      if (!seenKey.has(key)) {
        seenKey.add(key);
        alerts.push({
          id: key,
          kind: "departed",
          severity: "critical",
          personId: role.holderId,
          personName: name,
          roleId: role.id,
          roleTitle: role.title,
          unitName,
          monthYear,
          detail: leftDate
            ? `Left the company in ${monthYear}${exitRec?.reason ? ` · ${exitRec.reason}` : ""}`
            : "Left the company · Chair requires handover",
          readySuccessorCount: readyCount,
        });
      }
      continue;
    }

    // Case B: Holder approaching retirement by Date of Birth
    const profile = computeRetirementProfile(holder.dateOfBirth, retirementAge);
    if (profile && profile.monthsRemaining <= horizonMonths) {
      const key = `retiring:${role.id}:${holder.id}`;
      if (!seenKey.has(key)) {
        seenKey.add(key);
        alerts.push({
          id: key,
          kind: "retiring",
          severity: profile.monthsRemaining <= 18 ? "critical" : "warning",
          personId: holder.id,
          personName: `${holder.firstName} ${holder.lastName}`.trim(),
          roleId: role.id,
          roleTitle: role.title,
          unitName,
          ageYears: profile.ageYears,
          monthYear: profile.retirementLabel,
          detail: `Age ${profile.ageYears} · Retiring ${profile.retirementLabel} (${profile.countdownLabel})`,
          readySuccessorCount: readyCount,
          monthsRemaining: profile.monthsRemaining,
        });
      }
    }
  }

  // 2. Also surface any other active employees nearing retirement (<= 36 months) who aren't already listed on a critical role
  for (const person of people) {
    if (person.status === "separated") continue;
    const alreadyCovered = alerts.some((a) => a.personId === person.id);
    if (alreadyCovered) continue;
    const profile = computeRetirementProfile(person.dateOfBirth, retirementAge);
    if (profile && profile.monthsRemaining <= 36) {
      const unitName = unitsById.get(person.unitId) ?? "Organisation";
      const key = `retiring:staff:${person.id}`;
      alerts.push({
        id: key,
        kind: "retiring",
        severity: profile.monthsRemaining <= 12 ? "critical" : "warning",
        personId: person.id,
        personName: `${person.firstName} ${person.lastName}`.trim(),
        roleTitle: person.title,
        unitName,
        ageYears: profile.ageYears,
        monthYear: profile.retirementLabel,
        detail: `Age ${profile.ageYears} · Retiring ${profile.retirementLabel} (${profile.countdownLabel})`,
        readySuccessorCount: 0,
        monthsRemaining: profile.monthsRemaining,
      });
    }
  }

  // 3. Also include recent separated employees from exitRecords who held leadership/critical titles
  for (const ex of snapshot.tenant.settings?.exitRecords ?? []) {
    if (alerts.some((a) => a.personId === ex.personId)) continue;
    const monthYear = formatMonthYear(ex.removedAt);
    alerts.push({
      id: `departed:exit:${ex.id}`,
      kind: "departed",
      severity: "warning",
      personId: ex.personId,
      personName: ex.name,
      roleTitle: ex.title,
      unitName: ex.unitName || "Organisation",
      monthYear,
      detail: `Left the company in ${monthYear}${ex.reason ? ` · ${ex.reason}` : ""}`,
      readySuccessorCount: 0,
    });
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === "critical" ? -1 : 1;
    if (a.kind !== b.kind) return a.kind === "departed" ? -1 : 1;
    return (a.monthsRemaining ?? 0) - (b.monthsRemaining ?? 0);
  });
}

export function employeeRetirementSummary(people: Person[], retirementAge = DEFAULT_RETIREMENT_AGE) {
  let trackedCount = 0;
  let retiringWithin1Yr = 0;
  let retiringWithin3Yrs = 0;
  let retiringWithin5Yrs = 0;
  for (const p of people) {
    if (p.status === "separated") continue;
    const prof = computeRetirementProfile(p.dateOfBirth, retirementAge);
    if (!prof) continue;
    trackedCount += 1;
    if (prof.monthsRemaining <= 12) retiringWithin1Yr += 1;
    if (prof.monthsRemaining <= 36) retiringWithin3Yrs += 1;
    if (prof.monthsRemaining <= 60) retiringWithin5Yrs += 1;
  }
  return { trackedCount, retiringWithin1Yr, retiringWithin3Yrs, retiringWithin5Yrs };
}
