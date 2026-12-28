import { weightedScore } from "./performance-engine";
import { managedUnitIds, peopleInScope } from "./scope";
import { successionHealth } from "./succession-engine";
import type { OrgUnit, SessionUser, Snapshot } from "./types";

export type Pulse = {
  id: string;
  name: string;
  kind: string;
  depth: number;
  parentId: string | null;
  head: string;
  people: number;
  openLeave: number;
  score: number | null;
  coverage: number;
  gaps: number;
  chairs: number;
};

const OPEN = new Set(["in_review", "submitted", "in_progress"]);

function activeUnits(snapshot: Snapshot) {
  return snapshot.units.filter((unit) => !unit.archived);
}

function descendantIds(units: OrgUnit[], rootId: string) {
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const unit of units) {
      if (unit.parentId && ids.has(unit.parentId) && !ids.has(unit.id)) {
        ids.add(unit.id);
        grew = true;
      }
    }
  }
  return ids;
}

function depthOf(units: OrgUnit[], id: string) {
  let depth = 0;
  const seen = new Set<string>();
  let current = units.find((unit) => unit.id === id);
  while (current?.parentId && !seen.has(current.id)) {
    seen.add(current.id);
    depth += 1;
    current = units.find((unit) => unit.id === current?.parentId);
  }
  return depth;
}

export function unitPulses(snapshot: Snapshot): Pulse[] {
  const units = activeUnits(snapshot);
  return units.map((unit) => {
    const ids = descendantIds(units, unit.id);
    const people = snapshot.people.filter((person) => ids.has(person.unitId) && person.status !== "separated");
    const personIds = new Set(people.map((person) => person.id));
    const kpis = snapshot.kpis.filter((kpi) => personIds.has(kpi.personId));
    const roles = snapshot.roles.filter((role) => ids.has(role.unitId));
    const health = successionHealth(roles);
    const head = snapshot.people.find((person) => person.id === unit.headId);
    return {
      id: unit.id,
      name: unit.name,
      kind: unit.kind,
      depth: depthOf(units, unit.id),
      parentId: unit.parentId,
      head: head ? `${head.firstName} ${head.lastName}` : "No lead",
      people: people.length,
      openLeave: snapshot.requests.filter((request) => personIds.has(request.personId) && OPEN.has(request.status)).length,
      score: kpis.length ? weightedScore(kpis) : null,
      coverage: health.coverage,
      gaps: health.failures.length,
      chairs: health.critical,
    };
  });
}

export function visiblePulses(snapshot: Snapshot, session: SessionUser) {
  const pulses = unitPulses(snapshot);
  const managed = managedUnitIds(snapshot, session);
  if (managed) return inTreeOrder(pulses.filter((pulse) => managed.has(pulse.id)));
  if (session.role === "supervisor" || session.role === "employee") {
    const me = snapshot.people.find((person) => person.id === session.personId);
    if (!me) return [];
    const ids = descendantIds(activeUnits(snapshot), me.unitId);
    return inTreeOrder(pulses.filter((pulse) => ids.has(pulse.id)));
  }
  return inTreeOrder(pulses);
}

/** Parent, then that parent’s children, so a branch stays under its region. */
function inTreeOrder(pulses: Pulse[]) {
  const ids = new Set(pulses.map((pulse) => pulse.id));
  const children = new Map<string, Pulse[]>();
  const roots: Pulse[] = [];
  for (const pulse of pulses) {
    if (pulse.parentId && ids.has(pulse.parentId)) {
      const list = children.get(pulse.parentId) ?? [];
      list.push(pulse);
      children.set(pulse.parentId, list);
    } else roots.push(pulse);
  }
  const byName = (a: Pulse, b: Pulse) => a.name.localeCompare(b.name);
  roots.sort(byName);
  for (const list of children.values()) list.sort(byName);
  const ordered: Pulse[] = [];
  const walk = (pulse: Pulse) => {
    ordered.push(pulse);
    for (const child of children.get(pulse.id) ?? []) walk(child);
  };
  for (const root of roots) walk(root);
  return ordered;
}

export function rolesInScope(snapshot: Snapshot, session: SessionUser) {
  if (session.role === "super_admin") return [];
  const activeIds = new Set(snapshot.people.filter((person) => person.status !== "separated").map((person) => person.id));
  const cleanRole = (role: Snapshot["roles"][number]) => ({
    ...role,
    holderId: role.holderId && activeIds.has(role.holderId) ? role.holderId : undefined,
    successors: role.successors.filter((row) => activeIds.has(row.personId)),
  });
  if (session.role === "institution_admin" || session.role === "hr" || session.role === "auditor") {
    return snapshot.roles.map(cleanRole);
  }
  const managed = managedUnitIds(snapshot, session);
  if (managed) return snapshot.roles.filter((role) => managed.has(role.unitId)).map(cleanRole);
  const activePeople = peopleInScope(snapshot, session).filter((person) => person.status !== "separated");
  const people = new Set(activePeople.map((person) => person.id));
  const units = new Set(activePeople.map((person) => person.unitId));
  return snapshot.roles
    .map(cleanRole)
    .filter((role) => units.has(role.unitId) || (role.holderId ? people.has(role.holderId) : false) || role.successors.some((row) => people.has(row.personId)));
}

/** Walks headquarters, then each region and branch, using only that unit’s own people and chairs. */
export function hierarchyBrief(snapshot: Snapshot, session: SessionUser) {
  const pulses = visiblePulses(snapshot, session).filter((pulse) => ["organisation", "country", "region", "branch"].includes(pulse.kind) || pulse.gaps > 0);
  if (!pulses.length) return "This account has no organisation tree in view.";
  return pulses.map((pulse) => {
    const cover = pulse.chairs ? `${pulse.coverage}% ready-now on ${pulse.chairs} critical chair${pulse.chairs === 1 ? "" : "s"}` : "no critical chair recorded";
    const hole = pulse.gaps ? `${pulse.gaps} single point${pulse.gaps === 1 ? "" : "s"} of failure` : "no single point of failure";
    const score = pulse.score === null ? "no score yet" : `score ${pulse.score.toFixed(2)}`;
    return `${pulse.kind} ${pulse.name}, led by ${pulse.head}: ${pulse.people} people, ${pulse.openLeave} open leave, ${score}, ${cover}, ${hole}.`;
  }).join(" ");
}

/** Answers from the unit named in the question, then the units directly under it. */
export function answerAboutTree(snapshot: Snapshot, session: SessionUser, question: string) {
  const q = question.toLowerCase();
  const pulses = visiblePulses(snapshot, session);
  const hit = [...pulses].sort((a, b) => b.name.length - a.name.length).find((pulse) => q.includes(pulse.name.toLowerCase()));
  if (!hit) return hierarchyBrief(snapshot, session);
  const children = pulses.filter((pulse) => pulse.parentId === hit.id);
  const cover = hit.chairs ? `${hit.coverage}% ready-now across ${hit.chairs} critical chair${hit.chairs === 1 ? "" : "s"}` : "no critical chair";
  const childLine = children.length
    ? ` Directly under it: ${children.map((child) => `${child.name} (${child.people} people, ${child.gaps} gap${child.gaps === 1 ? "" : "s"})`).join("; ")}.`
    : " Nothing sits directly under it.";
  return `${hit.kind} ${hit.name} is led by ${hit.head}. The roll-up is ${hit.people} people and ${hit.openLeave} open leave, ${cover}.${childLine}`;
}
