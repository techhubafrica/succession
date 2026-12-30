"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  Copy,
  Edit3,
  GitBranch,
  Globe2,
  History,
  ListChecks,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Network,
  Phone,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useBackgroundJobs } from "@/components/workspace/background-jobs";
import { Face } from "@/components/workspace/console";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { TransferForm } from "@/components/workspace/suite-screens";
import {
  assignTaskAction,
  giveKudoAction,
  sendMessageAction,
  separatePersonAction,
  updatePersonAction,
} from "@/lib/actions";
import { can } from "@/lib/permissions";
import { formatScore, gradeFromScore, weightedScore } from "@/lib/performance-engine";
import { fullName, peopleInScope, resolvePlacement } from "@/lib/scope";
import { EmployeeCvCard } from "@/components/workspace/retirement-alerts";
import { computeRetirementProfile, DEFAULT_RETIREMENT_AGE } from "@/lib/retirement";
import { useWorkspace } from "@/components/workspace/state";
import type { Role } from "@/lib/types";

const ProfileContext = createContext<(id: string) => void>(() => {});

export function useProfile() {
  return useContext(ProfileContext);
}

export function ProfileHost({ children }: { children: ReactNode }) {
  const [personId, setPersonId] = useState("");
  return (
    <ProfileContext.Provider value={setPersonId}>
      {children}
      {personId && <PersonSheet personId={personId} onClose={() => setPersonId("")} />}
    </ProfileContext.Provider>
  );
}

type ProfileTab = "overview" | "actions" | "edit" | "transfer";

const EDITABLE_ROLES: { value: Role; label: string }[] = [
  { value: "employee", label: "Employee" },
  { value: "supervisor", label: "Supervisor" },
  { value: "branch_manager", label: "Branch Manager" },
  { value: "regional_director", label: "Regional Director" },
  { value: "hr", label: "HR Officer / Manager" },
  { value: "auditor", label: "Auditor" },
  { value: "institution_admin", label: "Institution Admin" },
];

const KUDO_BADGES = ["Leadership", "Teamwork", "Excellence", "Customer Care", "Integrity", "Innovation"];

