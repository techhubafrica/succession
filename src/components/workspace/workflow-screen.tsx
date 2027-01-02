"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  GitBranch,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Users,
  Workflow,
} from "lucide-react";
import { decideLeaveAction, decidePromotionAction, saveWorkflowAction } from "@/lib/actions";
import {
  saveBranchApprovalConfigAction,
  saveCycleAction,
  saveDecisionMakersAction,
  saveSuccessionChainAction,
} from "@/lib/suite-actions";
import { Face, LineTabs, Modal, PageHead, Panel, StatTiles, ago } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { can } from "@/lib/permissions";
import { fullName, managedUnitIds } from "@/lib/scope";
import { canApprovePlan } from "@/lib/suite";
import { useWorkspace } from "@/components/workspace/state";
import type {
  ApproverRole,
  BranchApprovalConfig,
  DecisionDomain,
  DecisionMaker,
  DecisionScopeLevel,
  SuccessionApprovalStep,
  WorkflowRule,
} from "@/lib/types";

const ROLE_OPTIONS: { value: ApproverRole; label: string }[] = [
  { value: "supervisor", label: "Supervisor" },
  { value: "branch_manager", label: "Branch Manager / Unit Head" },
  { value: "regional_hr", label: "Regional Director / Regional HR" },
  { value: "hr", label: "HR (Final Approver)" },
];

const SCOPE_LEVELS: { value: DecisionScopeLevel; label: string }[] = [
  { value: "organization", label: "Organization Level" },
  { value: "country", label: "Country Level" },
  { value: "region", label: "Region Level" },
  { value: "branch", label: "Branch Level" },
  { value: "department", label: "Department Level" },
  { value: "team", label: "Team Level" },
];

const DECISION_DOMAINS: { value: DecisionDomain; label: string }[] = [
  { value: "all", label: "All Decisions" },
  { value: "succession", label: "Succession Plans" },
  { value: "promotions", label: "Promotions" },
  { value: "leave", label: "Leave Requests" },
  { value: "assessments", label: "Assessments" },
  { value: "development", label: "Development" },
];

const DEFAULT_SUCCESSION_CHAIN: SuccessionApprovalStep[] = [
  { id: "ss-1", order: 1, label: "Supervisor / Department Head Nominates", role: "branch_manager" },
  { id: "ss-2", order: 2, label: "Regional / Line Review", role: "regional_hr" },
  { id: "ss-3", order: 3, label: "HR Final Approval", role: "hr" },
];

function sanitizeRole(role: ApproverRole): ApproverRole {
  return role === "executive" ? "hr" : role;
}

function normalizeRulesForUi(raw: WorkflowRule[]): WorkflowRule[] {
  return raw.map((rule) => {
    const mapped = rule.steps.map(sanitizeRole);
    const deduped: ApproverRole[] = [];
    for (const r of mapped) {
      if (deduped[deduped.length - 1] !== r) deduped.push(r);
    }
    if (deduped[deduped.length - 1] !== "hr") deduped.push("hr");
    return { ...rule, steps: deduped };
  });
}

function normalizeSuccessionForUi(raw: SuccessionApprovalStep[]): SuccessionApprovalStep[] {
  const mapped = raw.map((step, i) => ({
    ...step,
    order: i + 1,
    role: sanitizeRole(step.role),
  }));
  if (mapped.length === 0) return DEFAULT_SUCCESSION_CHAIN;
  if (mapped[mapped.length - 1].role !== "hr") {
    mapped.push({
      id: `ss-hr-${mapped.length + 1}`,
      order: mapped.length + 1,
      label: "HR Final Approval",
      role: "hr",
    });
  }
  return mapped;
}

function roleLabel(role: ApproverRole): string {
  const clean = sanitizeRole(role);
  return ROLE_OPTIONS.find((item) => item.value === clean)?.label ?? clean.replaceAll("_", " ");
}

