"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  Edit3,
  Eye,
  Globe2,
  KeyRound,
  Lock,
  Mail,
  Megaphone,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Send,
  Settings,
  Share2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  Wrench,
} from "lucide-react";
import { Face, Modal, PageHead, Panel, StatTiles, ago } from "@/components/workspace/console";
import { AuthenticatorCard } from "@/components/workspace/mfa-card";
import { MailConfigPanel } from "@/components/workspace/mail-config-panel";
import { PlatformSocialPanel } from "@/components/workspace/platform-social-panel";
import { PlatformPublicPagesPanel } from "@/components/workspace/platform-public-pages-panel";
import { useWorkspace } from "@/components/workspace/state";
import {
  getDbHealthAction,
  platformAnnouncementStatusAction,
  platformCleanupAction,
  platformConfigAction,
  platformCreateStaffAction,
  platformDeleteAnnouncementAction,
  platformRemoveStaffAction,
  platformSaveAnnouncementAction,
  platformUnlockUserAction,
  platformUpdateStaffAction,
  verifyAuditChainAction,
} from "@/lib/suite-actions";
import { PLATFORM_POLICY_GUIDES } from "@/lib/config-guides";
import type { DbHealth } from "@/lib/db";
import {
  ALL_PLATFORM_PERMISSIONS,
  DEFAULT_PLATFORM_PERMISSIONS,
  PLATFORM_LABEL,
  PLATFORM_PERMISSION_META,
  hasPlatformPermission,
  platformPermissionsFor,
  resolvePlatformConfig,
} from "@/lib/suite";
import type {
  AnnouncementAudience,
  AnnouncementSeverity,
  PlatformFeatureFlags,
  PlatformPermission,
  PlatformRole,
  Snapshot,
  SystemAnnouncement,
  User,
} from "@/lib/types";

type Runner = (pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }>) => Promise<boolean>;

type SettingsTab = "general" | "public_pages" | "email" | "social" | "team" | "announcements" | "features" | "health";

const PERMISSION_GROUPS: ("Monitoring" | "Operations" | "Support" | "Governance")[] = [
  "Monitoring",
  "Operations",
  "Support",
  "Governance",
];

function randomStrongPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  let out = "Ag-";
  for (let i = 0; i < 11; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function PermissionMatrix({
  role,
  selected,
  disabled,
  onChange,
}: {
  role: PlatformRole;
  selected: PlatformPermission[];
  disabled?: boolean;
  onChange: (next: PlatformPermission[]) => void;
}) {
  const isSuper = role === "super_admin";
  const effective = isSuper ? ALL_PLATFORM_PERMISSIONS : selected;

  function toggle(perm: PlatformPermission) {
    if (isSuper || disabled) return;
    if (selected.includes(perm)) {
      onChange(selected.filter((p) => p !== perm));
    } else {
      onChange([...selected, perm]);
    }
  }

  return (
    <div className="space-y-3">
      {isSuper && (
        <p className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary)]/8 px-3 py-2 text-xs text-[var(--primary)]">
          Super Administrators automatically hold all platform permissions. Choose Monitor, Support, or Subscription role to customize granular access.
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {PERMISSION_GROUPS.map((group) => {
          const items = ALL_PLATFORM_PERMISSIONS.filter((p) => PLATFORM_PERMISSION_META[p].group === group);
          return (
            <div key={group} className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3">
              <p className="mb-2 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">{group}</p>
              <div className="space-y-2">
                {items.map((perm) => {
                  const meta = PLATFORM_PERMISSION_META[perm];
                  const checked = effective.includes(perm);
                  return (
                    <label
                      key={perm}
                      className={`flex items-start gap-2.5 rounded-xl px-2 py-1.5 text-xs transition ${
                        isSuper || disabled ? "opacity-75" : "cursor-pointer hover:bg-[var(--surface)]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--primary)]"
                        checked={checked}
                        disabled={isSuper || disabled}
                        onChange={() => toggle(perm)}
                      />
                      <span className="min-w-0">
                        <strong className="block font-semibold text-[var(--ink)]">{meta.label}</strong>
                        <span className="block text-[0.7rem] text-[var(--muted)]">{meta.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PlatformTeamManager({ onRun }: { onRun: Runner }) {
  const { data, user } = useWorkspace();
  const me = data.users.find((u) => u.id === user.id);
  const canManage = hasPlatformPermission(me, "platform.staff.manage");

  const staff = useMemo(
    () => data.users.filter((u) => Boolean(u.platformRole)),
    [data.users],
  );

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState(() => randomStrongPassword());
  const [role, setRole] = useState<PlatformRole>("platform_auditor");
  const [perms, setPerms] = useState<PlatformPermission[]>([...DEFAULT_PLATFORM_PERMISSIONS.platform_auditor]);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [createdCreds, setCreatedCreds] = useState<{ name: string; email: string; password: string } | null>(null);

  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<PlatformRole>("platform_auditor");
  const [editPerms, setEditPerms] = useState<PlatformPermission[]>([]);
  const [editPassword, setEditPassword] = useState("");

  function openEdit(member: User) {
    const r = member.platformRole ?? "platform_auditor";
    setEditTarget(member);
    setEditName(member.displayName);
    setEditRole(r);
    setEditPerms(platformPermissionsFor(member));
    setEditPassword("");
  }

  async function handleAddStaff(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const saved = await onRun(
      platformCreateStaffAction({
        displayName: name,
        email,
        username: username || email,
        password,
        platformRole: role,
        permissions: perms,
      }),
    );
    setSaving(false);
    if (saved) {
      setCreatedCreds({ name, email: username || email, password });
      setName("");
      setEmail("");
      setUsername("");
      setPassword(randomStrongPassword());
      setRole("platform_auditor");
      setPerms([...DEFAULT_PLATFORM_PERMISSIONS.platform_auditor]);
      setAddOpen(false);
    }
  }

  async function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editTarget || saving) return;
    setSaving(true);
    const saved = await onRun(
      platformUpdateStaffAction({
        userId: editTarget.id,
        displayName: editName,
        platformRole: editRole,
        permissions: editPerms,
        ...(editPassword.trim() ? { newPassword: editPassword.trim() } : {}),
      }),
    );
    setSaving(false);
    if (saved) setEditTarget(null);
  }

  const activeCount = staff.filter((s) => !s.blocked).length;
  const monitorCount = staff.filter((s) => s.platformRole !== "super_admin" && !s.blocked).length;
  const mfaCount = staff.filter((s) => s.mfaEnabled).length;

  return (
    <div className="space-y-4">
      <StatTiles
        items={[
          { label: "Total Platform Team", value: String(staff.length), tone: "blue" },
          { label: "Active Accounts", value: String(activeCount), tone: "green" },
          { label: "Delegated Monitors & Staff", value: String(monitorCount), tone: "teal" },
          { label: "2FA Enabled", value: `${mfaCount} / ${staff.length}`, tone: mfaCount === staff.length ? "green" : "amber" },
        ]}
      />

      {createdCreds && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--success)]/35 bg-[color-mix(in_oklab,var(--success)_10%,var(--surface))] p-4 text-sm">
          <div>
            <p className="font-bold text-[var(--ink)]">Platform monitor account created for {createdCreds.name}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Sign-in URL: <code className="font-mono font-semibold text-[var(--ink)]">/admin</code> · Login:{" "}
              <code className="font-mono font-semibold text-[var(--ink)]">{createdCreds.email}</code> · Temporary password:{" "}
              <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono font-bold text-[var(--ink)]">{createdCreds.password}</code>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn ghost slim"
              onClick={async () => {
                await navigator.clipboard.writeText(
                  `Workforce Development & Continuity Platform Console\nURL: ${window.location.origin}/admin\nEmail: ${createdCreds.email}\nPassword: ${createdCreds.password}`,
                );
                setCopiedId("new-creds");
                window.setTimeout(() => setCopiedId(null), 2000);
              }}
            >
              {copiedId === "new-creds" ? <Check size={13} /> : <Copy size={13} />}
              {copiedId === "new-creds" ? "Copied" : "Copy Credentials"}
            </button>
            <button type="button" className="btn ghost slim" onClick={() => setCreatedCreds(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <Panel
        title="Platform Monitors & Access Control"
        icon={<Users size={15} />}
        extra={
          canManage ? (
            <button type="button" className="btn slim !rounded-xl" onClick={() => setAddOpen((v) => !v)}>
              <UserPlus size={14} /> {addOpen ? "Close Form" : "Add Monitor / Admin"}
            </button>
          ) : undefined
        }
      >
        {canManage && addOpen && (
          <form onSubmit={handleAddStaff} className="mb-5 space-y-4 rounded-2xl border border-[var(--primary)]/25 bg-[color-mix(in_oklab,var(--primary)_4%,var(--surface))] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--ink)]">Add a Platform Monitor or Delegated Administrator</h3>
                <p className="text-xs text-[var(--muted)]">
                  Grant scoped access so trusted team members can monitor system health, handle support, or manage subscriptions without full super-admin power.
                </p>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="field-label">
                Full Name
                <input
                  className="field"
                  required
                  minLength={2}
                  placeholder="e.g., Daniel Boateng"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="field-label">
                Work Email
                <input
                  className="field"
                  type="email"
                  required
                  placeholder="monitor@aegis.africa"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="field-label">
                Role Preset
                <select
                  className="field"
                  value={role}
                  onChange={(e) => {
                    const next = e.target.value as PlatformRole;
                    setRole(next);
                    setPerms([...DEFAULT_PLATFORM_PERMISSIONS[next]]);
                  }}
                >
                  <option value="platform_auditor">Platform Monitor / Auditor (Read-only)</option>
                  <option value="support">Platform Support Officer (Chat &amp; Assisted Login)</option>
                  <option value="subscription_admin">Subscription Administrator (Orgs &amp; Plans)</option>
                  <option value="super_admin">Super Administrator (Full Access)</option>
                </select>
              </label>
              <label className="field-label">
                Temporary Password
                <div className="flex gap-2">
                  <input
                    className="field flex-1 font-mono text-xs"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn ghost slim shrink-0"
                    onClick={() => setPassword(randomStrongPassword())}
                    title="Generate strong password"
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
              </label>
            </div>

            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                Granular Access Control ({role === "super_admin" ? ALL_PLATFORM_PERMISSIONS.length : perms.length} permissions enabled)
              </p>
              <PermissionMatrix role={role} selected={perms} onChange={setPerms} />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button type="submit" disabled={saving} className="btn slim">
                <UserPlus size={14} /> {saving ? "Creating…" : "Create Monitor Account"}
              </button>
              <button type="button" className="btn ghost slim" onClick={() => setAddOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="overflow-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Staff Member</th>
                <th>Role Preset</th>
                <th>Access Scope</th>
                <th>Status &amp; 2FA</th>
                <th>Portal Link</th>
                {canManage && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {staff.map((member) => {
                const memberPerms = platformPermissionsFor(member);
                const isPrimary = member.id === "user-platform";
                const isMe = member.id === user.id;
                const portalPath = member.portalCode ? `/portal/${member.portalCode}` : "/admin";
                return (
                  <tr key={member.id}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <Face name={member.displayName} size={32} />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--ink)]">
                            {member.displayName} {isMe && <span className="text-xs font-normal text-[var(--muted)]">(You)</span>}
                          </p>
                          <p className="truncate font-mono text-[0.72rem] text-[var(--muted)]">{member.email}</p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`pill ${member.platformRole === "super_admin" ? "ok" : ""}`}>
                        {PLATFORM_LABEL[member.platformRole!]}
                      </span>
                    </td>
                    <td style={{ minWidth: 220 }}>
                      <div className="flex flex-wrap gap-1">
                        {member.platformRole === "super_admin" ? (
                          <span className="rounded-md bg-[var(--primary)]/10 px-2 py-0.5 text-[0.68rem] font-semibold text-[var(--primary)]">
                            Full Control ({ALL_PLATFORM_PERMISSIONS.length}/{ALL_PLATFORM_PERMISSIONS.length})
                          </span>
                        ) : (
                          <>
                            {memberPerms.slice(0, 3).map((perm) => (
                              <span
                                key={perm}
                                className="rounded-md border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 text-[0.66rem] font-medium text-[var(--ink)]"
                              >
                                {PLATFORM_PERMISSION_META[perm].label}
                              </span>
                            ))}
                            {memberPerms.length > 3 && (
                              <span className="rounded-md bg-[var(--primary)]/10 px-1.5 py-0.5 text-[0.66rem] font-semibold text-[var(--primary)]">
                                +{memberPerms.length - 3} more
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`pill ${member.blocked ? "bad" : "ok"}`}>
                          {member.blocked ? "Suspended" : "Active"}
                        </span>
                        <span className={`pill ${member.mfaEnabled ? "ok" : "wait"}`}>
                          2FA {member.mfaEnabled ? "On" : "Off"}
                        </span>
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                        onClick={async () => {
                          await navigator.clipboard.writeText(`${window.location.origin}${portalPath}`);
                          setCopiedId(member.id);
                          window.setTimeout(() => setCopiedId(null), 1800);
                        }}
                      >
                        {copiedId === member.id ? <Check size={12} /> : <Copy size={12} />}
                        {copiedId === member.id ? "Copied" : "Copy link"}
                      </button>
                    </td>
                    {canManage && (
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            className="btn ghost slim !px-2.5 !py-1 !text-xs"
                            onClick={() => openEdit(member)}
                          >
                            <Edit3 size={12} /> Access
                          </button>
                          {!isPrimary && !isMe && (
                            <button
                              type="button"
                              className="btn ghost slim !px-2.5 !py-1 !text-xs"
                              onClick={() =>
                                void onRun(
                                  platformUpdateStaffAction({
                                    userId: member.id,
                                    blocked: !member.blocked,
                                  }),
                                )
                              }
                            >
                              {member.blocked ? <PlayCircle size={12} /> : <PauseCircle size={12} />}
                              {member.blocked ? "Restore" : "Suspend"}
                            </button>
                          )}
                          {!isPrimary && !isMe && (
                            <button
                              type="button"
                              className="icon-btn grid h-7 w-7"
                              aria-label={`Remove ${member.displayName}`}
                              title="Remove monitor"
                              onClick={async () => {
                                if (await confirmDialog(`Permanently remove platform monitor "${member.displayName}"?`)) {
                                  void onRun(platformRemoveStaffAction(member.id));
                                }
                              }}
                            >
                              <Trash2 size={13} className="text-[var(--danger)]" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {editTarget && (
        <Modal wide title={`Access Control · ${editTarget.displayName}`} onClose={() => setEditTarget(null)}>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <label className="field-label">
                Display Name
                <input
                  className="field"
                  required
                  minLength={2}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </label>
              <label className="field-label">
                Role Preset
                <select
                  className="field"
                  disabled={editTarget.id === "user-platform"}
                  value={editRole}
                  onChange={(e) => {
                    const next = e.target.value as PlatformRole;
                    setEditRole(next);
                    setEditPerms([...DEFAULT_PLATFORM_PERMISSIONS[next]]);
                  }}
                >
                  <option value="platform_auditor">Platform Monitor / Auditor</option>
                  <option value="support">Platform Support Officer</option>
                  <option value="subscription_admin">Subscription Administrator</option>
                  <option value="super_admin">Super Administrator</option>
                </select>
              </label>
            </div>

            <PermissionMatrix
              role={editRole}
              selected={editPerms}
              disabled={editTarget.id === "user-platform"}
              onChange={setEditPerms}
            />

            <div className="grid gap-3 border-t border-[var(--line)] pt-3 md:grid-cols-2">
              <label className="field-label">
                Reset Password (leave blank to keep current)
                <input
                  className="field font-mono text-xs"
                  placeholder="Enter new password…"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                />
              </label>
              <div className="flex items-end">
                {editTarget.mfaEnabled && (
                  <button
                    type="button"
                    className="btn ghost slim"
                    onClick={async () => {
                      if (!(await confirmDialog(`Reset 2FA authenticator for ${editTarget.displayName}?`))) return;
                      const ok = await onRun(platformUpdateStaffAction({ userId: editTarget.id, resetMfa: true }));
                      if (ok) setEditTarget(null);
                    }}
                  >
                    <KeyRound size={13} /> Reset User&apos;s 2FA
                  </button>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn ghost slim" onClick={() => setEditTarget(null)}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn slim">
                <Check size={14} /> {saving ? "Saving…" : "Save Access Control"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function AnnouncementsManager({ onRun }: { onRun: Runner }) {
  const { data, user } = useWorkspace();
  const me = data.users.find((u) => u.id === user.id);
  const canAnnounce = hasPlatformPermission(me, "platform.announcements");
  const announcements = data.announcements ?? [];

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [severity, setSeverity] = useState<AnnouncementSeverity>("info");
  const [audience, setAudience] = useState<AnnouncementAudience>("all");
  const [pinned, setPinned] = useState(true);
  const [dismissible, setDismissible] = useState(true);
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaHref, setCtaHref] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);

  const activeUsersCount = data.users.filter((u) => !u.blocked).length;
  const publishedCount = announcements.filter((a) => a.status === "published").length;
  const draftCount = announcements.filter((a) => a.status === "draft").length;

  function loadForEdit(ann: SystemAnnouncement) {
    setEditingId(ann.id);
    setTitle(ann.title);
    setBody(ann.body);
    setSeverity(ann.severity);
    setAudience(ann.audience);
    setPinned(Boolean(ann.pinned));
    setDismissible(ann.dismissible !== false);
    setCtaLabel(ann.ctaLabel ?? "");
    setCtaHref(ann.ctaHref ?? "");
    setExpiresAt(ann.expiresAt ? ann.expiresAt.slice(0, 10) : "");
  }

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setBody("");
    setSeverity("info");
    setAudience("all");
    setPinned(true);
    setDismissible(true);
    setCtaLabel("");
    setCtaHref("");
    setExpiresAt("");
  }

  async function save(status: "draft" | "published") {
    if (saving) return;
    setSaving(true);
    const saved = await onRun(
      platformSaveAnnouncementAction({
        id: editingId ?? undefined,
        title,
        body,
        severity,
        audience,
        status,
        pinned,
        dismissible,
        ctaLabel: ctaLabel || undefined,
        ctaHref: ctaHref || undefined,
        expiresAt: expiresAt ? `${expiresAt}T23:59:59.000Z` : undefined,
      }),
    );
    setSaving(false);
    if (saved) resetForm();
  }

  const previewTone =
    severity === "critical"
      ? "var(--danger)"
      : severity === "warning"
        ? "var(--warning)"
        : severity === "success"
          ? "var(--success)"
          : "var(--primary)";

  return (
    <div className="space-y-4">
      <StatTiles
        items={[
          { label: "Published Live", value: String(publishedCount), tone: "green" },
          { label: "Drafts", value: String(draftCount), tone: "amber" },
          { label: "Total Announcements", value: String(announcements.length), tone: "blue" },
          { label: "Active System Users", value: String(activeUsersCount), tone: "teal" },
        ]}
      />

      {canAnnounce && (
        <Panel
          title={editingId ? "Edit System Announcement" : "Create System-Wide Announcement"}
          icon={<Megaphone size={15} />}
          extra={
            editingId ? (
              <button type="button" className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]" onClick={resetForm}>
                Cancel editing
              </button>
            ) : undefined
          }
        >
          <div className="space-y-4">
            <p className="text-xs text-[var(--muted)]">
              Published announcements appear immediately as a top banner across every matching user&apos;s dashboard and are delivered to their notification center.
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="field-label md:col-span-2">
                Announcement Headline
                <input
                  className="field"
                  required
                  minLength={3}
                  maxLength={120}
                  placeholder="e.g., New Succession Analytics & Q1 Appraisal Cycle Now Live"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="field-label md:col-span-2">
                Message Body
                <textarea
                  className="field min-h-24"
                  required
                  minLength={5}
                  maxLength={1500}
                  placeholder="Write the full announcement users should see across the system…"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
              <label className="field-label">
                Severity / Tone
                <select className="field" value={severity} onChange={(e) => setSeverity(e.target.value as AnnouncementSeverity)}>
                  <option value="info">Info (Blue · General Update)</option>
                  <option value="success">Success (Green · New Feature / Release)</option>
                  <option value="warning">Warning (Amber · Scheduled Action / Notice)</option>
                  <option value="critical">Critical (Red · Urgent System Alert)</option>
                </select>
              </label>
              <label className="field-label">
                Target Audience
                <select className="field" value={audience} onChange={(e) => setAudience(e.target.value as AnnouncementAudience)}>
                  <option value="all">All Users on the System (Workspaces + Platform)</option>
                  <option value="workspace_users">All Workspace Users Only</option>
                  <option value="admins_only">Organisation Admins, HR &amp; Platform Staff Only</option>
                </select>
              </label>
              <label className="field-label">
                Optional Action Button Label
                <input
                  className="field"
                  maxLength={40}
                  placeholder="e.g., Open Reports"
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                />
              </label>
              <label className="field-label">
                Optional Action Link
                <input
                  className="field"
                  maxLength={200}
                  placeholder="e.g., /app/reports or https://..."
                  value={ctaHref}
                  onChange={(e) => setCtaHref(e.target.value)}
                />
              </label>
              <label className="field-label">
                Auto-Expire Date (optional)
                <input
                  className="field"
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap items-center gap-4 pt-5 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded accent-[var(--primary)]"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                  />
                  Pin to top banner
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded accent-[var(--primary)]"
                    checked={dismissible}
                    onChange={(e) => setDismissible(e.target.checked)}
                  />
                  Allow users to dismiss
                </label>
              </div>
            </div>

            {(title.trim() || body.trim()) && (
              <div className="space-y-1.5">
                <p className="inline-flex items-center gap-1 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                  <Eye size={12} /> Live User Banner Preview
                </p>
                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs"
                  style={{
                    borderColor: `color-mix(in oklab, ${previewTone} 35%, var(--line))`,
                    background: `color-mix(in oklab, ${previewTone} 10%, var(--surface))`,
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-[var(--ink)]">{title || "Announcement Headline"}</span>
                    <p className="mt-0.5 text-[var(--muted)]">{body || "Your announcement body will appear here…"}</p>
                  </div>
                  {ctaLabel && (
                    <span className="rounded-lg px-2.5 py-1 font-semibold text-white" style={{ background: previewTone }}>
                      {ctaLabel}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={saving || title.trim().length < 3 || body.trim().length < 5}
                className="btn slim"
                onClick={() => void save("published")}
              >
                <Send size={14} /> {saving ? "Publishing…" : "Publish Announcement to Users"}
              </button>
              <button
                type="button"
                disabled={saving || title.trim().length < 3 || body.trim().length < 5}
                className="btn ghost slim"
                onClick={() => void save("draft")}
              >
                Save as Draft
              </button>
            </div>
          </div>
        </Panel>
      )}

      <Panel title="Published & Draft Announcements" icon={<Megaphone size={15} />}>
        {announcements.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No announcements created yet. Publish one above and every user on the system will see it immediately.</p>
        ) : (
          <div className="space-y-3">
            {announcements.map((ann) => {
              const ackCount = ann.acknowledgedBy?.length ?? 0;
              const statusPill =
                ann.status === "published" ? "ok" : ann.status === "draft" ? "wait" : "muted";
              return (
                <article
                  key={ann.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_40%,var(--surface))] p-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-bold text-[var(--ink)]">{ann.title}</h4>
                      <span className={`pill ${statusPill}`}>{ann.status}</span>
                      <span className="pill">{ann.severity}</span>
                      <span className="rounded-md bg-[var(--surface)] px-2 py-0.5 text-[0.68rem] font-semibold text-[var(--muted)]">
                        {ann.audience === "all" ? "All users" : ann.audience === "workspace_users" ? "Workspace users" : "Admins & HR"}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--muted)]">{ann.body}</p>
                    <p className="text-xs text-[var(--muted)]">
                      By {ann.createdBy} · {ann.publishedAt ? `Published ${ago(ann.publishedAt)}` : `Created ${ago(ann.createdAt)}`}
                      {ann.status === "published" ? ` · Acknowledged by ${ackCount} / ${activeUsersCount} users` : ""}
                      {ann.expiresAt ? ` · Expires ${ann.expiresAt.slice(0, 10)}` : ""}
                    </p>
                  </div>
                  {canAnnounce && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ann.status !== "published" ? (
                        <button
                          type="button"
                          className="btn slim !px-3 !py-1.5 !text-xs"
                          onClick={() => void onRun(platformAnnouncementStatusAction(ann.id, "published"))}
                        >
                          <Send size={12} /> Publish
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn ghost slim !px-3 !py-1.5 !text-xs"
                          onClick={() => void onRun(platformAnnouncementStatusAction(ann.id, "archived"))}
                        >
                          Archive
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn ghost slim !px-2.5 !py-1.5 !text-xs"
                        onClick={() => loadForEdit(ann)}
                      >
                        <Edit3 size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        className="icon-btn grid h-8 w-8"
                        aria-label={`Delete ${ann.title}`}
                        onClick={async () => {
                          if (await confirmDialog(`Delete announcement "${ann.title}"?`)) {
                            void onRun(platformDeleteAnnouncementAction(ann.id));
                          }
                        }}
                      >
                        <Trash2 size={13} className="text-[var(--danger)]" />
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}

const FEATURE_META: { key: keyof PlatformFeatureFlags; title: string; description: string }[] = [
  {
    key: "supportAssistedAccess",
    title: "Consent-Gated Assisted Support Login",
    description: "Allow authorized support officers to request user approval and log in to user accounts to fix dashboard issues.",
  },
  {
    key: "selfRegistration",
    title: "Public Organisation Self-Registration",
    description: "Allow new institutions to sign up for a trial workspace from the public /register page.",
  },
  {
    key: "aiAssistant",
    title: "THA Assistant & AutoPilot",
    description: "Enable contextual AI insights and human-in-the-loop AutoPilot drafts across workspaces.",
  },
  {
    key: "dataExports",
    title: "CSV & Excel Data Exports",
    description: "Allow authorized roles to download CSV and .xlsx reports across workspace modules.",
  },
  {
    key: "publicPortalLinks",
    title: "Personal Portal Sign-In URLs",
    description: "Provide dedicated /portal/<code> sign-in URLs for employees and platform administrators.",
  },
  {
    key: "multiLanguage",
    title: "Multi-Language Interface Switcher",
    description: "Enable the 10-language locale switcher in workspace and control plane headers.",
  },
];

function FeatureFlagsPanel({ canConfig, onRun }: { canConfig: boolean; onRun: Runner }) {
  const { data } = useWorkspace();
  const cfg = resolvePlatformConfig(data.platformConfig);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function toggle(key: keyof PlatformFeatureFlags) {
    if (!canConfig || busyKey) return;
    setBusyKey(key);
    const nextVal = !cfg.features[key];
    await onRun(
      platformConfigAction({
        features: { ...cfg.features, [key]: nextVal },
        ...(key === "selfRegistration" ? { allowSelfRegistration: nextVal } : {}),
        ...(key === "supportAssistedAccess" ? { allowSupportImpersonation: nextVal } : {}),
      }),
    );
    setBusyKey(null);
  }

  return (
    <Panel title="Platform Feature Flags & Capabilities" icon={<Sliders size={15} />}>
      <p className="mb-4 text-xs text-[var(--muted)]">
        Toggle global platform capabilities on or off in real time. Every change is cryptographically recorded in the platform audit chain.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {FEATURE_META.map((item) => {
          const on = Boolean(cfg.features[item.key]);
          return (
            <div
              key={item.key}
              className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-4"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Sparkles size={14} className={on ? "text-[var(--primary)]" : "text-[var(--muted)]"} />
                  <h4 className="text-sm font-bold text-[var(--ink)]">{item.title}</h4>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{item.description}</p>
              </div>
              <button
                type="button"
                disabled={!canConfig || busyKey === item.key}
                onClick={() => void toggle(item.key)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition ${
                  on
                    ? "bg-[var(--success)]/15 text-[var(--success)] ring-1 ring-[var(--success)]/35"
                    : "bg-[var(--line)] text-[var(--muted)]"
                }`}
              >
                {busyKey === item.key ? "Saving…" : on ? "Enabled" : "Disabled"}
              </button>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function SystemHealthPanel({ canConfig, onRun }: { canConfig: boolean; onRun: Runner }) {
  const { data } = useWorkspace();
  const [dbHealth, setDbHealth] = useState<DbHealth | null>(null);
  const [checkingDb, setCheckingDb] = useState(false);
  const [auditCheck, setAuditCheck] = useState<{ total: number; verified: number; intact: boolean; checkedAt: string } | null>(null);
  const [verifyingAudit, setVerifyingAudit] = useState(false);
  const [cleanupMsg, setCleanupMsg] = useState("");

  const refreshDb = useCallback(async () => {
    setCheckingDb(true);
    try {
      const h = await getDbHealthAction();
      setDbHealth(h);
    } catch {
      setDbHealth(null);
    } finally {
      setCheckingDb(false);
    }
  }, []);

  useEffect(() => {
    void refreshDb();
  }, [refreshDb]);

  const lockedOrBlocked = useMemo(
    () =>
      data.users.filter(
        (u) => Boolean(u.blocked) || Boolean(u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now()) || (u.failedAttempts ?? 0) >= 3,
      ),
    [data.users],
  );

  function downloadBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      platformConfig: data.platformConfig,
      organisations: data.platformOrgs.map((o) => ({
        id: o.id,
        name: o.name,
        plan: o.plan,
        status: o.status,
        seats: o.seats,
        usedSeats: o.usedSeats,
        renewsOn: o.renewsOn,
        country: o.country,
      })),
      announcements: data.announcements ?? [],
      auditCount: data.audit.length,
      recentAudit: data.audit.slice(-100),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aegis-platform-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Database & Storage Diagnostics"
          icon={<Database size={15} />}
          extra={
            <button type="button" className="btn ghost slim !text-xs" disabled={checkingDb} onClick={() => void refreshDb()}>
              <RefreshCw size={12} /> {checkingDb ? "Checking…" : "Re-check"}
            </button>
          }
        >
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3">
              <span className={`sys-mark ${dbHealth?.ok || dbHealth?.engine === "json-fallback" ? "ok" : "wait"}`}>
                {dbHealth?.ok ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
              </span>
              <div>
                <p className="font-bold text-[var(--ink)]">
                  {dbHealth?.ok
                    ? "PostgreSQL Connected & Healthy"
                    : dbHealth?.engine === "json-fallback"
                      ? "Local JSON Store Active"
                      : "Checking storage engine…"}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {dbHealth?.ok
                    ? `${dbHealth.version ?? "PostgreSQL"} · ${dbHealth.database} @ ${dbHealth.host}:${dbHealth.port} (${dbHealth.latencyMs}ms · ${dbHealth.tables} tables)`
                    : dbHealth?.error ?? "Configure DATABASE_URL in .env.local to use PostgreSQL."}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2.5">
                <p className="font-bold text-[var(--ink)]">{data.platformOrgs.length}</p>
                <p className="text-[var(--muted)]">Organisations</p>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2.5">
                <p className="font-bold text-[var(--ink)]">{data.tickets.length}</p>
                <p className="text-[var(--muted)]">Support Cases</p>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2.5">
                <p className="font-bold text-[var(--ink)]">{data.audit.length}</p>
                <p className="text-[var(--muted)]">Audit Entries</p>
              </div>
            </div>
          </div>
        </Panel>

        <Panel title="Cryptographic Audit Chain Integrity" icon={<ShieldCheck size={15} />}>
          <p className="text-xs text-[var(--muted)]">
            Recomputes every SHA-256 hash link from GENESIS across all {data.audit.length} audit entries to confirm zero tampering.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn slim"
              disabled={verifyingAudit}
              onClick={async () => {
                setVerifyingAudit(true);
                const res = await verifyAuditChainAction().catch(() => null);
                setVerifyingAudit(false);
                if (res?.ok) setAuditCheck(res);
              }}
            >
              <Shield size={14} /> {verifyingAudit ? "Verifying Chain…" : "Verify Audit Chain Now"}
            </button>
            {auditCheck && (
              <span className={`pill ${auditCheck.intact ? "ok" : "bad"}`}>
                {auditCheck.intact
                  ? `Intact · ${auditCheck.verified}/${auditCheck.total} hashes valid`
                  : `Warning · ${auditCheck.total - auditCheck.verified} broken link(s)`}
              </span>
            )}
          </div>
        </Panel>
      </div>

      <Panel title="CIA Triad Security, Integrity & Availability Posture" icon={<ShieldCheck size={15} />}>
        <div className="grid gap-3 md:grid-cols-3 text-xs">
          <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm text-[var(--ink)]">Confidentiality</strong>
              <span className="pill ok">Enforced</span>
            </div>
            <ul className="space-y-1 text-[var(--muted)]">
              <li>• AES-256-GCM encryption at rest for SMTP, IMAP &amp; payment keys</li>
              <li>• Strict unique portal link isolation &amp; HttpOnly HMAC sessions</li>
              <li>• Automatic inactivity logout ({resolvePlatformConfig(data.platformConfig).idleTimeoutMinutes} min)</li>
              <li>• Client snapshot secret redaction &amp; no-store cache headers</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm text-[var(--ink)]">Integrity</strong>
              <span className="pill ok">Enforced</span>
            </div>
            <ul className="space-y-1 text-[var(--muted)]">
              <li>• SHA-256 tamper-evident audit hash chain from GENESIS</li>
              <li>• SSRF private-IP / loopback blocking on mail &amp; API hosts</li>
              <li>• TLS 1.2+ certificate verification on SMTP &amp; IMAP</li>
              <li>• Constant-time HMAC webhook verification &amp; CSV formula guard</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm text-[var(--ink)]">Availability</strong>
              <span className={`pill ${dbHealth?.ok || dbHealth?.engine === "json-fallback" ? "ok" : "wait"}`}>
                {dbHealth?.ok ? "Operational" : "Checking"}
              </span>
            </div>
            <ul className="space-y-1 text-[var(--muted)]">
              <li>• Live readiness endpoint at <code className="font-mono">/api/health</code></li>
              <li>• Sliding-window rate limiting on auth, mail &amp; contact APIs</li>
              <li>• Transactional PostgreSQL storage with automatic rollback</li>
              <li>• Graceful timeouts on all external SMTP, IMAP &amp; payment calls</li>
            </ul>
          </div>
        </div>
      </Panel>

      <Panel title="Locked & Flagged Accounts Monitor" icon={<Lock size={15} />}>
        {lockedOrBlocked.length === 0 ? (
          <p className="inline-flex items-center gap-2 text-sm text-[var(--success)]">
            <UserCheck size={16} /> No locked or suspended accounts detected. All active accounts are healthy.
          </p>
        ) : (
          <div className="space-y-2">
            {lockedOrBlocked.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm">
                <div className="flex items-center gap-2.5">
                  <Face name={u.displayName} size={30} />
                  <div>
                    <p className="font-semibold text-[var(--ink)]">{u.displayName}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {u.email} · {u.blocked ? `Blocked (${u.blockedReason || "Suspended"})` : `Locked (${u.failedAttempts} failed attempts)`}
                    </p>
                  </div>
                </div>
                {canConfig && (
                  <button
                    type="button"
                    className="btn ghost slim !text-xs"
                    onClick={() => void onRun(platformUnlockUserAction(u.id))}
                  >
                    <Unlock size={13} /> Unlock / Restore
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Maintenance & Data Governance Tools" icon={<Wrench size={15} />}>
        {cleanupMsg && (
          <p className="mb-3 rounded-xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-3 py-2 text-xs font-semibold text-[var(--success)]">
            {cleanupMsg}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" className="btn ghost slim" onClick={downloadBackup}>
            <Download size={14} /> Export Platform Metadata &amp; Config (JSON)
          </button>
          {canConfig && (
            <>
              <button
                type="button"
                className="btn ghost slim"
                onClick={async () => {
                  if (!(await confirmDialog("Remove all resolved/closed support tickets?"))) return;
                  const res = await platformCleanupAction("purge_closed_tickets");
                  if (res.ok && res.snapshot) {
                    setCleanupMsg(`Purged ${res.removed} resolved support ticket(s).`);
                    await onRun(Promise.resolve(res));
                  }
                }}
              >
                <Trash2 size={14} /> Purge Resolved Support Tickets
              </button>
              <button
                type="button"
                className="btn ghost slim"
                onClick={async () => {
                  if (!(await confirmDialog("Clear all read notifications across the platform?"))) return;
                  const res = await platformCleanupAction("clear_read_notices");
                  if (res.ok && res.snapshot) {
                    setCleanupMsg(`Cleared ${res.removed} read notification(s).`);
                    await onRun(Promise.resolve(res));
                  }
                }}
              >
                <Activity size={14} /> Clear Read Notifications
              </button>
            </>
          )}
        </div>
      </Panel>
    </div>
  );
}

export function PlatformSettingsHub({ onRun }: { onRun: Runner }) {
  const { data, user } = useWorkspace();
  const me = data.users.find((u) => u.id === user.id);
  const canConfig = hasPlatformPermission(me, "platform.config");
  const canManageTeam = hasPlatformPermission(me, "platform.staff.manage");
  const canAnnounce = hasPlatformPermission(me, "platform.announcements");

  const defaultTab: SettingsTab = canConfig
    ? "general"
    : canManageTeam
      ? "team"
      : canAnnounce
        ? "announcements"
        : "health";

  const [tab, setTab] = useState<SettingsTab>(defaultTab);
  const [policyGuideOpen, setPolicyGuideOpen] = useState(false);
  const cfg = resolvePlatformConfig(data.platformConfig);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("tab");
    if (param && (["general", "public_pages", "email", "social", "team", "announcements", "features", "health"] as const).includes(param as SettingsTab)) {
      setTab(param as SettingsTab);
    }
  }, []);

  const tabs: { id: SettingsTab; label: string; icon: typeof Settings; visible: boolean; badge?: number }[] = [
    { id: "general", label: "General & Security", icon: Settings, visible: true },
    { id: "public_pages", label: "Public Pages", icon: Globe2, visible: canConfig || canManageTeam },
    { id: "email", label: "Email & SMTP", icon: Mail, visible: canConfig || canManageTeam },
    { id: "social", label: "Social & Contact", icon: Share2, visible: canConfig || canManageTeam, badge: cfg.socialLinks.filter((s) => s.enabled !== false).length },
    { id: "team", label: "Team & Access Control", icon: Users, visible: canManageTeam || canConfig, badge: data.users.filter((u) => u.platformRole).length },
    { id: "announcements", label: "Announcements", icon: Megaphone, visible: canAnnounce || canConfig, badge: (data.announcements ?? []).filter((a) => a.status === "published").length || undefined },
    { id: "features", label: "Feature Flags", icon: Sliders, visible: canConfig },
    { id: "health", label: "System Health", icon: ShieldAlert, visible: true },
  ];

  return (
    <div className="console-page">
      <PageHead
        icon={<Settings size={22} />}
        title="Settings"
        subtitle="Configure global security policies, delegate system monitors with access control, publish system-wide announcements, manage feature flags, and verify system health."
      />

      <div className="flex flex-nowrap gap-2 overflow-x-auto border-b border-[var(--line)] pb-3 pt-0.5 sm:flex-wrap" role="tablist" aria-label="Platform settings sections">
        {tabs
          .filter((item) => item.visible)
          .map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(item.id);
                  if (typeof window !== "undefined") {
                    const url = new URL(window.location.href);
                    url.searchParams.set("tab", item.id);
                    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
                  }
                }}
                className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-[var(--primary)] text-white shadow-sm"
                    : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <Icon size={14} />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[0.65rem] ${
                      active ? "bg-white/20 text-white" : "bg-[var(--primary)]/10 text-[var(--primary)]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
      </div>

      {tab === "general" && (
        <div className="space-y-5">
          <AuthenticatorCard id="authenticator" />

          <form
            className="suite-card grid gap-4 md:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              await onRun(
                platformConfigAction({
                  sessionMinutes: Number(form.get("sessionMinutes")),
                  idleTimeoutMinutes: Number(form.get("idleTimeoutMinutes")),
                  retentionYears: Number(form.get("retentionYears")),
                  exportRole: String(form.get("exportRole")),
                  maintenanceNote: String(form.get("maintenanceNote")),
                  maintenanceMode: form.get("maintenanceMode") === "on",
                  requireMfaForPlatformStaff: form.get("requireMfaForPlatformStaff") === "on",
                  maxFailedLoginAttempts: Number(form.get("maxFailedLoginAttempts")),
                  lockoutMinutes: Number(form.get("lockoutMinutes")),
                  passwordMinLength: Number(form.get("passwordMinLength")),
                  allowSelfRegistration: form.get("allowSelfRegistration") === "on",
                  allowSupportImpersonation: form.get("allowSupportImpersonation") === "on",
                  maxImpersonationMinutes: Number(form.get("maxImpersonationMinutes")),
                  defaultTrialDays: Number(form.get("defaultTrialDays")),
                  defaultTrialSeats: Number(form.get("defaultTrialSeats")),
                  supportEmail: String(form.get("supportEmail")),
                }),
              );
            }}
          >
            <div className="md:col-span-2 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--ink)]">Global Platform Policies &amp; Security</h2>
                <p className="text-xs text-[var(--muted)]">
                  {canConfig
                    ? "Changes apply immediately across the control plane and all connected workspaces."
                    : "You have read-only access to global configuration."}
                </p>
              </div>
              <button
                type="button"
                className="btn ghost slim !text-xs"
                onClick={() => setPolicyGuideOpen((v) => !v)}
              >
                <BookOpen size={13} />
                {policyGuideOpen ? "Hide Recommended Values" : "Recommended Security Values"}
                {policyGuideOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            </div>

            {policyGuideOpen && (
              <div className="md:col-span-2 grid gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-4 sm:grid-cols-2 lg:grid-cols-3">
                {PLATFORM_POLICY_GUIDES.map((item) => (
                  <div key={item.field} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-sm text-[var(--ink)]">{item.field}</strong>
                      <span className="pill ok">{item.pillar}</span>
                    </div>
                    <p className="text-xs font-bold text-[var(--primary)]">Recommended: {item.recommended}</p>
                    <p className="text-xs leading-relaxed text-[var(--muted)]">{item.guidance}</p>
                  </div>
                ))}
              </div>
            )}

            <label className="field-label">
              Session length (minutes)
              <input className="field" name="sessionMinutes" type="number" min={15} max={1440} defaultValue={cfg.sessionMinutes} disabled={!canConfig} />
            </label>
            <label className="field-label">
              Inactivity auto-logout (minutes)
              <input className="field" name="idleTimeoutMinutes" type="number" min={1} max={240} defaultValue={cfg.idleTimeoutMinutes} disabled={!canConfig} />
            </label>
            <label className="field-label">
              Default audit retention (years)
              <input className="field" name="retentionYears" type="number" min={1} max={25} defaultValue={cfg.retentionYears} disabled={!canConfig} />
            </label>
            <label className="field-label">
              Max failed login attempts before lockout
              <input className="field" name="maxFailedLoginAttempts" type="number" min={3} max={20} defaultValue={cfg.maxFailedLoginAttempts} disabled={!canConfig} />
            </label>
            <label className="field-label">
              Account lockout duration (minutes)
              <input className="field" name="lockoutMinutes" type="number" min={1} max={120} defaultValue={cfg.lockoutMinutes} disabled={!canConfig} />
            </label>
            <label className="field-label">
              Minimum password length
              <input className="field" name="passwordMinLength" type="number" min={6} max={24} defaultValue={cfg.passwordMinLength} disabled={!canConfig} />
            </label>
            <label className="field-label">
              Max assisted support session (minutes)
              <input className="field" name="maxImpersonationMinutes" type="number" min={5} max={180} defaultValue={cfg.maxImpersonationMinutes} disabled={!canConfig} />
            </label>
            <label className="field-label">
              Default trial duration (days)
              <input className="field" name="defaultTrialDays" type="number" min={7} max={365} defaultValue={cfg.defaultTrialDays} disabled={!canConfig} />
            </label>
            <label className="field-label">
              Default trial seat quota
              <input className="field" name="defaultTrialSeats" type="number" min={5} max={10000} defaultValue={cfg.defaultTrialSeats} disabled={!canConfig} />
            </label>
            <label className="field-label md:col-span-2">
              Platform Support Contact Email
              <input className="field" name="supportEmail" type="email" defaultValue={cfg.supportEmail} disabled={!canConfig} />
            </label>
            <label className="field-label md:col-span-2">
              Data Export Policy Rule
              <textarea className="field" name="exportRole" rows={2} defaultValue={cfg.exportRole} disabled={!canConfig} />
            </label>
            <label className="field-label md:col-span-2">
              Maintenance Banner Note
              <textarea className="field" name="maintenanceNote" rows={2} defaultValue={cfg.maintenanceNote} disabled={!canConfig} />
            </label>

            <div className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-4 md:col-span-2 sm:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                <input type="checkbox" name="maintenanceMode" defaultChecked={cfg.maintenanceMode} disabled={!canConfig} className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]" />
                <span>
                  <strong className="block font-semibold text-[var(--ink)]">Enable Maintenance Mode Banner</strong>
                  <span className="text-[var(--muted)]">Displays a global maintenance warning banner to all users.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                <input type="checkbox" name="allowSupportImpersonation" defaultChecked={cfg.allowSupportImpersonation} disabled={!canConfig} className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]" />
                <span>
                  <strong className="block font-semibold text-[var(--ink)]">Allow Consent-Gated Assisted Login</strong>
                  <span className="text-[var(--muted)]">Permits support staff to log into accounts after explicit user approval.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                <input type="checkbox" name="allowSelfRegistration" defaultChecked={cfg.allowSelfRegistration} disabled={!canConfig} className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]" />
                <span>
                  <strong className="block font-semibold text-[var(--ink)]">Allow Public Trial Registration</strong>
                  <span className="text-[var(--muted)]">Allows new organisations to register themselves via /register.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                <input type="checkbox" name="requireMfaForPlatformStaff" defaultChecked={cfg.requireMfaForPlatformStaff} disabled={!canConfig} className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]" />
                <span>
                  <strong className="block font-semibold text-[var(--ink)]">Recommend 2FA for All Platform Staff</strong>
                  <span className="text-[var(--muted)]">Highlights accounts without authenticator verification in security audits.</span>
                </span>
              </label>
            </div>

            {canConfig && (
              <div className="md:col-span-2">
                <button type="submit" className="btn">Save Platform Configuration</button>
              </div>
            )}
          </form>
        </div>
      )}

      {tab === "public_pages" && <PlatformPublicPagesPanel canConfig={canConfig} onRun={onRun} />}
      {tab === "email" && <MailConfigPanel scope="platform" />}
      {tab === "social" && <PlatformSocialPanel canConfig={canConfig} onRun={onRun} />}
      {tab === "team" && <PlatformTeamManager onRun={onRun} />}
      {tab === "announcements" && <AnnouncementsManager onRun={onRun} />}
      {tab === "features" && <FeatureFlagsPanel canConfig={canConfig} onRun={onRun} />}
      {tab === "health" && <SystemHealthPanel canConfig={canConfig} onRun={onRun} />}
    </div>
  );
}
