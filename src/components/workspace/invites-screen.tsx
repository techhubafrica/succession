"use client";

import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Loader2,
  Mail,
  Search,
  Send,
  Sparkles,
  UserPlus,
  X,
  Zap,
} from "lucide-react";
import {
  deleteEntriesAction,
  deleteEntryAction,
} from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { useBackgroundJobs } from "@/components/workspace/background-jobs";
import { Face, LineTabs, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useProfile } from "@/components/workspace/person-sheet";
import { can } from "@/lib/permissions";
import { fullName, managedUnitIds, matchesInviteAudience, peopleInScope } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";
import type { OrgUnit, Person, Role } from "@/lib/types";

const AUDIENCES: { id: "workforce" | Role; label: string }[] = [
  { id: "workforce", label: "ui.workforce" },
  { id: "regional_director", label: "ui.regionalDirectors" },
  { id: "branch_manager", label: "ui.branchManagers" },
  { id: "supervisor", label: "ui.supervisors" },
  { id: "employee", label: "ui.allEmployees" },
  { id: "hr", label: "ui.duty.hr" },
];

const DIRECT_ROLES: { id: Role; label: string }[] = [
  { id: "employee", label: "Employee" },
  { id: "supervisor", label: "Supervisor" },
  { id: "branch_manager", label: "Branch Manager" },
  { id: "regional_director", label: "Regional Director" },
  { id: "hr", label: "HR Officer" },
];

function treeIds(units: OrgUnit[], rootId: string) {
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const unit of units) {
      if (unit.parentId && ids.has(unit.parentId) && !ids.has(unit.id)) {
        ids.add(unit.id);
        grew = true;
      }
    }
  }
  return ids;
}

function stateOf(
  person: Person,
  users: { email: string; personId?: string; blocked?: boolean }[],
  invites: { email: string; status: string; sentAt?: string }[],
) {
  const account = users.find((user) => user.personId === person.id || user.email.toLowerCase() === person.email.toLowerCase());
  if (account && !account.blocked && person.status !== "separated") return "registered" as const;
  const invite = invites.find((item) => item.email.toLowerCase() === person.email.toLowerCase() && item.status === "pending");
  if (invite?.sentAt) return "sent" as const;
  if (invite) return "waiting" as const;
  return "missing" as const;
}

