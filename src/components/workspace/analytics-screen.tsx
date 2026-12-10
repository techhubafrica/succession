"use client";

import { branchLines, credentialFlags, establishment, measureMix, personScores, reviewStages, spans, waitingLeave } from "@/lib/briefing";
import { visiblePulses } from "@/lib/cascade";
import { formatScore, rag } from "@/lib/performance-engine";
import { fullName, peopleInScope, TODAY } from "@/lib/scope";
import { hasReadyNow } from "@/lib/succession-engine";
import { Metrics } from "@/components/workspace/command";
import { useWorkspace } from "@/components/workspace/state";

const STAGE: Record<string, string> = {
  self: "With the employee",
  supervisor: "With the supervisor",
  reviewer: "With the reviewer",
  hr: "With HR",
  executive: "With the executive",
  finalized: "Closed",
};

export function AnalyticsScreen() {
  const { data, user } = useWorkspace();
  const people = peopleInScope(data, user);
  const lines = branchLines(data, user);
  const posts = establishment(lines);
  const mix = measureMix(data, people);
  const flags = credentialFlags(people);
  const seen = new Set(visiblePulses(data, user).map((pulse) => pulse.id));
  const chairs = data.roles.filter((role) => role.impact >= 3 && seen.has(role.unitId));
  const ready = chairs.filter(hasReadyNow).length;
  const reviews = reviewStages(data, people);
  const bench = spans(people);
  const scores = personScores(data, people);
  const queue = waitingLeave(data, people);
  const onTarget = mix.green;
  const probation = people.filter((person) => person.status === "probation");

  return (
    <div className="console-page studio-page">
      <header className="room-hero">
        <p className="kicker">Analytics · {TODAY}</p>
        <h1 className="display mt-2 text-3xl">What the records support this quarter.</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Headcount is compared with the establishment published on each branch. A performance index of 5.00 means every weighted target is met. A chair counts as covered only when someone is ready now.
        </p>
      </header>
      <Metrics items={[
        { tone: "ink", label: "Posts filled", value: posts.target ? `${posts.people} of ${posts.target}` : String(people.length), note: posts.target ? `${posts.fill}% of the published target` : "No published target in this view" },
        { tone: "teal", label: "Measures on target", value: mix.total ? `${onTarget} of ${mix.total}` : "—", note: mix.total ? `${mix.amber} close, ${mix.red} behind` : "No KPIs in this view" },
        { tone: "rose", label: "Ready now", value: chairs.length ? `${ready} of ${chairs.length}` : "—", note: chairs.length ? "Critical chairs in this tree with a name for tomorrow" : "No critical chair in this view" },
        { tone: "amber", label: "Credentials to act on", value: String(flags.length), note: "Expired, missing, or due within 90 days" },
      ]} />

      <section className="glass p-4">
        <h2 className="font-semibold">Against the published establishment</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">A branch target already includes its departments. A narrower login is compared with the target on the unit it can see.</p>
        {lines.length > 0 ? (
          <table className="stat-table">
            <thead>
              <tr>
                <th>Unit</th>
                <th>Filled</th>
                <th>Target</th>
                <th>Fill</th>
                <th>Open leave</th>
                <th>Index</th>
                <th>Ready now</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td>{line.name}</td>
                  <td>{line.people}</td>
                  <td>{line.target}</td>
                  <td>
                    <span>{line.fill}%<span className="fill-track" aria-hidden="true"><i style={{ width: `${Math.min(line.fill, 100)}%` }} /></span></span>
                  </td>
                  <td>{line.openLeave}</td>
                  <td>{formatScore(line.score)}</td>
                  <td>{line.chairs ? `${line.readyNow} of ${line.chairs}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted)]">This account does not see a whole branch, so there is no establishment to compare.</p>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass p-4">
          <h2 className="font-semibold">Each measure, not an average</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">On target means 95% of the goal or better. A lower-is-better measure is on target when the actual is at or under the goal.</p>
          <ul className="mt-3 space-y-2 text-sm">
            {mix.kpis.map((kpi) => {
              const owner = people.find((person) => person.id === kpi.personId);
              const mark = rag(kpi);
              return (
                <li key={kpi.id} className="row-link">
                  <span>{kpi.name}<span className="mt-0.5 block text-xs text-[var(--muted)]">{fullName(owner)} · {kpi.period} · {kpi.actual} / {kpi.target} {kpi.unit}</span></span>
                  <span className={`rag-${mark}`}>{mark}</span>
                </li>
              );
            })}
            {mix.kpis.length === 0 && <li className="text-[var(--muted)]">No measures are recorded for the people in view.</li>}
          </ul>
        </section>
        <section className="glass p-4">
          <h2 className="font-semibold">Credentials and probation</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{probation.length} {probation.length === 1 ? "person is" : "people are"} still on probation.</p>
          <ul className="mt-3 space-y-2 text-sm">
            {flags.map((flag) => (
              <li key={flag.person.id + flag.label} className="row-link">
                <span>{fullName(flag.person)} · {flag.label}</span>
                <span className={flag.state === "expired" || flag.state === "missing" ? "rag-red" : "rag-amber"}>{flag.state}</span>
              </li>
            ))}
            {probation.map((person) => (
              <li key={person.id} className="row-link">
                <span>{fullName(person)} · probation{person.probationEnds ? ` until ${person.probationEnds}` : ""}</span>
                <span className="rag-amber">probation</span>
              </li>
            ))}
            {flags.length === 0 && probation.length === 0 && <li className="text-[var(--muted)]">Nothing is expired, missing, or due in the next 90 days.</li>}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass p-4">
          <h2 className="font-semibold">Reviews still moving</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{reviews.graded} {reviews.graded === 1 ? "grade" : "grades"} issued, out of {reviews.total} {reviews.total === 1 ? "review" : "reviews"}. The rest are still with a person.</p>
          <ul className="mt-3 space-y-2 text-sm">
            {reviews.stages.filter((stage) => stage.count > 0).map((stage) => (
              <li key={stage.stage} className="row-link">
                <span>{STAGE[stage.stage] ?? stage.stage}</span>
                <strong>{stage.count}</strong>
              </li>
            ))}
            {reviews.total === 0 && <li className="text-[var(--muted)]">No review is open for the people in view.</li>}
          </ul>
          {scores.length > 0 && (
            <p className="mt-3 text-sm text-[var(--muted)]">
              People with an index: {scores.map((row) => `${fullName(row.person)} ${formatScore(row.score)}`).join("; ")}.
            </p>
          )}
        </section>
        <section className="glass p-4">
          <h2 className="font-semibold">Span of control</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Direct reports only, inside the people this account can see.</p>
          <ul className="mt-3 space-y-2 text-sm">
            {bench.map((row) => (
              <li key={row.person.id} className="row-link">
                <span>{fullName(row.person)}<span className="mt-0.5 block text-xs text-[var(--muted)]">{row.person.title}</span></span>
                <strong>{row.reports}</strong>
              </li>
            ))}
            {bench.length === 0 && <li className="text-[var(--muted)]">Nobody in view has a direct report.</li>}
          </ul>
        </section>
      </div>

      <section className="glass p-4">
        <h2 className="font-semibold">Leave still with someone</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {queue.map(({ request, waited }) => {
            const owner = people.find((person) => person.id === request.personId);
            const step = request.steps.find((item) => !item.decision);
            const holder = data.people.find((person) => person.id === step?.assigneeId);
            return (
              <li key={request.id} className="row-link">
                <span>{fullName(owner)} · {request.typeKey} · {request.days} {request.days === 1 ? "day" : "days"} from {request.start}</span>
                <span className="text-[var(--muted)]">{holder ? fullName(holder) : request.status}{waited !== null ? ` · ${waited}d waiting` : ""}</span>
              </li>
            );
          })}
          {queue.length === 0 && <li className="text-[var(--muted)]">Nothing is waiting on a decision.</li>}
        </ul>
      </section>
    </div>
  );
}
