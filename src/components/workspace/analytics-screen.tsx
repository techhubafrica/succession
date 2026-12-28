"use client";

import { Activity, AlertTriangle, BarChart3, Building2, PieChart, Target, Trophy } from "lucide-react";
import { branchLines, credentialFlags, establishment, measureMix, personScores, reviewStages, spans, waitingLeave } from "@/lib/briefing";
import { visiblePulses } from "@/lib/cascade";
import { formatScore, rag } from "@/lib/performance-engine";
import { activePeopleInScope, fullName, todayIso } from "@/lib/scope";
import { hasReadyNow } from "@/lib/succession-engine";
import { Metrics } from "@/components/workspace/command";
import { Bars, Donut, Face, PageHead, Panel, ProgressBar, SparkRing } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useWorkspace } from "@/components/workspace/state";

const STAGE: Record<string, string> = {
  self: "Self",
  supervisor: "Supervisor",
  reviewer: "Reviewer",
  hr: "HR",
  executive: "Executive",
  finalized: "Closed",
};

export function AnalyticsScreen() {
  const { data, user, orgName } = useWorkspace();
  const people = activePeopleInScope(data, user);
  const lines = branchLines(data, user);
  const posts = establishment(lines);
  const mix = measureMix(data, people);
  const today = todayIso();
  const flags = credentialFlags(people, today);
  const seen = new Set(visiblePulses(data, user).map((pulse) => pulse.id));
  const chairs = data.roles.filter((role) => role.impact >= 3 && seen.has(role.unitId));
  const ready = chairs.filter(hasReadyNow).length;
  const reviews = reviewStages(data, people);
  const bench = spans(people);
  const scores = personScores(data, people);
  const queue = waitingLeave(data, people, today);
  const onTarget = mix.green;
  const probation = people.filter((person) => person.status === "probation");
  const targetPct = mix.total ? Math.round((onTarget / mix.total) * 100) : 0;

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<BarChart3 size={22} />}
        title="Workforce & Performance Analytics"
        subtitle={`Quarter intelligence as of ${today}. Establishment fill, KPI achievement, readiness coverage, and compliance flags.`}
        actions={(
          <ExportMenu
            getData={() => ({
              filename: `${orgName}-workforce-analytics`,
              sheetName: "Establishment Analytics",
              headers: ["Unit", "Filled", "Target", "Fill %", "Open Leave", "Performance Score", "Ready Now", "Strategic Roles"],
              rows: lines.length
                ? lines.map((line) => [line.name, line.people, line.target, `${line.fill}%`, line.openLeave, formatScore(line.score), line.readyNow, line.chairs])
                : scores.map((s) => [fullName(s.person), 1, 1, "100%", 0, formatScore(s.score), 0, 0]),
            })}
          />
        )}
      />

      <Metrics items={[
        { tone: "ink", label: "Posts filled", value: posts.target ? `${posts.people} of ${posts.target}` : String(people.length), note: posts.target ? `${posts.fill}% of the published target` : "No published target in this view" },
        { tone: "teal", label: "Measures on target", value: mix.total ? `${onTarget} of ${mix.total}` : "—", note: mix.total ? `${mix.amber} close, ${mix.red} behind` : "No KPIs in this view" },
        { tone: "rose", label: "Ready now", value: chairs.length ? `${ready} of ${chairs.length}` : "—", note: chairs.length ? "Strategic roles with an immediate successor" : "No strategic role in this view" },
        { tone: "amber", label: "Credentials to act on", value: String(flags.length), note: "Expired, missing, or due within 90 days" },
      ]} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="KPI Target Attainment Mix" icon={<PieChart size={15} />} extra={<span className="text-xs text-[var(--muted)]">{mix.total} active KPIs</span>}>
          <Donut
            center={`${targetPct}%`}
            caption="On Target"
            legendFormat="count-pct"
            parts={[
              { name: "On Target", value: mix.green, color: "#16A34A" },
              { name: "Close", value: mix.amber, color: "#F59E0B" },
              { name: "Behind", value: mix.red, color: "#EF4444" },
            ]}
          />
        </Panel>
        <Panel title="Appraisal Pipeline by Stage" icon={<BarChart3 size={15} />} extra={<span className="text-xs text-[var(--muted)]">{reviews.graded}/{reviews.total} graded</span>}>
          <Bars
            rows={reviews.stages.map((stage, i) => ({
              label: STAGE[stage.stage] ?? stage.stage,
              value: stage.count,
              color: ["#94A3B8", "#3B82F6", "#6366F1", "#F59E0B", "#8B5CF6", "#16A34A"][i % 6],
            }))}
          />
        </Panel>
      </div>

      <Panel title="Establishment to be completed by branch, department etc.." icon={<Building2 size={15} />} extra={<span className="pill ok">{posts.fill}% overall</span>}>
        {lines.length > 0 ? (
          <div className="overflow-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Unit</th>
                  <th>Filled / Target</th>
                  <th>Fill Rate</th>
                  <th>Open Leave</th>
                  <th>Performance Index</th>
                  <th>Ready Now</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.id}>
                    <td className="font-semibold">{line.name}</td>
                    <td>{line.people} / {line.target}</td>
                    <td style={{ minWidth: 140 }}>
                      <div className="flex items-center gap-2">
                        <ProgressBar value={line.fill} color={line.fill >= 80 ? "#16A34A" : line.fill >= 50 ? "#2563EB" : "#F59E0B"} />
                        <span className="text-xs font-semibold">{line.fill}%</span>
                      </div>
                    </td>
                    <td><span className={`pill ${line.openLeave ? "wait" : "muted"}`}>{line.openLeave}</span></td>
                    <td className="font-semibold">{formatScore(line.score)}</td>
                    <td>{line.chairs ? <span className={`pill ${line.readyNow === line.chairs ? "ok" : "wait"}`}>{line.readyNow} / {line.chairs}</span> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-[var(--muted)]">This account does not see a whole branch, so there is no establishment to compare.</p>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Individual KPI Measures" icon={<Target size={15} />} extra={<span className="text-xs text-[var(--muted)]">Target &ge; 95%</span>}>
          <ul className="space-y-2 text-sm">
            {mix.kpis.map((kpi) => {
              const owner = people.find((person) => person.id === kpi.personId);
              const mark = rag(kpi);
              return (
                <li key={kpi.id} className="row-link">
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Face name={fullName(owner)} src={owner?.avatarDataUrl} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{kpi.name}</span>
                      <span className="block text-xs text-[var(--muted)]">{fullName(owner)} · {kpi.period} · {kpi.actual} / {kpi.target} {kpi.unit}</span>
                    </span>
                  </span>
                  <span className={`pill ${mark === "green" ? "ok" : mark === "amber" ? "wait" : "bad"} capitalize`}>{mark}</span>
                </li>
              );
            })}
            {mix.kpis.length === 0 && <li className="text-[var(--muted)]">No measures are recorded for the people in view.</li>}
          </ul>
        </Panel>
        <Panel title="Credentials & Probation Watch" icon={<AlertTriangle size={15} />} extra={<span className={`pill ${flags.length ? "bad" : "ok"}`}>{flags.length + probation.length} items</span>}>
          <ul className="space-y-2 text-sm">
            {flags.map((flag) => (
              <li key={flag.person.id + flag.label} className="row-link">
                <span className="inline-flex items-center gap-2.5">
                  <Face name={fullName(flag.person)} src={flag.person.avatarDataUrl} size={28} />
                  <span><b>{fullName(flag.person)}</b> · {flag.label}</span>
                </span>
                <span className={`pill ${flag.state === "expired" || flag.state === "missing" ? "bad" : "wait"} capitalize`}>{flag.state}</span>
              </li>
            ))}
            {probation.map((person) => (
              <li key={person.id} className="row-link">
                <span className="inline-flex items-center gap-2.5">
                  <Face name={fullName(person)} src={person.avatarDataUrl} size={28} />
                  <span><b>{fullName(person)}</b> · probation{person.probationEnds ? ` until ${person.probationEnds}` : ""}</span>
                </span>
                <span className="pill wait">Probation</span>
              </li>
            ))}
            {flags.length === 0 && probation.length === 0 && <li className="text-[var(--muted)]">Nothing is expired, missing, or due in the next 90 days.</li>}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Individual Performance Leaderboard" icon={<Trophy size={15} />}>
          {scores.length > 0 ? (
            <div className="space-y-2.5">
              {scores.map((row) => {
                const scoreVal = row.score ?? 0;
                return (
                <div key={row.person.id} className="row-link text-sm">
                  <span className="inline-flex items-center gap-2.5">
                    <Face name={fullName(row.person)} src={row.person.avatarDataUrl} size={30} />
                    <span><b className="block">{fullName(row.person)}</b><small className="text-xs text-[var(--muted)]">{row.person.title}</small></span>
                  </span>
                  <SparkRing value={Math.round((scoreVal / 5) * 100)} size={42} color={scoreVal >= 4 ? "#16A34A" : scoreVal >= 3 ? "#2563EB" : "#F59E0B"} />
                </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-[var(--muted)]">No individual scores in view yet.</p>
          )}
        </Panel>
        <Panel title="Span of Control" icon={<Activity size={15} />} extra={<span className="text-xs text-[var(--muted)]">Direct reports</span>}>
          <ul className="space-y-2 text-sm">
            {bench.map((row) => (
              <li key={row.person.id} className="row-link">
                <span className="inline-flex items-center gap-2.5">
                  <Face name={fullName(row.person)} src={row.person.avatarDataUrl} size={30} />
                  <span><b className="block">{fullName(row.person)}</b><span className="block text-xs text-[var(--muted)]">{row.person.title}</span></span>
                </span>
                <span className="pill ok">{row.reports} report{row.reports === 1 ? "" : "s"}</span>
              </li>
            ))}
            {bench.length === 0 && <li className="text-[var(--muted)]">Nobody in view has a direct report.</li>}
          </ul>
        </Panel>
      </div>

      <Panel title="Leave Requests Waiting on Approval" icon={<Activity size={15} />} extra={<span className={`pill ${queue.length ? "wait" : "ok"}`}>{queue.length} open</span>}>
        <ul className="space-y-2 text-sm">
          {queue.map(({ request, waited }) => {
            const owner = people.find((person) => person.id === request.personId);
            const step = request.steps.find((item) => !item.decision);
            const holder = data.people.find((person) => person.id === step?.assigneeId);
            return (
              <li key={request.id} className="row-link">
                <span className="inline-flex items-center gap-2.5">
                  <Face name={fullName(owner)} src={owner?.avatarDataUrl} size={28} />
                  <span><b>{fullName(owner)}</b> · {request.typeKey} · {request.days}d from {request.start}</span>
                </span>
                <span className="pill wait">{holder ? `With ${fullName(holder)}` : request.status}{waited !== null ? ` · ${waited}d` : ""}</span>
              </li>
            );
          })}
          {queue.length === 0 && <li className="text-[var(--muted)]">Nothing is waiting on a decision.</li>}
        </ul>
      </Panel>
    </div>
  );
}
