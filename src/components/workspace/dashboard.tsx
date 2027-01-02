"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Filter,
  Globe2,
  GraduationCap,
  ListChecks,
  MapPin,
  MessageSquare,
  Network,
  PieChart,
  Play,
  Route,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  X,
  Zap,
} from "lucide-react";
import { branchLines } from "@/lib/briefing";
import { rolesInScope, visiblePulses } from "@/lib/cascade";
import { Trend } from "@/components/workspace/command";
import {
  acknowledgePromotionLetterAction,
  decideAiAction,
  decideLeaveAction,
  respondToAppraisalAction,
  updateTaskStatusAction,
} from "@/lib/actions";
import { closingBalance } from "@/lib/leave-engine";
import { formatScore, gradeFromScore, weightedScore, rag } from "@/lib/performance-engine";
import { AiInsightsStrip } from "@/components/assistant/insights-strip";
import { JoinInstitutionCard } from "@/components/workspace/join-institution-card";
import { Bars, Donut, Face, KpiCardGrid, PageHead, Panel, ago } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { AuditorDashboard } from "@/components/workspace/auditor-dashboard";
import { EditableOrgCoverFrame } from "@/components/workspace/org-cover-frame";
import { EmployeeCvCard, LegacyRetirementAlertsPanel } from "@/components/workspace/retirement-alerts";
import { displayFinancialYear, resolveAutoPlanningPeriod } from "@/lib/fiscal-year";
import { unitExecutiveRank } from "@/lib/org-order";
import { useProfile } from "@/components/workspace/person-sheet";
import { can } from "@/lib/permissions";
import { fullName, monitoredPeople, peopleInScope, resolvePlacement, todayIso, unitChoices } from "@/lib/scope";
import { successionHealth } from "@/lib/succession-engine";
import { buildYearlyOrgSummary } from "@/lib/year-history";
import { useWorkspace } from "@/components/workspace/state";

function descendantUnitIds(units: { id: string; parentId: string | null; archived?: boolean }[], rootId: string) {
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const unit of units) {
      if (unit.parentId && ids.has(unit.parentId) && !unit.archived && !ids.has(unit.id)) {
        ids.add(unit.id);
        grew = true;
      }
    }
  }
  return ids;
}

export function Dashboard() {
  const { user } = useWorkspace();
  if (user.role === "employee") {
    return <EmployeeDashboard />;
  }
  if (user.role === "auditor") {
    return <AuditorDashboard />;
  }
  return <LeadershipDashboard />;
}

