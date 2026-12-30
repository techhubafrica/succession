"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  Building2,
  CalendarDays,
  Download,
  FileBarChart2,
  GitBranch,
  Headphones,
  History,
  PieChart as PieChartIcon,
  TrendingUp,
  Trophy,
  UserMinus,
  Users,
} from "lucide-react";
import {
  AreaTrendChart,
  Donut,
  Face,
  KpiCardGrid,
  PageHead,
  Panel,
  PieChart,
  RankBadge,
} from "@/components/workspace/console";
import { HistoricalReportsSection } from "@/components/workspace/historical-reports-importer";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useWorkspace } from "@/components/workspace/state";
import { exportAsCsv, type ExportDataset } from "@/lib/export";
import { formatScore, gradeFromScore, weightedScore } from "@/lib/performance-engine";
import { activePeopleInScope, fullName } from "@/lib/scope";
import { rolesInScope } from "@/lib/cascade";
import { buildYearlyOrgSummary, matchesYear } from "@/lib/year-history";

const CHART_COLORS = ["#0E7A40", "#D76909", "#11924D", "#EA9121", "#094F2A", "#F59E0B"];

type Timeframe = "30d" | "3m" | "6m" | "1y" | "all";

const TIMEFRAME_TABS: { id: Timeframe; label: string }[] = [
  { id: "30d", label: "Last 30 Days" },
  { id: "3m", label: "Last 3 Months" },
  { id: "6m", label: "Last 6 Months" },
  { id: "1y", label: "This Year" },
  { id: "all", label: "All Time" },
];

function cutoffFor(tf: Timeframe): number {
  const now = Date.now();
  if (tf === "30d") return now - 30 * 86400000;
  if (tf === "3m") return now - 90 * 86400000;
  if (tf === "6m") return now - 180 * 86400000;
  if (tf === "1y") return new Date(new Date().getFullYear(), 0, 1).getTime();
  return 0;
}

function buildSparkFromDates(dates: string[], buckets = 6): number[] {
  if (dates.length === 0) return Array(buckets).fill(0);
  const now = Date.now();
  const windowMs = 180 * 86400000;
  const start = now - windowMs;
  const step = windowMs / buckets;
  const counts = Array(buckets).fill(0);
  for (const iso of dates) {
    const ts = new Date(iso).getTime();
    if (!Number.isFinite(ts)) continue;
    if (ts <= start) {
      counts[0] += 1;
    } else {
      const idx = Math.min(buckets - 1, Math.max(0, Math.floor((ts - start) / step)));
      counts[idx] += 1;
    }
  }
  const cumulative: number[] = [];
  let running = 0;
  for (const c of counts) {
    running += c;
    cumulative.push(running);
  }
  return cumulative;
}

