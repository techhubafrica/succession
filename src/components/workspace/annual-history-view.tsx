"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileBarChart2,
  GitBranch,
  History,
  ListChecks,
  Search,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import {
  AreaTrendChart,
  Bars,
  Face,
  KpiCardGrid,
  PageHead,
  Panel,
} from "@/components/workspace/console";
import { HistoricalReportsSection } from "@/components/workspace/historical-reports-importer";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useWorkspace } from "@/components/workspace/state";
import { exportAsCsv, type ExportDataset } from "@/lib/export";
import { fullName } from "@/lib/scope";
import {
  buildYearlyOrgSummary,
  type YearlyAuditCategory,
} from "@/lib/year-history";

function formatShortDate(iso?: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

function deltaLabel(delta: number, prevYear: number) {
  if (delta === 0) return `Same as ${prevYear}`;
  return `${delta > 0 ? "+" : ""}${delta} vs ${prevYear}`;
}

export function AnnualHistoryView() {
  const { data, user, orgName, currentYear, selectedYear, setSelectedYear, availableYears } = useWorkspace();
  const [activitySearch, setActivitySearch] = useState("");
  const [activityCategory, setActivityCategory] = useState<"all" | YearlyAuditCategory>("all");
  const [activityModule, setActivityModule] = useState("all");

  const summary = useMemo(
    () => buildYearlyOrgSummary(data, user, selectedYear, currentYear),
    [currentYear, data, selectedYear, user],
  );

  const distinctModules = useMemo(
    () => [...new Set(summary.auditEvents.map((e) => e.module))].sort(),
    [summary.auditEvents],
  );

  const filteredEvents = useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    return summary.auditEvents.filter((ev) => {
      if (activityCategory !== "all" && ev.category !== activityCategory) return false;
      if (activityModule !== "all" && ev.module !== activityModule) return false;
      if (q) {
        const hay = `${ev.actor} ${ev.action} ${ev.module} ${ev.summary} ${ev.entity}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activityCategory, activityModule, activitySearch, summary.auditEvents]);

  const yearIndex = typeof selectedYear === "number" ? availableYears.indexOf(selectedYear) : -1;
  const canStepOlder = typeof selectedYear === "number" && yearIndex >= 0 && yearIndex < availableYears.length - 1;
  const canStepNewer = typeof selectedYear === "number" && yearIndex > 0;

  const yearTag = selectedYear === "all" ? "all-years" : String(selectedYear);

  const datasets: Record<"executive" | "exits" | "hires" | "activity", () => ExportDataset> = {
    executive: () => ({
      filename: `${orgName}-annual-summary-${yearTag}`,
      sheetName: `Summary ${summary.label}`,
      headers: ["Metric", "Value", "Notes"],
      rows: [
        ["Organisation", orgName, `Reporting Year: ${summary.label}`],
        ["Total Recorded Activities", summary.totalActivities, summary.comparison ? deltaLabel(summary.comparison.totalActivitiesDelta, summary.comparison.previousYear) : "All years combined"],
        ["Workforce Headcount (In Scope)", summary.headcountInScope, "Active staff on or before selected year"],
        ["Employees Hired", summary.hiredInYear.length, summary.comparison ? deltaLabel(summary.comparison.hiresDelta, summary.comparison.previousYear) : ""],
        ["Employees Removed / Exited", summary.exitsInYear.length, summary.comparison ? deltaLabel(summary.comparison.exitsDelta, summary.comparison.previousYear) : ""],
        ["Leave Requests", summary.leaveRequests.length, `${summary.approvedLeaveCount} approved (${summary.totalLeaveDays} days)`],
        ["Assessments Completed", summary.assessments.length, summary.averageAssessmentScore !== null ? `Avg score: ${summary.averageAssessmentScore}` : "No scores"],
        ["Appraisals", summary.appraisals.length, `${summary.finalizedAppraisals} finalized`],
        ["Training Programmes", summary.courses.length, `${summary.totalEnrolments} total enrolments`],
        ["Assigned Tasks", summary.tasks.length, `${summary.completedTasks} completed`],
        ["Succession Cycles", summary.cycles.length, `${summary.readinessDecisions.length} readiness decisions`],
        ["Audit Log Events", summary.auditEvents.length, "Full organisation audit trail"],
      ],
    }),
    exits: () => ({
      filename: `${orgName}-employee-exits-${yearTag}`,
      sheetName: `Exits ${summary.label}`,
      headers: ["Staff ID", "Employee Name", "Email", "Title", "Department / Unit", "Role", "Hired On", "Removed On", "Removed By", "Reason"],
      rows: summary.exitsInYear.map((ex) => [
        ex.staffId,
        ex.name,
        ex.email,
        ex.title,
        ex.unitName,
        ex.role,
        ex.hiredOn ?? "—",
        ex.removedAt.slice(0, 10),
        ex.removedBy,
        ex.reason ?? "Removed from organisation",
      ]),
    }),
    hires: () => ({
      filename: `${orgName}-employee-hires-${yearTag}`,
      sheetName: `Hires ${summary.label}`,
      headers: ["Staff ID", "Employee Name", "Email", "Title", "Department / Unit", "Role", "Hired On", "Current Status"],
      rows: summary.hiredInYear.map((p) => [
        p.staffId,
        fullName(p),
        p.email,
        p.title,
        data.units.find((u) => u.id === p.unitId)?.name ?? "Organisation",
        p.role,
        p.hiredOn,
        p.status,
      ]),
    }),
    activity: () => ({
      filename: `${orgName}-activity-log-${yearTag}`,
      sheetName: `Activities ${summary.label}`,
      headers: ["Date & Time", "Actor", "Category", "Module", "Action", "Summary", "Entity"],
      rows: filteredEvents.map((ev) => [
        ev.at,
        ev.actor,
        ev.category,
        ev.module,
        ev.action,
        ev.summary,
        ev.entity,
      ]),
    }),
  };

  const monthlyChartData = useMemo(
    () =>
      summary.monthly.map((m) => ({
        label: m.label,
        value: m.total,
      })),
    [summary.monthly],
  );

  const moduleBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of summary.auditEvents) {
      counts.set(ev.module, (counts.get(ev.module) ?? 0) + 1);
    }
    const palette = ["#2563EB", "#22C55E", "#F59E0B", "#8B5CF6", "#EC4899", "#0EA5E9", "#EF4444"];
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([label, value], idx) => ({
        label,
        value,
        color: palette[idx % palette.length],
      }));
  }, [summary.auditEvents]);

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<History size={24} />}
        title={`Annual Activity & History Report (${summary.label})`}
        subtitle={`Switch between ${currentYear} and previous years to review employee removals, hiring, leave, assessments, training, and full organisational activity.`}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1">
              <button
                type="button"
                className="icon-btn !h-7 !w-7"
                disabled={!canStepOlder}
                aria-label="Previous year"
                title="Previous year"
                onClick={() => canStepOlder && setSelectedYear(availableYears[yearIndex + 1])}
              >
                <ChevronLeft size={14} />
              </button>
              <select
                aria-label="Annual report year"
                className="cursor-pointer bg-transparent px-2 text-xs font-bold text-[var(--ink)] outline-none"
                value={String(selectedYear)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedYear(val === "all" ? "all" : Number(val));
                }}
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={String(yr)} className="bg-[var(--surface)] text-[var(--ink)]">
                    {yr === currentYear ? `${yr} (Current Year)` : String(yr)}
                  </option>
                ))}
                <option value="all" className="bg-[var(--surface)] text-[var(--ink)]">
                  All Years Combined
                </option>
              </select>
              <button
                type="button"
                className="icon-btn !h-7 !w-7"
                disabled={!canStepNewer}
                aria-label="Next year"
                title="Next year"
                onClick={() => canStepNewer && setSelectedYear(availableYears[yearIndex - 1])}
              >
                <ChevronRight size={14} />
              </button>
            </div>
            <ExportMenu getData={datasets.executive} label="Export Summary" />
          </div>
        )}
      />

      {/* Quick Year Switcher Pills */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Switch organisation year">
        {availableYears.map((yr) => {
          const active = selectedYear === yr;
          return (
            <button
              key={yr}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedYear(yr)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-[var(--primary)] bg-[var(--primary)] text-white shadow-sm"
                  : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--primary)]/50"
              }`}
            >
              <CalendarDays size={13} />
              {yr}
              {yr === currentYear && (
                <span className={`rounded-md px-1.5 py-0.5 text-[0.65rem] ${active ? "bg-white/20 text-white" : "bg-[var(--primary)]/12 text-[var(--primary)]"}`}>
                  Current
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={selectedYear === "all"}
          onClick={() => setSelectedYear("all")}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
            selectedYear === "all"
              ? "border-[var(--primary)] bg-[var(--primary)] text-white shadow-sm"
              : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--primary)]/50"
          }`}
        >
          All Years
        </button>
      </div>

      <KpiCardGrid
        variant="spark"
        items={[
          {
            label: `Total Activities (${summary.label})`,
            value: summary.totalActivities.toLocaleString(),
            icon: <Activity size={20} />,
            tone: "blue",
            trend: summary.comparison ? deltaLabel(summary.comparison.totalActivitiesDelta, summary.comparison.previousYear) : `${summary.auditEvents.length} audit logs`,
            trendTone: summary.comparison && summary.comparison.totalActivitiesDelta < 0 ? "flat" : "up",
            spark: summary.monthly.map((m) => m.total),
          },
          {
            label: `Employees Removed / Exited`,
            value: summary.exitsInYear.length.toLocaleString(),
            icon: <UserMinus size={20} />,
            tone: "amber",
            trend: summary.comparison ? deltaLabel(summary.comparison.exitsDelta, summary.comparison.previousYear) : "Tracked exits",
            trendTone: summary.exitsInYear.length > 0 ? "down" : "flat",
            spark: summary.monthly.map((m) => m.exits),
          },
          {
            label: `Employees Hired`,
            value: summary.hiredInYear.length.toLocaleString(),
            icon: <UserPlus size={20} />,
            tone: "green",
            trend: summary.comparison ? deltaLabel(summary.comparison.hiresDelta, summary.comparison.previousYear) : `${summary.headcountInScope} in scope`,
            trendTone: summary.hiredInYear.length > 0 ? "up" : "flat",
            spark: summary.monthly.map((m) => m.hires),
          },
          {
            label: `Leave & Assessments`,
            value: `${summary.leaveRequests.length} / ${summary.assessments.length}`,
            icon: <ClipboardCheck size={20} />,
            tone: "purple",
            trend: `${summary.totalLeaveDays} leave days · ${summary.courses.length} trainings`,
            trendTone: "flat",
            spark: summary.monthly.map((m) => m.leave + m.assessments + m.training),
          },
        ]}
      />

      {/* Employee Removals & Exits Panel */}
      <Panel
        title={`Employee Removals & Exits (${summary.label})`}
        icon={<UserMinus size={15} />}
        extra={(
          <div className="flex items-center gap-2">
            <span className={`aegis-pill ${summary.exitsInYear.length > 0 ? "amber" : "green"}`}>
              {summary.exitsInYear.length} {summary.exitsInYear.length === 1 ? "removal" : "removals"}
            </span>
            <ExportMenu getData={datasets.exits} label="Export Exits" />
          </div>
        )}
      >
        {summary.exitsInYear.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line)] px-5 py-8 text-center text-sm text-[var(--muted)]">
            No employees were removed or dismissed in <strong>{summary.label}</strong>.
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Position &amp; Department</th>
                  <th>Date Removed</th>
                  <th>Removed By</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {summary.exitsInYear.map((ex) => (
                  <tr key={ex.id}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <Face name={ex.name} size={30} />
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--ink)]">{ex.name}</p>
                          <p className="text-xs text-[var(--muted)]">{ex.email}{ex.staffId && ex.staffId !== "—" ? ` · ${ex.staffId}` : ""}</p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <p className="font-medium text-[var(--ink)]">{ex.title}</p>
                      <p className="text-xs text-[var(--muted)]">{ex.unitName}</p>
                    </td>
                    <td className="whitespace-nowrap text-xs font-semibold text-[var(--ink)]">
                      {formatShortDate(ex.removedAt)}
                    </td>
                    <td className="text-xs text-[var(--muted)]">{ex.removedBy}</td>
                    <td>
                      <span className="inline-flex rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                        {ex.reason || "Removed from organisation"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Monthly Trend + Activity By Module */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title={`Monthly Activity Distribution (${summary.label})`}
          icon={<FileBarChart2 size={15} />}
          extra={<span className="text-xs text-[var(--muted)]">Jan – Dec</span>}
        >
          <AreaTrendChart
            data={monthlyChartData}
            seriesLabel="Monthly Activities"
            emptyText={`No recorded activities in ${summary.label}.`}
          />
        </Panel>

        <Panel
          title={`Activities by Operational Area (${summary.label})`}
          icon={<Activity size={15} />}
          extra={<span className="text-xs text-[var(--muted)]">{summary.auditEvents.length} events</span>}
        >
          {moduleBreakdown.length > 0 ? (
            <Bars rows={moduleBreakdown} />
          ) : (
            <div className="flex min-h-[12rem] items-center justify-center rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
              No audit log events recorded for {summary.label}.
            </div>
          )}
        </Panel>
      </div>

      {/* Operational Module Snapshot Cards + Quick Downloads */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title={`Hires in ${summary.label}`}
          icon={<UserPlus size={15} />}
          extra={(
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
              onClick={() => exportAsCsv(datasets.hires())}
            >
              <Download size={12} /> CSV
            </button>
          )}
        >
          {summary.hiredInYear.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">No employees hired in {summary.label}.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {summary.hiredInYear.slice(0, 6).map((p) => (
                <li key={p.id} className="row-link">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Face name={fullName(p)} src={p.avatarDataUrl} sex={p.sex} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-[var(--ink)]">{fullName(p)}</span>
                      <span className="block truncate text-xs text-[var(--muted)]">{p.title}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-[var(--muted)]">{formatShortDate(p.hiredOn)}</span>
                </li>
              ))}
              {summary.hiredInYear.length > 6 && (
                <li className="text-xs text-[var(--muted)]">+{summary.hiredInYear.length - 6} more hired in {summary.label}</li>
              )}
            </ul>
          )}
        </Panel>

        <Panel title={`Operations Summary (${summary.label})`} icon={<ListChecks size={15} />}>
          <div className="grid grid-cols-2 gap-2.5 text-sm">
            <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-3">
              <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]"><CalendarDays size={13} /> Leave Taken</p>
              <p className="mt-1 text-lg font-bold text-[var(--ink)]">{summary.approvedLeaveCount}</p>
              <p className="text-[0.7rem] text-[var(--muted)]">{summary.totalLeaveDays} total days</p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-3">
              <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]"><BookOpen size={13} /> Training</p>
              <p className="mt-1 text-lg font-bold text-[var(--ink)]">{summary.courses.length}</p>
              <p className="text-[0.7rem] text-[var(--muted)]">{summary.totalEnrolments} enrolments</p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-3">
              <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]"><ClipboardCheck size={13} /> Assessments</p>
              <p className="mt-1 text-lg font-bold text-[var(--ink)]">{summary.assessments.length}</p>
              <p className="text-[0.7rem] text-[var(--muted)]">{summary.finalizedAppraisals} appraisals closed</p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-3">
              <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]"><GitBranch size={13} /> Succession</p>
              <p className="mt-1 text-lg font-bold text-[var(--ink)]">{summary.cycles.length}</p>
              <p className="text-[0.7rem] text-[var(--muted)]">{summary.readinessDecisions.length} readiness logs</p>
            </div>
          </div>
        </Panel>

        <Panel title={`Download ${summary.label} Reports`} icon={<Download size={15} />}>
          <div className="space-y-2">
            {[
              { id: "executive" as const, title: "Annual Executive Summary", meta: `Full ${summary.label} KPIs & activity rollup`, icon: <FileBarChart2 size={15} /> },
              { id: "exits" as const, title: "Employee Removals & Exits", meta: `${summary.exitsInYear.length} exit records with reasons`, icon: <UserMinus size={15} /> },
              { id: "hires" as const, title: "Annual Hiring Register", meta: `${summary.hiredInYear.length} staff hired in ${summary.label}`, icon: <Users size={15} /> },
              { id: "activity" as const, title: "Full Activity & Audit Trail", meta: `${filteredEvents.length} logged actions`, icon: <Activity size={15} /> },
            ].map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--ink)]">{item.title}</p>
                  <p className="truncate text-[0.7rem] text-[var(--muted)]">{item.meta}</p>
                </div>
                <ExportMenu getData={datasets[item.id]} label="Export" />
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Complete Searchable Activity Timeline for Selected Year */}
      <Panel
        title={`Complete Organisation Activity Log (${summary.label})`}
        icon={<Activity size={15} />}
        extra={<ExportMenu getData={datasets.activity} label="Export Log" />}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="search"
              className="field !pl-9 !py-2 text-xs"
              placeholder={`Search activities in ${summary.label} (e.g. removed, training, leave, role)…`}
              value={activitySearch}
              onChange={(e) => setActivitySearch(e.target.value)}
            />
          </div>
          <select
            className="field !w-auto !py-2 text-xs"
            value={activityCategory}
            onChange={(e) => setActivityCategory(e.target.value as "all" | YearlyAuditCategory)}
            aria-label="Filter by action category"
          >
            <option value="all">All Categories</option>
            <option value="Removed">Removed / Deleted</option>
            <option value="Created">Created / Added</option>
            <option value="Updated">Updated / Approved</option>
            <option value="Security">Security</option>
            <option value="System">System</option>
          </select>
          <select
            className="field !w-auto !py-2 text-xs"
            value={activityModule}
            onChange={(e) => setActivityModule(e.target.value)}
            aria-label="Filter by module"
          >
            <option value="all">All Modules</option>
            {distinctModules.map((mod) => (
              <option key={mod} value={mod}>{mod}</option>
            ))}
          </select>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line)] px-5 py-8 text-center text-sm text-[var(--muted)]">
            No matching activities recorded in <strong>{summary.label}</strong>.
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Actor</th>
                  <th>Category</th>
                  <th>Module</th>
                  <th>Activity Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredEvents.slice(0, 100).map((ev) => (
                  <tr key={ev.id}>
                    <td className="whitespace-nowrap text-xs font-medium text-[var(--muted)]">
                      {formatShortDate(ev.at)}
                    </td>
                    <td className="whitespace-nowrap text-xs font-semibold text-[var(--ink)]">{ev.actor}</td>
                    <td>
                      <span
                        className={`aegis-pill ${
                          ev.category === "Removed"
                            ? "red"
                            : ev.category === "Created"
                              ? "green"
                              : ev.category === "Security"
                                ? "amber"
                                : "blue"
                        }`}
                      >
                        {ev.category}
                      </span>
                    </td>
                    <td className="text-xs font-medium text-[var(--muted)]">{ev.module}</td>
                    <td className="text-xs text-[var(--ink)]">{ev.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredEvents.length > 100 && (
              <p className="mt-2 text-xs text-[var(--muted)]">
                Showing latest 100 of {filteredEvents.length} activities in {summary.label}. Use Export Log to download all rows.
              </p>
            )}
          </div>
        )}
      </Panel>

      <HistoricalReportsSection selectedYear={selectedYear} />
    </div>
  );
}