export function InvitesScreen() {
  const { data, setData, user, copy, orgName } = useWorkspace();
  const { runJob } = useBackgroundJobs();
  const openProfile = useProfile();
  const allowed = can(user.role, "invites.manage") || can(user.role, "people.edit");
  const invites = useMemo(() => data.invites ?? [], [data.invites]);
  const managed = managedUnitIds(data, user);
  const scope = peopleInScope(data, user).filter((person) => person.status !== "separated");
  const units = data.units.filter(
    (unit) =>
      !unit.archived &&
      ["organisation", "country", "region", "branch", "department"].includes(unit.kind) &&
      (!managed || managed.has(unit.id)),
  );
  const [unitId, setUnitId] = useState("");
  const [audience, setAudience] = useState<(typeof AUDIENCES)[number]["id"]>("workforce");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
  const [copiedAll, setCopiedAll] = useState(false);
  const [pending, setPending] = useState(false);
  const [batchSending, setBatchSending] = useState(false);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [dispatchReport, setDispatchReport] = useState<{
    title: string;
    total: number;
    sent: number;
    failed: number;
    skipped?: number;
    fromEmail?: string;
    durationMs?: number;
    sentEmails: string[];
    failures: { email: string; reason: string }[];
  } | null>(null);
  const [tab, setTab] = useState("directory");
  const [regFilter, setRegFilter] = useState<"all" | "invite" | "other">("all");
  const [selectedInvites, setSelectedInvites] = useState<string[]>([]);
  const [deletingInvites, setDeletingInvites] = useState(false);

  // Direct fast-batch email invite form (paste 1 or 50 emails at once)
  const [directOpen, setDirectOpen] = useState(false);
  const [directEmails, setDirectEmails] = useState("");
  const [directRole, setDirectRole] = useState<Role>("employee");
  const [directUnitId, setDirectUnitId] = useState(units[0]?.id ?? "");
  const [directTitle, setDirectTitle] = useState("");
  const [sendingDirect, setSendingDirect] = useState(false);

  const selectedIds = useMemo(() => (unitId ? treeIds(data.units, unitId) : null), [data.units, unitId]);
  const pool = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scope.filter((person) => {
      if (selectedIds && !selectedIds.has(person.unitId)) return false;
      if (!matchesInviteAudience(person, audience)) return false;
      if (!q) return true;
      const unitName = data.units.find((u) => u.id === person.unitId)?.name ?? "";
      return `${fullName(person)} ${person.email} ${person.role} ${person.title} ${unitName}`.toLowerCase().includes(q);
    });
  }, [audience, data.units, query, scope, selectedIds]);

  // Every registered member in this superior's scope — whether via invitation link OR any other means
  const registeredAccounts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scopedPersonMap = new Map(scope.map((p) => [p.id, p]));
    const scopedEmailMap = new Map(scope.map((p) => [p.email.toLowerCase(), p]));
    const rows: {
      userId: string;
      personId?: string;
      displayName: string;
      username: string;
      email: string;
      role: Role;
      title: string;
      unitName: string;
      avatar?: string;
      portalCode?: string;
      method: "invite" | "self" | "direct";
      methodLabel: string;
      joinedAt?: string;
    }[] = [];

    for (const u of data.users) {
      if (u.platformRole || u.blocked) continue;
      if (u.joinApprovalStatus === "pending" || u.joinApprovalStatus === "rejected") continue;
      const linkedPerson = (u.personId ? scopedPersonMap.get(u.personId) : undefined) ?? scopedEmailMap.get(u.email.toLowerCase());
      if (linkedPerson?.status === "separated") continue;
      // Non-top-level superiors only see accounts within their managed scope
      if (managed) {
        if (!linkedPerson) continue;
        if (selectedIds && !selectedIds.has(linkedPerson.unitId)) continue;
      } else if (selectedIds && linkedPerson && !selectedIds.has(linkedPerson.unitId)) {
        continue;
      }

      const matchedInvite = invites.find(
        (inv) =>
          inv.status === "registered" &&
          (inv.registeredUserId === u.id || inv.email.toLowerCase() === u.email.toLowerCase()),
      );
      const method: "invite" | "self" | "direct" = matchedInvite
        ? "invite"
        : u.personalCategory
          ? "self"
          : "direct";
      const methodLabel =
        method === "invite"
          ? "Invitation Link"
          : method === "self"
            ? "Self-Registered"
            : "Direct / Admin Account";

      if (regFilter === "invite" && method !== "invite") continue;
      if (regFilter === "other" && method === "invite") continue;

      const unitName = linkedPerson
        ? data.units.find((un) => un.id === linkedPerson.unitId)?.name ?? orgName
        : orgName;
      const displayName = linkedPerson ? fullName(linkedPerson) : u.displayName;
      const title = linkedPerson?.title || u.pendingJobTitle || u.role.replaceAll("_", " ");

      if (q && !`${displayName} ${u.username} ${u.email} ${u.role} ${title} ${unitName} ${methodLabel}`.toLowerCase().includes(q)) {
        continue;
      }

      rows.push({
        userId: u.id,
        personId: linkedPerson?.id ?? u.personId,
        displayName,
        username: u.username,
        email: u.email,
        role: u.role,
        title,
        unitName,
        avatar: u.avatarDataUrl || linkedPerson?.avatarDataUrl,
        portalCode: u.portalCode,
        method,
        methodLabel,
        joinedAt: matchedInvite?.createdAt || linkedPerson?.hiredOn,
      });
    }
    return rows.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [data.units, data.users, invites, managed, orgName, query, regFilter, scope, selectedIds]);

  const counts = {
    registered: registeredAccounts.length,
    waiting: pool.filter((person) => ["waiting", "sent"].includes(stateOf(person, data.users, invites))).length,
    missing: pool.filter((person) => stateOf(person, data.users, invites) === "missing").length,
  };

  function linkFor(token: string) {
    if (typeof window === "undefined") return `/join/${token}`;
    return `${window.location.origin}/join/${token}`;
  }

  const visibleInvites = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invites.filter((invite) => {
      if (invite.unitId && selectedIds && !selectedIds.has(invite.unitId)) return false;
      if (managed && invite.unitId && !managed.has(invite.unitId)) return false;
      if (!q) return true;
      return `${invite.email} ${invite.role} ${invite.status} ${invite.title ?? ""}`.toLowerCase().includes(q);
    });
  }, [invites, managed, query, selectedIds]);

  const pendingVisibleInvites = useMemo(
    () => visibleInvites.filter((inv) => inv.status === "pending"),
    [visibleInvites],
  );

  type DispatchApiResult = {
    ok: boolean;
    error?: string;
    total?: number;
    prepared?: number;
    skipped?: number;
    emailed?: number;
    failed?: number;
    sentEmails?: string[];
    failedEmails?: string[];
    failures?: { email: string; reason: string }[];
    fromEmail?: string;
    durationMs?: number;
    mailReady?: boolean;
    invites?: typeof invites;
  };

  async function callDispatchApi(
    payload: Record<string, unknown>,
    jobMeta: { title: string; detail?: string },
  ): Promise<DispatchApiResult> {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    try {
      return await runJob<DispatchApiResult>({
        title: jobMeta.title,
        detail: jobMeta.detail ?? "Sending in background — you can switch tabs freely.",
        href: "/app/invites",
        hrefLabel: "Open Invitations",
        work: async () => {
          const response = await fetch("/api/invites/dispatch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            cache: "no-store",
            body: JSON.stringify({ ...payload, origin }),
          });
          const json = (await response.json().catch(() => null)) as DispatchApiResult | null;
          if (!json) {
            return { ok: false, error: `Server returned HTTP ${response.status}.` };
          }
          if (json.invites) {
            setData({ ...data, invites: json.invites });
          }
          return json;
        },
        onSuccess: (res) => {
          if (!res.ok) {
            return {
              title: `${jobMeta.title} failed`,
              detail: res.error ?? "Could not dispatch invitation.",
              tone: "err",
            };
          }
          const sent = res.emailed ?? 0;
          const failed = res.failed ?? 0;
          const sec = res.durationMs ? ` (${(res.durationMs / 1000).toFixed(1)}s)` : "";
          const from = res.fromEmail ? ` via ${res.fromEmail}` : "";
          if (!res.mailReady) {
            return {
              title: "Invitation links prepared",
              detail: `${res.total ?? res.prepared ?? 0} link(s) ready. Connect Email & SMTP in Settings for automatic emailing.`,
              tone: "info",
            };
          }
          if (failed > 0 && sent === 0) {
            return {
              title: "Invitation dispatch failed",
              detail: res.failures?.[0] ? `${res.failures[0].email}: ${res.failures[0].reason}` : `${failed} failed.`,
              tone: "err",
            };
          }
          if (failed > 0) {
            return {
              title: `Dispatched with ${failed} issue${failed === 1 ? "" : "s"}`,
              detail: `Sent: ${sent} · Failed: ${failed}${from}${sec}`,
              tone: "warn",
            };
          }
          return {
            title: sent === 1 ? "Invitation email sent" : `${sent} invitation emails sent`,
            detail: `Sent: ${sent} · Failed: 0${from}${sec}`,
            tone: "ok",
          };
        },
      });
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Network error while sending invitation." };
    }
  }

  async function sendDirectoryInvites() {
    setPending(true);
    setError("");
    setNote("");
    setDispatchReport(null);
    const result = await callDispatchApi(
      {
        action: "directory",
        unitId: unitId || undefined,
        audience,
      },
      {
        title: "Sending invitation links",
        detail: "Preparing & dispatching personalized links in the background…",
      },
    );
    setPending(false);
    if (!result.ok) {
      setError(result.error ?? "Could not prepare the invitations.");
      return;
    }
    const totalCount = result.total ?? result.prepared ?? 0;
    if (result.mailReady) {
      setDispatchReport({
        title: "Invitation Dispatch Summary",
        total: totalCount,
        sent: result.emailed ?? 0,
        failed: result.failed ?? 0,
        skipped: result.skipped ?? 0,
        fromEmail: result.fromEmail ?? "",
        durationMs: result.durationMs ?? 0,
        sentEmails: result.sentEmails ?? [],
        failures: result.failures ?? [],
      });
    } else {
      setNote(
        `Prepared ${totalCount} invite link(s). Connect Institution Email under Settings → Email & SMTP to dispatch emails automatically, or use Copy All Links below.`,
      );
    }
  }

  async function handleSendSinglePerson(person: Person) {
    setBusyRowId(person.id);
    setError("");
    setNote("");
    const res = await callDispatchApi(
      {
        action: "singlePerson",
        personId: person.id,
      },
      {
        title: `Sending invite to ${fullName(person)}`,
        detail: `Dispatching to ${person.email} in background…`,
      },
    );
    setBusyRowId(null);
    if (!res.ok) {
      setError(res.error ?? `Could not send invitation to ${person.email}.`);
      return;
    }
    if (res.mailReady) {
      setDispatchReport({
        title: `Single Invitation — ${fullName(person)}`,
        total: 1,
        sent: res.emailed ?? 0,
        failed: res.failed ?? 0,
        fromEmail: res.fromEmail ?? "",
        durationMs: res.durationMs ?? 0,
        sentEmails: res.sentEmails ?? [],
        failures: res.failures ?? [],
      });
    } else {
      setNote(`Prepared personal link for ${fullName(person)} (${person.email}). Connect Email & SMTP in Settings to auto-send.`);
    }
  }

  async function handleResendSingleInvite(inviteId: string, label: string) {
    setBusyRowId(inviteId);
    setError("");
    setNote("");
    const res = await callDispatchApi(
      {
        action: "resend",
        inviteIds: [inviteId],
        sendAll: false,
      },
      {
        title: `Resending invite to ${label}`,
        detail: "Sending in background — you can leave this tab freely.",
      },
    );
    setBusyRowId(null);
    if (!res.ok) {
      setError(res.error ?? `Could not resend invitation to ${label}.`);
      return;
    }
    setDispatchReport({
      title: `Resend Invitation — ${label}`,
      total: res.total ?? 1,
      sent: res.emailed ?? 0,
      failed: res.failed ?? 0,
      fromEmail: res.fromEmail,
      durationMs: res.durationMs,
      sentEmails: res.sentEmails ?? [],
      failures: res.failures ?? [],
    });
  }

  async function handleFastBatchResendAll(targetIds: string[]) {
    if (!targetIds.length) return;
    setBatchSending(true);
    setError("");
    setNote("");
    setDispatchReport(null);
    const res = await callDispatchApi(
      {
        action: "resend",
        inviteIds: targetIds,
        sendAll: false,
      },
      {
        title: `Emailing ${targetIds.length} pending invitation${targetIds.length === 1 ? "" : "s"}`,
        detail: "Running fast parallel batch in background…",
      },
    );
    setBatchSending(false);
    if (!res.ok) {
      setError(res.error ?? "Batch email dispatch failed.");
      return;
    }
    setDispatchReport({
      title: "Batch Invitation Dispatch Summary",
      total: res.total ?? targetIds.length,
      sent: res.emailed ?? 0,
      failed: res.failed ?? 0,
      fromEmail: res.fromEmail,
      durationMs: res.durationMs,
      sentEmails: res.sentEmails ?? [],
      failures: res.failures ?? [],
    });
  }

  async function handleDirectBatchInvite(event: React.FormEvent) {
    event.preventDefault();
    const parsedEmails = directEmails
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@"));
    if (!parsedEmails.length) {
      setError("Paste one or more valid email addresses (separated by commas or new lines).");
      return;
    }
    setSendingDirect(true);
    setError("");
    setNote("");
    setDispatchReport(null);
    const res = await callDispatchApi(
      {
        action: "direct",
        emails: parsedEmails,
        role: directRole,
        unitId: directUnitId || unitId || undefined,
        title: directTitle.trim() || undefined,
      },
      {
        title: `Sending ${parsedEmails.length} direct invitation${parsedEmails.length === 1 ? "" : "s"}`,
        detail: "Dispatching in background…",
      },
    );
    setSendingDirect(false);
    if (!res.ok) {
      setError(res.error ?? "Could not create invitations.");
      return;
    }
    setDirectEmails("");
    setDirectTitle("");
    setDirectOpen(false);
    if (res.mailReady) {
      setDispatchReport({
        title: "Direct Email Invitation Summary",
        total: res.total ?? parsedEmails.length,
        sent: res.emailed ?? 0,
        failed: res.failed ?? 0,
        fromEmail: res.fromEmail,
        durationMs: res.durationMs,
        sentEmails: res.sentEmails ?? [],
        failures: res.failures ?? [],
      });
    } else {
      setNote(`Created ${res.prepared ?? parsedEmails.length} invitation link(s) — ready under Prepared Invites (connect Email & SMTP in Settings to auto-send).`);
    }
  }

  async function copyAllPendingLinks() {
    if (!pendingVisibleInvites.length) return;
    const text = pendingVisibleInvites
      .map((inv) => `${inv.email} (${inv.role.replaceAll("_", " ")}) → ${linkFor(inv.token)}`)
      .join("\n");
    await navigator.clipboard.writeText(text);
    setCopiedAll(true);
    setNote(`Copied ${pendingVisibleInvites.length} pending invitation link(s) to clipboard.`);
    window.setTimeout(() => setCopiedAll(false), 2000);
  }

  const bccMailtoHref = useMemo(() => {
    if (!pendingVisibleInvites.length) return "";
    const bcc = pendingVisibleInvites.slice(0, 40).map((i) => i.email).join(",");
    const sampleBody = `You have been invited to join ${orgName} on Aegis.\n\nIf you have not received your personal link yet, reply to this email or open your assigned link from HR/Branch Management.`;
    return `mailto:?bcc=${encodeURIComponent(bcc)}&subject=${encodeURIComponent(`Join ${orgName} on Aegis`)}&body=${encodeURIComponent(sampleBody)}`;
  }, [orgName, pendingVisibleInvites]);

  if (!allowed) {
    return (
      <div className="console-page">
        <PageHead title={copy("ui.access")} subtitle={copy("ui.accessLead")} />
      </div>
    );
  }

  return (
    <div className="console-page">
      <PageHead
        icon={<Mail size={22} />}
        title={copy("ui.invitesTitle")}
        subtitle={copy("ui.invitesLead")}
        actions={(
          <>
            <ExportMenu
              getData={() =>
                tab === "registered"
                  ? {
                      filename: `${orgName}-registered-accounts`,
                      sheetName: "Registered Accounts",
                      headers: ["Name", "Username", "Email", "Role", "Title", "Unit", "Registration Method", "Portal Link"],
                      rows: registeredAccounts.map((r) => [
                        r.displayName,
                        r.username,
                        r.email,
                        r.role,
                        r.title,
                        r.unitName,
                        r.methodLabel,
                        r.portalCode && typeof window !== "undefined" ? `${window.location.origin}/portal/${r.portalCode}` : r.portalCode ?? "",
                      ]),
                    }
                  : tab === "links"
                  ? {
                      filename: `${orgName}-invitations`,
                      sheetName: "Prepared Invitations",
                      headers: ["Email", "Role", "Status", "Created At", "Invite Link"],
                      rows: visibleInvites.map((inv) => [inv.email, inv.role, inv.status, inv.createdAt, linkFor(inv.token)]),
                    }
                  : {
                      filename: `${orgName}-directory-invites`,
                      sheetName: "Directory Status",
                      headers: ["Name", "Email", "Role", "Unit", "Registration Status"],
                      rows: pool.map((p) => [
                        fullName(p),
                        p.email,
                        p.role,
                        data.units.find((u) => u.id === p.unitId)?.name ?? "",
                        stateOf(p, data.users, invites),
                      ]),
                    }
              }
            />
            <button
              type="button"
              className="btn ghost slim"
              onClick={() => setDirectOpen((v) => !v)}
            >
              <UserPlus size={14} /> {directOpen ? "Close Direct Invite" : "Invite by Emails"}
            </button>
            <button className="btn" type="button" disabled={pending} onClick={() => void sendDirectoryInvites()}>
              {pending ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
              {pending ? "Sending batch…" : copy("ui.prepareInvites")}
            </button>
          </>
        )}
      />

      <StatTiles items={[
        { label: copy("ui.registered"), value: String(counts.registered), tone: "green" },
        { label: copy("ui.waiting"), value: String(counts.waiting), tone: "amber" },
        { label: copy("ui.notInvited"), value: String(counts.missing), tone: "blue" },
        { label: copy("ui.audience"), value: String(pool.length), tone: "blue" },
      ]} />

      {/* Fast Batch Transfer & Hierarchy Sync Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--primary)]/25 bg-[var(--primary)]/6 px-4 py-3 text-xs">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
            <Sparkles size={14} className="text-[var(--primary)]" />
            Fast Pooled Batch Transfer &amp; Automatic Hierarchy Sync
          </p>
          <p className="mt-1 text-[0.8rem] leading-relaxed text-[var(--muted)]">
            <strong>What &ldquo;Send Invitation Links&rdquo; does:</strong> Creates a unique, one-time onboarding link (<code className="font-mono">/join/…</code>) for every imported employee who doesn&apos;t have a login yet, emails it to them via fast pooled SMTP (up to 250 concurrently), and lets them create their own username &amp; password — after which they can update their profile, photo, phone, skills, and password anytime under Settings. As soon as a branch employee signs up, Branch Manager, Regional Director, HR, Institution Admin, and Platform Admin dashboards update automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            className="btn slim"
            disabled={batchSending || pendingVisibleInvites.length === 0}
            onClick={() => void handleFastBatchResendAll(pendingVisibleInvites.map((i) => i.id))}
          >
            {batchSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            {batchSending ? "Dispatching…" : `Email All Pending (${pendingVisibleInvites.length})`}
          </button>
          <button
            type="button"
            className="btn ghost slim"
            disabled={pendingVisibleInvites.length === 0}
            onClick={() => void copyAllPendingLinks()}
          >
            {copiedAll ? <Check size={14} /> : <Copy size={14} />}
            {copiedAll ? "Copied All" : "Copy All Links"}
          </button>
          {bccMailtoHref && (
            <a className="btn ghost slim" href={bccMailtoHref}>
              <Mail size={14} /> Open in Email App
            </a>
          )}
        </div>
      </div>

      {/* Direct Paste-Emails Quick Batch Invite Drawer */}
      {directOpen && (
        <Panel title="Quick Batch Invite by Email Addresses" icon={<UserPlus size={15} />}>
          <form onSubmit={handleDirectBatchInvite} className="grid gap-3.5 md:grid-cols-3">
            <label className="field-label md:col-span-3">
              Email Addresses (paste 1 or 50+ emails separated by commas, spaces, or new lines)
              <textarea
                className="field min-h-24 font-mono text-xs"
                required
                placeholder={"ama.mensah@company.com, kofi.boateng@company.com\nkwaku.asante@company.com"}
                value={directEmails}
                onChange={(e) => setDirectEmails(e.target.value)}
              />
            </label>
            <label className="field-label">
              Assign to Branch / Department
              <select className="field" value={directUnitId} onChange={(e) => setDirectUnitId(e.target.value)}>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.kind})
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Assigned Role
              <select className="field" value={directRole} onChange={(e) => setDirectRole(e.target.value as Role)}>
                {DIRECT_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Default Job Title (optional)
              <input
                className="field"
                placeholder="e.g., Relationship Officer"
                value={directTitle}
                onChange={(e) => setDirectTitle(e.target.value)}
              />
            </label>
            <div className="md:col-span-3 flex flex-wrap items-center gap-2">
              <button type="submit" className="btn" disabled={sendingDirect}>
                {sendingDirect ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                {sendingDirect ? "Sending invitations…" : "Create & Email All Invitations"}
              </button>
              <button type="button" className="btn ghost slim" onClick={() => setDirectOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Panel>
      )}

      {error && <p className="rounded-2xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-[var(--danger)]" role="alert">{error}</p>}
      {note && <p className="rounded-2xl border border-[var(--success)]/35 bg-[var(--success)]/10 px-4 py-2.5 text-sm font-medium text-[var(--success)]" role="status">{note}</p>}
      {dispatchReport && (
        <section
          className={`rounded-2xl border p-4 text-sm ${
            dispatchReport.failed > 0 && dispatchReport.sent === 0
              ? "border-[var(--danger)]/35 bg-[var(--danger)]/8"
              : dispatchReport.failed > 0
                ? "border-[var(--warning)]/40 bg-[var(--warning)]/8"
                : "border-[var(--success)]/35 bg-[var(--success)]/8"
          }`}
          role="status"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-bold text-[var(--ink)]">{dispatchReport.title}</p>
              {dispatchReport.fromEmail && (
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  Sent from configured email: <strong className="text-[var(--ink)]">{dispatchReport.fromEmail}</strong>
                  {dispatchReport.durationMs ? ` · Completed in ${(dispatchReport.durationMs / 1000).toFixed(1)}s` : ""}
                </p>
              )}
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Dismiss dispatch report"
              onClick={() => setDispatchReport(null)}
            >
              <X size={15} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
            <span className="pill ok">Sent: {dispatchReport.sent}</span>
            <span className={`pill ${dispatchReport.failed > 0 ? "bad" : "muted"}`}>Failed: {dispatchReport.failed}</span>
            <span className="pill info">Targeted: {dispatchReport.total}</span>
            {typeof dispatchReport.skipped === "number" && dispatchReport.skipped > 0 && (
              <span className="pill muted">Skipped (already active): {dispatchReport.skipped}</span>
            )}
          </div>
          {dispatchReport.sentEmails.length > 0 && dispatchReport.sentEmails.length <= 8 && (
            <p className="mt-2 text-xs text-[var(--muted)]">
              Delivered to: <span className="font-medium text-[var(--ink)]">{dispatchReport.sentEmails.join(", ")}</span>
            </p>
          )}
          {dispatchReport.failures.length > 0 && (
            <ul className="mt-2.5 space-y-1 rounded-xl border border-[var(--danger)]/25 bg-[var(--surface)]/80 p-3 text-xs text-[var(--danger)]">
              {dispatchReport.failures.map((f) => (
                <li key={f.email}>
                  <strong>{f.email}</strong>: {f.reason}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <LineTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "directory", label: `Directory (${pool.length})` },
            { id: "registered", label: `Registered (${registeredAccounts.length})` },
            { id: "links", label: `Prepared (${visibleInvites.length})` },
          ]}
        />
        <div className="emp-search-wrap !max-w-xs">
          <Search size={15} />
          <input
            type="search"
            className="field"
            placeholder="Search name, email, branch…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search invitations"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {tab === "directory" && (
        <Panel>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="md:col-span-2">
              <h2 className="font-semibold">{copy("ui.prepareInvites")}</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">{copy("ui.fromDirectory")}</p>
            </div>
            <label className="field-label">{copy("ui.scope") || "Scope"}
              <select className="field" value={unitId} onChange={(event) => setUnitId(event.target.value)}>
                <option value="">{managed ? copy("ui.inYourArea") : copy("ui.wholeInstitution")}</option>
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {copy(`ui.kind.${unit.kind}`) === `ui.kind.${unit.kind}` ? unit.kind : copy(`ui.kind.${unit.kind}`)} · {unit.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">{copy("ui.audience")}
              <select className="field" value={audience} onChange={(event) => setAudience(event.target.value as typeof audience)}>
                {AUDIENCES.map((item) => <option key={item.id} value={item.id}>{copy(item.label)}</option>)}
              </select>
            </label>
            <p className="text-sm text-[var(--muted)] md:col-span-2">
              {pool.length} in selection · {pool.filter((person) => stateOf(person, data.users, invites) !== "registered").length} not yet registered
            </p>
          </div>
        </Panel>
      )}

      {tab === "directory" && (
        <Panel title="People in this audience">
          {pool.map((person) => {
            const status = stateOf(person, data.users, invites);
            const invite = invites.find((item) => item.email.toLowerCase() === person.email.toLowerCase() && item.status === "pending");
            const href = invite ? linkFor(invite.token) : "";
            const unit = data.units.find((item) => item.id === person.unitId);
            const label = status === "registered" ? copy("ui.registered") : status === "sent" ? copy("ui.linkSent") : status === "waiting" ? copy("ui.waiting") : copy("ui.notInvited");
            const rowBusy = busyRowId === person.id || (invite ? busyRowId === invite.id : false);
            return (
              <article key={person.id} className="approval-card">
                <Face name={fullName(person)} src={person.avatarDataUrl} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{fullName(person)}</p>
                  <p className="mt-1 break-all text-sm text-[var(--muted)]">{person.email} · {person.role.replaceAll("_", " ")} · {unit?.name}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="chip text-xs" style={{ background: status === "registered" ? "var(--mint)" : undefined }}>{label}</span>
                  {status === "missing" && (
                    <button
                      type="button"
                      className="btn slim"
                      disabled={rowBusy || batchSending}
                      onClick={() => void handleSendSinglePerson(person)}
                    >
                      {rowBusy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                      {rowBusy ? "Sending…" : "Send Invite"}
                    </button>
                  )}
                  {invite && invite.status === "pending" && (
                    <>
                      <button
                        type="button"
                        className="btn ghost slim"
                        disabled={rowBusy || batchSending}
                        onClick={() => void handleResendSingleInvite(invite.id, `${fullName(person)} (${person.email})`)}
                      >
                        {rowBusy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                        {rowBusy ? "Sending…" : "Resend"}
                      </button>
                      <button
                        type="button"
                        className="btn ghost slim"
                        onClick={async () => {
                          await navigator.clipboard.writeText(href);
                          setCopied(person.id);
                          window.setTimeout(() => setCopied(""), 1800);
                        }}
                      >
                        {copied === person.id ? <Check size={14} /> : <Copy size={14} />} {copy("ui.copyLink")}
                      </button>
                      <a className="btn slim" href={`mailto:${person.email}?subject=${encodeURIComponent(`Join ${data.tenant.name}`)}&body=${encodeURIComponent(href)}`}>
                        <Mail size={14} /> {copy("ui.emailLink")}
                      </a>
                    </>
                  )}
                </div>
              </article>
            );
          })}
          {pool.length === 0 && <p className="text-sm text-[var(--muted)]">Nobody in this audience matches your filter.</p>}
        </Panel>
      )}

      {tab === "registered" && (
        <Panel
          title={`Registered Accounts in Scope (${registeredAccounts.length})`}
          extra={
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "All Sources" },
                  { id: "invite", label: "Via Invite Link" },
                  { id: "other", label: "Self-Registered / Direct" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRegFilter(opt.id)}
                  className={`rounded-xl px-2.5 py-1 text-xs font-semibold transition ${
                    regFilter === opt.id
                      ? "bg-[var(--primary)] text-white"
                      : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          }
        >
          <p className="mb-3 text-xs text-[var(--muted)]">
            Shows every active registered user in your management scope — whether they signed up using an invitation link, self-registration, or direct provisioning.
          </p>
          {registeredAccounts.map((row) => (
            <article key={row.userId} className="approval-card">
              <Face name={row.displayName} src={row.avatar} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-[var(--ink)]">{row.displayName}</p>
                  <span className="font-mono text-xs text-[var(--muted)]">@{row.username}</span>
                  <span className={`pill ${row.method === "invite" ? "ok" : row.method === "self" ? "info" : "muted"}`}>
                    {row.methodLabel}
                  </span>
                </div>
                <p className="mt-1 break-all text-sm text-[var(--muted)]">
                  {row.email} · {row.role.replaceAll("_", " ")} · {row.unitName}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {row.portalCode && (
                  <button
                    type="button"
                    className="btn ghost slim"
                    onClick={async () => {
                      await navigator.clipboard.writeText(`${window.location.origin}/portal/${row.portalCode}`);
                      setCopied(row.userId);
                      window.setTimeout(() => setCopied(""), 1800);
                    }}
                  >
                    {copied === row.userId ? <Check size={13} /> : <Copy size={13} />}
                    {copied === row.userId ? "Copied Portal" : "Copy Login Link"}
                  </button>
                )}
                {row.personId && (
                  <button type="button" className="btn ghost slim" onClick={() => openProfile(row.personId!)}>
                    View Profile
                  </button>
                )}
              </div>
            </article>
          ))}
          {registeredAccounts.length === 0 && (
            <p className="text-sm text-[var(--muted)]">No registered accounts match this filter yet.</p>
          )}
        </Panel>
      )}

      {tab === "links" && (
        <Panel title={copy("app.invites")}>
          <BulkActionBar
            selectedCount={selectedInvites.filter((id) => visibleInvites.some((i) => i.id === id)).length}
            totalCount={visibleInvites.length}
            allSelected={visibleInvites.length > 0 && selectedInvites.filter((id) => visibleInvites.some((i) => i.id === id)).length === visibleInvites.length}
            onToggleAll={() => {
              const ids = visibleInvites.map((i) => i.id);
              setSelectedInvites(selectedInvites.length === ids.length ? [] : ids);
            }}
            onClear={() => setSelectedInvites([])}
            deleting={deletingInvites}
            onDelete={async () => {
              const valid = selectedInvites.filter((id) => visibleInvites.some((i) => i.id === id));
              if (!valid.length || !(await confirmDialog(`Delete ${valid.length} invitation(s)?`))) return;
              setDeletingInvites(true);
              const result = await deleteEntriesAction("invite", valid);
              setDeletingInvites(false);
              if (result.ok && result.snapshot) { setData(result.snapshot); setSelectedInvites([]); }
            }}
          />
          {visibleInvites.map((invite) => {
            const unitName = data.units.find((u) => u.id === invite.unitId)?.name;
            const href = linkFor(invite.token);
            return (
              <article key={invite.id} className="approval-card">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-[var(--primary)]"
                  checked={selectedInvites.includes(invite.id)}
                  onChange={() => setSelectedInvites((prev) => prev.includes(invite.id) ? prev.filter((id) => id !== invite.id) : [...prev, invite.id])}
                  aria-label={`Select invite for ${invite.email}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold break-all">{invite.email}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {invite.role.replaceAll("_", " ")}{unitName ? ` · ${unitName}` : ""} · <span className="font-semibold">{invite.status}</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  {invite.status === "pending" && (
                    <>
                      <button
                        type="button"
                        className="btn ghost slim"
                        disabled={busyRowId === invite.id || batchSending}
                        onClick={() => void handleResendSingleInvite(invite.id, invite.email)}
                      >
                        {busyRowId === invite.id ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                        {busyRowId === invite.id ? "Sending…" : "Email Now"}
                      </button>
                      <button
                        type="button"
                        className="btn ghost slim"
                        onClick={async () => {
                          await navigator.clipboard.writeText(href);
                          setCopied(invite.id);
                          window.setTimeout(() => setCopied(""), 1800);
                        }}
                      >
                        {copied === invite.id ? <Check size={13} /> : <Copy size={13} />} Copy
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="btn ghost slim"
                    onClick={async () => {
                      const result = await deleteEntryAction("invite", invite.id);
                      if (result.ok && result.snapshot) setData(result.snapshot);
                    }}
                  >
                    {copy("ui.delete")}
                  </button>
                </div>
              </article>
            );
          })}
          {visibleInvites.length === 0 && <p className="text-sm text-[var(--muted)]">No invitations prepared for this scope yet.</p>}
        </Panel>
      )}
    </div>
  );
}