function EmployeeDashboard() {
  const { data, setData, user, t, pack, tx } = useWorkspace();
  const openProfile = useProfile();
  const [hello, setHello] = useState("Good Morning");
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const h = new Date().getHours();
    setHello(h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening");
  }, []);

  const asOfToday = todayIso();
  const currentYear = Number(asOfToday.slice(0, 4));
  const me = data.people.find((person) => person.id === user.personId);
  const myPlacement = useMemo(() => resolvePlacement(data, me, pack), [data, me, pack]);

  const myTasks = useMemo(
    () => (data.tasks ?? []).filter((task) => user.personId && task.assigneePersonId === user.personId),
    [data.tasks, user.personId],
  );
  const openTasks = myTasks.filter((task) => task.status !== "completed");
  const completedTasks = myTasks.filter((task) => task.status === "completed");

  const myKpis = useMemo(
    () => data.kpis.filter((kpi) => user.personId && kpi.personId === user.personId),
    [data.kpis, user.personId],
  );
  const myScore = myKpis.length ? weightedScore(myKpis) : 0;

  const myGoals = useMemo(
    () => data.goals.filter((goal) => user.personId && goal.personId === user.personId),
    [data.goals, user.personId],
  );

  const myDevPlans = useMemo(
    () => (data.developmentPlans ?? []).filter((plan) => user.personId && plan.personId === user.personId),
    [data.developmentPlans, user.personId],
  );

  const myCourses = useMemo(
    () =>
      (data.courses ?? []).filter((course) =>
        user.personId && course.enrolments.some((en) => en.personId === user.personId),
      ),
    [data.courses, user.personId],
  );

  const myRequests = useMemo(
    () =>
      data.requests
        .filter((req) => user.personId && req.personId === user.personId)
        .slice(0, 5),
    [data.requests, user.personId],
  );

  const myBalances = useMemo(() => {
    if (!me) return [] as Array<{ key: string; name: string; days: number }>;
    return data.leaveTypes.slice(0, 4).map((type) => {
      const row = data.balances.find(
        (balance) => balance.personId === me.id && balance.typeKey === type.key && balance.year === currentYear,
      );
      const days = closingBalance({
        type,
        hiredOn: me.hiredOn,
        year: currentYear,
        asOf: asOfToday,
        opening: row?.opening ?? 0,
        carried: row?.carried ?? 0,
        used: row?.used ?? 0,
        encashed: row?.encashed ?? 0,
      });
      return { key: type.key, name: type.name, days };
    });
  }, [asOfToday, currentYear, data.balances, data.leaveTypes, me]);

  const unreadMessages = (data.messages ?? []).filter((m) => m.toUserId === user.id && !m.read).length;
  const myKudos = (data.kudos ?? []).filter((k) => user.personId && k.toId === user.personId).slice(0, 3);
  const myPendingAppraisals = useMemo(
    () =>
      data.appraisals.filter(
        (a) =>
          user.personId &&
          a.personId === user.personId &&
          a.stage === "finalized" &&
          a.employeeAcceptance !== "accepted",
      ),
    [data.appraisals, user.personId],
  );
  const myPromotionLetters = useMemo(
    () =>
      (data.promotions ?? []).filter(
        (p) => user.personId && p.personId === user.personId && (p.sentToEmployeeAt || p.status === "approved"),
      ),
    [data.promotions, user.personId],
  );
  const primaryLeaveDays = myBalances[0]?.days ?? 0;

  async function quickTaskStatus(taskId: string, nextStatus: "in_progress" | "completed") {
    if (busyTaskId) return;
    setBusyTaskId(taskId);
    setErrorMsg("");
    setStatusMsg("");
    const res = await updateTaskStatusAction(taskId, nextStatus);
    setBusyTaskId(null);
    if (!res.ok || !res.snapshot) {
      setErrorMsg(res.error ?? "Could not update task.");
      return;
    }
    setData(res.snapshot);
    setStatusMsg(nextStatus === "completed" ? "Task marked as completed!" : "Task marked as in progress.");
  }

  return (
    <div className="console-page">
      <PageHead
        plain
        icon={<UserRound size={22} />}
        title={hello}
        subtitle={user.displayName}
        subtitleClassName="!mt-1 !text-lg sm:!text-xl !font-extrabold !tracking-tight !text-[#FEF3C7]"
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/app/leave" className="btn slim">
              <CalendarDays size={14} /> Request {t("leave")}
            </Link>
            <Link href="/app/messages" className="btn ghost slim">
              <MessageSquare size={14} /> Messages{unreadMessages > 0 ? ` (${unreadMessages})` : ""}
            </Link>
          </div>
        )}
      />

      <JoinInstitutionCard />

      <FlashBanner tone="success" message={statusMsg} onClose={() => setStatusMsg("")} />
      <FlashBanner tone="error" message={errorMsg} onClose={() => setErrorMsg("")} />

      {me && <EmployeeCvCard person={me} canEdit title="My Curriculum Vitae (CV)" />}

      {(myPendingAppraisals.length > 0 || myPromotionLetters.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {myPendingAppraisals.map((ap) => (
            <div
              key={ap.id}
              className="rounded-2xl border border-[#0E7A40]/30 bg-[color-mix(in_oklab,#0E7A40_6%,var(--surface))] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="pill wait !text-[0.68rem]">Appraisal Awaiting Acceptance</span>
                <span className="text-xs font-bold text-[var(--ink)]">{ap.cycle}</span>
              </div>
              <p className="text-sm font-bold text-[var(--ink)]">
                Final Rating: {ap.grade || "Finalized"}{ap.finalScore !== undefined ? ` (${ap.finalScore})` : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn slim"
                  onClick={async () => {
                    const res = await respondToAppraisalAction({ appraisalId: ap.id, decision: "accepted" });
                    if (res.ok) {
                      setData(res.snapshot);
                      setStatusMsg("Appraisal accepted.");
                    } else setErrorMsg(res.error || "Could not accept appraisal.");
                  }}
                >
                  <Check size={13} /> Accept Appraisal
                </button>
                <Link href="/app/performance" className="btn ghost slim">
                  Review Details
                </Link>
              </div>
            </div>
          ))}
          {myPromotionLetters.map((pr) => (
            <div
              key={pr.id}
              className="rounded-2xl border border-[#D76909]/35 bg-[color-mix(in_oklab,#D76909_6%,var(--surface))] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="pill info !text-[0.68rem]">Official Promotion Letter from HR</span>
                <span className="pill ok !text-[0.68rem]">{pr.employeeAcknowledgedAt ? "Acknowledged" : pr.status}</span>
              </div>
              <p className="text-sm font-bold text-[var(--ink)]">
                {pr.fromTitle} → {pr.toTitle}
              </p>
              <div className="flex flex-wrap gap-2">
                {!pr.employeeAcknowledgedAt && (
                  <button
                    type="button"
                    className="btn slim"
                    onClick={async () => {
                      const res = await acknowledgePromotionLetterAction(pr.id);
                      if (res.ok) {
                        setData(res.snapshot);
                        setStatusMsg("Promotion letter acknowledged.");
                      } else setErrorMsg(res.error || "Could not acknowledge promotion letter.");
                    }}
                  >
                    <Check size={13} /> Acknowledge Receipt
                  </button>
                )}
                {pr.letterDataUrl && (
                  <a href={pr.letterDataUrl} download={pr.letterName || "promotion-letter"} className="btn ghost slim">
                    Download Letter
                  </a>
                )}
                <Link href="/app/career?tab=promotions" className="btn ghost slim">
                  Open Career
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Personal Placement Strip */}
      <motion.section
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24 }}
        aria-label="Your workplace details"
        className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/12 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <UserRound size={13} />
              Employee Workspace
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 px-2.5 py-1 text-xs">
              <Building2 size={12} className="text-[var(--muted)]" />
              <strong className="font-semibold text-[var(--ink)]">{myPlacement.organisation}</strong>
            </span>
            {myPlacement.levels.map((lvl) => (
              <span
                key={`${lvl.kind}-${lvl.name}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 px-2.5 py-1 text-xs"
              >
                <MapPin size={12} className="text-[var(--muted)]" />
                <span className="text-[var(--muted)]">{lvl.label}:</span>
                <strong className="font-semibold text-[var(--ink)]">{lvl.name}</strong>
              </span>
            ))}
            {myPlacement.supervisor && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 px-2.5 py-1 text-xs">
                <span className="text-[var(--muted)]">Supervisor:</span>
                <strong className="font-semibold text-[var(--ink)]">{fullName(myPlacement.supervisor)}</strong>
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {me && (
              <button
                type="button"
                className="text-xs font-semibold text-[var(--primary)] hover:underline"
                onClick={() => openProfile(me.id)}
              >
                My Profile
              </button>
            )}
            <Link href="/app/settings" className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] hover:underline">
              Account Settings →
            </Link>
          </div>
        </div>
      </motion.section>

      {/* 4 Personal Employee KPI Tiles */}
      <KpiCardGrid
        variant="audit"
        items={[
          {
            label: "My Open Tasks",
            value: String(openTasks.length),
            icon: <ListChecks size={20} />,
            tone: openTasks.length > 0 ? "blue" : "green",
            trend: `${completedTasks.length} Completed`,
            trendTone: completedTasks.length > 0 ? "up" : "flat",
          },
          {
            label: myBalances[0]?.name ? `${myBalances[0].name} Balance` : "Leave Balance",
            value: `${primaryLeaveDays}d`,
            icon: <CalendarDays size={20} />,
            tone: "green",
            trend: `${myRequests.filter((r) => ["submitted", "in_review"].includes(r.status)).length} Pending Request(s)`,
            trendTone: "flat",
          },
          {
            label: "My Performance",
            value: myScore ? formatScore(myScore) : "—",
            icon: <Activity size={20} />,
            tone: myScore >= 4 ? "green" : "amber",
            trend: myKpis.length ? `${myKpis.length} Active KPIs` : `${myGoals.length} Goals`,
            trendTone: myScore >= 4 ? "up" : "flat",
          },
          {
            label: "My Growth & Learning",
            value: String(myDevPlans.length + myCourses.length),
            icon: <GraduationCap size={20} />,
            tone: "purple",
            trend: `${myDevPlans.length} Plans · ${myCourses.length} Courses`,
            trendTone: "up",
          },
        ]}
      />

      {/* Main Personal 2-Column Workspace */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Left: My Assigned Tasks */}
        <Panel title="My Assigned Tasks" icon={<ListChecks size={15} />} extra={<Link href="/app/tasks">Open All Tasks →</Link>}>
          {openTasks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--line)] p-6 text-center">
              <CheckCircle2 size={24} className="mx-auto text-[var(--success)]" />
              <p className="mt-2 text-sm font-semibold">You&apos;re all caught up!</p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Tasks assigned by your supervisor or manager will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {openTasks.slice(0, 5).map((task) => {
                const busy = busyTaskId === task.id;
                const overdue = Boolean(task.dueDate && task.dueDate < asOfToday);
                return (
                  <div key={task.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`pill ${task.status === "in_progress" ? "info" : "wait"} text-[0.66rem]`}>
                          {task.status === "in_progress" ? "In Progress" : "Assigned"}
                        </span>
                        {overdue && <span className="pill bad text-[0.66rem]">Overdue</span>}
                      </div>
                      <p className="mt-1 font-semibold text-[var(--ink)]">{task.title}</p>
                      <p className="text-xs text-[var(--muted)]">
                        From {task.assignedByName}{task.dueDate ? ` · Due ${task.dueDate}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {task.status === "pending" && (
                        <button
                          type="button"
                          className="btn ghost slim !text-xs"
                          disabled={busy}
                          onClick={() => void quickTaskStatus(task.id, "in_progress")}
                        >
                          <Play size={12} /> Start
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn slim !text-xs"
                        disabled={busy}
                        onClick={() => void quickTaskStatus(task.id, "completed")}
                      >
                        <Check size={12} /> Done
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        {/* Right: My Leave Balances & Requests */}
        <Panel title={`My ${t("leave")} Balances · ${currentYear}`} icon={<CalendarDays size={15} />} extra={<Link href="/app/leave">Request Leave →</Link>}>
          {myBalances.length > 0 && (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {myBalances.map((item) => (
                <div key={item.key} className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-3.5">
                  <p className="text-xs text-[var(--muted)]">{item.name}</p>
                  <p className="display mt-1 text-2xl font-bold">{item.days} Days</p>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3.5 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Recent Leave Requests</p>
            {myRequests.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">You haven&apos;t submitted any leave requests yet.</p>
            ) : (
              myRequests.slice(0, 3).map((req) => (
                <Link key={req.id} href="/app/leave" className="row-link text-xs">
                  <span className="font-semibold capitalize">{req.typeKey} · {req.start} → {req.end} ({req.days}d)</span>
                  <span className={`pill ${req.status === "approved" || req.status === "completed" ? "ok" : req.status === "declined" ? "bad" : "wait"}`}>
                    {req.status.replaceAll("_", " ")}
                  </span>
                </Link>
              ))
            )}
          </div>
        </Panel>
      </div>

      {/* Personal Performance, Growth & Recognition */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`My ${t("kpi")}s & Goals`} icon={<Activity size={15} />} extra={<Link href="/app/performance">Open Performance →</Link>}>
          {myKpis.length === 0 && myGoals.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Your personal KPIs and goals will appear here once assigned for the current review cycle.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {myKpis.slice(0, 5).map((kpi) => (
                <li key={kpi.id} className="row-link">
                  <div>
                    <p className="font-semibold">{kpi.name}</p>
                    <p className="text-xs text-[var(--muted)]">{kpi.actual} / {kpi.target} {kpi.unit} · weight {kpi.weight}%</p>
                  </div>
                  <span className={`rag-${rag(kpi)}`}>{rag(kpi)}</span>
                </li>
              ))}
              {myKpis.length === 0 && myGoals.slice(0, 4).map((goal) => (
                <li key={goal.id} className="row-link">
                  <span>{goal.title}</span>
                  <span className="pill info">{goal.status}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="My Development & Training" icon={<GraduationCap size={15} />} extra={<Link href="/app/development">Open Development →</Link>}>
          {myDevPlans.length === 0 && myCourses.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">No development plans or training courses assigned to you yet. Explore Career Progression to view your growth path.</p>
          ) : (
            <div className="space-y-2.5">
              {myDevPlans.slice(0, 3).map((plan) => (
                <div key={plan.id} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{plan.title}</p>
                    <span className="pill info text-[0.68rem]">{plan.progress}%</span>
                  </div>
                  <p className="mt-0.5 text-xs capitalize text-[var(--muted)]">{plan.kind}{plan.due ? ` · Due ${plan.due}` : ""}</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
                    <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${plan.progress}%` }} />
                  </div>
                </div>
              ))}
              {myCourses.slice(0, 2).map((course) => (
                <Link key={course.id} href="/app/training" className="row-link text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <BookOpen size={13} className="text-[var(--primary)]" /> {course.title}
                  </span>
                  <span className="text-[var(--muted)]">{course.startsOn}</span>
                </Link>
              ))}
            </div>
          )}

          {myKudos.length > 0 && (
            <div className="mt-3.5 space-y-2 border-t border-[var(--line)] pt-3">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                <Award size={13} /> Recent Recognition
              </p>
              {myKudos.map((kudo) => (
                <div key={kudo.id} className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 px-3 py-2 text-xs">
                  <span className="font-bold">{kudo.badge}</span> · {kudo.message}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* Personal Quick Actions */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { href: "/app/tasks", label: "My Tasks", icon: ListChecks },
          { href: "/app/leave", label: `Request ${t("leave")}`, icon: CalendarDays },
          { href: "/app/career", label: "Career Progression", icon: Route },
          { href: "/app/messages", label: unreadMessages > 0 ? `Messages (${unreadMessages})` : "Messages", icon: MessageSquare },
        ].map((action) => (
          <Link key={action.href} href={action.href} className="quick-link">
            <span className="inline-flex items-center gap-2"><action.icon size={16} />{tx(action.label)}</span>
            <ArrowUpRight size={16} />
          </Link>
        ))}
      </div>
    </div>
  );
}

function LeadershipDashboard() {
  const { data, setData, user, t, pack, copy, tx, orgName, activePlan, currentYear: workspaceCurrentYear, selectedYear, setSelectedYear } = useWorkspace();
  const [unitFilter, setUnitFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState("");
  const [hello, setHello] = useState("Good Morning");

  useEffect(() => {
    const h = new Date().getHours();
    setHello(h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening");
  }, []);

  const allPeople = peopleInScope(data, user).filter((person) => person.status !== "separated");
  const activeUnits = unitChoices(data, user);
  const asOfToday = todayIso();
  const currentYear = Number(asOfToday.slice(0, 4));
  const historicalSummary = useMemo(
    () => (selectedYear !== workspaceCurrentYear ? buildYearlyOrgSummary(data, user, selectedYear, workspaceCurrentYear) : null),
    [data, selectedYear, user, workspaceCurrentYear],
  );
  const unitSet = useMemo(
    () => (unitFilter === "all" ? null : descendantUnitIds(activeUnits, unitFilter)),
    [activeUnits, unitFilter],
  );

  const people = useMemo(
    () =>
      allPeople.filter((person) => {
        if (unitSet && !unitSet.has(person.unitId)) return false;
        if (statusFilter !== "all" && person.status !== statusFilter) return false;
        return true;
      }),
    [allPeople, statusFilter, unitSet],
  );

  const me = data.people.find((person) => person.id === user.personId);
  const myPlacement = useMemo(() => resolvePlacement(data, me, pack), [data, me, pack]);
  const openProfile = useProfile();
  const openLeave = data.requests.filter(
    (request) =>
      people.some((person) => person.id === request.personId) &&
      ["in_review", "submitted", "in_progress"].includes(request.status),
  );
  const scopedRoles = rolesInScope(data, user).filter((role) => !unitSet || unitSet.has(role.unitId));
  const health = successionHealth(scopedRoles);
  const pulses = visiblePulses(data, user);
  const unitsByIdMap = useMemo(() => new Map(data.units.map((u) => [u.id, u])), [data.units]);
  const peopleByIdMap = useMemo(() => new Map(data.people.map((p) => [p.id, p])), [data.people]);
  const ladder = pulses
    .filter((pulse) =>
      ["organisation", "country", "region", "branch", "department", "team"].includes(pulse.kind),
    )
    .sort((a, b) => {
      const ua = unitsByIdMap.get(a.id);
      const ub = unitsByIdMap.get(b.id);
      const ra = ua ? unitExecutiveRank(ua, peopleByIdMap) : 9;
      const rb = ub ? unitExecutiveRank(ub, peopleByIdMap) : 9;
      if (ra !== rb) return ra - rb;
      return a.name.localeCompare(b.name);
    });
  const focus = ladder[0];
  const gaps = health.failures;
  const kpis = data.kpis.filter((kpi) => people.some((person) => person.id === kpi.personId));
  const score = kpis.length ? weightedScore(kpis) : 0;

  const balances = me
    ? data.leaveTypes.slice(0, 3).map((type) => {
        const row = data.balances.find((balance) => balance.personId === me.id && balance.typeKey === type.key && balance.year === currentYear);
        return [
          type.name,
          closingBalance({
            type,
            hiredOn: me.hiredOn,
            year: currentYear,
            asOf: asOfToday,
            opening: row?.opening ?? 0,
            carried: row?.carried ?? 0,
            used: row?.used ?? 0,
            encashed: row?.encashed ?? 0,
          }),
        ];
      })
    : [];

  const actions = [
    { href: "/app/tasks", label: "Tasks & Activity Tracker", icon: ListChecks },
    can(user.role, "leave.request") || can(user.role, "audit.view") ? { href: "/app/leave", label: `Request ${t("leave")}`, icon: CalendarDays } : null,
    can(user.role, "people.view") ? { href: "/app/people", label: t("employees"), icon: Users } : null,
    { href: "/app/succession", label: t("successor"), icon: ShieldAlert },
    can(user.role, "ai.review") || user.role === "institution_admin" ? { href: "/app/inbox", label: "AI Inbox", icon: Sparkles } : null,
  ].filter((item): item is { href: string; label: string; icon: typeof Users } => Boolean(item));

  const staffing = branchLines(data, user).map((line) => ({ name: line.name.replace(" Branch", ""), value: line.fill }));
  const bands = { ready_now: 0, ready_1_2: 0, ready_3_5: 0, not_ready: 0 };
  for (const role of scopedRoles) {
    for (const successor of role.successors) bands[successor.readiness] += 1;
  }
  const gradeBuckets = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  const gradeLetter = { Outstanding: "A", Exceeds: "B", Meets: "C", Developing: "D", Below: "E" } as const;
  for (const person of people) {
    const rows = kpis.filter((kpi) => kpi.personId === person.id);
    if (!rows.length) continue;
    gradeBuckets[gradeLetter[gradeFromScore(weightedScore(rows))]] += 1;
  }
  const headcount = people.filter((person) => person.status !== "separated").length;
  const settings = data.tenant.settings;

  // Actionable pending leave queue for this user (Institution Administrators monitor only; HR is the final approver)
  const myPendingLeaves = user.role === "institution_admin" ? [] : data.requests.filter((request) => {
    if (!["in_review", "submitted"].includes(request.status)) return false;
    const step = request.steps.find((item) => !item.decision && item.order < 90);
    if (!step) return false;
    return (
      step.assigneeId === user.personId ||
      (user.role === "hr" && (step.role === "hr" || step.role === "regional_hr" || step.role === "executive"))
    );
  });

  // Pending AutoPilot drafts (actionable for HR; Institution Admin monitors via AI Inbox)
  const pendingAi = can(user.role, "ai.review") ? data.ai.filter((item) => item.status === "pending").slice(0, 3) : [];

  // Risk radar: Criticality vs Readiness
  const riskItems = scopedRoles.map((role) => {
    const readyNow = role.successors.filter((s) => s.readiness === "ready_now" && !s.provisional).length;
    const totalBench = role.successors.length;
    const riskScore = role.impact * role.vacancy;
    const severity = readyNow === 0 && riskScore >= 12 ? "critical" : readyNow === 0 ? "elevated" : "covered";
    return { role, readyNow, totalBench, riskScore, severity };
  }).sort((a, b) => b.riskScore - a.riskScore);

  const expiringCredentials = people.flatMap((person) =>
    person.credentials
      .filter((credential) => credential.status !== "valid")
      .map((credential) => ({ person, credential })),
  );

  const events = [
    ...(data.tasks ?? [])
      .filter((task) => people.some((person) => person.id === task.assigneePersonId))
      .slice(0, 6)
      .map((task) => {
        const owner = data.people.find((person) => person.id === task.assigneePersonId);
        return {
          id: task.id,
          who: fullName(owner),
          title:
            task.status === "completed"
              ? `Task completed: ${task.title}`
              : task.status === "in_progress"
                ? `Task in progress: ${task.title}`
                : `Task assigned: ${task.title}`,
          detail: `${fullName(owner)} · ${task.priority} priority${task.dueDate ? ` · due ${task.dueDate}` : ""}`,
          at: (task.completedAt ?? task.startedAt ?? task.createdAt).slice(0, 10),
          href: "/app/tasks",
        };
      }),
    ...data.requests
      .filter((request) => people.some((person) => person.id === request.personId))
      .map((request) => {
        const owner = data.people.find((person) => person.id === request.personId);
        const label = request.typeKey.slice(0, 1).toUpperCase() + request.typeKey.slice(1);
        return {
          id: request.id,
          who: fullName(owner),
          title: `${label} leave (${request.status.replaceAll("_", " ")})`,
          detail: `${owner?.title ?? "Employee"} · ${request.days} day${request.days === 1 ? "" : "s"}`,
          at: request.start,
          href: "/app/leave",
        };
      }),
    ...data.cycles.map((cycle) => ({
      id: cycle.id,
      who: data.tenant.name,
      title: cycle.status === "approved" ? "Succession plan approved" : "Succession cycle in motion",
      detail: cycle.name,
      at: cycle.approvedOn ?? asOfToday,
      href: "/app/succession",
      place: true as const,
    })),
    ...[...people]
      .sort((a, b) => b.hiredOn.localeCompare(a.hiredOn) || b.id.localeCompare(a.id))
      .slice(0, 4)
      .map((person) => ({
        id: `hire-${person.id}`,
        who: fullName(person),
        title: `${fullName(person)} joined`,
        detail: `${person.title} · ${person.email}`,
        at: person.hiredOn,
        href: "/app/people",
      })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);

  function summaryDataset() {
    return {
      filename: `${orgName}-dashboard-summary`,
      sheetName: "Dashboard Summary",
      headers: ["Metric", "Value", "Scope"],
      rows: [
        ["Organisation", orgName, unitFilter === "all" ? "All Units" : activeUnits.find((u) => u.id === unitFilter)?.name ?? unitFilter],
        ["Total Active Employees", headcount, statusFilter],
        ["Succession Coverage", `${health.coverage}%`, `${scopedRoles.length} strategic roles`],
        ["Single Points of Failure", gaps.length, "No ready-now successor"],
        ["Weighted Performance", score ? formatScore(score) : "N/A", `${kpis.length} KPIs`],
        ["Open Leave Requests", openLeave.length, "Active queue"],
        ["Flagged Credentials", expiringCredentials.length, "Expiring/Missing/Expired"],
      ],
    };
  }

  async function quickDecideLeave(id: string, decision: "approved" | "declined") {
    const comment = decision === "declined" ? window.prompt("Provide a short reason for declining:") ?? "" : "Approved from dashboard.";
    if (decision === "declined" && comment.trim().length < 3) return;
    setActionBusy(id);
    setActionMsg("");
    try {
      const result = await decideLeaveAction(id, decision, comment);
      if (!result.ok || !result.snapshot) setActionMsg(result.error ?? "Action failed.");
      else {
        setData(result.snapshot);
        setActionMsg(`Leave request ${decision}.`);
      }
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setActionBusy(null);
    }
  }

  async function quickDecideAi(id: string, status: "approved" | "rejected") {
    setActionBusy(id);
    setActionMsg("");
    try {
      const result = await decideAiAction(id, status);
      if (!result.ok || !result.snapshot) setActionMsg(result.error ?? "Action failed.");
      else {
        setData(result.snapshot);
        setActionMsg(`AutoPilot draft ${status}.`);
      }
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setActionBusy(null);
    }
  }

  return (
    <div className="console-page">
      <PageHead
        plain
        icon={<ShieldCheck size={22} />}
        title={hello}
        subtitle={user.displayName}
        subtitleClassName="!mt-1 !text-lg sm:!text-xl !font-extrabold !tracking-tight !text-[#FEF3C7]"
        actions={(
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {user.role === "institution_admin" && (
              <Link href="/app/billing" className="btn slim">
                <Sparkles size={13} /> {activePlan.name} · Upgrade Plan
              </Link>
            )}
            {activeUnits.length > 1 && can(user.role, "people.view") && (
              <label className="inline-flex w-full items-center gap-1.5 text-xs text-[var(--muted)] sm:w-auto">
                <Filter size={13} className="shrink-0" />
                <select
                  aria-label="Filter dashboard by unit"
                  className="field !py-1.5 !text-xs"
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value)}
                >
                  <option value="all">{tx("All Units")}</option>
                  {activeUnits.map((unit) => (
                    <option key={unit.id} value={unit.id}>{unit.name}</option>
                  ))}
                </select>
              </label>
            )}
            {can(user.role, "people.view") && (
              <select
                aria-label="Filter dashboard by status"
                className="field w-full !py-1.5 !text-xs sm:w-auto"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">{tx("All Statuses")}</option>
                <option value="active">{tx("Active")}</option>
                <option value="probation">{tx("Probation")}</option>
                <option value="leave">{tx("On Leave")}</option>
              </select>
            )}
            <ExportMenu getData={summaryDataset} label="Export Summary" />
          </div>
        )}
      />

      <JoinInstitutionCard />

      <LegacyRetirementAlertsPanel compact onOpenPerson={openProfile} />

      {historicalSummary && (
        <section className="rounded-3xl border border-amber-500/35 bg-[color-mix(in_oklab,#F59E0B_7%,var(--surface))] p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                <CalendarDays size={14} /> {historicalSummary.label} Historical Snapshot
              </p>
              <h2 className="mt-0.5 text-base font-bold text-[var(--ink)]">
                What {orgName} did in {historicalSummary.label}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/app/reports?tab=history" className="btn slim">
                Full Annual History Report →
              </Link>
              <button
                type="button"
                className="btn ghost slim"
                onClick={() => setSelectedYear(workspaceCurrentYear)}
              >
                Return to {workspaceCurrentYear}
              </button>
            </div>
          </div>

          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
              <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--muted)]">Total Activities</p>
              <p className="mt-0.5 text-xl font-bold text-[var(--ink)]">{historicalSummary.totalActivities}</p>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
              <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--muted)]">Employees Removed</p>
              <p className="mt-0.5 text-xl font-bold text-amber-700 dark:text-amber-300">{historicalSummary.exitsInYear.length}</p>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
              <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--muted)]">Employees Hired</p>
              <p className="mt-0.5 text-xl font-bold text-[var(--success)]">{historicalSummary.hiredInYear.length}</p>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
              <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--muted)]">Leave Requests</p>
              <p className="mt-0.5 text-xl font-bold text-[var(--ink)]">{historicalSummary.leaveRequests.length}</p>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
              <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--muted)]">Assessments &amp; Training</p>
              <p className="mt-0.5 text-xl font-bold text-[var(--ink)]">
                {historicalSummary.assessments.length} / {historicalSummary.courses.length}
              </p>
            </div>
          </div>

          {historicalSummary.exitsInYear.length > 0 && (
            <div className="mt-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-xs">
              <span className="font-bold text-[var(--ink)]">Removed / Exited in {historicalSummary.label}: </span>
              <span className="text-[var(--muted)]">
                {historicalSummary.exitsInYear
                  .slice(0, 4)
                  .map((ex) => `${ex.name} (${ex.reason || "Removed"})`)
                  .join(" · ")}
                {historicalSummary.exitsInYear.length > 4 ? ` +${historicalSummary.exitsInYear.length - 4} more` : ""}
              </span>
            </div>
          )}
        </section>
      )}

      {(user.role === "institution_admin" || user.role === "hr") && (() => {
        const pendingJoinReqs = data.users.filter(
          (u) => !u.platformRole && !u.blocked && u.joinApprovalStatus === "pending",
        );
        if (pendingJoinReqs.length === 0) return null;
        const canApproveJoin = user.role === "hr";
        return (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={18} className="shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <strong className="text-[var(--ink)]">
                  {pendingJoinReqs.length} direct registration request{pendingJoinReqs.length === 1 ? "" : "s"} awaiting HR approval
                </strong>
                <p className="text-xs text-[var(--muted)]">
                  {pendingJoinReqs.map((u) => u.displayName).slice(0, 3).join(", ")}
                  {pendingJoinReqs.length > 3 ? ` +${pendingJoinReqs.length - 3} more` : ""} — their dashboard remains locked until HR verifies and approves.
                </p>
              </div>
            </div>
            <Link href="/app/people?tab=requests" className="btn slim shrink-0">
              {canApproveJoin ? "Review & Approve →" : "Monitor Requests →"}
            </Link>
          </section>
        );
      })()}

      {user.role !== "super_admin" && (
        <motion.section
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
          aria-label="Your organisational placement"
          className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)]/10 px-2.5 py-1 text-xs font-bold text-[var(--primary)]">
                <MapPin size={13} />
                Your Location &amp; Unit
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 px-2.5 py-1 text-xs">
                <Building2 size={12} className="text-[var(--muted)]" />
                <span className="text-[var(--muted)]">Organisation:</span>
                <strong className="font-semibold text-[var(--ink)]">{myPlacement.organisation}</strong>
              </span>
              {myPlacement.levels.map((lvl) => (
                <span
                  key={`${lvl.kind}-${lvl.name}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 px-2.5 py-1 text-xs"
                >
                  {lvl.kind === "country" ? (
                    <Globe2 size={12} className="text-[var(--primary)]" />
                  ) : (
                    <Network size={12} className="text-[var(--muted)]" />
                  )}
                  <span className="text-[var(--muted)]">{lvl.label}:</span>
                  <strong className="font-semibold text-[var(--ink)]">{lvl.name}</strong>
                </span>
              ))}
              {myPlacement.orgWideFallback && (
                <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--primary)]/25 bg-[var(--primary)]/6 px-2.5 py-1 text-xs font-medium text-[var(--primary)]">
                  Scope: Organisation-Wide
                </span>
              )}
              {me?.title && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/40 px-2.5 py-1 text-xs">
                  <span className="text-[var(--muted)]">Role:</span>
                  <strong className="font-semibold text-[var(--ink)]">{me.title}</strong>
                </span>
              )}
              {myPlacement.supervisor && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/40 px-2.5 py-1 text-xs">
                  <span className="text-[var(--muted)]">Reports To:</span>
                  <button
                    type="button"
                    className="font-semibold text-[var(--primary)] hover:underline"
                    onClick={() => openProfile(myPlacement.supervisor!.id)}
                  >
                    {fullName(myPlacement.supervisor)}
                  </button>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {me && (
                <button
                  type="button"
                  className="text-xs font-semibold text-[var(--primary)] hover:underline"
                  onClick={() => openProfile(me.id)}
                >
                  My Profile
                </button>
              )}
              {can(user.role, "org.manage") || can(user.role, "people.view") ? (
                <Link href="/app/org" className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] hover:underline">
                  Org Structure →
                </Link>
              ) : (
                <Link href="/app/settings?tab=profile" className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] hover:underline">
                  Full Details →
                </Link>
              )}
            </div>
          </div>
        </motion.section>
      )}
      {actionMsg && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] px-4 py-2.5 text-sm font-medium"
        >
          {actionMsg}
        </motion.div>
      )}

      <KpiCardGrid
        variant="audit"
        items={[
          {
            label: "Total Employees",
            value: headcount.toLocaleString(),
            icon: <Users size={20} />,
            tone: "blue",
            trend: unitFilter === "all" ? (focus ? focus.name : "In Scope") : (activeUnits.find((u) => u.id === unitFilter)?.name ?? "Filtered"),
            trendTone: "flat",
          },
          {
            label: "Succession Coverage",
            value: can(user.role, "succession.view") ? (scopedRoles.length ? `${health.coverage}%` : "0%") : "—",
            icon: <ShieldCheck size={20} />,
            tone: "green",
            trend: `${health.critical} Strategic`,
            trendTone: health.coverage >= 75 ? "up" : "flat",
          },
          {
            label: "Single Points Of Failure",
            value: can(user.role, "succession.view") ? String(gaps.length) : "—",
            icon: <ShieldAlert size={20} />,
            tone: gaps.length ? "amber" : "purple",
            trend: gaps.length ? "Needs Successor" : "Clear",
            trendTone: gaps.length ? "down" : "up",
          },
          {
            label: "Performance Score",
            value: score ? formatScore(score) : "—",
            icon: <Activity size={20} />,
            tone: score >= 4 ? "green" : "amber",
            trend: kpis.length ? `${kpis.length} KPIs` : "No KPIs Yet",
            trendTone: score >= 4 ? "up" : "flat",
          },
        ]}
      />

      <AiInsightsStrip showScan />

      {(myPendingLeaves.length > 0 || pendingAi.length > 0) && (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className={
            myPendingLeaves.length > 0 && pendingAi.length > 0
              ? "grid w-full gap-4 lg:grid-cols-2"
              : "grid w-full grid-cols-1 gap-4"
          }
        >
          {myPendingLeaves.length > 0 && (
            <Panel title="Action Required · Leave Queue" className="w-full" extra={<Link href="/app/leave">Open Leave Desk</Link>}>
              <div className="space-y-2.5">
                {myPendingLeaves.slice(0, 4).map((request) => {
                  const owner = data.people.find((p) => p.id === request.personId);
                  return (
                    <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 text-sm">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Face name={fullName(owner)} src={owner?.avatarDataUrl} size={34} />
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{fullName(owner)} · {request.typeKey}</p>
                          <p className="text-xs text-[var(--muted)]">{request.start} → {request.end} ({request.days}d)</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          className="btn slim"
                          disabled={actionBusy === request.id}
                          onClick={() => void quickDecideLeave(request.id, "approved")}
                        >
                          <Check size={13} /> Approve
                        </button>
                        <button
                          type="button"
                          className="btn ghost slim"
                          disabled={actionBusy === request.id}
                          onClick={() => void quickDecideLeave(request.id, "declined")}
                        >
                          <X size={13} /> Decline
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}
          {pendingAi.length > 0 && (
            <Panel title="AutoPilot Drafts Waiting" className="w-full" extra={<Link href="/app/inbox">Review All</Link>}>
              <div
                className={
                  myPendingLeaves.length === 0 && pendingAi.length > 1
                    ? pendingAi.length >= 3
                      ? "grid gap-3 md:grid-cols-2 xl:grid-cols-3"
                      : "grid gap-3 md:grid-cols-2"
                    : "space-y-2.5"
                }
              >
                {pendingAi.map((item) => (
                  <div key={item.id} className="flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold">{item.title}</p>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">{item.summary}</p>
                      </div>
                      <span className="pill ok shrink-0">{item.confidence}%</span>
                    </div>
                    <div className="mt-2.5 flex gap-1.5">
                      <button
                        type="button"
                        className="btn slim"
                        disabled={actionBusy === item.id}
                        onClick={() => void quickDecideAi(item.id, "approved")}
                      >
                        <Check size={13} /> Approve Draft
                      </button>
                      <button
                        type="button"
                        className="btn ghost slim"
                        disabled={actionBusy === item.id}
                        onClick={() => void quickDecideAi(item.id, "rejected")}
                      >
                        <X size={13} /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </motion.section>
      )}

      <div className="console-main">
        {can(user.role, "succession.view") && (
        <Panel title="Succession Readiness" icon={<PieChart size={15} />}>
          <Donut
            center={headcount.toLocaleString()}
            caption="Total Staff"
            legendFormat="count-pct"
            parts={[
              { name: "Ready Now", value: bands.ready_now, color: "#0E7A40" },
              { name: "1–2 Years", value: bands.ready_1_2, color: "#D76909" },
              { name: "3–5 Years", value: bands.ready_3_5, color: "#EA9121" },
              { name: "Not Ready", value: bands.not_ready, color: "#94A3B8" },
            ]}
          />
        </Panel>
        )}
        <Panel title="Performance Distribution" icon={<BarChart3 size={15} />} extra={<span className="text-xs font-semibold text-[var(--muted)]">{resolveAutoPlanningPeriod(settings?.planningPeriod)}</span>}>
          <Bars rows={[
            { label: "A", value: gradeBuckets.A, color: "#094F2A" },
            { label: "B", value: gradeBuckets.B, color: "#0E7A40" },
            { label: "C", value: gradeBuckets.C, color: "#11924D" },
            { label: "D", value: gradeBuckets.D, color: "#D76909" },
            { label: "E", value: gradeBuckets.E, color: "#EA9121" },
          ]} />
        </Panel>
        <Panel title="Recent Activities" icon={<Zap size={15} />} extra={<Link href="/app/notifications">View All →</Link>}>
          {events.length === 0 ? (
            <div className="flex min-h-[10rem] items-center justify-center rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
              No recent activity yet. Leave requests, hires, and succession updates will appear here.
            </div>
          ) : (
            events.map((event) => (
              <Link key={event.id} href={event.href} className="activity">
                <Face name={event.who} mark={"place" in event ? "place" : "person"} size={34} />
                <div>
                  <p>{event.title}</p>
                  <span>{event.detail} · {ago(event.at)}</span>
                </div>
              </Link>
            ))
          )}
        </Panel>
      </div>

      {can(user.role, "succession.view") && riskItems.length > 0 && (
        <Panel title="Succession & Vacancy Risk Matrix" icon={<ShieldAlert size={15} />} extra={<Link href="/app/succession">Open Succession →</Link>}>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {riskItems.slice(0, 4).map(({ role, readyNow, totalBench, riskScore, severity }, index) => {
              const holder = data.people.find((p) => p.id === role.holderId);
              const badgeTone = severity === "critical" ? "bad" : severity === "elevated" ? "wait" : "ok";
              return (
                <motion.article
                  key={role.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.06 }}
                  whileHover={{ y: -2 }}
                  className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`pill ${badgeTone}`}>
                      {severity === "critical" ? "Critical Gap" : severity === "elevated" ? "Thin Bench" : "Covered"}
                    </span>
                    <span className="text-xs font-semibold text-[var(--muted)]">Risk {riskScore}/25</span>
                  </div>
                  <h3 className="mt-2 font-semibold">{role.title}</h3>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {holder ? `Holder: ${fullName(holder)}` : "Vacant Chair"}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span>Ready Now: <b>{readyNow}</b></span>
                    <span>Bench: <b>{totalBench}</b></span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, (riskScore / 25) * 100)}%` }}
                      transition={{ duration: 0.6, delay: index * 0.07 }}
                      className="h-full rounded-full"
                      style={{ background: severity === "critical" ? "#EF4444" : severity === "elevated" ? "#F59E0B" : "#10B981" }}
                    />
                  </div>
                </motion.article>
              );
            })}
          </div>
        </Panel>
      )}

      <Panel className="spotlight">
        <div className="spotlight-grid">
          <EditableOrgCoverFrame className="!mt-0" imgClassName="!h-44" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="eyebrow inline-flex items-center gap-1.5"><Building2 size={13} className="text-[var(--primary)]" /> {tx("Organisation Overview")}</p>
              <span className="verified-pill !py-0.5 !text-[0.7rem]"><CheckCircle2 size={12} /> Verified Organisation</span>
            </div>
            <h2>{orgName}</h2>
            <ul className="spotlight-facts">
              <li><span>Headquarters</span><b>{settings?.locations?.slice(0, 2).join(", ") || data.tenant.country}</b></li>
              <li><span>Industry</span><b>{settings?.industry ?? data.tenant.sectorLabel}</b></li>
              <li><span>Employees</span><b>{data.people.filter((p) => p.status !== "separated").length.toLocaleString()}</b></li>
              <li><span>Financial Year</span><b>{displayFinancialYear(settings?.planningPeriod)}</b></li>
            </ul>
          </div>
          <Link href="/app/organisation" className="btn">{tx("View Organisation Profile")} →</Link>
        </div>
      </Panel>

      <Panel title="From Headquarters Down" icon={<Network size={15} />} extra={(can(user.role, "org.manage") || can(user.role, "people.view")) ? <Link href="/app/org">{copy("app.org")} →</Link> : undefined}>
        <p className="text-sm text-[var(--muted)]">Each card is a live unit synchronized directly from organisation and employee records.</p>
        <div className="pulse-row">
          {ladder.map((pulse, idx) => {
            const canOpenOrg = can(user.role, "org.manage") || can(user.role, "people.view");
            const headLabel = pulse.head === "No lead" ? "No Lead" : pulse.head;
            const cardInner = (
              <>
                <Face name={pulse.head === "No lead" ? pulse.name : pulse.head} mark={pulse.head === "No lead" ? "place" : "person"} size={42} />
                <b>{pulse.name}</b>
                <span>{headLabel}</span>
                <small>{pulse.people} People · {pulse.openLeave} Leave · {pulse.coverage}% Covered</small>
              </>
            );
            return (
              <motion.div key={pulse.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(idx, 8) * 0.04 }}>
                {canOpenOrg ? (
                  <Link href="/app/org" className="pulse-card">{cardInner}</Link>
                ) : (
                  <div className="pulse-card">{cardInner}</div>
                )}
              </motion.div>
            );
          })}
        </div>
      </Panel>

      <Trend label="Posts Filled Against Each Branch Establishment" points={staffing} />
      {me && <ReportingLine unitId={me.unitId} supervisorId={me.supervisorId} company={data.tenant.name} />}
      <MonitorStrip />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {actions.map((action, index) => (
          <motion.div key={action.href} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06 }} whileHover={{ y: -2 }}>
            <Link href={action.href} className="quick-link">
              <span className="inline-flex items-center gap-2"><action.icon size={16} />{action.label}</span>
              <ArrowUpRight size={16} />
            </Link>
          </motion.div>
        ))}
      </div>

      {pack.widgets.includes("balances") && me && (
        <Panel title={`${t("leave")} Balances · ${currentYear}`}>
          <div className="grid gap-3 sm:grid-cols-3">
            {balances.map(([name, days]) => (
              <div key={String(name)} className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-4">
                <p className="text-xs text-[var(--muted)]">{name}</p>
                <p className="display mt-1 text-3xl">{days}</p>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {pack.widgets.includes("credentials-radar") && (
        <Panel title="Credentials Compliance Radar" extra={expiringCredentials.length > 0 ? <span className="pill bad"><AlertTriangle size={12} className="mr-1 inline" />{expiringCredentials.length} Flagged</span> : <span className="pill ok">All Valid</span>}>
          <div className="grid gap-2 sm:grid-cols-2">
            {expiringCredentials.map(({ person, credential }) => (
              <div key={person.id + credential.key} className="row-link text-sm">
                <span>{fullName(person)} · {credential.label}</span>
                <span className={credential.status === "expired" || credential.status === "missing" ? "rag-red" : "rag-amber"}>{credential.status}</span>
              </div>
            ))}
            {expiringCredentials.length === 0 && <p className="text-sm text-[var(--muted)]">Every visible credential is current.</p>}
          </div>
        </Panel>
      )}

      <section className="grid gap-3 md:grid-cols-2">
        <Panel title="Holding The Queue" icon={<Clock size={15} />} extra={<Link href="/app/leave">Leave Desk →</Link>}>
          <ul className="space-y-2 text-sm">
            {openLeave.slice(0, 4).map((request) => {
              const owner = data.people.find((person) => person.id === request.personId);
              const step = request.steps.find((item) => !item.decision);
              const holder = data.people.find((person) => person.id === step?.assigneeId);
              return (
                <li key={request.id}>
                  <Link href="/app/leave" className="row-link">
                    <span>{fullName(owner)} · {request.typeKey}</span>
                    <span className="text-[var(--muted)]">{holder ? fullName(holder) : request.status}</span>
                  </Link>
                </li>
              );
            })}
            {openLeave.length === 0 && <li className="text-[var(--muted)]">{copy("ui.queueClear")}</li>}
          </ul>
        </Panel>
        {pack.widgets.includes("pulse") && (
          <Panel title={`${t("kpi")} Pulse`} icon={<Activity size={15} />} extra={<Link href="/app/performance">Reviews →</Link>}>
            <ul className="space-y-2 text-sm">
              {kpis.slice(0, 4).map((kpi) => (
                <li key={kpi.id} className="row-link">
                  <span>{kpi.name}</span>
                  <span className={`rag-${rag(kpi)}`}>{rag(kpi)}</span>
                </li>
              ))}
              {kpis.length === 0 && <li className="text-[var(--muted)]">No KPIs recorded yet.</li>}
            </ul>
          </Panel>
        )}
      </section>
    </div>
  );
}

function MonitorStrip() {
  const { data, user, copy } = useWorkspace();
  const openProfile = useProfile();
  if (user.role === "employee" || user.role === "auditor") return null;
  const area = [...monitoredPeople(data, user)].sort(
    (a, b) => b.hiredOn.localeCompare(a.hiredOn) || b.id.localeCompare(a.id),
  );
  if (area.length === 0) return null;
  const people = area.slice(0, 8);
  const invites = data.invites ?? [];
  const registered = area.filter((person) => data.users.some((account) => !account.blocked && (account.personId === person.id || account.email.toLowerCase() === person.email.toLowerCase()))).length;
  const waiting = area.length - registered;
  return (
    <Panel
      title={copy("ui.monitorBoard")}
      icon={<Users size={15} />}
      extra={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {can(user.role, "invites.manage") && (
            <span className="text-xs text-[var(--muted)]">
              {copy("ui.registration")}: {registered} {copy("ui.registered")} · {waiting} {copy("ui.waiting")}
            </span>
          )}
          <Link href="/app/people" className="text-xs font-semibold text-[var(--primary)]">
            View All →
          </Link>
        </div>
      }
    >
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {people.map((person) => {
          const account = data.users.find((row) => row.personId === person.id || row.email.toLowerCase() === person.email.toLowerCase());
          const invite = invites.find((row) => row.email.toLowerCase() === person.email.toLowerCase());
          const isRegistered = Boolean(account && !account.blocked);
          const label = isRegistered ? copy("ui.registered") : invite ? copy("ui.waiting") : copy("ui.notInvited");
          return (
            <button
              key={person.id}
              type="button"
              onClick={() => openProfile(person.id)}
              className="seat flex items-start gap-3 p-3 text-left text-sm transition-all hover:border-[var(--primary)] hover:shadow-sm"
            >
              <Face name={fullName(person)} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-[var(--ink)]">{fullName(person)}</p>
                <p className="truncate text-xs text-[var(--muted)]">{person.title}</p>
                <p className="truncate text-[0.72rem] text-[var(--muted)]">{person.email}</p>
                <span className={`pill mt-1.5 ${isRegistered ? "ok" : invite ? "wait" : "muted"}`}>{label}</span>
              </div>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

function ReportingLine({ unitId, supervisorId, company }: { unitId: string; supervisorId?: string; company: string }) {
  const { data, copy } = useWorkspace();
  const path: { id: string; name: string; kind: string; headId?: string }[] = [];
  const seen = new Set<string>();
  let current = data.units.find((unit) => unit.id === unitId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parentId ? data.units.find((unit) => unit.id === current?.parentId) : undefined;
  }
  const supervisor = data.people.find((person) => person.id === supervisorId);
  return (
    <Panel title={copy("ui.whereYouSit")} extra={<span className="text-xs font-semibold text-[var(--muted)]">{company}</span>}>
      <p className="mb-3 text-sm text-[var(--muted)]">Leads update live from the organisation hierarchy.</p>
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {path.map((unit) => {
          const head = data.people.find((person) => person.id === unit.headId);
          return (
            <li key={unit.id} className="seat p-3">
              <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{unit.kind}</p>
              <p className="mt-1 font-semibold">{unit.name}</p>
              <p className="mt-1 text-sm text-[var(--primary)]">{head ? fullName(head) : copy("ui.notAssigned")}</p>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-sm">{copy("ui.optionalSupervisor")}: <span className="font-semibold">{supervisor ? fullName(supervisor) : copy("ui.noSupervisor")}</span></p>
    </Panel>
  );
}
