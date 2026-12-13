"use client";

import { useState } from "react";
import { addFeedbackAction, addGoalAction, advanceAppraisalAction, deleteEntriesAction, deleteEntryAction, updateKpiAction } from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { formatScore, gradeFromScore, prorateForLeave, rag, weightedScore } from "@/lib/performance-engine";
import { can } from "@/lib/permissions";
import { fullName, peopleInScope } from "@/lib/scope";
import { Metrics } from "@/components/workspace/command";
import { ExportMenu } from "@/components/workspace/export-menu";
import { Stage } from "@/components/workspace/stage";
import { useWorkspace } from "@/components/workspace/state";

export function PerformanceScreen() {
  const { data, setData, user, t, pack, copy, orgName } = useWorkspace();
  const people = peopleInScope(data, user);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [tab, setTab] = useState("KPIs");
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [selectedFeedback, setSelectedFeedback] = useState<string[]>([]);
  const [selectedAssessments, setSelectedAssessments] = useState<string[]>([]);
  const [deletingBulk, setDeletingBulk] = useState(false);
  const paused = data.requests.filter((r) => r.pauseKpi && ["approved", "in_progress", "completed"].includes(r.status)).reduce((sum, r) => sum + r.days, 0);
  const scored = people.map((person) => weightedScore(data.kpis.filter((kpi) => kpi.personId === person.id))).filter((score) => score > 0);
  const average = scored.length ? scored.reduce((sum, score) => sum + score, 0) / scored.length : 0;

  async function apply(result: { ok: boolean; error?: string; snapshot?: typeof data }, okMsg?: string) {
    if (!result.ok || !result.snapshot) {
      setError(result.error ?? "Blocked.");
      setSavedMsg("");
    } else {
      setError("");
      setData(result.snapshot);
      if (okMsg) setSavedMsg(okMsg);
    }
  }

  function perfDataset() {
    if (tab === "Goals") {
      return {
        filename: `${orgName}-goals`,
        sheetName: "Goals",
        headers: ["Employee", "Goal", "Pillar", "Status", "Year"],
        rows: data.goals
          .filter((g) => people.some((p) => p.id === g.personId))
          .map((g) => [fullName(data.people.find((p) => p.id === g.personId)), g.title, g.pillar, g.status, g.year]),
      };
    }
    if (tab === "Appraisals") {
      return {
        filename: `${orgName}-appraisals`,
        sheetName: "Appraisals",
        headers: ["Employee", "Cycle", "Stage", "Self Score", "Manager Score", "Final Score", "Grade"],
        rows: data.appraisals
          .filter((a) => people.some((p) => p.id === a.personId))
          .map((a) => [fullName(data.people.find((p) => p.id === a.personId)), a.cycle, a.stage, a.selfScore ?? "", a.managerScore ?? "", a.finalScore ?? "", a.grade ?? ""]),
      };
    }
    if (tab === "Assessments") {
      return {
        filename: `${orgName}-assessments`,
        sheetName: "Assessments",
        headers: ["Employee", "Category", "Method", "Score", "Date", "Status", "Notes"],
        rows: data.assessments
          .filter((a) => people.some((p) => p.id === a.personId))
          .map((a) => [fullName(data.people.find((p) => p.id === a.personId)), a.category ?? "", a.kind, a.score, a.date, a.status ?? "", a.notes]),
      };
    }
    if (tab === "PIPs") {
      return {
        filename: `${orgName}-pips`,
        sheetName: "PIPs",
        headers: ["Employee", "Start", "End", "Reason", "Targets", "Outcome"],
        rows: data.pips
          .filter((r) => people.some((p) => p.id === r.personId))
          .map((r) => [fullName(data.people.find((p) => p.id === r.personId)), r.start, r.end, r.reason, r.targets, r.outcome]),
      };
    }
    if (tab === "Check-ins") {
      return {
        filename: `${orgName}-checkins`,
        sheetName: "Check-ins",
        headers: ["Employee", "Kind", "Date", "Notes"],
        rows: data.checkins
          .filter((r) => people.some((p) => p.id === r.personId))
          .map((r) => [fullName(data.people.find((p) => p.id === r.personId)), r.kind, r.date, r.notes]),
      };
    }
    if (tab === "360") {
      return {
        filename: `${orgName}-360-feedback`,
        sheetName: "360 Feedback",
        headers: ["Subject", "Relationship", "Score", "Comments"],
        rows: data.feedback360
          .filter((r) => people.some((p) => p.id === r.subjectId))
          .map((r) => [fullName(data.people.find((p) => p.id === r.subjectId)), r.relationship, r.score, r.comments]),
      };
    }
    return {
      filename: `${orgName}-kpis`,
      sheetName: "KPIs",
      headers: ["Employee", "KPI", "Weight %", "Actual", "Target", "Unit", "Status", "Period"],
      rows: data.kpis
        .filter((k) => people.some((p) => p.id === k.personId))
        .map((k) => [fullName(data.people.find((p) => p.id === k.personId)), k.name, k.weight, k.actual, k.target, k.unit, rag(k), k.period]),
    };
  }

  return (
    <div className="console-page studio-page">
      <div className="room-hero flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="kicker">{t("performance") === "performance" ? "Performance" : t("kpi")}</p>
          <h1 className="display text-4xl">{copy("ui.perfLead")}</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">{prorateForLeave(0, paused, 180).note ?? "No protected leave is pausing the clock right now."}</p>
        </div>
        <ExportMenu getData={perfDataset} />
      </div>
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      <Metrics items={[
        { tone: "teal", label: `Weighted ${t("kpi")}`, value: average ? formatScore(average) : "—", note: "5.00 means every weighted target is met" },
        { tone: "ink", label: "People with a score", value: String(scored.length), note: "Only people in your tree" },
        { tone: "amber", label: "Open reviews", value: String(data.appraisals.filter((row) => people.some((person) => person.id === row.personId) && row.stage !== "finalized").length), note: "Not finalized" },
        { tone: "rose", label: "Protected days", value: String(paused), note: "Leave that pauses the clock" },
      ]} />
      <div className="tab-row" role="tablist">
        {([
          ["Goals", "ui.tab.goals"],
          ["KPIs", "ui.tab.kpis"],
          ["Appraisals", "ui.tab.appraisals"],
          ["Assessments", "ui.tab.assessments"],
          ["PIPs", "ui.tab.pips"],
          ["Check-ins", "ui.tab.checkins"],
          ["360", "ui.tab.feedback"],
        ] as const).map(([name, key]) => (
          <button key={name} className={tab === name ? "tab on" : "tab"} role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>{copy(key)}</button>
        ))}
      </div>
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      <Stage tab={tab}>
      {tab === "Goals" && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            {data.objectives.map((objective) => (
              <article key={objective.id} className="glass p-4">
                <p className="text-xs text-[var(--muted)]">{pack.pillars.find((p) => p.value === objective.pillar)?.label ?? objective.pillar}</p>
                <h2 className="mt-1 font-semibold">{objective.title}</h2>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--line)]">
                  <div className="h-full" style={{ width: `${objective.progress * 100}%`, background: "var(--primary)" }} />
                </div>
              </article>
            ))}
          </div>
          {(() => {
            const visibleGoals = data.goals.filter((g) => people.some((p) => p.id === g.personId));
            const deletable = visibleGoals.filter((g) => g.personId === user.personId || can(user.role, "people.edit"));
            const valid = selectedGoals.filter((id) => deletable.some((g) => g.id === id));
            return (
              <>
                {deletable.length > 0 && (
                  <BulkActionBar
                    selectedCount={valid.length}
                    totalCount={deletable.length}
                    allSelected={valid.length === deletable.length}
                    onToggleAll={() => setSelectedGoals(valid.length === deletable.length ? [] : deletable.map((g) => g.id))}
                    onClear={() => setSelectedGoals([])}
                    deleting={deletingBulk}
                    onDelete={async () => {
                      if (!window.confirm(`Delete ${valid.length} goal(s)?`)) return;
                      setDeletingBulk(true);
                      await apply(await deleteEntriesAction("goal", valid));
                      setDeletingBulk(false);
                      setSelectedGoals([]);
                    }}
                  />
                )}
                <ul className="space-y-2">
                  {visibleGoals.map((goal) => {
                    const canDel = goal.personId === user.personId || can(user.role, "people.edit");
                    return (
                      <li key={goal.id} className="glass flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                        <span className="inline-flex items-center gap-2">
                          {canDel && (
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded accent-[var(--primary)]"
                              checked={selectedGoals.includes(goal.id)}
                              onChange={() => setSelectedGoals((prev) => prev.includes(goal.id) ? prev.filter((id) => id !== goal.id) : [...prev, goal.id])}
                              aria-label={`Select goal ${goal.title}`}
                            />
                          )}
                          <span><span className="font-semibold">{goal.title}</span> · {fullName(data.people.find((p) => p.id === goal.personId))} · {goal.pillar}</span>
                        </span>
                        {canDel && (
                          <button type="button" className="btn ghost slim" onClick={() => deleteEntryAction("goal", goal.id).then(apply)}>{copy("ui.delete")}</button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            );
          })()}
          {user.personId && (
            <form className="glass grid gap-2 p-4 md:grid-cols-[1fr_auto]" onSubmit={async (event) => {
              event.preventDefault();
              const formEl = event.currentTarget;
              const form = new FormData(formEl);
              const res = await addGoalAction(String(form.get("title")), String(form.get("pillar")));
              await apply(res, "Goal added.");
              if (res.ok) formEl.reset();
            }}>
              <input name="title" className="field" placeholder={copy("ui.goalPlaceholder")} required />
              <select name="pillar" className="field">{pack.pillars.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select>
              <button className="btn md:col-span-2">{copy("ui.addGoal")}</button>
            </form>
          )}
        </div>
      )}
      {tab === "KPIs" && people.map((person) => {
        const kpis = data.kpis.filter((k) => k.personId === person.id);
        if (!kpis.length) return null;
        const score = weightedScore(kpis);
        const weight = kpis.reduce((sum, kpi) => sum + kpi.weight, 0);
        return (
          <section key={person.id} className="glass p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">{fullName(person)}</h2>
              <p className="text-sm">{score.toFixed(2)} · {gradeFromScore(score)} {weight !== 100 && <span className="text-[var(--warning)]">· weights {weight}</span>}</p>
            </div>
            <div className="mt-3 space-y-3">
              {kpis.map((kpi) => (
                <div key={kpi.id}>
                  <div className="flex justify-between text-sm">
                    <span>{kpi.name} · {kpi.weight}%</span>
                    <span className={`rag-${rag(kpi)}`}>{kpi.actual} / {kpi.target} {kpi.unit}</span>
                  </div>
                  {(person.id === user.personId || can(user.role, "kpi.edit")) && (
                    <input className="mt-1 w-full" type="range" min={0} max={Math.max(kpi.target * 1.5, kpi.actual, 1)} value={kpi.actual} aria-label={kpi.name} onChange={(e) => updateKpiAction(kpi.id, Number(e.target.value)).then(apply)} />
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {tab === "Appraisals" && <section className="space-y-3">
        <h2 className="font-semibold">Review chain · self, supervisor, reviewer, HR, executive</h2>
        {data.appraisals.filter((a) => people.some((p) => p.id === a.personId)).map((appraisal) => {
          const subject = data.people.find((p) => p.id === appraisal.personId);
          const mine = (appraisal.stage === "self" && user.personId === appraisal.personId)
            || (appraisal.stage === "supervisor" && subject?.supervisorId === user.personId)
            || (appraisal.stage === "reviewer" && subject?.reviewerId === user.personId)
            || (appraisal.stage === "hr" && can(user.role, "appraisal.hr"))
            || (appraisal.stage === "executive" && can(user.role, "appraisal.finalize"));
          return (
            <article key={appraisal.id} className="glass p-4 text-sm">
              <p className="font-semibold">{fullName(subject)} · {appraisal.cycle}</p>
              <p className="text-[var(--muted)]">Stage: {appraisal.stage}{appraisal.grade ? ` · ${appraisal.grade} (${appraisal.finalScore})` : ""}</p>
              {appraisal.selfComments && <p className="mt-2">{appraisal.selfComments}</p>}
              {mine && appraisal.stage !== "finalized" && (
                <button className="btn mt-3" onClick={() => {
                  const note = window.prompt("Comment for this stage") ?? "Recorded.";
                  advanceAppraisalAction(appraisal.id, appraisal.stage === "self" ? 4 : null, note).then(apply);
                }}>Advance stage</button>
              )}
            </article>
          );
        })}
      </section>}
      {tab === "Assessments" && (() => {
        const visibleAssessments = data.assessments.filter((a) => people.some((p) => p.id === a.personId));
        const canDel = user.role !== "auditor" && user.role !== "employee" && user.role !== "super_admin";
        const valid = selectedAssessments.filter((id) => visibleAssessments.some((r) => r.id === id));
        return (
          <div className="space-y-2">
            {canDel && visibleAssessments.length > 0 && (
              <BulkActionBar
                selectedCount={valid.length}
                totalCount={visibleAssessments.length}
                allSelected={valid.length === visibleAssessments.length}
                onToggleAll={() => setSelectedAssessments(valid.length === visibleAssessments.length ? [] : visibleAssessments.map((r) => r.id))}
                onClear={() => setSelectedAssessments([])}
                deleting={deletingBulk}
                onDelete={async () => {
                  if (!window.confirm(`Delete ${valid.length} assessment(s)?`)) return;
                  setDeletingBulk(true);
                  await apply(await deleteEntriesAction("assessment", valid), "Assessments deleted.");
                  setDeletingBulk(false);
                  setSelectedAssessments([]);
                }}
              />
            )}
            <ul className="space-y-2">
              {visibleAssessments.map((row) => (
                <li key={row.id} className="glass flex items-start justify-between gap-3 p-4 text-sm">
                  <span className="inline-flex items-start gap-2.5">
                    {canDel && (
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                        checked={valid.includes(row.id)}
                        onChange={() => setSelectedAssessments((prev) => prev.includes(row.id) ? prev.filter((id) => id !== row.id) : [...prev, row.id])}
                        aria-label="Select assessment"
                      />
                    )}
                    <span>
                      <span className="font-semibold">{fullName(data.people.find((p) => p.id === row.personId))}</span> · {row.kind} · {row.score} · {row.date}
                      <span className="mt-1 block text-[var(--muted)]">{row.notes}</span>
                    </span>
                  </span>
                  {canDel && (
                    <button type="button" className="btn ghost slim" onClick={() => deleteEntryAction("assessment", row.id).then((r) => apply(r, "Assessment deleted."))}>
                      {copy("ui.delete")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })()}
      {tab === "PIPs" && (
        <ul className="space-y-2">
          {data.pips.filter((row) => people.some((p) => p.id === row.personId)).map((row) => (
            <li key={row.id} className="glass p-4 text-sm">
              <p className="font-semibold">{fullName(data.people.find((p) => p.id === row.personId))} · {row.outcome}</p>
              <p className="mt-1">{row.reason}</p>
              <p className="mt-1 text-[var(--muted)]">{row.start} → {row.end}. Target: {row.targets}</p>
            </li>
          ))}
          {data.pips.filter((row) => people.some((p) => p.id === row.personId)).length === 0 && <li className="text-sm text-[var(--muted)]">No plan is open in your scope.</li>}
        </ul>
      )}
      {tab === "Check-ins" && (
        <ul className="space-y-2">
          {data.checkins.filter((row) => people.some((p) => p.id === row.personId)).map((row) => (
            <li key={row.id} className="glass p-4 text-sm"><span className="font-semibold">{fullName(data.people.find((p) => p.id === row.personId))}</span> · {row.kind} · {row.date}<span className="mt-1 block">{row.notes}</span></li>
          ))}
        </ul>
      )}
      {tab === "360" && (
        <div className="space-y-3">
          {(() => {
            const visibleFb = data.feedback360.filter((row) => people.some((p) => p.id === row.subjectId));
            const deletable = visibleFb.filter((row) => row.raterId === user.personId || can(user.role, "appraisal.hr"));
            const valid = selectedFeedback.filter((id) => deletable.some((r) => r.id === id));
            return (
              <>
                {deletable.length > 0 && (
                  <BulkActionBar
                    selectedCount={valid.length}
                    totalCount={deletable.length}
                    allSelected={valid.length === deletable.length}
                    onToggleAll={() => setSelectedFeedback(valid.length === deletable.length ? [] : deletable.map((r) => r.id))}
                    onClear={() => setSelectedFeedback([])}
                    deleting={deletingBulk}
                    onDelete={async () => {
                      if (!window.confirm(`Delete ${valid.length} feedback entry(ies)?`)) return;
                      setDeletingBulk(true);
                      await apply(await deleteEntriesAction("feedback", valid));
                      setDeletingBulk(false);
                      setSelectedFeedback([]);
                    }}
                  />
                )}
                {visibleFb.map((row) => {
                  const canDel = row.raterId === user.personId || can(user.role, "appraisal.hr");
                  return (
                    <article key={row.id} className="glass p-4 text-sm">
                      <div className="flex items-start gap-3">
                        {canDel && (
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                            checked={selectedFeedback.includes(row.id)}
                            onChange={() => setSelectedFeedback((prev) => prev.includes(row.id) ? prev.filter((id) => id !== row.id) : [...prev, row.id])}
                            aria-label="Select feedback"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">{fullName(data.people.find((p) => p.id === row.subjectId))} · {row.relationship} · {row.score}</p>
                          <p className="mt-1">{row.comments}</p>
                        </div>
                        {canDel && (
                          <button type="button" className="btn ghost slim" onClick={() => deleteEntryAction("feedback", row.id).then(apply)}>{copy("ui.delete")}</button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </>
            );
          })()}
          {user.personId && (
            <form className="glass grid gap-2 p-4" onSubmit={async (event) => {
              event.preventDefault();
              const formEl = event.currentTarget;
              const form = new FormData(formEl);
              const res = await addFeedbackAction(String(form.get("subjectId")), Number(form.get("score")), String(form.get("comments")), String(form.get("relationship")));
              await apply(res, "Feedback submitted.");
              if (res.ok) formEl.reset();
            }}>
              <select name="subjectId" className="field">{people.filter((p) => p.id !== user.personId).map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</select>
              <select name="relationship" className="field"><option>peer</option><option>manager</option><option>subordinate</option></select>
              <input name="score" type="number" min={1} max={5} step={0.1} className="field" defaultValue={4} />
              <textarea name="comments" className="field" required placeholder="Evidence, not a trait." />
              <button className="btn">{copy("ui.sendFeedback")}</button>
            </form>
          )}
        </div>
      )}
      </Stage>
    </div>
  );
}
