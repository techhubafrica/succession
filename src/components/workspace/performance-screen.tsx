"use client";

import { useState } from "react";
import { addFeedbackAction, addGoalAction, advanceAppraisalAction, deleteEntriesAction, deleteEntryAction, updateKpiAction } from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { formatScore, gradeFromScore, prorateForLeave, rag, weightedScore } from "@/lib/performance-engine";
import { can } from "@/lib/permissions";
import { fullName, peopleInScope } from "@/lib/scope";
import { Metrics } from "@/components/workspace/command";
import { Stage } from "@/components/workspace/stage";
import { useWorkspace } from "@/components/workspace/state";

export function PerformanceScreen() {
  const { data, setData, user, t, pack, copy } = useWorkspace();
  const people = peopleInScope(data, user);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("KPIs");
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [selectedFeedback, setSelectedFeedback] = useState<string[]>([]);
  const [deletingBulk, setDeletingBulk] = useState(false);
  const paused = data.requests.filter((r) => r.pauseKpi && ["approved", "in_progress", "completed"].includes(r.status)).reduce((sum, r) => sum + r.days, 0);
  const scored = people.map((person) => weightedScore(data.kpis.filter((kpi) => kpi.personId === person.id))).filter((score) => score > 0);
  const average = scored.length ? scored.reduce((sum, score) => sum + score, 0) / scored.length : 0;

  async function apply(result: { ok: boolean; error?: string; snapshot?: typeof data }) {
    if (!result.ok || !result.snapshot) setError(result.error ?? "Blocked.");
    else { setError(""); setData(result.snapshot); }
  }

  return (
    <div className="console-page studio-page">
      <div className="room-hero">
        <p className="kicker">{t("performance") === "performance" ? "Performance" : t("kpi")}</p>
        <h1 className="display text-4xl">{copy("ui.perfLead")}</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">{prorateForLeave(0, paused, 180).note ?? "No protected leave is pausing the clock right now."}</p>
      </div>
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
              const form = new FormData(event.currentTarget);
              await apply(await addGoalAction(String(form.get("title")), String(form.get("pillar"))));
              if (error === "") event.currentTarget.reset();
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
      {tab === "Assessments" && (
        <ul className="space-y-2">
          {data.assessments.filter((a) => people.some((p) => p.id === a.personId)).map((row) => (
            <li key={row.id} className="glass p-4 text-sm"><span className="font-semibold">{fullName(data.people.find((p) => p.id === row.personId))}</span> · {row.kind} · {row.score} · {row.date}<span className="mt-1 block text-[var(--muted)]">{row.notes}</span></li>
          ))}
        </ul>
      )}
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
              const form = new FormData(event.currentTarget);
              await apply(await addFeedbackAction(String(form.get("subjectId")), Number(form.get("score")), String(form.get("comments")), String(form.get("relationship"))));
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
