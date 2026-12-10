"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowUpRight, CalendarDays, ShieldAlert, Sparkles, Users } from "lucide-react";
import { branchLines } from "@/lib/briefing";
import { rolesInScope, visiblePulses } from "@/lib/cascade";
import { Trend } from "@/components/workspace/command";
import { closingBalance } from "@/lib/leave-engine";
import { formatScore, gradeFromScore, weightedScore, rag } from "@/lib/performance-engine";
import { Bars, Donut, Face, ORG_COVER, PageHead, Panel, StatTiles, ago } from "@/components/workspace/console";
import { can } from "@/lib/permissions";
import { fullName, monitoredPeople, peopleInScope, TODAY } from "@/lib/scope";
import { successionHealth } from "@/lib/succession-engine";
import { useWorkspace } from "@/components/workspace/state";

export function Dashboard() {
  const { data, user, t, pack, copy } = useWorkspace();
  const people = peopleInScope(data, user);
  const me = data.people.find((person) => person.id === user.personId);
  const openLeave = data.requests.filter((request) => people.some((person) => person.id === request.personId) && ["in_review", "submitted", "in_progress"].includes(request.status));
  const health = successionHealth(rolesInScope(data, user));
  const pulses = visiblePulses(data, user);
  const ladder = pulses.filter((pulse) => ["organisation", "country", "region", "branch", "department", "team"].includes(pulse.kind));
  const focus = ladder[0];
  const thin = ladder.filter((pulse) => pulse.gaps > 0 && !ladder.some((other) => other.parentId === pulse.id && other.gaps > 0));
  const gaps = health.failures;
  const kpis = data.kpis.filter((kpi) => people.some((person) => person.id === kpi.personId));
  const score = kpis.length ? weightedScore(kpis) : 0;
  const balances = me ? data.leaveTypes.slice(0, 3).map((type) => {
    const row = data.balances.find((balance) => balance.personId === me.id && balance.typeKey === type.key && balance.year === 2026);
    return [type.name, closingBalance({ type, hiredOn: me.hiredOn, year: 2026, asOf: TODAY, opening: row?.opening ?? 0, carried: row?.carried ?? 0, used: row?.used ?? 0, encashed: row?.encashed ?? 0 })];
  }) : [];
  const actions = [
    can(user.role, "leave.request") || can(user.role, "audit.view") ? { href: "/app/leave", label: `Request ${t("leave").toLowerCase()}`, icon: CalendarDays } : null,
    can(user.role, "people.view") ? { href: "/app/people", label: t("employees"), icon: Users } : null,
    { href: "/app/succession", label: t("successor"), icon: ShieldAlert },
    can(user.role, "ai.review") ? { href: "/app/inbox", label: "AutoPilot inbox", icon: Sparkles } : null,
  ].filter((item): item is { href: string; label: string; icon: typeof Users } => Boolean(item));

  const staffing = branchLines(data, user).map((line) => ({ name: line.name.replace(" Branch", ""), value: line.fill }));
  const roles = rolesInScope(data, user);
  const bands = { ready_now: 0, ready_1_2: 0, ready_3_5: 0, not_ready: 0 };
  for (const role of roles) {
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
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const settings = data.tenant.settings;
  const events = [
    ...data.requests.filter((request) => people.some((person) => person.id === request.personId)).map((request) => {
      const owner = data.people.find((person) => person.id === request.personId);
      const label = request.typeKey.slice(0, 1).toUpperCase() + request.typeKey.slice(1);
      return { id: request.id, who: fullName(owner), title: `${label} leave submitted`, detail: `${owner?.title ?? "Employee"} · ${request.days} day${request.days === 1 ? "" : "s"}`, at: request.start, href: "/app/leave" };
    }),
    ...data.cycles.map((cycle) => ({ id: cycle.id, who: data.tenant.name, title: cycle.status === "approved" ? "Succession plan approved" : "Succession cycle in motion", detail: cycle.name, at: cycle.approvedOn ?? "2026-12-02", href: "/app/succession", place: true as const })),
    ...[...people].sort((a, b) => b.hiredOn.localeCompare(a.hiredOn)).slice(0, 2).map((person) => ({ id: `hire-${person.id}`, who: fullName(person), title: "New employee on record", detail: person.title, at: person.hiredOn, href: "/app/people" })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);

  return (
    <div className="console-page">
      <PageHead title={`${hello}, ${user.displayName}`} subtitle={`Here is what is happening at ${data.tenant.name} today.`} />
      <StatTiles items={[
        { label: "Total Employees", value: headcount.toLocaleString(), note: focus ? `${focus.name}` : "In your view", tone: "blue" },
        { label: "Succession Coverage", value: can(user.role, "succession.view") ? `${health.coverage}%` : "—", note: "On track", tone: "green" },
        { label: "Single Points of Failure", value: can(user.role, "succession.view") ? String(gaps.length) : "—", note: gaps.length ? "Needs a ready-now name" : "None open", tone: "red" },
        { label: "Performance", value: score ? formatScore(score) : "—", note: score >= 4 ? "Excellent" : "Across people in view", tone: score >= 4 ? "green" : "blue" },
      ]} />
      <div className="console-main">
        <Panel title="Succession Readiness">
          <Donut
            center={headcount.toLocaleString()}
            caption="Total staff"
            parts={[
              { name: "Ready Now", value: bands.ready_now, color: "#2563EB" },
              { name: "1–2 Years", value: bands.ready_1_2, color: "#38BDF8" },
              { name: "3–5 Years", value: bands.ready_3_5, color: "#F59E0B" },
              { name: "Not Ready", value: bands.not_ready, color: "#94A3B8" },
            ]}
          />
        </Panel>
        <Panel title="Performance Distribution" extra={<span className="text-xs text-[var(--muted)]">{settings?.planningPeriod ?? "Current period"}</span>}>
          <Bars rows={[
            { label: "A", value: gradeBuckets.A, color: "#1D4ED8" },
            { label: "B", value: gradeBuckets.B, color: "#3B82F6" },
            { label: "C", value: gradeBuckets.C, color: "#60A5FA" },
            { label: "D", value: gradeBuckets.D, color: "#93C5FD" },
            { label: "E", value: gradeBuckets.E, color: "#BFDBFE" },
          ]} />
        </Panel>
        <Panel title="Recent Activities" extra={<Link href="/app/notifications">View all</Link>}>
          {events.map((event) => (
            <Link key={event.id} href={event.href} className="activity">
              <Face name={event.who} mark={"place" in event ? "place" : "person"} size={32} />
              <div>
                <p>{event.title}</p>
                <span>{event.detail} · {ago(event.at)}</span>
              </div>
            </Link>
          ))}
        </Panel>
      </div>
      <Panel className="spotlight">
        <div className="spotlight-grid">
          <img className="org-cover" src={data.tenant.brand.coverDataUrl || ORG_COVER} alt={`${data.tenant.name} headquarters`} />
          <div>
            <p className="eyebrow">Organisation overview</p>
            <h2>{data.tenant.name}</h2>
            <ul className="spotlight-facts">
              <li><span>Headquarters</span><b>{settings?.locations?.slice(0, 2).join(", ") || data.tenant.country}</b></li>
              <li><span>Industry</span><b>{settings?.industry ?? data.tenant.sectorLabel}</b></li>
              <li><span>Planning year</span><b>{settings?.planningPeriod?.replace("FY", "") ?? "2026"}</b></li>
            </ul>
          </div>
          <Link href="/app/organisation" className="btn">View organisation details</Link>
        </div>
      </Panel>
      <Panel title="From headquarters down" extra={(can(user.role, "org.manage") || can(user.role, "people.view")) ? <Link href="/app/org">{copy("app.org")}</Link> : undefined}>
        <p className="text-sm text-[var(--muted)]">Each card is a real unit. People, leave, and coverage are counted from the records underneath it.</p>
        <div className="pulse-row">
          {ladder.map((pulse) => (
            <Link key={pulse.id} href="/app/org" className="pulse-card">
              <Face name={pulse.head === "No lead" ? pulse.name : pulse.head} mark={pulse.head === "No lead" ? "place" : "person"} size={42} />
              <b>{pulse.name}</b>
              <span>{pulse.head}</span>
              <small>{pulse.people} people · {pulse.openLeave} leave · {pulse.coverage}% covered</small>
            </Link>
          ))}
        </div>
      </Panel>
      <Trend label="Posts filled against each branch establishment" points={staffing} />
      {me && <ReportingLine unitId={me.unitId} supervisorId={me.supervisorId} company={data.tenant.name} />}
      <MonitorStrip />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {actions.map((action, index) => (
          <motion.div key={action.href} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06 }}>
            <Link href={action.href} className="quick-link">
              <span className="inline-flex items-center gap-2"><action.icon size={16} />{action.label}</span>
              <ArrowUpRight size={16} />
            </Link>
          </motion.div>
        ))}
      </div>
      {can(user.role, "succession.view") && (
        <section className="glass p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-semibold">Ready-now coverage</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">{health.critical} critical chairs · bench {health.bench}</p>
            </div>
            <Link href="/app/succession" className="text-sm font-semibold">Open succession</Link>
          </div>
          <div className="bar-track mt-4">
            <div className="bar-fill" style={{ width: `${health.coverage}%` }} />
          </div>
          {gaps.length > 0 && (
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {gaps.slice(0, 4).map((role) => (
                <li key={role.id}>
                  <Link href="/app/succession" className="row-link text-sm">
                    <span>{role.title}</span>
                    <span className="rag-red">No ready-now</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {pack.widgets.includes("balances") && me && (
        <section className="glass p-5">
          <h2 className="font-semibold">{t("leave")} balances · 2026</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {balances.map(([name, days]) => (
              <div key={String(name)} className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_40%,white)] p-4">
                <p className="text-xs text-[var(--muted)]">{name}</p>
                <p className="display mt-1 text-3xl">{days}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      {pack.widgets.includes("credentials-radar") && (
        <section className="glass p-5">
          <h2 className="font-semibold">Credentials</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {people.flatMap((person) => person.credentials.filter((credential) => credential.status !== "valid").map((credential) => (
              <div key={person.id + credential.key} className="row-link text-sm">
                <span>{fullName(person)} · {credential.label}</span>
                <span className={credential.status === "expired" || credential.status === "missing" ? "rag-red" : "rag-amber"}>{credential.status}</span>
              </div>
            )))}
            {people.every((person) => person.credentials.every((credential) => credential.status === "valid")) && <p className="text-sm text-[var(--muted)]">Every visible credential is current.</p>}
          </div>
        </section>
      )}
      <section className="grid gap-3 md:grid-cols-2">
        <article className="glass p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Holding the queue</h2>
            <Link href="/app/leave" className="text-sm font-semibold">Leave desk</Link>
          </div>
          <ul className="mt-3 space-y-2 text-sm">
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
        </article>
        {pack.widgets.includes("pulse") && (
          <article className="glass p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">{t("kpi")} pulse</h2>
              <Link href="/app/performance" className="text-sm font-semibold">Reviews</Link>
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {kpis.slice(0, 4).map((kpi) => (
                <li key={kpi.id} className="row-link">
                  <span>{kpi.name}</span>
                  <span className={`rag-${rag(kpi)}`}>{rag(kpi)}</span>
                </li>
              ))}
            </ul>
          </article>
        )}
      </section>
    </div>
  );
}

function MonitorStrip() {
  const { data, user, copy } = useWorkspace();
  if (user.role === "employee" || user.role === "auditor") return null;
  const people = monitoredPeople(data, user).slice(0, 8);
  const invites = data.invites ?? [];
  const area = monitoredPeople(data, user);
  const registered = area.filter((person) => data.users.some((account) => !account.blocked && (account.personId === person.id || account.email.toLowerCase() === person.email.toLowerCase()))).length;
  const waiting = area.length - registered;
  return (
    <section className="glass p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold">{copy("ui.monitorBoard")}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{copy("ui.peopleLead")}</p>
        </div>
        {can(user.role, "invites.manage") && (
          <p className="text-sm">{copy("ui.registration")}: {registered} {copy("ui.registered")} · {waiting} {copy("ui.waiting")}</p>
        )}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {people.map((person) => {
          const account = data.users.find((row) => row.personId === person.id || row.email.toLowerCase() === person.email.toLowerCase());
          const invite = invites.find((row) => row.email.toLowerCase() === person.email.toLowerCase());
          const label = account && !account.blocked ? copy("ui.registered") : invite ? copy("ui.waiting") : copy("ui.notInvited");
          return (
            <article key={person.id} className="seat p-3 text-sm">
              <p className="font-semibold">{fullName(person)}</p>
              <p className="text-[var(--muted)]">{person.title}</p>
              <p className="mt-1 text-xs text-[var(--primary)]">{label}</p>
            </article>
          );
        })}
      </div>
    </section>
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
    <section className="room-hero">
      <p className="kicker">{company}</p>
      <h2 className="mt-2 text-lg font-semibold">{copy("ui.whereYouSit")}</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">Leads update as soon as an admin changes them. This line is read from the organisation, not a copy.</p>
      <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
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
    </section>
  );
}
