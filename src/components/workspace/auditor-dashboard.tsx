"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Activity,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  FileText,
  History,
  KeyRound,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { Face, KpiCardGrid, PageHead, Panel } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { LegacyRetirementAlertsPanel } from "@/components/workspace/retirement-alerts";
import { useProfile } from "@/components/workspace/person-sheet";
import { useWorkspace } from "@/components/workspace/state";
import { updateAuditAccessAction } from "@/lib/actions";
import { collectLegacyHolderAlerts, computeRetirementProfile, DEFAULT_RETIREMENT_AGE } from "@/lib/retirement";
import { fullName } from "@/lib/scope";
import type { Person } from "@/lib/types";

export function EmployeeAuditTracker({
  onOpenPerson,
}: {
  onOpenPerson?: (personId: string) => void;
}) {
  const { data, orgName } = useWorkspace();
  const retirementAge = data.tenant.settings?.retirementAge ?? DEFAULT_RETIREMENT_AGE;
  const [search, setSearch] = useState("");
  const [selectedPersonId, setSelectedPersonId] = useState<string>("");
  const [showSeparated, setShowSeparated] = useState(true);

  const unitsById = useMemo(() => new Map(data.units.map((u) => [u.id, u.name])), [data.units]);

  const trackedPeople = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.people
      .filter((p) => (showSeparated ? true : p.status !== "separated"))
      .filter((p) => {
        if (!q) return true;
        return [
          fullName(p),
          p.staffId,
          p.email,
          p.title,
          p.ghanaCardNumber ?? "",
          unitsById.get(p.unitId) ?? "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => fullName(a).localeCompare(fullName(b)));
  }, [data.people, search, showSeparated, unitsById]);

  const activePerson: Person | null = useMemo(() => {
    if (!trackedPeople.length) return null;
    if (selectedPersonId) return trackedPeople.find((p) => p.id === selectedPersonId) ?? trackedPeople[0];
    return trackedPeople[0];
  }, [selectedPersonId, trackedPeople]);

  const dossier = useMemo(() => {
    if (!activePerson) return null;
    const personName = fullName(activePerson).toLowerCase();
    const personEmail = activePerson.email.toLowerCase();
    const linkedUser = data.users.find(
      (u) => u.personId === activePerson.id || u.email.toLowerCase() === personEmail,
    );
    const sessions = linkedUser
      ? data.sessions.filter((s) => s.userId === linkedUser.id).slice(0, 12)
      : [];
    const auditTrail = data.audit
      .filter((entry) => {
        const hay = `${entry.actor} ${entry.entity} ${entry.before ?? ""} ${entry.after ?? ""}`.toLowerCase();
        return (
          hay.includes(activePerson.id.toLowerCase()) ||
          hay.includes(personName) ||
          hay.includes(personEmail) ||
          (linkedUser && hay.includes(linkedUser.id.toLowerCase()))
        );
      })
      .slice()
      .reverse();
    const appraisals = data.appraisals.filter((a) => a.personId === activePerson.id);
    const promotions = data.promotions.filter((pr) => pr.personId === activePerson.id);
    const tasks = (data.tasks ?? []).filter((t) => t.assigneePersonId === activePerson.id);
    const leaves = data.requests.filter((r) => r.personId === activePerson.id);
    const retirement = computeRetirementProfile(activePerson.dateOfBirth, retirementAge);
    return {
      linkedUser,
      sessions,
      auditTrail,
      appraisals,
      promotions,
      tasks,
      leaves,
      retirement,
    };
  }, [activePerson, data, retirementAge]);

  return (
    <Panel
      title="Employee Audit & Activity Tracker"
      icon={<UserCheck size={16} />}
      extra={
        activePerson && dossier ? (
          <ExportMenu
            label="Export Employee Audit"
            getData={() => ({
              filename: `${orgName}-${activePerson.staffId}-audit-trail`,
              sheetName: "Employee Audit",
              headers: ["Timestamp", "Actor", "Action", "Entity", "Details"],
              rows: dossier.auditTrail.map((a) => [a.at, a.actor, a.action, a.entity, a.after ?? a.before ?? ""]),
            })}
          />
        ) : undefined
      }
    >
      <div className="grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
        {/* Left: Searchable Employee Directory */}
        <div className="space-y-2.5">
          <label className="icon-field">
            <Search size={14} />
            <input
              className="field !py-1.5 !text-xs"
              placeholder="Search employee, Ghana Card, ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 rounded accent-[#0E7A40]"
              checked={showSeparated}
              onChange={(e) => setShowSeparated(e.target.checked)}
            />
            Include separated / exited employees
          </label>
          <div className="max-h-[430px] space-y-1.5 overflow-y-auto pr-1">
            {trackedPeople.map((person) => {
              const selected = activePerson?.id === person.id;
              const ret = computeRetirementProfile(person.dateOfBirth, retirementAge);
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => setSelectedPersonId(person.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                    selected
                      ? "border-[#0E7A40] bg-[#0E7A40]/10"
                      : "border-[var(--line)] bg-[var(--surface)] hover:border-[#0E7A40]/40"
                  }`}
                >
                  <Face name={fullName(person)} src={person.avatarDataUrl} sex={person.sex} size={34} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[var(--ink)]">{fullName(person)}</p>
                    <p className="truncate text-[0.7rem] text-[var(--muted)]">
                      {person.title} · {unitsById.get(person.unitId) ?? "Unit"}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      <span className={`pill !py-0 !text-[0.6rem] ${person.status === "separated" ? "bad" : person.status === "active" ? "ok" : "wait"}`}>
                        {person.status}
                      </span>
                      {ret && ret.monthsRemaining <= 36 && (
                        <span className="pill wait !py-0 !text-[0.6rem]">Ret. {ret.retirementLabel}</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
            {trackedPeople.length === 0 && (
              <p className="py-6 text-center text-xs text-[var(--muted)]">No employees match your filter.</p>
            )}
          </div>
        </div>

        {/* Right: Detailed Per-Employee Audit Dossier */}
        {activePerson && dossier ? (
          <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_35%,var(--surface))] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-3">
                <Face name={fullName(activePerson)} src={activePerson.avatarDataUrl} sex={activePerson.sex} size={46} />
                <div>
                  <h3 className="text-base font-extrabold text-[var(--ink)]">{fullName(activePerson)}</h3>
                  <p className="text-xs text-[var(--muted)]">
                    {activePerson.title} · {unitsById.get(activePerson.unitId) ?? "Organisation"} · ID{" "}
                    <span className="font-mono">{activePerson.staffId}</span>
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.7rem]">
                    {activePerson.ghanaCardNumber && (
                      <span className="rounded-md bg-[var(--surface)] px-2 py-0.5 font-mono font-semibold text-[var(--ink)]">
                        Ghana Card: {activePerson.ghanaCardNumber}
                      </span>
                    )}
                    {dossier.retirement && (
                      <span className="rounded-md bg-amber-500/12 px-2 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
                        Age {dossier.retirement.ageYears} · Retires {dossier.retirement.retirementLabel}
                      </span>
                    )}
                    <span className={`pill !py-0.5 !text-[0.65rem] ${activePerson.cvFileName ? "ok" : "wait"}`}>
                      {activePerson.cvFileName ? "CV Uploaded" : "No CV"}
                    </span>
                  </div>
                </div>
              </div>
              {onOpenPerson && (
                <button type="button" className="btn ghost slim" onClick={() => onOpenPerson(activePerson.id)}>
                  Open Full Profile
                </button>
              )}
            </div>

            {/* Compact Employee Compliance Telemetry */}
            <div className="grid gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                <p className="text-[0.68rem] font-bold uppercase text-[var(--muted)]">Audit Events</p>
                <p className="mt-1 text-xl font-extrabold text-[var(--ink)]">{dossier.auditTrail.length}</p>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                <p className="text-[0.68rem] font-bold uppercase text-[var(--muted)]">Login Sessions</p>
                <p className="mt-1 text-xl font-extrabold text-[var(--ink)]">{dossier.sessions.length}</p>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                <p className="text-[0.68rem] font-bold uppercase text-[var(--muted)]">Appraisals / Promos</p>
                <p className="mt-1 text-xl font-extrabold text-[var(--ink)]">
                  {dossier.appraisals.length} / {dossier.promotions.length}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                <p className="text-[0.68rem] font-bold uppercase text-[var(--muted)]">Tasks / Leaves</p>
                <p className="mt-1 text-xl font-extrabold text-[var(--ink)]">
                  {dossier.tasks.length} / {dossier.leaves.length}
                </p>
              </div>
            </div>

            {/* Chronological Audit Trail for This Employee */}
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                <History size={14} className="text-[#0E7A40]" /> Complete Employee Audit Trail ({dossier.auditTrail.length})
              </p>
              {dossier.auditTrail.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--line)] p-4 text-center text-xs text-[var(--muted)]">
                  No direct audit trail events recorded for {fullName(activePerson)} yet.
                </p>
              ) : (
                <div className="max-h-64 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Date &amp; Time</th>
                        <th>Actor</th>
                        <th>Action</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dossier.auditTrail.slice(0, 60).map((entry) => (
                        <tr key={entry.id}>
                          <td className="whitespace-nowrap text-xs text-[var(--muted)]">{entry.at.slice(0, 16).replace("T", " ")}</td>
                          <td className="text-xs font-semibold">{entry.actor}</td>
                          <td className="font-mono text-[0.7rem] font-bold text-[#0E7A40] dark:text-[#4ADE80]">{entry.action}</td>
                          <td className="text-xs text-[var(--ink)]">{entry.after || entry.before || entry.entity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Login & Sign-in Sessions */}
            {dossier.sessions.length > 0 && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                  <KeyRound size={14} className="text-[#D76909]" /> Recent Sign-In Activity
                </p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {dossier.sessions.slice(0, 6).map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs">
                      <span className={`pill !py-0.5 !text-[0.65rem] ${s.result === "success" ? "ok" : "bad"}`}>{s.result}</span>
                      <span className="truncate text-[var(--muted)]">{s.note}</span>
                      <span className="shrink-0 font-mono text-[0.68rem] text-[var(--muted)]">{s.at.slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[var(--line)] p-8 text-center text-xs text-[var(--muted)]">
            Select an employee on the left to inspect their full audit trail, sessions, and compliance status.
          </div>
        )}
      </div>
    </Panel>
  );
}

export function AuditAccessManager() {
  const { data, setData, user } = useWorkspace();
  const canManage = user.role === "institution_admin" || user.role === "hr";
  const currentIds = useMemo(
    () => data.tenant.settings?.auditAccessUserIds ?? [],
    [data.tenant.settings?.auditAccessUserIds],
  );
  const [selected, setSelected] = useState<string[]>(currentIds);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  if (!canManage) return null;

  const orgUsers = data.users.filter((u) => !u.platformRole && !u.blocked);

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  async function save() {
    setBusy(true);
    setMsg("");
    setErr("");
    const res = await updateAuditAccessAction(selected);
    setBusy(false);
    if (!res.ok || !res.snapshot) {
      setErr(res.error || "Could not update audit access.");
      return;
    }
    setData(res.snapshot);
    setMsg("Audit access permissions saved. Selected staff can now access Audit Logs and Employee Tracking.");
  }

  return (
    <Panel
      title="Determine Who Can Access Audit Logs & Employee Tracking"
      icon={<ShieldCheck size={16} />}
      extra={
        <button type="button" className="btn slim" disabled={busy} onClick={() => void save()}>
          <CheckCircle2 size={14} /> {busy ? "Saving…" : "Save Audit Access"}
        </button>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-[var(--muted)]">
          Institution Administrators, HR, and users with the <strong>Auditor</strong> role automatically have audit access. Select any additional staff accounts below to grant them read-only access to the Audit Logs &amp; Employee Audit Tracker.
        </p>
        {msg && <p className="rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{msg}</p>}
        {err && <p className="rounded-xl bg-[var(--danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--danger)]">{err}</p>}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {orgUsers.map((account) => {
            const builtIn = account.role === "institution_admin" || account.role === "hr" || account.role === "auditor";
            const checked = builtIn || selected.includes(account.id);
            return (
              <label
                key={account.id}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-xs transition ${
                  checked ? "border-[#0E7A40]/45 bg-[#0E7A40]/[0.05]" : "border-[var(--line)] bg-[var(--surface)]"
                }`}
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-[#0E7A40]"
                  checked={checked}
                  disabled={builtIn}
                  onChange={() => toggle(account.id)}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-[var(--ink)]">{account.displayName}</p>
                  <p className="truncate text-[0.68rem] text-[var(--muted)]">
                    {account.role.replaceAll("_", " ")} · {account.email}
                  </p>
                </div>
                {builtIn && <span className="pill ok !py-0 !text-[0.6rem]">Built-in</span>}
              </label>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}

export function AuditorDashboard() {
  const { data, user, orgName } = useWorkspace();
  const openProfile = useProfile();

  const activeEmployees = useMemo(() => data.people.filter((p) => p.status !== "separated"), [data.people]);
  const separatedEmployees = useMemo(() => data.people.filter((p) => p.status === "separated"), [data.people]);
  const exitRecords = data.tenant.settings?.exitRecords ?? [];
  const legacyAlerts = useMemo(() => collectLegacyHolderAlerts(data), [data]);
  const pendingAppraisalSignoffs = useMemo(
    () => data.appraisals.filter((a) => a.stage === "finalized" && a.employeeAcceptance !== "accepted").length,
    [data.appraisals],
  );
  const hashChainIntact = useMemo(() => {
    for (let i = 1; i < data.audit.length; i++) {
      if (data.audit[i].prevHash !== data.audit[i - 1].hash) return false;
    }
    return true;
  }, [data.audit]);

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<ShieldCheck size={24} />}
        title="Company Auditor Dashboard"
        subtitle={`${orgName} — Independent Read-Only Compliance, Employee Tracking, Retirement Risk & Audit Trail Command`}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <span className={`aegis-pill ${hashChainIntact ? "green" : "red"}`}>
              {hashChainIntact ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
              {hashChainIntact ? "Audit Hash Chain Verified" : "Chain Alert"}
            </span>
            <Link href="/app/audit" className="btn ghost slim">
              <ClipboardList size={14} /> Full Audit Logs
            </Link>
            <ExportMenu
              label="Export Audit Summary"
              getData={() => ({
                filename: `${orgName}-auditor-summary`,
                sheetName: "Auditor Report",
                headers: ["Staff ID", "Name", "Ghana Card", "DOB", "Title", "Status", "CV Uploaded", "Email"],
                rows: data.people.map((p) => [
                  p.staffId,
                  fullName(p),
                  p.ghanaCardNumber ?? "",
                  p.dateOfBirth ?? "",
                  p.title,
                  p.status,
                  p.cvFileName ? "Yes" : "No",
                  p.email,
                ]),
              })}
            />
          </div>
        )}
      />

      <KpiCardGrid
        variant="audit"
        items={[
          {
            label: "Tracked Employees",
            value: `${activeEmployees.length} active`,
            icon: <Users size={20} />,
            tone: "blue",
            trend: `${separatedEmployees.length + exitRecords.length} exits logged`,
          },
          {
            label: "Audited Events",
            value: data.audit.length.toLocaleString(),
            icon: <Activity size={20} />,
            tone: "green",
            trend: hashChainIntact ? "Tamper-evident" : "Check chain",
          },
          {
            label: "Retirement & Departure Alerts",
            value: String(legacyAlerts.length),
            icon: <CalendarClock size={20} />,
            tone: legacyAlerts.length > 0 ? "amber" : "green",
          },
          {
            label: "Appraisal Sign-Offs Pending",
            value: String(pendingAppraisalSignoffs),
            icon: <FileCheck2 size={20} />,
            tone: pendingAppraisalSignoffs > 0 ? "amber" : "purple",
            trend: `${data.promotions.length} promotion letters`,
          },
        ]}
      />

      <LegacyRetirementAlertsPanel onOpenPerson={openProfile} />

      <EmployeeAuditTracker onOpenPerson={openProfile} />

      <Panel
        title={`Latest Audited Activity across ${orgName}`}
        icon={<FileText size={16} />}
        extra={<Link href="/app/audit">Open Full Audit Trail →</Link>}
      >
        <div className="overflow-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date &amp; Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {data.audit
                .slice(-25)
                .reverse()
                .map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap text-xs text-[var(--muted)]">{row.at.slice(0, 16).replace("T", " ")}</td>
                    <td className="text-xs font-semibold">{row.actor}</td>
                    <td className="font-mono text-[0.72rem] font-bold text-[#0E7A40] dark:text-[#4ADE80]">{row.action}</td>
                    <td className="font-mono text-xs text-[var(--muted)]">{row.entity}</td>
                    <td className="text-xs text-[var(--ink)]">{row.after || row.before || "—"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-[var(--muted)]">
          Signed in as <strong>{user.displayName}</strong> (Company Auditor · Read-Only Compliance Access).
        </p>
      </Panel>
    </div>
  );
}
