import { visiblePulses } from "./cascade";
import { rag, weightedScore } from "./performance-engine";
import { peopleInScope, TODAY } from "./scope";
import { hasReadyNow } from "./succession-engine";
import type { Person, SessionUser, Snapshot } from "./types";

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000);
}

function sitsUnder(snapshot: Snapshot, unitId: string, rootId: string) {
  const seen = new Set<string>();
  let current = snapshot.units.find((unit) => unit.id === unitId);
  while (current && !seen.has(current.id)) {
    if (current.id === rootId) return true;
    seen.add(current.id);
    current = current.parentId ? snapshot.units.find((unit) => unit.id === current?.parentId) : undefined;
  }
  return false;
}

export type BranchLine = {
  id: string;
  name: string;
  people: number;
  target: number;
  fill: number;
  openLeave: number;
  score: number | null;
  readyNow: number;
  chairs: number;
};

/** Branch published targets only. Department targets sit inside the branch figure. A narrower login is measured against the highest target still in view. */
export function branchLines(snapshot: Snapshot, session: SessionUser): BranchLine[] {
  const pulses = visiblePulses(snapshot, session);
  const branches = snapshot.units.filter((unit) => !unit.archived && unit.kind === "branch" && unit.headcountTarget && pulses.some((pulse) => pulse.id === unit.id));
  const targeted = pulses.flatMap((pulse) => {
    const unit = snapshot.units.find((item) => item.id === pulse.id && !item.archived && item.headcountTarget);
    return unit ? [unit] : [];
  });
  const local = targeted.filter((unit) => !targeted.some((other) => other.id === unit.parentId));
  const units = branches.length ? branches : local;
  return units
    .map((unit) => {
      const pulse = pulses.find((item) => item.id === unit.id)!;
      const chairs = snapshot.roles.filter((role) => role.impact >= 3 && sitsUnder(snapshot, role.unitId, unit.id));
      return {
        id: unit.id,
        name: unit.name,
        people: pulse.people,
        target: unit.headcountTarget ?? 0,
        fill: unit.headcountTarget ? Math.round((pulse.people / unit.headcountTarget) * 100) : 0,
        openLeave: pulse.openLeave,
        score: pulse.score,
        readyNow: chairs.filter(hasReadyNow).length,
        chairs: chairs.length,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function establishment(lines: BranchLine[]) {
  const target = lines.reduce((sum, line) => sum + line.target, 0);
  const people = lines.reduce((sum, line) => sum + line.people, 0);
  return { people, target, fill: target ? Math.round((people / target) * 100) : 0 };
}

export function measureMix(snapshot: Snapshot, people: Person[]) {
  const ids = new Set(people.map((person) => person.id));
  const kpis = snapshot.kpis.filter((kpi) => ids.has(kpi.personId));
  const counts = { green: 0, amber: 0, red: 0 };
  for (const kpi of kpis) counts[rag(kpi)] += 1;
  return { ...counts, total: kpis.length, kpis };
}

export type CredentialFlag = {
  person: Person;
  label: string;
  state: string;
  dueIn: number | null;
};

export function credentialFlags(people: Person[], asOf = TODAY): CredentialFlag[] {
  const flags: CredentialFlag[] = [];
  for (const person of people) {
    for (const credential of person.credentials) {
      const dueIn = credential.expiresOn ? daysBetween(asOf, credential.expiresOn) : null;
      const dueSoon = dueIn !== null && dueIn >= 0 && dueIn <= 90;
      if (credential.status === "expired" || credential.status === "missing" || credential.status === "expiring" || dueSoon) {
        const state = credential.status === "expired" || credential.status === "missing"
          ? credential.status
          : dueIn !== null && dueIn < 0
            ? "expired"
            : `due in ${dueIn} days`;
        flags.push({ person, label: credential.label, state, dueIn });
      }
    }
  }
  return flags.sort((a, b) => (a.dueIn ?? 999) - (b.dueIn ?? 999));
}

export function spans(people: Person[]) {
  return people
    .map((person) => ({ person, reports: people.filter((other) => other.supervisorId === person.id).length }))
    .filter((row) => row.reports > 0)
    .sort((a, b) => b.reports - a.reports);
}

export function personScores(snapshot: Snapshot, people: Person[]) {
  return people
    .map((person) => {
      const kpis = snapshot.kpis.filter((kpi) => kpi.personId === person.id);
      return { person, score: kpis.length ? weightedScore(kpis) : null };
    })
    .filter((row) => row.score !== null);
}

export function reviewStages(snapshot: Snapshot, people: Person[]) {
  const ids = new Set(people.map((person) => person.id));
  const rows = snapshot.appraisals.filter((row) => ids.has(row.personId));
  const order = ["self", "supervisor", "reviewer", "hr", "executive", "finalized"] as const;
  return {
    total: rows.length,
    graded: rows.filter((row) => row.grade).length,
    stages: order.map((stage) => ({ stage, count: rows.filter((row) => row.stage === stage).length })),
  };
}

export function waitingLeave(snapshot: Snapshot, people: Person[], asOf = TODAY) {
  const ids = new Set(people.map((person) => person.id));
  return snapshot.requests
    .filter((request) => ids.has(request.personId) && ["submitted", "in_review", "in_progress"].includes(request.status))
    .map((request) => ({
      request,
      waited: request.submittedAt ? Math.max(0, daysBetween(request.submittedAt, asOf)) : null,
    }));
}
