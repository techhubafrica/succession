import type { CompetencyLevel, CompetencyRating, CriticalRole, Person, PositionRequirement, Snapshot } from "./types";

export type Readiness = CriticalRole["successors"][number]["readiness"];
export type ReadinessClass = Readiness | "not_assessed";

const WEIGHT: Record<Readiness, number> = { ready_now: 1, ready_1_2: 0.6, ready_3_5: 0.3, not_ready: 0 };

/** Nominations stay off the bench until an approved assessment records readiness. */
function confirmed(role: CriticalRole) {
  return role.successors.filter((successor) => !successor.provisional);
}

export function riskIndex(role: CriticalRole) {
  return role.impact * role.vacancy;
}

export function benchScore(role: CriticalRole) {
  return Math.round(confirmed(role).reduce((sum, s) => sum + WEIGHT[s.readiness], 0) * 100) / 100;
}

export function hasReadyNow(role: CriticalRole) {
  return confirmed(role).some((s) => s.readiness === "ready_now");
}

export function isSinglePoint(role: CriticalRole) {
  return role.impact >= 4 && !hasReadyNow(role);
}

export function actingToday(role: CriticalRole, people: Person[]) {
  const ready = confirmed(role).find((s) => s.readiness === "ready_now");
  const person = people.find((p) => p.id === ready?.personId);
  return person ?? null;
}

export function credentialGaps(person: Person) {
  return person.credentials.filter((c) => c.status === "missing" || c.status === "expired" || c.status === "expiring");
}

export function successionHealth(roles: CriticalRole[]) {
  const critical = roles.filter((r) => r.impact >= 3);
  const covered = critical.filter(hasReadyNow).length;
  const coverage = critical.length ? Math.round((covered / critical.length) * 100) : 100;
  const bench = critical.length ? Math.round((critical.reduce((s, r) => s + benchScore(r), 0) / critical.length) * 100) / 100 : 0;
  const failures = roles.filter(isSinglePoint);
  const depth = critical.reduce((s, r) => s + r.successors.length, 0);
  const ratio = critical.length ? Math.round((depth / critical.length) * 100) / 100 : 0;
  const risk = critical.length ? Math.round(critical.reduce((s, r) => s + riskIndex(r), 0) / critical.length) : 0;
  return { coverage, bench, failures, ratio, risk, critical: critical.length };
}

export function pipeline(snapshot: Snapshot, ladder: string[]) {
  return ladder.map((title) => ({
    title,
    people: snapshot.people.filter((p) => p.title.toLowerCase() === title.toLowerCase()),
  }));
}

function ancestorsOf(snapshot: Snapshot, unitId: string) {
  const ids: string[] = [];
  const seen = new Set<string>();
  let current = snapshot.units.find((unit) => unit.id === unitId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    ids.push(current.id);
    current = current.parentId ? snapshot.units.find((unit) => unit.id === current?.parentId) : undefined;
  }
  return ids;
}

function placeOf(snapshot: Snapshot, unitId: string, kind: string) {
  return ancestorsOf(snapshot, unitId)
    .map((id) => snapshot.units.find((unit) => unit.id === id))
    .find((unit) => unit?.kind === kind);
}

