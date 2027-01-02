"use client";

import Link from "next/link";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { useEffect, useMemo, useState } from "react";
import {
  addDevelopmentPlanAction,
  addRequirementAction,
  addTransferAction,
  advanceDevelopmentAction,
  appointPersonAction,
  approveAssessmentAction,
  applyReadinessAction,
  deleteEntriesAction,
  deleteEntryAction,
  moveNineBoxAction,
  nominateSuccessorAction,
  rateCompetencyAction,
  toggleTransferAction,
} from "@/lib/actions";
import { can } from "@/lib/permissions";
import { resolveAutoPlanningPeriod } from "@/lib/fiscal-year";
import { LegacyRetirementAlertsPanel } from "@/components/workspace/retirement-alerts";
import { useProfile } from "@/components/workspace/person-sheet";
import { activePeopleInScope, fullName } from "@/lib/scope";
import { rolesInScope, visiblePulses } from "@/lib/cascade";
import { Cascade, Metrics } from "@/components/workspace/command";
import {
  actingToday,
  assessSuccessor,
  benchScore,
  bestLane,
  commandChain,
  credentialGaps,
  hasReadyNow,
  isSinglePoint,
  LEVEL_LABEL,
  matchSuccessor,
  pipeline,
  readinessHorizon,
  riskIndex,
  successionHealth,
} from "@/lib/succession-engine";
import { GitBranch, Plus, ShieldAlert, UserCheck, Users, X } from "lucide-react";
import { CountUp, Face, Modal, PageHead, Panel } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { CycleBar } from "@/components/workspace/suite-screens";
import { saveCycleAction } from "@/lib/suite-actions";
import { isDirectSuccessionApprover } from "@/lib/suite";
import { Stage } from "@/components/workspace/stage";
import { useWorkspace } from "@/components/workspace/state";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { PositionSuccessionPicker, SuccessionRandomSelector } from "@/components/workspace/succession-selector";
import type { CompetencyLevel, CriticalRole, CycleIndicator, CycleIndicatorCategory, Snapshot } from "@/lib/types";

const BANDS = ["low", "medium", "high"] as const;
const LABELS: Record<string, string> = {
  ready_now: "Ready now",
  ready_1_2: "1–2 years",
  ready_3_5: "3–5 years",
  not_assessed: "Not assessed",
  open: "No name yet",
};
const LANES = [
  { key: "ready_now", title: "Can sit tomorrow", hint: "Approved assessment, every requirement met" },
  { key: "ready_1_2", title: "One to two years", hint: "No gap larger than one level" },
  { key: "ready_3_5", title: "Three to five years", hint: "A competency is two or more levels short" },
  { key: "open", title: "No confirmed successor", hint: "A nomination is not a readiness decision" },
] as const;
const STEPS = [
  { id: "register", n: "01", title: "Register", hint: "The employee record" },
  { id: "critical", n: "02", title: "Strategic roles", hint: "Roles that matter" },
  { id: "nominate", n: "03", title: "Nominate", hint: "Cross-dept successors" },
  { id: "selector", n: "04", title: "AI Selector", hint: "Cross-dept AI engine" },
  { id: "assess", n: "05", title: "Assess", hint: "Competencies" },
  { id: "readiness", n: "06", title: "Readiness", hint: "Approved criteria" },
  { id: "develop", n: "07", title: "Develop", hint: "Close the gaps" },
  { id: "monitor", n: "08", title: "Monitor", hint: "Review the bench" },
  { id: "appoint", n: "09", title: "Appoint", hint: "Fill the vacancy" },
] as const;

const PRESET_CYCLE_INDICATORS: Array<{ label: string; category: CycleIndicatorCategory }> = [
  { label: "Has required technical & role skills", category: "skill" },
  { label: "Meets required competency proficiency bar", category: "competency" },
  { label: "Demonstrated leadership readiness", category: "leadership" },
  { label: "Holds required qualifications / certifications", category: "qualification" },
  { label: "Consistent strong performance track record", category: "performance" },
  { label: "Relevant experience & cross-department mobility", category: "experience" },
];
const LEVELS: CompetencyLevel[] = ["basic", "intermediate", "advanced", "expert"];

