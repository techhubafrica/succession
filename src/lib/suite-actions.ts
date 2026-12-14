"use server";

import { appendAudit, readStore, updateStore } from "./store";
import { checkDbHealth, type DbHealth } from "./db";
import { getSession } from "./session";
import { can } from "./permissions";
import { canApprovePlan, canEditSuite, canReviewPlan, defaultNoticePref, redactForPlatform } from "./suite";
import { TODAY } from "./scope";
import type { CompetencyItem, CriticalRole, NoticePref, OrgHat, OrgSettings, PlatformAccount, Snapshot, TrainingCourse } from "./types";

async function gate() {
  const session = await getSession();
  if (!session) throw new Error("Sign in required.");
  return session;
}

function notice(snapshot: Snapshot, userId: string, title: string, body: string, href?: string) {
  snapshot.notices.unshift({
    id: `nt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    title,
    body,
    at: new Date().toISOString(),
    read: false,
    href,
  });
}

function platformActor(snapshot: Snapshot, userId: string) {
  const user = snapshot.users.find((row) => row.id === userId);
  if (!user || user.role !== "super_admin" || user.platformRole !== "super_admin") throw new Error("Only the super administrator can use the platform console.");
  return "super_admin";
}

export async function saveOrgMediaAction(input: { logoDataUrl?: string; coverDataUrl?: string }) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "org.manage") && session.role !== "institution_admin") throw new Error("Organisation settings are for the organisation administrator and HR.");
    function accept(value: string | undefined, label: string) {
      if (!value) return;
      if (!value.startsWith("data:image/") || value.includes("svg")) throw new Error(`${label} must be a PNG, JPEG, or WebP.`);
      if (value.length > 1_800_000) throw new Error(`${label} is too large. Use a smaller photo.`);
    }
    accept(input.logoDataUrl, "The logo");
    accept(input.coverDataUrl, "The cover photo");
    if (input.logoDataUrl) draft.tenant.brand.logoDataUrl = input.logoDataUrl;
    if (input.coverDataUrl) draft.tenant.brand.coverDataUrl = input.coverDataUrl;
    appendAudit(draft, { actor: session.displayName, action: "ORG_MEDIA_SAVED", entity: "tenant", after: draft.tenant.name });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveOrgSettingsAction(input: OrgSettings) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "org.manage") && session.role !== "institution_admin") throw new Error("Organisation settings are for the organisation administrator and HR.");
    draft.tenant.settings = {
      ...input,
      locations: input.locations.map((item) => item.trim()).filter(Boolean),
      approvalOwner: input.approvalOwner === "committee" ? "committee" : "executive",
      retentionYears: Math.min(25, Math.max(1, Number(input.retentionYears) || 7)),
    };
    draft.tenant.sectorLabel = input.industry || draft.tenant.sectorLabel;
    draft.tenant.country = input.locations[0] || draft.tenant.country;
    appendAudit(draft, { actor: session.displayName, action: "ORG_SETTINGS_SAVED", entity: "tenant", after: input.approvalOwner });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function addFamilyAction(name: string, description: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot change the structure.");
    const label = name.trim();
    if (label.length < 2) throw new Error("Name the job family.");
    draft.families.push({ id: `fam-${Date.now()}`, name: label, description: description.trim() });
    appendAudit(draft, { actor: session.displayName, action: "JOB_FAMILY_ADDED", entity: "family", after: label });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function addGradeAction(name: string, level: number, familyId: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot change grades.");
    if (!draft.families.some((family) => family.id === familyId)) throw new Error("Choose a job family.");
    draft.grades.push({ id: `grade-${Date.now()}`, name: name.trim() || `Level ${level}`, level: Math.min(20, Math.max(1, level)), familyId });
    appendAudit(draft, { actor: session.displayName, action: "JOB_GRADE_ADDED", entity: "grade", after: name });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function savePositionAction(input: {
  id?: string;
  title: string;
  unitId: string;
  description: string;
  responsibilities: string;
  criticality: NonNullable<CriticalRole["criticality"]>;
  impact: number;
  vacancy: number;
  retirementRisk: number;
  gradeId?: string;
  familyId?: string;
  replacement: string;
}) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "succession.edit")) throw new Error("You cannot edit positions.");
    const title = input.title.trim();
    if (title.length < 2) throw new Error("Name the position.");
    if (!draft.units.some((unit) => unit.id === input.unitId)) throw new Error("Choose a unit that exists.");
    const band = (value: number) => Math.min(5, Math.max(1, Math.round(value))) as 1 | 2 | 3 | 4 | 5;
    const existing = input.id ? draft.roles.find((role) => role.id === input.id) : undefined;
    if (existing) {
      existing.title = title;
      existing.unitId = input.unitId;
      existing.description = input.description.trim();
      existing.responsibilities = input.responsibilities.split("\n").map((line) => line.trim()).filter(Boolean);
      existing.criticality = input.criticality;
      existing.impact = band(input.impact);
      existing.vacancy = band(input.vacancy);
      existing.retirementRisk = band(input.retirementRisk);
      existing.gradeId = input.gradeId || existing.gradeId;
      existing.familyId = input.familyId || existing.familyId;
      existing.replacement = input.replacement.trim();
      existing.successionHistory = [...(existing.successionHistory ?? []), { at: new Date().toISOString().slice(0, 10), event: "Position requirements updated." }];
    } else {
      draft.roles.push({
        id: `cr-${Date.now()}`,
        title,
        unitId: input.unitId,
        impact: band(input.impact),
        vacancy: band(input.vacancy),
        description: input.description.trim(),
        responsibilities: input.responsibilities.split("\n").map((line) => line.trim()).filter(Boolean),
        criticality: input.criticality,
        retirementRisk: band(input.retirementRisk),
        gradeId: input.gradeId,
        familyId: input.familyId,
        replacement: input.replacement.trim(),
        requirements: [],
        successors: [],
        successionHistory: [{ at: new Date().toISOString().slice(0, 10), event: "Position established." }],
      });
    }
    appendAudit(draft, { actor: session.displayName, action: "POSITION_SAVED", entity: `role:${title}`, after: input.criticality });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function addCompetencyAction(input: { name: string; category: string; description: string }) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot edit the competency library.");
    const name = input.name.trim();
    if (name.length < 2) throw new Error("Name the competency.");
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `c-${Date.now()}`;
    const item: CompetencyItem = {
      id: `comp-${Date.now()}`,
      key,
      name,
      category: input.category.trim() || "Organisation",
      description: input.description.trim(),
      source: "organisation",
    };
    draft.competencies.push(item);
    appendAudit(draft, { actor: session.displayName, action: "COMPETENCY_ADDED", entity: item.id, after: name });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveCycleAction(input: { id?: string; name?: string; period?: string; objective?: string; positionIds?: string[]; status?: "draft" | "open" | "in_review" | "approved" | "archived"; comment?: string }) {
  const session = await gate();
  return updateStore((draft) => {
    if (input.id && input.status) {
      const cycle = draft.cycles.find((row) => row.id === input.id);
      if (!cycle) throw new Error("That plan is not on file.");
      const next = input.status;
      const allowed =
        (cycle.status === "draft" && next === "open" && canEditSuite(draft, session))
        || (cycle.status === "open" && next === "in_review" && canReviewPlan(draft, session))
        || (cycle.status === "in_review" && next === "open" && canReviewPlan(draft, session))
        || (cycle.status === "in_review" && next === "approved" && canApprovePlan(draft, session))
        || (cycle.status === "approved" && next === "archived" && canEditSuite(draft, session));
      if (!allowed) throw new Error("Your role cannot make that decision on this plan.");
      const previous = cycle.status;
      cycle.status = next;
      if (next === "approved") cycle.approvedOn = new Date().toISOString().slice(0, 10);
      appendAudit(draft, { actor: session.displayName, action: "SUCCESSION_PLAN_STATUS", entity: cycle.id, before: previous, after: `${next}${input.comment ? ` · ${input.comment}` : ""}` });
      const hr = draft.users.find((user) => user.role === "hr");
      if (hr) notice(draft, hr.id, "Succession plan updated", `${cycle.name} is now ${next.replaceAll("_", " ")}.`, "/app/succession");
      return;
    }
    if (!canEditSuite(draft, session)) throw new Error("You cannot open a planning cycle.");
    const name = input.name?.trim() ?? "";
    if (name.length < 2) throw new Error("Name the succession plan.");
    draft.cycles.unshift({
      id: `cyc-${Date.now()}`,
      name,
      period: input.period?.trim() || draft.tenant.settings?.planningPeriod || "FY2026",
      objective: input.objective?.trim() || "Identify and prepare successors. Do not appoint them here.",
      status: "draft",
      positionIds: (input.positionIds ?? []).filter((id) => draft.roles.some((role) => role.id === id)),
      openedOn: new Date().toISOString().slice(0, 10),
    });
    appendAudit(draft, { actor: session.displayName, action: "SUCCESSION_PLAN_OPENED", entity: "cycle", after: name });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function setReadinessAction(roleId: string, personId: string, band: "ready_now" | "ready_1_2" | "ready_3_5" | "not_ready", note: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canReviewPlan(draft, session) && !can(session.role, "succession.edit")) throw new Error("Readiness is recorded by HR or an authorised assessor.");
    if (session.role === "employee" || session.role === "auditor" || session.role === "super_admin") throw new Error("You cannot set readiness.");
    const role = draft.roles.find((item) => item.id === roleId);
    const person = draft.people.find((item) => item.id === personId);
    if (!role || !person) throw new Error("Choose a position and a person already in the organisation.");
    const row = role.successors.find((item) => item.personId === personId);
    if (!row) throw new Error("Nominate the person before setting readiness. A rating is not a nomination.");
    row.readiness = band;
    row.provisional = false;
    row.note = note.trim() || row.note;
    draft.readinessLog.unshift({
      id: `rd-${Date.now()}`,
      roleId,
      personId,
      band,
      status: "approved",
      note: note.trim() || "Readiness updated for this position only.",
      at: new Date().toISOString(),
      actor: session.displayName,
    });
    appendAudit(draft, { actor: session.displayName, action: "READINESS_SET", entity: `${roleId}:${personId}`, after: band });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function rankSuccessorAction(roleId: string, personId: string, rank: number) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "succession.edit")) throw new Error("You cannot rank successors.");
    const role = draft.roles.find((item) => item.id === roleId);
    const row = role?.successors.find((item) => item.personId === personId);
    if (!row) throw new Error("That nomination is not on the slate.");
    row.rank = Math.min(9, Math.max(1, Math.round(rank)));
    appendAudit(draft, { actor: session.displayName, action: "SUCCESSOR_RANKED", entity: `${roleId}:${personId}`, after: String(row.rank) });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveCourseAction(input: { title: string; category: string; provider: string; startsOn: string; endsOn: string; budget: number; seats: number }) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("Training registration is for HR and the training coordinator.");
    const title = input.title.trim();
    if (title.length < 2) throw new Error("Name the programme.");
    const course: TrainingCourse = {
      id: `tr-${Date.now()}`,
      title,
      category: input.category.trim() || "General",
      provider: input.provider.trim() || "Internal",
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      budget: Math.max(0, Number(input.budget) || 0),
      seats: Math.max(1, Number(input.seats) || 1),
      enrolments: [],
    };
    draft.courses.unshift(course);
    appendAudit(draft, { actor: session.displayName, action: "TRAINING_REGISTERED", entity: course.id, after: title });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function enrolTrainingAction(courseId: string, personId: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot enrol people.");
    const course = draft.courses.find((item) => item.id === courseId);
    if (!course) throw new Error("That programme is not registered.");
    if (course.enrolments.some((row) => row.personId === personId)) throw new Error("Already enrolled.");
    if (course.enrolments.length >= course.seats) throw new Error("This programme is full.");
    course.enrolments.push({ personId, attendance: "enrolled" });
    const account = draft.users.find((user) => user.personId === personId);
    if (account) notice(draft, account.id, "Training enrolment", `You are enrolled on ${course.title}.`, "/app/training");
    appendAudit(draft, { actor: session.displayName, action: "TRAINING_ENROLLED", entity: courseId, after: personId });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function markAttendanceAction(courseId: string, personId: string, attendance: "enrolled" | "attended" | "completed" | "absent", score?: number) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot mark attendance.");
    const course = draft.courses.find((item) => item.id === courseId);
    const row = course?.enrolments.find((item) => item.personId === personId);
    if (!course || !row) throw new Error("That enrolment is not on the register.");
    row.attendance = attendance;
    if (score != null && !Number.isNaN(score)) row.score = Math.min(5, Math.max(1, score));
    appendAudit(draft, { actor: session.displayName, action: "TRAINING_ATTENDANCE", entity: courseId, after: `${personId} ${attendance}` });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function savePathAction(name: string, familyId: string, titles: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!canEditSuite(draft, session)) throw new Error("You cannot edit career paths.");
    const rungs = titles.split("\n").map((line) => line.trim()).filter(Boolean);
    if (rungs.length < 2) throw new Error("A path needs at least two titles, one per line.");
    draft.paths.push({
      id: `path-${Date.now()}`,
      name: name.trim() || "Career path",
      familyId,
      rungs: rungs.map((title, index) => ({ level: index + 1, title, gradeId: draft.grades[index]?.id ?? draft.grades[0]?.id ?? "g1" })),
    });
    appendAudit(draft, { actor: session.displayName, action: "CAREER_PATH_ADDED", entity: "path", after: name });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveAssessmentAction(input: { personId: string; roleId?: string; category: string; kind: string; score: number; notes: string; evidence: string }) {
  const session = await gate();
  return updateStore((draft) => {
    if (session.role === "super_admin" || session.role === "auditor") throw new Error("Auditors and platform staff do not score employees.");
    const categories = ["performance", "competency", "leadership", "potential", "experience", "qualifications", "development"] as const;
    const category = categories.find((item) => item === input.category) ?? "performance";
    if (!draft.people.some((person) => person.id === input.personId)) throw new Error("Choose an employee in this organisation.");
    draft.assessments.unshift({
      id: `as-${Date.now()}`,
      personId: input.personId,
      roleId: input.roleId,
      category,
      kind: input.kind.trim() || category,
      score: Math.min(5, Math.max(1, Number(input.score) || 1)),
      date: new Date().toISOString().slice(0, 10),
      notes: input.notes.trim(),
      evidence: input.evidence.trim(),
      assessor: session.displayName,
      status: "submitted",
    });
    appendAudit(draft, { actor: session.displayName, action: "ASSESSMENT_SUBMITTED", entity: input.personId, after: category });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function decideAssessmentAction(id: string, status: "approved" | "draft") {
  const session = await gate();
  return updateStore((draft) => {
    if (!canReviewPlan(draft, session) && session.role !== "institution_admin") throw new Error("HR approves assessments.");
    const row = draft.assessments.find((item) => item.id === id);
    if (!row) throw new Error("That assessment is not on file.");
    row.status = status;
    appendAudit(draft, { actor: session.displayName, action: "ASSESSMENT_DECIDED", entity: id, after: status });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function saveNoticePrefAction(pref: Omit<NoticePref, "userId">) {
  const session = await gate();
  return updateStore((draft) => {
    const next = { ...defaultNoticePref(session.id), ...pref, userId: session.id };
    const index = draft.noticePrefs.findIndex((row) => row.userId === session.id);
    if (index >= 0) draft.noticePrefs[index] = next;
    else draft.noticePrefs.push(next);
    appendAudit(draft, { actor: session.displayName, action: "NOTICE_PREFS_SAVED", entity: session.id, after: next.email ? "email on" : "email off" });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function setHatsAction(userId: string, hats: OrgHat[]) {
  const session = await gate();
  return updateStore((draft) => {
    if (session.role !== "institution_admin") throw new Error("Only the organisation administrator assigns roles.");
    if (draft.users.some((user) => user.id === userId && user.platformRole)) throw new Error("Platform roles are not assigned inside an organisation.");
    const grant = draft.hats.find((row) => row.userId === userId);
    const unique = [...new Set(hats)];
    if (grant) grant.hats = unique;
    else draft.hats.push({ userId, hats: unique });
    appendAudit(draft, { actor: session.displayName, action: "HATS_UPDATED", entity: userId, after: unique.join(", ") });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function transferPersonAction(personId: string, unitId: string, title: string, supervisorId?: string) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "people.edit")) throw new Error("Transfers are an HR action.");
    const person = draft.people.find((item) => item.id === personId && item.status !== "separated");
    const unit = draft.units.find((item) => item.id === unitId && !item.archived);
    if (!person || !unit) throw new Error("Choose an active person and an active unit.");
    const previous = person.title;
    const oldUnitId = person.unitId;
    person.history = [...(person.history ?? []), { title: previous, unit: draft.units.find((item) => item.id === oldUnitId)?.name ?? oldUnitId, from: person.hiredOn, to: new Date().toISOString().slice(0, 10) }];
    person.unitId = unitId;
    if (title.trim()) person.title = title.trim();
    if (supervisorId !== undefined) {
      if (supervisorId === "") {
        person.supervisorId = undefined;
      } else if (supervisorId !== person.id && draft.people.some((p) => p.id === supervisorId && p.status !== "separated")) {
        person.supervisorId = supervisorId;
      }
    } else if (unit.headId && unit.headId !== person.id) {
      person.supervisorId = unit.headId;
    }
    if (oldUnitId !== unitId) {
      const oldUnit = draft.units.find((u) => u.id === oldUnitId);
      if (oldUnit?.headId === person.id) oldUnit.headId = undefined;
    }
    draft.promotions.unshift({
      id: `pr-${Date.now()}`,
      personId,
      fromTitle: previous,
      toTitle: person.title,
      status: "pending",
      eligibility: 0,
      notes: `Transfer into ${unit.name}. This records the move. It is not an appointment.`,
    });
    appendAudit(draft, { actor: session.displayName, action: "EMPLOYEE_TRANSFERRED", entity: personId, before: previous, after: `${person.title} · ${unit.name}` });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function addDevelopmentFeedbackAction(id: string, feedback: string, progress: number) {
  const session = await gate();
  return updateStore((draft) => {
    if (!can(session.role, "succession.edit") && session.role !== "supervisor") throw new Error("Supervisors and HR record development feedback.");
    const plan = draft.developmentPlans.find((item) => item.id === id);
    if (!plan) throw new Error("That development plan is not on file.");
    plan.feedback = feedback.trim();
    plan.progress = Math.min(100, Math.max(0, Math.round(progress)));
    if (plan.progress >= 100) plan.status = "completed";
    else if (plan.progress > 0) plan.status = "in_progress";
    appendAudit(draft, { actor: session.displayName, action: "DEVELOPMENT_FEEDBACK", entity: id, after: String(plan.progress) });
  }).then((snapshot) => ({ ok: true as const, snapshot })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

const ORG_PLANS = ["trial", "growth", "enterprise"] as const;
const ORG_STATUSES = ["pending", "active", "suspended"] as const;

function enumValue<T extends string>(value: string | undefined, allowed: readonly T[], label: string) {
  if (value == null || value === "") return undefined;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  throw new Error(`${label} is not a platform value.`);
}

function cleanLine(value: string | undefined, fallback: string, limit = 80) {
  const text = value?.trim() ?? "";
  if (!text) return fallback;
  return text.slice(0, limit);
}

function plusOneYear(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${Number(year) + 1}-${month}-${day}`;
}

export async function platformOrgAction(input: {
  id?: string;
  name?: string;
  status?: (typeof ORG_STATUSES)[number];
  plan?: (typeof ORG_PLANS)[number];
  industry?: string;
  type?: string;
  country?: string;
  seats?: number;
  contact?: string;
  renewsOn?: string;
  locations?: string;
}) {
  const session = await gate();
  return updateStore((draft) => {
    const power = platformActor(draft, session.id);
    if (power === "platform_auditor" || power === "support") throw new Error("Support and platform audit cannot change an organisation's subscription.");
    const plan = enumValue(input.plan, ORG_PLANS, "Plan");
    const status = enumValue(input.status, ORG_STATUSES, "Status");
    if (input.renewsOn && !/^\d{4}-\d{2}-\d{2}$/.test(input.renewsOn)) throw new Error("Renewal date needs a calendar day.");
    if (input.id) {
      const org = draft.platformOrgs.find((row) => row.id === input.id);
      if (!org) throw new Error("That organisation is not registered.");
      if (input.name?.trim()) org.name = cleanLine(input.name, org.name, 80);
      if (status) org.status = status;
      if (plan) org.plan = plan;
      if (input.industry != null) org.industry = cleanLine(input.industry, org.industry);
      if (input.type != null) org.type = cleanLine(input.type, org.type);
      if (input.country != null) org.country = cleanLine(input.country, org.country);
      if (input.contact != null) org.contact = cleanLine(input.contact, org.contact, 120);
      if (input.locations != null) org.locations = input.locations.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 8);
      if (input.seats != null) org.seats = seatCount(input.seats, org.usedSeats);
      if (input.renewsOn) org.renewsOn = input.renewsOn;
      const notes = [org.name];
      if (status) notes.push(status);
      if (plan) notes.push(plan);
      if (input.renewsOn) notes.push(`renews ${input.renewsOn}`);
      appendAudit(draft, { actor: session.displayName, action: "PLATFORM_ORG_UPDATED", entity: org.id, after: notes.join(" · ") });
      return;
    }
    const name = input.name?.trim() ?? "";
    if (name.length < 2) throw new Error("Name the organisation.");
    if (draft.platformOrgs.some((org) => org.name.toLowerCase() === name.toLowerCase())) throw new Error("That organisation is already registered.");
    const id = `org-${Date.now()}`;
    const org: PlatformAccount = {
      id,
      name: cleanLine(name, name, 80),
      industry: cleanLine(input.industry, "Not set"),
      type: cleanLine(input.type, "Organisation"),
      country: cleanLine(input.country, "Not set"),
      plan: plan ?? "trial",
      status: "pending",
      seats: seatCount(input.seats ?? 25, 0),
      usedSeats: 0,
      renewsOn: input.renewsOn && /^\d{4}-\d{2}-\d{2}$/.test(input.renewsOn) ? input.renewsOn : plusOneYear(TODAY),
      contact: cleanLine(input.contact, "pending", 120),
      locations: (input.locations ?? "").split(",").map((item) => item.trim()).filter(Boolean).slice(0, 8),
      units: [{ id: `${id}-root`, parentId: null, name: cleanLine(name, name, 80), kind: "organisation", headcount: seatCount(input.seats ?? 25, 0), lead: "" }],
      members: [],
    };
    draft.platformOrgs.push(org);
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_ORG_REGISTERED", entity: "platform", after: name });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

function seatCount(value: number, used: number) {
  const seats = Math.round(Number(value));
  if (!Number.isFinite(seats)) throw new Error("Seats need a number.");
  if (seats < Math.max(1, used)) throw new Error("Purchased seats cannot fall below seats already in use.");
  return Math.min(100000, seats);
}

export async function platformTicketAction(id: string, status: "open" | "waiting" | "closed") {
  const session = await gate();
  return updateStore((draft) => {
    const power = platformActor(draft, session.id);
    if (power === "platform_auditor" || power === "subscription_admin") throw new Error("Subscription staff and platform audit do not handle support cases.");
    const ticket = draft.tickets.find((row) => row.id === id);
    if (!ticket) throw new Error("That case is not open.");
    ticket.status = status;
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_TICKET", entity: id, after: status });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformNoticeAction(input: { title: string; body: string }) {
  const session = await gate();
  return updateStore((draft) => {
    const power = platformActor(draft, session.id);
    if (power !== "super_admin") throw new Error("Only the super administrator posts a system notice.");
    const title = input.title.trim().slice(0, 80);
    const body = input.body.trim().slice(0, 280);
    if (title.length < 3) throw new Error("Give the notice a title.");
    if (body.length < 3) throw new Error("Write what platform staff should know.");
    const staff = draft.users.filter((user) => user.platformRole);
    if (!staff.length) throw new Error("No platform staff are on the system.");
    for (const user of staff) notice(draft, user.id, title, body, "/app/platform");
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_NOTICE", entity: "platform", after: title });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformConfigAction(input: PlatformConfigUpdate) {
  const session = await gate();
  return updateStore((draft) => {
    const power = platformActor(draft, session.id);
    if (power !== "super_admin") throw new Error("Only the super administrator changes platform configuration.");
    draft.platformConfig = {
      sessionMinutes: Math.min(1440, Math.max(15, Number(input.sessionMinutes) || 480)),
      retentionYears: Math.min(25, Math.max(1, Number(input.retentionYears) || 7)),
      exportRole: input.exportRole.trim() || draft.platformConfig.exportRole,
      maintenanceNote: input.maintenanceNote.trim(),
    };
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_CONFIG_SAVED", entity: "platform", after: String(draft.platformConfig.sessionMinutes) });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

type PlatformConfigUpdate = { sessionMinutes: number; retentionYears: number; exportRole: string; maintenanceNote: string };

const UNIT_KINDS = ["country", "region", "branch", "division", "department", "office", "team"] as const;

export async function platformUnitAction(input: {
  orgId: string;
  unitId?: string;
  parentId?: string | null;
  name?: string;
  kind?: string;
  headcount?: number;
  lead?: string;
  remove?: boolean;
}) {
  const session = await gate();
  return updateStore((draft) => {
    const power = platformActor(draft, session.id);
    if (power === "platform_auditor" || power === "support") throw new Error("Support and platform audit cannot change an organisation's structure.");
    const org = draft.platformOrgs.find((row) => row.id === input.orgId);
    if (!org) throw new Error("That organisation is not registered.");
    org.units = org.units ?? [];
    if (input.remove) {
      const unit = org.units.find((row) => row.id === input.unitId);
      if (!unit) throw new Error("That unit is not on this organisation.");
      if (!unit.parentId) throw new Error("The organisation itself stays on the tree.");
      if (org.units.some((row) => row.parentId === unit.id)) throw new Error("Remove the units inside it first.");
      org.units = org.units.filter((row) => row.id !== unit.id);
      appendAudit(draft, { actor: session.displayName, action: "PLATFORM_UNIT_REMOVED", entity: org.id, after: unit.name });
      return;
    }
    if (input.unitId) {
      const unit = org.units.find((row) => row.id === input.unitId);
      if (!unit) throw new Error("That unit is not on this organisation.");
      if (input.name != null) unit.name = cleanLine(input.name, unit.name, 80);
      if (input.lead != null) unit.lead = cleanLine(input.lead, "", 80);
      if (input.headcount != null && Number.isFinite(Number(input.headcount))) unit.headcount = Math.max(0, Math.round(Number(input.headcount)));
      appendAudit(draft, { actor: session.displayName, action: "PLATFORM_UNIT_UPDATED", entity: org.id, after: unit.name });
      return;
    }
    const name = input.name?.trim() ?? "";
    if (name.length < 2) throw new Error("Name the unit.");
    const parentId = input.parentId ?? null;
    if (!parentId || !org.units.some((row) => row.id === parentId)) throw new Error("Choose a parent that is already on this organisation.");
    const kind = enumValue(input.kind, UNIT_KINDS, "Kind") ?? "branch";
    const headcount = Number.isFinite(Number(input.headcount)) ? Math.max(0, Math.round(Number(input.headcount))) : 0;
    org.units.push({
      id: `pu-${Date.now()}`,
      parentId,
      name: cleanLine(name, name, 80),
      kind,
      headcount,
      lead: cleanLine(input.lead, "", 80),
    });
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_UNIT_ADDED", entity: org.id, after: `${name} · ${kind}` });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformDeleteTicketsAction(ids: string[]) {
  const session = await gate();
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return { ok: false as const, error: "Select at least one support case." };
  return updateStore((draft) => {
    const power = platformActor(draft, session.id);
    if (power === "platform_auditor" || power === "subscription_admin") throw new Error("You cannot delete support cases.");
    draft.tickets = draft.tickets.filter((t) => !uniqueIds.includes(t.id));
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_TICKET", entity: "support", after: `Deleted ${uniqueIds.length} case(s)` });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformDeleteNoticesAction(ids: string[]) {
  const session = await gate();
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return { ok: false as const, error: "Select at least one notice." };
  return updateStore((draft) => {
    platformActor(draft, session.id);
    draft.notices = draft.notices.filter((n) => !uniqueIds.includes(n.id));
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_NOTICE", entity: "platform", after: `Deleted ${uniqueIds.length} notice(s)` });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformDeleteUnitsAction(orgId: string, unitIds: string[]) {
  const session = await gate();
  const uniqueIds = [...new Set(unitIds.filter(Boolean))];
  if (!uniqueIds.length) return { ok: false as const, error: "Select at least one unit." };
  return updateStore((draft) => {
    const power = platformActor(draft, session.id);
    if (power === "platform_auditor" || power === "support") throw new Error("You cannot modify organisation structure.");
    const org = draft.platformOrgs.find((row) => row.id === orgId);
    if (!org) throw new Error("Organisation not found.");
    const toRemove = new Set(uniqueIds);
    for (const id of uniqueIds) {
      const unit = (org.units ?? []).find((u) => u.id === id);
      if (!unit) continue;
      if (!unit.parentId) throw new Error("The root organisation unit cannot be deleted.");
      // Re-parent any surviving child units to this unit's parent
      for (const u of org.units ?? []) {
        if (u.parentId === unit.id && !toRemove.has(u.id)) u.parentId = unit.parentId;
      }
      for (const m of org.members ?? []) {
        if (m.unitId === unit.id && unit.parentId) m.unitId = unit.parentId;
      }
    }
    org.units = (org.units ?? []).filter((u) => !toRemove.has(u.id));
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_UNIT_REMOVED", entity: org.id, after: `Removed ${uniqueIds.length} unit(s)` });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function platformDeleteOrgsAction(ids: string[]) {
  const session = await gate();
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return { ok: false as const, error: "Select at least one organisation." };
  return updateStore((draft) => {
    const power = platformActor(draft, session.id);
    if (power !== "super_admin") throw new Error("Only the super administrator can delete organisations.");
    const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
    const blocked = uniqueIds.find((id) => id === primaryOrgId);
    if (blocked) throw new Error("The active primary workspace organisation cannot be deleted.");
    draft.platformOrgs = draft.platformOrgs.filter((org) => !uniqueIds.includes(org.id));
    draft.tickets = draft.tickets.filter((t) => !uniqueIds.includes(t.orgId));
    appendAudit(draft, { actor: session.displayName, action: "PLATFORM_ORG_UPDATED", entity: "platform", after: `Removed ${uniqueIds.length} organisation(s)` });
  }).then((snapshot) => ({ ok: true as const, snapshot: redactForPlatform(snapshot) })).catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function getDbHealthAction(): Promise<DbHealth> {
  await gate();
  return checkDbHealth();
}

export async function createSupportTicketAction(input: {
  subject: string;
  category?: string;
  priority?: "low" | "normal" | "high" | "urgent";
  body: string;
}) {
  const session = await gate();
  if (session.role === "super_admin") {
    return { ok: false as const, error: "Platform administrators reply to support cases from the Platform Support inbox." };
  }
  const subject = input.subject.trim().slice(0, 120);
  const body = input.body.trim().slice(0, 2000);
  const category = (input.category?.trim() || "General").slice(0, 48);
  const priority = (["low", "normal", "high", "urgent"] as const).includes(input.priority ?? "normal")
    ? (input.priority ?? "normal")
    : "normal";
  if (subject.length < 3) return { ok: false as const, error: "Give your support request a short subject." };
  if (body.length < 3) return { ok: false as const, error: "Describe the support you need." };

  let createdId = "";
  return updateStore((draft) => {
    const now = new Date().toISOString();
    createdId = `tk-${Date.now()}`;
    const orgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
    const orgName = draft.tenant.brand?.brandName || draft.tenant.name || "Workspace";
    draft.tickets.unshift({
      id: createdId,
      orgId,
      createdByUserId: session.id,
      createdByName: session.displayName,
      category,
      priority,
      subject,
      status: "open",
      body,
      at: now,
      updatedAt: now,
      messages: [
        {
          id: `sm-${Date.now()}`,
          senderId: session.id,
          senderName: session.displayName,
          senderRole: "user",
          body,
          at: now,
          read: false,
        },
      ],
    });
    const admins = draft.users.filter((u) => u.platformRole === "super_admin" || u.platformRole === "support");
    const preview = body.length > 110 ? `${body.slice(0, 110)}…` : body;
    for (const admin of admins) {
      notice(
        draft,
        admin.id,
        `New support request · ${subject}`,
        `${session.displayName} (${orgName}): ${preview}`,
        `/app/platform/support?ticket=${createdId}`,
      );
    }
    appendAudit(draft, {
      actor: session.displayName,
      action: "SUPPORT_TICKET_OPENED",
      entity: createdId,
      after: `${subject} (${priority})`,
    });
  })
    .then((snapshot) => ({ ok: true as const, snapshot, ticketId: createdId }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function replySupportTicketAction(input: { ticketId: string; body: string }) {
  const session = await gate();
  const body = input.body.trim().slice(0, 2000);
  if (body.length < 1) return { ok: false as const, error: "Type a message to send." };

  const isPlatform = session.role === "super_admin";
  return updateStore((draft) => {
    const ticket = draft.tickets.find((t) => t.id === input.ticketId);
    if (!ticket) throw new Error("That support conversation could not be found.");

    if (isPlatform) {
      const power = platformActor(draft, session.id);
      if (power === "platform_auditor" || power === "subscription_admin") {
        throw new Error("Your platform role cannot reply to support cases.");
      }
    } else {
      const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
      if (ticket.orgId !== primaryOrgId && ticket.createdByUserId !== session.id) {
        throw new Error("You can only reply to your organisation's support conversations.");
      }
    }

    const now = new Date().toISOString();
    const senderRole: "user" | "platform_admin" = isPlatform ? "platform_admin" : "user";
    if (!Array.isArray(ticket.messages)) {
      ticket.messages = ticket.body
        ? [
            {
              id: `sm-init-${ticket.id}`,
              senderId: ticket.createdByUserId ?? "org",
              senderName: ticket.createdByName ?? "Organisation",
              senderRole: "user",
              body: ticket.body,
              at: ticket.at,
              read: true,
            },
          ]
        : [];
    }
    for (const msg of ticket.messages) {
      if (msg.senderRole !== senderRole) msg.read = true;
    }
    ticket.messages.push({
      id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      senderId: session.id,
      senderName: session.displayName,
      senderRole,
      body,
      at: now,
      read: false,
    });
    ticket.updatedAt = now;
    const preview = body.length > 110 ? `${body.slice(0, 110)}…` : body;

    if (isPlatform) {
      if (ticket.status === "open") ticket.status = "waiting";
      const recipients = new Set<string>();
      if (ticket.createdByUserId) recipients.add(ticket.createdByUserId);
      if (recipients.size === 0) {
        for (const u of draft.users) {
          if (!u.platformRole && (u.role === "institution_admin" || u.role === "hr")) {
            recipients.add(u.id);
          }
        }
      }
      for (const uid of recipients) {
        notice(
          draft,
          uid,
          `Support reply · ${ticket.subject}`,
          `${session.displayName}: ${preview}`,
          `/app/support?ticket=${ticket.id}`,
        );
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: "PLATFORM_TICKET",
        entity: ticket.id,
        after: `Replied · ${ticket.subject}`,
      });
    } else {
      ticket.status = "open";
      const orgName = draft.tenant.brand?.brandName || draft.tenant.name || "Workspace";
      const admins = draft.users.filter((u) => u.platformRole === "super_admin" || u.platformRole === "support");
      for (const admin of admins) {
        notice(
          draft,
          admin.id,
          `Support message · ${ticket.subject}`,
          `${session.displayName} (${orgName}): ${preview}`,
          `/app/platform/support?ticket=${ticket.id}`,
        );
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: "SUPPORT_REPLY_SENT",
        entity: ticket.id,
        after: ticket.subject,
      });
    }
  })
    .then((snapshot) => ({
      ok: true as const,
      snapshot: isPlatform ? redactForPlatform(snapshot) : snapshot,
    }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function markSupportTicketReadAction(ticketId: string) {
  const session = await gate();
  const isPlatform = session.role === "super_admin";
  const myRole: "user" | "platform_admin" = isPlatform ? "platform_admin" : "user";
  return updateStore((draft) => {
    const ticket = draft.tickets.find((t) => t.id === ticketId);
    if (ticket && Array.isArray(ticket.messages)) {
      for (const msg of ticket.messages) {
        if (msg.senderRole !== myRole) msg.read = true;
      }
    }
    for (const item of draft.notices) {
      if (item.userId === session.id && !item.read && item.href?.includes(ticketId)) {
        item.read = true;
      }
    }
  })
    .then((snapshot) => ({
      ok: true as const,
      snapshot: isPlatform ? redactForPlatform(snapshot) : snapshot,
    }))
    .catch((error: Error) => ({ ok: false as const, error: error.message }));
}

export async function syncWorkspaceSnapshotAction() {
  const session = await gate();
  const stored = await readStore();
  return {
    ok: true as const,
    snapshot: session.role === "super_admin" ? redactForPlatform(stored) : stored,
  };
}