export function WorkflowScreen() {
  const { data, setData, user, pack, orgName, tx } = useWorkspace();

  const initialInstitutionRules = useMemo(
    () =>
      normalizeRulesForUi(
        (data.tenant.workflow?.length ? data.tenant.workflow : pack.workflow).filter((r) => !r.unitId),
      ),
    [data.tenant.workflow, pack.workflow],
  );
  const initialSuccessionChain = useMemo(
    () =>
      normalizeSuccessionForUi(
        data.tenant.settings?.successionChain?.length
          ? data.tenant.settings.successionChain
          : DEFAULT_SUCCESSION_CHAIN,
      ),
    [data.tenant.settings?.successionChain],
  );

  const [rules, setRules] = useState<WorkflowRule[]>(initialInstitutionRules);
  const [successionChain, setSuccessionChain] = useState<SuccessionApprovalStep[]>(initialSuccessionChain);
  const [decisionMakers, setDecisionMakers] = useState<DecisionMaker[]>(
    data.tenant.settings?.decisionMakers ?? [],
  );

  // Add new institution approval chain modal state
  const [chainModalOpen, setChainModalOpen] = useState(false);
  const [newRuleLabel, setNewRuleLabel] = useState("");
  const [newRuleTypes, setNewRuleTypes] = useState("annual, sick");
  const [newRuleMinDays, setNewRuleMinDays] = useState("");
  const [newRuleMaxDays, setNewRuleMaxDays] = useState("");
  const [newRuleSteps, setNewRuleSteps] = useState<ApproverRole[]>(["supervisor", "branch_manager", "hr"]);

  // Add decision maker modal state
  const [dmModalOpen, setDmModalOpen] = useState(false);
  const [dmLevel, setDmLevel] = useState<DecisionScopeLevel>("organization");
  const [dmUnitId, setDmUnitId] = useState("");
  const [dmPersonId, setDmPersonId] = useState("");
  const [dmName, setDmName] = useState("");
  const [dmTitle, setDmTitle] = useState("");
  const [dmDomains, setDmDomains] = useState<DecisionDomain[]>(["all"]);
  const [dmFinal, setDmFinal] = useState(false);

  // Branch-specific approval chain editor state
  const activeUnits = useMemo(() => data.units.filter((u) => !u.archived), [data.units]);
  const activePeople = useMemo(() => data.people.filter((p) => p.status !== "separated"), [data.people]);
  const activePersonIds = useMemo(() => new Set(activePeople.map((p) => p.id)), [activePeople]);
  const branchConfigs: BranchApprovalConfig[] = useMemo(
    () => data.tenant.settings?.branchWorkflows ?? [],
    [data.tenant.settings?.branchWorkflows],
  );

  const isOrgWideConfigManager = user.role === "institution_admin" || can(user.role, "workflow.edit");
  const isBranchLead = user.role === "branch_manager" || user.role === "regional_director";
  const canEditBranchChains = isOrgWideConfigManager || isBranchLead;
  const isMonitorOnlyAdmin = user.role === "institution_admin";

  const editableBranchUnits = useMemo(() => {
    const branchLike = activeUnits.filter((u) => u.parentId !== null);
    const pool = branchLike.length > 0 ? branchLike : activeUnits;
    if (isOrgWideConfigManager) return pool;
    if (isBranchLead) {
      const managed = managedUnitIds(data, user);
      return managed ? activeUnits.filter((u) => managed.has(u.id)) : pool;
    }
    return [];
  }, [activeUnits, data, isBranchLead, isOrgWideConfigManager, user]);

  const [selectedBranchId, setSelectedBranchId] = useState<string>("");
  const effectiveBranchId = useMemo(() => {
    if (selectedBranchId && editableBranchUnits.some((u) => u.id === selectedBranchId)) {
      return selectedBranchId;
    }
    return editableBranchUnits[0]?.id ?? "";
  }, [editableBranchUnits, selectedBranchId]);

  const selectedBranchUnit = useMemo(
    () => activeUnits.find((u) => u.id === effectiveBranchId),
    [activeUnits, effectiveBranchId],
  );
  const savedBranchConfig = useMemo(
    () => branchConfigs.find((b) => b.unitId === effectiveBranchId),
    [branchConfigs, effectiveBranchId],
  );

  const [branchDrafts, setBranchDrafts] = useState<
    Record<string, { leaveRules: WorkflowRule[]; successionChain: SuccessionApprovalStep[] }>
  >({});

  const currentBranchDraft = useMemo(() => {
    if (!effectiveBranchId) return null;
    if (branchDrafts[effectiveBranchId]) return branchDrafts[effectiveBranchId];
    const baseLeave = savedBranchConfig?.leaveRules?.length
      ? normalizeRulesForUi(savedBranchConfig.leaveRules)
      : normalizeRulesForUi(initialInstitutionRules).map((r, i) => ({
          ...r,
          id: `bwf-${effectiveBranchId}-${i + 1}`,
          unitId: effectiveBranchId,
          unitName: selectedBranchUnit?.name,
        }));
    const baseSuccession = savedBranchConfig?.successionChain?.length
      ? normalizeSuccessionForUi(savedBranchConfig.successionChain)
      : normalizeSuccessionForUi(initialSuccessionChain).map((s, i) => ({
          ...s,
          id: `bss-${effectiveBranchId}-${i + 1}`,
        }));
    return { leaveRules: baseLeave, successionChain: baseSuccession };
  }, [
    branchDrafts,
    effectiveBranchId,
    initialInstitutionRules,
    initialSuccessionChain,
    savedBranchConfig,
    selectedBranchUnit?.name,
  ]);

  function updateBranchDraft(
    unitId: string,
    updater: (cur: { leaveRules: WorkflowRule[]; successionChain: SuccessionApprovalStep[] }) => {
      leaveRules: WorkflowRule[];
      successionChain: SuccessionApprovalStep[];
    },
  ) {
    setBranchDrafts((prev) => {
      const existing = prev[unitId] ?? currentBranchDraft ?? {
        leaveRules: normalizeRulesForUi(initialInstitutionRules),
        successionChain: normalizeSuccessionForUi(initialSuccessionChain),
      };
      return { ...prev, [unitId]: updater(existing) };
    });
  }

  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("pending");

  const canDecidePromotion =
    !isMonitorOnlyAdmin && (can(user.role, "appraisal.hr") || can(user.role, "appraisal.finalize"));
  const pendingLeave = data.requests.filter(
    (request) => activePersonIds.has(request.personId) && ["submitted", "in_review"].includes(request.status),
  );
  const pendingPlans = data.cycles.filter((cycle) => cycle.status === "in_review" || cycle.status === "open");
  const pendingPromotions = data.promotions.filter(
    (row) => activePersonIds.has(row.personId) && row.status === "pending",
  );
  const pendingCount = pendingLeave.length + pendingPlans.length + pendingPromotions.length;

  function openNewChainModal() {
    setNewRuleLabel("");
    setNewRuleTypes("annual, sick");
    setNewRuleMinDays("");
    setNewRuleMaxDays("");
    setNewRuleSteps(["supervisor", "branch_manager", "hr"]);
    setError("");
    setChainModalOpen(true);
  }

  function openDecisionMakerModal(presetLevel: DecisionScopeLevel = "organization") {
    setDmLevel(presetLevel);
    setDmUnitId("");
    setDmPersonId("");
    setDmName("");
    setDmTitle("");
    setDmDomains(["all"]);
    setDmFinal(false);
    setError("");
    setDmModalOpen(true);
  }

  function move(ruleId: string, index: number, dir: -1 | 1) {
    setRules(
      rules.map((rule) => {
        if (rule.id !== ruleId) return rule;
        const steps = [...rule.steps];
        const next = index + dir;
        if (next < 0 || next >= steps.length) return rule;
        [steps[index], steps[next]] = [steps[next], steps[index]];
        return { ...rule, steps };
      }),
    );
  }

  function moveSuccessionStep(index: number, dir: -1 | 1) {
    const next = index + dir;
    if (next < 0 || next >= successionChain.length) return;
    const copy = [...successionChain];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    setSuccessionChain(copy.map((step, i) => ({ ...step, order: i + 1 })));
  }

  async function apply(
    pending: Promise<{ ok: boolean; error?: string; snapshot?: typeof data }> | { ok: boolean; error?: string; snapshot?: typeof data },
    msg?: string,
  ) {
    setBusy(true);
    setError("");
    setSavedMsg("");
    try {
      const result = await pending;
      if (!result.ok || !result.snapshot) {
        setError(result.error ?? "Could not update that item.");
      } else {
        setData(result.snapshot);
        if (msg) setSavedMsg(msg);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddDecisionMaker(event: React.FormEvent) {
    event.preventDefault();
    if (!isOrgWideConfigManager) return;
    const pickedPerson = dmPersonId ? activePeople.find((p) => p.id === dmPersonId) : undefined;
    const resolvedName = pickedPerson ? fullName(pickedPerson) : dmName.trim();
    if (resolvedName.length < 2) {
      setError("Select an employee or enter the decision maker's name.");
      return;
    }
    const unit = dmLevel !== "organization" && dmUnitId ? activeUnits.find((u) => u.id === dmUnitId) : undefined;
    const entry: DecisionMaker = {
      id: `dm-${Date.now()}`,
      level: dmLevel,
      unitId: unit?.id,
      unitName: unit?.name ?? (dmLevel === "organization" ? orgName : undefined),
      personId: pickedPerson?.id,
      personName: resolvedName,
      title: dmTitle.trim() || pickedPerson?.title || "Decision Maker",
      domains: dmDomains.length ? dmDomains : ["all"],
      canFinalApprove: dmFinal,
    };
    const nextList = [...decisionMakers, entry];
    setDecisionMakers(nextList);
    await apply(saveDecisionMakersAction(nextList), `Added ${resolvedName} as a ${dmLevel} decision maker.`);
    setDmPersonId("");
    setDmName("");
    setDmTitle("");
    setDmModalOpen(false);
  }

  async function handleCreateApprovalChain(event: React.FormEvent) {
    event.preventDefault();
    if (!isOrgWideConfigManager) return;
    if (!newRuleLabel.trim()) {
      setError("Enter a name for the new approval chain.");
      return;
    }
    const minVal = newRuleMinDays.trim() ? Number(newRuleMinDays) : undefined;
    const maxVal = newRuleMaxDays.trim() ? Number(newRuleMaxDays) : undefined;
    const cleanSteps = normalizeRulesForUi([
      {
        id: "tmp",
        label: newRuleLabel.trim(),
        steps: newRuleSteps.length > 0 ? newRuleSteps : ["supervisor", "branch_manager", "hr"],
      },
    ])[0].steps;
    const nextRule: WorkflowRule = {
      id: `wf-${Date.now()}`,
      label: newRuleLabel.trim(),
      typeKeys: newRuleTypes.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
      minDays: minVal !== undefined && Number.isFinite(minVal) && minVal > 0 ? minVal : undefined,
      maxDays: maxVal !== undefined && Number.isFinite(maxVal) && maxVal > 0 ? maxVal : undefined,
      steps: cleanSteps,
    };
    const nextRules = [...rules, nextRule];
    setRules(nextRules);
    await apply(saveWorkflowAction(nextRules), `Institution approval chain "${nextRule.label}" created (HR final approver).`);
    setChainModalOpen(false);
  }

  async function handleRemoveDecisionMaker(id: string) {
    const nextList = decisionMakers.filter((item) => item.id !== id);
    setDecisionMakers(nextList);
    await apply(saveDecisionMakersAction(nextList), "Decision maker removed.");
  }

  async function handleSaveBranchChain() {
    if (!effectiveBranchId || !currentBranchDraft || !selectedBranchUnit) return;
    await apply(
      saveBranchApprovalConfigAction({
        unitId: effectiveBranchId,
        leaveRules: currentBranchDraft.leaveRules,
        successionChain: currentBranchDraft.successionChain,
      }),
      `Saved custom approval chains for ${selectedBranchUnit.name} (HR final approver).`,
    );
  }

  async function handleResetBranchChain() {
    if (!effectiveBranchId || !selectedBranchUnit) return;
    await apply(
      saveBranchApprovalConfigAction({ unitId: effectiveBranchId, clear: true }),
      `${selectedBranchUnit.name} now inherits the institution-wide approval chains.`,
    );
    setBranchDrafts((prev) => {
      const next = { ...prev };
      delete next[effectiveBranchId];
      return next;
    });
  }

  const unitsForLevel = useMemo(() => {
    if (dmLevel === "organization") return [];
    const matching = activeUnits.filter((u) => u.kind === dmLevel);
    return matching.length > 0 ? matching : activeUnits;
  }, [activeUnits, dmLevel]);

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Workflow size={22} />}
        title="Approvals & Workflows"
        subtitle="Configure Institution-Wide and Branch-Specific Approval Chains. HR Serves as the Final Approver While Institution Administrators Monitor All Operations."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <ExportMenu
              getData={() =>
                tab === "history"
                  ? {
                      filename: `${orgName}-approval-history`,
                      sheetName: "Approval History",
                      headers: ["Employee / Plan", "Type", "Period", "Status"],
                      rows: [
                        ...data.requests
                          .filter((r) => activePersonIds.has(r.personId) && ["approved", "declined", "completed", "cancelled"].includes(r.status))
                          .map((r) => [fullName(activePeople.find((p) => p.id === r.personId)), `${r.typeKey} leave (${r.days}d)`, `${r.start} to ${r.end}`, r.status]),
                        ...data.cycles
                          .filter((c) => c.status === "approved" || c.status === "archived")
                          .map((c) => [c.name, "Succession plan", c.period, c.status]),
                      ],
                    }
                  : tab === "branch_chains"
                    ? {
                        filename: `${orgName}-branch-approval-chains`,
                        sheetName: "Branch Approval Chains",
                        headers: ["Branch / Unit", "Status", "Leave Chains", "Succession Steps", "Updated By"],
                        rows: activeUnits.map((u) => {
                          const cfg = branchConfigs.find((b) => b.unitId === u.id);
                          return [
                            u.name,
                            cfg ? "Custom Branch Chain" : "Institution Default",
                            cfg?.leaveRules?.map((r) => `${r.label}: ${r.steps.join(" -> ")}`).join(" | ") || "Inherited",
                            cfg?.successionChain?.map((s) => `${s.label} (${s.role})`).join(" -> ") || "Inherited",
                            cfg?.updatedBy || "—",
                          ];
                        }),
                      }
                    : tab === "decision_makers"
                      ? {
                          filename: `${orgName}-decision-makers`,
                          sheetName: "Decision Makers",
                          headers: ["Level", "Unit / Scope", "Decision Maker", "Title", "Domains", "Final Approver"],
                          rows: decisionMakers.map((dm) => [
                            dm.level,
                            dm.unitName || orgName,
                            dm.personName,
                            dm.title,
                            dm.domains.join(", "),
                            dm.canFinalApprove ? "Yes" : "No",
                          ]),
                        }
                      : {
                          filename: `${orgName}-pending-approvals`,
                          sheetName: "Pending Approvals",
                          headers: ["Category", "Subject", "Detail", "Status"],
                          rows: [
                            ...pendingLeave.map((r) => ["Leave", fullName(activePeople.find((p) => p.id === r.personId)), `${r.typeKey} (${r.days}d)`, r.status]),
                            ...pendingPlans.map((c) => ["Succession Plan", c.name, c.period, c.status]),
                            ...pendingPromotions.map((p) => ["Promotion", fullName(activePeople.find((x) => x.id === p.personId)), `${p.fromTitle} -> ${p.toTitle}`, p.status]),
                          ],
                        }
              }
            />
            {isOrgWideConfigManager && tab === "chains" && (
              <button type="button" className="btn" onClick={openNewChainModal}>
                <Plus size={15} /> Add Institution Chain
              </button>
            )}
            {isOrgWideConfigManager && tab === "decision_makers" && (
              <button type="button" className="btn" onClick={() => openDecisionMakerModal("organization")}>
                <Plus size={15} /> Assign Decision Maker
              </button>
            )}
          </div>
        )}
      />

      {/* Governance Separation of Duties Banner */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0E7A40]/25 bg-[#0E7A40]/[0.06] px-4 py-3 text-sm">
        <div className="flex items-start gap-2.5">
          {isMonitorOnlyAdmin ? (
            <Eye size={18} className="mt-0.5 shrink-0 text-[#0E7A40]" />
          ) : (
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#0E7A40]" />
          )}
          <div>
            <p className="font-semibold text-[var(--ink)]">
              {isMonitorOnlyAdmin
                ? "Administrator Monitoring Mode · Final Acceptance Belongs to HR"
                : "Approval Governance · HR Is the Final Approver"}
            </p>
            <p className="text-xs text-[var(--muted)]">
              Institution Administrators monitor and oversee all operations without approving requests. Every institution-wide and branch-specific approval chain concludes with <strong>HR</strong> as the final acceptor.
            </p>
          </div>
        </div>
        <span className="pill ok text-xs">Final Approver: HR</span>
      </section>

      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm font-medium text-[var(--success)]" role="status">{savedMsg}</p>}
      {error && <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2 text-sm text-[var(--danger)]" role="alert">{error}</p>}

      <StatTiles items={[
        { label: "Pending Decisions", value: String(pendingCount), tone: pendingCount ? "amber" : "green" },
        { label: "Institution Chains", value: String(rules.length + 1), tone: "blue" },
        { label: "Branch Custom Chains", value: String(branchConfigs.length), tone: "teal" },
        { label: "Decision Makers", value: String(decisionMakers.length), tone: "blue" },
      ]} />

      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "pending", label: `Pending (${pendingCount})` },
          { id: "chains", label: "Institution Approval Chains" },
          { id: "branch_chains", label: `Branch Approval Chains (${branchConfigs.length})` },
          { id: "decision_makers", label: `Decision Makers (${decisionMakers.length})` },
          { id: "history", label: "History" },
        ]}
      />

      {tab === "pending" && (
        <Panel title="Pending Decisions" icon={<Clock size={15} />}>
          {pendingLeave.map((request) => {
            const owner = data.people.find((person) => person.id === request.personId);
            const activeStep = request.steps.find((s) => !s.decision && s.order < 90);
            const canDecideThis =
              !isMonitorOnlyAdmin &&
              can(user.role, "leave.approve") &&
              Boolean(
                activeStep &&
                  (activeStep.assigneeId === user.personId ||
                    (user.role === "hr" && (activeStep.role === "hr" || activeStep.role === "regional_hr" || activeStep.role === "executive"))),
              );
            const waitingLabel = activeStep ? roleLabel(activeStep.role) : "next step";
            return (
              <article key={request.id} className="approval-card">
                <Face name={fullName(owner)} src={owner?.avatarDataUrl} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold capitalize">{request.typeKey} leave request</p>
                  <p className="text-sm text-[var(--muted)]">{fullName(owner)} · {request.days} days · {ago(request.start)}</p>
                </div>
                {canDecideThis ? (
                  <>
                    <button type="button" className="btn slim" disabled={busy} onClick={() => void apply(decideLeaveAction(request.id, "approved", "Approved."), "Leave approved.")}>Approve</button>
                    <button type="button" className="btn ghost slim" disabled={busy} onClick={() => {
                      const comment = window.prompt("Reason for rejection") ?? "";
                      if (comment.trim().length >= 3) void apply(decideLeaveAction(request.id, "declined", comment), "Leave declined.");
                    }}>Reject</button>
                  </>
                ) : (
                  <span className="chip text-xs">
                    {isMonitorOnlyAdmin ? `Monitor Only · Waiting on ${waitingLabel}` : `Waiting on ${waitingLabel}`}
                  </span>
                )}
              </article>
            );
          })}
          {pendingPlans.map((cycle) => (
            <article key={cycle.id} className="approval-card">
              <Face name={cycle.name} size={40} mark="place" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Succession plan</p>
                <p className="text-sm text-[var(--muted)]">{cycle.name} · {cycle.status.replaceAll("_", " ")}</p>
              </div>
              {canApprovePlan(data, user) && cycle.status === "in_review" ? (
                <button type="button" className="btn slim" disabled={busy} onClick={() => void apply(saveCycleAction({ id: cycle.id, status: "approved" }), "Succession plan approved by HR.")}>Approve (HR Final)</button>
              ) : (
                <span className="chip text-xs">
                  {isMonitorOnlyAdmin ? "Monitor Only · Awaiting HR Final Approval" : "Awaiting HR Final Approval"}
                </span>
              )}
            </article>
          ))}
          {pendingPromotions.map((row) => (
            <article key={row.id} className="approval-card flex-wrap">
              <Face name={fullName(data.people.find((person) => person.id === row.personId))} size={40} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  Promotion{row.letterName || row.letterBody ? " Letter" : ""}
                </p>
                <p className="text-sm text-[var(--muted)]">
                  {fullName(data.people.find((person) => person.id === row.personId))} · {row.fromTitle} → {row.toTitle}
                  {row.submittedAt ? ` · ${ago(row.submittedAt)}` : ""}
                </p>
                {row.notes && <p className="mt-1 text-xs text-[var(--ink)]">{row.notes}</p>}
                {(row.letterName || row.letterBody) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--primary)]">
                      <FileText size={12} /> {row.letterName || "Promotion Letter Attached"}
                    </span>
                    {row.letterDataUrl && (
                      <a
                        href={row.letterDataUrl}
                        download={row.letterName || "promotion-letter"}
                        className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                      >
                        <Download size={12} /> Download Letter
                      </a>
                    )}
                  </div>
                )}
              </div>
              {canDecidePromotion ? (
                <>
                  <button type="button" className="btn slim" disabled={busy} onClick={() => void apply(decidePromotionAction(row.id, "approved"), "Promotion approved by HR.")}>Approve</button>
                  <button type="button" className="btn ghost slim" disabled={busy} onClick={() => void apply(decidePromotionAction(row.id, "declined"), "Promotion declined.")}>Reject</button>
                </>
              ) : (
                <span className="chip text-xs">
                  {isMonitorOnlyAdmin ? "Monitor Only · Awaiting HR Final Approval" : "Awaiting HR Final Approval"}
                </span>
              )}
            </article>
          ))}
          {pendingCount === 0 && <p className="text-sm text-[var(--muted)]">Nothing is waiting.</p>}
        </Panel>
      )}

      {tab === "chains" && (
        <div className="grid gap-4">
          <Panel
            title="Institution-Wide Succession Approval Chain"
            icon={<ShieldCheck size={15} />}
            extra={isOrgWideConfigManager ? (
              <button
                type="button"
                className="btn slim"
                disabled={busy}
                onClick={() => void apply(saveSuccessionChainAction(successionChain), "Institution succession approval chain published (HR final approver).")}
              >
                {busy ? "Saving…" : "Save Succession Chain"}
              </button>
            ) : undefined}
          >
            <p className="text-sm text-[var(--muted)]">
              Default chain of approval for the entire institution. Branches without a custom chain inherit this sequence. <strong>HR is always the final approver.</strong>
            </p>
            <ol className="mt-3 space-y-2">
              {successionChain.map((step, index) => {
                const isLast = index === successionChain.length - 1;
                return (
                  <li key={step.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 text-sm">
                    <span className="chip font-bold">{index + 1}</span>
                    <input
                      className="field min-w-[180px] flex-1"
                      disabled={!isOrgWideConfigManager}
                      value={step.label}
                      onChange={(e) =>
                        setSuccessionChain(successionChain.map((s, i) => (i === index ? { ...s, label: e.target.value } : s)))
                      }
                      placeholder="Step description"
                    />
                    <select
                      className="field max-w-[14rem]"
                      disabled={!isOrgWideConfigManager || isLast}
                      value={isLast ? "hr" : sanitizeRole(step.role)}
                      onChange={(e) =>
                        setSuccessionChain(successionChain.map((s, i) => (i === index ? { ...s, role: e.target.value as ApproverRole } : s)))
                      }
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    {isLast && <span className="pill ok text-xs">Final Acceptor</span>}
                    {decisionMakers.length > 0 && (
                      <select
                        className="field max-w-[13rem]"
                        disabled={!isOrgWideConfigManager}
                        value={step.decisionMakerId ?? ""}
                        onChange={(e) => {
                          const dm = decisionMakers.find((d) => d.id === e.target.value);
                          setSuccessionChain(
                            successionChain.map((s, i) =>
                              i === index
                                ? { ...s, decisionMakerId: dm?.id, approverName: dm?.personName }
                                : s,
                            ),
                          );
                        }}
                      >
                        <option value="">Any role holder</option>
                        {decisionMakers.map((dm) => (
                          <option key={dm.id} value={dm.id}>{dm.personName} ({dm.level})</option>
                        ))}
                      </select>
                    )}
                    {isOrgWideConfigManager && !isLast && (
                      <div className="flex items-center gap-1">
                        <button type="button" className="chip cursor-pointer" onClick={() => moveSuccessionStep(index, -1)}>Up</button>
                        <button type="button" className="chip cursor-pointer" disabled={index >= successionChain.length - 2} onClick={() => moveSuccessionStep(index, 1)}>Down</button>
                        {successionChain.length > 1 && (
                          <button
                            type="button"
                            className="chip cursor-pointer text-[var(--danger)]"
                            onClick={() =>
                              setSuccessionChain(
                                successionChain.filter((_, i) => i !== index).map((s, i) => ({ ...s, order: i + 1 })),
                              )
                            }
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            {isOrgWideConfigManager && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn ghost slim"
                  onClick={() => {
                    const insertAt = Math.max(0, successionChain.length - 1);
                    const next = [...successionChain];
                    next.splice(insertAt, 0, {
                      id: `ss-${Date.now()}`,
                      order: insertAt + 1,
                      label: `Review Step ${insertAt + 1}`,
                      role: "branch_manager",
                    });
                    setSuccessionChain(next.map((s, i) => ({ ...s, order: i + 1 })));
                  }}
                >
                  <Plus size={14} /> Add Pre-HR Approval Step
                </button>
                <button
                  type="button"
                  className="btn slim"
                  disabled={busy}
                  onClick={() => void apply(saveSuccessionChainAction(successionChain), "Institution succession approval chain published (HR final approver).")}
                >
                  {busy ? "Saving…" : "Save Succession Chain"}
                </button>
              </div>
            )}
          </Panel>

          {rules.map((rule) => (
            <Panel
              key={rule.id}
              title={`Institution Leave Chain · ${rule.label}`}
              extra={isOrgWideConfigManager && rules.length > 1 ? (
                <button
                  type="button"
                  className="btn ghost slim text-[var(--danger)]"
                  onClick={() => setRules(rules.filter((item) => item.id !== rule.id))}
                >
                  <Trash2 size={13} /> Remove Chain
                </button>
              ) : undefined}
            >
              <p className="text-xs text-[var(--muted)]">
                Applies institution-wide (unless overridden by a branch) · {rule.typeKeys?.join(", ") || "any type"}
                {rule.maxDays != null ? ` · up to ${rule.maxDays} days` : ""}
                {rule.minDays != null ? ` · from ${rule.minDays} days` : ""}
              </p>
              <ol className="mt-3 space-y-2">
                {rule.steps.map((step, index) => {
                  const isLast = index === rule.steps.length - 1;
                  return (
                    <li key={`${step}-${index}`} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="chip">{index + 1}</span>
                      <select
                        className="field max-w-[16rem]"
                        disabled={!isOrgWideConfigManager || isLast}
                        value={isLast ? "hr" : sanitizeRole(step)}
                        aria-label={`Step ${index + 1}`}
                        onChange={(e) =>
                          setRules(
                            rules.map((item) =>
                              item.id === rule.id
                                ? { ...item, steps: item.steps.map((s, i) => (i === index ? (e.target.value as ApproverRole) : s)) }
                                : item,
                            ),
                          )
                        }
                      >
                        {ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                      {isLast && <span className="pill ok text-xs">Final Acceptor</span>}
                      {isOrgWideConfigManager && !isLast && (
                        <>
                          <button className="chip cursor-pointer" type="button" onClick={() => move(rule.id, index, -1)}>Up</button>
                          <button className="chip cursor-pointer" type="button" disabled={index >= rule.steps.length - 2} onClick={() => move(rule.id, index, 1)}>Down</button>
                          {rule.steps.length > 1 && (
                            <button
                              className="chip cursor-pointer"
                              type="button"
                              onClick={() =>
                                setRules(rules.map((item) => (item.id === rule.id ? { ...item, steps: item.steps.filter((_, i) => i !== index) } : item)))
                              }
                            >
                              {tx("Delete")}
                            </button>
                          )}
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>
              {isOrgWideConfigManager && (
                <button
                  type="button"
                  className="btn ghost slim mt-3"
                  onClick={() =>
                    setRules(
                      rules.map((item) => {
                        if (item.id !== rule.id) return item;
                        const insertAt = Math.max(0, item.steps.length - 1);
                        const nextSteps = [...item.steps];
                        nextSteps.splice(insertAt, 0, "branch_manager");
                        return { ...item, steps: nextSteps };
                      }),
                    )
                  }
                >
                  + Add Pre-HR Step
                </button>
              )}
            </Panel>
          ))}

          {isOrgWideConfigManager ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn ghost" onClick={openNewChainModal}>
                <Plus size={15} /> Add New Institution Chain
              </button>
              <button
                type="button"
                className="btn w-fit"
                disabled={busy}
                onClick={() => void apply(saveWorkflowAction(rules), "Institution approval chains published (HR final approver).")}
              >
                {busy ? "Publishing…" : tx("Publish Approval Chains")}
              </button>
            </div>
          ) : (
            <p className="text-xs text-[var(--muted)]">
              Institution-wide chains are managed centrally by HR or the Institution Administrator. Use the <strong>Branch Approval Chains</strong> tab to configure chains for your branch.
            </p>
          )}
        </div>
      )}

      {tab === "branch_chains" && (
        <div className="space-y-4">
          <Panel
            title="Branch & Unit Approval Chains"
            icon={<GitBranch size={15} />}
            extra={(
              <span className="pill info text-xs">
                {branchConfigs.length} custom branch override{branchConfigs.length === 1 ? "" : "s"}
              </span>
            )}
          >
            <p className="text-sm text-[var(--muted)]">
              Each branch or unit can maintain its own approval chains independently of the institution-wide chain. Requests submitted by employees in a branch follow that branch&apos;s chain automatically, ending with <strong>HR</strong> as the final approver.
            </p>

            {/* Overview cards of all branches/units */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {activeUnits.map((unit) => {
                const cfg = branchConfigs.find((b) => b.unitId === unit.id);
                const editable = editableBranchUnits.some((u) => u.id === unit.id);
                const active = effectiveBranchId === unit.id;
                const parentName = unit.parentId ? activeUnits.find((p) => p.id === unit.parentId)?.name : undefined;
                return (
                  <button
                    key={unit.id}
                    type="button"
                    onClick={() => {
                      if (editable) setSelectedBranchId(unit.id);
                    }}
                    className={`rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? "border-[#0E7A40] bg-[#0E7A40]/[0.07] ring-2 ring-[#0E7A40]/20"
                        : "border-[var(--line)] bg-[var(--surface)] hover:border-[#0E7A40]/40"
                    } ${editable ? "cursor-pointer" : "opacity-75 cursor-default"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[var(--ink)]">{unit.name}</p>
                        <p className="truncate text-xs capitalize text-[var(--muted)]">
                          {unit.kind}{parentName ? ` · ${parentName}` : ""}
                        </p>
                      </div>
                      <span className={`pill shrink-0 text-[0.68rem] ${cfg ? "ok" : "muted"}`}>
                        {cfg ? "Custom Chain" : "Default"}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      {cfg
                        ? `${cfg.leaveRules?.length ?? 0} leave chain(s) · ${cfg.successionChain?.length ?? 0} succession step(s)`
                        : "Inheriting institution-wide approval chain"}
                    </p>
                    {cfg?.updatedBy && (
                      <p className="mt-1 text-[0.68rem] text-[var(--muted)]">
                        Updated by {cfg.updatedBy}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </Panel>

          {canEditBranchChains && selectedBranchUnit && currentBranchDraft ? (
            <Panel
              title={`Configure Approval Chains · ${selectedBranchUnit.name}`}
              icon={<Building2 size={15} />}
              extra={(
                <div className="flex flex-wrap items-center gap-2">
                  {editableBranchUnits.length > 1 && (
                    <select
                      className="field !py-1.5 !text-xs"
                      aria-label="Select branch to configure"
                      value={effectiveBranchId}
                      onChange={(e) => setSelectedBranchId(e.target.value)}
                    >
                      {editableBranchUnits.map((u) => (
                        <option key={u.id} value={u.id}>{u.name} ({u.kind})</option>
                      ))}
                    </select>
                  )}
                  {savedBranchConfig && (
                    <button
                      type="button"
                      className="btn ghost slim text-[var(--danger)]"
                      disabled={busy}
                      onClick={() => void handleResetBranchChain()}
                    >
                      <RotateCcw size={13} /> Reset to Institution Default
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn slim"
                    disabled={busy}
                    onClick={() => void handleSaveBranchChain()}
                  >
                    <ShieldCheck size={14} /> {busy ? "Saving…" : "Save Branch Chains"}
                  </button>
                </div>
              )}
            >
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 px-3.5 py-2.5 text-xs">
                  <span>
                    Status for <strong>{selectedBranchUnit.name}</strong>:{" "}
                    {savedBranchConfig ? (
                      <strong className="text-[#0E7A40]">Using Custom Branch Approval Chains</strong>
                    ) : (
                      <strong className="text-[var(--muted)]">Currently Inheriting Institution Default (edit and save below to customize)</strong>
                    )}
                  </span>
                  <span className="pill ok text-[0.68rem]">Final Approver: HR</span>
                </div>

                {/* Branch Leave Approval Rules */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--ink)]">Branch Leave Approval Chains</h3>
                      <p className="text-xs text-[var(--muted)]">
                        Custom leave routing rules for employees in {selectedBranchUnit.name} and its sub-units.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn ghost slim"
                      onClick={() =>
                        updateBranchDraft(effectiveBranchId, (cur) => ({
                          ...cur,
                          leaveRules: [
                            ...cur.leaveRules,
                            {
                              id: `bwf-${effectiveBranchId}-${Date.now()}`,
                              label: `${selectedBranchUnit.name} Rule ${cur.leaveRules.length + 1}`,
                              typeKeys: ["annual", "sick"],
                              steps: ["supervisor", "branch_manager", "hr"],
                              unitId: effectiveBranchId,
                              unitName: selectedBranchUnit.name,
                            },
                          ],
                        }))
                      }
                    >
                      <Plus size={13} /> Add Branch Leave Rule
                    </button>
                  </div>

                  {currentBranchDraft.leaveRules.map((rule, rIdx) => (
                    <div key={rule.id} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          className="field max-w-sm font-semibold"
                          value={rule.label}
                          onChange={(e) =>
                            updateBranchDraft(effectiveBranchId, (cur) => ({
                              ...cur,
                              leaveRules: cur.leaveRules.map((item, idx) =>
                                idx === rIdx ? { ...item, label: e.target.value } : item,
                              ),
                            }))
                          }
                          placeholder="Rule name (e.g. Branch Standard Leave)"
                        />
                        {currentBranchDraft.leaveRules.length > 1 && (
                          <button
                            type="button"
                            className="btn ghost slim text-[var(--danger)]"
                            onClick={() =>
                              updateBranchDraft(effectiveBranchId, (cur) => ({
                                ...cur,
                                leaveRules: cur.leaveRules.filter((_, idx) => idx !== rIdx),
                              }))
                            }
                          >
                            <Trash2 size={13} /> Remove Rule
                          </button>
                        )}
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-3">
                        <label className="field-label text-xs">
                          Leave Types (comma-separated, blank = all)
                          <input
                            className="field"
                            value={(rule.typeKeys ?? []).join(", ")}
                            onChange={(e) => {
                              const keys = e.target.value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
                              updateBranchDraft(effectiveBranchId, (cur) => ({
                                ...cur,
                                leaveRules: cur.leaveRules.map((item, idx) =>
                                  idx === rIdx ? { ...item, typeKeys: keys.length ? keys : undefined } : item,
                                ),
                              }));
                            }}
                            placeholder="annual, sick, emergency"
                          />
                        </label>
                        <label className="field-label text-xs">
                          Min Days (Optional)
                          <input
                            type="number"
                            min={0}
                            className="field"
                            value={rule.minDays ?? ""}
                            onChange={(e) => {
                              const val = e.target.value.trim() ? Number(e.target.value) : undefined;
                              updateBranchDraft(effectiveBranchId, (cur) => ({
                                ...cur,
                                leaveRules: cur.leaveRules.map((item, idx) =>
                                  idx === rIdx ? { ...item, minDays: val } : item,
                                ),
                              }));
                            }}
                          />
                        </label>
                        <label className="field-label text-xs">
                          Max Days (Optional)
                          <input
                            type="number"
                            min={0}
                            className="field"
                            value={rule.maxDays ?? ""}
                            onChange={(e) => {
                              const val = e.target.value.trim() ? Number(e.target.value) : undefined;
                              updateBranchDraft(effectiveBranchId, (cur) => ({
                                ...cur,
                                leaveRules: cur.leaveRules.map((item, idx) =>
                                  idx === rIdx ? { ...item, maxDays: val } : item,
                                ),
                              }));
                            }}
                          />
                        </label>
                      </div>

                      <ol className="space-y-2">
                        {rule.steps.map((stepRole, sIdx) => {
                          const isLast = sIdx === rule.steps.length - 1;
                          return (
                            <li key={`${stepRole}-${sIdx}`} className="flex flex-wrap items-center gap-2 text-sm">
                              <span className="chip">{sIdx + 1}</span>
                              <select
                                className="field max-w-[16rem]"
                                disabled={isLast}
                                value={isLast ? "hr" : sanitizeRole(stepRole)}
                                onChange={(e) =>
                                  updateBranchDraft(effectiveBranchId, (cur) => ({
                                    ...cur,
                                    leaveRules: cur.leaveRules.map((item, idx) =>
                                      idx === rIdx
                                        ? {
                                            ...item,
                                            steps: item.steps.map((st, si) =>
                                              si === sIdx ? (e.target.value as ApproverRole) : st,
                                            ),
                                          }
                                        : item,
                                    ),
                                  }))
                                }
                              >
                                {ROLE_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                              </select>
                              {isLast && <span className="pill ok text-xs">Final Acceptor</span>}
                              {!isLast && (
                                <button
                                  type="button"
                                  className="chip cursor-pointer text-[var(--danger)]"
                                  onClick={() =>
                                    updateBranchDraft(effectiveBranchId, (cur) => ({
                                      ...cur,
                                      leaveRules: cur.leaveRules.map((item, idx) =>
                                        idx === rIdx
                                          ? { ...item, steps: item.steps.filter((_, si) => si !== sIdx) }
                                          : item,
                                      ),
                                    }))
                                  }
                                >
                                  Remove
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ol>

                      <button
                        type="button"
                        className="btn ghost slim text-xs"
                        onClick={() =>
                          updateBranchDraft(effectiveBranchId, (cur) => ({
                            ...cur,
                            leaveRules: cur.leaveRules.map((item, idx) => {
                              if (idx !== rIdx) return item;
                              const nextSteps = [...item.steps];
                              nextSteps.splice(Math.max(0, nextSteps.length - 1), 0, "supervisor");
                              return { ...item, steps: nextSteps };
                            }),
                          }))
                        }
                      >
                        <Plus size={12} /> Add Pre-HR Step
                      </button>
                    </div>
                  ))}
                </div>

                {/* Branch Succession Approval Chain */}
                <div className="space-y-3 border-t border-[var(--line)] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--ink)]">Branch Succession &amp; Promotion Approval Chain</h3>
                      <p className="text-xs text-[var(--muted)]">
                        Custom review steps inside {selectedBranchUnit.name} before final acceptance by HR.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn ghost slim"
                      onClick={() =>
                        updateBranchDraft(effectiveBranchId, (cur) => {
                          const next = [...cur.successionChain];
                          const insertAt = Math.max(0, next.length - 1);
                          next.splice(insertAt, 0, {
                            id: `bss-${effectiveBranchId}-${Date.now()}`,
                            order: insertAt + 1,
                            label: `${selectedBranchUnit.name} Review Step ${insertAt + 1}`,
                            role: "branch_manager",
                          });
                          return {
                            ...cur,
                            successionChain: next.map((s, i) => ({ ...s, order: i + 1 })),
                          };
                        })
                      }
                    >
                      <Plus size={13} /> Add Pre-HR Step
                    </button>
                  </div>

                  <ol className="space-y-2">
                    {currentBranchDraft.successionChain.map((step, sIdx) => {
                      const isLast = sIdx === currentBranchDraft.successionChain.length - 1;
                      return (
                        <li key={step.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 text-sm">
                          <span className="chip font-bold">{sIdx + 1}</span>
                          <input
                            className="field min-w-[180px] flex-1"
                            value={step.label}
                            onChange={(e) =>
                              updateBranchDraft(effectiveBranchId, (cur) => ({
                                ...cur,
                                successionChain: cur.successionChain.map((s, i) =>
                                  i === sIdx ? { ...s, label: e.target.value } : s,
                                ),
                              }))
                            }
                            placeholder="Step description"
                          />
                          <select
                            className="field max-w-[15rem]"
                            disabled={isLast}
                            value={isLast ? "hr" : sanitizeRole(step.role)}
                            onChange={(e) =>
                              updateBranchDraft(effectiveBranchId, (cur) => ({
                                ...cur,
                                successionChain: cur.successionChain.map((s, i) =>
                                  i === sIdx ? { ...s, role: e.target.value as ApproverRole } : s,
                                ),
                              }))
                            }
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                          {isLast && <span className="pill ok text-xs">Final Acceptor</span>}
                          {!isLast && (
                            <button
                              type="button"
                              className="chip cursor-pointer text-[var(--danger)]"
                              onClick={() =>
                                updateBranchDraft(effectiveBranchId, (cur) => ({
                                  ...cur,
                                  successionChain: cur.successionChain
                                    .filter((_, i) => i !== sIdx)
                                    .map((s, i) => ({ ...s, order: i + 1 })),
                                }))
                              }
                            >
                              Remove
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3">
                  {savedBranchConfig && (
                    <button
                      type="button"
                      className="btn ghost text-[var(--danger)]"
                      disabled={busy}
                      onClick={() => void handleResetBranchChain()}
                    >
                      <RotateCcw size={14} /> Reset to Institution Default
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => void handleSaveBranchChain()}
                  >
                    <ShieldCheck size={15} /> {busy ? "Saving…" : `Save Chains for ${selectedBranchUnit.name}`}
                  </button>
                </div>
              </div>
            </Panel>
          ) : (
            <Panel title="Branch Configuration Access" icon={<Building2 size={15} />}>
              <p className="text-sm text-[var(--muted)]">
                Branch Managers, Regional Directors, HR, and Institution Administrators can configure branch-specific approval chains.
              </p>
            </Panel>
          )}
        </div>
      )}

      {tab === "decision_makers" && (
        <div className="space-y-4">
          <Panel
            title="Decision Makers by Level"
            icon={<Users size={15} />}
            extra={(
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill info">{decisionMakers.length} assigned</span>
                {isOrgWideConfigManager && (
                  <button
                    type="button"
                    className="btn slim"
                    onClick={() => openDecisionMakerModal("organization")}
                  >
                    <Plus size={14} /> Assign Decision Maker
                  </button>
                )}
              </div>
            )}
          >
            <p className="mb-4 text-sm text-[var(--muted)]">
              Assign reviewers and operational leads across the organization, regions, branches, departments, and teams. Final acceptance across the institution rests with HR.
            </p>

            <div className="grid gap-3 md:grid-cols-2">
              {SCOPE_LEVELS.map(({ value, label }) => {
                const members = decisionMakers.filter((dm) => dm.level === value);
                const unitLeads = activeUnits
                  .filter((u) => (value === "organization" ? !u.parentId : u.kind === value) && u.headId)
                  .map((u) => ({
                    unit: u,
                    head: activePeople.find((p) => p.id === u.headId && p.role !== "institution_admin"),
                  }))
                  .filter((row): row is { unit: typeof activeUnits[number]; head: typeof activePeople[number] } => Boolean(row.head));

                return (
                  <article key={value} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold">{label}</h3>
                      <div className="flex items-center gap-1.5">
                        <span className="pill muted">{members.length} decision maker{members.length === 1 ? "" : "s"}</span>
                        {isOrgWideConfigManager && (
                          <button
                            type="button"
                            className="btn ghost slim !px-2 !py-1 text-xs"
                            onClick={() => openDecisionMakerModal(value)}
                          >
                            <Plus size={12} /> Add
                          </button>
                        )}
                      </div>
                    </div>

                    {members.length > 0 ? (
                      <ul className="mt-3 space-y-2">
                        {members.map((dm) => {
                          const person = dm.personId ? activePeople.find((p) => p.id === dm.personId) : undefined;
                          return (
                            <li key={dm.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)]/45 px-3 py-2 text-sm">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <Face name={dm.personName} src={person?.avatarDataUrl} size={32} />
                                <div className="min-w-0">
                                  <p className="truncate font-semibold">{dm.personName}</p>
                                  <p className="truncate text-xs text-[var(--muted)]">
                                    {dm.title}{dm.unitName ? ` · ${dm.unitName}` : ""}
                                  </p>
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {dm.domains.map((d) => (
                                      <span key={d} className="pill info text-[0.65rem] capitalize">{d}</span>
                                    ))}
                                    {dm.canFinalApprove && <span className="pill ok text-[0.65rem]">Final Approver (HR)</span>}
                                  </div>
                                </div>
                              </div>
                              {isOrgWideConfigManager && (
                                <button
                                  type="button"
                                  className="icon-btn grid shrink-0"
                                  aria-label={`Remove ${dm.personName}`}
                                  disabled={busy}
                                  onClick={() => void handleRemoveDecisionMaker(dm.id)}
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-[var(--muted)]">No explicit decision maker assigned at this level yet.</p>
                    )}

                    {unitLeads.length > 0 && isOrgWideConfigManager && (
                      <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                        <p className="text-[0.68rem] font-bold uppercase tracking-wider text-[var(--muted)]">
                          Quick-add from Structure Leads
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {unitLeads.map(({ unit, head }) => {
                            const already = members.some((m) => m.personId === head.id && m.unitId === unit.id);
                            if (already) return null;
                            return (
                              <button
                                key={`${unit.id}-${head.id}`}
                                type="button"
                                className="btn ghost slim text-xs"
                                disabled={busy}
                                onClick={() => {
                                  const nextList: DecisionMaker[] = [
                                    ...decisionMakers,
                                    {
                                      id: `dm-${Date.now()}`,
                                      level: value,
                                      unitId: unit.id,
                                      unitName: unit.name,
                                      personId: head.id,
                                      personName: fullName(head),
                                      title: head.title,
                                      domains: ["all"],
                                      canFinalApprove: head.role === "hr",
                                    },
                                  ];
                                  setDecisionMakers(nextList);
                                  void apply(saveDecisionMakersAction(nextList), `Assigned ${fullName(head)} as decision maker for ${unit.name}.`);
                                }}
                              >
                                <Plus size={12} /> {fullName(head)} ({unit.name})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </Panel>
        </div>
      )}

      {chainModalOpen && isOrgWideConfigManager && (
        <Modal title="Add New Institution Approval Chain" wide onClose={() => { if (!busy) setChainModalOpen(false); }}>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={handleCreateApprovalChain}>
            <p className="text-sm text-[var(--muted)] md:col-span-2">
              Define an institution-wide workflow rule specifying which requests it covers and the approval sequence ending with <strong>HR</strong> as final approver.
            </p>

            <label className="field-label md:col-span-2">
              Chain Name *
              <input
                className="field"
                value={newRuleLabel}
                onChange={(e) => setNewRuleLabel(e.target.value)}
                placeholder="e.g. Extended Annual & Study Leave Approval"
                required
                minLength={2}
              />
            </label>

            <div className="field-label md:col-span-2">
              <span>Request / Leave Types Covered</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {["annual", "sick", "maternity", "paternity", "study", "compassionate", "emergency"].map((preset) => {
                  const currentList = newRuleTypes.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
                  const active = currentList.includes(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? currentList.filter((x) => x !== preset)
                          : [...currentList, preset];
                        setNewRuleTypes(next.join(", "));
                      }}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${
                        active
                          ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                          : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              <input
                className="field mt-2"
                value={newRuleTypes}
                onChange={(e) => setNewRuleTypes(e.target.value)}
                placeholder="annual, sick, study (leave blank for all types)"
              />
            </div>

            <label className="field-label">
              Minimum Days (Optional)
              <input
                className="field"
                type="number"
                min={0}
                value={newRuleMinDays}
                onChange={(e) => setNewRuleMinDays(e.target.value)}
                placeholder="e.g. 5 (optional)"
              />
            </label>

            <label className="field-label">
              Maximum Days (Optional)
              <input
                className="field"
                type="number"
                min={0}
                value={newRuleMaxDays}
                onChange={(e) => setNewRuleMaxDays(e.target.value)}
                placeholder="e.g. 30 (optional)"
              />
            </label>

            <div className="field-label md:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span>Approval Steps (In Order · Ends with HR) *</span>
                <button
                  type="button"
                  className="btn ghost slim text-xs"
                  onClick={() => {
                    const next = [...newRuleSteps];
                    next.splice(Math.max(0, next.length - 1), 0, "branch_manager");
                    setNewRuleSteps(next);
                  }}
                >
                  <Plus size={12} /> Add Pre-HR Step
                </button>
              </div>
              <ol className="mt-2 space-y-2">
                {newRuleSteps.map((stepRole, idx) => {
                  const isLast = idx === newRuleSteps.length - 1;
                  return (
                    <li key={`${stepRole}-${idx}`} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 p-2 text-sm">
                      <span className="chip font-bold">Step {idx + 1}</span>
                      <select
                        className="field min-w-[160px] flex-1"
                        disabled={isLast}
                        value={isLast ? "hr" : sanitizeRole(stepRole)}
                        onChange={(e) =>
                          setNewRuleSteps(newRuleSteps.map((s, i) => (i === idx ? (e.target.value as ApproverRole) : s)))
                        }
                      >
                        {ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                      {isLast && <span className="pill ok text-xs">Final Acceptor</span>}
                      {!isLast && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            className="chip cursor-pointer"
                            disabled={idx === 0}
                            onClick={() => {
                              if (idx === 0) return;
                              const copy = [...newRuleSteps];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              setNewRuleSteps(copy);
                            }}
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            className="chip cursor-pointer"
                            disabled={idx >= newRuleSteps.length - 2}
                            onClick={() => {
                              if (idx >= newRuleSteps.length - 2) return;
                              const copy = [...newRuleSteps];
                              [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                              setNewRuleSteps(copy);
                            }}
                          >
                            Down
                          </button>
                          {newRuleSteps.length > 1 && (
                            <button
                              type="button"
                              className="chip cursor-pointer text-[var(--danger)]"
                              onClick={() => setNewRuleSteps(newRuleSteps.filter((_, i) => i !== idx))}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3 md:col-span-2">
              <button type="button" className="btn ghost" disabled={busy} onClick={() => setChainModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn" disabled={busy}>
                <Plus size={14} /> {busy ? "Saving…" : "Create & Publish Chain"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {dmModalOpen && isOrgWideConfigManager && (
        <Modal title="Assign a Decision Maker" wide onClose={() => { if (!busy) setDmModalOpen(false); }}>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={handleAddDecisionMaker}>
            <p className="text-sm text-[var(--muted)] md:col-span-2">
              Designate operational reviewers at a specific organizational level. Institution Administrators monitor operations; HR performs final approvals.
            </p>

            <label className="field-label">
              Decision Scope Level *
              <select
                className="field"
                value={dmLevel}
                onChange={(e) => {
                  setDmLevel(e.target.value as DecisionScopeLevel);
                  setDmUnitId("");
                }}
              >
                {SCOPE_LEVELS.map((lvl) => (
                  <option key={lvl.value} value={lvl.value}>{lvl.label}</option>
                ))}
              </select>
            </label>

            {dmLevel !== "organization" && (
              <label className="field-label">
                Specific {dmLevel.charAt(0).toUpperCase() + dmLevel.slice(1)} / Unit
                <select className="field" value={dmUnitId} onChange={(e) => setDmUnitId(e.target.value)}>
                  <option value="">All {dmLevel}s</option>
                  {unitsForLevel.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} ({u.kind})</option>
                  ))}
                </select>
              </label>
            )}

            <label className="field-label">
              Select Employee from Directory
              <select
                className="field"
                value={dmPersonId}
                onChange={(e) => {
                  setDmPersonId(e.target.value);
                  const p = activePeople.find((item) => item.id === e.target.value);
                  if (p) {
                    setDmName(fullName(p));
                    setDmTitle(p.title);
                    setDmFinal(p.role === "hr");
                  }
                }}
              >
                <option value="">Choose an active employee (or type custom below)</option>
                {activePeople
                  .filter((p) => p.role !== "institution_admin")
                  .map((p) => (
                    <option key={p.id} value={p.id}>{fullName(p)} · {p.title}</option>
                  ))}
              </select>
            </label>

            <label className="field-label">
              Decision Maker Name *
              <input
                className="field"
                value={dmName}
                onChange={(e) => setDmName(e.target.value)}
                placeholder="e.g. Nana Adjei"
                required={!dmPersonId}
              />
            </label>

            <label className="field-label">
              Decision Authority Title *
              <input
                className="field"
                value={dmTitle}
                onChange={(e) => setDmTitle(e.target.value)}
                placeholder="e.g. Branch Manager / Head of HR"
              />
            </label>

            <div className="field-label">
              <span>Decision Domains</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {DECISION_DOMAINS.map((dom) => {
                  const active = dmDomains.includes(dom.value);
                  return (
                    <button
                      key={dom.value}
                      type="button"
                      onClick={() => {
                        if (dom.value === "all") setDmDomains(["all"]);
                        else {
                          const cleaned = dmDomains.filter((d) => d !== "all");
                          setDmDomains(
                            active
                              ? cleaned.filter((d) => d !== dom.value)
                              : [...cleaned, dom.value],
                          );
                        }
                      }}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                        active
                          ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                          : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                      }`}
                    >
                      {dom.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-sm md:col-span-2">
              <input
                type="checkbox"
                checked={dmFinal}
                onChange={(e) => setDmFinal(e.target.checked)}
              />
              Mark as HR final approval authority
            </label>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3 md:col-span-2">
              <button type="button" className="btn ghost" disabled={busy} onClick={() => setDmModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn" disabled={busy}>
                <Plus size={14} /> {busy ? "Saving…" : "Assign Decision Maker"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {tab === "history" && (
        <Panel title="Decided History" icon={<CheckCircle2 size={15} />}>
          <div className="overflow-auto">
            <table className="data-table">
              <thead><tr><th>Employee / Plan</th><th>Type</th><th>Period</th><th>Status</th></tr></thead>
              <tbody>
                {data.requests.filter((request) => activePersonIds.has(request.personId) && ["approved", "declined", "completed", "cancelled"].includes(request.status)).slice(0, 12).map((request) => {
                  const owner = activePeople.find((p) => p.id === request.personId);
                  return (
                    <tr key={request.id}>
                      <td><span className="inline-flex items-center gap-2"><Face name={fullName(owner)} src={owner?.avatarDataUrl} size={28} /><span className="font-semibold">{fullName(owner)}</span></span></td>
                      <td className="capitalize">{request.typeKey} leave ({request.days}d)</td>
                      <td className="text-xs text-[var(--muted)]">{request.start} → {request.end}</td>
                      <td><span className={`pill ${request.status === "approved" || request.status === "completed" ? "ok" : "bad"} capitalize`}>{request.status}</span></td>
                    </tr>
                  );
                })}
                {data.cycles.filter((cycle) => cycle.status === "approved" || cycle.status === "archived").map((cycle) => (
                  <tr key={cycle.id}>
                    <td><span className="inline-flex items-center gap-2"><Face name={cycle.name} mark="place" size={28} /><span className="font-semibold">{cycle.name}</span></span></td>
                    <td>Succession plan</td>
                    <td className="text-xs text-[var(--muted)]">{cycle.period}</td>
                    <td><span className="pill ok capitalize">{cycle.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
