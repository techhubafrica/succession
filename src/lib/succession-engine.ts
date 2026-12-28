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
    people: snapshot.people.filter((p) => p.status !== "separated" && p.title.toLowerCase() === title.toLowerCase()),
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

function tokenizeTerms(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !["and", "the", "for", "with", "head", "lead", "senior", "junior", "officer", "manager"].includes(w));
}

/**
 * Matches a candidate's recorded skills, approved competencies, and credentials against a role's requirements & title,
 * enabling cross-department AI successor discovery based on real competency fit.
 */
export function matchCompetenciesForRole(
  snapshot: Snapshot,
  role: CriticalRole,
  person: Person,
): { matched: string[]; total: number; score: number } {
  const reqs = role.requirements ?? [];
  const personSkills = (person.skills ?? []).map((s) => s.toLowerCase().trim()).filter(Boolean);
  const personRatings = (snapshot.competencyRatings ?? []).filter(
    (r) => r.personId === person.id && (r.level === "intermediate" || r.level === "advanced" || r.level === "expert"),
  );
  const matched: string[] = [];

  if (reqs.length > 0) {
    for (const req of reqs) {
      const reqLabelLower = req.label.toLowerCase();
      const reqTokens = tokenizeTerms(req.label);
      const hasRating = personRatings.some(
        (r) => r.key === req.key || r.key.toLowerCase() === req.key.toLowerCase(),
      );
      const hasCredential =
        req.kind === "qualification" &&
        person.credentials.some((c) => c.key === req.key && (c.status === "valid" || c.status === "expiring"));
      const hasSkill = personSkills.some(
        (skill) =>
          skill.includes(reqLabelLower) ||
          reqLabelLower.includes(skill) ||
          reqTokens.some((tok) => skill.includes(tok)),
      );
      if (hasRating || hasCredential || hasSkill) {
        matched.push(req.label);
      }
    }
    const pct = Math.round((matched.length / reqs.length) * 100);
    return { matched, total: reqs.length, score: pct };
  }

  // Fallback when role has no explicit requirements yet: compare skills against role title/description
  const roleTokens = tokenizeTerms(`${role.title} ${role.description ?? ""}`);
  for (const rawSkill of person.skills ?? []) {
    const low = rawSkill.toLowerCase();
    if (roleTokens.some((tok) => low.includes(tok) || tok.includes(low))) {
      matched.push(rawSkill);
    }
  }
  const score = matched.length > 0 ? Math.min(95, 50 + matched.length * 15) : 0;
  return { matched, total: Math.max(matched.length, 1), score };
}

