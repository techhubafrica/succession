"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Face, Modal, PageHead, StatTiles } from "@/components/workspace/console";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useWorkspace } from "@/components/workspace/state";
import type { PlatformAccountRow } from "@/app/api/platform/accounts/route";
import type { Role } from "@/lib/types";

type Summary = {
  total: number;
  active: number;
  suspended: number;
  locked: number;
  mfaEnabled: number;
  platformCount: number;
  workspaceCount: number;
};

type FilterMode = "all" | "workspace" | "platform" | "active" | "suspended" | "locked";

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: "institution_admin", label: "Institution Admin" },
  { value: "hr", label: "HR Officer / Manager" },
  { value: "regional_director", label: "Regional Director" },
  { value: "branch_manager", label: "Branch Manager" },
  { value: "supervisor", label: "Supervisor" },
  { value: "employee", label: "Employee" },
  { value: "auditor", label: "Auditor" },
];

function roleLabelOf(acc: PlatformAccountRow): string {
  if (acc.platformRoleLabel) return acc.platformRoleLabel;
  return ROLE_OPTIONS.find((r) => r.value === acc.role)?.label ?? acc.role.replaceAll("_", " ");
}

function randomPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
  let out = "Ag-";
  for (let i = 0; i < 10; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function PlatformAccountsHub() {
  const { setData } = useWorkspace();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [accounts, setAccounts] = useState<PlatformAccountRow[]>([]);
  const [summary, setSummary] = useState<Summary>({
    total: 0,
    active: 0,
    suspended: 0,
    locked: 0,
    mfaEnabled: 0,
    platformCount: 0,
    workspaceCount: 0,
  });
  const [canManage, setCanManage] = useState(false);
  const [primaryOrgName, setPrimaryOrgName] = useState("Aegis Workspace");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Account Inspector Modal
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [resetPassValue, setResetPassValue] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Create Account Drawer
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState(() => randomPassword());
  const [newRole, setNewRole] = useState<Role>("institution_admin");
  const [createdInfo, setCreatedInfo] = useState<{
    displayName: string;
    email: string;
    password: string;
    portalCode: string;
  } | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/platform/accounts", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) {
        setError(data?.error || "Could not load accounts.");
        return;
      }
      setAccounts(data.accounts ?? []);
      if (data.summary) setSummary(data.summary);
      setCanManage(Boolean(data.canManage));
      if (data.primaryOrgName) setPrimaryOrgName(data.primaryOrgName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (filter === "workspace" && acc.platformRole) return false;
      if (filter === "platform" && !acc.platformRole) return false;
      if (filter === "active" && acc.status !== "active") return false;
      if (filter === "suspended" && acc.status !== "suspended") return false;
      if (filter === "locked" && acc.status !== "locked") return false;
      if (q) {
        const hay = `${acc.displayName} ${acc.email} ${acc.username} ${acc.organizationName} ${roleLabelOf(acc)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, filter, search]);

  const selectableIds = useMemo(
    () => filtered.filter((a) => !a.isSelf).map((a) => a.id),
    [filtered],
  );
  const validSelected = useMemo(
    () => selectedIds.filter((id) => selectableIds.includes(id)),
    [selectableIds, selectedIds],
  );

  const inspected = useMemo(
    () => accounts.find((a) => a.id === inspectId) ?? null,
    [accounts, inspectId],
  );

  async function runAccountAction(action: string, payload: Record<string, unknown>) {
    if (busy) return false;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/platform/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ action, payload }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) {
        setNotice({ tone: "err", text: data?.error || "Action could not be completed." });
        return false;
      }
      if (Array.isArray(data.accounts)) setAccounts(data.accounts);
      if (data.summary) setSummary(data.summary);
      if (data.snapshot) setData(data.snapshot);
      if (data.message) setNotice({ tone: "ok", text: data.message });
      if (action === "createAccount" && data.created) {
        setCreatedInfo(data.created);
      }
      return true;
    } catch (err) {
      setNotice({ tone: "err", text: err instanceof Error ? err.message : "Request failed." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault();
    const ok = await runAccountAction("createAccount", {
      displayName: newName,
      email: newEmail,
      username: newUsername || newEmail,
      password: newPassword,
      role: newRole,
    });
    if (ok) {
      setNewName("");
      setNewEmail("");
      setNewUsername("");
      setNewPassword(randomPassword());
      setCreateOpen(false);
    }
  }

  async function copyText(key: string, val: string) {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-5">
      <PageHead
        icon={<Users size={22} />}
        title="All Accounts"
        subtitle="Review every user and administrator account across the platform, inspect sign-in activity, suspend or unlock access, reset passwords or 2FA, and delete accounts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <button
                type="button"
                className="btn slim"
                onClick={() => setCreateOpen((v) => !v)}
              >
                {createOpen ? <X size={14} /> : <UserPlus size={14} />}
                {createOpen ? "Close Form" : "Create Account"}
              </button>
            )}
            <ExportMenu
              getData={() => ({
                filename: "aegis-all-accounts",
                sheetName: "All Accounts",
                headers: ["Name", "Email", "Username", "Scope / Organisation", "Role", "Status", "2FA", "Last Sign-In"],
                rows: accounts.map((a) => [
                  a.displayName,
                  a.email,
                  a.username,
                  a.organizationName,
                  roleLabelOf(a),
                  a.status,
                  a.mfaEnabled ? "Enabled" : "Off",
                  a.lastSessionAt ? new Date(a.lastSessionAt).toLocaleString() : "Never",
                ]),
              })}
            />
          </div>
        }
      />

      <StatTiles
        items={[
          { label: "Total Accounts", value: String(summary.total), tone: "blue" },
          { label: "Active", value: String(summary.active), tone: "green" },
          { label: "Suspended / Locked", value: `${summary.suspended} / ${summary.locked}`, tone: summary.suspended + summary.locked > 0 ? "amber" : "green" },
          { label: "2FA Enabled", value: `${summary.mfaEnabled} / ${summary.total}`, tone: "teal" },
        ]}
      />

      {/* Created Account Credentials Banner */}
      {createdInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--success)]/35 bg-[color-mix(in_oklab,var(--success)_10%,var(--surface))] p-4 text-xs sm:text-sm">
          <div>
            <p className="font-bold text-[var(--ink)]">
              Account created for {createdInfo.displayName} ({primaryOrgName})
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Login: <code className="font-mono font-semibold text-[var(--ink)]">{createdInfo.email}</code> · Password:{" "}
              <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono font-bold text-[var(--ink)]">
                {createdInfo.password}
              </code>{" "}
              · Portal: <code className="font-mono">/portal/{createdInfo.portalCode}</code>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn ghost slim"
              onClick={() =>
                void copyText(
                  "created-creds",
                  `Aegis Login (${primaryOrgName})\nURL: ${window.location.origin}/login\nPortal: ${window.location.origin}/portal/${createdInfo.portalCode}\nEmail: ${createdInfo.email}\nPassword: ${createdInfo.password}`,
                )
              }
            >
              {copiedKey === "created-creds" ? <Check size={13} /> : <Copy size={13} />}
              {copiedKey === "created-creds" ? "Copied" : "Copy Credentials"}
            </button>
            <button type="button" className="btn ghost slim" onClick={() => setCreatedInfo(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Create Workspace Account Drawer */}
      <AnimatePresence initial={false}>
        {canManage && createOpen && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            onSubmit={handleCreateSubmit}
            className="panel space-y-4 overflow-hidden border-[var(--primary)]/30"
          >
            <div>
              <h3 className="text-sm font-bold text-[var(--ink)]">Create Workspace User / Institution Admin</h3>
              <p className="text-xs text-[var(--muted)]">
                Creates an active sign-in account inside <strong>{primaryOrgName}</strong> with its own personal portal link.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="field-label">
                Full Name
                <input className="field" required minLength={2} value={newName} onChange={(e) => setNewName(e.target.value)} />
              </label>
              <label className="field-label">
                Email Address
                <input className="field" type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
              </label>
              <label className="field-label">
                Role
                <select className="field" value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Username (optional — defaults to email)
                <input className="field" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} />
              </label>
              <label className="field-label">
                Temporary Password
                <input className="field font-mono" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </label>
              <div className="flex items-end">
                <button type="submit" className="btn w-full justify-center" disabled={busy}>
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
                  Create Account
                </button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Search & Filter Toolbar */}
      <section className="panel space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input
              className="field pl-9"
              placeholder="Search by name, email, username, organisation, or role..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex-wrap">
            {[
              { id: "all" as const, label: `All (${summary.total})` },
              { id: "workspace" as const, label: `Institution (${summary.workspaceCount})` },
              { id: "platform" as const, label: `Platform (${summary.platformCount})` },
              { id: "active" as const, label: `Active (${summary.active})` },
              { id: "suspended" as const, label: `Suspended (${summary.suspended})` },
              { id: "locked" as const, label: `Locked (${summary.locked})` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  filter === item.id
                    ? "bg-[var(--primary)] text-white"
                    : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                {item.label}
              </button>
            ))}
            <button type="button" className="btn ghost slim shrink-0" onClick={() => void loadAccounts()}>
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
              notice.tone === "ok"
                ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
            }`}
          >
            {notice.tone === "ok" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}

        {canManage && validSelected.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--primary)]/30 bg-[var(--primary)]/6 px-3.5 py-2.5">
            <BulkActionBar
              selectedCount={validSelected.length}
              totalCount={selectableIds.length}
              allSelected={selectableIds.length > 0 && validSelected.length === selectableIds.length}
              onToggleAll={() =>
                setSelectedIds(validSelected.length === selectableIds.length ? [] : selectableIds)
              }
              onClear={() => setSelectedIds([])}
              deleting={busy}
              onDelete={async () => {
                if (!window.confirm(`Permanently delete ${validSelected.length} selected account(s)? This cannot be undone.`)) return;
                const ok = await runAccountAction("delete", { userIds: validSelected });
                if (ok) setSelectedIds([]);
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn ghost slim"
                disabled={busy}
                onClick={async () => {
                  const ok = await runAccountAction("suspend", { userIds: validSelected });
                  if (ok) setSelectedIds([]);
                }}
              >
                <Ban size={13} /> Suspend Selected
              </button>
              <button
                type="button"
                className="btn ghost slim"
                disabled={busy}
                onClick={async () => {
                  const ok = await runAccountAction("activate", { userIds: validSelected });
                  if (ok) setSelectedIds([]);
                }}
              >
                <UserCheck size={13} /> Activate Selected
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Accounts Table */}
      <section className="suite-card overflow-x-auto">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--muted)]">
            <Loader2 size={18} className="animate-spin text-[var(--primary)]" />
            Loading accounts directory...
          </div>
        ) : error ? (
          <div className="flex items-center justify-between gap-3 p-4 text-sm text-[var(--danger)]">
            <span>{error}</span>
            <button type="button" className="btn ghost slim" onClick={() => void loadAccounts()}>
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-[var(--muted)]">
            No accounts match your current search or filter.
          </p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                {canManage && (
                  <th className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all accounts"
                      className="h-4 w-4 rounded accent-[var(--primary)]"
                      checked={selectableIds.length > 0 && validSelected.length === selectableIds.length}
                      onChange={() =>
                        setSelectedIds(validSelected.length === selectableIds.length ? [] : selectableIds)
                      }
                    />
                  </th>
                )}
                <th>Account</th>
                <th>Scope / Role</th>
                <th>Status &amp; 2FA</th>
                <th>Last Activity</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((acc) => {
                const checked = validSelected.includes(acc.id);
                return (
                  <tr key={acc.id}>
                    {canManage && (
                      <td>
                        <input
                          type="checkbox"
                          disabled={acc.isSelf}
                          aria-label={`Select ${acc.displayName}`}
                          className="h-4 w-4 rounded accent-[var(--primary)]"
                          checked={checked}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(acc.id) ? prev.filter((id) => id !== acc.id) : [...prev, acc.id],
                            )
                          }
                        />
                      </td>
                    )}
                    <td>
                      <div className="flex items-center gap-3">
                        <Face name={acc.displayName} src={acc.avatarDataUrl} size={36} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <strong className="text-sm font-bold text-[var(--ink)]">{acc.displayName}</strong>
                            {acc.isSelf && <span className="pill ok">You</span>}
                          </div>
                          <p className="text-xs text-[var(--muted)]">{acc.email}</p>
                          {acc.username.toLowerCase() !== acc.email.toLowerCase() && (
                            <p className="font-mono text-[0.68rem] text-[var(--muted)]">@{acc.username}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`pill ${acc.platformRole ? "ok" : "muted"}`}>{roleLabelOf(acc)}</span>
                      <p className="mt-1 text-xs text-[var(--muted)]">{acc.organizationName}</p>
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`pill ${
                            acc.status === "active" ? "ok" : acc.status === "suspended" ? "bad" : "wait"
                          }`}
                        >
                          {acc.status}
                        </span>
                        {acc.mfaEnabled && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[0.66rem] font-semibold text-emerald-700 dark:text-emerald-300">
                            <ShieldCheck size={11} /> 2FA
                          </span>
                        )}
                      </div>
                      {acc.blockedReason && (
                        <p className="mt-1 max-w-[200px] truncate text-[0.7rem] text-[var(--danger)]" title={acc.blockedReason}>
                          {acc.blockedReason}
                        </p>
                      )}
                    </td>
                    <td className="text-xs text-[var(--muted)]">
                      {acc.lastSessionAt ? (
                        <>
                          <span className="block text-[var(--ink)]">
                            {new Date(acc.lastSessionAt).toLocaleString()}
                          </span>
                          <span className="capitalize">{acc.lastSessionResult}</span>
                        </>
                      ) : (
                        "No sign-ins yet"
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          className="btn ghost slim"
                          onClick={() => {
                            setInspectId(acc.id);
                            setResetPassValue("");
                            setSuspendReason(acc.blockedReason || "");
                          }}
                        >
                          <Eye size={13} /> Review
                        </button>
                        {canManage && !acc.isSelf && acc.status === "locked" && (
                          <button
                            type="button"
                            className="btn ghost slim"
                            disabled={busy}
                            onClick={() => void runAccountAction("unlock", { userId: acc.id })}
                          >
                            <Unlock size={13} /> Unlock
                          </button>
                        )}
                        {canManage && !acc.isSelf && (
                          <button
                            type="button"
                            className="btn ghost slim"
                            disabled={busy}
                            onClick={() =>
                              void runAccountAction(acc.blocked ? "activate" : "suspend", { userId: acc.id })
                            }
                          >
                            {acc.blocked ? <UserCheck size={13} /> : <Ban size={13} />}
                            {acc.blocked ? "Activate" : "Suspend"}
                          </button>
                        )}
                        {canManage && !acc.isSelf && (
                          <button
                            type="button"
                            className="btn ghost slim text-[var(--danger)]"
                            disabled={busy}
                            onClick={async () => {
                              if (!window.confirm(`Permanently delete ${acc.displayName} (${acc.email})? This cannot be undone.`)) return;
                              await runAccountAction("delete", { userId: acc.id });
                            }}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Account Review & Control Modal */}
      {inspected && (
        <Modal wide title={`Account Review · ${inspected.displayName}`} onClose={() => setInspectId(null)}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4">
              <div className="flex items-center gap-3.5">
                <Face name={inspected.displayName} src={inspected.avatarDataUrl} size={56} />
                <div>
                  <h3 className="text-base font-bold text-[var(--ink)]">{inspected.displayName}</h3>
                  <p className="text-xs text-[var(--muted)]">{inspected.email} · @{inspected.username}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className={`pill ${inspected.status === "active" ? "ok" : inspected.status === "suspended" ? "bad" : "wait"}`}>
                      {inspected.status}
                    </span>
                    <span className="pill muted">{roleLabelOf(inspected)}</span>
                    <span className="pill muted">{inspected.organizationName}</span>
                  </div>
                </div>
              </div>

              {inspected.portalCode && (
                <button
                  type="button"
                  className="btn ghost slim font-mono text-xs"
                  onClick={() =>
                    void copyText("portal", `${window.location.origin}/portal/${inspected.portalCode}`)
                  }
                >
                  {copiedKey === "portal" ? <Check size={13} /> : <Copy size={13} />}
                  /portal/{inspected.portalCode}
                </button>
              )}
            </div>

            {canManage && !inspected.isSelf && (
              <div className="grid gap-4 md:grid-cols-2">
                {/* Access & Status Controls */}
                <div className="space-y-3 rounded-2xl border border-[var(--line)] p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Access &amp; Security Controls
                  </p>
                  <label className="field-label">
                    Suspension Reason (optional)
                    <input
                      className="field"
                      placeholder="e.g., Policy review or offboarding"
                      value={suspendReason}
                      onChange={(e) => setSuspendReason(e.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn slim"
                      disabled={busy}
                      onClick={() =>
                        void runAccountAction(inspected.blocked ? "activate" : "suspend", {
                          userId: inspected.id,
                          reason: suspendReason,
                        })
                      }
                    >
                      {inspected.blocked ? <UserCheck size={14} /> : <Ban size={14} />}
                      {inspected.blocked ? "Activate Account" : "Suspend Account"}
                    </button>
                    {inspected.status === "locked" && (
                      <button
                        type="button"
                        className="btn ghost slim"
                        disabled={busy}
                        onClick={() => void runAccountAction("unlock", { userId: inspected.id })}
                      >
                        <Unlock size={14} /> Clear Lockout
                      </button>
                    )}
                    {inspected.mfaEnabled && (
                      <button
                        type="button"
                        className="btn ghost slim"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Disable 2FA for ${inspected.displayName}?`)) return;
                          void runAccountAction("resetMfa", { userId: inspected.id });
                        }}
                      >
                        <ShieldOff size={14} /> Reset 2FA
                      </button>
                    )}
                  </div>
                </div>

                {/* Reset Password & Role Controls */}
                <div className="space-y-3 rounded-2xl border border-[var(--line)] p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Password &amp; Role Management
                  </p>
                  <div className="flex gap-2">
                    <input
                      className="field flex-1 font-mono text-xs"
                      type="text"
                      placeholder="Set new temporary password..."
                      value={resetPassValue}
                      onChange={(e) => setResetPassValue(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn ghost slim"
                      onClick={() => setResetPassValue(randomPassword())}
                    >
                      Generate
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn slim"
                    disabled={busy || resetPassValue.length < 8}
                    onClick={async () => {
                      const ok = await runAccountAction("resetPassword", {
                        userId: inspected.id,
                        newPassword: resetPassValue,
                      });
                      if (ok) {
                        void copyText("new-pass", resetPassValue);
                      }
                    }}
                  >
                    <KeyRound size={14} /> Update Password
                  </button>

                  {!inspected.platformRole && (
                    <label className="field-label pt-2">
                      Workspace Role
                      <select
                        className="field"
                        value={inspected.role}
                        disabled={busy}
                        onChange={(e) =>
                          void runAccountAction("changeRole", {
                            userId: inspected.id,
                            role: e.target.value,
                          })
                        }
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>{r.label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* Recent Sign-In Activity */}
            <div className="space-y-2 rounded-2xl border border-[var(--line)] p-4">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                <Lock size={12} /> Recent Sign-In History
              </p>
              {inspected.recentSessions.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">No sign-in attempts recorded for this account yet.</p>
              ) : (
                <ul className="divide-y divide-[var(--line)] text-xs">
                  {inspected.recentSessions.map((ses) => (
                    <li key={ses.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="font-medium text-[var(--ink)]">{ses.note}</span>
                      <span className="flex items-center gap-2">
                        <span className={`pill ${ses.result === "success" ? "ok" : ses.result === "locked" ? "bad" : "wait"}`}>
                          {ses.result}
                        </span>
                        <span className="text-[var(--muted)]">{new Date(ses.at).toLocaleString()}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Danger Zone: Permanent Delete */}
            {canManage && !inspected.isSelf && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/35 bg-[var(--danger)]/8 p-4">
                <div>
                  <p className="text-sm font-bold text-[var(--danger)]">Delete Account Permanently</p>
                  <p className="text-xs text-[var(--muted)]">
                    Removes this user account, portal link, and preferences from the database immediately.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn !bg-[var(--danger)] text-white"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm(`Permanently delete ${inspected.displayName} (${inspected.email})? This cannot be undone.`)) return;
                    const ok = await runAccountAction("delete", { userId: inspected.id });
                    if (ok) setInspectId(null);
                  }}
                >
                  <Trash2 size={14} /> Delete Account
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