export function PersonSheet({ personId, onClose }: { personId: string; onClose: () => void }) {
  const { data, setData, user, pack } = useWorkspace();
  const { runJob } = useBackgroundJobs();
  const open = useProfile();
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<ProfileTab>("overview");
  const [copiedPortal, setCopiedPortal] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Quick action states
  const [actionMsg, setActionMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [quickDm, setQuickDm] = useState("");
  const [sendingDm, setSendingDm] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [kudoBadge, setKudoBadge] = useState(KUDO_BADGES[0]);
  const [kudoText, setKudoText] = useState("");
  const [kudoPoints, setKudoPoints] = useState(25);
  const [sendingKudo, setSendingKudo] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState<"low" | "normal" | "high" | "critical">("normal");
  const [taskDue, setTaskDue] = useState("");
  const [assigningTask, setAssigningTask] = useState(false);
  const [removing, setRemoving] = useState(false);

  // Edit profile states
  const person = data.people.find((item) => item.id === personId);
  const [editFirst, setEditFirst] = useState(person?.firstName ?? "");
  const [editLast, setEditLast] = useState(person?.lastName ?? "");
  const [editGhanaCard, setEditGhanaCard] = useState(person?.ghanaCardNumber ?? "");
  const [editDob, setEditDob] = useState(person?.dateOfBirth ?? "");
  const [editSex, setEditSex] = useState<"male" | "female" | "">(person?.sex ?? "");
  const [editTitle, setEditTitle] = useState(person?.title ?? "");
  const [editEmail, setEditEmail] = useState(person?.email ?? "");
  const [editPhone, setEditPhone] = useState(person?.phone ?? "");
  const [editRole, setEditRole] = useState<Role>(person?.role ?? "employee");
  const [editStatus, setEditStatus] = useState<"active" | "probation" | "leave" | "separated">(person?.status ?? "active");
  const [editPotential, setEditPotential] = useState<1 | 2 | 3>(person?.potential ?? 2);
  const [editSupervisor, setEditSupervisor] = useState(person?.supervisorId ?? "");
  const [editSkills, setEditSkills] = useState((person?.skills ?? []).join(", "));
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!actionMsg) return;
    const timer = window.setTimeout(() => setActionMsg(null), 5000);
    return () => window.clearTimeout(timer);
  }, [actionMsg]);

  useEffect(() => {
    if (!person) return;
    setEditFirst(person.firstName);
    setEditLast(person.lastName);
    setEditGhanaCard(person.ghanaCardNumber ?? "");
    setEditDob(person.dateOfBirth ?? "");
    setEditSex(person.sex ?? "");
    setEditTitle(person.title);
    setEditEmail(person.email);
    setEditPhone(person.phone ?? "");
    setEditRole(person.role);
    setEditStatus(person.status);
    setEditPotential(person.potential);
    setEditSupervisor(person.supervisorId ?? "");
    setEditSkills((person.skills ?? []).join(", "));
    setActionMsg(null);
    setQuickDm("");
    setKudoText("");
    setTab("overview");
  }, [person]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const supervisorCandidates = useMemo(
    () =>
      peopleInScope(data, user)
        .filter((p) => p.id !== personId && p.status !== "separated")
        .sort((a, b) => fullName(a).localeCompare(fullName(b))),
    [data, personId, user],
  );

  if (!person || !mounted) return null;

  const unit = data.units.find((item) => item.id === person.unitId);
  const placement = resolvePlacement(data, person, pack);
  const supervisor = data.people.find((item) => item.id === person.supervisorId);
  const reports = data.people.filter((item) => item.supervisorId === person.id && item.status !== "separated");
  const account = data.users.find((u) => u.personId === person.id || u.email.toLowerCase() === person.email.toLowerCase());
  const pendingInvite = (data.invites ?? []).find(
    (inv) => inv.status === "pending" && inv.email.toLowerCase() === person.email.toLowerCase(),
  );
  const personKpis = data.kpis.filter((k) => k.personId === person.id);
  const kpiScore = personKpis.length ? weightedScore(personKpis) : null;
  const personTasks = (data.tasks ?? []).filter((t) => t.assigneePersonId === person.id);
  const tasksDone = personTasks.filter((t) => t.status === "completed").length;
  const openLeaves = data.requests.filter(
    (r) => r.personId === person.id && ["submitted", "in_review", "in_progress"].includes(r.status),
  ).length;
  const benchRoles = data.roles.filter((r) => r.successors.some((s) => s.personId === person.id));
  const heldRoles = data.roles.filter((r) => r.holderId === person.id);
  const tone = person.status === "active" ? "ok" : person.status === "separated" ? "bad" : "wait";

  const canAssignTask = ["institution_admin", "hr", "regional_director", "branch_manager", "supervisor"].includes(user.role) && person.status !== "separated";

  const canEdit = can(user.role, "people.edit") || can(user.role, "people.import") || can(user.role, "org.manage");
  const canInvite = can(user.role, "invites.manage") || can(user.role, "people.edit");
  const canMessage = can(user.role, "messages.use") && account?.id !== user.id && person.id !== user.personId;
  const canRemove =
    can(user.role, "people.remove") &&
    person.status !== "separated" &&
    (person.id !== user.personId || (user.role === "institution_admin" && person.role !== "institution_admin"));
  const messageTargetId = account && !account.blocked ? account.id : `person:${person.id}`;

  async function handleQuickMessage(event: React.FormEvent) {
    event.preventDefault();
    if (!quickDm.trim() || sendingDm) return;
    setSendingDm(true);
    setActionMsg(null);
    const res = await sendMessageAction({
      audience: "team",
      toUserIds: [messageTargetId],
      body: quickDm.trim(),
    });
    setSendingDm(false);
    if (!res.ok || !res.snapshot) {
      setActionMsg({ tone: "err", text: res.error ?? "Could not send message." });
    } else {
      setData(res.snapshot);
      setQuickDm("");
      setActionMsg({
        tone: "ok",
        text: account
          ? `Direct message sent to ${fullName(person)}.`
          : `Message queued for ${fullName(person)} — it will appear in their inbox as soon as they activate their invite.`,
      });
    }
  }

  async function handleSendInvite() {
    if (inviting || !person) return;
    setInviting(true);
    setActionMsg(null);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const targetName = fullName(person);
    const targetEmail = person.email;
    const targetPersonId = person.id;
    try {
      const res = await runJob({
        title: `Sending invite to ${targetName}`,
        detail: `Dispatching to ${targetEmail} in background — you can close this dialog.`,
        href: "/app/invites",
        hrefLabel: "Open Invitations",
        work: async () => {
          const response = await fetch("/api/invites/dispatch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            cache: "no-store",
            body: JSON.stringify({
              action: "singlePerson",
              personId: targetPersonId,
              origin,
            }),
          });
          const json = await response.json().catch(() => null);
          if (json?.invites) setData({ ...data, invites: json.invites });
          return json;
        },
        onSuccess: (json) => {
          if (!json?.ok) {
            return { title: `Invite to ${targetName} failed`, detail: json?.error ?? "Could not send invite.", tone: "err" };
          }
          if (json.emailed) {
            const sec = json.durationMs ? ` (${(json.durationMs / 1000).toFixed(1)}s)` : "";
            return {
              title: `Invitation sent to ${targetName}`,
              detail: `Delivered to ${targetEmail}${json.fromEmail ? ` via ${json.fromEmail}` : ""}${sec}`,
              tone: "ok",
            };
          }
          if (json.failures?.[0]?.reason) {
            return { title: `Delivery failed for ${targetEmail}`, detail: json.failures[0].reason, tone: "err" };
          }
          return { title: `Invite link prepared for ${targetName}`, detail: "Connect Email & SMTP in Settings to auto-email.", tone: "info" };
        },
      });
      setInviting(false);
      if (!res?.ok) {
        setActionMsg({ tone: "err", text: res?.error ?? "Could not prepare invitation." });
      } else {
        const sec = res.durationMs ? ` in ${(res.durationMs / 1000).toFixed(1)}s` : "";
        setActionMsg({
          tone: res.failed > 0 && !res.emailed ? "err" : "ok",
          text: res.emailed
            ? `Invitation link emailed directly to ${targetEmail}${res.fromEmail ? ` from ${res.fromEmail}` : ""}${sec}!`
            : res.failures?.[0]?.reason
              ? `Delivery failed: ${res.failures[0].reason}`
              : `Invitation link prepared for ${targetEmail}. Copy Invite Link below or connect SMTP to auto-email.`,
        });
      }
    } catch {
      setInviting(false);
      setActionMsg({ tone: "err", text: "Network error while sending invitation." });
    }
  }

  async function handleSendKudo(event: React.FormEvent) {
    event.preventDefault();
    if (!kudoText.trim() || sendingKudo || !person) return;
    setSendingKudo(true);
    setActionMsg(null);
    const res = await giveKudoAction(person.id, kudoBadge, kudoText.trim(), kudoPoints);
    setSendingKudo(false);
    if (!res.ok || !res.snapshot) {
      setActionMsg({ tone: "err", text: res.error ?? "Could not send recognition." });
    } else {
      setData(res.snapshot);
      setKudoText("");
      setActionMsg({ tone: "ok", text: `Awarded "${kudoBadge}" (+${kudoPoints} pts) recognition to ${fullName(person)}!` });
    }
  }

  async function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!person || savingEdit) return;
    setSavingEdit(true);
    setActionMsg(null);
    const res = await updatePersonAction({
      personId: person.id,
      firstName: editFirst,
      lastName: editLast,
      ghanaCardNumber: editGhanaCard,
      dateOfBirth: editDob,
      sex: editSex,
      title: editTitle,
      email: editEmail,
      phone: editPhone,
      role: editRole,
      status: editStatus,
      potential: editPotential,
      supervisorId: editSupervisor,
      skills: editSkills.split(",").map((s) => s.trim()).filter(Boolean),
    });
    setSavingEdit(false);
    if (!res.ok || !res.snapshot) {
      setActionMsg({ tone: "err", text: res.error ?? "Could not update employee profile." });
    } else {
      setData(res.snapshot);
      setActionMsg({ tone: "ok", text: `Saved updates for ${editFirst} ${editLast} across directory and all dashboards.` });
    }
  }

  async function handleAssignQuickTask(event: React.FormEvent) {
    event.preventDefault();
    if (!taskTitle.trim() || assigningTask || !person) return;
    setAssigningTask(true);
    setActionMsg(null);
    const res = await assignTaskAction({
      title: taskTitle.trim(),
      assigneePersonIds: [person.id],
      priority: taskPriority,
      dueDate: taskDue || undefined,
    });
    setAssigningTask(false);
    if (!res.ok || !res.snapshot) {
      setActionMsg({ tone: "err", text: res.error ?? "Could not assign task." });
    } else {
      setData(res.snapshot);
      setTaskTitle("");
      setTaskDue("");
      setActionMsg({ tone: "ok", text: `Task assigned to ${fullName(person)}. They have been notified.` });
    }
  }

  async function handleSeparate() {
    if (!person || removing) return;
    const ok = await confirmDialog({
      title: `Remove ${fullName(person)}?`,
      message: `Remove ${fullName(person)} from active staff? Their login access will be revoked immediately, reporting lines repaired, and this exit recorded in Annual History reports.`,
      confirmLabel: "Remove Employee",
      tone: "danger",
    });
    if (!ok) {
      return;
    }
    setRemoving(true);
    setActionMsg(null);
    const res = await separatePersonAction(person.id, "Removed from employee profile");
    setRemoving(false);
    if (!res.ok || !res.snapshot) {
      setActionMsg({ tone: "err", text: res.error ?? "Could not remove employee." });
    } else {
      setData(res.snapshot);
      onClose();
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[75] grid place-items-center bg-black/55 p-3 backdrop-blur-md sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Profile of ${fullName(person)}`}
    >
      <motion.article
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-[0_32px_90px_-20px_rgba(15,23,42,0.5)]"
      >
        {/* Centered Hero Banner */}
        <div
          className="relative border-b border-[var(--line)] px-5 py-5 sm:px-6"
          style={{
            background:
              "linear-gradient(135deg, color-mix(in oklab, var(--primary) 13%, var(--surface)), color-mix(in oklab, var(--accent) 8%, var(--surface)))",
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <div className="shrink-0 rounded-2xl ring-4 ring-[var(--surface)] shadow-md">
                <Face name={fullName(person)} src={person.avatarDataUrl} sex={person.sex} size={72} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[var(--surface)]/85 px-2 py-0.5 font-mono text-[0.68rem] font-bold text-[var(--primary)]">
                    {person.staffId}
                  </span>
                  <span className={`pill ${tone}`}>{person.status}</span>
                  <span className="pill muted">{pack.roleTitles[person.role] ?? person.role.replaceAll("_", " ")}</span>
                  {!account && person.status !== "separated" && (
                    <span className="pill wait">Invite Pending</span>
                  )}
                </div>
                <h2 className="mt-1.5 truncate text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">
                  {fullName(person)}
                </h2>
                <p className="mt-0.5 truncate text-xs text-[var(--muted)] sm:text-sm">
                  {person.title} · {placement.pathText || unit?.name || "No department"}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="icon-btn grid h-9 w-9 shrink-0"
              aria-label="Close profile"
              onClick={onClose}
            >
              <X size={17} />
            </button>
          </div>

          {/* Live Metrics Strip */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-2xl border border-[var(--line)]/80 bg-[var(--surface)]/85 px-3 py-2">
              <span className="block text-[0.64rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">KPI Score</span>
              <strong className="mt-0.5 block text-sm font-bold text-[var(--ink)]">
                {kpiScore !== null ? `${formatScore(kpiScore)}/5 (${gradeFromScore(kpiScore)})` : "Not scored"}
              </strong>
            </div>
            <div className="rounded-2xl border border-[var(--line)]/80 bg-[var(--surface)]/85 px-3 py-2">
              <span className="block text-[0.64rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">Direct Reports</span>
              <strong className="mt-0.5 block text-sm font-bold text-[var(--ink)]">{reports.length}</strong>
            </div>
            <div className="rounded-2xl border border-[var(--line)]/80 bg-[var(--surface)]/85 px-3 py-2">
              <span className="block text-[0.64rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">Succession Bench</span>
              <strong className="mt-0.5 block text-sm font-bold text-[var(--ink)]">
                {benchRoles.length} slate{benchRoles.length === 1 ? "" : "s"}{heldRoles.length ? ` · ${heldRoles.length} held` : ""}
              </strong>
            </div>
            <div className="rounded-2xl border border-[var(--line)]/80 bg-[var(--surface)]/85 px-3 py-2">
              <span className="block text-[0.64rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">Tasks Completed</span>
              <strong className="mt-0.5 block text-sm font-bold text-[var(--ink)]">
                {personTasks.length > 0 ? `${tasksDone}/${personTasks.length}` : "No tasks yet"}
              </strong>
            </div>
          </div>

          {/* Modal Navigation Tabs */}
          <div className="mt-4 flex flex-wrap gap-1.5" role="tablist">
            {(
              [
                { id: "overview", label: "Overview", icon: Users, show: true },
                { id: "actions", label: "Quick Actions", icon: Sparkles, show: true },
                { id: "edit", label: "Edit Profile", icon: Edit3, show: canEdit },
                { id: "transfer", label: "Transfer & History", icon: ArrowLeftRight, show: true },
              ] as const
            )
              .filter((t) => t.show)
              .map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setTab(t.id);
                      setActionMsg(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      active
                        ? "bg-[var(--primary)] text-white shadow-sm"
                        : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Icon size={13} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
          </div>
        </div>

        {/* Feedback Banner */}
        {actionMsg && (
          <div
            className={`mx-5 mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium sm:mx-6 ${
              actionMsg.tone === "ok"
                ? "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]"
                : "border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]"
            }`}
          >
            {actionMsg.text}
          </div>
        )}

        {/* Scrollable Modal Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {/* TAB 1: OVERVIEW */}
          {tab === "overview" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-sm">
                  <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                    <Mail size={12} /> Email Address
                  </span>
                  <p className="mt-1 break-all font-medium">{person.email}</p>
                </div>
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-sm">
                  <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                    <Phone size={12} /> Phone
                  </span>
                  <p className="mt-1 font-medium">{person.phone ?? "Not recorded"}</p>
                </div>
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-sm">
                  <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                    <ShieldCheck size={12} /> Ghana Card Number
                  </span>
                  <p className="mt-1 font-mono font-semibold">{person.ghanaCardNumber || "Not recorded"}</p>
                </div>
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-sm">
                  <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                    <CalendarDays size={12} /> Age &amp; Retirement
                  </span>
                  {(() => {
                    const ret = computeRetirementProfile(person.dateOfBirth, data.tenant.settings?.retirementAge ?? DEFAULT_RETIREMENT_AGE);
                    if (!ret) return <p className="mt-1 font-medium text-[var(--muted)]">Date of birth not recorded</p>;
                    return (
                      <div className="mt-1">
                        <p className="font-semibold text-[var(--ink)]">
                          {ret.ageYears} years old · Retiring {ret.retirementLabel}
                        </p>
                        <p className="text-xs text-[var(--muted)]">{ret.countdownLabel} (DOB: {person.dateOfBirth})</p>
                      </div>
                    );
                  })()}
                </div>
                <div className="sm:col-span-2">
                  <EmployeeCvCard person={person} canEdit={canEdit || person.id === user.personId} />
                </div>
                {person.customFields && Object.keys(person.customFields).length > 0 && (
                  <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-sm sm:col-span-2">
                    <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[#0E7A40] dark:text-[#4ADE80]">
                      <Briefcase size={12} /> Imported File Columns ({Object.keys(person.customFields).length})
                    </span>
                    <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                      {Object.entries(person.customFields).map(([k, v]) => (
                        <div key={k} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs">
                          <span className="block text-[0.66rem] font-bold uppercase tracking-wide text-[var(--muted)]">{k}</span>
                          <span className="mt-0.5 block font-semibold text-[var(--ink)]">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-sm sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--primary)]">
                      <MapPin size={12} /> Organisational Placement
                    </span>
                    {placement.pathText && (
                      <span className="text-xs text-[var(--muted)]">{placement.pathText}</span>
                    )}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs">
                      <Building2 size={12} className="text-[var(--muted)]" />
                      <span className="text-[var(--muted)]">Organisation:</span>
                      <strong className="font-semibold text-[var(--ink)]">{placement.organisation}</strong>
                    </span>
                    {placement.levels.map((lvl) => (
                      <span
                        key={`${lvl.kind}-${lvl.name}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs"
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
                    {placement.levels.length === 0 && (
                      <span className="text-xs text-[var(--muted)]">{unit?.name ?? "Not assigned to a unit"}</span>
                    )}
                  </div>
                </div>
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-sm">
                  <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                    <UserCheck size={12} /> Reports To
                  </span>
                  <p className="mt-1 font-medium">
                    {supervisor ? (
                      <button type="button" className="text-link font-semibold text-[var(--primary)] hover:underline" onClick={() => open(supervisor.id)}>
                        {fullName(supervisor)} ({supervisor.title})
                      </button>
                    ) : (
                      "No supervisor assigned"
                    )}
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-sm">
                  <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                    <CalendarDays size={12} /> Joined
                  </span>
                  <p className="mt-1 font-medium">{person.hiredOn}</p>
                </div>
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-sm">
                  <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                    <Briefcase size={12} /> Leadership Potential
                  </span>
                  <p className="mt-1 font-medium">
                    {person.leadershipPotential ?? (person.potential === 3 ? "High" : person.potential === 2 ? "Medium" : "Developing")}
                  </p>
                </div>
              </div>

              {account?.portalCode && !account.blocked && person.status !== "separated" && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--primary)]/25 bg-[var(--primary)]/6 px-4 py-3 text-xs">
                  <div className="min-w-0">
                    <span className="block font-bold uppercase tracking-[0.1em] text-[var(--primary)]">
                      Unique Personal Sign-In Link
                    </span>
                    <a href={`/portal/${account.portalCode}`} target="_blank" rel="noreferrer" className="mt-0.5 block break-all font-mono font-semibold text-[var(--ink)] hover:underline">
                      /portal/{account.portalCode}
                    </a>
                  </div>
                  <button
                    type="button"
                    className="btn ghost slim shrink-0"
                    onClick={async () => {
                      await navigator.clipboard.writeText(`${window.location.origin}/portal/${account.portalCode}`);
                      setCopiedPortal(true);
                      window.setTimeout(() => setCopiedPortal(false), 1800);
                    }}
                  >
                    {copiedPortal ? <Check size={12} /> : <Copy size={12} />}
                    {copiedPortal ? "Copied" : "Copy Link"}
                  </button>
                </div>
              )}

              {/* Direct Reports */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Direct Reports ({reports.length})
                </h3>
                {reports.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">Nobody reports directly to {person.firstName}.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {reports.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => open(item.id)}
                        className="inline-flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--primary)]"
                      >
                        <Face name={fullName(item)} src={item.avatarDataUrl} size={26} />
                        <span>{fullName(item)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Qualifications & Skills */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-[var(--line)] p-3.5">
                  <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">Qualifications &amp; Credentials</h3>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {person.credentials.map((item) => (
                      <li key={item.key} className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[var(--ink)]">{item.label}</span>
                        <span className={`pill ${item.status === "valid" ? "ok" : item.status === "expiring" ? "wait" : "bad"}`}>
                          {item.status}{item.expiresOn ? ` · ${item.expiresOn}` : ""}
                        </span>
                      </li>
                    ))}
                    {person.credentials.length === 0 && <li className="text-[var(--muted)]">None recorded yet.</li>}
                  </ul>
                </div>

                <div className="rounded-2xl border border-[var(--line)] p-3.5">
                  <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">Skills</h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {person.skills.length > 0 ? (
                      person.skills.map((skill) => (
                        <span key={skill} className="rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 text-xs font-medium">
                          {skill}
                        </span>
                      ))
                    ) : (
                      <p className="text-xs text-[var(--muted)]">None recorded yet.</p>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: QUICK ACTIONS (Message, Invite, Recognition/Kudos, Navigation, Separate) */}
          {tab === "actions" && (
            <div className="space-y-4">
              {/* Quick Shortcuts Bar */}
              <div className="flex flex-wrap gap-2">
                {canMessage && (
                  <Link href={`/app/messages?peer=${encodeURIComponent(messageTargetId)}`} onClick={onClose} className="btn ghost slim">
                    <MessageSquare size={14} /> Open Full Message Thread
                  </Link>
                )}
                {can(user.role, "kpi.view") && (
                  <Link href="/app/performance" onClick={onClose} className="btn ghost slim">
                    <BarChart3 size={14} /> View Performance &amp; KPIs
                  </Link>
                )}
                {can(user.role, "succession.view") && (
                  <Link href="/app/succession" onClick={onClose} className="btn ghost slim">
                    <GitBranch size={14} /> Succession &amp; Bench
                  </Link>
                )}
                <Link href="/app/leave" onClick={onClose} className="btn ghost slim">
                  <CalendarDays size={14} /> Leave Records{openLeaves > 0 ? ` (${openLeaves} open)` : ""}
                </Link>
              </div>

              {/* Action 1: Send / Copy Workspace Invite Link (if not yet registered) */}
              {canInvite && !account && person.status !== "separated" && (
                <div className="rounded-2xl border border-[var(--primary)]/30 bg-[var(--primary)]/6 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--ink)]">Workspace Invitation &amp; Onboarding</h3>
                      <p className="text-xs text-[var(--muted)]">
                        {person.firstName} is in the directory but hasn&apos;t activated a login yet. Send or copy their personal invite link.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="btn slim" disabled={inviting} onClick={() => void handleSendInvite()}>
                        {inviting ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                        {inviting ? "Sending…" : "Send Invite Email"}
                      </button>
                      {pendingInvite && (
                        <button
                          type="button"
                          className="btn ghost slim"
                          onClick={async () => {
                            await navigator.clipboard.writeText(`${window.location.origin}/join/${pendingInvite.token}`);
                            setCopiedInvite(true);
                            window.setTimeout(() => setCopiedInvite(false), 1800);
                          }}
                        >
                          {copiedInvite ? <Check size={13} /> : <Copy size={13} />}
                          {copiedInvite ? "Link Copied" : "Copy Invite Link"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Action 2: Assign Task Directly */}
              {canAssignTask && (
                <form onSubmit={handleAssignQuickTask} className="rounded-2xl border border-[var(--line)] p-4 space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]">
                    <ListChecks size={15} className="text-[var(--primary)]" /> Assign a Task to {person.firstName}
                  </h3>
                  <input
                    className="field text-sm"
                    placeholder={`Task title for ${fullName(person)}…`}
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <select
                      className="field text-sm"
                      value={taskPriority}
                      onChange={(e) => setTaskPriority(e.target.value as "low" | "normal" | "high" | "critical")}
                    >
                      <option value="low">Low Priority</option>
                      <option value="normal">Normal Priority</option>
                      <option value="high">High Priority</option>
                      <option value="critical">Critical Priority</option>
                    </select>
                    <input
                      type="date"
                      className="field text-sm"
                      value={taskDue}
                      onChange={(e) => setTaskDue(e.target.value)}
                      aria-label="Task due date"
                    />
                  </div>
                  <button type="submit" className="btn slim" disabled={assigningTask || taskTitle.trim().length < 3}>
                    {assigningTask ? <Loader2 size={14} className="animate-spin" /> : <ListChecks size={14} />}
                    {assigningTask ? "Assigning…" : "Assign Task"}
                  </button>
                </form>
              )}

              {/* Action 2: Quick Direct Message */}
              {canMessage && (
                <form onSubmit={handleQuickMessage} className="rounded-2xl border border-[var(--line)] p-4 space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]">
                    <MessageSquare size={15} className="text-[var(--primary)]" /> Send Direct Message to {person.firstName}
                  </h3>
                  <textarea
                    rows={2}
                    className="field text-sm"
                    placeholder={`Write a message to ${fullName(person)}…`}
                    value={quickDm}
                    onChange={(e) => setQuickDm(e.target.value)}
                  />
                  <button type="submit" className="btn slim" disabled={sendingDm || quickDm.trim().length < 2}>
                    {sendingDm ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    {sendingDm ? "Sending…" : "Send Message"}
                  </button>
                </form>
              )}

              {/* Action 3: Give Kudos / Recognition */}
              {person.id !== user.personId && person.status !== "separated" && (
                <form onSubmit={handleSendKudo} className="rounded-2xl border border-[var(--line)] p-4 space-y-3">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]">
                    <Award size={15} className="text-[var(--primary)]" /> Recognize {person.firstName} (Kudos)
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <label className="field-label">
                      Recognition Badge
                      <select className="field" value={kudoBadge} onChange={(e) => setKudoBadge(e.target.value)}>
                        {KUDO_BADGES.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field-label">
                      Points
                      <select className="field" value={kudoPoints} onChange={(e) => setKudoPoints(Number(e.target.value))}>
                        <option value={10}>+10 pts</option>
                        <option value={25}>+25 pts</option>
                        <option value={50}>+50 pts</option>
                        <option value={100}>+100 pts (Outstanding)</option>
                      </select>
                    </label>
                  </div>
                  <input
                    className="field text-sm"
                    placeholder={`Why are you recognizing ${person.firstName}?`}
                    value={kudoText}
                    onChange={(e) => setKudoText(e.target.value)}
                  />
                  <button type="submit" className="btn ghost slim" disabled={sendingKudo || kudoText.trim().length < 3}>
                    {sendingKudo ? <Loader2 size={14} className="animate-spin" /> : <Award size={14} />}
                    {sendingKudo ? "Posting…" : "Send Recognition"}
                  </button>
                </form>
              )}

              {/* Action 4: Offboard / Separate Employee */}
              {canRemove && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/6 p-4">
                  <div className="text-xs">
                    <strong className="flex items-center gap-1.5 text-sm text-[var(--danger)]">
                      <ShieldAlert size={15} /> Offboard / Remove Employee
                    </strong>
                    <p className="mt-0.5 text-[var(--muted)]">
                      Marks {fullName(person)} as separated, revokes workspace sign-in access, and automatically reassigns reporting lines.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn ghost slim !border-[var(--danger)]/40 !text-[var(--danger)]"
                    disabled={removing}
                    onClick={() => void handleSeparate()}
                  >
                    {removing ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    {removing ? "Removing…" : "Remove Employee"}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: EDIT PROFILE */}
          {tab === "edit" && canEdit && (
            <form onSubmit={handleSaveEdit} className="grid gap-3.5 sm:grid-cols-2">
              <label className="field-label">
                First Name
                <input className="field" required value={editFirst} onChange={(e) => setEditFirst(e.target.value)} />
              </label>
              <label className="field-label">
                Last Name
                <input className="field" value={editLast} onChange={(e) => setEditLast(e.target.value)} />
              </label>
              <label className="field-label">
                Ghana Card Number
                <input
                  className="field font-mono uppercase"
                  value={editGhanaCard}
                  onChange={(e) => setEditGhanaCard(e.target.value.toUpperCase())}
                  placeholder="GHA-123456789-0"
                  pattern="[Gg][Hh][Aa]-\d{9}-\d"
                  title="Enter a valid Ghana Card number (e.g. GHA-123456789-0)"
                />
              </label>
              <label className="field-label">
                Date of Birth
                <input
                  className="field"
                  type="date"
                  value={editDob}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setEditDob(e.target.value)}
                />
              </label>
              <label className="field-label">
                Sex
                <select className="field" value={editSex} onChange={(e) => setEditSex(e.target.value as "male" | "female" | "")}>
                  <option value="">Not specified</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
              <label className="field-label">
                Job Title
                <input className="field" required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
              </label>
              <label className="field-label">
                Work Email
                <input className="field" type="email" required value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
              </label>
              <label className="field-label">
                Phone Number
                <input className="field" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="+233 ..." />
              </label>
              <label className="field-label">
                Workspace Role
                <select className="field" value={editRole} onChange={(e) => setEditRole(e.target.value as Role)}>
                  {EDITABLE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Employment Status
                <select
                  className="field"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as "active" | "probation" | "leave" | "separated")}
                >
                  <option value="active">Active</option>
                  <option value="probation">Probation</option>
                  <option value="leave">On Leave</option>
                  <option value="separated">Separated</option>
                </select>
              </label>
              <label className="field-label">
                Leadership Potential
                <select
                  className="field"
                  value={editPotential}
                  onChange={(e) => setEditPotential(Number(e.target.value) as 1 | 2 | 3)}
                >
                  <option value={3}>High Potential</option>
                  <option value={2}>Medium Potential</option>
                  <option value={1}>Developing</option>
                </select>
              </label>
              <label className="field-label sm:col-span-2">
                Direct Supervisor (Reporting Line)
                <select className="field" value={editSupervisor} onChange={(e) => setEditSupervisor(e.target.value)}>
                  <option value="">Auto-assign from branch/unit head</option>
                  {supervisorCandidates.map((cand) => (
                    <option key={cand.id} value={cand.id}>
                      {fullName(cand)} — {cand.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label sm:col-span-2">
                Skills (comma-separated)
                <input
                  className="field"
                  value={editSkills}
                  onChange={(e) => setEditSkills(e.target.value)}
                  placeholder="Risk analysis, Branch operations, Credit review"
                />
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                <button type="submit" className="btn" disabled={savingEdit}>
                  {savingEdit ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                  {savingEdit ? "Saving…" : "Save Profile Changes"}
                </button>
              </div>
            </form>
          )}

          {/* TAB 4: TRANSFER & EMPLOYMENT HISTORY */}
          {tab === "transfer" && (
            <div className="space-y-5">
              <TransferForm personId={person.id} />

              <div className="rounded-2xl border border-[var(--line)] p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                  <History size={13} /> Employment &amp; Role History
                </h3>
                <ul className="mt-2.5 space-y-2 text-sm">
                  {(person.history ?? [{ title: person.title, unit: unit?.name ?? "", from: person.hiredOn }]).map((stint) => (
                    <li key={stint.title + stint.from} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)]/70 bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] px-3 py-2">
                      <span>
                        <strong className="text-[var(--ink)]">{stint.title}</strong>
                        <span className="text-[var(--muted)]"> · {stint.unit}</span>
                      </span>
                      <span className="text-xs text-[var(--muted)]">
                        {stint.from}{stint.to ? ` – ${stint.to}` : " – present"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {(person.education ?? []).length > 0 && (
                <div className="rounded-2xl border border-[var(--line)] p-4">
                  <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">Education</h3>
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {(person.education ?? []).map((item) => (
                      <li key={item.qualification}>{item.qualification} · {item.institution} · {item.year}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.article>
    </div>,
    document.body,
  );
}