export function SuccessionScreen() {
  const { data, setData, user, copy, tx, orgName } = useWorkspace();
  const openProfile = useProfile();
  const allowed = can(user.role, "succession.view");
  const edit = can(user.role, "succession.edit") && user.role !== "auditor";
  const approve = user.role === "hr" || user.role === "institution_admin" || user.role === "super_admin";
  const people = activePeopleInScope(data, user);
  const mine = data.goals.filter((goal) => goal.personId === user.personId && goal.readiness);
  const [step, setStep] = useState<(typeof STEPS)[number]["id"]>("register");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = new URLSearchParams(window.location.search).get("step");
    if (saved && STEPS.some((s) => s.id === saved)) {
      setStep(saved as (typeof STEPS)[number]["id"]);
    }
  }, []);
  function switchStep(next: (typeof STEPS)[number]["id"]) {
    setStep(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("step", next);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [cycleModalOpen, setCycleModalOpen] = useState(false);
  const [focusPersonId, setFocusPersonId] = useState("");
  const activeIdSet = new Set(data.people.filter((p) => p.status !== "separated").map((p) => p.id));
  const roles = rolesInScope(data, user).map((r) => ({
    ...r,
    holderId: r.holderId && activeIdSet.has(r.holderId) ? r.holderId : undefined,
    successors: r.successors.filter((s) => activeIdSet.has(s.personId)),
  }));
  const health = successionHealth(roles);
  const [roleId, setRoleId] = useState(roles.find((role) => role.id === "cr-finance")?.id ?? roles[0]?.id ?? "");
  const role = roles.find((item) => item.id === roleId) ?? roles[0];
  const directApprover = isDirectSuccessionApprover(data, user);

  async function apply(pending: Promise<{ ok: boolean; error?: string; snapshot?: typeof data }> | { ok: boolean; error?: string; snapshot?: typeof data }) {
    try {
      const result = await pending;
      if (!result.ok || !result.snapshot) {
        setError(result.error ?? "That did not save.");
        setSavedMsg("");
      } else {
        setError("");
        setData(result.snapshot);
        setSavedMsg("Succession record updated.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save succession update.");
      setSavedMsg("");
    }
  }

  function successionDataset() {
    return {
      filename: `${orgName}-succession-slate`,
      sheetName: "Succession Slate",
      headers: ["Position", "Unit", "Current Holder", "Impact", "Vacancy Risk", "Successor", "Readiness", "Provisional", "Note"],
      rows: roles.flatMap((r) => {
        const unit = data.units.find((u) => u.id === r.unitId)?.name ?? "";
        const holder = r.holderId ? fullName(data.people.find((p) => p.id === r.holderId)) : "Vacant";
        if (r.successors.length === 0) {
          return [[r.title, unit, holder, r.impact, r.vacancy, "None", "No successor", "", ""]];
        }
        return r.successors.map((s) => [
          r.title,
          unit,
          holder,
          r.impact,
          r.vacancy,
          fullName(data.people.find((p) => p.id === s.personId)),
          LABELS[s.readiness] ?? s.readiness,
          s.provisional ? "Yes" : "No",
          s.note,
        ]);
      }),
    };
  }

  if (!allowed) {
    return (
      <div className="room-hero">
        <p className="kicker">Your path</p>
        <h1 className="display text-4xl">{copy("ui.yourPath")}</h1>
        <p className="mt-2 max-w-xl text-sm text-[var(--muted)]">Other people’s assessments stay with managers. What you see is the development asked of you.</p>
        <ul className="mt-6 space-y-3">
          {mine.map((goal) => <li key={goal.id} className="glass p-4">{goal.title}</li>)}
          {(data.developmentPlans ?? []).filter((plan) => plan.personId === user.personId).map((plan) => (
            <li key={plan.id} className="glass p-4">
              <p className="font-semibold">{plan.title}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">{plan.kind} · {plan.progress}%</p>
            </li>
          ))}
          {mine.length === 0 && <li className="text-[var(--muted)]">No readiness goals are assigned to you yet.</li>}
        </ul>
      </div>
    );
  }

  const cycle = data.cycles[0];
  const successors = roles.flatMap((item) => item.successors.map((row) => ({ ...row, role: item.title }))).sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9)).slice(0, 5);
  const legacyHolders = [...roles]
    .filter((item) => Boolean(item.holderId))
    .sort((a, b) => (b.impact * b.vacancy) - (a.impact * a.vacancy))
    .map((item) => {
      const holder = data.people.find((p) => p.id === item.holderId);
      const unitName = data.units.find((u) => u.id === item.unitId)?.name ?? "";
      const readyCount = item.successors.filter((s) => s.readiness === "ready_now" && !s.provisional).length;
      return holder
        ? {
            roleId: item.id,
            roleTitle: item.title,
            unitName,
            holder,
            readyCount,
            benchCount: item.successors.length,
          }
        : null;
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row))
    .slice(0, 5);
  const stage = cycle?.status === "approved" ? 4 : cycle?.status === "in_review" ? 3 : cycle?.status === "open" ? 2 : 1;

  // Live connection metrics across all 9 tabs for the selected position & workforce
  const activePeople = people.filter((person) => person.status !== "separated");
  const roleAssessments = role
    ? role.successors
        .map((s) => {
          const p = data.people.find((item) => item.id === s.personId);
          return p ? assessSuccessor(role, p, data.competencyRatings ?? []) : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
    : [];
  const completeAssessments = roleAssessments.filter((a) => a.complete).length;
  const confirmedOnRole = role ? role.successors.filter((s) => !s.provisional).length : 0;
  const readyNowOnRole = role
    ? role.successors.filter((s) => !s.provisional && s.readiness === "ready_now").length
    : 0;
  const rolePlansCount = role
    ? (data.developmentPlans ?? []).filter((plan) => plan.roleId === role.id).length
    : 0;
  const roleAppointment = role
    ? (data.appointments ?? []).find((item) => item.roleId === role.id)
    : undefined;
  const activeWithActivity = activePeople.filter((p) => {
    const hasTasks = (data.tasks ?? []).some((t) => t.assigneePersonId === p.id && t.status === "completed");
    const hasKpis = data.kpis.some((k) => k.personId === p.id);
    const hasAppraisals = data.appraisals.some((a) => a.personId === p.id);
    return hasTasks || hasKpis || hasAppraisals;
  }).length;

  const stepMeta: Record<(typeof STEPS)[number]["id"], { status: string; done: boolean }> = {
    register: { status: `${activePeople.length} staff`, done: activePeople.length > 0 },
    critical: {
      status: role ? `${(role.requirements ?? []).length} criteria` : `${roles.length} roles`,
      done: Boolean(role && (role.requirements ?? []).length > 0),
    },
    nominate: {
      status: role ? `${role.successors.length} on slate` : "0 on slate",
      done: Boolean(role && role.successors.length > 0),
    },
    selector: {
      status: `${activeWithActivity} with activity`,
      done: Boolean(role && role.successors.length > 0),
    },
    assess: {
      status: role ? `${completeAssessments}/${role.successors.length} rated` : "0 rated",
      done: completeAssessments > 0,
    },
    readiness: {
      status: role ? `${confirmedOnRole} recorded` : "0 recorded",
      done: confirmedOnRole > 0,
    },
    develop: {
      status: `${rolePlansCount} plan${rolePlansCount === 1 ? "" : "s"}`,
      done: rolePlansCount > 0,
    },
    monitor: {
      status: `${health.coverage}% covered`,
      done: health.coverage >= 50 && roles.length > 0,
    },
    appoint: {
      status: roleAppointment?.appointedId ? "Appointed" : `${readyNowOnRole} eligible`,
      done: Boolean(roleAppointment?.appointedId),
    },
  };

  const currentStepIdx = STEPS.findIndex((s) => s.id === step);
  const prevStep = currentStepIdx > 0 ? STEPS[currentStepIdx - 1] : null;
  const nextStep = currentStepIdx >= 0 && currentStepIdx < STEPS.length - 1 ? STEPS[currentStepIdx + 1] : null;

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<GitBranch size={22} />}
        title="Succession Planning"
        subtitle="System identifies eligible successors across departments based on competencies and readiness indicators. Approving bodies and Head of HR still decides on eligibility."
        actions={(
          <>
            <ExportMenu getData={successionDataset} />
            <span className="pill ok">{resolveAutoPlanningPeriod(cycle?.period ?? data.tenant.settings?.planningPeriod)}</span>
            {edit && (
              <button type="button" className="btn" onClick={() => setCycleModalOpen(true)}>
                <Plus size={15} /> {tx("New Cycle")}
              </button>
            )}
          </>
        )}
      />
      {cycleModalOpen && (
        <NewCycleModal
          roles={roles}
          units={data.units.filter((u) => !u.archived)}
          people={activePeople}
          savedIndicators={data.tenant.settings?.defaultCycleIndicators ?? []}
          directApprover={directApprover}
          defaultPeriod={resolveAutoPlanningPeriod(data.tenant.settings?.planningPeriod)}
          onClose={() => setCycleModalOpen(false)}
          onRoleCreated={(snapshot, newRoleId) => {
            setData(snapshot);
            setRoleId(newRoleId);
          }}
          onCreated={(snapshot, name) => {
            setData(snapshot);
            setError("");
            setSavedMsg(
              directApprover
                ? `Succession plan "${name}" created and auto-approved.`
                : `Succession plan "${name}" submitted for HR / Executive approval.`,
            );
            setCycleModalOpen(false);
          }}
        />
      )}
      <FlashBanner tone="success" message={savedMsg} onClose={() => setSavedMsg("")} />
      <FlashBanner tone="error" message={error} onClose={() => setError("")} />
      <LegacyRetirementAlertsPanel onOpenPerson={openProfile} />
      <div className="stepper">
        {["Nominate", "Assess", "Evaluate", "Approve"].map((label, index) => (
          <span key={label} className={index + 1 < stage ? "done" : index + 1 === stage ? "now" : ""}>{index + 1 < stage ? "✓" : index + 1} {label}</span>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-[0.75fr_1.15fr_1.15fr]">
        <Panel title="Strategic Roles" icon={<ShieldAlert size={15} />}>
          <p className="text-5xl font-extrabold tracking-tight"><CountUp value={health.critical} /></p>
          <p className="mt-2 text-sm text-[var(--muted)]">Strategic roles that need a named successor. Coverage is <b className="text-[var(--ink)]">{health.coverage}%</b>.</p>
        </Panel>
        <Panel title="Legacy Holders" icon={<UserCheck size={15} />}>
          {legacyHolders.map((item) => (
            <button
              key={item.roleId + item.holder.id}
              type="button"
              className="contact-row"
              onClick={() => openProfile(item.holder.id)}
            >
              <Face name={fullName(item.holder)} src={item.holder.avatarDataUrl} size={36} />
              <div className="min-w-0 flex-1">
                <p>{fullName(item.holder)}</p>
                <span>{item.roleTitle}{item.unitName ? ` · ${item.unitName}` : ""}</span>
              </div>
              <span className={`pill ${item.readyCount > 0 ? "ok" : item.benchCount > 0 ? "wait" : "bad"}`}>
                {item.readyCount > 0
                  ? `${item.readyCount} Ready`
                  : item.benchCount > 0
                    ? `${item.benchCount} On Bench`
                    : "No Successor"}
              </span>
            </button>
          ))}
          {legacyHolders.length === 0 && (
            <p className="text-sm text-[var(--muted)]">No legacy holders assigned to strategic roles in view.</p>
          )}
        </Panel>
        <Panel title="Top Successors" icon={<Users size={15} />}>
          {successors.map((row) => {
            const person = data.people.find((item) => item.id === row.personId);
            return (
            <button key={row.role + row.personId} type="button" className="contact-row" onClick={() => person && openProfile(person.id)}>
              <Face name={fullName(person)} src={person?.avatarDataUrl} size={36} />
              <div className="min-w-0 flex-1">
                <p>{fullName(person)}</p>
                <span>{row.role}</span>
              </div>
              <span className={`pill ${row.readiness === "ready_now" ? "ok" : "wait"}`}>{LABELS[row.readiness] ?? row.readiness}</span>
            </button>
            );
          })}
          {successors.length === 0 && <p className="text-sm text-[var(--muted)]">No names on the slates in view.</p>}
        </Panel>
      </div>
      <div id="planning-cycles">
        <CycleBar />
      </div>
      <Metrics items={[
        { tone: "teal", label: "Ready now", value: `${Math.round((health.coverage / 100) * health.critical)} of ${health.critical}`, note: "Strategic roles with an approved ready-now successor" },
        { tone: "ink", label: "Bench strength", value: health.bench.toFixed(2), note: "Confirmed names only. A nomination does not count." },
        { tone: "rose", label: "Single points", value: String(health.failures.length), note: "Impact 4 or 5, and nobody ready now" },
        { tone: "amber", label: "Names per role", value: health.ratio.toFixed(2), note: "Confirmed successors, averaged" },
      ]} />
      <div className="process" role="tablist" aria-label="Succession process">
        {STEPS.map((item) => {
          const meta = stepMeta[item.id];
          return (
            <button key={item.id} type="button" role="tab" aria-selected={step === item.id} className={step === item.id ? "on" : ""} onClick={() => switchStep(item.id)}>
              <small>{meta.done ? "✓" : item.n} · {meta.status}</small>
              {item.title}
              <em>{item.hint}</em>
            </button>
          );
        })}
      </div>
      <PositionSuccessionPicker
        roles={roles}
        activeRole={role}
        onSelectRole={(id) => {
          setRoleId(id);
          setFocusPersonId("");
        }}
        onPositionCreated={(newRoleId, snapshot, message) => {
          setData(snapshot);
          setRoleId(newRoleId);
          setFocusPersonId("");
          switchStep("critical");
          setError("");
          setSavedMsg(message);
        }}
        onOpenSelector={() => switchStep("selector")}
        canEdit={edit}
      />
      <Stage tab={step}>
        {step === "register" && <Register people={people} onNext={() => switchStep("critical")} />}
        {step === "critical" && (
          role ? (
            <Critical role={role} edit={approve} onSave={apply} onNext={() => switchStep("nominate")} />
          ) : (
            <EmptyRoleNotice />
          )
        )}
        {step === "nominate" && (
          role ? (
            <Nominate
              role={role}
              edit={edit}
              onSave={apply}
              onOpenSelector={() => switchStep("selector")}
              onAssessPerson={(pid) => {
                setFocusPersonId(pid);
                switchStep("assess");
              }}
              onNext={() => switchStep("assess")}
            />
          ) : (
            <EmptyRoleNotice />
          )
        )}
        {step === "selector" && (
          role ? (
            <SuccessionRandomSelector
              role={role}
              edit={edit}
              onCommitted={(snapshot, message) => {
                setData(snapshot);
                setError("");
                setSavedMsg(message);
              }}
              onNavigateStep={(target, pid) => {
                if (pid) setFocusPersonId(pid);
                switchStep(target);
              }}
            />
          ) : (
            <EmptyRoleNotice />
          )
        )}
        {step === "assess" && (
          role ? (
            <Assess
              role={role}
              edit={edit}
              approve={approve}
              focusPersonId={focusPersonId}
              onSave={apply}
              onOpenNominate={() => switchStep("nominate")}
              onOpenSelector={() => switchStep("selector")}
              onNext={() => switchStep("readiness")}
            />
          ) : (
            <EmptyRoleNotice />
          )
        )}
        {step === "readiness" && (
          role ? (
            <Readiness role={role} approve={approve} onSave={apply} onNext={() => switchStep("develop")} onAppoint={() => switchStep("appoint")} />
          ) : (
            <EmptyRoleNotice />
          )
        )}
        {step === "develop" && (
          role ? (
            <Develop role={role} edit={edit} onSave={apply} onNext={() => switchStep("monitor")} />
          ) : (
            <EmptyRoleNotice />
          )
        )}
        {step === "monitor" && <Monitor roles={roles} onPick={(id) => { setRoleId(id); }} onJumpStep={switchStep} />}
        {step === "appoint" && (
          role ? (
            <Appoint role={role} approve={approve} onSave={apply} />
          ) : (
            <EmptyRoleNotice />
          )
        )}
      </Stage>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-xs">
        <span className="text-[var(--muted)]">
          Step <strong className="text-[var(--ink)]">{STEPS[currentStepIdx]?.n}</strong> of 09 ·{" "}
          <strong className="text-[var(--ink)]">{STEPS[currentStepIdx]?.title}</strong>
          {role ? ` · Linked to ${role.title}` : ""}
        </span>
        <div className="flex flex-wrap gap-2">
          {prevStep && (
            <button type="button" className="btn ghost slim" onClick={() => switchStep(prevStep.id)}>
              ← {prevStep.n} {prevStep.title}
            </button>
          )}
          {nextStep && (
            <button type="button" className="btn slim" onClick={() => switchStep(nextStep.id)}>
              Next: {nextStep.n} {nextStep.title} →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyRoleNotice() {
  return (
    <div className="glass rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
      No strategic role is selected yet. Click <strong className="text-[var(--ink)]">Choose / Add Position</strong> above to designate a strategic role — all succession tabs will connect to it automatically.
    </div>
  );
}

function NewCycleModal({
  roles,
  units,
  people,
  savedIndicators,
  directApprover,
  defaultPeriod,
  onClose,
  onRoleCreated,
  onCreated,
}: {
  roles: CriticalRole[];
  units: Snapshot["units"];
  people: Snapshot["people"];
  savedIndicators: CycleIndicator[];
  directApprover: boolean;
  defaultPeriod: string;
  onClose: () => void;
  onRoleCreated: (snapshot: Snapshot, newRoleId: string) => void;
  onCreated: (snapshot: Snapshot, name: string) => void;
}) {
  const [name, setName] = useState("");
  const [period, setPeriod] = useState(defaultPeriod);
  const [objective, setObjective] = useState("Identify and prepare successors across departments based on skills and competencies.");
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>(roles.map((r) => r.id));

  // Merge org's already-configured indicators with built-in defaults so saved indicators always appear automatically
  const availableIndicatorBank = useMemo(() => {
    const merged: Array<{ label: string; category: CycleIndicatorCategory; saved?: boolean }> = [];
    for (const s of savedIndicators) {
      if (!merged.some((m) => m.label.toLowerCase() === s.label.toLowerCase())) {
        merged.push({ label: s.label, category: s.category, saved: true });
      }
    }
    for (const preset of PRESET_CYCLE_INDICATORS) {
      if (!merged.some((m) => m.label.toLowerCase() === preset.label.toLowerCase())) {
        merged.push({ label: preset.label, category: preset.category });
      }
    }
    return merged;
  }, [savedIndicators]);

  const [indicators, setIndicators] = useState<CycleIndicator[]>(() =>
    savedIndicators.length > 0
      ? savedIndicators.slice(0, 6)
      : [
          { id: "ind-skill", label: "Has required technical & role skills", category: "skill", required: true },
          { id: "ind-comp", label: "Meets required competency proficiency bar", category: "competency", required: true },
          { id: "ind-lead", label: "Demonstrated leadership readiness", category: "leadership", required: true },
        ],
  );
  const [customIndicator, setCustomIndicator] = useState("");
  const [customCategory, setCustomCategory] = useState<CycleIndicatorCategory>("skill");
  const [saveIndicatorsAsDefault, setSaveIndicatorsAsDefault] = useState(true);

  // Inline quick-add strategic role inside New Cycle Modal
  const [showAddRole, setShowAddRole] = useState(roles.length <= 1);
  const [newRoleTitle, setNewRoleTitle] = useState("");
  const [newRoleUnitId, setNewRoleUnitId] = useState(units[0]?.id ?? "");
  const [newRoleHolderId, setNewRoleHolderId] = useState("");
  const [addingRole, setAddingRole] = useState(false);

  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  function togglePreset(preset: { label: string; category: CycleIndicatorCategory }) {
    const exists = indicators.some((i) => i.label.toLowerCase() === preset.label.toLowerCase());
    if (exists) {
      setIndicators((prev) => prev.filter((i) => i.label.toLowerCase() !== preset.label.toLowerCase()));
    } else {
      setIndicators((prev) => [
        ...prev,
        { id: `ind-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, label: preset.label, category: preset.category, required: true },
      ]);
    }
  }

  function addCustomIndicator() {
    const label = customIndicator.trim();
    if (label.length < 2) return;
    if (!indicators.some((i) => i.label.toLowerCase() === label.toLowerCase())) {
      setIndicators((prev) => [
        ...prev,
        { id: `ind-${Date.now()}`, label, category: customCategory, required: true },
      ]);
    }
    setCustomIndicator("");
  }

  async function handleQuickAddStrategicRole() {
    const clean = newRoleTitle.trim();
    if (clean.length < 2 || addingRole) return;
    setAddingRole(true);
    setErr("");
    try {
      const res = await fetch("/api/succession/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          action: "createPosition",
          title: clean,
          unitId: newRoleUnitId || units[0]?.id,
          holderId: newRoleHolderId || undefined,
          criticality: "strategic",
          impact: 4,
          vacancy: 3,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !json?.snapshot || !json?.roleId) {
        setErr(json?.error || "Could not add that strategic role.");
        setAddingRole(false);
        return;
      }
      onRoleCreated(json.snapshot, json.roleId);
      setSelectedRoleIds((prev) => (prev.includes(json.roleId) ? prev : [...prev, json.roleId]));
      setNewRoleTitle("");
      setNewRoleHolderId("");
      setAddingRole(false);
    } catch {
      setErr("Could not add strategic role right now.");
      setAddingRole(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (name.trim().length < 2) {
      setErr("Enter a clear name for the succession cycle.");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const res = await saveCycleAction({
        name: name.trim(),
        period: period.trim() || defaultPeriod,
        objective: objective.trim(),
        positionIds: selectedRoleIds,
        indicators,
        saveIndicatorsAsDefault,
      });
      if (!res.ok) {
        setErr(res.error ?? "Could not create succession planning cycle.");
        return;
      }
      onCreated(res.snapshot, name.trim());
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not create succession planning cycle.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Create Succession Plan & Cycle" wide onClose={() => !saving && onClose()}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        {err && (
          <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]" role="alert">
            {err}
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <label className="field-label">
            Cycle / Plan Name
            <input
              className="field"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. FY2026 Strategic Leadership Succession Plan"
            />
          </label>
          <label className="field-label">
            Planning Period
            <input
              className="field"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              placeholder="FY2026"
            />
          </label>
          <label className="field-label md:col-span-2">
            Cycle Objective
            <textarea
              className="field min-h-[72px]"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
            />
          </label>
        </div>

        <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              Strategic Roles Included ({selectedRoleIds.length} of {roles.length} selected)
            </p>
            <div className="flex items-center gap-2 text-xs">
              {roles.length > 0 && (
                <button
                  type="button"
                  className="font-semibold text-[var(--primary)] hover:underline"
                  onClick={() =>
                    setSelectedRoleIds(selectedRoleIds.length === roles.length ? [] : roles.map((r) => r.id))
                  }
                >
                  {selectedRoleIds.length === roles.length ? "Deselect all" : "Select all"}
                </button>
              )}
              <button
                type="button"
                className="btn ghost slim !py-1 !text-xs"
                onClick={() => setShowAddRole((v) => !v)}
              >
                <Plus size={12} /> {showAddRole ? "Hide quick-add" : "Add New Strategic Role"}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {roles.map((r) => {
              const on = selectedRoleIds.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() =>
                    setSelectedRoleIds((prev) => (on ? prev.filter((id) => id !== r.id) : [...prev, r.id]))
                  }
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    on
                      ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]"
                      : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]"
                  }`}
                >
                  {on ? "✓ " : "+ "}
                  {r.title}
                </button>
              );
            })}
            {roles.length === 0 && (
              <p className="text-xs text-[var(--muted)]">No strategic roles yet — add your first strategic role below.</p>
            )}
          </div>

          {showAddRole && (
            <div className="mt-2 grid gap-2 rounded-xl border border-dashed border-[var(--primary)]/40 bg-[color-mix(in_oklab,var(--primary)_5%,var(--surface))] p-3 sm:grid-cols-3">
              <input
                className="field text-xs"
                value={newRoleTitle}
                onChange={(e) => setNewRoleTitle(e.target.value)}
                placeholder="New strategic role (e.g. Head of Finance)"
              />
              <select
                className="field text-xs"
                value={newRoleUnitId}
                onChange={(e) => setNewRoleUnitId(e.target.value)}
                aria-label="Unit for new strategic role"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
              <div className="flex gap-1.5">
                <select
                  className="field flex-1 text-xs"
                  value={newRoleHolderId}
                  onChange={(e) => setNewRoleHolderId(e.target.value)}
                  aria-label="Current holder"
                >
                  <option value="">Holder (optional)</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>{fullName(p)}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={addingRole || newRoleTitle.trim().length < 2}
                  onClick={() => void handleQuickAddStrategicRole()}
                  className="btn slim shrink-0 !px-3"
                >
                  {addingRole ? "Adding…" : "Add"}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
              Candidate Readiness Indicators (Does the person have the skill etc. for the role?)
            </p>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Pick from your organisation&apos;s saved indicators or add new ones. Saved indicators automatically appear here for future cycles.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {availableIndicatorBank.map((preset) => {
              const active = indicators.some((i) => i.label.toLowerCase() === preset.label.toLowerCase());
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => togglePreset(preset)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                      : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--primary)]/50"
                  }`}
                >
                  {active ? "✓ " : "+ "}
                  {preset.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              className="field max-w-[10rem] text-xs"
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value as CycleIndicatorCategory)}
              aria-label="Indicator category"
            >
              <option value="skill">Skill</option>
              <option value="competency">Competency</option>
              <option value="qualification">Qualification</option>
              <option value="experience">Experience</option>
              <option value="performance">Performance</option>
              <option value="leadership">Leadership</option>
            </select>
            <input
              className="field w-full min-w-0 flex-1 text-xs sm:min-w-[200px]"
              value={customIndicator}
              onChange={(e) => setCustomIndicator(e.target.value)}
              placeholder="Add custom indicator (e.g. Has credit risk certification)"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomIndicator();
                }
              }}
            />
            <button type="button" className="btn ghost slim" onClick={addCustomIndicator}>
              <Plus size={13} /> Add Indicator
            </button>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 rounded accent-[var(--primary)]"
              checked={saveIndicatorsAsDefault}
              onChange={(e) => setSaveIndicatorsAsDefault(e.target.checked)}
            />
            Save selected indicators to organisation presets so they automatically appear in future cycles
          </label>
          {indicators.length > 0 && (
            <ul className="space-y-1.5">
              {indicators.map((ind) => (
                <li key={ind.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs">
                  <span className="flex items-center gap-2">
                    <span className="pill info capitalize">{ind.category}</span>
                    <span className="font-medium">{ind.label}</span>
                  </span>
                  <button
                    type="button"
                    className="icon-btn grid h-6 w-6"
                    aria-label={`Remove ${ind.label}`}
                    onClick={() => setIndicators((prev) => prev.filter((item) => item.id !== ind.id))}
                  >
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 px-3.5 py-2 text-xs text-[var(--muted)]">
          {directApprover
            ? "Admin & HR plans activate immediately as Approved (no extra approval step required)."
            : "Plans created by Branch or Regional leadership are automatically submitted to HR / Executive for approval."}
        </p>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" className="btn ghost slim" disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn slim" disabled={saving}>
            {saving ? "Creating cycle…" : directApprover ? "Create & Activate Plan" : "Submit Plan for Approval"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Register({ people, onNext }: { people: ReturnType<typeof activePeopleInScope>; onNext?: () => void }) {
  const { data } = useWorkspace();
  const openProfile = useProfile();
  const active = people.filter((person) => person.status !== "separated");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--muted)]">HR registers the person first: history, qualifications, skills, department, and live completed tasks. Succession reads that real record automatically — it does not invent scores.</p>
        {onNext && (
          <button type="button" className="btn slim shrink-0" onClick={onNext}>
            Continue to 02 Strategic Roles →
          </button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {active.slice(0, 9).map((person) => {
          const unit = data.units.find((item) => item.id === person.unitId);
          const pTasks = (data.tasks ?? []).filter((t) => t.assigneePersonId === person.id);
          const pTasksDone = pTasks.filter((t) => t.status === "completed").length;
          const pKpis = data.kpis.filter((k) => k.personId === person.id).length;
          return (
            <button key={person.id} type="button" className="person-card text-left" onClick={() => openProfile(person.id)}>
              <div className="flex items-center gap-3">
                <Face name={fullName(person)} src={person.avatarDataUrl} size={46} />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{fullName(person)}</p>
                  <p className="truncate text-xs text-[var(--muted)]">{person.title} · {unit?.name}</p>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[0.7rem]">
                <span className={`pill ${pTasksDone > 0 ? "ok" : "muted"}`}>
                  Tasks: {pTasks.length > 0 ? `${pTasksDone}/${pTasks.length} done` : "None yet"}
                </span>
                <span className={`pill ${pKpis > 0 ? "info" : "muted"}`}>
                  KPIs: {pKpis}
                </span>
              </div>
              <p className="mt-2 text-xs">Skills: {person.skills.join(", ") || "None recorded"}</p>
              <p className="mt-1 text-xs">Qualifications: {person.credentials.map((item) => `${item.label} (${item.status})`).join(", ") || "None"}</p>
              {person.history?.[0] && <p className="mt-1 text-xs text-[var(--muted)]">Since {person.history[0].from}: {person.history.map((stint) => stint.title).join(" → ")}</p>}
            </button>
          );
        })}
      </div>
      {active.length === 0 && (
        <p className="text-sm text-[var(--muted)]">No active employees in the register yet. Add or import staff to begin succession planning.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Link href="/app/people" className="btn ghost slim">Open the employee register</Link>
        <Link href="/app/tasks" className="btn ghost slim">Assign &amp; track tasks</Link>
      </div>
    </div>
  );
}

function Critical({ role, edit, onSave, onNext }: { role: CriticalRole; edit: boolean; onSave: (result: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot }) => void; onNext?: () => void }) {
  const { data } = useWorkspace();
  const holder = data.people.find((person) => person.id === role.holderId);
  return (
    <div className="space-y-4">
      <article className="glass p-4">
        <p className="text-xs uppercase tracking-wider text-[var(--muted)]">Impact {role.impact} · vacancy risk {role.vacancy} · risk index {riskIndex(role)}</p>
        <h2 className="mt-1 text-xl font-semibold">{role.title}</h2>
        <p className="text-sm text-[var(--muted)]">{holder ? `Held by ${fullName(holder)}` : "Vacant"} · {data.units.find((unit) => unit.id === role.unitId)?.name}</p>
        <p className="mt-3 text-sm">A position is critical when operations or leadership fail if it is empty. The profile below is the approved bar. People are measured against it.</p>
        {onNext && (
          <button type="button" className="btn slim mt-3" onClick={onNext}>
            Continue to 03 Nominate →
          </button>
        )}
      </article>
      <div className="glass overflow-auto p-4">
        <table className="stat-table">
          <thead><tr><th>Requirement</th><th>Kind</th><th>Required level</th><th>Weight</th></tr></thead>
          <tbody>
            {(role.requirements ?? []).map((item) => (
              <tr key={item.key}>
                <td>{item.label}</td>
                <td>{item.kind}</td>
                <td>{item.required === "required" ? "Required" : LEVEL_LABEL[item.required]}</td>
                <td>{item.weight}</td>
              </tr>
            ))}
            {(role.requirements ?? []).length === 0 && <tr><td colSpan={4}>No profile yet. Readiness cannot be calculated.</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && (
        <form className="stack-actions glass grid gap-2 p-4 sm:grid-cols-2" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          addRequirementAction(role.id, String(form.get("label")), form.get("kind") === "qualification" ? "qualification" : "competency", String(form.get("required")), Number(form.get("weight"))).then(onSave);
          event.currentTarget.reset();
        }}>
          <input name="label" className="field" placeholder="Competency or qualification" required />
          <select name="kind" className="field" defaultValue="competency">
            <option value="competency">Competency</option>
            <option value="qualification">Qualification</option>
          </select>
          <select name="required" className="field" defaultValue="advanced">
            {LEVELS.map((level) => <option key={level} value={level}>{LEVEL_LABEL[level]}</option>)}
          </select>
          <input name="weight" type="number" min={5} max={80} defaultValue={15} className="field" aria-label="Weight" />
          <button className="btn sm:col-span-2">Add to the position profile</button>
        </form>
      )}
    </div>
  );
}

function Nominate({
  role,
  edit,
  onSave,
  onOpenSelector,
  onAssessPerson,
  onNext,
}: {
  role: CriticalRole;
  edit: boolean;
  onSave: (result: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot }) => void;
  onOpenSelector?: () => void;
  onAssessPerson?: (personId: string) => void;
  onNext?: () => void;
}) {
  const { data } = useWorkspace();
  const matches = matchSuccessor(data, role);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <article className="glass p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">On the slate ({role.successors.length})</h2>
          <div className="flex flex-wrap gap-1.5">
            {onOpenSelector && (
              <button type="button" className="btn ghost slim" onClick={onOpenSelector}>
                04 AI Selector →
              </button>
            )}
            {onNext && role.successors.length > 0 && (
              <button type="button" className="btn slim" onClick={onNext}>
                05 Assess →
              </button>
            )}
          </div>
        </div>
        <p className="mt-1 text-sm text-[var(--muted)]">A name here is a candidate. Click Assess on any nominee to evaluate their competencies.</p>
        <ul className="mt-3 space-y-3 text-sm">
          {role.successors.map((row) => {
            const person = data.people.find((item) => item.id === row.personId);
            return (
              <li key={row.personId} className="rounded-xl border border-[var(--line)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{fullName(person)}</p>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">{row.provisional ? "Nominated — awaiting assessment" : LABELS[row.readiness]}</p>
                  </div>
                  {onAssessPerson && person && (
                    <button
                      type="button"
                      className="btn ghost slim !text-xs"
                      onClick={() => onAssessPerson(person.id)}
                    >
                      Assess {person.firstName} →
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-[var(--muted)]">{row.note}</p>
              </li>
            );
          })}
          {role.successors.length === 0 && <li className="text-[var(--danger)]">Nobody is nominated for this position yet. Nominate a recommended candidate or run the AI Selector.</li>}
        </ul>
      </article>
      <article className="glass p-4">
        <h2 className="font-semibold">AI Cross-Department Recommendations</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">AI evaluates employees across ALL departments based on their competencies, skills, performance, and credentials. A human still confirms every nomination.</p>
        <ul className="mt-3 space-y-3 text-sm">
          {matches.map((row) => {
            const deptName = data.units.find((u) => u.id === row.person.unitId)?.name ?? "Organisation";
            return (
              <li key={row.person.id} className="rounded-xl border border-[var(--line)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold">{fullName(row.person)}</span>
                    <span className="pill muted text-[0.68rem]">{deptName}</span>
                    {row.crossDepartment && <span className="pill info text-[0.68rem]">Cross-Department</span>}
                  </div>
                  <span className="pill ok">{row.score}% fit</span>
                </div>
                {row.matchedCompetencies.length > 0 && (
                  <p className="mt-1.5 text-xs font-medium text-[var(--primary)]">
                    Matching competencies: {row.matchedCompetencies.join(", ")}
                  </p>
                )}
                <p className="mt-1 text-[var(--muted)]">{row.reasons.join(" ")}</p>
                {edit && !role.successors.some((item) => item.personId === row.person.id) && (
                  <button type="button" className="btn slim mt-3" onClick={() => onSave(nominateSuccessorAction(role.id, row.person.id, row.reasons[0] ?? "Nominated based on competency fit."))}>Nominate</button>
                )}
              </li>
            );
          })}
        </ul>
      </article>
    </div>
  );
}

function Assess({
  role,
  edit,
  approve,
  focusPersonId,
  onSave,
  onOpenNominate,
  onOpenSelector,
  onNext,
}: {
  role: CriticalRole;
  edit: boolean;
  approve: boolean;
  focusPersonId?: string;
  onSave: (result: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot }) => void;
  onOpenNominate?: () => void;
  onOpenSelector?: () => void;
  onNext?: () => void;
}) {
  const { data } = useWorkspace();
  const shortlisted = role.successors
    .map((row, idx) => {
      const candidate = data.people.find((p) => p.id === row.personId && p.status !== "separated");
      if (!candidate) return null;
      return { successor: row, person: candidate, rank: row.rank ?? idx + 1 };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const [personId, setPersonId] = useState(focusPersonId || shortlisted[0]?.person.id || "");
  useEffect(() => {
    if (focusPersonId && shortlisted.some((s) => s.person.id === focusPersonId)) {
      setPersonId(focusPersonId);
    } else if (!shortlisted.some((s) => s.person.id === personId)) {
      setPersonId(shortlisted[0]?.person.id ?? "");
    }
  }, [focusPersonId, personId, shortlisted]);

  const activeEntry = shortlisted.find((item) => item.person.id === personId) ?? shortlisted[0];
  const person = activeEntry?.person;
  const competencies = (role.requirements ?? []).filter((item) => item.kind === "competency");
  const qualifications = (role.requirements ?? []).filter((item) => item.kind === "qualification");
  const ratings = (data.competencyRatings ?? []).filter((rating) => rating.roleId === role.id && rating.personId === person?.id);
  const allRatedApproved =
    competencies.length > 0 &&
    competencies.every((req) => ratings.some((r) => r.key === req.key && r.status === "approved"));

  if (shortlisted.length === 0 || !person) {
    return (
      <div className="glass space-y-3 rounded-2xl border border-dashed border-[var(--line)] p-6 text-center">
        <p className="text-sm font-semibold text-[var(--ink)]">
          No shortlisted candidates to assess for {role.title} yet.
        </p>
        <p className="mx-auto max-w-lg text-xs text-[var(--muted)]">
          Only candidates shortlisted on this strategic role&apos;s slate appear here. Nominate successors in Step 03 or select finalists with the AI Selector in Step 04 first.
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          {onOpenNominate && (
            <button type="button" className="btn slim" onClick={onOpenNominate}>
              Go to 03 Nominate →
            </button>
          )}
          {onOpenSelector && (
            <button type="button" className="btn ghost slim" onClick={onOpenSelector}>
              Open 04 AI Selector →
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[var(--ink)]">
            Shortlisted Candidates for {role.title} ({shortlisted.length})
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {approve
              ? "Click a shortlisted candidate card below to assess their competencies. As Admin/HR, your ratings are approved automatically."
              : "Click a shortlisted candidate card below to assess their competencies. Manager ratings save as drafts for HR/Executive approval."}
          </p>
        </div>
      </div>

      {/* Shortlisted Candidate Cards Grid (replaces dropdown) */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shortlisted.map(({ person: cand, successor, rank }) => {
          const isSelected = cand.id === person.id;
          const candRatings = (data.competencyRatings ?? []).filter(
            (r) => r.roleId === role.id && r.personId === cand.id,
          );
          const ratedCount = competencies.filter((req) => candRatings.some((r) => r.key === req.key)).length;
          const approvedCount = competencies.filter((req) =>
            candRatings.some((r) => r.key === req.key && r.status === "approved"),
          ).length;
          const pct = competencies.length > 0 ? Math.round((ratedCount / competencies.length) * 100) : 0;
          const complete = competencies.length > 0 && approvedCount === competencies.length;
          const unitName = data.units.find((u) => u.id === cand.unitId)?.name ?? "Organisation";
          const assessmentPreview = assessSuccessor(role, cand, data.competencyRatings ?? []);

          return (
            <button
              key={cand.id}
              type="button"
              onClick={() => setPersonId(cand.id)}
              aria-pressed={isSelected}
              className={`group flex flex-col justify-between rounded-2xl border-2 p-4 text-left transition ${
                isSelected
                  ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_9%,var(--surface))] shadow-md"
                  : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/50 hover:shadow-sm"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <Face name={fullName(cand)} src={cand.avatarDataUrl} sex={cand.sex} size={46} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-[var(--bg)] px-1.5 py-0.5 text-[0.65rem] font-bold text-[var(--muted)]">
                          #{rank}
                        </span>
                        <p className="truncate text-sm font-bold text-[var(--ink)]">{fullName(cand)}</p>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{cand.title}</p>
                      <p className="truncate text-[0.7rem] font-medium text-[var(--primary)]">{unitName}</p>
                    </div>
                  </div>
                  {isSelected && (
                    <span className="pill ok shrink-0 text-[0.65rem]">Assessing</span>
                  )}
                </div>

                {successor.note && (
                  <p className="mt-2.5 line-clamp-2 text-xs text-[var(--muted)]">{successor.note}</p>
                )}
              </div>

              <div className="mt-3.5 space-y-2 border-t border-[var(--line)] pt-2.5">
                <div className="flex items-center justify-between gap-2 text-[0.72rem]">
                  <span className="font-semibold text-[var(--ink)]">
                    {competencies.length > 0
                      ? `${ratedCount}/${competencies.length} competencies rated`
                      : "No competency criteria yet"}
                  </span>
                  <span className={`pill text-[0.66rem] ${complete ? "ok" : ratedCount > 0 ? "info" : "wait"}`}>
                    {complete
                      ? `✓ ${assessmentPreview.fit}% fit`
                      : ratedCount > 0
                        ? `${approvedCount}/${competencies.length} approved`
                        : "Pending"}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      background: complete ? "var(--accent)" : "var(--primary)",
                    }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Shortlisted Candidate Competency Assessment Workspace */}
      <div className="space-y-4 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3.5">
          <div className="flex items-center gap-3">
            <Face name={fullName(person)} src={person.avatarDataUrl} sex={person.sex} size={44} />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                Competency Assessment · {role.title}
              </p>
              <h3 className="text-base font-bold text-[var(--ink)]">
                {fullName(person)} <span className="font-normal text-[var(--muted)]">· {person.title}</span>
              </h3>
            </div>
          </div>
          {allRatedApproved ? (
            <span className="pill ok">✓ All competencies rated &amp; approved</span>
          ) : (
            <span className="pill wait">
              {ratings.length}/{competencies.length} rated
            </span>
          )}
        </div>

        <div className="grid gap-3">
          {competencies.map((requirement) => {
            const rating = ratings.find((item) => item.key === requirement.key);
            return (
              <article key={requirement.key} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4">
                <div>
                  <p className="font-semibold text-sm">{requirement.label}</p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    Required: <strong className="text-[var(--ink)]">{requirement.required === "required" ? "Required" : LEVEL_LABEL[requirement.required]}</strong>
                    {" · "}
                    Current:{" "}
                    <span className={rating?.status === "approved" ? "font-semibold text-[var(--success)]" : "font-medium"}>
                      {rating ? `${LEVEL_LABEL[rating.level]} (${rating.status})` : "Not rated yet"}
                    </span>
                  </p>
                </div>
                {edit && (
                  <select
                    className="field max-w-[13rem]"
                    aria-label={requirement.label}
                    value={rating?.level ?? ""}
                    onChange={(event) =>
                      rateCompetencyAction(role.id, person.id, requirement.key, event.target.value as CompetencyLevel).then(onSave)
                    }
                  >
                    <option value="" disabled>Choose a level…</option>
                    {LEVELS.map((level) => (
                      <option key={level} value={level}>{LEVEL_LABEL[level]}</option>
                    ))}
                  </select>
                )}
              </article>
            );
          })}
          {competencies.length === 0 && (
            <p className="text-sm text-[var(--muted)]">
              Add competency requirements in Step 02 Strategic Roles to rate {person.firstName}.
            </p>
          )}
        </div>

        {qualifications.length > 0 && (
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4 text-sm">
            <p className="font-semibold">Qualifications on the employee register</p>
            <ul className="mt-2 space-y-1 text-xs">
              {qualifications.map((item) => {
                const credential = person.credentials.find((row) => row.key === item.key);
                return (
                  <li key={item.key} className="flex items-center justify-between gap-2">
                    <span>{item.label}</span>
                    <span className={`pill ${credential?.status === "valid" ? "ok" : "wait"}`}>
                      {credential ? credential.status : "not held"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </article>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {approve && !allRatedApproved && competencies.length > 0 && (
            <button type="button" className="btn" onClick={() => approveAssessmentAction(role.id, person.id).then(onSave)}>
              Approve {person.firstName}&apos;s Assessment
            </button>
          )}
          {onNext && (
            <button type="button" className="btn slim" onClick={onNext}>
              Continue to 06 Readiness →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Readiness({ role, approve, onSave, onNext, onAppoint }: { role: CriticalRole; approve: boolean; onSave: (result: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot }) => void; onNext?: () => void; onAppoint?: () => void }) {
  const { data } = useWorkspace();
  const rows = useMemo(() => role.successors.map((successor) => {
    const person = data.people.find((item) => item.id === successor.personId);
    if (!person) return null;
    const result = assessSuccessor(role, person, data.competencyRatings ?? []);
    return { person, successor, result };
  }).filter((row): row is NonNullable<typeof row> => Boolean(row)), [data.competencyRatings, data.people, role]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--muted)]">The percentage is evidence. The class is the rule: Ready now means every requirement is met, 1–2 years means no gap larger than one level, and 3–5 years means a competency is two or more levels short. HR records the class. The form does not assign it on nomination.</p>
      <div className="glass overflow-auto p-4">
        <table className="stat-table">
          <thead>
            <tr><th>Employee</th><th>Fit</th><th>Readiness</th><th>What to improve</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map(({ person, successor, result }) => (
              <tr key={person.id}>
                <td>
                  <strong>{fullName(person)}</strong>
                  {successor.provisional && <span className="mt-1 block text-xs text-[var(--muted)]">Slate not yet recorded</span>}
                </td>
                <td>
                  {result.complete ? `${result.fit}%` : "—"}
                  {result.complete && <span className="fit"><i style={{ width: `${result.fit}%` }} /></span>}
                </td>
                <td><span className={`ready ready-${result.readiness}`}>{LABELS[result.readiness]}</span></td>
                <td className="max-w-xs text-sm">{result.gaps.length ? result.gaps.map((gap) => `${gap.label}: ${gap.actual} → ${gap.required}`).join("; ") : result.reason}</td>
                <td>
                  {approve && result.complete && (successor.provisional || successor.readiness !== result.readiness) && (
                    <button className="btn slim" onClick={() => applyReadinessAction(role.id, person.id).then(onSave)}>Record</button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5}>Nominate and assess people before readiness can be shown.</td></tr>}
          </tbody>
        </table>
      </div>
      {rows[0] && (
        <div className="grid gap-3 lg:grid-cols-3">
          {rows.map(({ person, result }) => (
            <article key={person.id} className="person-card">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold">{fullName(person)}</h3>
                <span className={`ready ready-${result.readiness}`}>{LABELS[result.readiness]}</span>
              </div>
              <p className="mt-2 text-sm text-[var(--muted)]">{result.reason}</p>
              <ul className="mt-3 space-y-1 text-sm">
                {result.rows.map((row) => (
                  <li key={row.key} className={row.met ? "" : "text-[var(--danger)]"}>{row.label}: {row.actual} {row.met ? "meets" : `needs ${row.required}`}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {onNext && <button type="button" className="btn slim" onClick={onNext}>Continue to 07 Develop →</button>}
        {onAppoint && <button type="button" className="btn ghost slim" onClick={onAppoint}>Go to 09 Appoint →</button>}
      </div>
    </div>
  );
}

function Develop({ role, edit, onSave, onNext }: { role: CriticalRole; edit: boolean; onSave: (result: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot }) => void; onNext?: () => void }) {
  const { data, copy } = useWorkspace();
  const [selectedPlans, setSelectedPlans] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const plans = (data.developmentPlans ?? []).filter((plan) => plan.roleId === role.id);
  const validPlans = selectedPlans.filter((id) => plans.some((p) => p.id === id));
  const people = role.successors.map((row) => data.people.find((person) => person.id === row.personId)).filter((person): person is NonNullable<typeof person> => Boolean(person));
  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--muted)]">Plans exist for the gaps: training, mentorship, a certification, or a leadership assignment. Progress is reviewed. It does not rewrite the readiness class.</p>
      {edit && plans.length > 0 && (
        <BulkActionBar
          selectedCount={validPlans.length}
          totalCount={plans.length}
          allSelected={validPlans.length === plans.length}
          onToggleAll={() => setSelectedPlans(validPlans.length === plans.length ? [] : plans.map((p) => p.id))}
          onClear={() => setSelectedPlans([])}
          deleting={deleting}
          onDelete={async () => {
            if (!(await confirmDialog(`Delete ${validPlans.length} development plan(s)?`))) return;
            setDeleting(true);
            const result = await deleteEntriesAction("developmentPlan", validPlans);
            setDeleting(false);
            setSelectedPlans([]);
            onSave(result);
          }}
        />
      )}
      <div className="grid gap-3">
        {plans.map((plan) => {
          const person = data.people.find((item) => item.id === plan.personId);
          return (
            <article key={plan.id} className="glass p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  {edit && (
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                      checked={validPlans.includes(plan.id)}
                      onChange={() => setSelectedPlans((prev) => prev.includes(plan.id) ? prev.filter((id) => id !== plan.id) : [...prev, plan.id])}
                      aria-label={`Select plan ${plan.title}`}
                    />
                  )}
                  <div>
                    <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{plan.kind} · {fullName(person)}</p>
                    <h3 className="font-semibold">{plan.title}</h3>
                  </div>
                </div>
                <span className="chip text-xs">{plan.status.replace("_", " ")} · {plan.progress}%</span>
              </div>
              <span className="fit mt-3"><i style={{ width: `${plan.progress}%` }} /></span>
              {plan.due && <p className="mt-2 text-xs text-[var(--muted)]">Due {plan.due}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {edit && plan.progress < 100 && <button type="button" className="btn ghost slim" onClick={() => advanceDevelopmentAction(plan.id).then(onSave)}>Record progress</button>}
                {edit && (
                  <button type="button" className="btn ghost slim" onClick={() => deleteEntryAction("developmentPlan", plan.id).then(onSave)}>
                    {copy("ui.delete")}
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {plans.length === 0 && <p className="text-sm text-[var(--muted)]">No development plan for this position yet.</p>}
      </div>
      {edit && people[0] && (
        <form className="stack-actions glass grid gap-2 p-4" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const kind = String(form.get("kind")) as "training" | "mentorship" | "certification" | "assignment";
          addDevelopmentPlanAction(role.id, String(form.get("personId")), kind, String(form.get("title"))).then(onSave);
          event.currentTarget.reset();
        }}>
          <select name="personId" className="field">{people.map((person) => <option key={person.id} value={person.id}>{fullName(person)}</option>)}</select>
          <select name="kind" className="field">
            <option value="training">Training</option>
            <option value="mentorship">Mentorship</option>
            <option value="certification">Certification</option>
            <option value="assignment">Leadership assignment</option>
          </select>
          <input name="title" className="field" placeholder="What they will do to close the gap" required />
          <button className="btn">Add development plan</button>
        </form>
      )}
      <TransferTaskList role={role} people={people} edit={edit} onSave={onSave} />
      {onNext && (
        <div className="flex justify-end">
          <button type="button" className="btn slim" onClick={onNext}>Continue to 08 Monitor →</button>
        </div>
      )}
    </div>
  );
}

function TransferTaskList({ role, people, edit, onSave }: { role: CriticalRole; people: Snapshot["people"]; edit: boolean; onSave: (result: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot }) => void }) {
  const { data, copy } = useWorkspace();
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const tasks = data.transfers.filter((task) => task.roleId === role.id);
  const valid = selected.filter((id) => tasks.some((t) => t.id === id));
  return (
      <section className="glass p-4">
        <h2 className="font-semibold">Knowledge to hand over</h2>
        {edit && tasks.length > 0 && (
          <div className="mt-3">
            <BulkActionBar
              selectedCount={valid.length}
              totalCount={tasks.length}
              allSelected={valid.length === tasks.length}
              onToggleAll={() => setSelected(valid.length === tasks.length ? [] : tasks.map((t) => t.id))}
              onClear={() => setSelected([])}
              deleting={deleting}
              onDelete={async () => {
                if (!(await confirmDialog(`Delete ${valid.length} handover task(s)?`))) return;
                setDeleting(true);
                const result = await deleteEntriesAction("transfer", valid);
                setDeleting(false);
                setSelected([]);
                onSave(result);
              }}
            />
          </div>
        )}
        <ul className="mt-3 space-y-2 text-sm">
          {tasks.map((task) => (
            <li key={task.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                {edit && (
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded accent-[var(--primary)]"
                    checked={valid.includes(task.id)}
                    onChange={() => setSelected((prev) => prev.includes(task.id) ? prev.filter((id) => id !== task.id) : [...prev, task.id])}
                    aria-label={`Select task ${task.task}`}
                  />
                )}
                <span style={{ textDecoration: task.done ? "line-through" : undefined }}>{task.task} · {fullName(data.people.find((person) => person.id === task.personId))}</span>
              </span>
              <span className="flex gap-2">
                {edit && <button className="btn ghost slim" onClick={() => toggleTransferAction(task.id).then(onSave)}>{task.done ? "Reopen" : "Done"}</button>}
                {edit && <button type="button" className="btn ghost slim" onClick={() => deleteEntryAction("transfer", task.id).then(onSave)}>{copy("ui.delete")}</button>}
              </span>
            </li>
          ))}
        </ul>
        {edit && people.length > 0 && (
          <form className="stack-actions mt-3 grid gap-2 sm:grid-cols-[12rem_1fr_auto]" onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            addTransferAction(role.id, String(form.get("personId")), String(form.get("task"))).then(onSave);
            event.currentTarget.reset();
          }}>
            <select name="personId" className="field" required defaultValue={role.successors[0]?.personId ?? people[0]?.id}>{people.map((person) => <option key={person.id} value={person.id}>{fullName(person)}</option>)}</select>
            <input name="task" className="field" placeholder="What must they be able to do alone?" required />
            <button className="btn">{copy("ui.addTask")}</button>
          </form>
        )}
      </section>
  );
}

function Appoint({ role, approve, onSave }: { role: CriticalRole; approve: boolean; onSave: (result: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot }) => void }) {
  const { data } = useWorkspace();
  const appointment = (data.appointments ?? []).find((item) => item.roleId === role.id);
  const holder = data.people.find((person) => person.id === role.holderId);
  return (
    <div className="space-y-4">
      <article className="glass p-4">
        <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{appointment?.status.replace("_", " ") ?? "No case yet"}</p>
        <h2 className="mt-1 text-xl font-semibold">{role.title}</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">{holder ? `Current holder: ${fullName(holder)}` : "The position is vacant."} {appointment?.note}</p>
      </article>
      <div className="grid gap-3 md:grid-cols-2">
        {role.successors.map((row) => {
          const person = data.people.find((item) => item.id === row.personId);
          if (!person) return null;
          const result = assessSuccessor(role, person, data.competencyRatings ?? []);
          const qualified = !row.provisional && row.readiness === "ready_now" && result.readiness === "ready_now";
          return (
            <article key={row.personId} className="person-card">
              <p className="font-semibold">{fullName(person)}</p>
              <p className="mt-1 text-sm">{qualified ? "Meets Ready now. Eligible for appointment." : result.reason}</p>
              {approve && qualified && appointment?.appointedId !== person.id && (
                <button className="btn slim mt-3" onClick={() => appointPersonAction(role.id, person.id).then(onSave)}>Approve appointment</button>
              )}
              {appointment?.appointedId === person.id && <p className="mt-3 text-sm font-semibold text-[var(--success)]">Appointed</p>}
            </article>
          );
        })}
      </div>
      {role.successors.length === 0 && <p className="text-sm text-[var(--danger)]">There is nobody to review. Nomination and assessment come first.</p>}
    </div>
  );
}

function Monitor({ roles, onPick, onJumpStep }: { roles: CriticalRole[]; onPick: (id: string) => void; onJumpStep?: (target: (typeof STEPS)[number]["id"]) => void }) {
  const { data, user, copy, pack, setData } = useWorkspace();
  const ladder = visiblePulses(data, user);
  const [panel, setPanel] = useState("Horizon");
  const [boxError, setBoxError] = useState("");
  const people = activePeopleInScope(data, user);
  const edit = can(user.role, "succession.edit") && user.role !== "auditor";
  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--muted)]">Review coverage, the command chain and the plans that are still open. An update to an assessment is how a class changes.</p>
      <div className="tab-row" role="tablist">
        {["Horizon", "Cascade", "Pipeline", "9-box"].map((name) => (
          <button key={name} className={panel === name ? "tab on" : "tab"} onClick={() => setPanel(name)}>{name === "9-box" ? copy("ui.tab.nine") : name === "Horizon" ? copy("ui.tab.horizon") : name === "Cascade" ? copy("ui.tab.cascade") : copy("ui.tab.pipeline")}</button>
        ))}
      </div>
      {panel === "Horizon" && <Horizon roles={roles} onPick={onPick} onJumpStep={onJumpStep} />}
      {panel === "Cascade" && (
        <div className="space-y-3">
          <p className="text-sm text-[var(--muted)]">A parent row is the sum of the units under it.</p>
          <Cascade pulses={ladder} />
        </div>
      )}
      {panel === "Pipeline" && (
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          {pipeline(data, pack.careerLadder).map((rung) => (
            <article key={rung.title} className="glass p-4">
              <h2 className="text-sm font-semibold">{rung.title}</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {rung.people.map((person) => <li key={person.id}>{fullName(person)}</li>)}
                {rung.people.length === 0 && <li className="text-[var(--muted)]">Empty rung</li>}
              </ul>
            </article>
          ))}
        </div>
      )}
      {panel === "9-box" && (
        <div className="glass overflow-auto p-4">
          {boxError && <p className="mb-3 text-sm text-[var(--danger)]">{boxError}</p>}
          <div className="grid min-w-[640px] grid-cols-[80px_repeat(3,1fr)] gap-2">
            <div />
            {BANDS.map((band) => <div key={band} className="text-center text-xs uppercase tracking-wider text-[var(--muted)]">Potential {band}</div>)}
            {[...BANDS].reverse().map((performance) => (
              <div key={performance} className="contents">
                <div className="text-xs uppercase tracking-wider text-[var(--muted)]">Perf {performance}</div>
                {BANDS.map((potential) => {
                  const placed = data.nineBox.filter((box) => box.performance === performance && box.potential === potential && people.some((person) => person.id === box.personId));
                  return (
                    <div key={performance + potential} className="seat min-h-28 p-2">
                      {placed.map((box) => (
                        <div key={box.personId} className="mb-2 text-sm">
                          <p className="font-semibold">{fullName(data.people.find((person) => person.id === box.personId))}</p>
                          <p className="text-xs text-[var(--muted)]">{box.note}</p>
                          {edit && (
                            <div className="mt-1 flex flex-wrap gap-2 text-xs">
                              <button type="button" className="underline" onClick={() => {
                                const next = performance === "low" ? "medium" : performance === "medium" ? "high" : "low";
                                moveNineBoxAction(box.personId, next, potential).then((result) => {
                                  if (result.ok && result.snapshot) { setBoxError(""); setData(result.snapshot); }
                                  else setBoxError(result.error ?? "Could not update 9-box placement.");
                                });
                              }}>Move perf</button>
                              <button type="button" className="underline" onClick={() => {
                                const nextPot = potential === "low" ? "medium" : potential === "medium" ? "high" : "low";
                                moveNineBoxAction(box.personId, performance, nextPot).then((result) => {
                                  if (result.ok && result.snapshot) { setBoxError(""); setData(result.snapshot); }
                                  else setBoxError(result.error ?? "Could not update 9-box placement.");
                                });
                              }}>Move potential</button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Horizon({ roles, onPick, onJumpStep }: { roles: CriticalRole[]; onPick: (id: string) => void; onJumpStep?: (target: (typeof STEPS)[number]["id"]) => void }) {
  const { data } = useWorkspace();
  const horizon = readinessHorizon(roles);
  const critical = roles.filter((role) => role.impact >= 3);
  const [chairId, setChairId] = useState("");
  const picked = critical.find((role) => role.id === chairId) ?? critical.find(isSinglePoint) ?? critical[0];
  const chain = picked ? commandChain(data, picked.unitId) : [];
  const acting = picked ? actingToday(picked, data.people) : null;
  function choose(id: string) {
    setChairId(id);
    onPick(id);
  }
  return (
    <div className="space-y-4">
      <div className="horizon">
        {LANES.map((lane) => (
          <section key={lane.key} className={`lane lane-${lane.key}`}>
            <p className="lane-count">{horizon[lane.key]}</p>
            <h2>{lane.title}</h2>
            <p>{lane.hint}</p>
            <ul>
              {critical.filter((role) => bestLane(role) === lane.key).map((role) => (
                <li key={role.id}>
                  <button type="button" className={picked?.id === role.id ? "on" : ""} onClick={() => choose(role.id)}>{role.title}</button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {picked && (
        <article className="glass slate">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="kicker">Command chain</p>
              <h2 className="mt-1 text-xl font-semibold">{picked.title}</h2>
              <p className="text-sm text-[var(--muted)]">Impact {picked.impact} × vacancy {picked.vacancy} · bench {benchScore(picked)}</p>
            </div>
            {isSinglePoint(picked) && <span className="chip text-xs" style={{ color: "var(--danger)" }}>Single point</span>}
            {hasReadyNow(picked) && <span className="chip text-xs">Covered</span>}
          </div>
          <ol className="chain">
            {chain.map((step, index) => (
              <li key={step.id}>
                <span className="chain-index">{index + 1}</span>
                <span><strong>{step.name}</strong><em>{step.kind} · {step.head}</em></span>
              </li>
            ))}
          </ol>
          <ul className="mt-4 space-y-2 text-sm">
            <li>If the holder is away today: <strong>{acting ? fullName(acting) : "Nobody is ready now"}</strong></li>
            {picked.successors.filter((row) => !row.provisional).map((row) => {
              const person = data.people.find((item) => item.id === row.personId);
              const gaps = person ? credentialGaps(person) : [];
              return <li key={row.personId}><span className="chip">{LABELS[row.readiness]}</span> {fullName(person)}{gaps.length > 0 ? ` · ${gaps.map((gap) => gap.label).join(", ")}` : ""}</li>;
            })}
          </ul>
          {onJumpStep && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn ghost slim" onClick={() => onJumpStep("nominate")}>Nominate for {picked.title}</button>
              <button type="button" className="btn ghost slim" onClick={() => onJumpStep("assess")}>Assess</button>
              <button type="button" className="btn slim" onClick={() => onJumpStep("appoint")}>Go to 09 Appoint →</button>
            </div>
          )}
        </article>
      )}
    </div>
  );
}
