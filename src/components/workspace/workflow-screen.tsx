"use client";

import { useState } from "react";
import { CheckCircle2, Clock, Workflow } from "lucide-react";
import { decideLeaveAction, decidePromotionAction, saveWorkflowAction } from "@/lib/actions";
import { saveCycleAction } from "@/lib/suite-actions";
import { Face, LineTabs, PageHead, Panel, StatTiles, ago } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { can } from "@/lib/permissions";
import { fullName } from "@/lib/scope";
import { canApprovePlan } from "@/lib/suite";
import { useWorkspace } from "@/components/workspace/state";
import type { ApproverRole, WorkflowRule } from "@/lib/types";

const ROLES: ApproverRole[] = ["supervisor", "branch_manager", "regional_hr", "hr", "executive"];

export function WorkflowScreen() {
  const { data, setData, user, pack, orgName, tx } = useWorkspace();
  const [rules, setRules] = useState<WorkflowRule[]>(data.tenant.workflow?.length ? data.tenant.workflow : pack.workflow);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [tab, setTab] = useState("pending");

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

  const canEditChains = can(user.role, "workflow.edit");
  const canDecidePromotion = can(user.role, "appraisal.hr") || can(user.role, "appraisal.finalize");
  const pendingLeave = data.requests.filter((request) => ["submitted", "in_review"].includes(request.status));
  const pendingPlans = data.cycles.filter((cycle) => cycle.status === "in_review" || cycle.status === "open");
  const pendingPromotions = data.promotions.filter((row) => row.status === "pending");
  const pendingCount = pendingLeave.length + pendingPlans.length + pendingPromotions.length;

  async function apply(result: { ok: boolean; error?: string; snapshot?: typeof data }, msg?: string) {
    if (!result.ok || !result.snapshot) {
      setError(result.error ?? "Could not update that item.");
      setSavedMsg("");
    } else {
      setError("");
      setData(result.snapshot);
      if (msg) setSavedMsg(msg);
    }
  }

  return (
    <div className="console-page">
      <PageHead
        icon={<Workflow size={22} />}
        title="Approvals"
        subtitle="New requests use the chain you publish. Requests already on the road keep the chain they started with."
        actions={(
          <ExportMenu
            getData={() =>
              tab === "history"
                ? {
                    filename: `${orgName}-approval-history`,
                    sheetName: "Approval History",
                    headers: ["Employee / Plan", "Type", "Period", "Status"],
                    rows: [
                      ...data.requests
                        .filter((r) => ["approved", "declined", "completed", "cancelled"].includes(r.status))
                        .map((r) => [fullName(data.people.find((p) => p.id === r.personId)), `${r.typeKey} leave (${r.days}d)`, `${r.start} to ${r.end}`, r.status]),
                      ...data.cycles
                        .filter((c) => c.status === "approved" || c.status === "archived")
                        .map((c) => [c.name, "Succession plan", c.period, c.status]),
                    ],
                  }
                : {
                    filename: `${orgName}-pending-approvals`,
                    sheetName: "Pending Approvals",
                    headers: ["Category", "Subject", "Detail", "Status"],
                    rows: [
                      ...pendingLeave.map((r) => ["Leave", fullName(data.people.find((p) => p.id === r.personId)), `${r.typeKey} (${r.days}d)`, r.status]),
                      ...pendingPlans.map((c) => ["Succession Plan", c.name, c.period, c.status]),
                      ...pendingPromotions.map((p) => ["Promotion", fullName(data.people.find((x) => x.id === p.personId)), `${p.fromTitle} -> ${p.toTitle}`, p.status]),
                    ],
                  }
            }
          />
        )}
      />
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      <StatTiles items={[
        { label: "Leave waiting", value: String(pendingLeave.length), tone: pendingLeave.length ? "amber" : "green" },
        { label: "Plans in motion", value: String(pendingPlans.length), tone: "blue" },
        { label: "Promotions", value: String(pendingPromotions.length), tone: pendingPromotions.length ? "amber" : "green" },
        { label: "Chains", value: String(rules.length), tone: "blue" },
      ]} />
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "pending", label: `Pending (${pendingCount})` }, { id: "history", label: "History" }, { id: "chains", label: "Chains" }]} />
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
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
                <Face name={fullName(owner)} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold capitalize">{request.typeKey} leave request</p>
                  <p className="text-sm text-[var(--muted)]">{fullName(owner)} · {request.days} days · {ago(request.start)}</p>
                </div>
                {canDecideThis ? (
                  <>
                    <button type="button" className="btn slim" onClick={() => decideLeaveAction(request.id, "approved", "Approved.").then(apply)}>Approve</button>
                    <button type="button" className="btn ghost slim" onClick={() => {
                      const comment = window.prompt("Reason for rejection") ?? "";
                      if (comment.trim().length >= 3) decideLeaveAction(request.id, "declined", comment).then(apply);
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
                <button type="button" className="btn slim" onClick={() => saveCycleAction({ id: cycle.id, status: "approved" }).then(apply)}>Approve</button>
              )}
            </article>
          ))}
          {pendingPromotions.map((row) => (
            <article key={row.id} className="approval-card">
              <Face name={fullName(data.people.find((person) => person.id === row.personId))} size={40} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Promotion</p>
                <p className="text-sm text-[var(--muted)]">{fullName(data.people.find((person) => person.id === row.personId))} · {row.fromTitle} → {row.toTitle}</p>
              </div>
              {canDecidePromotion ? (
                <>
                  <button type="button" className="btn slim" onClick={() => decidePromotionAction(row.id, "approved").then(apply)}>Approve</button>
                  <button type="button" className="btn ghost slim" onClick={() => decidePromotionAction(row.id, "declined").then(apply)}>Reject</button>
                </>
              ) : (
                <span className="chip text-xs">Awaiting HR / Executive</span>
              )}
            </article>
          ))}
          {pendingCount === 0 && <p className="text-sm text-[var(--muted)]">Nothing is waiting.</p>}
        </Panel>
      )}
      {tab === "history" && (
        <Panel title="Decided History" icon={<CheckCircle2 size={15} />}>
          <div className="overflow-auto">
            <table className="data-table">
              <thead><tr><th>Employee / Plan</th><th>Type</th><th>Period</th><th>Status</th></tr></thead>
              <tbody>
                {data.requests.filter((request) => ["approved", "declined", "completed", "cancelled"].includes(request.status)).slice(0, 12).map((request) => {
                  const owner = data.people.find((p) => p.id === request.personId);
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
      {tab === "chains" && (
      <div className="grid gap-4">
        <Panel title="Succession plan chain" className="text-sm">
          <p className="mt-2">Department head nominates. HR reviews. {data.tenant.settings?.approvalOwner === "committee" ? "The succession committee" : "Executive management"} approves. Rejection sends the plan back to nominations. Delegation for leave sits on the leave desk. A plan approval never appoints the successor.</p>
          <ol className="mt-3 space-y-1">
            <li>1. Department head nominates</li>
            <li>2. HR officer reviews the record</li>
            <li>3. HR manager reviews assessments</li>
            <li>4. {data.tenant.settings?.approvalOwner === "committee" ? "Succession committee recommends and approves" : "Succession committee recommends, executive management approves"}</li>
          </ol>
        </Panel>
      {rules.map((rule) => (
        <Panel key={rule.id} title={rule.label}>
          <p className="text-xs text-[var(--muted)]">{rule.typeKeys?.join(", ") || "any type"}{rule.maxDays != null ? ` · up to ${rule.maxDays} days` : ""}{rule.minDays != null ? ` · from ${rule.minDays} days` : ""}</p>
          <ol className="mt-3 space-y-2">
            {rule.steps.map((step, index) => (
              <li key={step + index} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="chip">{index + 1}</span>
                <select className="field" disabled={!canEditChains} value={step} aria-label={`Step ${index + 1}`} onChange={(e) => setRules(rules.map((item) => item.id === rule.id ? { ...item, steps: item.steps.map((s, i) => i === index ? e.target.value as ApproverRole : s) } : item))}>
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
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      {canEditChains ? (
        <button type="button" className="btn w-fit" onClick={async () => {
          const result = await saveWorkflowAction(rules);
          await apply(result, "Approval chain published.");
        }}>{tx("Publish chain")}</button>
      ) : (
        <p className="text-xs text-[var(--muted)]">Workflow chains are read-only for your role. HR or Institution Admin can publish updates.</p>
      )}
    </div>
    )}
    </div>
  );
}