export function matchSuccessor(snapshot: Snapshot, role: CriticalRole) {
  return snapshot.people
    .filter((person) => person.id !== role.holderId && person.status === "active")
    .map((person) => {
      const box = snapshot.nineBox.find((row) => row.personId === person.id);
      let score = 16;
      const reasons: string[] = [];
      if (box?.performance === "high") { score += 22; reasons.push("High performance on the 9-box."); }
      else if (box?.performance === "medium") { score += 10; reasons.push("Solid performance."); }
      if (box?.potential === "high") { score += 16; reasons.push("High potential."); }
      const line = ancestorsOf(snapshot, person.unitId);
      if (person.unitId === role.unitId) {
        score += 18;
        reasons.push("Sits in the same unit as the chair.");
      } else if (line.includes(role.unitId)) {
        score += 12;
        reasons.push("Already inside this chair’s tree.");
      } else {
        const personRegion = placeOf(snapshot, person.unitId, "region");
        const roleRegion = placeOf(snapshot, role.unitId, "region");
        if (personRegion && roleRegion && personRegion.id === roleRegion.id) {
          score += 8;
          reasons.push("Same region, so the handover stays local.");
        } else {
          score -= 8;
          reasons.push("They sit outside this region.");
        }
      }
      if (person.supervisorId && person.supervisorId === role.holderId) {
        score += 8;
        reasons.push("Already reports to the person in the chair.");
      }
      const gaps = credentialGaps(person);
      if (gaps.some((gap) => gap.status === "expired" || gap.status === "missing")) {
        score -= 30;
        reasons.push(`Blocked by ${gaps.map((gap) => gap.label).join(", ")}.`);
      } else if (person.credentials.length) {
        score += 10;
        reasons.push("Credentials are current.");
      }
      const kudos = snapshot.kudos.filter((row) => row.toId === person.id).reduce((sum, row) => sum + row.points, 0);
      if (kudos >= 100) { score += 8; reasons.push(`${kudos} recognition points.`); }
      const mobility = person.mobility?.toLowerCase() ?? "";
      const unitName = snapshot.units.find((unit) => unit.id === role.unitId)?.name.toLowerCase() ?? "";
      if (mobility && unitName && mobility.split(/[^a-z]+/).some((word) => word.length > 3 && unitName.includes(word))) {
        score += 6;
        reasons.push(`Mobility note matches ${snapshot.units.find((unit) => unit.id === role.unitId)?.name}.`);
      }
      return { person, score: Math.max(0, Math.min(98, score)), reasons };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}

const LANE_RANK = { ready_now: 0, ready_1_2: 1, ready_3_5: 2 } as const;

/** Closest confirmed readiness on the slate. A nomination alone stays open. */
export function bestLane(role: CriticalRole): "ready_now" | "ready_1_2" | "ready_3_5" | "open" {
  const ranked = confirmed(role)
    .filter((row): row is typeof row & { readiness: keyof typeof LANE_RANK } => row.readiness !== "not_ready")
    .sort((a, b) => LANE_RANK[a.readiness] - LANE_RANK[b.readiness]);
  return ranked[0]?.readiness ?? "open";
}

export function readinessHorizon(roles: CriticalRole[]) {
  const critical = roles.filter((role) => role.impact >= 3);
  const lanes = { ready_now: 0, ready_1_2: 0, ready_3_5: 0, open: 0 };
  for (const role of critical) lanes[bestLane(role)] += 1;
  return { ...lanes, critical: critical.length };
}

/** Headquarters first, then every unit down to the chair. */
export function commandChain(snapshot: Snapshot, unitId: string) {
  return ancestorsOf(snapshot, unitId)
    .map((id) => snapshot.units.find((unit) => unit.id === id))
    .filter((unit): unit is NonNullable<typeof unit> => Boolean(unit))
    .reverse()
    .map((unit) => {
      const head = snapshot.people.find((person) => person.id === unit.headId);
      return {
        id: unit.id,
        name: unit.name,
        kind: unit.kind,
        head: head ? `${head.firstName} ${head.lastName}` : "No lead",
      };
    });
}

export const LEVEL_RANK: Record<CompetencyLevel, number> = {
  none: 0,
  basic: 1,
  intermediate: 2,
  advanced: 3,
  expert: 4,
};

export const LEVEL_LABEL: Record<CompetencyLevel, string> = {
  none: "None",
  basic: "Basic",
  intermediate: "Intermediate",
  advanced: "Advanced",
  expert: "Expert",
};

export type CompetencyRow = {
  key: string;
  label: string;
  kind: PositionRequirement["kind"];
  required: string;
  actual: string;
  shortfall: number;
  met: boolean;
};

export type SuccessorAssessment = {
  readiness: ReadinessClass;
  /** Supporting evidence. The classification comes from gap rules, not this number. */
  fit: number;
  rows: CompetencyRow[];
  gaps: CompetencyRow[];
  reason: string;
  complete: boolean;
};

function qualificationState(person: Person, requirement: PositionRequirement) {
  const credential = person.credentials.find((item) => item.key === requirement.key);
  if (!credential || credential.status === "missing") return { met: false, actual: credential ? "Missing" : "Not held", depth: 1 };
  if (credential.status === "expired") return { met: false, actual: "Expired", depth: 2 };
  if (credential.status === "expiring") return { met: true, actual: "Expiring", depth: 0 };
  return { met: true, actual: "Held", depth: 0 };
}

/**
 * Readiness is the approved gap rule:
 * - Ready now: every competency meets the required level and required qualifications are held.
 * - 1–2 years: no gap larger than one level.
 * - 3–5 years: any competency two or more levels short, or an expired required qualification.
 * The fit percentage only explains the picture. It does not choose the class.
 */
export function assessSuccessor(
  role: CriticalRole,
  person: Person,
  ratings: CompetencyRating[],
  options?: { includeDrafts?: boolean },
): SuccessorAssessment {
  const requirements = role.requirements ?? [];
  if (!requirements.length) {
    return {
      readiness: "not_assessed",
      fit: 0,
      rows: [],
      gaps: [],
      reason: "This position has no approved competency profile yet.",
      complete: false,
    };
  }
  const mine = ratings.filter((rating) => {
    if (rating.personId !== person.id || rating.roleId !== role.id) return false;
    return rating.status === "approved" || (options?.includeDrafts && rating.status === "draft");
  });
  let earned = 0;
  let possible = 0;
  let maxShort = 0;
  const rows: CompetencyRow[] = [];
  let competenciesRated = 0;
  let competenciesNeeded = 0;

  for (const requirement of requirements) {
    possible += requirement.weight;
    if (requirement.kind === "qualification") {
      const state = qualificationState(person, requirement);
      const ratio = state.met ? (state.actual === "Expiring" ? 0.85 : 0.92) : 0;
      earned += ratio * requirement.weight;
      if (!state.met) maxShort = Math.max(maxShort, state.depth);
      rows.push({
        key: requirement.key,
        label: requirement.label,
        kind: "qualification",
        required: "Required",
        actual: state.actual,
        shortfall: state.met ? 0 : state.depth,
        met: state.met,
      });
      continue;
    }
    competenciesNeeded += 1;
    const need = requirement.required === "required" ? "advanced" : requirement.required;
    const rating = mine.find((item) => item.key === requirement.key);
    const actual = rating?.level ?? "none";
    if (rating) competenciesRated += 1;
    const shortfall = Math.max(0, LEVEL_RANK[need] - LEVEL_RANK[actual]);
    const ratio = LEVEL_RANK[need] === 0 ? 1 : LEVEL_RANK[actual] >= LEVEL_RANK[need] ? (LEVEL_RANK[actual] > LEVEL_RANK[need] ? 1 : 0.92) : LEVEL_RANK[actual] / LEVEL_RANK[need];
    earned += ratio * requirement.weight;
    if (shortfall > 0) maxShort = Math.max(maxShort, shortfall);
    rows.push({
      key: requirement.key,
      label: requirement.label,
      kind: "competency",
      required: LEVEL_LABEL[need],
      actual: rating ? LEVEL_LABEL[actual] : "Not rated",
      shortfall,
      met: shortfall === 0 && Boolean(rating),
    });
  }

  const complete = competenciesNeeded === 0 || competenciesRated === competenciesNeeded;
  const fit = possible ? Math.round((earned / possible) * 100) : 0;
  const gaps = rows.filter((row) => !row.met);
  let readiness: ReadinessClass = "not_assessed";
  if (complete) {
    if (maxShort >= 2) readiness = "ready_3_5";
    else if (maxShort === 1) readiness = "ready_1_2";
    else readiness = "ready_now";
  }
  const reason = !complete
    ? "Readiness stays unassigned until every competency on this position has an approved rating."
    : readiness === "ready_now"
      ? "Meets every approved requirement for this position."
      : readiness === "ready_1_2"
        ? `One level short on ${gaps.map((gap) => gap.label).join(", ")}.`
        : `Needs a longer path: ${gaps.map((gap) => `${gap.label} is ${gap.actual}, the position asks for ${gap.required}`).join("; ")}.`;
  return { readiness, fit, rows, gaps, reason, complete };
}
