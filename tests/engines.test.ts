import assert from "node:assert/strict";
import test from "node:test";
import { buildSteps, businessDays, matchWorkflow, validateLeave } from "../src/lib/leave-engine";
import { gradeFromScore, rag, weightedScore } from "../src/lib/performance-engine";
import { getPack } from "../src/lib/packs";
import { createSeed } from "../src/lib/seed";
import { branchLines, establishment, measureMix } from "../src/lib/briefing";
import { visiblePulses } from "../src/lib/cascade";
import { peopleInScope } from "../src/lib/scope";
import { assessSuccessor, commandChain, isSinglePoint, readinessHorizon, successionHealth } from "../src/lib/succession-engine";
import { canApprovePlan, redactForPlatform, successionConflicts } from "../src/lib/suite";
import { translate } from "../src/lib/i18n";
import { DEMO_PASSWORD, verifyPassword } from "../src/lib/password";
import { syncOrgRelationships } from "../src/lib/org-sync";

test("weekends and holidays drop out of annual leave", () => {
  const days = businessDays("2026-12-24", "2026-12-28", ["2026-12-25", "2026-12-26"], true);
  assert.equal(days, 2);
});

test("sick leave under three days stops at the supervisor", () => {
  const rule = matchWorkflow(getPack("banking"), "sick", 2);
  assert.deepEqual(rule.steps, ["supervisor"]);
});

test("maternity over 30 days climbs to regional HR", () => {
  const rule = matchWorkflow(getPack("banking"), "maternity", 40);
  assert.equal(rule.steps.at(-2), "regional_hr");
});

test("probation blocks annual leave and a short balance blocks the request", () => {
  const snapshot = createSeed();
  const kofi = snapshot.people.find((p) => p.staffId === "MB-1410")!;
  const annual = snapshot.leaveTypes.find((t) => t.key === "annual")!;
  const blocked = validateLeave({ snapshot, person: kofi, type: annual, start: "2026-12-16", end: "2026-12-16", halfDay: false, asOf: "2026-12-07" });
  assert.equal(blocked.ok, false);
  assert.match(blocked.errors[0], /probation/i);
});

test("lower-is-better wait time is red and a strong score is outstanding", () => {
  const kpi = { id: "k", goalId: "g", personId: "p", name: "Wait", category: "customer", weight: 100, target: 8, actual: 11, unit: "Minutes", direction: "LOWER_IS_BETTER" as const, period: "Q4" };
  assert.equal(rag(kpi), "red");
  assert.equal(gradeFromScore(weightedScore([{ ...kpi, actual: 8 }])), "Outstanding");
});

test("kumasi is a single point and ready-now coverage is not complete", () => {
  const snapshot = createSeed();
  const health = successionHealth(snapshot.roles);
  const kumasi = snapshot.roles.find((role) => role.id === "cr-kumasi")!;
  assert.equal(isSinglePoint(kumasi), true);
  assert.equal(health.failures.some((role) => role.id === "cr-kumasi"), true);
  assert.ok(health.coverage < 100);
  assert.equal(snapshot.version, 2);
  assert.ok(snapshot.transfers.length > 0);
  const pulses = visiblePulses(snapshot, { id: "u", username: "admin", displayName: "Selorm", role: "institution_admin" });
  const names = pulses.map((pulse) => pulse.name);
  assert.ok(names.indexOf("Kumasi Branch") < names.indexOf("Greater Accra"));
  assert.deepEqual(commandChain(snapshot, "u-kumasi").map((step) => step.name), ["Meridian Bank", "Ghana", "Ashanti", "Kumasi Branch"]);
  const horizon = readinessHorizon(snapshot.roles);
  assert.equal(horizon.ready_now, 2);
  assert.equal(horizon.open, 1);
  assert.equal(horizon.ready_1_2, 1);
});

test("readiness follows competency gaps, not the fit percentage", () => {
  const snapshot = createSeed();
  const role = snapshot.roles.find((item) => item.id === "cr-finance")!;
  const nana = snapshot.people.find((person) => person.id === "p-nana")!;
  const ama = snapshot.people.find((person) => person.id === "p-ama")!;
  const abena = snapshot.people.find((person) => person.id === "p-abena")!;
  const ready = assessSuccessor(role, nana, snapshot.competencyRatings);
  const soon = assessSuccessor(role, ama, snapshot.competencyRatings);
  const later = assessSuccessor(role, abena, snapshot.competencyRatings);
  assert.equal(ready.readiness, "ready_now");
  assert.equal(ready.fit, 92);
  assert.equal(soon.readiness, "ready_1_2");
  assert.ok(soon.gaps.some((gap) => gap.label === "Financial management"));
  assert.equal(later.readiness, "ready_3_5");
  assert.ok(later.fit < soon.fit);
  assert.ok(later.gaps.some((gap) => gap.label === "Strategic planning" || gap.label === "Professional qualifications"));
  const draftOnly = snapshot.competencyRatings.map((rating) => ({ ...rating, status: "draft" as const }));
  assert.equal(assessSuccessor(role, nana, draftOnly).readiness, "not_assessed");
});