function formatNowStamp() {
  const d = new Date();
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function WorkspaceReportsView() {
  const { data, user, orgName, currentYear, selectedYear, setSelectedYear, availableYears } = useWorkspace();
  const [timeframe, setTimeframe] = useState<Timeframe>("1y");
  const [groupBy, setGroupBy] = useState<"department" | "status">("department");

  const isHistoricalYear = typeof selectedYear === "number" && selectedYear !== currentYear;
  const yearSummary = useMemo(
    () => buildYearlyOrgSummary(data, user, selectedYear, currentYear),
    [currentYear, data, selectedYear, user],
  );

  const people = useMemo(() => activePeopleInScope(data, user), [data, user]);
  const roles = useMemo(() => rolesInScope(data, user), [data, user]);
  const cutoff = isHistoricalYear || selectedYear === "all" ? 0 : cutoffFor(timeframe);

  const activePeople = useMemo(
    () => people.filter((p) => p.status === "active" || p.status === "probation"),
    [people],
  );

  const scopedRequests = useMemo(
    () =>
      data.requests.filter((r) => {
        if (!people.some((p) => p.id === r.personId)) return false;
        if (selectedYear !== "all" && !matchesYear(r.start, selectedYear) && !matchesYear(r.submittedAt, selectedYear)) {
          return false;
        }
        if (cutoff > 0) {
          const ts = new Date(r.submittedAt ?? r.start).getTime();
          if (Number.isFinite(ts) && ts < cutoff) return false;
        }
        return true;
      }),
    [cutoff, data.requests, people, selectedYear],
  );

  const leaveTakenCount = useMemo(
    () => scopedRequests.filter((r) => ["approved", "in_progress", "completed"].includes(r.status)).length,
    [scopedRequests],
  );

  const scopedAppraisals = useMemo(
    () =>
      data.appraisals.filter(
        (a) => people.some((p) => p.id === a.personId) && (selectedYear === "all" || matchesYear(a.cycle, selectedYear)),
      ),
    [data.appraisals, people, selectedYear],
  );

  const unitDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const person of people) {
      const unitName = data.units.find((u) => u.id === person.unitId)?.name ?? "Unassigned";
      counts.set(unitName, (counts.get(unitName) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, value], idx) => ({
        name,
        value,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }));
  }, [data.units, people]);

  const statusDistribution = useMemo(() => {
    const buckets: { name: string; value: number; color: string }[] = [
      { name: "Active", value: people.filter((p) => p.status === "active").length, color: "#0E7A40" },
      { name: "Probation", value: people.filter((p) => p.status === "probation").length, color: "#F59E0B" },
      { name: "On Leave", value: people.filter((p) => p.status === "leave").length, color: "#8B5CF6" },
      { name: "Separated", value: people.filter((p) => p.status === "separated").length, color: "#94A3B8" },
    ];
    return buckets.filter((b) => b.value > 0);
  }, [people]);

  const overviewParts = groupBy === "department" ? unitDistribution : statusDistribution;

  // Build real performance trends from KPIs grouped by period or unit
  const performanceTrend = useMemo(() => {
    const scopedKpis = data.kpis.filter((k) => people.some((p) => p.id === k.personId));
    if (scopedKpis.length === 0) return [];
    const byPeriod = new Map<string, typeof scopedKpis>();
    for (const kpi of scopedKpis) {
      const key = kpi.period || "Current";
      const list = byPeriod.get(key) ?? [];
      list.push(kpi);
      byPeriod.set(key, list);
    }
    return [...byPeriod.entries()].map(([period, list]) => ({
      label: period,
      value: Math.round((weightedScore(list) / 5) * 100),
      target: 75,
    }));
  }, [data.kpis, people]);

  const topPerformers = useMemo(() => {
    return people
      .map((person) => {
        const kpis = data.kpis.filter((k) => k.personId === person.id);
        const score = kpis.length ? weightedScore(kpis) : null;
        return { person, score, pct: score ? Math.round((score / 5) * 100) : null };
      })
      .filter((row): row is { person: (typeof people)[number]; score: number; pct: number } => row.pct !== null)
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 5);
  }, [data.kpis, people]);

  const datasets: Record<string, () => ExportDataset> = {
    performance: () => ({
      filename: `${orgName}-performance-summary`,
      sheetName: "Performance Summary",
      headers: ["Employee", "Title", "Score", "Grade"],
      rows: people.map((p) => {
        const kpis = data.kpis.filter((k) => k.personId === p.id);
        const s = kpis.length ? weightedScore(kpis) : null;
        return [fullName(p), p.title, formatScore(s), s ? gradeFromScore(s) : "—"];
      }),
    }),
    leave: () => ({
      filename: `${orgName}-leave-activity`,
      sheetName: "Leave Activity",
      headers: ["Employee", "Type", "Start", "End", "Days", "Status"],
      rows: scopedRequests.map((r) => [
        fullName(data.people.find((p) => p.id === r.personId)),
        r.typeKey,
        r.start,
        r.end,
        r.days,
        r.status,
      ]),
    }),
    succession: () => ({
      filename: `${orgName}-succession-planning`,
      sheetName: "Succession Planning",
      headers: ["Position", "Unit", "Impact", "Vacancy Risk", "Ready Now", "Total Bench"],
      rows: roles.map((r) => [
        r.title,
        data.units.find((u) => u.id === r.unitId)?.name ?? "",
        r.impact,
        r.vacancy,
        r.successors.filter((s) => s.readiness === "ready_now" && !s.provisional).length,
        r.successors.length,
      ]),
    }),
    directory: () => ({
      filename: `${orgName}-employee-directory`,
      sheetName: "Employee Directory",
      headers: ["Staff ID", "Name", "Email", "Title", "Unit", "Status", "Hired On"],
      rows: people.map((p) => [
        p.staffId,
        fullName(p),
        p.email,
        p.title,
        data.units.find((u) => u.id === p.unitId)?.name ?? "",
        p.status,
        p.hiredOn,
      ]),
    }),
    exits: () => ({
      filename: `${orgName}-employee-exits-${selectedYear}`,
      sheetName: `Exits ${yearSummary.label}`,
      headers: ["Staff ID", "Name", "Email", "Title", "Department", "Removed On", "Removed By", "Reason"],
      rows: yearSummary.exitsInYear.map((ex) => [
        ex.staffId,
        ex.name,
        ex.email,
        ex.title,
        ex.unitName,
        ex.removedAt.slice(0, 10),
        ex.removedBy,
        ex.reason ?? "Removed from organisation",
      ]),
    }),
    activity: () => ({
      filename: `${orgName}-annual-activity-${selectedYear}`,
      sheetName: `Activity ${yearSummary.label}`,
      headers: ["Date & Time", "Actor", "Category", "Module", "Action", "Summary"],
      rows: yearSummary.auditEvents.map((ev) => [
        ev.at,
        ev.actor,
        ev.category,
        ev.module,
        ev.action,
        ev.summary,
      ]),
    }),
  };

  const recentReports = [
    {
      id: "exits",
      title: `Employee Removals & Exits (${yearSummary.label})`,
      meta: `${yearSummary.exitsInYear.length} removed/exited · ${yearSummary.hiredInYear.length} hired`,
      tone: "amber" as const,
      icon: <UserMinus size={16} />,
    },
    {
      id: "activity",
      title: `Annual Activity Log (${yearSummary.label})`,
      meta: `${yearSummary.auditEvents.length} recorded actions in ${yearSummary.label}`,
      tone: "blue" as const,
      icon: <Activity size={16} />,
    },
    {
      id: "performance",
      title: "Performance Summary Report",
      meta: `${scopedAppraisals.length} reviews · ${yearSummary.kpis.length} KPIs`,
      tone: "green" as const,
      icon: <TrendingUp size={16} />,
    },
    {
      id: "leave",
      title: "Leave Activity Report",
      meta: `${scopedRequests.length} requests in ${yearSummary.label}`,
      tone: "purple" as const,
      icon: <CalendarDays size={16} />,
    },
    {
      id: "succession",
      title: "Succession Planning Report",
      meta: `${roles.length} strategic roles`,
      tone: "blue" as const,
      icon: <GitBranch size={16} />,
    },
    {
      id: "directory",
      title: "Employee Directory Report",
      meta: `${people.length} records in scope`,
      tone: "amber" as const,
      icon: <Users size={16} />,
    },
  ];

  const hireSpark = useMemo(() => buildSparkFromDates(people.map((p) => p.hiredOn)), [people]);
  const activeSpark = useMemo(() => buildSparkFromDates(activePeople.map((p) => p.hiredOn)), [activePeople]);
  const leaveSpark = useMemo(
    () => buildSparkFromDates(scopedRequests.map((r) => r.submittedAt ?? r.start)),
    [scopedRequests],
  );
  const reviewSpark = useMemo(
    () =>
      scopedAppraisals.length === 0
        ? [0, 0, 0, 0, 0, 0]
        : [
            scopedAppraisals.filter((a) => a.stage === "self").length,
            scopedAppraisals.filter((a) => a.stage === "supervisor").length,
            scopedAppraisals.filter((a) => a.stage === "reviewer").length,
            scopedAppraisals.filter((a) => a.stage === "hr").length,
            scopedAppraisals.filter((a) => a.stage === "executive").length,
            scopedAppraisals.filter((a) => a.stage === "finalized").length,
          ],
    [scopedAppraisals],
  );

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<BarChart3 size={24} />}
        title="Reports"
        subtitle={`Generate and view insightful reports for ${yearSummary.label}. Switch years anytime to inspect historical data and activities.`}
        actions={(
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/40 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-[#10241A] shadow-xs dark:border-white/20 dark:bg-[#0F271B] dark:text-[#ECFDF5]">
              <History size={14} className="text-[#0E7A40] dark:text-[#4ADE80]" />
              <select
                aria-label="Filter reports by year"
                className="cursor-pointer bg-transparent font-bold text-inherit outline-none"
                value={String(selectedYear)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedYear(val === "all" ? "all" : Number(val));
                }}
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={String(yr)} className="bg-[var(--surface)] text-[var(--ink)]">
                    {yr === currentYear ? `${yr} (Current)` : String(yr)}
                  </option>
                ))}
                <option value="all" className="bg-[var(--surface)] text-[var(--ink)]">All Years</option>
              </select>
            </label>
            {selectedYear === currentYear && (
              <div className="aegis-timeframe-bar" role="tablist" aria-label="Report period">
                {TIMEFRAME_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={timeframe === tab.id}
                    className={timeframe === tab.id ? "on" : undefined}
                    onClick={() => setTimeframe(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
            <Link href="/app/reports?tab=history" className="btn ghost slim">
              <History size={14} /> Annual History
            </Link>
            <ExportMenu getData={datasets.performance} label="Export" />
          </div>
        )}
      />

      <KpiCardGrid
        variant="spark"
        items={[
          {
            label: "Total Employees",
            value: people.length.toLocaleString(),
            icon: <Users size={20} />,
            tone: "blue",
            trend: people.length > 0 ? `${unitDistribution.length} units` : "0 records",
            trendTone: people.length > 0 ? "up" : "flat",
            spark: hireSpark,
          },
          {
            label: "Active Employees",
            value: activePeople.length.toLocaleString(),
            icon: <TrendingUp size={20} />,
            tone: "green",
            trend: people.length ? `${Math.round((activePeople.length / people.length) * 100)}%` : "0%",
            trendTone: activePeople.length > 0 ? "up" : "flat",
            spark: activeSpark,
          },
          {
            label: "Leave Taken (This Period)",
            value: leaveTakenCount.toLocaleString(),
            icon: <CalendarDays size={20} />,
            tone: "purple",
            trend: `${scopedRequests.length} total`,
            trendTone: "flat",
            spark: leaveSpark,
          },
          {
            label: "Performance Reviews",
            value: scopedAppraisals.length.toLocaleString(),
            icon: <Trophy size={20} />,
            tone: "amber",
            trend: `${scopedAppraisals.filter((a) => a.stage === "finalized").length} finalized`,
            trendTone: scopedAppraisals.length > 0 ? "up" : "flat",
            spark: reviewSpark,
          },
        ]}
      />

      <section className="aegis-reports-mid">
        <Panel
          title="Employee Overview"
          icon={<Users size={15} />}
          extra={(
            <select
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)]"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as "department" | "status")}
              aria-label="Group overview by"
            >
              <option value="department">By Department</option>
              <option value="status">By Status</option>
            </select>
          )}
        >
          {overviewParts.length === 0 ? (
            <div className="flex min-h-[12rem] items-center justify-center rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
              No employees recorded yet. Add employees to populate your organisation chart.
            </div>
          ) : (
            <Donut
              center={people.length.toLocaleString()}
              caption="Employees"
              parts={overviewParts}
              legendFormat="count-pct"
            />
          )}
        </Panel>

        <Panel
          title="Performance Trends"
          icon={<BarChart3 size={15} />}
          extra={<span className="text-xs font-semibold text-[var(--muted)]">{TIMEFRAME_TABS.find((t) => t.id === timeframe)?.label}</span>}
        >
          <AreaTrendChart
            data={performanceTrend}
            seriesLabel="Overall Performance"
            targetLabel="Target"
            max={100}
            unit="%"
            emptyText="No KPI or performance review data recorded yet. Scores will chart here once appraisals are tracked."
          />
        </Panel>
      </section>

      <section className="aegis-reports-bot">
        <Panel title="Recent Reports" icon={<FileBarChart2 size={15} />}>
          <div className="space-y-2.5">
            {recentReports.map((rep, idx) => (
              <motion.div
                key={rep.id}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.045 }}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-2.5 transition hover:border-[var(--primary)]/35"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className={`aegis-act-ico ${rep.tone}`}>{rep.icon}</span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">{rep.title}</p>
                    <p className="truncate text-xs text-[var(--muted)]">{rep.meta}</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--primary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary)] hover:text-white"
                  onClick={() => exportAsCsv(datasets[rep.id]())}
                >
                  <Download size={12} /> Download
                </button>
              </motion.div>
            ))}
          </div>
        </Panel>

        <Panel
          title="Top Performers"
          icon={<Trophy size={15} />}
          extra={<Link href="/app/performance">View All →</Link>}
        >
          {topPerformers.length === 0 ? (
            <div className="flex min-h-[11rem] items-center justify-center rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
              No scored performers yet. Rankings populate automatically from KPI scores.
            </div>
          ) : (
            <div className="space-y-2.5">
              {topPerformers.map((row, idx) => (
                <div
                  key={row.person.id}
                  className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-[color-mix(in_oklab,var(--primary)_5%,transparent)]"
                >
                  <RankBadge rank={idx + 1} />
                  <Face name={fullName(row.person)} src={row.person.avatarDataUrl} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">{fullName(row.person)}</p>
                    <p className="truncate text-xs text-[var(--muted)]">{row.person.title}</p>
                  </div>
                  <span className="aegis-pill green">{row.pct}%</span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Department Breakdown" icon={<PieChartIcon size={15} />}>
          <PieChart
            parts={unitDistribution}
            emptyText="Add employees and departments to view breakdown percentages."
          />
        </Panel>
      </section>

      <HistoricalReportsSection selectedYear={selectedYear} />
    </div>
  );
}

export function PlatformReportsView() {
  const { data } = useWorkspace();
  const [timeframe, setTimeframe] = useState<Timeframe>("30d");
  const [groupBy, setGroupBy] = useState<"plan" | "status" | "industry">("plan");

  const orgs = data.platformOrgs;
  const activeOrgs = orgs.filter((o) => o.status === "active");
  const totalSeats = orgs.reduce((s, o) => s + o.seats, 0);
  const usedSeats = orgs.reduce((s, o) => s + o.usedSeats, 0);
  const utilisationPct = totalSeats > 0 ? Math.round((usedSeats / totalSeats) * 100) : 0;

  const cutoff = cutoffFor(timeframe);
  const periodTickets = useMemo(
    () =>
      data.tickets.filter((t) => {
        if (cutoff === 0) return true;
        const ts = new Date(t.updatedAt ?? t.at).getTime();
        return !Number.isFinite(ts) || ts >= cutoff;
      }),
    [cutoff, data.tickets],
  );

  const planParts = useMemo(
    () =>
      [
        { name: "Comprehensive", value: orgs.filter((o) => o.plan === "comprehensive").length, color: "#0E7A40" },
        { name: "Premium", value: orgs.filter((o) => o.plan === "premium").length, color: "#22C55E" },
        { name: "Standard", value: orgs.filter((o) => o.plan === "standard").length, color: "#8B5CF6" },
      ].filter((p) => p.value > 0),
    [orgs],
  );

  const statusParts = useMemo(
    () =>
      [
        { name: "Active", value: orgs.filter((o) => o.status === "active").length, color: "#22C55E" },
        { name: "Pending", value: orgs.filter((o) => o.status === "pending").length, color: "#F59E0B" },
        { name: "Suspended", value: orgs.filter((o) => o.status === "suspended").length, color: "#EF4444" },
      ].filter((p) => p.value > 0),
    [orgs],
  );

  const industryParts = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of orgs) {
      const label = o.industry || "General";
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, value], idx) => ({
        name,
        value,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }));
  }, [orgs]);

  const overviewParts = groupBy === "plan" ? planParts : groupBy === "status" ? statusParts : industryParts;

  const utilisationSeries = useMemo(
    () =>
      orgs.slice(0, 8).map((o) => ({
        label: o.name.length > 10 ? `${o.name.slice(0, 9)}…` : o.name,
        value: o.seats > 0 ? Math.round((o.usedSeats / o.seats) * 100) : 0,
        target: 75,
      })),
    [orgs],
  );

  const topOrgs = useMemo(
    () =>
      [...orgs]
        .map((o) => ({
          org: o,
          pct: o.seats > 0 ? Math.round((o.usedSeats / o.seats) * 100) : 0,
        }))
        .sort((a, b) => b.pct - a.pct || b.org.usedSeats - a.org.usedSeats)
        .slice(0, 5),
    [orgs],
  );

  const orgSpark = useMemo(() => orgs.map((_, i) => i + 1), [orgs]);
  const seatSpark = useMemo(() => orgs.map((o) => o.usedSeats), [orgs]);
  const ticketSpark = useMemo(() => buildSparkFromDates(periodTickets.map((t) => t.at)), [periodTickets]);

  const datasets: Record<string, () => ExportDataset> = {
    organisations: () => ({
      filename: "platform-organisations-report",
      sheetName: "Organisations",
      headers: ["Organisation", "Industry", "Country", "Plan", "Status", "Used Seats", "Total Seats", "Renews On"],
      rows: orgs.map((o) => [o.name, o.industry, o.country, o.plan, o.status, o.usedSeats, o.seats, o.renewsOn]),
    }),
    subscriptions: () => ({
      filename: "platform-subscriptions-report",
      sheetName: "Subscriptions",
      headers: ["Organisation", "Plan", "Status", "Seats Used", "Seats Purchased", "Utilisation %", "Renewal Date"],
      rows: orgs.map((o) => [
        o.name,
        o.plan,
        o.status,
        o.usedSeats,
        o.seats,
        o.seats ? Math.round((o.usedSeats / o.seats) * 100) : 0,
        o.renewsOn,
      ]),
    }),
    support: () => ({
      filename: "platform-support-report",
      sheetName: "Support Cases",
      headers: ["Case ID", "Organisation", "Subject", "Category", "Priority", "Status", "Messages", "Opened At"],
      rows: periodTickets.map((t) => [
        t.id,
        orgs.find((o) => o.id === t.orgId)?.name ?? t.orgId,
        t.subject,
        t.category ?? "General",
        t.priority ?? "normal",
        t.status,
        t.messages?.length ?? 1,
        t.at,
      ]),
    }),
    audit: () => ({
      filename: "platform-audit-report",
      sheetName: "Platform Audit",
      headers: ["Date", "Actor", "Action", "Entity", "Details"],
      rows: data.audit
        .filter((a) => a.action.startsWith("PLATFORM_") || a.action.startsWith("SUPPORT_"))
        .map((a) => [a.at, a.actor, a.action, a.entity, a.after ?? a.before ?? ""]),
    }),
  };

  const [stamp, setStamp] = useState("Updated live");
  useEffect(() => {
    setStamp(formatNowStamp());
  }, []);
  const recentReports = [
    {
      id: "organisations",
      title: "Organisations Directory Report",
      meta: `${orgs.length} organisations · ${stamp}`,
      tone: "blue" as const,
      icon: <Building2 size={16} />,
    },
    {
      id: "subscriptions",
      title: "Subscription & Seat Report",
      meta: `${usedSeats.toLocaleString()} / ${totalSeats.toLocaleString()} seats`,
      tone: "green" as const,
      icon: <TrendingUp size={16} />,
    },
    {
      id: "support",
      title: "Support Operations Report",
      meta: `${periodTickets.length} support cases`,
      tone: "purple" as const,
      icon: <Headphones size={16} />,
    },
    {
      id: "audit",
      title: "Platform Governance Audit Report",
      meta: `${data.audit.filter((a) => a.action.startsWith("PLATFORM_") || a.action.startsWith("SUPPORT_")).length} events`,
      tone: "amber" as const,
      icon: <FileBarChart2 size={16} />,
    },
  ];

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<BarChart3 size={24} />}
        title="Reports"
        subtitle="Generate and view insightful reports across all registered organisations."
        actions={(
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="aegis-timeframe-bar" role="tablist" aria-label="Report timeframe">
              {TIMEFRAME_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={timeframe === tab.id}
                  className={timeframe === tab.id ? "on" : undefined}
                  onClick={() => setTimeframe(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <ExportMenu getData={datasets.organisations} label="Export" />
          </div>
        )}
      />

      <KpiCardGrid
        variant="spark"
        items={[
          {
            label: "Total Organisations",
            value: orgs.length.toLocaleString(),
            icon: <Building2 size={20} />,
            tone: "blue",
            trend: `${activeOrgs.length} active`,
            trendTone: activeOrgs.length > 0 ? "up" : "flat",
            spark: orgSpark.length >= 2 ? orgSpark : [0, orgs.length],
          },
          {
            label: "Active Organisations",
            value: activeOrgs.length.toLocaleString(),
            icon: <TrendingUp size={20} />,
            tone: "green",
            trend: orgs.length ? `${Math.round((activeOrgs.length / orgs.length) * 100)}%` : "0%",
            trendTone: activeOrgs.length > 0 ? "up" : "flat",
            spark: activeOrgs.length >= 2 ? activeOrgs.map((_, i) => i + 1) : [0, activeOrgs.length],
          },
          {
            label: "Seats in Use",
            value: usedSeats.toLocaleString(),
            icon: <Users size={20} />,
            tone: "purple",
            trend: `${utilisationPct}% used`,
            trendTone: utilisationPct > 0 ? "up" : "flat",
            spark: seatSpark.length >= 2 ? seatSpark : [0, usedSeats],
          },
          {
            label: "Support Cases",
            value: periodTickets.length.toLocaleString(),
            icon: <Headphones size={20} />,
            tone: "amber",
            trend: `${periodTickets.filter((t) => t.status !== "closed").length} open`,
            trendTone: periodTickets.filter((t) => t.status !== "closed").length > 0 ? "down" : "up",
            spark: ticketSpark,
          },
        ]}
      />

      <section className="aegis-reports-mid">
        <Panel
          title="Organisation Overview"
          icon={<Building2 size={15} />}
          extra={(
            <select
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)]"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as "plan" | "status" | "industry")}
              aria-label="Group organisations by"
            >
              <option value="plan">By Plan</option>
              <option value="status">By Status</option>
              <option value="industry">By Industry</option>
            </select>
          )}
        >
          {overviewParts.length === 0 ? (
            <div className="flex min-h-[12rem] items-center justify-center rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
              No organisations registered yet.
            </div>
          ) : (
            <Donut
              center={orgs.length.toLocaleString()}
              caption="Organisations"
              parts={overviewParts}
              legendFormat="count-pct"
            />
          )}
        </Panel>

        <Panel
          title="Seat Utilisation Trends"
          icon={<BarChart3 size={15} />}
          extra={<Link href="/app/platform/usage">View Usage →</Link>}
        >
          <AreaTrendChart
            data={utilisationSeries}
            seriesLabel="Seat Utilisation"
            targetLabel="Target"
            max={100}
            unit="%"
            emptyText="No active seat utilisation recorded yet. Once organisations add employees, utilisation trends will appear here."
          />
        </Panel>
      </section>

      <section className="aegis-reports-bot">
        <Panel title="Recent Reports" icon={<FileBarChart2 size={15} />}>
          <div className="space-y-2.5">
            {recentReports.map((rep, idx) => (
              <motion.div
                key={rep.id}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.045 }}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-2.5 transition hover:border-[var(--primary)]/35"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className={`aegis-act-ico ${rep.tone}`}>{rep.icon}</span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">{rep.title}</p>
                    <p className="truncate text-xs text-[var(--muted)]">{rep.meta}</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--primary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary)] hover:text-white"
                  onClick={() => exportAsCsv(datasets[rep.id]())}
                >
                  <Download size={12} /> Download
                </button>
              </motion.div>
            ))}
          </div>
        </Panel>

        <Panel
          title="Top Organisations"
          icon={<Trophy size={15} />}
          extra={<Link href="/app/platform/organisations">View All →</Link>}
        >
          {topOrgs.length === 0 ? (
            <div className="flex min-h-[11rem] items-center justify-center rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
              No organisations registered yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {topOrgs.map((row, idx) => (
                <Link
                  key={row.org.id}
                  href={`/app/platform/organisations?org=${row.org.id}`}
                  className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-[color-mix(in_oklab,var(--primary)_5%,transparent)]"
                >
                  <RankBadge rank={idx + 1} />
                  {row.org.logoUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={row.org.logoUrl} alt="" className="org-logo" />
                  ) : (
                    <Face name={row.org.name} mark="place" size={34} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">{row.org.name}</p>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {row.org.industry} · {row.org.usedSeats}/{row.org.seats} seats
                    </p>
                  </div>
                  <span className="aegis-pill green">{row.pct}%</span>
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Industry Breakdown" icon={<PieChartIcon size={15} />}>
          <PieChart
            parts={industryParts}
            emptyText="Register organisations to view industry distribution."
          />
        </Panel>
      </section>
    </div>
  );
}
