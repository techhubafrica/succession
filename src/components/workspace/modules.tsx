"use client";

import { useState } from "react";
import { Bell, CheckCheck, MailOpen, Trash2 } from "lucide-react";
import { addWellbeingAction, decidePromotionAction, deleteEntriesAction, deleteEntryAction, giveKudoAction, markNoticeReadAction, markNoticesReadAction, respondSurveyAction } from "@/lib/actions";
import { BulkActionBar, NoticeModal } from "@/components/workspace/bulk-bar";
import { ago } from "@/components/workspace/console";
import { branchLines, establishment } from "@/lib/briefing";
import { visiblePulses } from "@/lib/cascade";
import { Metrics, OrgMap } from "@/components/workspace/command";
import { formatScore, gradeFromScore, weightedScore } from "@/lib/performance-engine";
import { can } from "@/lib/permissions";
import { fullName, peopleInScope } from "@/lib/scope";
import { AnalyticsScreen } from "@/components/workspace/analytics-screen";
import { Bars, Face, LineTabs, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { useProfile } from "@/components/workspace/person-sheet";
import { performanceBand } from "@/lib/performance-engine";
import { useWorkspace } from "@/components/workspace/state";

function Head({ kicker, title, body }: { kicker: string; title: string; body: string }) {
  return (
    <div className="room-hero">
      <p className="kicker">{kicker}</p>
      <h1 className="display mt-2 text-3xl">{title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{body}</p>
    </div>
  );
}

export function TalentScreen() {
  const { data, setData, user, copy } = useWorkspace();
  const openProfile = useProfile();
  const people = peopleInScope(data, user);
  const [error, setError] = useState("");
  const [desk, setDesk] = useState("pool");
  const [selectedKudos, setSelectedKudos] = useState<string[]>([]);
  const [deletingKudos, setDeletingKudos] = useState(false);
  const points = data.kudos.reduce<Record<string, number>>((sum, row) => {
    sum[row.toId] = (sum[row.toId] ?? 0) + row.points;
    return sum;
  }, {});
  const board = Object.entries(points).sort((a, b) => b[1] - a[1]);
  const hr = can(user.role, "appraisal.hr") || can(user.role, "appraisal.finalize");

  const high = data.talentPool.filter((row) => /high|leader/i.test(row.pool)).length;
  const ready = data.nineBox.filter((row) => row.potential === "high" && row.performance !== "low").length;
  const developing = data.developmentPlans.filter((plan) => plan.status !== "completed").length;
  const dots = people.map((person) => {
    const score = weightedScore(data.kpis.filter((kpi) => kpi.personId === person.id));
    const performance = score ? performanceBand(score) : "medium";
    const potential = person.potential === 3 ? "high" : person.potential === 2 ? "medium" : "low";
    const x = performance === "high" ? 78 : performance === "medium" ? 48 : 18;
    const y = potential === "high" ? 78 : potential === "medium" ? 48 : 18;
    const color = potential === "high" ? "#2563EB" : potential === "medium" ? "#38BDF8" : "#F59E0B";
    return { id: person.id, name: fullName(person), x, y, color };
  });
  return (
    <div className="console-page studio-page">
      <PageHead title="Talent Pool" subtitle="Identification is a development signal. It does not appoint anyone to a vacant chair." />
      <StatTiles items={[
        { label: "High Potential", value: String(high || people.filter((person) => person.potential === 3).length), tone: "blue" },
        { label: "Leadership Ready", value: String(ready || people.filter((person) => person.potential === 3).length), tone: "green" },
        { label: "In Development", value: String(developing), tone: "amber" },
      ]} />
      <LineTabs value={desk} onChange={setDesk} tabs={[{ id: "pool", label: "Pool" }, { id: "recognition", label: "Recognition" }, { id: "promotions", label: "Promotions" }]} />
      {desk === "pool" && (
      <section className="panel">
        <div className="panel-head"><h2>Talent grid</h2><div className="talent-legend"><span><b style={{ background: "#2563EB" }} />High potential</span><span><b style={{ background: "#38BDF8" }} />Potential</span><span><b style={{ background: "#F59E0B" }} />Monitor</span></div></div>
        <div className="nine" aria-label="Performance against potential">
          {dots.map((dot) => (
            <button key={dot.id} type="button" className="nine-dot" title={dot.name} style={{ left: `${dot.x}%`, bottom: `${dot.y}%`, background: dot.color }} onClick={() => openProfile(dot.id)}>
              <Face name={dot.name} size={28} />
            </button>
          ))}
          <span className="nine-axis nine-x">Performance</span>
          <span className="nine-axis nine-y">Potential</span>
        </div>
      </section>
      )}
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      {desk === "recognition" && (
      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
        <section className="space-y-3">
          {(() => {
            const deletable = data.kudos.filter((row) => row.fromId === user.personId || can(user.role, "people.edit"));
            const validSelected = selectedKudos.filter((id) => deletable.some((row) => row.id === id));
            return deletable.length > 0 ? (
              <BulkActionBar
                selectedCount={validSelected.length}
                totalCount={deletable.length}
                allSelected={validSelected.length === deletable.length}
                onToggleAll={() => setSelectedKudos(validSelected.length === deletable.length ? [] : deletable.map((r) => r.id))}
                onClear={() => setSelectedKudos([])}
                deleting={deletingKudos}
                onDelete={async () => {
                  if (!window.confirm(`Delete ${validSelected.length} recognition note(s)?`)) return;
                  setDeletingKudos(true);
                  const result = await deleteEntriesAction("kudo", validSelected);
                  setDeletingKudos(false);
                  if (result.ok && result.snapshot) { setData(result.snapshot); setSelectedKudos([]); }
                }}
              />
            ) : null;
          })()}
          {data.kudos.map((row) => {
            const canDel = row.fromId === user.personId || can(user.role, "people.edit");
            const checked = selectedKudos.includes(row.id);
            return (
            <article key={row.id} className="glass p-4">
              <div className="flex items-start gap-3">
                {canDel && (
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                    checked={checked}
                    onChange={() => setSelectedKudos((prev) => prev.includes(row.id) ? prev.filter((id) => id !== row.id) : [...prev, row.id])}
                    aria-label="Select recognition"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{row.badge} · {row.points} points</p>
                  <h2 className="mt-1 font-semibold">{fullName(data.people.find((p) => p.id === row.toId))}</h2>
                  <p className="mt-1 text-sm">{row.message}</p>
                  <p className="mt-2 text-xs text-[var(--muted)]">From {fullName(data.people.find((p) => p.id === row.fromId))}</p>
                </div>
                {canDel && (
                  <button type="button" className="btn ghost slim" onClick={async () => {
                    const result = await deleteEntryAction("kudo", row.id);
                    if (result.ok && result.snapshot) setData(result.snapshot);
                  }}>{copy("ui.delete")}</button>
                )}
              </div>
            </article>
            );
          })}
          {user.personId && (
            <form className="glass grid gap-2 p-4" onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const result = await giveKudoAction(String(form.get("toId")), String(form.get("badge")), String(form.get("message")), Number(form.get("points")));
              if (!result.ok || !result.snapshot) setError(result.error ?? "Could not post.");
              else { setError(""); setData(result.snapshot); event.currentTarget.reset(); }
            }}>
              <select name="toId" className="field">{people.filter((p) => p.id !== user.personId).map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</select>
              <input name="badge" className="field" defaultValue="Service Hero" />
              <textarea name="message" className="field" required placeholder="What they did, in one sentence." />
              <input name="points" type="number" className="field" defaultValue={50} min={10} max={200} />
              <button className="btn">{copy("ui.giveRecognition")}</button>
            </form>
          )}
        </section>
        <aside className="space-y-3">
          <article className="glass p-4">
            <h2 className="font-semibold">Leaderboard</h2>
            <ol className="mt-3 space-y-2 text-sm">
              {board.map(([id, score], index) => <li key={id}>{index + 1}. {fullName(data.people.find((p) => p.id === id))} · {score}</li>)}
            </ol>
          </article>
          <article className="glass p-4">
            <h2 className="font-semibold">Talent pool</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {data.talentPool.map((row) => <li key={row.personId}><span className="font-semibold">{fullName(data.people.find((p) => p.id === row.personId))}</span> · {row.pool}. {row.reason}</li>)}
            </ul>
          </article>
        </aside>
      </div>
      )}
      {desk === "promotions" && (
      <section className="panel space-y-3">
        <h2 className="font-semibold">Promotions</h2>
        {data.promotions.map((row) => (
          <article key={row.id} className="glass p-4 text-sm">
            <p className="font-semibold">{fullName(data.people.find((p) => p.id === row.personId))} · {row.fromTitle} → {row.toTitle}</p>
            <p className="mt-1 text-[var(--muted)]">Eligibility {row.eligibility} · {row.status}</p>
            <p className="mt-2">{row.notes}</p>
            {hr && row.status === "pending" && (
              <div className="mt-3 flex gap-2">
                <button className="btn" onClick={() => decidePromotionAction(row.id, "approved").then((result) => result.snapshot && setData(result.snapshot))}>Approve</button>
                <button className="btn ghost" onClick={() => decidePromotionAction(row.id, "declined").then((result) => result.snapshot && setData(result.snapshot))}>Decline</button>
              </div>
            )}
          </article>
        ))}
      </section>
      )}
    </div>
  );
}

export function OkrScreen() {
  const { data, user, copy } = useWorkspace();
  const people = peopleInScope(data, user);
  return (
    <div className="console-page studio-page">
      <Head kicker={copy("app.okr")} title={copy("ui.okrTitle")} body={copy("ui.okrBody")} />
      <div className="grid gap-3 md:grid-cols-3">
        {data.objectives.map((objective) => (
          <article key={objective.id} className="stat" style={{ ["--stripe" as string]: "#1f6f78" }}>
            <p className="text-xs text-[var(--muted)]">{objective.owner} · {Math.round(objective.progress * 100)}%</p>
            <h2 className="mt-2 font-semibold">{objective.title}</h2>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--line)]">
              <div className="h-full" style={{ width: `${objective.progress * 100}%`, background: "var(--accent)" }} />
            </div>
          </article>
        ))}
      </div>
      <ul className="space-y-2">
        {data.goals.filter((g) => people.some((p) => p.id === g.personId)).map((goal) => {
          const parent = data.objectives.find((o) => o.id === goal.objectiveId);
          return <li key={goal.id} className="glass p-4 text-sm"><span className="font-semibold">{goal.title}</span><span className="mt-1 block text-[var(--muted)]">{fullName(data.people.find((p) => p.id === goal.personId))} · aligns to {parent?.title ?? "a personal goal"}</span></li>;
        })}
      </ul>
    </div>
  );
}

export function ReportsScreen() {
  const { data, user, copy } = useWorkspace();
  const people = peopleInScope(data, user);
  const grades = ["Outstanding", "Exceeds", "Meets", "Developing", "Below"];
  const counts = grades.map((grade) => data.appraisals.filter((a) => a.grade === grade && people.some((p) => p.id === a.personId)).length);
  const max = Math.max(1, ...counts);
  const leaveDays = data.requests.filter((r) => r.status === "approved" || r.status === "completed" || r.status === "in_progress").reduce((s, r) => s + r.days, 0);
  const rows = people.map((person) => {
    const kpis = data.kpis.filter((k) => k.personId === person.id);
    return { person, score: kpis.length ? weightedScore(kpis) : null };
  });
  const posts = establishment(branchLines(data, user));
  const ungraded = data.appraisals.filter((row) => people.some((person) => person.id === row.personId) && !row.grade).length;
  return (
    <div className="console-page studio-page">
      <Head kicker={copy("app.reports")} title={copy("ui.reportsTitle")} body={copy("ui.reportsBody")} />
      <Metrics items={[
        { tone: "ink", label: "Posts filled", value: posts.target ? `${posts.people} of ${posts.target}` : String(people.length), note: posts.target ? `${posts.fill}% of the published target` : "People this role can see" },
        { tone: "amber", label: "Approved leave days", value: String(leaveDays), note: "Already decided" },
        { tone: "teal", label: "Open reviews", value: String(data.appraisals.filter((a) => a.stage !== "finalized" && people.some((p) => p.id === a.personId)).length), note: "Not finalized" },
        { tone: "rose", label: "Units in the tree", value: String(visiblePulses(data, user).length), note: "Each one keeps its own count" },
      ]} />
      <section className="glass p-4">
        <h2 className="font-semibold">Headcount rolled up the tree</h2>
        <div className="mt-3">
          <OrgMap pulses={visiblePulses(data, user).filter((pulse) => ["organisation", "country", "region", "branch", "department", "team"].includes(pulse.kind))} />
        </div>
      </section>
      <section className="glass p-4">
        <h2 className="font-semibold">Grades actually issued</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">{ungraded} review{ungraded === 1 ? "" : "s"} in view {ungraded === 1 ? "has" : "have"} no grade yet. Empty bands are reviews that have not closed.</p>
        <div className="mt-4 space-y-2">
          {grades.map((grade, index) => (
            <div key={grade} className="grid grid-cols-[140px_1fr_24px] items-center gap-3 text-sm">
              <span>{grade}</span>
              <span className="h-3 overflow-hidden rounded-full bg-[var(--line)]"><span className="block h-full" style={{ width: `${(counts[index] / max) * 100}%`, background: "var(--primary)" }} /></span>
              <span>{counts[index]}</span>
            </div>
          ))}
        </div>
      </section>
      {can(user.role, "people.edit") && (
        <section className="glass p-4 text-sm">
          <h2 className="font-semibold">Payroll export</h2>
          <p className="mt-1 text-[var(--muted)]">Approved leave and the latest score, ready to hand to payroll. This is a view, not a file that leaves the tenant.</p>
          <table className="mt-3 w-full text-left">
            <thead><tr className="text-[var(--muted)]"><th className="py-2">Person</th><th>Title</th><th>Score</th><th>Grade</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.person.id} className="border-t border-[var(--line)]">
                  <td className="py-2">{fullName(row.person)}</td>
                  <td>{row.person.title}</td>
                  <td>{formatScore(row.score)}</td>
                  <td>{row.score ? gradeFromScore(row.score) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

export { AnalyticsScreen };

export function CalibrationScreen() {
  const { data, copy } = useWorkspace();
  const [tab, setTab] = useState("bands");
  const grades = ["A", "B", "C", "D", "E"];
  const bands = data.appraisals.map((a) => a.finalScore ?? a.managerScore ?? a.selfScore ?? 0);
  const buckets = grades.map((_, index) => bands.filter((score) => score >= 5 - index && score < 6 - index).length);
  const open = data.appraisals.filter((row) => row.stage !== "finalized").length;
  return (
    <div className="console-page">
      <PageHead title={copy("ui.calibrationTitle")} subtitle={copy("ui.calibrationBody")} />
      <StatTiles items={[
        { label: "Reviews", value: String(data.appraisals.length), tone: "blue" },
        { label: "Still open", value: String(open), tone: "amber" },
        { label: "Grade A", value: String(buckets[0]), tone: "green" },
        { label: "Grade E", value: String(buckets[4]), tone: "red" },
      ]} />
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "bands", label: "Bands" }, { id: "reviews", label: "Reviews" }]} />
      {tab === "bands" && (
        <Panel title="Score bands" extra={<span className="text-xs text-[var(--muted)]">Outstanding sits near 5</span>}>
          <Bars rows={grades.map((grade, index) => ({ label: grade, value: buckets[index], color: ["#1D4ED8", "#3B82F6", "#60A5FA", "#93C5FD", "#BFDBFE"][index] }))} />
          <p className="mt-4 text-sm text-[var(--muted)]">A pile of A grades is a conversation, not a target.</p>
        </Panel>
      )}
      {tab === "reviews" && (
        <Panel title="People in the session">
          <div className="overflow-auto">
            <table className="data-table">
              <thead><tr><th>Person</th><th>Cycle</th><th>Stage</th><th>Score</th><th>Grade</th></tr></thead>
              <tbody>
                {data.appraisals.map((row) => {
                  const score = row.finalScore ?? row.managerScore ?? row.selfScore;
                  return (
                    <tr key={row.id}>
                      <td>{fullName(data.people.find((person) => person.id === row.personId))}</td>
                      <td>{row.cycle}</td>
                      <td className="capitalize">{row.stage.replaceAll("_", " ")}</td>
                      <td>{score ?? "—"}</td>
                      <td>{row.grade ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}

export function WellbeingScreen() {
  const { data, setData, user, copy } = useWorkspace();
  const [error, setError] = useState("");
  const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  const [deletingNotes, setDeletingNotes] = useState(false);
  const manager = can(user.role, "insights.view");
  return (
    <div className="console-page studio-page">
      <Head kicker={copy("app.wellbeing")} title={copy("ui.wellbeingTitle")} body={copy("ui.wellbeingBody")} />
      {data.surveys.map((survey) => {
        const avg = survey.responses.length ? survey.responses.reduce((s, r) => s + r.score, 0) / survey.responses.length : 0;
        return (
          <section key={survey.id} className="glass p-4">
            <h2 className="font-semibold">{survey.title}</h2>
            <p className="mt-1 text-sm">{survey.question}</p>
            <p className="mt-2 text-sm text-[var(--muted)]">Average {avg.toFixed(1)} from {survey.responses.length} answers</p>
            {user.personId && (
              <form className="mt-3 grid gap-2" onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const result = await respondSurveyAction(survey.id, Number(form.get("score")), String(form.get("comment")));
                if (result.snapshot) setData(result.snapshot);
              }}>
                <input name="score" type="number" min={1} max={5} className="field" defaultValue={4} />
                <input name="comment" className="field" placeholder="Optional note" />
                <button className="btn">Answer</button>
              </form>
            )}
          </section>
        );
      })}
      <form className="glass grid gap-2 p-4" onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const result = await addWellbeingAction(form.get("kind") === "anonymous" ? "anonymous" : "pulse", String(form.get("body")));
        if (!result.ok || !result.snapshot) setError(result.error ?? "Could not save.");
        else { setError(""); setData(result.snapshot); }
      }}>
        <select name="kind" className="field"><option value="pulse">Named pulse</option><option value="anonymous">Anonymous</option></select>
        <textarea name="body" className="field" required placeholder="What should the institution hear?" />
        <button className="btn">Send</button>
        {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      </form>
      {manager && (
        <div>
          <BulkActionBar
            selectedCount={selectedNotes.filter((id) => data.wellbeing.some((n) => n.id === id)).length}
            totalCount={data.wellbeing.length}
            allSelected={data.wellbeing.length > 0 && selectedNotes.filter((id) => data.wellbeing.some((n) => n.id === id)).length === data.wellbeing.length}
            onToggleAll={() => {
              const allIds = data.wellbeing.map((n) => n.id);
              setSelectedNotes(selectedNotes.length === allIds.length ? [] : allIds);
            }}
            onClear={() => setSelectedNotes([])}
            deleting={deletingNotes}
            onDelete={async () => {
              const valid = selectedNotes.filter((id) => data.wellbeing.some((n) => n.id === id));
              if (!valid.length || !window.confirm(`Delete ${valid.length} wellbeing note(s)?`)) return;
              setDeletingNotes(true);
              const result = await deleteEntriesAction("wellbeing", valid);
              setDeletingNotes(false);
              if (result.ok && result.snapshot) { setData(result.snapshot); setSelectedNotes([]); }
            }}
          />
          <ul className="space-y-2">
            {data.wellbeing.map((note) => (
              <li key={note.id} className="glass flex items-start gap-3 p-4 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                  checked={selectedNotes.includes(note.id)}
                  onChange={() => setSelectedNotes((prev) => prev.includes(note.id) ? prev.filter((id) => id !== note.id) : [...prev, note.id])}
                  aria-label="Select wellbeing note"
                />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">{note.kind}</span> · {note.at.slice(0, 10)}
                  <span className="mt-1 block">{note.body}</span>
                  {note.personId && <span className="mt-1 block text-[var(--muted)]">{fullName(data.people.find((p) => p.id === note.personId))}</span>}
                </div>
                <button type="button" className="btn ghost slim" onClick={async () => {
                  const result = await deleteEntryAction("wellbeing", note.id);
                  if (result.ok && result.snapshot) setData(result.snapshot);
                }}>{copy("ui.delete")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function GovernanceScreen() {
  const { data, copy } = useWorkspace();
  const chain = data.audit.map((row) => row.hash.slice(0, 10)).slice(-6);
  return (
    <div className="console-page studio-page">
      <Head kicker={copy("app.governance")} title={copy("ui.governanceTitle")} body={copy("ui.governanceBody")} />
      <div className="grid gap-3 md:grid-cols-2">
        <article className="glass p-4 text-sm"><h2 className="font-semibold">Separation of duties</h2><p className="mt-2">The person who requests leave does not approve it. HR does not finalise their own promotion. The auditor role has no edit permission on succession or leave.</p></article>
        <article className="glass p-4 text-sm"><h2 className="font-semibold">Retention</h2><p className="mt-2">Audit rows are append-only in this tenant store. A later release moves them to an immutable ledger. Today the hash chain is {data.audit.length} entries long.</p></article>
        <article className="glass p-4 text-sm"><h2 className="font-semibold">Data subject request</h2><p className="mt-2">A person can ask HR for their record. Export is a human step. Nothing here deletes a person without an audit row.</p></article>
        <article className="glass p-4 text-sm"><h2 className="font-semibold">Recovery</h2><p className="mt-2">Resetting the demo rewrites the seed. A production tenant would restore from the last consistent snapshot, then replay the hash chain.</p></article>
      </div>
      <p className="text-sm text-[var(--muted)]">Latest hashes: {chain.join(" · ")}</p>
    </div>
  );
}

export function NoticesScreen() {
  const { data, setData, user, copy } = useWorkspace();
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [openNoticeId, setOpenNoticeId] = useState<string | null>(null);

  const mine = data.notices.filter((n) => n.userId === user.id);
  const unreadCount = mine.filter((n) => !n.read).length;
  const visible = mine.filter((n) => (filter === "unread" ? !n.read : filter === "read" ? n.read : true));
  const validSelected = selectedIds.filter((id) => visible.some((n) => n.id === id));
  const activeNotice = openNoticeId ? mine.find((n) => n.id === openNoticeId) : undefined;

  async function openNotice(id: string, isRead: boolean) {
    setOpenNoticeId(id);
    if (!isRead) {
      const result = await markNoticeReadAction(id, true);
      if (result.snapshot) setData(result.snapshot);
    }
  }

  async function handleBulkDelete() {
    if (!validSelected.length) return;
    if (!window.confirm(`Delete ${validSelected.length} selected notification${validSelected.length === 1 ? "" : "s"}?`)) return;
    setDeleting(true);
    const result = await deleteEntriesAction("notice", validSelected);
    setDeleting(false);
    if (result.ok && result.snapshot) {
      setData(result.snapshot);
      setSelectedIds([]);
    }
  }

  return (
    <div className="console-page studio-page">
      <PageHead
        title={copy("ui.noticesTitle")}
        subtitle={copy("ui.noticesBody")}
        actions={(
          <button
            type="button"
            className="btn ghost slim"
            disabled={unreadCount === 0}
            onClick={async () => {
              const result = await markNoticesReadAction();
              if (result.snapshot) setData(result.snapshot);
            }}
          >
            <CheckCheck size={14} /> Mark all as read{unreadCount > 0 ? ` (${unreadCount})` : ""}
          </button>
        )}
      />
      <LineTabs
        value={filter}
        onChange={(v) => { setFilter(v as "all" | "unread" | "read"); setSelectedIds([]); }}
        tabs={[
          { id: "all", label: `All (${mine.length})` },
          { id: "unread", label: `Unread (${unreadCount})` },
          { id: "read", label: `Read (${mine.length - unreadCount})` },
        ]}
      />
      <BulkActionBar
        selectedCount={validSelected.length}
        totalCount={visible.length}
        allSelected={visible.length > 0 && validSelected.length === visible.length}
        onToggleAll={() => setSelectedIds(validSelected.length === visible.length ? [] : visible.map((n) => n.id))}
        onClear={() => setSelectedIds([])}
        onDelete={() => void handleBulkDelete()}
        deleting={deleting}
      />
      <ul className="space-y-2">
        {visible.map((notice) => {
          const checked = validSelected.includes(notice.id);
          return (
            <li
              key={notice.id}
              className={`glass flex items-start gap-3 p-4 text-sm transition ${
                checked ? "ring-2 ring-[var(--primary)]" : ""
              } ${!notice.read ? "border-l-4 border-l-[var(--primary)]" : ""}`}
            >
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--primary)]"
                checked={checked}
                onChange={() => setSelectedIds((prev) => prev.includes(notice.id) ? prev.filter((id) => id !== notice.id) : [...prev, notice.id])}
                aria-label={`Select notification ${notice.title}`}
              />
              <button
                type="button"
                className="flex min-w-0 flex-1 items-start gap-3 text-left"
                onClick={() => void openNotice(notice.id, notice.read)}
              >
                <span
                  className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl"
                  style={{
                    background: notice.read
                      ? "color-mix(in oklab, var(--muted) 14%, transparent)"
                      : "color-mix(in oklab, var(--primary) 16%, transparent)",
                    color: notice.read ? "var(--muted)" : "var(--primary)",
                  }}
                >
                  {notice.read ? <MailOpen size={15} /> : <Bell size={15} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[var(--ink)]">{notice.title}</span>
                    <span className={`pill ${notice.read ? "muted" : "ok"}`}>{notice.read ? copy("ui.read") : copy("ui.new")}</span>
                    <span className="text-xs text-[var(--muted)]">{ago(notice.at)}</span>
                  </span>
                  <span className="mt-1 line-clamp-2 block text-[var(--muted)]">{notice.body}</span>
                </span>
              </button>
              <button
                type="button"
                className="icon-btn grid shrink-0"
                aria-label="Delete notification"
                onClick={async () => {
                  const result = await deleteEntryAction("notice", notice.id);
                  if (result.ok && result.snapshot) {
                    setData(result.snapshot);
                    setSelectedIds((prev) => prev.filter((id) => id !== notice.id));
                  }
                }}
              >
                <Trash2 size={15} />
              </button>
            </li>
          );
        })}
        {visible.length === 0 && <li className="glass p-6 text-center text-sm text-[var(--muted)]">Nothing waiting in this view.</li>}
      </ul>
      {activeNotice && (
        <NoticeModal
          notice={activeNotice}
          onClose={() => setOpenNoticeId(null)}
          onToggleRead={async (read) => {
            const result = await markNoticeReadAction(activeNotice.id, read);
            if (result.snapshot) setData(result.snapshot);
          }}
          onDelete={async () => {
            const id = activeNotice.id;
            setOpenNoticeId(null);
            const result = await deleteEntryAction("notice", id);
            if (result.ok && result.snapshot) setData(result.snapshot);
          }}
        />
      )}
    </div>
  );
}

export function AdminScreen() {
  const { data, copy } = useWorkspace();
  const [tab, setTab] = useState("accounts");
  const blocked = data.users.filter((account) => account.blocked).length;
  const linked = data.users.filter((account) => account.portalCode).length;
  const roles = [...new Set(data.users.map((account) => account.role))];
  return (
    <div className="console-page">
      <PageHead title={copy("ui.adminTitle")} subtitle={copy("ui.adminBody")} />
      <StatTiles items={[
        { label: "Accounts", value: String(data.users.length), tone: "blue" },
        { label: "Sign-in links", value: String(linked), tone: "green" },
        { label: copy("ui.blocked"), value: String(blocked), tone: blocked ? "red" : "green" },
        { label: "Roles", value: String(roles.length), tone: "amber" },
      ]} />
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "accounts", label: "Accounts" }, { id: "roles", label: "Roles" }]} />
      {tab === "accounts" && (
        <Panel title="Who can sign in">
          <div className="overflow-auto">
            <table className="data-table">
              <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Person</th><th>Sign-in link</th></tr></thead>
              <tbody>
                {data.users.map((account) => (
                  <tr key={account.id}>
                    <td>{account.displayName}{account.blocked ? ` · ${copy("ui.blocked")}` : ""}</td>
                    <td>{account.username}</td>
                    <td className="capitalize">{account.role.replaceAll("_", " ")}</td>
                    <td>{fullName(data.people.find((p) => p.id === account.personId))}</td>
                    <td>{account.portalCode ? <a className="font-semibold text-[var(--primary)]" href={`/portal/${account.portalCode}`}>/portal/{account.portalCode}</a> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {tab === "roles" && (
        <div className="leader-grid">
          {roles.map((role) => {
            const members = data.users.filter((account) => account.role === role);
            return (
              <Panel key={role} title={role.replaceAll("_", " ")}>
                <p className="text-sm text-[var(--muted)]">{members.length === 1 ? "1 account" : `${members.length} accounts`}</p>
                <ul className="mt-3 space-y-2 text-sm">
                  {members.map((account) => <li key={account.id} className="font-semibold">{account.displayName}</li>)}
                </ul>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
