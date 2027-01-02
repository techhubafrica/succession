"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Clock, Download, Eye, MoreVertical, Plus, Search, ShieldAlert, UserMinus, X } from "lucide-react";
import { Face, Modal, PageHead, StatTiles } from "@/components/workspace/console";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { ExportMenu } from "@/components/workspace/export-menu";
import { RowActionMenu } from "@/components/workspace/row-action-menu";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { ImportPanel } from "@/components/workspace/import-panel";
import { useProfile } from "@/components/workspace/person-sheet";
import { deleteEntriesAction, importPeopleAction, reviewJoinRequestAction, separatePersonAction } from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { can } from "@/lib/permissions";
import { fullName, peopleInScope, resolvePlacement } from "@/lib/scope";
import { computeRetirementProfile, DEFAULT_RETIREMENT_AGE } from "@/lib/retirement";
import { sortPeopleExecutiveFirst } from "@/lib/org-order";
import { useWorkspace } from "@/components/workspace/state";
import type { Person, Role } from "@/lib/types";

export function PeopleScreen() {
  const { data, setData, user, copy, tx, orgName, pack } = useWorkspace();
  const people = peopleInScope(data, user);
  const mayImport = can(user.role, "people.import") || can(user.role, "people.edit");
  const mayRemove = can(user.role, "people.remove");
  const canSeeJoinRequests = user.role === "institution_admin" || user.role === "hr";
  const canApproveJoinRequests = user.role === "hr" || user.role === "super_admin";
  const [showFormer, setShowFormer] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [reviewingUserId, setReviewingUserId] = useState<string | null>(null);
  const [requestUnitMap, setRequestUnitMap] = useState<Record<string, string>>({});
  const [requestRoleMap, setRequestRoleMap] = useState<Record<string, Role>>({});
  const [query, setQuery] = useState("");
  const [unitId, setUnitId] = useState("all");
  const [status, setStatus] = useState("all");
  const [accountFilter, setAccountFilter] = useState<"all" | "registered" | "unregistered">("all");
  const openProfile = useProfile();

  function registrationInfoFor(person: Person) {
    const account = data.users.find(
      (u) => !u.blocked && !u.platformRole && (u.personId === person.id || u.email.toLowerCase() === person.email.toLowerCase()),
    );
    if (!account) return { registered: false as const, label: "Not registered", method: "none" as const };
    const matchedInvite = (data.invites ?? []).find(
      (inv) =>
        inv.status === "registered" &&
        (inv.registeredUserId === account.id || inv.email.toLowerCase() === person.email.toLowerCase()),
    );
    if (matchedInvite) {
      return { registered: true as const, username: account.username, label: "Registered · Invite", method: "invite" as const };
    }
    if (account.personalCategory) {
      return { registered: true as const, username: account.username, label: "Registered · Self", method: "self" as const };
    }
    return { registered: true as const, username: account.username, label: "Registered · Direct", method: "direct" as const };
  }
  const [composer, setComposer] = useState<"add" | "import" | null>(null);
  const [page, setPage] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [removalTarget, setRemovalTarget] = useState<
    { mode: "single"; person: Person } | { mode: "bulk"; ids: string[] } | null
  >(null);
  const [removalCategory, setRemovalCategory] = useState("Termination / Dismissal");
  const [removalNote, setRemovalNote] = useState("");
  const needle = query.trim().toLowerCase();
  const matches = (person: Person) => {
    if (unitId !== "all" && person.unitId !== unitId) return false;
    if (status !== "all" && person.status !== status) return false;
    if (accountFilter !== "all") {
      const reg = registrationInfoFor(person);
      if (accountFilter === "registered" && !reg.registered) return false;
      if (accountFilter === "unregistered" && reg.registered) return false;
    }
    if (!needle) return true;
    const placement = resolvePlacement(data, person, pack);
    const reg = registrationInfoFor(person);
    return [
      person.firstName,
      person.lastName,
      person.title,
      person.email,
      person.staffId,
      person.ghanaCardNumber ?? "",
      person.dateOfBirth ?? "",
      placement.pathText,
      placement.country,
      placement.region,
      placement.branch,
      placement.department,
      reg.label,
      ...person.skills,
      ...Object.values(person.customFields ?? {}),
    ].join(" ").toLowerCase().includes(needle);
  };
  const active = sortPeopleExecutiveFirst(people.filter((person) => person.status !== "separated" && matches(person)));
  const former = sortPeopleExecutiveFirst(people.filter((person) => person.status === "separated" && matches(person)));

  function directoryDataset() {
    const extraKeys: string[] = [];
    for (const person of roster) {
      for (const key of Object.keys(person.customFields ?? {})) {
        if (!extraKeys.includes(key)) extraKeys.push(key);
      }
    }
    return {
      filename: `${orgName}-employees`,
      sheetName: "Employees",
      headers: [
        "Staff ID",
        "Ghana Card Number",
        "Date of Birth",
        "First Name",
        "Last Name",
        "Email",
        "Title",
        "Country",
        "Region",
        "Branch",
        "Department",
        "Role",
        "Status",
        "Account Registration",
        ...extraKeys,
      ],
      rows: roster.map((person) => {
        const placement = resolvePlacement(data, person, pack);
        const unit = data.units.find((item) => item.id === person.unitId)?.name ?? person.unitId;
        const reg = registrationInfoFor(person);
        return [
          person.staffId,
          person.ghanaCardNumber || "—",
          person.dateOfBirth || "—",
          person.firstName,
          person.lastName,
          person.email,
          person.title,
          placement.country || "—",
          placement.region || "—",
          placement.branch || "—",
          placement.department || unit,
          person.role,
          person.status,
          reg.label,
          ...extraKeys.map((k) => person.customFields?.[k] ?? "—"),
        ];
      }),
    };
  }

  function remove(person: Person) {
    setRemovalCategory("Termination / Dismissal");
    setRemovalNote("");
    setRemovalTarget({ mode: "single", person });
  }

  async function confirmRemoval() {
    if (!removalTarget || deleting) return;
    const reasonText = [removalCategory.trim(), removalNote.trim()].filter(Boolean).join(" — ");
    setDeleting(true);
    try {
      if (removalTarget.mode === "single") {
        const person = removalTarget.person;
        const result = await separatePersonAction(person.id, reasonText || undefined);
        if (!result.ok || !result.snapshot) {
          setError(result.error ?? "Could not remove that person.");
          setSavedMsg("");
        } else {
          setError("");
          setData(result.snapshot);
          setSavedMsg(`Removed ${fullName(person)} from the institution. Their exit has been recorded in Annual History and their login access revoked.`);
          setRemovalTarget(null);
        }
      } else {
        const ids = removalTarget.ids;
        const result = await deleteEntriesAction("person", ids, reasonText || undefined);
        if (!result.ok || !result.snapshot) {
          setError(result.error ?? "Could not remove selected employees.");
          setSavedMsg("");
        } else {
          setError("");
          setData(result.snapshot);
          setSelectedIds([]);
          setSavedMsg(`Removed ${ids.length} selected employee${ids.length === 1 ? "" : "s"} and recorded their exit${ids.length === 1 ? "" : "s"} in Annual History.`);
          setRemovalTarget(null);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove employee.");
    } finally {
      setDeleting(false);
    }
  }

  const canRemovePerson = (person: Person) =>
    mayRemove &&
    person.status !== "separated" &&
    (person.id !== user.personId || (user.role === "institution_admin" && person.role !== "institution_admin"));

  const activeUnits = data.units.filter((unit) => !unit.archived);
  const defaultApprovalUnitId =
    activeUnits.find((u) => u.kind === "department" || u.kind === "branch")?.id ?? activeUnits[0]?.id ?? "";

  const pendingJoinRequests = canSeeJoinRequests
    ? data.users.filter((u) => !u.platformRole && !u.blocked && u.joinApprovalStatus === "pending")
    : [];

  async function handleReviewRequest(userId: string, applicantName: string, decision: "approve" | "reject") {
    if (decision === "reject") {
      const ok = await confirmDialog({
        title: `Decline ${applicantName}?`,
        message: `Decline ${applicantName}'s request to join ${orgName}? Their account will be blocked from accessing the dashboard.`,
        confirmLabel: "Decline & Block",
        tone: "danger",
      });
      if (!ok) return;
    }
    setReviewingUserId(userId);
    setError("");
    setSavedMsg("");
    try {
      const result = await reviewJoinRequestAction({
        userId,
        decision,
        unitId: decision === "approve" ? (requestUnitMap[userId] || defaultApprovalUnitId || undefined) : undefined,
        role: decision === "approve" ? (requestRoleMap[userId] || "employee") : undefined,
      });
      if (!result.ok || !result.snapshot) {
        setError(result.error ?? "Could not process that request.");
      } else {
        setData(result.snapshot);
        setSavedMsg(
          decision === "approve"
            ? `Approved ${applicantName}. They have been added to ${orgName} and their dashboard is now unlocked.`
            : `Declined ${applicantName}'s join request and blocked their access.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process that request.");
    } finally {
      setReviewingUserId(null);
    }
  }

  const roster = status === "separated" ? former : showFormer ? [...active, ...former] : active;
  const pageSize = 8;
  const pages = Math.max(1, Math.ceil(roster.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const slice = roster.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const totalNonSep = people.filter((person) => person.status !== "separated").length;
  const registeredCount = people.filter((person) => person.status !== "separated" && registrationInfoFor(person).registered).length;
  const activeCount = people.filter((person) => person.status === "active").length;
  const onLeave = people.filter((person) => person.status === "leave" || data.requests.some((request) => request.personId === person.id && ["approved", "in_progress"].includes(request.status))).length;
  const removableSlice = slice.filter((person) => canRemovePerson(person));
  const validSelected = selectedIds.filter((id) => roster.some((p) => p.id === id && canRemovePerson(p)));

  function removeMany() {
    if (!validSelected.length) return;
    setRemovalCategory("Termination / Dismissal");
    setRemovalNote("");
    setRemovalTarget({ mode: "bulk", ids: validSelected });
  }

  return (
    <div className="console-page">
      <PageHead
        plain
        title="Employee Management"
        actions={(
          <>
            {former.length > 0 && (
              <button type="button" className={showFormer ? "btn slim" : "btn ghost slim"} onClick={() => setShowFormer((value) => !value)}>
                {copy("ui.showFormer")}
              </button>
            )}
            <ExportMenu getData={directoryDataset} />
            {mayImport && (
              <button type="button" className="btn ghost" onClick={() => setComposer("import")}>
                <Download size={15} /> {tx("Import")}
              </button>
            )}
            {mayImport && (
              <button type="button" className="btn" onClick={() => setComposer("add")}>
                <Plus size={15} /> {tx("Add Employee")}
              </button>
            )}
          </>
        )}
      />

      <FlashBanner tone="success" message={savedMsg} onClose={() => setSavedMsg("")} />
      <FlashBanner tone="error" message={error} onClose={() => setError("")} />

      {pendingJoinRequests.length > 0 && (
        <section
          id="pending-join-requests"
          className="rounded-3xl border border-amber-500/35 bg-amber-500/[0.06] p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <ShieldAlert size={18} />
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--ink)]">
                  Pending Direct-Signup Requests ({pendingJoinRequests.length})
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  These people registered directly without an invitation link. Verify they belong to {orgName} before approving — their dashboards remain locked until you approve.
                </p>
              </div>
            </div>
            <span className="pill wait inline-flex items-center gap-1">
              <Clock size={12} /> Awaiting Review
            </span>
          </div>

          <div className="space-y-3">
            {pendingJoinRequests.map((reqUser) => {
              const busy = reviewingUserId === reqUser.id;
              const selectedUnit = requestUnitMap[reqUser.id] || defaultApprovalUnitId;
              const selectedRole = requestRoleMap[reqUser.id] || "employee";
              return (
                <div
                  key={reqUser.id}
                  className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Face name={reqUser.displayName} src={reqUser.avatarDataUrl} sex={reqUser.sex} size={44} />
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[var(--ink)]">{reqUser.displayName}</p>
                      <p className="truncate text-xs text-[var(--muted)]">
                        {reqUser.email} · <span className="font-mono">@{reqUser.username}</span>
                        {reqUser.pendingJobTitle ? ` · ${reqUser.pendingJobTitle}` : ""}
                      </p>
                      {reqUser.joinRequestedAt && (
                        <p className="mt-0.5 text-[0.7rem] text-[var(--muted)]">
                          Requested {new Date(reqUser.joinRequestedAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canApproveJoinRequests ? (
                      <>
                        {activeUnits.length > 0 && (
                          <select
                            className="field w-full !py-1.5 !text-xs sm:w-auto sm:max-w-[12rem]"
                            aria-label={`Assign department for ${reqUser.displayName}`}
                            value={selectedUnit}
                            onChange={(e) =>
                              setRequestUnitMap((prev) => ({ ...prev, [reqUser.id]: e.target.value }))
                            }
                          >
                            {activeUnits.map((unit) => (
                              <option key={unit.id} value={unit.id}>{unit.name}</option>
                            ))}
                          </select>
                        )}
                        <select
                          className="field w-full !py-1.5 !text-xs sm:w-auto sm:max-w-[10.5rem]"
                          aria-label={`Assign role for ${reqUser.displayName}`}
                          value={selectedRole}
                          onChange={(e) =>
                            setRequestRoleMap((prev) => ({ ...prev, [reqUser.id]: e.target.value as Role }))
                          }
                        >
                          <option value="employee">Employee</option>
                          <option value="supervisor">Supervisor</option>
                          <option value="branch_manager">Branch Manager</option>
                          <option value="regional_director">Regional Director</option>
                          <option value="hr">HR Officer</option>
                        </select>
                        <button
                          type="button"
                          className="btn slim"
                          disabled={busy}
                          onClick={() => void handleReviewRequest(reqUser.id, reqUser.displayName, "approve")}
                        >
                          <Check size={14} /> {busy ? "Working…" : "Approve"}
                        </button>
                        <button
                          type="button"
                          className="btn ghost slim !border-[var(--danger)]/40 !text-[var(--danger)]"
                          disabled={busy}
                          onClick={() => void handleReviewRequest(reqUser.id, reqUser.displayName, "reject")}
                        >
                          <X size={14} /> Decline
                        </button>
                      </>
                    ) : (
                      <span className="pill wait text-xs">Monitor Only · Awaiting HR Approval</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <StatTiles
        variant="accent-bar"
        items={[
          { label: "Total", value: totalNonSep.toLocaleString(), tone: "blue" },
          { label: "Registered Employees", value: `${registeredCount}/${totalNonSep}`, tone: "green" },
          { label: "Active", value: activeCount.toLocaleString(), tone: "teal" },
          { label: "On Leave", value: onLeave.toLocaleString(), tone: "amber" },
        ]}
      />

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.12 }}
        className="emp-toolbar-card"
      >
        <select
          className="field w-full sm:w-auto sm:max-w-[13rem]"
          aria-label="Department"
          value={unitId}
          onChange={(event) => { setUnitId(event.target.value); setPage(0); }}
        >
          <option value="all">All Departments</option>
          {data.units.filter((unit) => !unit.archived).map((unit) => (
            <option key={unit.id} value={unit.id}>{unit.name}</option>
          ))}
        </select>
        <select
          className="field w-full sm:w-auto sm:max-w-[11rem]"
          aria-label="Employment status"
          value={status}
          onChange={(event) => { setStatus(event.target.value); setPage(0); }}
        >
          <option value="all">Status</option>
          <option value="active">Active</option>
          <option value="probation">On Probation</option>
          <option value="leave">On Leave</option>
          <option value="separated">Separated</option>
        </select>
        <select
          className="field w-full sm:w-auto sm:max-w-[12rem]"
          aria-label="Account registration status"
          value={accountFilter}
          onChange={(event) => { setAccountFilter(event.target.value as "all" | "registered" | "unregistered"); setPage(0); }}
        >
          <option value="all">All Employees</option>
          <option value="registered">Registered ({registeredCount})</option>
          <option value="unregistered">Not Registered ({Math.max(0, totalNonSep - registeredCount)})</option>
        </select>
        <div className="emp-search-wrap">
          <Search size={15} />
          <input
            className="field"
            placeholder="Search employees..."
            aria-label="Search employees"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setPage(0); }}
          />
        </div>
        {(unitId !== "all" || status !== "all" || accountFilter !== "all" || query.trim()) && (
          <button
            type="button"
            className="ml-auto text-xs font-semibold text-[var(--primary)] hover:underline"
            onClick={() => { setUnitId("all"); setStatus("all"); setAccountFilter("all"); setQuery(""); setPage(0); }}
          >
            {tx("Clear filters")}
          </button>
        )}
      </motion.div>

      {mayRemove && validSelected.length > 0 && (
        <BulkActionBar
          selectedCount={validSelected.length}
          totalCount={removableSlice.length}
          allSelected={removableSlice.length > 0 && removableSlice.every((p) => validSelected.includes(p.id))}
          onToggleAll={() => {
            const ids = removableSlice.map((p) => p.id);
            const allOn = ids.every((id) => validSelected.includes(id));
            setSelectedIds(allOn ? validSelected.filter((id) => !ids.includes(id)) : [...new Set([...validSelected, ...ids])]);
          }}
          onClear={() => setSelectedIds([])}
          onDelete={() => void removeMany()}
          deleting={deleting}
          deleteLabel="Remove selected"
        />
      )}

      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay: 0.16 }}
        className="panel overflow-auto !p-0"
      >
        <div className="overflow-auto">
          <table className="data-table">
            <thead>
              <tr>
                {mayRemove && (
                  <th style={{ width: 40 }} aria-label="Select all">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded accent-[var(--primary)]"
                      checked={removableSlice.length > 0 && removableSlice.every((p) => validSelected.includes(p.id))}
                      onChange={() => {
                        const ids = removableSlice.map((p) => p.id);
                        const allOn = ids.every((id) => validSelected.includes(id));
                        setSelectedIds(allOn ? validSelected.filter((id) => !ids.includes(id)) : [...new Set([...validSelected, ...ids])]);
                      }}
                    />
                  </th>
                )}
                <th>{tx("Photo")}</th>
                <th>{tx("Name")}</th>
                <th>{tx("Employee No.")}</th>
                <th>Age / Retirement</th>
                <th>{tx("Department")} / Location</th>
                <th>{tx("Position")}</th>
                <th>Account</th>
                <th>{tx("Status")}</th>
                <th className="text-right">{tx("Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((person, index) => {
                const unit = data.units.find((item) => item.id === person.unitId);
                const tone =
                  person.status === "active"
                    ? "ok"
                    : person.status === "leave"
                      ? "wait"
                      : person.status === "separated"
                        ? "bad"
                        : "wait";
                const canPick = canRemovePerson(person);
                const statusText =
                  person.status === "leave"
                    ? "On Leave"
                    : person.status === "probation"
                      ? "On Probation"
                      : person.status[0].toUpperCase() + person.status.slice(1);
                return (
                  <motion.tr
                    key={person.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.24, delay: index * 0.03 }}
                  >
                    {mayRemove && (
                      <td>
                        {canPick && (
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded accent-[var(--primary)]"
                            checked={validSelected.includes(person.id)}
                            onChange={() => setSelectedIds((prev) => prev.includes(person.id) ? prev.filter((id) => id !== person.id) : [...prev, person.id])}
                            aria-label={`Select ${fullName(person)}`}
                          />
                        )}
                      </td>
                    )}
                    <td>
                      <button type="button" className="block rounded-full transition hover:scale-105" onClick={() => openProfile(person.id)}>
                        <Face name={fullName(person)} src={person.avatarDataUrl} sex={person.sex} size={40} />
                      </button>
                    </td>
                    <td>
                      <button type="button" className="text-left font-semibold text-[var(--ink)] transition hover:text-[var(--primary)]" onClick={() => openProfile(person.id)}>
                        {fullName(person)}
                      </button>
                      {person.cvFileName && (
                        <span className="mt-0.5 block text-[0.68rem] font-semibold text-[#0E7A40] dark:text-[#4ADE80]">
                          CV on file
                        </span>
                      )}
                    </td>
                    <td className="font-mono text-xs font-medium text-[var(--muted)]">
                      <div>{person.staffId}</div>
                      {person.ghanaCardNumber && (
                        <div className="mt-0.5 text-[0.68rem] text-[var(--ink)]/75">{person.ghanaCardNumber}</div>
                      )}
                    </td>
                    <td className="text-xs">
                      {(() => {
                        const ret = computeRetirementProfile(person.dateOfBirth, data.tenant.settings?.retirementAge ?? DEFAULT_RETIREMENT_AGE);
                        if (!ret) return <span className="text-[var(--muted)]">—</span>;
                        const badgeClass =
                          ret.urgency === "overdue" || ret.urgency === "imminent"
                            ? "pill bad !text-[0.66rem]"
                            : ret.urgency === "approaching"
                              ? "pill wait !text-[0.66rem]"
                              : "pill ok !text-[0.66rem]";
                        return (
                          <div>
                            <div className="font-semibold text-[var(--ink)]">{ret.ageYears} yrs</div>
                            <span className={`${badgeClass} mt-0.5 inline-block`}>Ret. {ret.retirementLabel}</span>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="font-medium">
                      {(() => {
                        const placement = resolvePlacement(data, person, pack);
                        const parentContext = placement.levels
                          .filter((lvl) => lvl.name !== (unit?.name ?? ""))
                          .map((lvl) => lvl.name)
                          .join(" · ");
                        return (
                          <div>
                            <span>{unit?.name ?? "—"}</span>
                            {parentContext && (
                              <span className="mt-0.5 block text-[0.7rem] font-normal text-[var(--muted)]">
                                {parentContext}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="text-[var(--muted)]">{person.title}</td>
                    <td>
                      {(() => {
                        const reg = registrationInfoFor(person);
                        return reg.registered ? (
                          <div>
                            <span className={`pill ${reg.method === "invite" ? "ok" : "info"}`}>{reg.label}</span>
                            <span className="mt-0.5 block font-mono text-[0.68rem] text-[var(--muted)]">@{reg.username}</span>
                          </div>
                        ) : (
                          <span className="pill wait">Not registered</span>
                        );
                      })()}
                    </td>
                    <td>
                      <span className={`pill ${tone}`}>{statusText}</span>
                    </td>
                    <td className="text-right">
                      <div className="inline-flex justify-end">
                        <RowActionMenu
                          label={`Actions for ${fullName(person)}`}
                          trigger={<MoreVertical size={16} />}
                          items={[
                            {
                              label: "View Profile",
                              icon: <Eye size={14} className="shrink-0 text-[#0E7A40] dark:text-[#4ADE80]" />,
                              onClick: () => openProfile(person.id),
                            },
                            ...(canPick
                              ? [
                                  {
                                    label: copy("ui.remove"),
                                    icon: <UserMinus size={14} className="shrink-0" />,
                                    danger: true,
                                    onClick: () => remove(person),
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </div>
                    </td>
                  </motion.tr>
                );
              })}
              {slice.length === 0 && (
                <tr>
                  <td colSpan={mayRemove ? 9 : 8} className="py-10 text-center text-sm text-[var(--muted)]">
                    No employees match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] px-5 py-3.5 text-sm text-[var(--muted)]">
          <span>
            {tx(`Showing ${roster.length === 0 ? 0 : safePage * pageSize + 1} to ${Math.min(roster.length, safePage * pageSize + pageSize)} of ${roster.length.toLocaleString()} entries`)}
          </span>
          <span className="flex items-center gap-2">
            <button type="button" className="btn ghost slim" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
              {tx("Previous")}
            </button>
            <button type="button" className="btn ghost slim" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}>
              {tx("Next")}
            </button>
          </span>
        </div>
      </motion.section>

      {composer === "add" && (
        <AddEmployee
          onClose={() => setComposer(null)}
          onAdded={(msg) => {
            setError("");
            setSavedMsg(msg);
            setComposer(null);
          }}
        />
      )}
      {composer === "import" && (
        <Modal title="Import employees" wide onClose={() => setComposer(null)}>
          <ImportPanel />
        </Modal>
      )}
      {removalTarget && (
        <Modal
          title={
            removalTarget.mode === "single"
              ? `Remove ${fullName(removalTarget.person)}`
              : `Remove ${removalTarget.ids.length} Selected Employee${removalTarget.ids.length === 1 ? "" : "s"}`
          }
          onClose={() => !deleting && setRemovalTarget(null)}
        >
          <div className="space-y-4">
            <p className="text-sm text-[var(--muted)]">
              {removalTarget.mode === "single"
                ? `${fullName(removalTarget.person)} will be removed from the active directory and their login access revoked immediately. This exit will be preserved in your Annual History reports.`
                : `${removalTarget.ids.length} employee${removalTarget.ids.length === 1 ? "" : "s"} will be removed from the active directory and their login access revoked immediately. Their exits will be preserved in your Annual History reports.`}
            </p>
            <label className="field-label">
              Reason for removal
              <select
                className="field"
                value={removalCategory}
                onChange={(e) => setRemovalCategory(e.target.value)}
              >
                <option value="Termination / Dismissal">Termination / Dismissal</option>
                <option value="Resignation">Resignation</option>
                <option value="Contract Ended">Contract Ended</option>
                <option value="Redundancy / Restructuring">Redundancy / Restructuring</option>
                <option value="Retirement">Retirement</option>
                <option value="Administrative Removal">Administrative Removal</option>
                <option value="Other">Other</option>
              </select>
            </label>
            <label className="field-label">
              Additional notes (optional)
              <textarea
                className="field min-h-[72px]"
                value={removalNote}
                onChange={(e) => setRemovalNote(e.target.value)}
                placeholder="e.g. Policy violation, end of probation, voluntary departure…"
              />
            </label>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button type="button" className="btn ghost slim" disabled={deleting} onClick={() => setRemovalTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn slim !bg-[var(--danger)] !text-white hover:opacity-90"
                disabled={deleting}
                onClick={() => void confirmRemoval()}
              >
                {deleting ? "Removing…" : removalTarget.mode === "single" ? "Remove Employee" : `Remove ${removalTarget.ids.length} Selected`}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function AddEmployee({ onClose, onAdded }: { onClose: () => void; onAdded: (message: string) => void }) {
  const { data, setData } = useWorkspace();
  const [pending, setPending] = useState(false);
  const [modalError, setModalError] = useState("");
  const activeUnits = data.units.filter((unit) => !unit.archived);
  const managers = data.people.filter((person) => person.status !== "separated");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const firstName = String(form.get("firstName") ?? "").trim();
    const lastName = String(form.get("lastName") ?? "").trim();
    const sexRaw = String(form.get("sex") ?? "").trim();
    const sex = sexRaw === "male" || sexRaw === "female" ? sexRaw : undefined;
    const email = String(form.get("email") ?? "").trim();
    const staffId = String(form.get("staffId") ?? "").trim();
    const ghanaCardNumber = String(form.get("ghanaCardNumber") ?? "").trim().toUpperCase().replace(/\s+/g, "");
    const dateOfBirth = String(form.get("dateOfBirth") ?? "").trim() || undefined;
    const title = String(form.get("title") ?? "").trim();
    const unitId = String(form.get("unitId") ?? "").trim();
    const role = String(form.get("role") ?? "employee") as Role;
    const supervisorId = String(form.get("supervisorId") ?? "").trim() || undefined;
    const invite = form.get("invite") === "on";

    if (!firstName || !email || !title || !ghanaCardNumber) {
      setModalError("Please fill in first name, work email, Ghana Card number, and position.");
      return;
    }
    if (!/^GHA-\d{9}-\d$/.test(ghanaCardNumber)) {
      setModalError("Enter a valid Ghana Card number in the format GHA-123456789-0.");
      return;
    }

    setPending(true);
    setModalError("");
    try {
      const res = await fetch("/api/people/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          rows: [{
            staffId: staffId || undefined,
            ghanaCardNumber,
            dateOfBirth,
            firstName,
            lastName,
            sex,
            email,
            title,
            unitId: unitId || "General",
            role,
            supervisorId,
          }],
          invite,
          createMissingUnits: true,
          requireGhanaCard: true,
        }),
      });
      const result = await res.json().catch(() => null);
      if (!res.ok || !result?.ok || !result?.snapshot) {
        // Fallback to direct server action if API route fails unexpectedly
        const fallback = await importPeopleAction([{
          staffId: staffId || undefined,
          ghanaCardNumber,
          dateOfBirth,
          firstName,
          lastName,
          sex,
          email,
          title,
          unitId: unitId || "General",
          role,
          supervisorId,
        }], { invite, createMissingUnits: true, requireGhanaCard: true }).catch(() => null);
        if (fallback?.ok && fallback.snapshot && fallback.imported) {
          setData(fallback.snapshot);
          onAdded(`Added ${firstName} ${lastName}`.trim() + " to the employee directory.");
          return;
        }
        setModalError(result?.error || fallback?.error || "Could not add that employee. Please check the fields and try again.");
        return;
      }
      setData(result.snapshot);
      if (!result.imported) {
        const skipReason = result.skippedDetails?.[0]?.reason;
        setModalError(skipReason || result.error || "This employee already exists in the directory.");
        return;
      }
      onAdded(`Added ${firstName} ${lastName}`.trim() + " to the employee directory.");
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Could not reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal title="Add an employee" onClose={onClose}>
      <form className="grid gap-3 md:grid-cols-2" onSubmit={handleSubmit}>
        {modalError && (
          <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)] md:col-span-2" role="alert">
            {modalError}
          </p>
        )}
        <label className="field-label">Employee Number<input className="field" name="staffId" placeholder="DG-1500 (auto if blank)" /></label>
        <label className="field-label">
          Ghana Card Number <span className="text-[var(--danger)]">*</span>
          <input
            className="field uppercase font-mono"
            name="ghanaCardNumber"
            required
            pattern="[Gg][Hh][Aa]-\d{9}-\d"
            title="Enter a valid Ghana Card number (e.g. GHA-123456789-0)"
            placeholder="GHA-123456789-0"
          />
        </label>
        <label className="field-label">Work Email <span className="text-[var(--danger)]">*</span><input className="field" name="email" type="email" required placeholder="name@company.com" /></label>
        <label className="field-label">First Name <span className="text-[var(--danger)]">*</span><input className="field" name="firstName" required /></label>
        <label className="field-label">Last Name <span className="text-[var(--danger)]">*</span><input className="field" name="lastName" required /></label>
        <label className="field-label">Sex
          <select className="field" name="sex" defaultValue="">
            <option value="">Select sex…</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </label>
        <label className="field-label">
          Date of Birth (for Age &amp; Retirement)
          <input className="field" name="dateOfBirth" type="date" max={new Date().toISOString().slice(0, 10)} />
        </label>
        <label className="field-label">Position<input className="field" name="title" required minLength={2} placeholder="Teller" /></label>
        <label className="field-label">Department
          {activeUnits.length > 0 ? (
            <select className="field" name="unitId" defaultValue={activeUnits[0]?.id ?? ""}>
              {activeUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
            </select>
          ) : (
            <input className="field" name="unitId" placeholder="e.g. Operations" defaultValue="Head Office" />
          )}
        </label>
        <label className="field-label">Workspace role
          <select className="field" name="role" defaultValue="employee">
            <option value="employee">Employee</option>
            <option value="supervisor">Supervisor</option>
            <option value="branch_manager">Branch manager</option>
            <option value="regional_director">Regional director</option>
            <option value="hr">HR</option>
            <option value="auditor">Company Auditor (Read-Only Audit &amp; Tracking)</option>
          </select>
        </label>
        <label className="field-label">Reports to
          <select className="field" name="supervisorId" defaultValue="">
            <option value="">No supervisor yet</option>
            {managers.map((person) => <option key={person.id} value={person.id}>{fullName(person)} · {person.title}</option>)}
          </select>
        </label>
        <label className="inline-flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="invite" defaultChecked /> Prepare a registration link</label>
        <div className="flex items-center gap-2 md:col-span-2">
          <button type="submit" className="btn w-fit" disabled={pending}>{pending ? "Saving…" : "Add employee"}</button>
          <button type="button" className="btn ghost w-fit" disabled={pending} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
