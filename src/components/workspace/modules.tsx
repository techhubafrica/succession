"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { useSearchParams } from "next/navigation";
import {
  Award,
  BarChart3,
  Bell,
  Check,
  CheckCheck,
  Copy,
  ExternalLink,
  FileText,
  Flag,
  HeartPulse,
  MailOpen,
  Scale,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { motion } from "framer-motion";
import { addWellbeingAction, deleteEntriesAction, deleteEntryAction, giveKudoAction, respondSurveyAction } from "@/lib/actions";
import { PromotionCard, PromotionLetterModal } from "@/components/workspace/promotion-letter-modal";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { ago } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { ROLE_DISPLAY } from "@/lib/portal";
import { branchLines, establishment } from "@/lib/briefing";
import { visiblePulses } from "@/lib/cascade";
import { Metrics, OrgMap } from "@/components/workspace/command";
import { formatScore, gradeFromScore, weightedScore } from "@/lib/performance-engine";
import { can } from "@/lib/permissions";
import { activePeopleInScope, fullName } from "@/lib/scope";
import { AnalyticsScreen } from "@/components/workspace/analytics-screen";
import { Bars, Face, LineTabs, PageHead, Panel, ProgressBar, SparkRing, StatTiles } from "@/components/workspace/console";
import { useProfile } from "@/components/workspace/person-sheet";
import { performanceBand } from "@/lib/performance-engine";
import { useWorkspace } from "@/components/workspace/state";

export function TalentScreen() {
  const { data, setData, user, copy, orgName } = useWorkspace();
  const openProfile = useProfile();
  const people = activePeopleInScope(data, user);
  const scopeIds = new Set(people.map((p) => p.id));
  const scopedKudos = data.kudos.filter((row) => scopeIds.has(row.toId) || scopeIds.has(row.fromId));
  const scopedPool = data.talentPool.filter((row) => scopeIds.has(row.personId));
  const scopedNineBox = data.nineBox.filter((row) => scopeIds.has(row.personId));
  const scopedPlans = data.developmentPlans.filter((plan) => scopeIds.has(plan.personId));
  const scopedPromotions = data.promotions.filter((row) => scopeIds.has(row.personId));
  const [error, setError] = useState("");
  const [noticeMsg, setNoticeMsg] = useState("");
  const [desk, setDesk] = useState("pool");
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [selectedKudos, setSelectedKudos] = useState<string[]>([]);
  const [deletingKudos, setDeletingKudos] = useState(false);
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "promotions" || tab === "recognition" || tab === "pool") {
      setDesk(tab);
    }
  }, []);
  const points = scopedKudos.reduce<Record<string, number>>((sum, row) => {
    sum[row.toId] = (sum[row.toId] ?? 0) + row.points;
    return sum;
  }, {});
  const board = Object.entries(points).sort((a, b) => b[1] - a[1]);
  const hr = can(user.role, "appraisal.hr") || can(user.role, "appraisal.finalize");
  const canSubmitForOthers =
    can(user.role, "people.edit") ||
    can(user.role, "succession.edit") ||
    can(user.role, "appraisal.review") ||
    hr;

  const high = scopedPool.filter((row) => /high|leader/i.test(row.pool)).length;
  const ready = scopedNineBox.filter((row) => row.potential === "high" && row.performance !== "low").length;
  const developing = scopedPlans.filter((plan) => plan.status !== "completed").length;
  const completedDev = scopedPlans.filter((plan) => plan.status === "completed").length;
  const avgDevCompletion = scopedPlans.length
    ? Math.round(
        scopedPlans.reduce((sum, plan) => sum + (plan.status === "completed" ? 100 : (plan.progress ?? 0)), 0) /
          scopedPlans.length,
      )
    : 0;
  const [poolSearch, setPoolSearch] = useState("");

  // Compute real activity-driven placement (KPIs, appraisals, completed tasks, or explicit 9-box review)
  const activePeople = people.filter((p) => p.status !== "separated");
  const talentCards = activePeople.map((person) => {
    const unitName = data.units.find((u) => u.id === person.unitId)?.name ?? "";
    const pKpis = data.kpis.filter((kpi) => kpi.personId === person.id);
    const kpiScore = pKpis.length ? weightedScore(pKpis) : 0;
    const pTasks = (data.tasks ?? []).filter((t) => t.assigneePersonId === person.id);
    const tasksDone = pTasks.filter((t) => t.status === "completed").length;
    const taskRate = pTasks.length > 0 ? Math.round((tasksDone / pTasks.length) * 100) : null;
    const pAppraisals = data.appraisals.filter((a) => a.personId === person.id && (a.finalScore ?? a.managerScore ?? a.selfScore) !== undefined);
    const appraisalVal = pAppraisals[0] ? (pAppraisals[0].finalScore ?? pAppraisals[0].managerScore ?? pAppraisals[0].selfScore ?? 0) : 0;
    const explicitBox = data.nineBox.find((b) => b.personId === person.id);
    const poolTag = scopedPool.find((row) => row.personId === person.id);

    let performance: "low" | "medium" | "high" | null = null;
    if (explicitBox) {
      performance = explicitBox.performance;
    } else if (kpiScore > 0) {
      performance = performanceBand(kpiScore);
    } else if (appraisalVal > 0) {
      const normalized = appraisalVal > 5 ? appraisalVal / 20 : appraisalVal;
      performance = performanceBand(normalized);
    } else if (tasksDone > 0 && taskRate !== null) {
      performance = taskRate >= 80 ? "high" : taskRate >= 50 ? "medium" : "low";
    }

    const potential: "low" | "medium" | "high" =
      explicitBox?.potential ??
      (person.potential === 3 ? "high" : person.potential === 2 ? "medium" : "low");
    const color = potential === "high" ? "#2563EB" : potential === "medium" ? "#38BDF8" : "#F59E0B";
    const metricLabel =
      kpiScore > 0
        ? `KPI ${formatScore(kpiScore)}/5`
        : tasksDone > 0
          ? `${tasksDone}/${pTasks.length} tasks done`
          : appraisalVal > 0
            ? `Appraisal ${appraisalVal}`
            : explicitBox
              ? "Reviewed"
              : "Awaiting activity";

    return {
      person,
      id: person.id,
      name: fullName(person),
      title: person.title,
      unitName,
      avatar: person.avatarDataUrl,
      performance,
      potential,
      color,
      metricLabel,
      kpiScore,
      tasksDone,
      tasksTotal: pTasks.length,
      poolTag,
      hasActivity: performance !== null,
    };
  });

  const qPool = poolSearch.trim().toLowerCase();
  const filteredCards = qPool
    ? talentCards.filter((c) => `${c.name} ${c.title} ${c.unitName} ${c.poolTag?.pool ?? ""}`.toLowerCase().includes(qPool))
    : talentCards;
  const placedCards = filteredCards.filter((c) => c.hasActivity);
  const awaitingCards = filteredCards.filter((c) => !c.hasActivity);
  const PERF_COLS = [
    { key: "low" as const, label: "Developing Performance" },
    { key: "medium" as const, label: "Solid Performance" },
    { key: "high" as const, label: "High Performance" },
  ];
  const POT_ROWS = [
    { key: "high" as const, label: "High Potential", accent: "#2563EB" },
    { key: "medium" as const, label: "Medium Potential", accent: "#38BDF8" },
    { key: "low" as const, label: "Under Performing", accent: "#F59E0B" },
  ];
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Award size={22} />}
        title="Talent Management"
        subtitle="Helps you to identify, manage and develop talent."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {(user.personId || canSubmitForOthers) && (
              <button
                type="button"
                className="btn slim"
                onClick={() => {
                  setDesk("promotions");
                  setPromoModalOpen(true);
                }}
              >
                <FileText size={14} /> Submit Promotion Letter
              </button>
            )}
            <ExportMenu
              getData={() =>
                desk === "recognition"
                  ? {
                      filename: `${orgName}-recognition`,
                      sheetName: "Recognition",
                      headers: ["Recipient", "From", "Badge", "Points", "Message", "Date"],
                      rows: data.kudos.map((k) => [
                        fullName(data.people.find((p) => p.id === k.toId)),
                        fullName(data.people.find((p) => p.id === k.fromId)),
                        k.badge,
                        k.points,
                        k.message,
                        k.at,
                      ]),
                    }
                  : desk === "promotions"
                    ? {
                        filename: `${orgName}-promotions`,
                        sheetName: "Promotions",
                        headers: ["Employee", "From", "To", "Eligibility", "Status", "Letter", "Notes"],
                        rows: data.promotions.map((r) => [
                          fullName(data.people.find((p) => p.id === r.personId)),
                          r.fromTitle,
                          r.toTitle,
                          r.eligibility,
                          r.status,
                          r.letterName ?? (r.letterBody ? "Written Letter" : ""),
                          r.notes,
                        ]),
                      }
                    : {
                        filename: `${orgName}-talent-management`,
                        sheetName: "Talent Management",
                        headers: ["Employee", "Title", "Potential", "Pool", "Reason"],
                        rows: data.talentPool.map((row) => {
                          const p = data.people.find((item) => item.id === row.personId);
                          return [fullName(p), p?.title ?? "", p?.potential ?? "", row.pool, row.reason];
                        }),
                      }
              }
            />
          </div>
        )}
      />
      {noticeMsg && (
        <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">
          {noticeMsg}
        </p>
      )}
      <StatTiles items={[
        { label: "High Potential", value: String(high || people.filter((person) => person.potential === 3).length), tone: "blue" },
        { label: "Leadership Ready", value: String(ready || people.filter((person) => person.potential === 3).length), tone: "green" },
        { label: "In Development", value: String(developing), tone: "amber" },
        {
          label: "Completion of Development",
          value: `${avgDevCompletion}%`,
          note: scopedPlans.length ? `${completedDev}/${scopedPlans.length} Completed` : "No Plans Yet",
          tone: "teal",
        },
      ]} />
      <LineTabs value={desk} onChange={setDesk} tabs={[{ id: "pool", label: "Pool" }, { id: "recognition", label: "Recognition" }, { id: "promotions", label: "Promotions" }]} />
      {desk === "pool" && (
      <div className="space-y-4">
        <section className="panel space-y-4">
          <div className="panel-head flex-wrap gap-3">
            <div>
              <h2>Talent grid (9-Box)</h2>
              <p className="text-xs text-[var(--muted)]">
                Placement updates automatically from real completed tasks, KPIs, appraisals, and approved reviews. Click any person to open their profile.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="search"
                value={poolSearch}
                onChange={(e) => setPoolSearch(e.target.value)}
                placeholder="Filter talent by name, title, unit..."
                className="field !min-h-[36px] !w-56 !text-xs"
              />
              <div className="talent-legend">
                <span><b style={{ background: "#2563EB" }} />High potential</span>
                <span><b style={{ background: "#38BDF8" }} />Potential</span>
                <span><b style={{ background: "#F59E0B" }} />Under Performing</span>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="grid min-w-[680px] grid-cols-[120px_repeat(3,minmax(0,1fr))] gap-2.5">
              <div className="flex items-end pb-1 text-[0.68rem] font-bold uppercase tracking-wider text-[var(--muted)]">
                Potential ↓ / Perf →
              </div>
              {PERF_COLS.map((col) => (
                <div
                  key={col.key}
                  className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3 py-2 text-center text-xs font-bold text-[var(--ink)]"
                >
                  {col.label}
                </div>
              ))}

              {POT_ROWS.map((row) => (
                <div key={row.key} className="contents">
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-2.5 py-3 text-xs font-bold text-[var(--ink)]">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: row.accent }} />
                    <span>{row.label}</span>
                  </div>
                  {PERF_COLS.map((col) => {
                    const members = placedCards.filter(
                      (c) => c.potential === row.key && c.performance === col.key,
                    );
                    return (
                      <div
                        key={`${row.key}-${col.key}`}
                        className="min-h-[126px] rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_35%,var(--surface))] p-2.5"
                      >
                        {members.length > 0 ? (
                          <div className="flex flex-col gap-2">
                            {members.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => openProfile(m.id)}
                                className="flex w-full items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-left shadow-xs transition hover:border-[var(--primary)] hover:shadow-sm"
                              >
                                <span
                                  className="relative shrink-0 rounded-full p-0.5"
                                  style={{ background: m.color }}
                                >
                                  <Face name={m.name} src={m.avatar} size={30} />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-xs font-bold text-[var(--ink)]">
                                    {m.name}
                                  </span>
                                  <span className="block truncate text-[0.68rem] text-[var(--muted)]">
                                    {m.title} · {m.metricLabel}
                                  </span>
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="py-8 text-center text-[0.7rem] text-[var(--muted)]/70">No one placed here</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </section>

        {awaitingCards.length > 0 && (
          <section className="panel space-y-3">
            <div className="panel-head flex-wrap gap-2">
              <div>
                <h2>Awaiting platform activity ({awaitingCards.length})</h2>
                <p className="text-xs text-[var(--muted)]">
                  These employees do not have completed tasks, KPIs, appraisals, or reviews yet. Assign tasks or KPIs so the system places them automatically from real data.
                </p>
              </div>
              <Link href="/app/tasks" className="btn ghost slim">
                Assign Tasks →
              </Link>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {awaitingCards.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openProfile(m.id)}
                  className="flex items-center gap-3 rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-left transition hover:border-[var(--primary)]"
                >
                  <Face name={m.name} src={m.avatar} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[var(--ink)]">{m.name}</p>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {m.title}{m.unitName ? ` · ${m.unitName}` : ""}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {scopedPool.length > 0 && (
          <section className="panel space-y-3">
            <div className="panel-head">
              <h2>Named Talent Pool Roster ({scopedPool.length})</h2>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {scopedPool.map((row) => {
                const card = talentCards.find((c) => c.id === row.personId);
                if (!card) return null;
                return (
                  <button
                    key={row.personId}
                    type="button"
                    onClick={() => openProfile(card.id)}
                    className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-left transition hover:border-[var(--primary)]"
                  >
                    <Face name={card.name} src={card.avatar} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[var(--ink)]">{card.name}</p>
                      <p className="truncate text-xs text-[var(--muted)]">{card.title}{card.unitName ? ` · ${card.unitName}` : ""}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <span className="pill info">{row.pool}</span>
                        <span className="pill muted">{card.metricLabel}</span>
                      </div>
                      {row.reason && <p className="mt-1.5 text-xs text-[var(--muted)]">{row.reason}</p>}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
      )}
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      {desk === "recognition" && (
      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
        <section className="space-y-3">
          {(() => {
            const deletable = scopedKudos.filter((row) => row.fromId === user.personId || can(user.role, "people.edit"));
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
                  if (!(await confirmDialog(`Delete ${validSelected.length} recognition note(s)?`))) return;
                  setDeletingKudos(true);
                  const result = await deleteEntriesAction("kudo", validSelected);
                  setDeletingKudos(false);
                  if (result.ok && result.snapshot) { setError(""); setData(result.snapshot); setSelectedKudos([]); }
                  else setError(result.error ?? "Could not delete selected notes.");
                }}
              />
            ) : null;
          })()}
          {scopedKudos.map((row) => {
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
                    if (result.ok && result.snapshot) { setError(""); setData(result.snapshot); }
                    else setError(result.error ?? "Could not delete that recognition note.");
                  }}>{copy("ui.delete")}</button>
                )}
              </div>
            </article>
            );
          })}
          {user.personId && (
            <form className="glass grid gap-2 p-4" onSubmit={async (event) => {
              event.preventDefault();
              const formEl = event.currentTarget;
              const form = new FormData(formEl);
              const result = await giveKudoAction(String(form.get("toId")), String(form.get("badge")), String(form.get("message")), Number(form.get("points")));
              if (!result.ok || !result.snapshot) setError(result.error ?? "Could not post.");
              else { setError(""); setData(result.snapshot); formEl.reset(); }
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
            <h2 className="font-semibold">Cross Functional Talent Pool Beneficiaries</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {scopedPool.map((row) => <li key={row.personId}><span className="font-semibold">{fullName(data.people.find((p) => p.id === row.personId))}</span> · {row.pool}. {row.reason}</li>)}
            </ul>
          </article>
        </aside>
      </div>
      )}
      {desk === "promotions" && (
      <section className="panel space-y-3">
        <div className="panel-head flex-wrap gap-2">
          <div>
            <h2 className="font-semibold">Promotions &amp; Approval Letters</h2>
            <p className="text-xs text-[var(--muted)]">
              Employees can submit promotion letters (uploaded documents or written letters) for HR and Executive approval.
            </p>
          </div>
          {(user.personId || canSubmitForOthers) && (
            <button type="button" className="btn slim" onClick={() => setPromoModalOpen(true)}>
              <FileText size={14} /> Submit Promotion Letter
            </button>
          )}
        </div>
        {scopedPromotions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
            No promotion letters or recommendations submitted yet. Click &ldquo;Submit Promotion Letter&rdquo; to submit one for approval.
          </div>
        ) : (
          scopedPromotions.map((row) => (
            <PromotionCard
              key={row.id}
              row={row}
              person={data.people.find((p) => p.id === row.personId)}
              canDecide={hr}
              onDecided={(snapshot, message) => {
                setError("");
                setNoticeMsg(message);
                setData(snapshot);
              }}
              onError={(msg) => setError(msg)}
            />
          ))
        )}
      </section>
      )}
      <PromotionLetterModal
        open={promoModalOpen}
        onClose={() => setPromoModalOpen(false)}
        people={activePeople}
        defaultPersonId={user.personId}
        canSelectPerson={canSubmitForOthers}
        onSubmitted={(snapshot, message) => {
          setError("");
          setNoticeMsg(message);
          setData(snapshot);
        }}
      />
    </div>
  );
}

export function OkrScreen() {
  const { data, user, copy, orgName } = useWorkspace();
  const people = activePeopleInScope(data, user);
  const visibleGoals = data.goals.filter((g) => people.some((p) => p.id === g.personId));
  const avgProgress = data.objectives.length
    ? Math.round((data.objectives.reduce((s, o) => s + o.progress, 0) / data.objectives.length) * 100)
    : 0;
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Flag size={22} />}
        title={copy("ui.okrTitle")}
        subtitle={copy("ui.okrBody")}
        actions={(
          <ExportMenu
            getData={() => ({
              filename: `${orgName}-okrs`,
              sheetName: "OKRs & Goals",
              headers: ["Employee", "Goal", "Aligned Objective", "Pillar", "Status", "Year"],
              rows: visibleGoals.map((goal) => {
                const owner = data.people.find((p) => p.id === goal.personId);
                const parent = data.objectives.find((o) => o.id === goal.objectiveId);
                return [fullName(owner), goal.title, parent?.title ?? "Personal goal", goal.pillar, goal.status, goal.year];
              }),
            })}
          />
        )}
      />
      <StatTiles items={[
        { label: "Strategic Objectives", value: String(data.objectives.length), tone: "blue" },
        { label: "Average Progress", value: `${avgProgress}%`, tone: avgProgress >= 70 ? "green" : "amber" },
        { label: "Aligned Goals", value: String(visibleGoals.length), tone: "teal" },
        { label: "Readiness Goals", value: String(visibleGoals.filter((g) => g.readiness).length), tone: "green" },
      ]} />
      <div className="grid gap-3 md:grid-cols-3">
        {data.objectives.map((objective, idx) => {
          const pct = Math.round(objective.progress * 100);
          return (
            <motion.article
              key={objective.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.06 }}
              whileHover={{ y: -2 }}
              className="panel"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="pill muted">{objective.owner} · {objective.year}</span>
                  <h2 className="mt-2 font-semibold leading-snug">{objective.title}</h2>
                </div>
                <SparkRing value={pct} size={46} color={pct >= 75 ? "#16A34A" : pct >= 50 ? "#2563EB" : "#F59E0B"} />
              </div>
              <div className="mt-3"><ProgressBar value={pct} /></div>
            </motion.article>
          );
        })}
      </div>
      <Panel title="Cascaded Individual Goals">
        <div className="overflow-auto">
          <table className="data-table">
            <thead><tr><th>Employee</th><th>Goal</th><th>Aligned Objective</th><th>Status</th></tr></thead>
            <tbody>
              {visibleGoals.map((goal) => {
                const owner = data.people.find((p) => p.id === goal.personId);
                const parent = data.objectives.find((o) => o.id === goal.objectiveId);
                return (
                  <tr key={goal.id}>
                    <td><span className="inline-flex items-center gap-2"><Face name={fullName(owner)} src={owner?.avatarDataUrl} size={28} /><span className="font-semibold">{fullName(owner)}</span></span></td>
                    <td className="font-medium">{goal.title}</td>
                    <td className="text-sm text-[var(--muted)]">{parent?.title ?? "Personal goal"}</td>
                    <td><span className={`pill ${goal.status === "completed" ? "ok" : "wait"} capitalize`}>{goal.status}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

export function ReportsScreen() {
  const { data, user, copy, orgName } = useWorkspace();
  const people = activePeopleInScope(data, user);
  const grades = ["Outstanding", "Exceeds", "Meets", "Developing", "Below"];
  const counts = grades.map((grade) => data.appraisals.filter((a) => a.grade === grade && people.some((p) => p.id === a.personId)).length);
  const leaveDays = data.requests
    .filter((r) => people.some((p) => p.id === r.personId) && (r.status === "approved" || r.status === "completed" || r.status === "in_progress"))
    .reduce((s, r) => s + r.days, 0);
  const rows = people.map((person) => {
    const kpis = data.kpis.filter((k) => k.personId === person.id);
    return { person, score: kpis.length ? weightedScore(kpis) : null };
  });
  const posts = establishment(branchLines(data, user));
  const ungraded = data.appraisals.filter((row) => people.some((person) => person.id === row.personId) && !row.grade).length;
  const performanceDataset = () => ({
    filename: `${orgName}-performance-report`,
    sheetName: "Performance Report",
    headers: ["Person", "Title", "Score", "Grade"],
    rows: rows.map((r) => [fullName(r.person), r.person.title, formatScore(r.score), r.score ? gradeFromScore(r.score) : ""]),
  });
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<BarChart3 size={22} />}
        title={copy("ui.reportsTitle")}
        subtitle={copy("ui.reportsBody")}
        actions={<ExportMenu getData={performanceDataset} label="Export Report" />}
      />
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
      <Panel title="Grades Issued Distribution" extra={<span className="text-xs text-[var(--muted)]">{ungraded} open / ungraded</span>}>
        <Bars
          rows={grades.map((grade, index) => ({
            label: grade,
            value: counts[index],
            color: ["#16A34A", "#2563EB", "#38BDF8", "#F59E0B", "#EF4444"][index],
          }))}
        />
      </Panel>
      {can(user.role, "people.edit") && (
        <Panel
          title="Payroll & Performance Summary"
          extra={<ExportMenu getData={performanceDataset} />}
        >
          <div className="overflow-auto">
            <table className="data-table">
              <thead><tr><th>Person</th><th>Title</th><th>Score</th><th>Progress</th><th>Grade</th></tr></thead>
              <tbody>
                {rows.map((row) => {
                  const pct = row.score ? Math.round((row.score / 5) * 100) : 0;
                  const grade = row.score ? gradeFromScore(row.score) : "—";
                  return (
                    <tr key={row.person.id}>
                      <td><span className="inline-flex items-center gap-2"><Face name={fullName(row.person)} src={row.person.avatarDataUrl} size={28} /><span className="font-semibold">{fullName(row.person)}</span></span></td>
                      <td className="text-sm text-[var(--muted)]">{row.person.title}</td>
                      <td className="font-semibold">{formatScore(row.score)}</td>
                      <td style={{ minWidth: 120 }}><ProgressBar value={pct} color={pct >= 80 ? "#16A34A" : pct >= 60 ? "#2563EB" : "#F59E0B"} /></td>
                      <td><span className={`pill ${grade === "Outstanding" || grade === "Exceeds" ? "ok" : grade === "—" ? "muted" : "wait"}`}>{grade}</span></td>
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

export { AnalyticsScreen };

export function CalibrationScreen() {
  const { data, user, copy, orgName } = useWorkspace();
  const [tab, setTab] = useState("bands");
  const people = activePeopleInScope(data, user);
  const scopedAppraisals = data.appraisals.filter((a) => people.some((p) => p.id === a.personId));
  const grades = ["A", "B", "C", "D", "E"];
  const gradeNames = ["Outstanding", "Exceeds", "Meets", "Developing", "Below"] as const;
  const scored = scopedAppraisals
    .map((a) => a.finalScore ?? a.reviewerScore ?? a.managerScore ?? a.selfScore)
    .filter((score): score is number => typeof score === "number" && score > 0);
  const buckets = gradeNames.map((name) => scored.filter((score) => gradeFromScore(score) === name).length);
  const open = scopedAppraisals.filter((row) => row.stage !== "finalized").length;
  return (
    <div className="console-page">
      <PageHead
        icon={<Scale size={22} />}
        title={copy("ui.calibrationTitle")}
        subtitle={copy("ui.calibrationBody")}
        actions={(
          <ExportMenu
            getData={() => ({
              filename: `${orgName}-calibration`,
              sheetName: "Calibration",
              headers: ["Person", "Cycle", "Stage", "Score", "Grade"],
              rows: scopedAppraisals.map((row) => [
                fullName(data.people.find((person) => person.id === row.personId)),
                row.cycle,
                row.stage,
                row.finalScore ?? row.managerScore ?? row.selfScore ?? "",
                row.grade ?? "",
              ]),
            })}
          />
        )}
      />
      <StatTiles items={[
        { label: "Reviews", value: String(scopedAppraisals.length), tone: "blue" },
        { label: "Still open", value: String(open), tone: "amber" },
        { label: "Grade A", value: String(buckets[0]), tone: "green" },
        { label: "Grade E", value: String(buckets[4]), tone: "red" },
      ]} />
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "bands", label: "Bands" }, { id: "reviews", label: "Reviews" }]} />
      {tab === "bands" && (
        <Panel title="Score bands" icon={<BarChart3 size={15} />} extra={<span className="text-xs text-[var(--muted)]">Outstanding sits near 5</span>}>
          <Bars rows={grades.map((grade, index) => ({ label: grade, value: buckets[index], color: ["#1D4ED8", "#3B82F6", "#60A5FA", "#93C5FD", "#BFDBFE"][index] }))} />
          <p className="mt-4 text-sm text-[var(--muted)]">A pile of A grades is a conversation, not a target.</p>
        </Panel>
      )}
      {tab === "reviews" && (
        <Panel title="People in the session" icon={<Users size={15} />}>
          <div className="overflow-auto">
            <table className="data-table">
              <thead><tr><th>Person</th><th>Cycle</th><th>Stage</th><th>Score</th><th>Grade</th></tr></thead>
              <tbody>
                {scopedAppraisals.map((row) => {
                  const score = row.finalScore ?? row.managerScore ?? row.selfScore;
                  const person = data.people.find((p) => p.id === row.personId);
                  return (
                    <tr key={row.id}>
                      <td><span className="inline-flex items-center gap-2"><Face name={fullName(person)} src={person?.avatarDataUrl} size={28} /><span className="font-semibold">{fullName(person)}</span></span></td>
                      <td>{row.cycle}</td>
                      <td className="capitalize">{row.stage.replaceAll("_", " ")}</td>
                      <td className="font-semibold">{score ?? "—"}</td>
                      <td><span className={`pill ${row.grade === "Outstanding" || row.grade === "Exceeds" ? "ok" : row.grade ? "wait" : "muted"}`}>{row.grade ?? "—"}</span></td>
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
  const { data, setData, user, copy, orgName } = useWorkspace();
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  const [deletingNotes, setDeletingNotes] = useState(false);
  const manager = can(user.role, "insights.view");
  const canDeleteNotes = user.role !== "auditor" && (can(user.role, "people.edit") || user.role === "institution_admin");
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<HeartPulse size={22} />}
        title={copy("ui.wellbeingTitle")}
        subtitle={copy("ui.wellbeingBody")}
        actions={manager ? (
          <ExportMenu
            getData={() => ({
              filename: `${orgName}-wellbeing-notes`,
              sheetName: "Wellbeing",
              headers: ["Date", "Kind", "Author", "Note"],
              rows: data.wellbeing.map((n) => [
                n.at.slice(0, 10),
                n.kind,
                n.personId ? fullName(data.people.find((p) => p.id === n.personId)) : "Anonymous",
                n.body,
              ]),
            })}
          />
        ) : undefined}
      />
      <StatTiles items={[
        { label: "Active Surveys", value: String(data.surveys.length), tone: "blue" },
        { label: "Survey Responses", value: String(data.surveys.reduce((s, sv) => s + sv.responses.length, 0)), tone: "green" },
        { label: "Pulse Notes", value: String(data.wellbeing.length), tone: "teal" },
        { label: "Anonymous Notes", value: String(data.wellbeing.filter((n) => n.kind === "anonymous").length), tone: "amber" },
      ]} />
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
                const formEl = event.currentTarget;
                const form = new FormData(formEl);
                const result = await respondSurveyAction(survey.id, Number(form.get("score")), String(form.get("comment")));
                if (!result.ok || !result.snapshot) { setError(result.error ?? "Could not record survey response."); setSavedMsg(""); }
                else { setError(""); setSavedMsg("Survey response saved."); setData(result.snapshot); formEl.reset(); }
              }}>
                <input name="score" type="number" min={1} max={5} className="field" defaultValue={4} />
                <input name="comment" className="field" placeholder="Optional note" />
                <button className="btn">Answer</button>
              </form>
            )}
          </section>
        );
      })}
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      <form className="glass grid gap-2 p-4" onSubmit={async (event) => {
        event.preventDefault();
        const formEl = event.currentTarget;
        const form = new FormData(formEl);
        const result = await addWellbeingAction(form.get("kind") === "anonymous" ? "anonymous" : "pulse", String(form.get("body")));
        if (!result.ok || !result.snapshot) { setError(result.error ?? "Could not save."); setSavedMsg(""); }
        else { setError(""); setSavedMsg("Note recorded."); setData(result.snapshot); formEl.reset(); }
      }}>
        <select name="kind" className="field"><option value="pulse">Named pulse</option><option value="anonymous">Anonymous</option></select>
        <textarea name="body" className="field" required placeholder="What should the institution hear?" />
        <button className="btn">Send</button>
        {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      </form>
      {manager && (
        <div>
          {canDeleteNotes && (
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
                if (!valid.length || !(await confirmDialog(`Delete ${valid.length} wellbeing note(s)?`))) return;
                setDeletingNotes(true);
                const result = await deleteEntriesAction("wellbeing", valid);
                setDeletingNotes(false);
                if (result.ok && result.snapshot) { setError(""); setData(result.snapshot); setSelectedNotes([]); }
                else setError(result.error ?? "Could not delete selected notes.");
              }}
            />
          )}
          <ul className="space-y-2">
            {data.wellbeing.map((note) => (
              <li key={note.id} className="glass flex items-start gap-3 p-4 text-sm">
                {canDeleteNotes && (
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                    checked={selectedNotes.includes(note.id)}
                    onChange={() => setSelectedNotes((prev) => prev.includes(note.id) ? prev.filter((id) => id !== note.id) : [...prev, note.id])}
                    aria-label="Select wellbeing note"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">{note.kind}</span> · {note.at.slice(0, 10)}
                  <span className="mt-1 block">{note.body}</span>
                  {note.personId && <span className="mt-1 block text-[var(--muted)]">{fullName(data.people.find((p) => p.id === note.personId))}</span>}
                </div>
                {canDeleteNotes && (
                  <button type="button" className="btn ghost slim" onClick={async () => {
                    const result = await deleteEntryAction("wellbeing", note.id);
                    if (result.ok && result.snapshot) { setError(""); setData(result.snapshot); }
                    else setError(result.error ?? "Could not delete note.");
                  }}>{copy("ui.delete")}</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function GovernanceScreen() {
  const { data, copy, orgName } = useWorkspace();
  const chain = data.audit.map((row) => row.hash.slice(0, 10)).slice(-6);
  const pillars = [
    { title: "Separation of duties", body: "The person who requests leave does not approve it. HR does not finalise their own promotion. The auditor role has no edit permission on succession or leave." },
    { title: "Cryptographic retention", body: `Audit rows are append-only and SHA-256 hash-chained. Currently the verified ledger holds ${data.audit.length} entries.` },
    { title: "Data subject controls", body: "Employees can request their complete record. Exports require explicit human action and every removal writes an immutable audit trail." },
    { title: "Recovery & resilience", body: "PostgreSQL transactional writes protect every mutation with foreign-key enforcement and atomic rollback on failure." },
  ];
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<ScrollText size={22} />}
        title={copy("ui.governanceTitle")}
        subtitle={copy("ui.governanceBody")}
        actions={(
          <ExportMenu
            getData={() => ({
              filename: `${orgName}-governance-audit`,
              sheetName: "Governance",
              headers: ["Time", "Actor", "Action", "Entity", "Hash"],
              rows: data.audit.map((r) => [r.at, r.actor, r.action, r.entity, r.hash]),
            })}
          />
        )}
      />
      <StatTiles items={[
        { label: "Ledger Depth", value: String(data.audit.length), note: "Hash-chained rows", tone: "blue" },
        { label: "Retention Policy", value: `${data.tenant.settings?.retentionYears ?? 7} yrs`, note: "Default archive window", tone: "green" },
        { label: "Approval Owner", value: data.tenant.settings?.approvalOwner ?? "executive", note: "Succession sign-off", tone: "amber" },
        { label: "Integrity", value: "Verified", note: "SHA-256 chain", tone: "green" },
      ]} />
      <div className="grid gap-3 md:grid-cols-2">
        {pillars.map((item, idx) => (
          <motion.article
            key={item.title}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.06 }}
            className="panel text-sm"
          >
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-[color-mix(in_oklab,var(--primary)_14%,transparent)] text-[var(--primary)]">
                <ShieldCheck size={16} />
              </span>
              <h2 className="font-semibold">{item.title}</h2>
            </div>
            <p className="mt-2.5 leading-relaxed text-[var(--muted)]">{item.body}</p>
          </motion.article>
        ))}
      </div>
      <Panel title="Recent Audit Chain Hashes">
        <div className="flex flex-wrap gap-2">
          {chain.map((h) => (
            <code key={h} className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] px-3 py-1.5 text-xs font-semibold text-[var(--muted)]">
              {h}…
            </code>
          ))}
        </div>
      </Panel>
    </div>
  );
}

async function postNoticeApi(payload: Record<string, unknown>) {
  const res = await fetch("/api/notices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    body: JSON.stringify(payload),
  });
  return res.json().catch(() => null);
}

export function NoticesScreen() {
  return (
    <Suspense fallback={<div className="glass p-6 text-sm text-[var(--muted)]">Loading notifications…</div>}>
      <NoticesScreenInner />
    </Suspense>
  );
}

function NoticesScreenInner() {
  const { data, setData, user, copy, orgName, tx } = useWorkspace();
  const searchParams = useSearchParams();
  const queryNoticeId = searchParams.get("notice");
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [openNoticeId, setOpenNoticeId] = useState<string | null>(queryNoticeId);

  const mine = data.notices.filter((n) => n.userId === user.id);
  const unreadCount = mine.filter((n) => !n.read).length;
  const visible = mine.filter((n) => (filter === "unread" ? !n.read : filter === "read" ? n.read : true));
  const validSelected = selectedIds.filter((id) => visible.some((n) => n.id === id));
  const activeNotice = openNoticeId ? mine.find((n) => n.id === openNoticeId) : undefined;

  // Sync deep-linked ?notice=<id> from the notification bell dropdown and mark it read
  useEffect(() => {
    if (!queryNoticeId) return;
    setOpenNoticeId(queryNoticeId);
    const target = data.notices.find((n) => n.id === queryNoticeId && n.userId === user.id);
    if (target && !target.read) {
      void postNoticeApi({ action: "markRead", noticeId: target.id, read: true }).then((json) => {
        if (json?.ok && json.snapshot) setData(json.snapshot);
      });
    }
  }, [queryNoticeId, data.notices, user.id, setData]);

  async function openNotice(id: string, isRead: boolean) {
    setOpenNoticeId(id);
    if (!isRead) {
      const json = await postNoticeApi({ action: "markRead", noticeId: id, read: true });
      if (json?.ok && json.snapshot) setData(json.snapshot);
    }
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    const json = await postNoticeApi({ action: "markAllRead" });
    setMarkingAll(false);
    if (json?.ok && json.snapshot) setData(json.snapshot);
  }

  async function handleBulkDelete() {
    if (!validSelected.length) return;
    if (!(await confirmDialog(`Delete ${validSelected.length} selected notification${validSelected.length === 1 ? "" : "s"}?`))) return;
    setDeleting(true);
    const json = await postNoticeApi({ action: "delete", ids: validSelected });
    setDeleting(false);
    if (json?.ok && json.snapshot) {
      setData(json.snapshot);
      setSelectedIds([]);
      if (openNoticeId && validSelected.includes(openNoticeId)) setOpenNoticeId(null);
    }
  }

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Bell size={22} />}
        title={copy("ui.noticesTitle")}
        subtitle={copy("ui.noticesBody")}
        actions={(
          <>
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-notifications`,
                sheetName: "Notifications",
                headers: ["Date", "Title", "Body", "Status"],
                rows: visible.map((n) => [n.at, n.title, n.body, n.read ? "Read" : "Unread"]),
              })}
            />
            <button
              type="button"
              className="btn ghost slim"
              disabled={unreadCount === 0 || markingAll}
              onClick={() => void handleMarkAllRead()}
            >
              <CheckCheck size={14} /> {markingAll ? "Marking…" : tx("Mark all as read")}{unreadCount > 0 ? ` (${unreadCount})` : ""}
            </button>
          </>
        )}
      />

      {/* Expanded full-message reading card when a notification is clicked from the bell or list */}
      {activeNotice && (
        <article className="glass rounded-3xl border-2 border-[var(--primary)]/40 p-5 shadow-md sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] pb-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`pill ${activeNotice.read ? "muted" : "ok"}`}>
                  {activeNotice.read ? copy("ui.read") : copy("ui.new")}
                </span>
                <span className="text-xs text-[var(--muted)]">{ago(activeNotice.at)}</span>
              </div>
              <h2 className="mt-1.5 text-lg font-bold text-[var(--ink)] sm:text-xl">{activeNotice.title}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn ghost slim"
                onClick={async () => {
                  const json = await postNoticeApi({ action: "markRead", noticeId: activeNotice.id, read: !activeNotice.read });
                  if (json?.ok && json.snapshot) setData(json.snapshot);
                }}
              >
                {activeNotice.read ? "Mark unread" : "Mark read"}
              </button>
              <button
                type="button"
                className="btn ghost slim"
                onClick={async () => {
                  const id = activeNotice.id;
                  setOpenNoticeId(null);
                  const json = await postNoticeApi({ action: "delete", ids: [id] });
                  if (json?.ok && json.snapshot) setData(json.snapshot);
                }}
              >
                <Trash2 size={14} /> Delete
              </button>
              <button
                type="button"
                className="btn ghost slim"
                onClick={() => setOpenNoticeId(null)}
              >
                Close
              </button>
            </div>
          </div>
          <div className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink)]">
            {activeNotice.body}
          </div>
          {activeNotice.href && (
            <div className="mt-4 border-t border-[var(--line)] pt-3">
              <Link href={activeNotice.href} className="btn slim">
                <ExternalLink size={14} /> Open related page
              </Link>
            </div>
          )}
        </article>
      )}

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
          const isSelectedCard = openNoticeId === notice.id;
          return (
            <li
              key={notice.id}
              className={`glass flex items-start gap-3 p-4 text-sm transition ${
                checked || isSelectedCard ? "ring-2 ring-[var(--primary)]" : ""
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
                  const json = await postNoticeApi({ action: "delete", ids: [notice.id] });
                  if (json?.ok && json.snapshot) {
                    setData(json.snapshot);
                    setSelectedIds((prev) => prev.filter((id) => id !== notice.id));
                    if (openNoticeId === notice.id) setOpenNoticeId(null);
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
    </div>
  );
}

export function AdminScreen() {
  const { data, copy, orgName, tx } = useWorkspace();
  const [tab, setTab] = useState("accounts");
  const [copiedId, setCopiedId] = useState("");
  const orgUsers = data.users.filter((account) => !account.platformRole);
  const blocked = orgUsers.filter((account) => account.blocked).length;
  const linked = orgUsers.filter((account) => {
    if (account.blocked || !account.portalCode) return false;
    const p = account.personId ? data.people.find((row) => row.id === account.personId) : undefined;
    return p?.status !== "separated";
  }).length;
  const roles = [...new Set(orgUsers.map((account) => account.role))];
  const pendingStaff = data.people.filter((p) => {
    if (p.status === "separated") return false;
    return !orgUsers.some((u) => !u.blocked && (u.personId === p.id || u.email.toLowerCase() === p.email.toLowerCase()));
  });
  return (
    <div className="console-page">
      <PageHead
        icon={<Users size={22} />}
        title={copy("ui.adminTitle")}
        subtitle={copy("ui.adminBody")}
        actions={(
          <ExportMenu
            getData={() => ({
              filename: `${orgName}-accounts`,
              sheetName: "User Accounts",
              headers: ["Name", "Username", "Email", "Role", "Status", "Personal Sign-in URL"],
              rows: orgUsers.map((account) => [
                account.displayName,
                account.username,
                account.email,
                ROLE_DISPLAY[account.role] ?? account.role,
                account.blocked ? "Blocked" : "Active",
                account.portalCode ? `${typeof window !== "undefined" ? window.location.origin : ""}/portal/${account.portalCode}` : "",
              ]),
            })}
          />
        )}
      />
      <StatTiles items={[
        { label: "Active Accounts", value: String(orgUsers.length), tone: "blue" },
        { label: "Pending Activation", value: String(pendingStaff.length), tone: pendingStaff.length ? "amber" : "green" },
        { label: "Sign-in links", value: String(linked), tone: "green" },
        { label: copy("ui.blocked"), value: String(blocked), tone: blocked ? "red" : "green" },
      ]} />
      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "accounts", label: `Accounts (${orgUsers.length})` },
          { id: "pending", label: `Imported / Pending (${pendingStaff.length})` },
          { id: "roles", label: "Roles" },
        ]}
      />
      {tab === "pending" && (
        <Panel
          title="Imported Employees Awaiting Account Activation"
          icon={<Users size={15} />}
          extra={<a href="/app/invites" className="btn slim !text-xs">Send Invite Links</a>}
        >
          {pendingStaff.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Every active employee in your directory already has an activated login account.</p>
          ) : (
            <div className="overflow-auto">
              <table className="data-table">
                <thead><tr><th>Employee</th><th>Email</th><th>Department</th><th>Role</th><th>Status</th></tr></thead>
                <tbody>
                  {pendingStaff.map((person) => {
                    const unit = data.units.find((u) => u.id === person.unitId);
                    const hasInvite = (data.invites ?? []).some((i) => i.status === "pending" && i.email.toLowerCase() === person.email.toLowerCase());
                    return (
                      <tr key={person.id}>
                        <td>
                          <span className="inline-flex items-center gap-2.5">
                            <Face name={fullName(person)} src={person.avatarDataUrl} size={30} />
                            <span>
                              <b className="block">{fullName(person)}</b>
                              <span className="text-xs text-[var(--muted)]">{person.title}</span>
                            </span>
                          </span>
                        </td>
                        <td className="font-mono text-xs">{person.email}</td>
                        <td>{unit?.name ?? "—"}</td>
                        <td><span className="pill muted capitalize">{ROLE_DISPLAY[person.role] ?? person.role.replaceAll("_", " ")}</span></td>
                        <td><span className={`pill ${hasInvite ? "ok" : "wait"}`}>{hasInvite ? "Invite Sent" : "Not Invited Yet"}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
      {tab === "accounts" && (
        <Panel title="Who can sign in" icon={<Sparkles size={15} />}>
          <div className="overflow-auto">
            <table className="data-table">
              <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Person</th><th>Personal Sign-in URL</th></tr></thead>
              <tbody>
                {orgUsers.map((account) => {
                  const linkedPerson = data.people.find((p) => p.id === account.personId);
                  const isRemoved = Boolean(account.blocked || linkedPerson?.status === "separated");
                  const portalPath = !isRemoved && account.portalCode ? `/portal/${account.portalCode}` : "";
                  return (
                  <tr key={account.id}>
                    <td>
                      <span className="inline-flex items-center gap-2.5">
                        <Face name={account.displayName} src={account.avatarDataUrl || linkedPerson?.avatarDataUrl} size={30} />
                        <span>
                          <b className="block">{account.displayName}</b>
                          {account.blocked && <span className="pill bad mt-0.5">{copy("ui.blocked")}</span>}
                        </span>
                      </span>
                    </td>
                    <td className="font-mono text-xs">{account.username}</td>
                    <td><span className="pill muted capitalize">{ROLE_DISPLAY[account.role] ?? account.role.replaceAll("_", " ")}</span></td>
                    <td>{fullName(linkedPerson)}</td>
                    <td>
                      {portalPath ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <a className="font-semibold text-[var(--primary)] hover:underline" href={portalPath} target="_blank" rel="noreferrer">
                            {portalPath} <ExternalLink size={12} className="inline" />
                          </a>
                          <button
                            type="button"
                            className="btn ghost slim"
                            onClick={async () => {
                              await navigator.clipboard.writeText(`${window.location.origin}${portalPath}`);
                              setCopiedId(account.id);
                              window.setTimeout(() => setCopiedId(""), 1800);
                            }}
                          >
                            {copiedId === account.id ? <Check size={12} /> : <Copy size={12} />}
                            {copiedId === account.id ? tx("Copied") : tx("Copy link")}
                          </button>
                        </div>
                      ) : "—"}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {tab === "roles" && (
        <div className="leader-grid">
          {roles.map((role) => {
            const members = orgUsers.filter((account) => account.role === role);
            return (
              <Panel key={role} title={ROLE_DISPLAY[role] ?? role.replaceAll("_", " ")}>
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