export function matchSuccessor(snapshot: Snapshot, role: CriticalRole) {
  return snapshot.people
    .filter((person) => person.id !== role.holderId && person.status === "active")
    .map((person) => {
      const box = snapshot.nineBox.find((row) => row.personId === person.id);
      const unitName = snapshot.units.find((u) => u.id === person.unitId)?.name ?? "Other department";
      const isCrossDept = person.unitId !== role.unitId;
      let score = 18;
      const reasons: string[] = [];

      // Competency & skill alignment across ALL departments
      const compMatch = matchCompetenciesForRole(snapshot, role, person);
      if (compMatch.matched.length > 0) {
        score += Math.min(28, 10 + Math.round(compMatch.score * 0.2));
        reasons.push(
          `${isCrossDept ? `Cross-department competency match (${unitName})` : "Competency match"}: ${compMatch.matched.slice(0, 3).join(", ")}.`,
        );
      }

      if (box?.performance === "high") { score += 20; reasons.push("High performance on the 9-box."); }
      else if (box?.performance === "medium") { score += 10; reasons.push("Solid performance."); }
      if (box?.potential === "high") { score += 15; reasons.push("High potential."); }
      const line = ancestorsOf(snapshot, person.unitId);
      if (person.unitId === role.unitId) {
        score += 10;
        reasons.push("Sits in the same unit as the strategic role.");
      } else if (line.includes(role.unitId)) {
        score += 8;
        reasons.push("Inside this strategic role's reporting tree.");
      } else {
        const personRegion = placeOf(snapshot, person.unitId, "region");
        const roleRegion = placeOf(snapshot, role.unitId, "region");
        if (personRegion && roleRegion && personRegion.id === roleRegion.id) {
          score += 6;
          reasons.push(`Cross-department candidate from ${unitName} (same region).`);
        } else {
          reasons.push(`Cross-department candidate from ${unitName} eligible via competencies.`);
        }
      }
      if (person.supervisorId && person.supervisorId === role.holderId) {
        score += 6;
        reasons.push("Reports directly to the current holder.");
      }
      const gaps = credentialGaps(person);
      if (gaps.some((gap) => gap.status === "expired" || gap.status === "missing")) {
        score -= 26;
        reasons.push(`Blocked by ${gaps.map((gap) => gap.label).join(", ")}.`);
      } else if (person.credentials.length) {
        score += 10;
        reasons.push("Credentials are current.");
      }
      const kudos = snapshot.kudos.filter((row) => row.toId === person.id).reduce((sum, row) => sum + row.points, 0);
      if (kudos >= 100) { score += 8; reasons.push(`${kudos} recognition points.`); }
      const personTasks = (snapshot.tasks ?? []).filter((task) => task.assigneePersonId === person.id);
      const completedTasks = personTasks.filter((task) => task.status === "completed");
      if (completedTasks.length > 0) {
        const rate = Math.round((completedTasks.length / personTasks.length) * 100);
        const onTimeCount = completedTasks.filter((t) => t.onTime !== false).length;
        const onTimePct = Math.round((onTimeCount / completedTasks.length) * 100);
        score += Math.min(18, Math.round((rate / 100) * 12 + (onTimePct / 100) * 6));
        reasons.push(`Completed ${completedTasks.length}/${personTasks.length} assigned tasks (${onTimePct}% on time).`);
      }
      const hasKpis = (snapshot.kpis ?? []).some((k) => k.personId === person.id);
      const hasAppraisals = (snapshot.appraisals ?? []).some((a) => a.personId === person.id);
      const hasActivity = Boolean(box || completedTasks.length > 0 || hasKpis || hasAppraisals || kudos > 0 || compMatch.matched.length > 0);
      if (!hasActivity) {
        score = Math.min(score, 32);
        reasons.push("Awaiting recorded platform activity (tasks, KPIs, skills, or assessments).");
      }
      const mobility = person.mobility?.toLowerCase() ?? "";
      const roleUnitName = snapshot.units.find((unit) => unit.id === role.unitId)?.name.toLowerCase() ?? "";
      if (mobility && roleUnitName && mobility.split(/[^a-z]+/).some((word) => word.length > 3 && roleUnitName.includes(word))) {
        score += 6;
        reasons.push(`Mobility note matches ${snapshot.units.find((unit) => unit.id === role.unitId)?.name}.`);
      }
      return { person, score: Math.max(0, Math.min(98, score)), reasons, crossDepartment: isCrossDept, matchedCompetencies: compMatch.matched };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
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

export type CandidateFactor = {
  label: string;
  score: number;
  detail: string;
  tone: "strong" | "good" | "watch" | "risk";
};

export type SuccessionCandidateEvaluation = {
  person: Person;
  unitName: string;
  crossDepartment: boolean;
  matchedCompetencies: string[];
  onSlate: boolean;
  provisional: boolean;
  aiMatchScore: number;
  assessmentFit: number | null;
  readiness: ReadinessClass;
  appraisalScore: number | null;
  kpiAttainment: number | null;
  kudosPoints: number;
  feedbackScore: number | null;
  tasksAssigned: number;
  tasksCompleted: number;
  taskCompletionRate: number | null;
  taskOnTimeRate: number | null;
  hasRealActivity: boolean;
  activityCount: number;
  credentialBlocker: boolean;
  personalVerified: boolean;
  compositeScore: number;
  selectionProbability: number;
  factors: CandidateFactor[];
  summary: string;
};

export type SelectorMode = "fair_random" | "ai_weighted" | "top_consensus";

export type CandidateCriteriaFilter = {
  minCompositeScore?: number;
  minPerformanceScore?: number;
  readinessFilter?: "all" | "ready_now" | "ready_soon";
  cleanCredentialsOnly?: boolean;
  slateOnly?: boolean;
};

export type RandomSelectorResult = {
  winner: SuccessionCandidateEvaluation;
  runnersUp: SuccessionCandidateEvaluation[];
  mode: SelectorMode;
  poolSize: number;
  rationale: string;
  decidedAt: string;
};

function secureRandomUnit(): number {
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

export function filterCandidatesByCriteria(
  candidates: SuccessionCandidateEvaluation[],
  criteria: CandidateCriteriaFilter,
): SuccessionCandidateEvaluation[] {
  return candidates.filter((cand) => {
    if (criteria.slateOnly && !cand.onSlate) return false;
    if (criteria.cleanCredentialsOnly && cand.credentialBlocker) return false;
    if (criteria.minCompositeScore && cand.compositeScore < criteria.minCompositeScore) return false;
    if (criteria.minPerformanceScore && criteria.minPerformanceScore > 0) {
      const perf = Math.max(cand.appraisalScore ?? 0, cand.kpiAttainment ?? 0);
      if (perf < criteria.minPerformanceScore) return false;
    }
    if (criteria.readinessFilter === "ready_now" && cand.readiness !== "ready_now") return false;
    if (
      criteria.readinessFilter === "ready_soon" &&
      cand.readiness !== "ready_now" &&
      cand.readiness !== "ready_1_2"
    ) {
      return false;
    }
    return true;
  });
}

function computeWeightedProbabilities(items: { compositeScore: number; credentialBlocker: boolean }[]): number[] {
  if (items.length === 0) return [];
  if (items.length === 1) return [100];
  // Temperature-calibrated softmax: strongly favors top AI + personal-check candidates
  // while giving closely matched contenders a fair weighted draw.
  const temperature = 5.5;
  const maxScore = Math.max(...items.map((item) => item.compositeScore));
  const weights = items.map((item) => {
    const base = Math.exp((item.compositeScore - maxScore) / temperature);
    return item.credentialBlocker ? base * 0.2 : base;
  });
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  return weights.map((w) => Math.round((w / total) * 1000) / 10);
}

/**
 * Evaluates eligible candidates for a given position using AI assistant heuristics,
 * approved competency assessments, appraisals, KPIs, credentials, recognition,
 * 360 feedback, and the reviewer's personal check verification.
 */
export function evaluateSuccessionCandidates(
  snapshot: Snapshot,
  role: CriticalRole,
  options?: {
    verifiedIds?: string[];
    excludedIds?: string[];
    scopedPeopleIds?: string[];
    maxCandidates?: number;
  },
): SuccessionCandidateEvaluation[] {
  const verifiedSet = new Set(options?.verifiedIds ?? []);
  const excludedSet = new Set(options?.excludedIds ?? []);
  const scopedSet = options?.scopedPeopleIds ? new Set(options.scopedPeopleIds) : null;
  const maxCandidates = options?.maxCandidates ?? 10;

  const eligiblePeople = snapshot.people.filter((person) => {
    if (person.id === role.holderId) return false;
    if (person.status !== "active") return false;
    if (scopedSet && !scopedSet.has(person.id)) return false;
    return true;
  });

  const roleUnitName = snapshot.units.find((u) => u.id === role.unitId)?.name ?? "";
  const roleRegion = placeOf(snapshot, role.unitId, "region");

  const scored: SuccessionCandidateEvaluation[] = eligiblePeople.map((person) => {
    const unitName = snapshot.units.find((u) => u.id === person.unitId)?.name ?? "Organisation";
    const crossDepartment = person.unitId !== role.unitId;
    const compMatch = matchCompetenciesForRole(snapshot, role, person);
    const slateEntry = role.successors.find((s) => s.personId === person.id);
    const onSlate = Boolean(slateEntry);
    const provisional = Boolean(slateEntry?.provisional);
    const personalVerified = verifiedSet.has(person.id);
    const factors: CandidateFactor[] = [];

    // 1. Organisational, cross-department & competency match signals
    const box = snapshot.nineBox.find((row) => row.personId === person.id);
    let aiMatch = 22;
    const matchNotes: string[] = [];
    if (compMatch.matched.length > 0) {
      aiMatch += Math.min(26, 8 + Math.round(compMatch.score * 0.2));
      matchNotes.push(
        `${crossDepartment ? "Cross-dept competencies" : "Matching competencies"}: ${compMatch.matched.slice(0, 3).join(", ")}`,
      );
    }
    if (box?.performance === "high") {
      aiMatch += 20;
      matchNotes.push("High 9-box performance");
    } else if (box?.performance === "medium") {
      aiMatch += 10;
      matchNotes.push("Solid 9-box performance");
    }
    if (box?.potential === "high") {
      aiMatch += 14;
      matchNotes.push("High leadership potential");
    } else if (box?.potential === "medium") {
      aiMatch += 7;
    } else if (person.potential >= 3) {
      aiMatch += 10;
      matchNotes.push(`Potential rated ${person.potential}/3`);
    }

    const line = ancestorsOf(snapshot, person.unitId);
    if (person.unitId === role.unitId) {
      aiMatch += 10;
      matchNotes.push(`Same unit (${unitName})`);
    } else if (line.includes(role.unitId)) {
      aiMatch += 8;
      matchNotes.push("Inside the position's reporting tree");
    } else {
      const personRegion = placeOf(snapshot, person.unitId, "region");
      if (personRegion && roleRegion && personRegion.id === roleRegion.id) {
        aiMatch += 6;
        matchNotes.push(`Cross-department from ${unitName} (same region)`);
      } else {
        matchNotes.push(`Cross-department from ${unitName}`);
      }
    }
    if (person.supervisorId && person.supervisorId === role.holderId) {
      aiMatch += 6;
      matchNotes.push("Reports directly to current holder");
    }
    const mobility = person.mobility?.toLowerCase() ?? "";
    if (mobility && roleUnitName && mobility.split(/[^a-z]+/).some((w) => w.length > 3 && roleUnitName.toLowerCase().includes(w))) {
      aiMatch += 6;
      matchNotes.push(`Mobility aligned with ${roleUnitName}`);
    }
    const aiMatchScore = Math.max(10, Math.min(98, aiMatch));
    factors.push({
      label: crossDepartment ? "Cross-Dept Competency & Role Match" : "AI Role & Competency Match",
      score: aiMatchScore,
      detail: matchNotes.length ? matchNotes.join(" · ") : "Active employee in scope",
      tone: aiMatchScore >= 75 ? "strong" : aiMatchScore >= 52 ? "good" : "watch",
    });

    // 2. Competency assessment & readiness
    const assessment = assessSuccessor(role, person, snapshot.competencyRatings ?? []);
    const hasProfile = (role.requirements ?? []).length > 0;
    const assessmentFit = hasProfile && assessment.complete ? assessment.fit : null;
    const readiness: ReadinessClass =
      assessment.complete
        ? assessment.readiness
        : slateEntry && !slateEntry.provisional
          ? slateEntry.readiness
          : "not_assessed";

    if (assessmentFit !== null) {
      factors.push({
        label: "Competency Fit & Readiness",
        score: assessmentFit,
        detail: `${assessmentFit}% fit · ${readiness.replaceAll("_", " ")} (${assessment.reason})`,
        tone: readiness === "ready_now" ? "strong" : readiness === "ready_1_2" ? "good" : "watch",
      });
    } else if (onSlate) {
      factors.push({
        label: "Succession Slate Status",
        score: provisional ? 60 : 76,
        detail: provisional ? "Already nominated — awaiting formal competency approval" : `Confirmed on slate (${readiness.replaceAll("_", " ")})`,
        tone: provisional ? "watch" : "good",
      });
    }

    // 3. Credentials & qualifications check
    const gaps = credentialGaps(person);
    const credentialBlocker = gaps.some((g) => g.status === "expired" || g.status === "missing");
    if (credentialBlocker) {
      factors.push({
        label: "Credentials Compliance",
        score: 20,
        detail: `Attention needed: ${gaps.map((g) => `${g.label} (${g.status})`).join(", ")}`,
        tone: "risk",
      });
    } else if (person.credentials.length > 0) {
      factors.push({
        label: "Credentials Compliance",
        score: 94,
        detail: `All ${person.credentials.length} qualification(s) current`,
        tone: "strong",
      });
    }

    // 4. Performance appraisals & KPI attainment
    const appraisalNumeric = (a: Snapshot["appraisals"][number]) =>
      a.finalScore ?? a.reviewerScore ?? a.managerScore ?? a.selfScore;
    const personAppraisals = (snapshot.appraisals ?? []).filter(
      (a) => a.personId === person.id && typeof appraisalNumeric(a) === "number",
    );
    const latestAppraisal = personAppraisals[0];
    const latestScoreVal = latestAppraisal ? appraisalNumeric(latestAppraisal) : undefined;
    const appraisalScore =
      typeof latestScoreVal === "number"
        ? Math.round(latestScoreVal <= 5 ? (latestScoreVal / 5) * 100 : latestScoreVal)
        : null;

    const personKpis = (snapshot.kpis ?? []).filter((k) => k.personId === person.id && k.target > 0);
    const kpiAttainment = personKpis.length
      ? Math.round(
          personKpis.reduce((sum, k) => {
            const ratio = k.direction === "LOWER_IS_BETTER"
              ? k.actual <= 0 ? 1 : Math.min(1.15, k.target / k.actual)
              : Math.min(1.15, k.actual / k.target);
            return sum + ratio * 100;
          }, 0) / personKpis.length,
        )
      : null;

    if (appraisalScore !== null || kpiAttainment !== null) {
      const perfBlend =
        appraisalScore !== null && kpiAttainment !== null
          ? Math.round(appraisalScore * 0.55 + kpiAttainment * 0.45)
          : (appraisalScore ?? kpiAttainment ?? 70);
      factors.push({
        label: "Performance & KPIs",
        score: Math.min(100, perfBlend),
        detail: [
          appraisalScore !== null ? `Appraisal ${appraisalScore}%` : null,
          kpiAttainment !== null ? `KPIs ${kpiAttainment}%` : null,
        ].filter(Boolean).join(" · "),
        tone: perfBlend >= 82 ? "strong" : perfBlend >= 65 ? "good" : "watch",
      });
    }

    // 5. Assigned task execution & delivery (live platform activity)
    const personTasks = (snapshot.tasks ?? []).filter((t) => t.assigneePersonId === person.id);
    const tasksAssigned = personTasks.length;
    const completedTasksList = personTasks.filter((t) => t.status === "completed");
    const tasksCompleted = completedTasksList.length;
    const tasksOnTime = completedTasksList.filter((t) => t.onTime !== false).length;
    const taskCompletionRate = tasksAssigned > 0 ? Math.round((tasksCompleted / tasksAssigned) * 100) : null;
    const taskOnTimeRate = tasksCompleted > 0 ? Math.round((tasksOnTime / tasksCompleted) * 100) : null;
    const highImpactCompleted = completedTasksList.filter(
      (t) => t.category === "leadership" || t.priority === "high" || t.priority === "critical",
    ).length;
    let taskExecutionScore: number | null = null;
    if (tasksAssigned > 0) {
      const ratePart = (taskCompletionRate ?? 0) * 0.62;
      const timingPart = tasksCompleted > 0 ? (taskOnTimeRate ?? 100) * 0.28 : 10;
      const impactBonus = Math.min(10, highImpactCompleted * 4);
      taskExecutionScore = Math.max(15, Math.min(100, Math.round(ratePart + timingPart + impactBonus)));
      factors.push({
        label: "Task Execution & Delivery",
        score: taskExecutionScore,
        detail:
          tasksCompleted > 0
            ? `${tasksCompleted}/${tasksAssigned} task${tasksAssigned === 1 ? "" : "s"} completed (${taskCompletionRate}% · ${taskOnTimeRate}% on time${highImpactCompleted > 0 ? ` · ${highImpactCompleted} high-impact` : ""})`
            : `${tasksAssigned} task${tasksAssigned === 1 ? "" : "s"} assigned — none completed yet`,
        tone: taskExecutionScore >= 80 ? "strong" : taskExecutionScore >= 55 ? "good" : "watch",
      });
    }

    // 6. Recognition & 360 feedback
    const kudosPoints = (snapshot.kudos ?? []).filter((k) => k.toId === person.id).reduce((sum, k) => sum + k.points, 0);
    const fbRows = (snapshot.feedback360 ?? []).filter((f) => f.subjectId === person.id);
    const feedbackScore = fbRows.length
      ? Math.round((fbRows.reduce((sum, f) => sum + f.score, 0) / fbRows.length / 5) * 100)
      : null;
    if (kudosPoints >= 50 || feedbackScore !== null) {
      const socialScore = Math.min(100, Math.round((feedbackScore ?? 72) * 0.6 + Math.min(100, 45 + kudosPoints * 0.35) * 0.4));
      factors.push({
        label: "Peer & 360 Endorsement",
        score: socialScore,
        detail: [
          kudosPoints > 0 ? `${kudosPoints} recognition pts` : null,
          feedbackScore !== null ? `360° score ${feedbackScore}%` : null,
        ].filter(Boolean).join(" · "),
        tone: socialScore >= 80 ? "strong" : "good",
      });
    }

    // Real activity check: only employees with actual recorded platform usage generate full readiness scores
    const approvedRatingsCount = (snapshot.competencyRatings ?? []).filter(
      (r) => r.personId === person.id && r.status === "approved",
    ).length;
    const personAssessmentsCount = (snapshot.assessments ?? []).filter((a) => a.personId === person.id).length;
    const activeDevPlansCount = (snapshot.developmentPlans ?? []).filter(
      (d) => d.personId === person.id && d.progress > 0,
    ).length;
    const activityCount =
      personKpis.length +
      personAppraisals.length +
      approvedRatingsCount +
      tasksCompleted +
      personAssessmentsCount +
      fbRows.length +
      activeDevPlansCount +
      (kudosPoints > 0 ? 1 : 0) +
      (box ? 1 : 0);
    const hasRealActivity = activityCount > 0;

    if (!hasRealActivity) {
      factors.push({
        label: "Platform Activity Evidence",
        score: 0,
        detail: "No completed tasks, KPIs, appraisals, or assessments yet — assign work to generate live readiness data",
        tone: "watch",
      });
    }

    // 7. Personal manager check
    if (personalVerified) {
      factors.push({
        label: "Personal Check Verified",
        score: 100,
        detail: "Confirmed by the responsible reviewer after personal verification",
        tone: "strong",
      });
    }

    // Composite weighted score (0-100) driven strictly by real data
    let weightedSum = aiMatchScore * 0.36;
    let totalWeight = 0.36;

    if (assessmentFit !== null) {
      weightedSum += assessmentFit * 0.28;
      totalWeight += 0.28;
    } else if (readiness !== "not_assessed") {
      const readinessBaseline = readiness === "ready_now" ? 90 : readiness === "ready_1_2" ? 74 : 56;
      weightedSum += readinessBaseline * 0.14;
      totalWeight += 0.14;
    }

    if (taskExecutionScore !== null) {
      weightedSum += taskExecutionScore * 0.22;
      totalWeight += 0.22;
    }

    if (appraisalScore !== null) {
      weightedSum += Math.min(100, appraisalScore) * 0.14;
      totalWeight += 0.14;
    }
    if (kpiAttainment !== null) {
      weightedSum += Math.min(100, kpiAttainment) * 0.10;
      totalWeight += 0.10;
    }
    if (feedbackScore !== null) {
      weightedSum += Math.min(100, feedbackScore) * 0.08;
      totalWeight += 0.08;
    }

    let composite = totalWeight > 0 ? weightedSum / totalWeight : aiMatchScore;
    if (readiness === "ready_now") composite += 9;
    else if (readiness === "ready_1_2") composite += 4;
    if (onSlate && !provisional) composite += 4;
    else if (onSlate) composite += 2;
    if (kudosPoints >= 100) composite += 3;
    if (tasksCompleted > 0 && taskCompletionRate !== null && taskCompletionRate >= 80) composite += 4;
    if (person.credentials.length > 0 && !credentialBlocker) composite += 4;
    if (credentialBlocker) composite -= 22;
    if (personalVerified) composite += 8;

    // Never inflate candidates who have zero recorded platform activity
    if (!hasRealActivity && !personalVerified) {
      composite = Math.min(composite, 34);
    }

    const compositeScore = Math.max(5, Math.min(99, Math.round(composite)));
    const topHighlights = factors
      .filter((f) => f.tone === "strong" || f.tone === "good")
      .slice(0, 2)
      .map((f) => f.detail);

    return {
      person,
      unitName,
      crossDepartment,
      matchedCompetencies: compMatch.matched,
      onSlate,
      provisional,
      aiMatchScore,
      assessmentFit,
      readiness,
      appraisalScore,
      kpiAttainment,
      kudosPoints,
      feedbackScore,
      tasksAssigned,
      tasksCompleted,
      taskCompletionRate,
      taskOnTimeRate,
      hasRealActivity,
      activityCount,
      credentialBlocker,
      personalVerified,
      compositeScore,
      selectionProbability: 0,
      factors,
      summary: hasRealActivity
        ? topHighlights.join(" · ") || "Active employee with recorded performance evidence"
        : "Awaiting real platform activity (assign tasks, KPIs, or assessments)",
    };
  });

  // Sort by composite score descending; keep all existing slate members + top AI suggestions up to maxCandidates
  scored.sort((a, b) => b.compositeScore - a.compositeScore);
  const slateItems = scored.filter((item) => item.onSlate);
  const otherItems = scored.filter((item) => !item.onSlate);
  const combined = [...slateItems, ...otherItems].slice(0, Math.max(maxCandidates, slateItems.length));
  combined.sort((a, b) => b.compositeScore - a.compositeScore);

  // Assign live draw probabilities across non-excluded candidates
  const activePool = combined.filter((item) => !excludedSet.has(item.person.id));
  const probs = computeWeightedProbabilities(activePool);
  const probMap = new Map(activePool.map((item, idx) => [item.person.id, probs[idx] ?? 0]));

  return combined.map((item) => ({
    ...item,
    selectionProbability: probMap.get(item.person.id) ?? 0,
  }));
}

/**
 * Runs the Succession Random Selector Engine over vetted or board-shortlisted candidates.
 * Supports:
 * - "fair_random": Equal-chance (1/N) impartial board tie-breaker using cryptographic randomness.
 * - "ai_weighted": Cryptographic random draw weighted by AI match, performance, readiness & personal checks.
 * - "top_consensus": Deterministic #1 pick from AI + performance analysis.
 */
export function runRandomSuccessionSelector(
  candidates: SuccessionCandidateEvaluation[],
  options?: {
    mode?: SelectorMode;
    rng?: () => number;
    personalNote?: string;
    poolDescription?: string;
  },
): RandomSelectorResult | null {
  if (!candidates.length) return null;
  const mode: SelectorMode = options?.mode ?? "ai_weighted";
  const sorted = [...candidates].sort((a, b) => b.compositeScore - a.compositeScore);
  const equalPct = Math.round((100 / sorted.length) * 10) / 10;
  const probs =
    mode === "fair_random"
      ? sorted.map(() => equalPct)
      : computeWeightedProbabilities(sorted);
  const enriched = sorted.map((item, idx) => ({ ...item, selectionProbability: probs[idx] ?? 0 }));
  const rng = options?.rng ?? secureRandomUnit;

  let winner = enriched[0];
  if (mode === "fair_random" && enriched.length > 1) {
    const idx = Math.min(enriched.length - 1, Math.floor(Math.min(0.999999, Math.max(0, rng())) * enriched.length));
    winner = enriched[idx];
  } else if (mode === "ai_weighted" && enriched.length > 1) {
    const roll = Math.min(0.999999, Math.max(0, rng())) * 100;
    let cumulative = 0;
    for (const item of enriched) {
      cumulative += item.selectionProbability;
      if (roll <= cumulative) {
        winner = item;
        break;
      }
    }
  }

  const runnersUp = enriched.filter((item) => item.person.id !== winner.person.id).slice(0, 3);
  const modeText =
    mode === "fair_random"
      ? "Board Fair Tie-Breaker random draw (equal 1/N chance)"
      : mode === "ai_weighted"
        ? "AI-Weighted random draw"
        : "Top-Consensus AI analysis selection";
  const poolLabel = options?.poolDescription?.trim()
    ? `${enriched.length} candidate${enriched.length === 1 ? "" : "s"} (${options.poolDescription.trim()})`
    : `${enriched.length} vetted candidate${enriched.length === 1 ? "" : "s"}`;
  const reasonParts = [
    `Selected via ${modeText} from ${poolLabel} (composite score ${winner.compositeScore}/100, ${winner.selectionProbability.toFixed(1)}% draw chance).`,
    winner.summary ? `Key strengths: ${winner.summary}.` : "",
    winner.personalVerified ? "Backed by personal verification check." : "",
    options?.personalNote?.trim() ? `Board / reviewer note: ${options.personalNote.trim()}` : "",
  ].filter(Boolean);

  return {
    winner,
    runnersUp,
    mode,
    poolSize: enriched.length,
    rationale: reasonParts.join(" "),
    decidedAt: new Date().toISOString(),
  };
}

/**
 * Builds tailored default competency requirements when an admin designates a new position for succession.
 */
export function buildDefaultRequirementsForPosition(title: string): PositionRequirement[] {
  const lower = title.toLowerCase();
  const base: PositionRequirement[] = [
    { key: "strategic-leadership", label: "Strategic Leadership & Decision Making", kind: "competency", required: "advanced", weight: 25 },
    { key: "operational-continuity", label: "Operational Continuity & Execution", kind: "competency", required: "advanced", weight: 25 },
    { key: "people-governance", label: "People Management & Governance", kind: "competency", required: "intermediate", weight: 20 },
  ];

  if (lower.includes("finance") || lower.includes("cfo") || lower.includes("audit") || lower.includes("account") || lower.includes("treasury")) {
    base.push({ key: "financial-controls", label: "Financial Controls & Regulatory Reporting", kind: "competency", required: "advanced", weight: 30 });
  } else if (lower.includes("tech") || lower.includes("it ") || lower.includes("cto") || lower.includes("engineer") || lower.includes("cyber") || lower.includes("data")) {
    base.push({ key: "systems-architecture", label: "Systems Reliability & Information Security", kind: "competency", required: "advanced", weight: 30 });
  } else if (lower.includes("hr") || lower.includes("human") || lower.includes("people") || lower.includes("talent")) {
    base.push({ key: "talent-policy", label: "Workforce Planning & Employment Governance", kind: "competency", required: "advanced", weight: 30 });
  } else if (lower.includes("medical") || lower.includes("nurse") || lower.includes("clinical") || lower.includes("doctor") || lower.includes("health")) {
    base.push({ key: "clinical-safety", label: "Clinical Quality & Patient Safety Governance", kind: "competency", required: "advanced", weight: 30 });
  } else if (lower.includes("risk") || lower.includes("compliance") || lower.includes("legal")) {
    base.push({ key: "risk-compliance", label: "Enterprise Risk & Regulatory Compliance", kind: "competency", required: "advanced", weight: 30 });
  } else {
    base.push({ key: "stakeholder-delivery", label: "Stakeholder Alignment & Service Delivery", kind: "competency", required: "advanced", weight: 30 });
  }

  return base;
}