test("branch establishment counts each branch once", () => {
  const snapshot = createSeed();
  const session = { id: "u", username: "admin", displayName: "Selorm", role: "institution_admin" as const };
  const lines = branchLines(snapshot, session);
  const posts = establishment(lines);
  assert.equal(posts.target, 72);
  assert.equal(posts.people, 9);
  assert.equal(lines.find((line) => line.name === "Airport City Branch")?.people, 7);
  const mix = measureMix(snapshot, peopleInScope(snapshot, session));
  assert.equal(mix.total, 11);
  assert.equal(mix.green, 6);
  assert.equal(mix.red, 4);
  const supervisor = branchLines(snapshot, { id: "s", username: "supervisor", displayName: "Efua", role: "supervisor", personId: "p-efua" });
  assert.equal(supervisor.length, 1);
  assert.equal(supervisor[0]?.name, "Retail Banking");
  assert.equal(supervisor[0]?.people, 5);
  assert.equal(supervisor[0]?.target, 10);
});

test("supervisors and regional directors see their people, and a vacant chair is not required", () => {
  const snapshot = createSeed();
  const supervisor = peopleInScope(snapshot, { id: "s", username: "supervisor", displayName: "Efua", role: "supervisor", personId: "p-efua" });
  assert.ok(supervisor.some((person) => person.id === "p-abena"));
  assert.ok(supervisor.some((person) => person.id === "p-nana"));
  assert.ok(supervisor.some((person) => person.id === "p-kofi"));
  const regional = peopleInScope(snapshot, { id: "rd", username: "regional", displayName: "Kwame", role: "regional_director", personId: "p-kwame" });
  assert.ok(regional.some((person) => person.id === "p-abena"));
  assert.equal(regional.some((person) => person.unitId === "u-kumasi"), false);
  const employee = peopleInScope(snapshot, { id: "e", username: "employee", displayName: "Abena", role: "employee", personId: "p-abena" });
  assert.deepEqual(employee.map((person) => person.id), ["p-abena"]);
  const abena = snapshot.people.find((person) => person.id === "p-abena")!;
  const skipped = buildSteps(getPack("banking"), { ...abena, supervisorId: undefined, reviewerId: undefined, unitId: "missing" }, [], "sick", 2, []);
  assert.equal(skipped.length, 0);
  const routed = buildSteps(getPack("banking"), { ...abena, supervisorId: undefined, reviewerId: undefined }, snapshot.people, "sick", 2, snapshot.units);
  assert.equal(routed[0]?.assigneeId, "p-efua");
});

test("each language translates the workspace, not only a few labels", () => {
  const keys = ["app.home", "app.leave", "app.people", "ui.leaveTitle", "ui.peopleLead", "ui.messagesTitle", "ui.settingsTitle", "ui.duty.employee", "nav.login", "auth.loginTitle"];
  for (const locale of ["fr", "es", "pt", "de", "ar", "sw", "ha", "yo", "zh"] as const) {
    for (const key of keys) {
      assert.notEqual(translate(locale, key), translate("en", key), `${locale} ${key}`);
    }
  }
});

test("a person can sit on more than one slate, and the platform cannot see them", () => {
  const snapshot = createSeed();
  const clashes = successionConflicts(snapshot);
  const nana = clashes.find((row) => row.personId === "p-nana");
  assert.ok(nana);
  assert.ok(nana.posts.length >= 2);
  assert.equal(snapshot.cycles[0]?.status, "in_review");
  assert.equal(snapshot.tenant.settings?.approvalOwner, "executive");
  const executive = { id: "user-p-selorm", username: "admin", displayName: "Selorm", role: "institution_admin" as const };
  const committee = { id: "user-executive", username: "executive", displayName: "Board", role: "institution_admin" as const };
  assert.equal(canApprovePlan(snapshot, executive), true);
  assert.equal(canApprovePlan(snapshot, committee), false);
  snapshot.tenant.settings!.approvalOwner = "committee";
  assert.equal(canApprovePlan(snapshot, committee), true);
  assert.equal(canApprovePlan(snapshot, executive), false);
  const hidden = redactForPlatform(snapshot);
  assert.equal(hidden.people.length, 0);
  assert.equal(hidden.roles.length, 0);
  assert.ok(hidden.platformOrgs.length >= 2);
  assert.equal(peopleInScope(snapshot, { id: "user-platform", username: "platform", displayName: "Aegis", role: "super_admin" }).length, 0);
  assert.equal(snapshot.readinessLog.some((row) => row.band === "not_ready"), true);
});

test("demo password verifies", () => {
  const snapshot = createSeed();
  assert.equal(verifyPassword(DEMO_PASSWORD, snapshot.users[1].passwordHash), true);
  assert.equal(verifyPassword("nope", snapshot.users[1].passwordHash), false);
});

test("organization and employee relationships stay aligned after mutations", () => {
  const snapshot = createSeed();
  // Simulate separating a supervisor/unit head and deleting a unit
  const efua = snapshot.people.find((p) => p.id === "p-efua")!;
  efua.status = "separated";
  const synced = syncOrgRelationships(snapshot);
  const retail = synced.units.find((u) => u.id === "u-retail")!;
  assert.equal(retail.headId, undefined);
  const nana = synced.people.find((p) => p.id === "p-nana")!;
  assert.notEqual(nana.supervisorId, "p-efua");
  const efuaUser = synced.users.find((u) => u.personId === "p-efua")!;
  assert.equal(efuaUser.blocked, true);
  const meridian = synced.platformOrgs.find((o) => o.id === "org-meridian")!;
  assert.equal(meridian.usedSeats, synced.people.filter((p) => p.status !== "separated").length);
  assert.equal(meridian.members?.some((m) => m.id === "p-efua"), false);
});
