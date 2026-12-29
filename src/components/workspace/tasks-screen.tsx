"use client";

import { useMemo, useState } from "react";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  ListChecks,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { assignTaskAction, deleteTaskAction, updateTaskStatusAction } from "@/lib/actions";
import { useBackgroundJobs } from "@/components/workspace/background-jobs";
import { ExportMenu } from "@/components/workspace/export-menu";
import { Face, LineTabs, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { useProfile } from "@/components/workspace/person-sheet";
import { useWorkspace } from "@/components/workspace/state";
import { ROLE_DISPLAY } from "@/lib/portal";
import { fullName, peopleInScope } from "@/lib/scope";
import type { AssignedTask, Role, TaskCategory, TaskPriority, TaskStatus } from "@/lib/types";

const ASSIGNABLE_ROLE_GROUPS: Array<{ id: Role; label: string; plural: string }> = [
  { id: "institution_admin", label: "Org Admin", plural: "Organization Admins" },
  { id: "hr", label: "HR", plural: "HR Team" },
  { id: "regional_director", label: "Regional Director", plural: "Regional Directors" },
  { id: "branch_manager", label: "Branch Manager", plural: "Branch Managers" },
  { id: "supervisor", label: "Supervisor", plural: "Supervisors" },
  { id: "employee", label: "Employee", plural: "Employees" },
  { id: "auditor", label: "Auditor", plural: "Auditors" },
];

const MANAGER_ROLES = new Set<Role>([
  "institution_admin",
  "hr",
  "regional_director",
  "branch_manager",
  "supervisor",
]);

const SUPERIOR_ROLES: Role[] = [
  "institution_admin",
  "hr",
  "regional_director",
  "branch_manager",
  "supervisor",
];

const PRIORITY_META: Record<TaskPriority, { label: string; cls: string }> = {
  low: { label: "Low", cls: "muted" },
  normal: { label: "Normal", cls: "info" },
  high: { label: "High", cls: "wait" },
  critical: { label: "Critical", cls: "bad" },
};

const CATEGORY_LABEL: Record<TaskCategory, string> = {
  operations: "Operations",
  leadership: "Leadership",
  project: "Project",
  compliance: "Compliance",
  client: "Client Service",
  development: "Development",
};

const STATUS_META: Record<TaskStatus, { label: string; cls: string }> = {
  pending: { label: "Assigned", cls: "wait" },
  in_progress: { label: "In Progress", cls: "info" },
  completed: { label: "Completed", cls: "ok" },
};

export function TasksScreen() {
  const { data, setData, user, orgName } = useWorkspace();
  const { notify } = useBackgroundJobs();
  const openProfile = useProfile();

  const canAssign = SUPERIOR_ROLES.includes(user.role);
  const canSeeOrgAll = user.role === "institution_admin" || user.role === "hr" || user.role === "auditor";
  const scopedPeople = useMemo(
    () => peopleInScope(data, user).filter((p) => p.status !== "separated"),
    [data, user],
  );
  // Superiors can assign tasks to any active position/person across the organisation (admins, regional directors, branch managers, supervisors, staff)
  const allActivePeople = useMemo(
    () => data.people.filter((p) => p.status !== "separated"),
    [data.people],
  );
  const assignPool = canAssign ? allActivePeople : scopedPeople;
  const scopedPersonIds = useMemo(() => new Set(scopedPeople.map((p) => p.id)), [scopedPeople]);
  const allTasks = useMemo(() => data.tasks ?? [], [data.tasks]);

  const myTasks = useMemo(
    () => allTasks.filter((t) => user.personId && t.assigneePersonId === user.personId),
    [allTasks, user.personId],
  );

  const teamTasks = useMemo(
    () =>
      allTasks.filter(
        (t) => t.assignedByUserId === user.id || scopedPersonIds.has(t.assigneePersonId),
      ),
    [allTasks, scopedPersonIds, user.id],
  );

  const [tab, setTab] = useState("mine");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "in_progress" | "completed" | "overdue">("all");
  const [search, setSearch] = useState("");
  const [showAssignForm, setShowAssignForm] = useState(false);

  // Assign Task Form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<TaskCategory>("operations");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [dueDate, setDueDate] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "all" | "managers">("all");
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Task completion note modal / inline state
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [completionNote, setCompletionNote] = useState("");
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);

  const assignablePeople = useMemo(() => {
    const q = assigneeSearch.trim().toLowerCase();
    return assignPool
      .filter((p) => {
        if (unitFilter && p.unitId !== unitFilter) return false;
        if (roleFilter === "managers" && !MANAGER_ROLES.has(p.role)) return false;
        if (roleFilter !== "all" && roleFilter !== "managers" && p.role !== roleFilter) return false;
        if (!q) return true;
        const unitName = data.units.find((u) => u.id === p.unitId)?.name ?? "";
        const roleName = ROLE_DISPLAY[p.role] ?? p.role;
        return `${p.firstName} ${p.lastName} ${p.title} ${p.email} ${roleName} ${unitName}`.toLowerCase().includes(q);
      })
      .sort((a, b) => fullName(a).localeCompare(fullName(b)));
  }, [assignPool, assigneeSearch, data.units, roleFilter, unitFilter]);

  function toggleGroupIds(ids: string[]) {
    if (ids.length === 0) return;
    const allIn = ids.every((id) => selectedAssignees.includes(id));
    setSelectedAssignees((prev) =>
      allIn ? prev.filter((id) => !ids.includes(id)) : [...new Set([...prev, ...ids])],
    );
  }

  const activeUnits = useMemo(() => {
    const unitIds = new Set(assignPool.map((p) => p.unitId));
    return data.units.filter((u) => !u.archived && unitIds.has(u.id));
  }, [assignPool, data.units]);

  const visibleList = useMemo(() => {
    const source = tab === "mine" ? myTasks : tab === "org" && canSeeOrgAll ? allTasks : teamTasks;
    const q = search.trim().toLowerCase();
    return source.filter((t) => {
      const isOverdue = t.status !== "completed" && Boolean(t.dueDate && t.dueDate < todayIso);
      if (statusFilter === "overdue" && !isOverdue) return false;
      if (statusFilter !== "all" && statusFilter !== "overdue" && t.status !== statusFilter) return false;
      if (!q) return true;
      const assignee = data.people.find((p) => p.id === t.assigneePersonId);
      const unit = data.units.find((u) => u.id === (t.unitId ?? assignee?.unitId));
      return `${t.title} ${t.description} ${t.category} ${t.assignedByName} ${fullName(assignee)} ${unit?.name ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [allTasks, canSeeOrgAll, data.people, data.units, myTasks, search, statusFilter, tab, teamTasks, todayIso]);

  // Team execution scoreboard (real activity stats that feed succession & talent automatically)
  const teamScoreboard = useMemo(() => {
    const rows = scopedPeople.map((person) => {
      const mine = allTasks.filter((t) => t.assigneePersonId === person.id);
      const done = mine.filter((t) => t.status === "completed");
      const onTime = done.filter((t) => t.onTime !== false);
      const open = mine.filter((t) => t.status !== "completed");
      const rate = mine.length > 0 ? Math.round((done.length / mine.length) * 100) : null;
      const onTimeRate = done.length > 0 ? Math.round((onTime.length / done.length) * 100) : null;
      return { person, total: mine.length, done: done.length, open: open.length, rate, onTimeRate };
    });
    return rows
      .filter((r) => r.total > 0)
      .sort((a, b) => (b.done - a.done) || ((b.rate ?? 0) - (a.rate ?? 0)));
  }, [allTasks, scopedPeople]);

  const metricSource = tab === "mine" ? myTasks : canSeeOrgAll && tab === "org" ? allTasks : teamTasks;
  const completedCount = metricSource.filter((t) => t.status === "completed").length;
  const inProgressCount = metricSource.filter((t) => t.status === "in_progress").length;
  const openCount = metricSource.filter((t) => t.status !== "completed").length;
  const overdueCount = metricSource.filter((t) => t.status !== "completed" && Boolean(t.dueDate && t.dueDate < todayIso)).length;
  const onTimeCompleted = metricSource.filter((t) => t.status === "completed" && t.onTime !== false).length;
  const completionPct = metricSource.length > 0 ? Math.round((completedCount / metricSource.length) * 100) : 0;

  async function handleAssignSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await assignTaskAction({
      title,
      description,
      assigneePersonIds: selectedAssignees,
      category,
      priority,
      dueDate: dueDate || undefined,
    });
    setSubmitting(false);
    if (!res.ok || !res.snapshot) {
      setFeedback({ tone: "err", text: res.error ?? "Could not assign task." });
      return;
    }
    setData(res.snapshot);
    setTitle("");
    setDescription("");
    setDueDate("");
    setSelectedAssignees([]);
    setShowAssignForm(false);
    const doneMsg = `Assigned task to ${res.created} team member${res.created === 1 ? "" : "s"}. They have been notified immediately.`;
    setFeedback({ tone: "ok", text: doneMsg });
    notify({ title: "Task assigned", detail: doneMsg, tone: "ok", href: "/app/tasks", hrefLabel: "View Tasks" });
  }

  async function handleStatusChange(task: AssignedTask, nextStatus: TaskStatus, note?: string) {
    if (busyTaskId) return;
    setBusyTaskId(task.id);
    setFeedback(null);
    const res = await updateTaskStatusAction(task.id, nextStatus, note);
    setBusyTaskId(null);
    if (!res.ok || !res.snapshot) {
      setFeedback({ tone: "err", text: res.error ?? "Could not update task status." });
      return;
    }
    setData(res.snapshot);
    setCompletingTaskId(null);
    setCompletionNote("");
    if (nextStatus === "completed") {
      const doneMsg = `Marked "${task.title}" completed. ${task.assignedByName || "Your superior"} has been notified automatically.`;
      setFeedback({ tone: "ok", text: doneMsg });
      notify({ title: "Task marked completed", detail: doneMsg, tone: "ok" });
    } else if (nextStatus === "in_progress") {
      setFeedback({ tone: "ok", text: `Started "${task.title}". Your superior can now see it is in progress.` });
    } else {
      setFeedback({ tone: "ok", text: `Reopened "${task.title}".` });
    }
  }

  async function handleDelete(task: AssignedTask) {
    if (busyTaskId) return;
    if (!(await confirmDialog(`Delete task "${task.title}"?`))) return;
    setBusyTaskId(task.id);
    const res = await deleteTaskAction(task.id);
    setBusyTaskId(null);
    if (!res.ok || !res.snapshot) {
      setFeedback({ tone: "err", text: res.error ?? "Could not delete task." });
      return;
    }
    setData(res.snapshot);
    setFeedback({ tone: "ok", text: `Deleted "${task.title}".` });
  }

  const tabs = [
    { id: "mine", label: `My Tasks (${myTasks.filter((t) => t.status !== "completed").length})` },
    ...(canAssign ? [{ id: "team", label: `Team & Assigned (${teamTasks.length})` }] : []),
    ...(canSeeOrgAll ? [{ id: "org", label: `Entire Organization (${allTasks.length})` }] : []),
  ];

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<ListChecks size={22} />}
        title="Tasks & Activity Tracker"
        subtitle="Superiors assign task and track progress. Completed work automatically feeds performance, talent, and succession readiness."
        actions={
          <>
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-tasks`,
                sheetName: "Tasks",
                headers: ["Task", "Assignee", "Assigned By", "Category", "Priority", "Status", "Due Date", "Completed At", "On Time", "Completion Note"],
                rows: visibleList.map((t) => [
                  t.title,
                  fullName(data.people.find((p) => p.id === t.assigneePersonId)),
                  t.assignedByName,
                  CATEGORY_LABEL[t.category] ?? t.category,
                  t.priority,
                  t.status,
                  t.dueDate ?? "",
                  t.completedAt ? t.completedAt.slice(0, 10) : "",
                  t.status === "completed" ? (t.onTime !== false ? "Yes" : "Late") : "",
                  t.completionNote ?? "",
                ]),
              })}
            />
            {canAssign && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setShowAssignForm((v) => !v);
                  setFeedback(null);
                }}
              >
                <Plus size={15} /> {showAssignForm ? "Close Assign Form" : "Assign Task"}
              </button>
            )}
          </>
        }
      />

      <StatTiles
        items={[
          { label: "Open Tasks", value: String(openCount), tone: "blue" },
          { label: "In Progress", value: String(inProgressCount), tone: "teal" },
          {
            label: "Completed",
            value: metricSource.length > 0 ? `${completedCount} (${completionPct}%)` : "0",
            tone: "green",
          },
          {
            label: overdueCount > 0 ? "Overdue" : "On-Time Delivery",
            value:
              overdueCount > 0
                ? String(overdueCount)
                : completedCount > 0
                  ? `${Math.round((onTimeCompleted / completedCount) * 100)}%`
                  : "—",
            tone: overdueCount > 0 ? "red" : "amber",
          },
        ]}
      />

      <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--primary)]/25 bg-[var(--primary)]/6 px-4 py-3 text-xs text-[var(--ink)]">
        <Sparkles size={15} className="mt-0.5 shrink-0 text-[var(--primary)]" />
        <p>
          <strong>Live Activity Engine:</strong> Every task assigned and completed here automatically builds real work evidence for{" "}
          <strong>Succession Planning (AI Random Selector)</strong>, <strong>Talent Management placement</strong>, and{" "}
          <strong>Employee Profiles</strong> — no synthetic scores, only real platform activity.
        </p>
      </div>

      <FlashBanner
        tone={feedback?.tone === "err" ? "error" : "success"}
        message={feedback?.text ?? ""}
        onClose={() => setFeedback(null)}
      />

      {/* Assign Task Drawer / Panel for Superiors */}
      {canAssign && showAssignForm && (
        <Panel title="Assign a New Task to Staff" icon={<Plus size={16} />}>
          <form onSubmit={handleAssignSubmit} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <label className="field-label md:col-span-2">
                Task Title
                <input
                  className="field"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Complete Q3 branch risk audit reconciliation"
                />
              </label>
              <label className="field-label md:col-span-2">
                Instructions / Deliverable
                <textarea
                  rows={2}
                  className="field"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what done looks like so the assignee knows what to deliver..."
                />
              </label>
              <label className="field-label">
                Category
                <select
                  className="field"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TaskCategory)}
                >
                  <option value="operations">Operations</option>
                  <option value="leadership">Leadership Assignment</option>
                  <option value="project">Project Delivery</option>
                  <option value="compliance">Compliance &amp; Audit</option>
                  <option value="client">Client / Stakeholder Service</option>
                  <option value="development">Growth &amp; Development</option>
                </select>
              </label>
              <label className="field-label">
                Priority
                <select
                  className="field"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </label>
              <label className="field-label">
                Due Date (optional)
                <input
                  type="date"
                  className="field"
                  value={dueDate}
                  min={todayIso}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </label>
              <label className="field-label">
                Filter by Unit / Department
                <select
                  className="field"
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value)}
                >
                  <option value="">All units ({assignPool.length} staff)</option>
                  {activeUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label md:col-span-2">
                Filter by Position / Role
                <select
                  className="field"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as Role | "all" | "managers")}
                >
                  <option value="all">All Positions &amp; Roles ({assignPool.length})</option>
                  <option value="managers">
                    All Leadership &amp; Managers ({assignPool.filter((p) => MANAGER_ROLES.has(p.role)).length})
                  </option>
                  {ASSIGNABLE_ROLE_GROUPS.map((g) => {
                    const count = assignPool.filter((p) => p.role === g.id).length;
                    return (
                      <option key={g.id} value={g.id}>
                        {g.plural} ({count})
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>

            {/* Quick-Assign by Role / Position Group + Multi-select Individual Picker */}
            <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-3.5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--primary)]">
                    Quick-Assign by Position / Role Group
                  </span>
                  {selectedAssignees.length > 0 && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--danger)]"
                      onClick={() => setSelectedAssignees([])}
                    >
                      Clear all ({selectedAssignees.length})
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(() => {
                    const managerIds = assignPool.filter((p) => MANAGER_ROLES.has(p.role)).map((p) => p.id);
                    const allManagersOn = managerIds.length > 0 && managerIds.every((id) => selectedAssignees.includes(id));
                    return managerIds.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => toggleGroupIds(managerIds)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                          allManagersOn
                            ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                            : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--primary)]/60"
                        }`}
                      >
                        {allManagersOn ? "✓ " : "+ "}All Managers &amp; Admins ({managerIds.length})
                      </button>
                    ) : null;
                  })()}
                  {ASSIGNABLE_ROLE_GROUPS.map((group) => {
                    const groupIds = assignPool.filter((p) => p.role === group.id).map((p) => p.id);
                    if (groupIds.length === 0) return null;
                    const allIn = groupIds.every((id) => selectedAssignees.includes(id));
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => toggleGroupIds(groupIds)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                          allIn
                            ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                            : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--primary)]/60"
                        }`}
                      >
                        {allIn ? "✓ " : "+ "}{group.plural} ({groupIds.length})
                      </button>
                    );
                  })}
                  {assignPool.length > 0 && (
                    <button
                      type="button"
                      onClick={() => toggleGroupIds(assignPool.map((p) => p.id))}
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                        assignPool.every((p) => selectedAssignees.includes(p.id))
                          ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                          : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--primary)]/60"
                      }`}
                    >
                      {assignPool.every((p) => selectedAssignees.includes(p.id)) ? "✓ " : "+ "}Everyone ({assignPool.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5">
                <span className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                  Or Pick Specific Individuals ({selectedAssignees.length} selected)
                </span>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <div className="search-field w-full min-w-0 flex-1 sm:w-64 sm:min-w-[14rem]">
                    <Search size={14} className="search-field-icon" />
                    <input
                      value={assigneeSearch}
                      onChange={(e) => setAssigneeSearch(e.target.value)}
                      placeholder="Search by name, role, unit…"
                    />
                    {assigneeSearch && (
                      <button
                        type="button"
                        className="search-field-clear"
                        aria-label="Clear staff search"
                        onClick={() => setAssigneeSearch("")}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn ghost slim"
                    onClick={() => toggleGroupIds(assignablePeople.map((p) => p.id))}
                  >
                    {assignablePeople.length > 0 && assignablePeople.every((p) => selectedAssignees.includes(p.id))
                      ? "Clear Filtered"
                      : "Select All Shown"}
                  </button>
                </div>
              </div>

              <div className="grid max-h-56 gap-2 overflow-y-auto pt-1 sm:grid-cols-2 lg:grid-cols-3">
                {assignablePeople.map((person) => {
                  const checked = selectedAssignees.includes(person.id);
                  const unitName = data.units.find((u) => u.id === person.unitId)?.name ?? "";
                  const roleLabel = ROLE_DISPLAY[person.role] ?? person.role.replaceAll("_", " ");
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() =>
                        setSelectedAssignees((prev) =>
                          prev.includes(person.id) ? prev.filter((id) => id !== person.id) : [...prev, person.id],
                        )
                      }
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                        checked
                          ? "border-[var(--primary)] bg-[var(--primary)]/10"
                          : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <Face name={fullName(person)} src={person.avatarDataUrl} sex={person.sex} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-semibold text-[var(--ink)]">{fullName(person)}</p>
                          <span className="shrink-0 rounded-md bg-[var(--bg)] px-1.5 py-0.5 text-[0.6rem] font-bold text-[var(--primary)]">
                            {roleLabel}
                          </span>
                        </div>
                        <p className="truncate text-[0.68rem] text-[var(--muted)]">
                          {person.title}{unitName ? ` · ${unitName}` : ""}
                        </p>
                      </div>
                      {checked && <Check size={14} className="shrink-0 text-[var(--primary)]" />}
                    </button>
                  );
                })}
                {assignablePeople.length === 0 && (
                  <p className="col-span-full py-3 text-center text-xs text-[var(--muted)]">
                    No active employees match this filter. Import or add staff first.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn ghost" onClick={() => setShowAssignForm(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn"
                disabled={submitting || title.trim().length < 3 || selectedAssignees.length === 0}
              >
                {submitting ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                {submitting
                  ? "Assigning..."
                  : `Assign to ${selectedAssignees.length || 0} Employee${selectedAssignees.length === 1 ? "" : "s"}`}
              </button>
            </div>
          </form>
        </Panel>
      )}

      <LineTabs value={tab} onChange={setTab} tabs={tabs} />

      {/* Search & Status Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "pending", label: "Assigned" },
              { id: "in_progress", label: "In Progress" },
              { id: "completed", label: "Completed" },
              { id: "overdue", label: `Overdue${overdueCount > 0 ? ` (${overdueCount})` : ""}` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === f.id
                  ? "bg-[var(--primary)] text-white"
                  : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="search-field w-full min-w-0 flex-1 sm:min-w-[16rem] sm:max-w-sm">
          <Search size={15} className="search-field-icon" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, assignee, unit…"
          />
          {search && (
            <button
              type="button"
              className="search-field-clear"
              aria-label="Clear task search"
              onClick={() => setSearch("")}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-4 lg:grid-cols-[1.55fr_0.85fr]">
        <section className="space-y-3">
          {visibleList.map((task) => {
            const assignee = data.people.find((p) => p.id === task.assigneePersonId);
            const unit = data.units.find((u) => u.id === (task.unitId ?? assignee?.unitId));
            const isOverdue = task.status !== "completed" && Boolean(task.dueDate && task.dueDate < todayIso);
            const isMine = Boolean(user.personId && user.personId === task.assigneePersonId);
            const canManage = canAssign && (task.assignedByUserId === user.id || scopedPersonIds.has(task.assigneePersonId));
            const canAct = isMine || canManage;
            const isCompleting = completingTaskId === task.id;
            const busy = busyTaskId === task.id;

            return (
              <article
                key={task.id}
                className={`glass rounded-2xl border p-4 transition ${
                  task.status === "completed"
                    ? "border-[var(--success)]/30"
                    : isOverdue
                      ? "border-[var(--danger)]/40"
                      : "border-[var(--line)]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`pill ${STATUS_META[task.status].cls}`}>{STATUS_META[task.status].label}</span>
                      <span className={`pill ${PRIORITY_META[task.priority].cls}`}>{PRIORITY_META[task.priority].label}</span>
                      <span className="pill muted">{CATEGORY_LABEL[task.category] ?? task.category}</span>
                      {isOverdue && (
                        <span className="pill bad inline-flex items-center gap-1">
                          <AlertTriangle size={11} /> Overdue
                        </span>
                      )}
                      {task.status === "completed" && task.dueDate && (
                        <span className={`pill ${task.onTime !== false ? "ok" : "wait"}`}>
                          {task.onTime !== false ? "Delivered on time" : "Delivered late"}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-[var(--ink)]">{task.title}</h3>
                    {task.description && <p className="text-sm text-[var(--muted)]">{task.description}</p>}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-[var(--muted)]">
                      {assignee && (
                        <button
                          type="button"
                          onClick={() => openProfile(assignee.id)}
                          className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)] hover:text-[var(--primary)]"
                        >
                          <Face name={fullName(assignee)} src={assignee.avatarDataUrl} size={20} />
                          <span>{fullName(assignee)}</span>
                          {unit && <span className="font-normal text-[var(--muted)]">· {unit.name}</span>}
                        </button>
                      )}
                      <span>Assigned by <strong className="text-[var(--ink)]">{task.assignedByName || "Manager"}</strong></span>
                      {task.dueDate && (
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays size={12} /> Due {task.dueDate}
                        </span>
                      )}
                      {task.completedAt && (
                        <span className="inline-flex items-center gap-1 text-[var(--success)]">
                          <CheckCircle2 size={12} /> Completed {task.completedAt.slice(0, 10)}
                        </span>
                      )}
                    </div>

                    {task.completionNote && (
                      <div className="mt-2 rounded-xl border border-[var(--success)]/25 bg-[var(--success)]/8 px-3 py-2 text-xs text-[var(--ink)]">
                        <strong className="text-[var(--success)]">Completion note:</strong> {task.completionNote}
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  {canAct && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {task.status === "pending" && (
                        <button
                          type="button"
                          className="btn ghost slim"
                          disabled={busy}
                          onClick={() => void handleStatusChange(task, "in_progress")}
                        >
                          {busy ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                          Start
                        </button>
                      )}
                      {task.status !== "completed" && !isCompleting && (
                        <button
                          type="button"
                          className="btn slim"
                          disabled={busy}
                          onClick={() => {
                            setCompletingTaskId(task.id);
                            setCompletionNote("");
                          }}
                        >
                          <CheckCircle2 size={14} /> Mark Completed
                        </button>
                      )}
                      {task.status === "completed" && (
                        <button
                          type="button"
                          className="btn ghost slim"
                          disabled={busy}
                          onClick={() => void handleStatusChange(task, "in_progress")}
                        >
                          <RotateCcw size={13} /> Reopen
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          className="btn ghost slim !text-[var(--danger)]"
                          disabled={busy}
                          aria-label={`Delete task ${task.title}`}
                          onClick={() => void handleDelete(task)}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Inline Completion Note Confirmation */}
                {isCompleting && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleStatusChange(task, "completed", completionNote);
                    }}
                    className="mt-3 flex flex-col gap-2 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary)]/6 p-3 sm:flex-row sm:items-center"
                  >
                    <input
                      className="field flex-1 text-sm"
                      placeholder="Optional completion note for your superior (e.g. report uploaded, reconciled 100%)..."
                      value={completionNote}
                      onChange={(e) => setCompletionNote(e.target.value)}
                      autoFocus
                    />
                    <div className="flex gap-1.5">
                      <button type="submit" className="btn slim" disabled={busy}>
                        {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={14} />}
                        Confirm Completed
                      </button>
                      <button
                        type="button"
                        className="btn ghost slim"
                        onClick={() => {
                          setCompletingTaskId(null);
                          setCompletionNote("");
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}

          {visibleList.length === 0 && (
            <div className="glass rounded-2xl border border-dashed border-[var(--line)] p-8 text-center">
              <Clock size={26} className="mx-auto text-[var(--muted)]" />
              <h3 className="mt-2 text-sm font-bold text-[var(--ink)]">
                {tab === "mine" ? "No tasks assigned to you right now" : "No tasks recorded yet"}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-[var(--muted)]">
                {canAssign
                  ? "Use Assign Task above to delegate operational, project, or leadership work to your team. Every completed task feeds real data into succession planning and talent reviews."
                  : "When your supervisor or manager assigns tasks to you, they will appear here so you can track progress and mark them done."}
              </p>
              {canAssign && !showAssignForm && (
                <button type="button" className="btn slim mt-4" onClick={() => setShowAssignForm(true)}>
                  <Plus size={14} /> Assign First Task
                </button>
              )}
            </div>
          )}
        </section>

        {/* Right Sidebar: Live Execution & Succession Feed Tracker */}
        <aside className="space-y-4">
          <Panel title="Assigned Team Task & Execution" icon={<Users size={15} />}>
            <p className="mb-3 text-xs text-[var(--muted)]">
              Real delivery metrics tracked from assigned tasks. These numbers automatically feed succession candidate scoring.
            </p>
            {teamScoreboard.length > 0 ? (
              <div className="space-y-2.5">
                {teamScoreboard.map((row) => (
                  <button
                    key={row.person.id}
                    type="button"
                    onClick={() => openProfile(row.person.id)}
                    className="flex w-full items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-left transition hover:border-[var(--primary)]"
                  >
                    <Face name={fullName(row.person)} src={row.person.avatarDataUrl} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[var(--ink)]">{fullName(row.person)}</p>
                      <p className="truncate text-[0.68rem] text-[var(--muted)]">
                        {row.done}/{row.total} completed{row.onTimeRate !== null ? ` · ${row.onTimeRate}% on-time` : ""}
                      </p>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
                        <div
                          className="h-full rounded-full bg-[var(--primary)] transition-all"
                          style={{ width: `${row.rate ?? 0}%` }}
                        />
                      </div>
                    </div>
                    <span className={`pill ${(row.rate ?? 0) >= 80 ? "ok" : (row.rate ?? 0) >= 50 ? "info" : "wait"}`}>
                      {row.rate ?? 0}%
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--muted)]">
                No staff task activity yet. Once superiors assign tasks and employees complete them, live reliability rankings appear here automatically.
              </p>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}
