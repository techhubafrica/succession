"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Clock, Download, FileText, Plus, ShieldCheck, Trash2, Users, Workflow } from "lucide-react";
import { decideLeaveAction, decidePromotionAction, saveWorkflowAction } from "@/lib/actions";
import { saveCycleAction, saveDecisionMakersAction, saveSuccessionChainAction } from "@/lib/suite-actions";
import { Face, LineTabs, Modal, PageHead, Panel, StatTiles, ago } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { can } from "@/lib/permissions";
import { fullName } from "@/lib/scope";
import { canApprovePlan } from "@/lib/suite";
import { useWorkspace } from "@/components/workspace/state";
import type {
  ApproverRole,
  DecisionDomain,
  DecisionMaker,
  DecisionScopeLevel,
  SuccessionApprovalStep,
  WorkflowRule,
} from "@/lib/types";

const ROLES: ApproverRole[] = ["supervisor", "branch_manager", "regional_hr", "hr", "executive"];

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
  { id: "ss-1", order: 1, label: "Department Head Nominates", role: "branch_manager" },
  { id: "ss-2", order: 2, label: "HR Reviews Competencies & Assessments", role: "hr" },
  { id: "ss-3", order: 3, label: "Executive / Committee Final Approval", role: "executive" },
];

export function WorkflowScreen() {
  const { data, setData, user, pack, orgName, tx } = useWorkspace();
  const [rules, setRules] = useState<WorkflowRule[]>(
    data.tenant.workflow?.length ? data.tenant.workflow : pack.workflow,
  );
  const [successionChain, setSuccessionChain] = useState<SuccessionApprovalStep[]>(
    data.tenant.settings?.successionChain?.length
      ? data.tenant.settings.successionChain
      : DEFAULT_SUCCESSION_CHAIN,
  );
  const [decisionMakers, setDecisionMakers] = useState<DecisionMaker[]>(
    data.tenant.settings?.decisionMakers ?? [],
  );

  // Add new approval chain modal state
  const [chainModalOpen, setChainModalOpen] = useState(false);
  const [newRuleLabel, setNewRuleLabel] = useState("");
  const [newRuleTypes, setNewRuleTypes] = useState("annual, sick");
  const [newRuleMinDays, setNewRuleMinDays] = useState("");
  const [newRuleMaxDays, setNewRuleMaxDays] = useState("");
  const [newRuleSteps, setNewRuleSteps] = useState<ApproverRole[]>(["supervisor", "hr", "executive"]);

  // Add decision maker modal state
  const [dmModalOpen, setDmModalOpen] = useState(false);
  const [dmLevel, setDmLevel] = useState<DecisionScopeLevel>("organization");
  const [dmUnitId, setDmUnitId] = useState("");
  const [dmPersonId, setDmPersonId] = useState("");
  const [dmName, setDmName] = useState("");
  const [dmTitle, setDmTitle] = useState("");
  const [dmDomains, setDmDomains] = useState<DecisionDomain[]>(["all"]);
  const [dmFinal, setDmFinal] = useState(true);

  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("pending");

  const activeUnits = useMemo(() => data.units.filter((u) => !u.archived), [data.units]);
  const activePeople = useMemo(() => data.people.filter((p) => p.status !== "separated"), [data.people]);
  const activePersonIds = useMemo(() => new Set(activePeople.map((p) => p.id)), [activePeople]);

  const canEditChains = user.role === "institution_admin" || can(user.role, "workflow.edit");
  const canDecidePromotion = can(user.role, "appraisal.hr") || can(user.role, "appraisal.finalize");
  const pendingLeave = data.requests.filter((request) => activePersonIds.has(request.personId) && ["submitted", "in_review"].includes(request.status));
  const pendingPlans = data.cycles.filter((cycle) => cycle.status === "in_review" || cycle.status === "open");
  const pendingPromotions = data.promotions.filter((row) => activePersonIds.has(row.personId) && row.status === "pending");
  const pendingCount = pendingLeave.length + pendingPlans.length + pendingPromotions.length;

  function openNewChainModal() {
    setNewRuleLabel("");
    setNewRuleTypes("annual, sick");
    setNewRuleMinDays("");
    setNewRuleMaxDays("");
    setNewRuleSteps(["supervisor", "hr", "executive"]);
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
    setDmFinal(presetLevel === "organization" || presetLevel === "region");
    setError("");
    setDmModalOpen(true);
  }

  function move(ruleId: string, index: number, dir: -1 | 1) {
    setRules(rules.map((rule) => {
      if (rule.id !== ruleId) return rule;
      const steps = [...rule.steps];
      const next = index + dir;
      if (next < 0 || next >= steps.length) return rule;
      [steps[index], steps[next]] = [steps[next], steps[index]];
      return { ...rule, steps };
    }));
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
    if (!canEditChains) return;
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
    if (!canEditChains) return;
    if (!newRuleLabel.trim()) {
      setError("Enter a name for the new approval chain.");
      return;
    }
    const minVal = newRuleMinDays.trim() ? Number(newRuleMinDays) : undefined;
    const maxVal = newRuleMaxDays.trim() ? Number(newRuleMaxDays) : undefined;
    const nextRule: WorkflowRule = {
      id: `wf-${Date.now()}`,
      label: newRuleLabel.trim(),
      typeKeys: newRuleTypes.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
      minDays: minVal !== undefined && Number.isFinite(minVal) && minVal > 0 ? minVal : undefined,
      maxDays: maxVal !== undefined && Number.isFinite(maxVal) && maxVal > 0 ? maxVal : undefined,
      steps: newRuleSteps.length > 0 ? newRuleSteps : ["supervisor", "hr", "executive"],
    };
    const nextRules = [...rules, nextRule];
    setRules(nextRules);
    await apply(saveWorkflowAction(nextRules), `Approval chain "${nextRule.label}" created and published.`);
    setChainModalOpen(false);
  }

  async function handleRemoveDecisionMaker(id: string) {
    const nextList = decisionMakers.filter((item) => item.id !== id);
    setDecisionMakers(nextList);
    await apply(saveDecisionMakersAction(nextList), "Decision maker removed.");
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
        title="Approvals & Decision Makers"
        subtitle="Set the institution's chain of approval and assign decision makers for the organization, regions, branches, departments, and teams."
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
            {canEditChains && tab === "chains" && (
              <button type="button" className="btn" onClick={openNewChainModal}>
                <Plus size={15} /> Add Chain
              </button>
            )}
            {canEditChains && tab === "decision_makers" && (
              <button type="button" className="btn" onClick={() => openDecisionMakerModal("organization")}>
                <Plus size={15} /> Assign Decision Maker
              </button>
            )}
          </div>
        )}
      />

      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm font-medium text-[var(--success)]" role="status">{savedMsg}</p>}
      {error && <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2 text-sm text-[var(--danger)]" role="alert">{error}</p>}

      <StatTiles items={[
        { label: "Pending Decisions", value: String(pendingCount), tone: pendingCount ? "amber" : "green" },
        { label: "Approval Chains", value: String(rules.length + 1), tone: "blue" },
        { label: "Decision Makers", value: String(decisionMakers.length), tone: "teal" },
        { label: "Plans in Motion", value: String(pendingPlans.length), tone: "blue" },
      ]} />

      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "pending", label: `Pending (${pendingCount})` },
          { id: "chains", label: "Approval Chains" },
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
              can(user.role, "leave.approve") &&
              Boolean(
                activeStep &&
                  (activeStep.assigneeId === user.personId ||
                    (user.role === "hr" && (activeStep.role === "hr" || activeStep.role === "regional_hr")) ||
                    (user.role === "institution_admin" && activeStep.role === "executive")),
              );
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
                  <span className="chip text-xs">Waiting on {activeStep?.role.replaceAll("_", " ") ?? "next step"}</span>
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
              {canApprovePlan(data, user) && cycle.status === "in_review" && (
                <button type="button" className="btn slim" disabled={busy} onClick={() => void apply(saveCycleAction({ id: cycle.id, status: "approved" }), "Succession plan approved.")}>Approve</button>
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
                    <span className="inline-flex items-center gap-1 text-[var(--primary)] font-medium">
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
                  <button type="button" className="btn slim" disabled={busy} onClick={() => void apply(decidePromotionAction(row.id, "approved"), "Promotion approved.")}>Approve</button>
                  <button type="button" className="btn ghost slim" disabled={busy} onClick={() => void apply(decidePromotionAction(row.id, "declined"), "Promotion declined.")}>Reject</button>
                </>
              ) : (
                <span className="chip text-xs">Awaiting HR / Executive</span>
              )}
            </article>
          ))}
          {pendingCount === 0 && <p className="text-sm text-[var(--muted)]">Nothing is waiting.</p>}
        </Panel>
      )}

      {tab === "chains" && (
        <div className="grid gap-4">
          <Panel
            title="Succession Plan Chain of Approval"
            icon={<ShieldCheck size={15} />}
            extra={canEditChains ? (
              <button
                type="button"
                className="btn slim"
                disabled={busy}
                onClick={() => void apply(saveSuccessionChainAction(successionChain), "Succession chain of approval published.")}
              >
                {busy ? "Saving…" : "Save Succession Chain"}
              </button>
            ) : undefined}
          >
            <p className="text-sm text-[var(--muted)]">
              The institution&apos;s administrator configures the exact chain of approval for succession plans and strategic role nominations.
            </p>
            <ol className="mt-3 space-y-2">
              {successionChain.map((step, index) => (
                <li key={step.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 text-sm">
                  <span className="chip font-bold">{index + 1}</span>
                  <input
                    className="field flex-1 min-w-[180px]"
                    disabled={!canEditChains}
                    value={step.label}
                    onChange={(e) =>
                      setSuccessionChain(successionChain.map((s, i) => (i === index ? { ...s, label: e.target.value } : s)))
                    }
                    placeholder="Step description"
                  />
                  <select
                    className="field max-w-[12rem]"
                    disabled={!canEditChains}
                    value={step.role}
                    onChange={(e) =>
                      setSuccessionChain(successionChain.map((s, i) => (i === index ? { ...s, role: e.target.value as ApproverRole } : s)))
                    }
                  >
                    {ROLES.map((role) => (
                      <option key={role} value={role}>{role.replaceAll("_", " ")}</option>
                    ))}
                  </select>
                  {decisionMakers.length > 0 && (
                    <select
                      className="field max-w-[13rem]"
                      disabled={!canEditChains}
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
                  {canEditChains && (
                    <div className="flex items-center gap-1">
                      <button type="button" className="chip cursor-pointer" onClick={() => moveSuccessionStep(index, -1)}>Up</button>
                      <button type="button" className="chip cursor-pointer" onClick={() => moveSuccessionStep(index, 1)}>Down</button>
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
              ))}
            </ol>
            {canEditChains && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn ghost slim"
                  onClick={() =>
                    setSuccessionChain([
                      ...successionChain,
                      {
                        id: `ss-${Date.now()}`,
                        order: successionChain.length + 1,
                        label: `Approval Step ${successionChain.length + 1}`,
                        role: "executive",
                      },
                    ])
                  }
                >
                  <Plus size={14} /> Add Approval Step
                </button>
                <button
                  type="button"
                  className="btn slim"
                  disabled={busy}
                  onClick={() => void apply(saveSuccessionChainAction(successionChain), "Succession chain of approval published.")}
                >
                  {busy ? "Saving…" : "Save Succession Chain"}
                </button>
              </div>
            )}
          </Panel>

          {rules.map((rule) => (
            <Panel
              key={rule.id}
              title={rule.label}
              extra={canEditChains && rules.length > 1 ? (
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
                {rule.typeKeys?.join(", ") || "any type"}
                {rule.maxDays != null ? ` · up to ${rule.maxDays} days` : ""}
                {rule.minDays != null ? ` · from ${rule.minDays} days` : ""}
              </p>
              <ol className="mt-3 space-y-2">
                {rule.steps.map((step, index) => (
                  <li key={step + index} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="chip">{index + 1}</span>
                    <select
                      className="field max-w-[14rem]"
                      disabled={!canEditChains}
                      value={step}
                      aria-label={`Step ${index + 1}`}
                      onChange={(e) =>
                        setRules(rules.map((item) => item.id === rule.id ? { ...item, steps: item.steps.map((s, i) => i === index ? e.target.value as ApproverRole : s) } : item))
                      }
                    >
                      {ROLES.map((role) => <option key={role} value={role}>{role.replaceAll("_", " ")}</option>)}
                    </select>
                    {canEditChains && (
                      <>
                        <button className="chip cursor-pointer" type="button" onClick={() => move(rule.id, index, -1)}>Up</button>
                        <button className="chip cursor-pointer" type="button" onClick={() => move(rule.id, index, 1)}>Down</button>
                        {rule.steps.length > 1 && (
                          <button
                            className="chip cursor-pointer"
                            type="button"
                            onClick={() => setRules(rules.map((item) => item.id === rule.id ? { ...item, steps: item.steps.filter((_, i) => i !== index) } : item))}
                          >
                            {tx("Delete")}
                          </button>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ol>
              {canEditChains && (
                <button
                  type="button"
                  className="btn ghost slim mt-3"
                  onClick={() => setRules(rules.map((item) => item.id === rule.id ? { ...item, steps: [...item.steps, "hr"] } : item))}
                >
                  + Add step
                </button>
              )}
            </Panel>
          ))}

          {canEditChains ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn ghost" onClick={openNewChainModal}>
                <Plus size={15} /> Add New Approval Chain
              </button>
              <button
                type="button"
                className="btn w-fit"
                disabled={busy}
                onClick={() => void apply(saveWorkflowAction(rules), "Approval chains published.")}
              >
                {busy ? "Publishing…" : tx("Publish Approval Chains")}
              </button>
            </div>
          ) : (
            <p className="text-xs text-[var(--muted)]">Workflow chains are read-only for your role. Institution Admin or HR can publish updates.</p>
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
                {canEditChains && (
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
              Assign the people authorized to make decisions at the organization level, regional level, branch level, department level, and team level.
            </p>

            <div className="grid gap-3 md:grid-cols-2">
              {SCOPE_LEVELS.map(({ value, label }) => {
                const members = decisionMakers.filter((dm) => dm.level === value);
                const unitLeads = activeUnits
                  .filter((u) => (value === "organization" ? !u.parentId : u.kind === value) && u.headId)
                  .map((u) => ({
                    unit: u,
                    head: activePeople.find((p) => p.id === u.headId),
                  }))
                  .filter((row): row is { unit: typeof activeUnits[number]; head: typeof activePeople[number] } => Boolean(row.head));

                return (
                  <article key={value} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold">{label}</h3>
                      <div className="flex items-center gap-1.5">
                        <span className="pill muted">{members.length} decision maker{members.length === 1 ? "" : "s"}</span>
                        {canEditChains && (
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
                                    {dm.canFinalApprove && <span className="pill ok text-[0.65rem]">Final Approver</span>}
                                  </div>
                                </div>
                              </div>
                              {canEditChains && (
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

                    {unitLeads.length > 0 && canEditChains && (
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
                                      canFinalApprove: value === "organization" || value === "region",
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

      {chainModalOpen && canEditChains && (
        <Modal title="Add New Approval Chain" wide onClose={() => { if (!busy) setChainModalOpen(false); }}>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={handleCreateApprovalChain}>
            <p className="text-sm text-[var(--muted)] md:col-span-2">
              Define a new workflow rule specifying which requests it covers and the exact sequence of approvers.
            </p>

            <label className="field-label md:col-span-2">
              Chain Name *
              <input
                className="field"
                value={newRuleLabel}
                onChange={(e) => setNewRuleLabel(e.target.value)}
                placeholder="e.g. Executive Leave & Travel Approval"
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
                <span>Approval Steps (In Order) *</span>
                <button
                  type="button"
                  className="btn ghost slim text-xs"
                  onClick={() => setNewRuleSteps([...newRuleSteps, "hr"])}
                >
                  <Plus size={12} /> Add Step
                </button>
              </div>
              <ol className="mt-2 space-y-2">
                {newRuleSteps.map((stepRole, idx) => (
                  <li key={`${stepRole}-${idx}`} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 p-2 text-sm">
                    <span className="chip font-bold">Step {idx + 1}</span>
                    <select
                      className="field flex-1 min-w-[160px]"
                      value={stepRole}
                      onChange={(e) =>
                        setNewRuleSteps(newRuleSteps.map((s, i) => (i === idx ? (e.target.value as ApproverRole) : s)))
                      }
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{r.replaceAll("_", " ")}</option>
                      ))}
                    </select>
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
                        disabled={idx === newRuleSteps.length - 1}
                        onClick={() => {
                          if (idx === newRuleSteps.length - 1) return;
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
                  </li>
                ))}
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

      {dmModalOpen && canEditChains && (
        <Modal title="Assign a Decision Maker" wide onClose={() => { if (!busy) setDmModalOpen(false); }}>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={handleAddDecisionMaker}>
            <p className="text-sm text-[var(--muted)] md:col-span-2">
              Designate who holds formal approval authority for a specific organizational level, unit, and set of governance domains.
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
                  }
                }}
              >
                <option value="">Choose an active employee (or type custom below)</option>
                {activePeople.map((p) => (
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
                placeholder="e.g. Regional Director / Head of Finance"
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
              Grant final approval authority at this level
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
