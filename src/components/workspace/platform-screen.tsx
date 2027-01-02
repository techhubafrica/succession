"use client";

import Link from "next/link";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Copy,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  Headphones,
  Info,
  KeyRound,
  ListChecks,
  Megaphone,
  MoreHorizontal,
  PauseCircle,
  PieChart,
  Plus,
  PlusCircle,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import { CountUp, Donut, Face, HorizontalBarChart, Modal, PageHead, Panel, ProgressBar, Sparkline, StatTiles, ago } from "@/components/workspace/console";
import { AiInsightsStrip } from "@/components/assistant/insights-strip";
import { AuditScreen } from "@/components/workspace/audit-screen";
import { PlatformReportsView } from "@/components/workspace/reports-hub";
import { SupportDesk } from "@/components/workspace/support-screen";
import { BulkActionBar, NoticeModal } from "@/components/workspace/bulk-bar";
import { ExportMenu } from "@/components/workspace/export-menu";
import { RowActionMenu } from "@/components/workspace/row-action-menu";
import { PlatformSettingsHub, PlatformTeamManager } from "@/components/workspace/platform-settings";
import { PlatformTrashPanel } from "@/components/workspace/platform-trash-panel";
import { PlatformStructureView } from "@/components/workspace/platform-structure";
import { DashboardPaymentMethodsWidget, PlatformBillingHub } from "@/components/workspace/platform-billing";
import { PlatformAccountsHub } from "@/components/workspace/platform-accounts";
import { NoticesScreen } from "@/components/workspace/modules";
import { useWorkspace } from "@/components/workspace/state";
import {
  getDbHealthAction,
  platformDeleteNoticesAction,
  platformDeleteOrgsAction,
  platformNoticeAction,
  platformOrgAction,
  platformProvisionOrgAdminAction,
} from "@/lib/suite-actions";
import type { ProvisionedOrgAdminCredentials } from "@/lib/suite-actions.server";
import type { DbHealth } from "@/lib/db";
import { PLATFORM_LABEL, hasPlatformPermission } from "@/lib/suite";
import { orgPortalCodeFor } from "@/lib/portal";
import { todayIso } from "@/lib/scope";
import type { Notice, PlatformAccount, PlatformMember, PlatformUnit, Snapshot, SupportTicket } from "@/lib/types";

const PLAN_LABEL: Record<string, string> = { standard: "Standard", premium: "Premium", comprehensive: "Comprehensive" };
function planLabelOf(plan: string) {
  return PLAN_LABEL[plan] ?? plan.replaceAll("-", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
const SECTIONS = ["organisations", "accounts", "network", "subscriptions", "support", "usage", "reports", "staff", "configuration", "audit", "trash", "notifications"] as const;
type Section = "operations" | (typeof SECTIONS)[number];
type Runner = (pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }>) => Promise<boolean>;

function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const KIND_LABEL: Record<string, string> = {
  organisation: "Organisation",
  country: "Country",
  region: "Region",
  branch: "Branch",
  division: "Division",
  department: "Department",
  office: "Office",
  team: "Team",
};

function kindCount(org: PlatformAccount, kinds: string[]) {
  return (org.units ?? []).filter((unit) => kinds.includes(unit.kind)).length;
}

function structureSummary(org: PlatformAccount) {
  const regions = kindCount(org, ["region"]);
  const branches = kindCount(org, ["branch", "office"]);
  const teams = kindCount(org, ["department", "division", "team"]);
  return `${regions} ${regions === 1 ? "region" : "regions"} · ${branches} ${branches === 1 ? "branch" : "branches"} · ${teams} ${teams === 1 ? "team" : "teams"}`;
}

function structureBrief(org: PlatformAccount) {
  const regions = kindCount(org, ["region"]);
  const branches = kindCount(org, ["branch", "office"]);
  if (regions > 0) return `HQ + ${regions} ${regions === 1 ? "Region" : "Regions"}`;
  if (branches > 0) return `${branches} ${branches === 1 ? "Branch" : "Branches"}`;
  return (org.units ?? []).length > 0 ? "HQ" : "—";
}

function seatLine(org: PlatformAccount) {
  const pct = org.seats ? Math.round((org.usedSeats / org.seats) * 100) : 0;
  return `${org.usedSeats.toLocaleString()} / ${org.seats.toLocaleString()} (${pct}%)`;
}

function formatStamp(iso: string) {
  const date = new Date(iso.includes("T") ? iso : `${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  const day = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
  if (!iso.includes("T")) return day;
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" }).format(date);
  return `${day}, ${time}`;
}

function industryName(industry: string) {
  const value = industry.toLowerCase();
  if (value.includes("bank")) return "Banking";
  if (value.includes("health") || value.includes("hospital") || value.includes("clinic")) return "Healthcare";
  if (value.includes("educat") || value.includes("school") || value.includes("univers")) return "Education";
  if (value.includes("govern") || value.includes("public") || value.includes("ministr")) return "Government";
  if (value.includes("commerc")) return "Commerce";
  return industry || "Others";
}

const ACTION_COPY: Record<string, string> = {
  PLATFORM_ORG_REGISTERED: "New organisation",
  PLATFORM_ORG_UPDATED: "Organisation updated",
  PLATFORM_TICKET: "Support case updated",
  PLATFORM_NOTICE: "Notice posted",
  PLATFORM_CONFIG_SAVED: "Configuration saved",
  PLATFORM_UNIT_REMOVED: "Structure updated",
  PLATFORM_UNIT_UPDATED: "Structure updated",
  PLATFORM_UNIT_ADDED: "Structure updated",
  PLATFORM_MFA_ENABLED: "Authenticator 2FA enabled",
  PLATFORM_MFA_DISABLED: "Authenticator 2FA disabled",
  PLATFORM_MFA_CODES_ROTATED: "Recovery codes rotated",
  PLATFORM_STAFF_ADDED: "Platform monitor added",
  PLATFORM_STAFF_UPDATED: "Platform access updated",
  PLATFORM_STAFF_REMOVED: "Platform monitor removed",
  PLATFORM_ANNOUNCEMENT_PUBLISHED: "Announcement published",
  PLATFORM_ANNOUNCEMENT_SAVED: "Announcement saved",
  PLATFORM_ANNOUNCEMENT_DELETED: "Announcement deleted",
  PLATFORM_SUPPORT_ACCESS_REQUESTED: "Support login requested",
  PLATFORM_SUPPORT_ACCESS_STARTED: "Assisted login started",
  PLATFORM_SUPPORT_ACCESS_ENDED: "Assisted login ended",
  PLATFORM_USER_UNLOCKED: "Account unlocked",
  PLATFORM_USER_MFA_RESET: "User 2FA reset",
  PLATFORM_USER_PASSWORD_RESET: "Temporary password issued",
  PLATFORM_ACCOUNT_CREATED: "Account created",
  PLATFORM_ACCOUNT_DELETED: "Account deleted",
  PLATFORM_ACCOUNT_SUSPENDED: "Account suspended",
  PLATFORM_ACCOUNT_ACTIVATED: "Account activated",
  PLATFORM_ACCOUNT_UNLOCKED: "Account unlocked",
  PLATFORM_ACCOUNT_MFA_RESET: "Account 2FA reset",
  PLATFORM_ACCOUNT_PASSWORD_RESET: "Account password reset",
  PLATFORM_ACCOUNT_ROLE_CHANGED: "Account role changed",
  PLATFORM_MAINTENANCE_CLEANUP: "Maintenance cleanup",
};

function actionCopy(action: string, after?: string) {
  if (action === "PLATFORM_ORG_UPDATED") {
    const parts = (after ?? "").split(" · ").map((part) => part.trim()).filter(Boolean);
    const change = parts.length === 2 ? parts[1] : parts.find((part) => part.startsWith("renews ")) ?? "";
    if (change.startsWith("renews ")) return "Renewal recorded";
    if (change === "active") return "Organisation activated";
    if (change === "suspended") return "Organisation suspended";
    if (change === "pending") return "Organisation held";
    if (change === "standard" || change === "premium" || change === "comprehensive") return "Plan updated";
    return "Organisation updated";
  }
  if (action === "PLATFORM_TICKET" && after === "waiting") return "Support case waiting";
  if (action === "PLATFORM_TICKET" && after === "closed") return "Support case closed";
  return ACTION_COPY[action] ?? action.replaceAll("_", " ").toLowerCase();
}

type FeedRow = { id: string; at: string; action: string; organisation: string; who: string };

function platformFeed(input: {
  orgs: PlatformAccount[];
  audit: Snapshot["audit"];
  tickets: SupportTicket[];
  sessions: Snapshot["sessions"];
  users: Snapshot["users"];
}): FeedRow[] {
  const staffIds = new Set(input.users.filter((row) => row.platformRole).map((row) => row.id));
  const nameOf = (id: string) =>
    id === "public-visitor" ? "Website Visitor" : input.orgs.find((org) => org.id === id)?.name ?? "Platform";
  const touched = new Set(input.audit.filter((row) => row.action === "PLATFORM_TICKET").map((row) => row.entity));
  const fromAudit = input.audit.filter((row) => row.action.startsWith("PLATFORM_")).map((row) => ({
    id: row.id,
    at: row.at,
    action: actionCopy(row.action, row.after),
    organisation: input.orgs.some((org) => org.id === row.entity)
      ? nameOf(row.entity)
      : row.action === "PLATFORM_TICKET"
        ? nameOf(input.tickets.find((ticket) => ticket.id === row.entity)?.orgId ?? "")
        : row.action === "PLATFORM_ORG_REGISTERED"
          ? (row.after ?? "Platform")
          : "Platform",
    who: row.actor,
  }));
  const fromTickets = input.tickets.filter((ticket) => !touched.has(ticket.id)).map((ticket) => ({
    id: `ticket-${ticket.id}`,
    at: ticket.at,
    action: ticket.status === "waiting" ? "Support case waiting" : ticket.status === "closed" ? "Support case closed" : "Support case opened",
    organisation: nameOf(ticket.orgId),
    who: "Organisation",
  }));
  const fromSessions = input.sessions.filter((row) => staffIds.has(row.userId)).map((row) => ({
    id: `session-${row.id}`,
    at: row.at,
    action: row.result === "success" ? "Console sign-in" : "Sign-in refused",
    organisation: "Platform",
    who: input.users.find((user) => user.id === row.userId)?.displayName ?? "Platform staff",
  }));
  return [...fromAudit, ...fromTickets, ...fromSessions].sort((a, b) => b.at.localeCompare(a.at));
}

function descendants(units: PlatformUnit[], id: string): PlatformUnit[] {
  const kids = units.filter((unit) => unit.parentId === id);
  return kids.flatMap((unit) => [unit, ...descendants(units, unit.id)]);
}

function sectionFrom(path: string): Section | "missing" {
  const part = path.replace(/^\/app\/platform\/?/, "").split("/")[0];
  if (!part) return "operations";
  return (SECTIONS as readonly string[]).includes(part) ? part as Section : "missing";
}

export function PlatformScreen() {
  const path = usePathname();
  const section = sectionFrom(path);
  const { data, setData, user } = useWorkspace();
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const account = data.users.find((row) => row.id === user.id);
  const canWriteOrgs = hasPlatformPermission(account, "platform.orgs.manage");
  const canSubscriptions = hasPlatformPermission(account, "platform.subscriptions") || canWriteOrgs;
  const canSupport = hasPlatformPermission(account, "platform.support.chat");
  const canBroadcast = hasPlatformPermission(account, "platform.announcements");
  const canViewOrgs = hasPlatformPermission(account, "platform.orgs.view");
  const canUsage = hasPlatformPermission(account, "platform.usage");
  const canAudit = hasPlatformPermission(account, "platform.audit");
  const canStaff = hasPlatformPermission(account, "platform.staff.manage");
  const canSettings =
    hasPlatformPermission(account, "platform.config") ||
    hasPlatformPermission(account, "platform.staff.manage") ||
    hasPlatformPermission(account, "platform.announcements");
  const today = todayIso();
  const hasWorkspaceUsers = data.users.some((u) => !u.platformRole && !u.blocked);
  const orgs = data.platformOrgs.filter((org) => !(org.id === "ten-aegis" && !hasWorkspaceUsers && org.usedSeats === 0));
  const horizon = addDays(today, 60);
  const lapsed = orgs.filter((org) => org.renewsOn < today);
  const due = orgs.filter((org) => org.renewsOn >= today && org.renewsOn <= horizon);
  const pending = orgs.filter((org) => org.status === "pending");
  const active = orgs.filter((org) => org.status === "active").length;
  const openTickets = data.tickets.filter((ticket) => ticket.status !== "closed");
  const used = orgs.reduce((sum, org) => sum + org.usedSeats, 0);
  const purchased = orgs.reduce((sum, org) => sum + org.seats, 0);

  async function run(pendingAction: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot }) {
    const result = await pendingAction;
    if (!result.ok || !result.snapshot) {
      setError(result.error ?? "Could not save.");
      setSavedMsg("");
      return false;
    }
    setError("");
    setData(result.snapshot);
    setSavedMsg("Platform change saved.");
    return true;
  }

  const primaryOrgId = data.tenant.id === "ten-meridian" ? "org-meridian" : data.tenant.id;

  return (
    <div className="console-page">
      {error && <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2 text-sm text-[var(--danger)]" role="alert">{error}</p>}
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]" role="status">{savedMsg}</p>}
      {section === "missing" && (
        <PageHead title="That section is not on the console" subtitle="Dashboard, organisations, accounts, structure, subscriptions, support, usage, reports, staff, settings, and audit logs are the platform rooms." />
      )}
      {section === "operations" && (
        <Operations
          orgs={orgs}
          active={active}
          used={used}
          purchased={purchased}
          lapsed={lapsed}
          due={due}
          pending={pending}
          tickets={openTickets}
          note={data.platformConfig.maintenanceNote}
          canWrite={canWriteOrgs}
          canSubscriptions={canSubscriptions}
          canSupport={canSupport}
          canBroadcast={canBroadcast}
          audit={data.audit}
          sessions={data.sessions}
          users={data.users}
          notices={data.notices}
          userId={user.id}
          onRun={run}
        />
      )}
      {section === "organisations" && (
        canViewOrgs ? <Organisations orgs={orgs} primaryOrgId={primaryOrgId} canWrite={canWriteOrgs} onRun={run} /> : <AccessRestricted section="Organisations" />
      )}
      {section === "accounts" && (
        canViewOrgs || canStaff ? <PlatformAccountsHub /> : <AccessRestricted section="All Accounts" />
      )}
      {section === "network" && (
        canViewOrgs ? <PlatformStructureView orgs={orgs} canWrite={canWriteOrgs} onRun={run} /> : <AccessRestricted section="Structure" />
      )}
      {section === "subscriptions" && (
        canSubscriptions ? <PlatformBillingHub orgs={orgs} lapsed={lapsed} due={due} canWrite={canSubscriptions} onRun={run} /> : <AccessRestricted section="Subscriptions" />
      )}
      {section === "support" && (
        canSupport ? <SupportDesk mode="platform" /> : <AccessRestricted section="Support Center" />
      )}
      {section === "usage" && (
        canUsage ? <Usage orgs={orgs} used={used} purchased={purchased} /> : <AccessRestricted section="Usage" />
      )}
      {section === "reports" && (
        canUsage ? <PlatformReportsView /> : <AccessRestricted section="Reports" />
      )}
      {section === "staff" && (
        canStaff ? <Staff data={data} onRun={run} /> : <AccessRestricted section="Platform Staff" />
      )}
      {section === "configuration" && (
        canSettings ? <PlatformSettingsHub onRun={run} /> : <AccessRestricted section="Platform Settings" />
      )}
      {section === "audit" && (
        canAudit ? <AuditScreen scope="platform" /> : <AccessRestricted section="Audit Logs" />
      )}
      {section === "trash" && (
        canWriteOrgs ? <PlatformTrashPanel /> : <AccessRestricted section="Trash Can" />
      )}
      {section === "notifications" && <NoticesScreen />}
    </div>
  );
}

function AccessRestricted({ section }: { section: string }) {
  return (
    <PageHead
      icon={<ShieldCheck size={22} />}
      title={`${section} · Access Restricted`}
      subtitle="Your platform monitor role does not include permission for this section. Ask the Super Administrator to update your Access Control settings if you need access."
    />
  );
}

const PLAN_COLOR = { standard: "#2563EB", premium: "#22C55E", comprehensive: "#8B5CF6" } as const;

function formatLiveHeaderDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
  return `${day}   ${time}`;
}

function feedTone(action: string): { tone: "green" | "blue" | "amber" | "purple" | "slate"; kind: "check" | "refresh" | "support" | "plus" | "config" } {
  const lower = action.toLowerCase();
  if (lower.includes("activated") || lower.includes("sign-in")) return { tone: "green", kind: "check" };
  if (lower.includes("renewal") || lower.includes("plan")) return { tone: "blue", kind: "refresh" };
  if (lower.includes("support")) return { tone: "amber", kind: "support" };
  if (lower.includes("new organisation")) return { tone: "purple", kind: "plus" };
  return { tone: "blue", kind: "config" };
}

function FeedBadge({ action }: { action: string }) {
  const { tone, kind } = feedTone(action);
  const icon =
    kind === "check" ? <CircleCheck size={14} /> :
    kind === "refresh" ? <RefreshCw size={13} /> :
    kind === "support" ? <Headphones size={13} /> :
    kind === "plus" ? <PlusCircle size={14} /> :
    <Settings size={13} />;
  return <span className={`plat-feed-ico ${tone}`}>{icon}</span>;
}

function Operations({
  orgs, active, used, purchased, lapsed, due, pending, tickets, note, canSubscriptions, canBroadcast, audit, sessions, users, notices, userId, onRun,
}: {
  orgs: PlatformAccount[];
  active: number;
  used: number;
  purchased: number;
  lapsed: PlatformAccount[];
  due: PlatformAccount[];
  pending: PlatformAccount[];
  tickets: SupportTicket[];
  note: string;
  canWrite: boolean;
  canSubscriptions: boolean;
  canSupport: boolean;
  canBroadcast: boolean;
  audit: Snapshot["audit"];
  sessions: Snapshot["sessions"];
  users: Snapshot["users"];
  notices: Snapshot["notices"];
  userId: string;
  onRun: Runner;
}) {
  const router = useRouter();
  const suspended = orgs.filter((org) => org.status === "suspended").length;
  const pct = purchased ? Math.round((used / purchased) * 100) : 0;
  const plans = (["standard", "premium", "comprehensive"] as const).map((plan) => ({
    name: PLAN_LABEL[plan],
    value: orgs.filter((org) => org.plan === plan).length,
    color: PLAN_COLOR[plan],
  }));
  const futureRenewals = Math.max(0, orgs.length - lapsed.length - due.length);
  const renewalParts = [
    { name: "Overdue", value: lapsed.length, color: "#EF4444" },
    { name: "Due Soon", value: due.length, color: "#F59E0B" },
    { name: "Next 90+ Days", value: futureRenewals, color: "#22C55E" },
  ];
  const seatRows = [...orgs]
    .sort((a, b) => {
      const pa = a.seats ? a.usedSeats / a.seats : 0;
      const pb = b.seats ? b.usedSeats / b.seats : 0;
      return pb - pa;
    })
    .slice(0, 5)
    .map((org) => ({
      id: org.id,
      label: org.name,
      pct: org.seats ? Math.round((org.usedSeats / org.seats) * 100) : 0,
      detail: `${org.usedSeats.toLocaleString()} / ${org.seats.toLocaleString()} seats`,
    }));

  const feed = platformFeed({ orgs, audit, tickets, sessions, users });
  const [liveNow, setLiveNow] = useState("");
  const [healthOpen, setHealthOpen] = useState(false);
  const [composeNotice, setComposeNotice] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [orgPage, setOrgPage] = useState(0);
  const [dbHealth, setDbHealth] = useState<DbHealth | null>(null);
  const [selectedNoticeIds, setSelectedNoticeIds] = useState<string[]>([]);
  const [deletingNotices, setDeletingNotices] = useState(false);
  const [openNotice, setOpenNotice] = useState<Notice | null>(null);

  const refreshDbHealth = useCallback(() => {
    void getDbHealthAction().then(setDbHealth).catch(() => setDbHealth(null));
  }, []);

  useEffect(() => {
    refreshDbHealth();
    setLiveNow(formatLiveHeaderDate(new Date().toISOString()));
    const timer = window.setInterval(() => {
      setLiveNow(formatLiveHeaderDate(new Date().toISOString()));
    }, 60000);
    return () => window.clearInterval(timer);
  }, [refreshDbHealth]);

  const today = todayIso();
  const quiet = !note || /no maintenance/i.test(note);
  const systemHealthy = quiet && (dbHealth === null || dbHealth.ok);
  const userNotices = notices.filter((row) => row.userId === userId);
  const noticeItems = [
    ...(!quiet ? [{ id: "maint", title: `Scheduled maintenance: ${note}`, body: note, at: feed[0]?.at || today, deletable: false, raw: undefined as Notice | undefined }] : []),
    ...(due.length ? [{ id: "due", title: `${due.length} renewal reminder${due.length === 1 ? "" : "s"} due within 60 days`, body: due.map((org) => org.name).join(", "), at: today, deletable: false, raw: undefined as Notice | undefined }] : []),
    ...userNotices.map((row) => ({ id: row.id, title: row.title, body: row.body, at: row.at, deletable: true, raw: row })),
  ];
  const visibleNotes = notesOpen ? noticeItems : noticeItems.slice(0, 4);
  const deletableNoticeIds = userNotices.map((n) => n.id);
  const validSelectedNotices = selectedNoticeIds.filter((id) => deletableNoticeIds.includes(id));

  const orgPageSize = 5;
  const orgPages = Math.max(1, Math.ceil(orgs.length / orgPageSize));
  const safeOrgPage = Math.min(orgPage, orgPages - 1);
  const orgSlice = orgs.slice(safeOrgPage * orgPageSize, safeOrgPage * orgPageSize + orgPageSize);

  return (
    <>
      <motion.header
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="plat-hero"
      >
        <div className="plat-hero-left">
          <span className="plat-shield-badge" aria-hidden>
            <ShieldCheck size={24} />
          </span>
          <div>
            <h1>Platform Administration</h1>
            <p>Monitor and manage the Workforce Development &amp; Continuity platform</p>
          </div>
        </div>
        <div className="plat-status-bar">
          <span className="plat-date-pill" suppressHydrationWarning>
            <CalendarDays size={14} className="text-[var(--primary)]" />
            <span>{liveNow || formatStamp(feed[0]?.at || today)}</span>
          </span>
          <button
            type="button"
            className={`plat-online-pill${systemHealthy ? "" : " is-warn"}`}
            onClick={() => setHealthOpen((v) => !v)}
            aria-expanded={healthOpen}
          >
            <span className="plat-pulse-dot" />
            <span>{systemHealthy ? "System Online" : "Check Status"}</span>
          </button>
          <button
            type="button"
            className="icon-btn grid"
            aria-label="Refresh platform data"
            title="Refresh"
            onClick={() => {
              setLiveNow(formatLiveHeaderDate(new Date().toISOString()));
              refreshDbHealth();
              router.refresh();
            }}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </motion.header>

      <AnimatePresence>
        {healthOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="panel flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className={systemHealthy ? "sys-mark ok" : "sys-mark wait"}>
                  {systemHealthy ? <CircleCheck size={18} /> : <AlertTriangle size={18} />}
                </span>
                <div>
                  <b className="text-sm">{dbHealth && !dbHealth.ok ? "Database Check Needed" : quiet ? "All Platform Services Operational" : "Maintenance Notice Active"}</b>
                  <p className="text-xs text-[var(--muted)]">
                    {dbHealth?.ok
                      ? `${dbHealth.version ?? "PostgreSQL"} · ${dbHealth.database} :${dbHealth.port} (${dbHealth.latencyMs}ms · ${dbHealth.tables} tables)`
                      : dbHealth && !dbHealth.ok
                        ? dbHealth.error ?? "Running on local JSON fallback"
                        : quiet
                          ? "API Services, Authentication, and Notifications are healthy"
                          : note}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-emerald-600"><Database size={13} /> {dbHealth?.ok ? `DB ${dbHealth.latencyMs}ms` : dbHealth?.engine === "json-fallback" ? "JSON Store" : "Checking"}</span>
                <span className="inline-flex items-center gap-1.5 text-emerald-600"><CircleCheck size={13} /> API Healthy</span>
                <span className="inline-flex items-center gap-1.5 text-emerald-600"><CircleCheck size={13} /> Auth Healthy</span>
                <Link href="/app/platform/configuration" className="text-[var(--primary)] hover:underline">Configure →</Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <section className="plat-kpi-grid" aria-label="Platform totals">
        <motion.article
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
          className="plat-kpi"
        >
          <div className="plat-kpi-top">
            <div className="flex items-start gap-3">
              <span className="plat-kpi-ico blue"><Building2 size={20} /></span>
              <div>
                <p className="plat-kpi-title">Active Organisations</p>
                <p className="plat-kpi-num"><CountUp value={active} /></p>
              </div>
            </div>
            <span className={`plat-trend ${active > 0 ? "up" : "flat"}`}>
              {pending.length ? `${pending.length} pending` : `${orgs.length ? Math.round((active / orgs.length) * 100) : 0}%`}
            </span>
          </div>
          <div className="plat-kpi-foot">
            <span className="plat-kpi-sub">of {orgs.length} total</span>
            <Sparkline points={orgs.length >= 2 ? orgs.map((_, i) => i + 1) : [0, active]} color="#2563EB" width={104} height={30} />
          </div>
        </motion.article>

        <motion.article
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="plat-kpi"
        >
          <div className="plat-kpi-top">
            <div className="flex items-start gap-3">
              <span className="plat-kpi-ico slate"><PauseCircle size={20} /></span>
              <div>
                <p className="plat-kpi-title">Suspended Organisations</p>
                <p className="plat-kpi-num"><CountUp value={suspended} /></p>
              </div>
            </div>
            <span className="plat-trend flat">{suspended === 0 ? "0 paused" : `${suspended} paused`}</span>
          </div>
          <div className="plat-kpi-foot">
            <span className="plat-kpi-sub">of {orgs.length} total</span>
            <Sparkline points={[0, suspended]} color="#94A3B8" width={104} height={30} />
          </div>
        </motion.article>

        <motion.article
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="plat-kpi"
        >
          <div className="plat-kpi-top">
            <div className="flex items-start gap-3">
              <span className="plat-kpi-ico green"><Users size={20} /></span>
              <div>
                <p className="plat-kpi-title">Seats in Use</p>
                <p className="plat-kpi-num"><CountUp value={used.toLocaleString()} /></p>
              </div>
            </div>
            <span className={`plat-trend ${pct > 0 ? "up" : "flat"}`}>{pct}%</span>
          </div>
          <div className="plat-kpi-foot items-center">
            <span className="plat-kpi-sub whitespace-nowrap">of {purchased.toLocaleString()} ({pct}%)</span>
            <div className="w-24">
              <ProgressBar value={pct} color="linear-gradient(90deg, #10B981, #22C55E)" height={7} />
            </div>
          </div>
        </motion.article>

        <motion.article
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="plat-kpi"
        >
          <div className="plat-kpi-top">
            <div className="flex items-start gap-3">
              <span className="plat-kpi-ico amber"><CalendarDays size={20} /></span>
              <div>
                <p className="plat-kpi-title">Renewals Due Soon</p>
                <p className="plat-kpi-num"><CountUp value={due.length + lapsed.length} /></p>
              </div>
            </div>
            <Link href="/app/platform/subscriptions" className="text-xs font-bold text-[var(--primary)] hover:underline">
              View All →
            </Link>
          </div>
          <div className="plat-kpi-foot">
            <span className="plat-kpi-sub">
              {lapsed.length ? `${lapsed.length} overdue · within 60 days` : "within 60 days"}
            </span>
            <Sparkline points={[0, due.length, due.length + lapsed.length]} color="#F59E0B" width={104} height={30} />
          </div>
        </motion.article>
      </section>

      <AiInsightsStrip />

      <section className="plat-charts-grid">
        <Panel
          title="Plans Distribution"
          icon={<PieChart size={15} />}
          extra={<Link href="/app/platform/subscriptions">View Details →</Link>}
        >
          <Donut
            center={String(orgs.length)}
            caption="Total Orgs"
            parts={plans}
            legendFormat="count-pct"
          />
        </Panel>

        <Panel
          title="Seat Usage by Organisation"
          icon={<BarChart3 size={15} />}
          extra={<Link href="/app/platform/usage">View Report →</Link>}
        >
          <HorizontalBarChart rows={seatRows} />
        </Panel>

        <Panel
          title="Renewal Status"
          icon={<CalendarCheck size={15} />}
          extra={<Link href="/app/platform/subscriptions">View All →</Link>}
        >
          <Donut
            center={String(due.length + lapsed.length)}
            caption="Due ≤ 60 days"
            parts={renewalParts}
            legendFormat="count"
          />
        </Panel>
      </section>

      <DashboardPaymentMethodsWidget canEdit={canSubscriptions} />

      <section className="plat-mid-grid">
        <Panel
          title="Organisations"
          icon={<Building2 size={15} />}
          extra={<Link href="/app/platform/organisations">View All →</Link>}
        >
          <div className="overflow-auto">
            <table className="data-table desk-table">
              <thead>
                <tr>
                  <th>Logo</th>
                  <th>Organisation</th>
                  <th>Industry</th>
                  <th>Country</th>
                  <th>Plan</th>
                  <th>Status</th>
                  <th>Seats</th>
                  <th>Renewal Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orgSlice.map((org) => {
                  const pillClass =
                    org.status === "active"
                      ? "pill ok"
                      : org.status === "suspended"
                        ? "pill bad"
                        : "pill wait";
                  const statusLabel =
                    org.status === "active"
                      ? "Active"
                      : org.status === "suspended"
                        ? "Suspended"
                        : org.plan === "standard"
                          ? "Standard"
                          : "Pending";
                  return (
                    <tr key={org.id}>
                      <td>
                        {org.logoUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img className="org-logo" src={org.logoUrl} alt="" />
                        ) : (
                          <Face name={org.name} mark="place" size={34} />
                        )}
                      </td>
                      <td>
                        <Link href={`/app/platform/organisations?org=${org.id}`} className="font-semibold hover:text-[var(--primary)]">
                          {org.name}
                        </Link>
                      </td>
                      <td className="text-[var(--muted)]">{industryName(org.industry)}</td>
                      <td className="text-[var(--muted)]">{org.country}</td>
                      <td>{planLabelOf(org.plan)}</td>
                      <td><span className={pillClass}>{statusLabel}</span></td>
                      <td className="whitespace-nowrap font-medium">
                        {org.usedSeats.toLocaleString()} / {org.seats.toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap text-[var(--muted)]">
                        {org.renewsOn ? formatStamp(org.renewsOn) : "—"}
                      </td>
                      <td>
                        <RowActionMenu
                          label={`Actions for ${org.name}`}
                          trigger={<MoreHorizontal size={16} />}
                          items={[
                            { label: "Details", href: `/app/platform/organisations?org=${org.id}` },
                            { label: "Structure", href: `/app/platform/network#${org.id}` },
                            { label: "Subscription", href: "/app/platform/subscriptions" },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="plat-pager">
            <span>
              Showing {orgs.length === 0 ? 0 : safeOrgPage * orgPageSize + 1}–{Math.min(orgs.length, safeOrgPage * orgPageSize + orgPageSize)} of {orgs.length} organisations
            </span>
            <div className="plat-pager-btns">
              <button
                type="button"
                className="plat-pager-btn"
                aria-label="Previous page"
                disabled={safeOrgPage === 0}
                onClick={() => setOrgPage(safeOrgPage - 1)}
              >
                <ChevronLeft size={14} />
              </button>
              {Array.from({ length: orgPages }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={idx === safeOrgPage ? "plat-pager-btn on" : "plat-pager-btn"}
                  onClick={() => setOrgPage(idx)}
                >
                  {idx + 1}
                </button>
              ))}
              <button
                type="button"
                className="plat-pager-btn"
                aria-label="Next page"
                disabled={safeOrgPage >= orgPages - 1}
                onClick={() => setOrgPage(safeOrgPage + 1)}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </Panel>

        <Panel
          title="Recent Platform Activity"
          icon={<Zap size={15} />}
          extra={<Link href="/app/platform/audit">View All →</Link>}
        >
          {feed.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">No platform activity recorded yet.</p>
          ) : (
            <div className="plat-feed">
              {feed.slice(0, 6).map((row, idx) => (
                <motion.div
                  key={row.id}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.045, duration: 0.25 }}
                  className="plat-feed-item"
                >
                  <FeedBadge action={row.action} />
                  <div className="plat-feed-text">
                    <b>{row.organisation !== "Platform" ? `${row.organisation}: ${row.action.toLowerCase()}` : row.action}</b>
                    <small>{row.who}</small>
                  </div>
                  <time className="plat-feed-time" suppressHydrationWarning>{ago(row.at)}</time>
                </motion.div>
              ))}
            </div>
          )}
        </Panel>
      </section>

      <section className="plat-bottom-grid">
        <Panel
          title="Support Cases"
          icon={<Headphones size={15} />}
          extra={<Link href="/app/platform/support">View All →</Link>}
        >
          {tickets.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">All support cases are resolved.</p>
          ) : (
            <div className="overflow-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Case #</th>
                    <th>Organisation</th>
                    <th>Subject</th>
                    <th>Status</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.slice(0, 4).map((ticket) => {
                    const org = orgs.find((o) => o.id === ticket.orgId);
                    const caseCode = ticket.id.slice(0, 10).toUpperCase();
                    const pillTone = ticket.status === "closed" ? "ok" : ticket.status === "waiting" ? "wait" : "blue";
                    return (
                      <tr key={ticket.id}>
                        <td className="whitespace-nowrap font-mono text-xs font-semibold text-[var(--muted)]">{caseCode}</td>
                        <td className="font-semibold">
                          {org?.name ?? (ticket.orgId === "public-visitor" ? "Website Visitor" : "Workspace")}
                        </td>
                        <td className="max-w-[9rem] truncate text-[var(--muted)]" title={ticket.subject}>
                          <Link href={`/app/platform/support?ticket=${ticket.id}`} className="font-medium text-[var(--ink)] hover:text-[var(--primary)]">
                            {ticket.subject}
                          </Link>
                        </td>
                        <td>
                          <span
                            className={`pill ${pillTone === "blue" ? "" : pillTone}`}
                            style={pillTone === "blue" ? { background: "rgba(37,99,235,0.12)", color: "#2563EB" } : undefined}
                          >
                            {ticket.status[0].toUpperCase() + ticket.status.slice(1)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap text-xs text-[var(--muted)]" suppressHydrationWarning>{ago(ticket.updatedAt ?? ticket.at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          title="System Notices"
          icon={<Info size={15} />}
          extra={(
            <div className="flex items-center gap-3">
              {canBroadcast && (
                <button type="button" className="text-link inline-flex items-center gap-1 text-xs" onClick={() => setComposeNotice((v) => !v)}>
                  <Plus size={13} /> {composeNotice ? "Close" : "Post"}
                </button>
              )}
              {noticeItems.length > 4 && (
                <button type="button" className="text-link" onClick={() => setNotesOpen((v) => !v)}>
                  {notesOpen ? "Less" : "View All →"}
                </button>
              )}
            </div>
          )}
        >
          {canBroadcast && deletableNoticeIds.length > 0 && validSelectedNotices.length > 0 && (
            <BulkActionBar
              selectedCount={validSelectedNotices.length}
              totalCount={deletableNoticeIds.length}
              allSelected={validSelectedNotices.length === deletableNoticeIds.length}
              onToggleAll={() => setSelectedNoticeIds(validSelectedNotices.length === deletableNoticeIds.length ? [] : deletableNoticeIds)}
              onClear={() => setSelectedNoticeIds([])}
              deleting={deletingNotices}
              onDelete={async () => {
                if (!(await confirmDialog(`Delete ${validSelectedNotices.length} system notice(s)?`))) return;
                setDeletingNotices(true);
                await onRun(platformDeleteNoticesAction(validSelectedNotices));
                setDeletingNotices(false);
                setSelectedNoticeIds([]);
              }}
            />
          )}
          {visibleNotes.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">No system notices posted yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {visibleNotes.map((item) => (
                <li key={item.id} className="flex items-start gap-2.5 rounded-xl px-2 py-1.5 transition hover:bg-[color-mix(in_oklab,var(--primary)_5%,transparent)]">
                  {canBroadcast && item.deletable ? (
                    <input
                      type="checkbox"
                      className="mt-1 h-3.5 w-3.5 shrink-0 rounded accent-[var(--primary)]"
                      checked={validSelectedNotices.includes(item.id)}
                      onChange={() => setSelectedNoticeIds((prev) => prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id])}
                      aria-label={`Select notice ${item.title}`}
                    />
                  ) : (
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: item.id === "due" ? "#F59E0B" : "#2563EB" }} />
                  )}
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() =>
                      setOpenNotice(
                        item.raw ?? {
                          id: item.id,
                          userId,
                          title: item.title,
                          body: item.body,
                          at: item.at.includes("T") ? item.at : `${item.at}T09:00:00.000Z`,
                          read: true,
                        },
                      )
                    }
                  >
                    <p className="truncate text-sm font-semibold">{item.title}</p>
                    <span className="line-clamp-1 block text-xs text-[var(--muted)]">{item.body}</span>
                  </button>
                  <time className="shrink-0 text-xs text-[var(--muted)]" suppressHydrationWarning>
                    {ago(item.at.includes("T") ? item.at : `${item.at}T09:00:00.000Z`)}
                  </time>
                  {canBroadcast && item.deletable && (
                    <button
                      type="button"
                      className="icon-btn grid h-7 w-7 shrink-0"
                      aria-label="Delete notice"
                      onClick={() => void onRun(platformDeleteNoticesAction([item.id]))}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <AnimatePresence>
            {canBroadcast && composeNotice && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-3 grid gap-2 overflow-hidden border-t border-[var(--line)] pt-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const formEl = event.currentTarget;
                  const form = new FormData(formEl);
                  const saved = await onRun(platformNoticeAction({ title: String(form.get("title") ?? ""), body: String(form.get("body") ?? "") }));
                  if (saved) {
                    formEl.reset();
                    setComposeNotice(false);
                  }
                }}
              >
                <input className="field text-sm" name="title" required minLength={3} maxLength={80} placeholder="Notice headline…" />
                <textarea className="field text-sm" name="body" required minLength={3} maxLength={280} rows={2} placeholder="Platform staff notice…" />
                <button className="btn slim w-fit">Post notice</button>
              </motion.form>
            )}
          </AnimatePresence>
        </Panel>

        <Panel title="Quick Actions" icon={<Rocket size={15} />}>
          <div className="plat-qa-grid">
            <Link href="/app/platform/configuration?tab=announcements" className="plat-qa-tile">
              <Megaphone size={18} />
              <span>Publish Announcement</span>
            </Link>
            <Link href="/app/platform/configuration?tab=team" className="plat-qa-tile">
              <UserPlus size={18} />
              <span>Team &amp; Access Control</span>
            </Link>
            <Link href="/app/platform/support" className="plat-qa-tile">
              <Headphones size={18} />
              <span>Support &amp; Assisted Login</span>
            </Link>
            <Link href="/app/platform/organisations#register" className="plat-qa-tile">
              <Building2 size={18} />
              <span>Register Organisation</span>
            </Link>
            <Link href="/app/platform/subscriptions" className="plat-qa-tile">
              <CreditCard size={18} />
              <span>Manage Subscriptions</span>
            </Link>
            <Link href="/app/platform/configuration" className="plat-qa-tile">
              <Settings size={18} />
              <span>Platform Settings</span>
            </Link>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-2.5 text-xs text-[var(--muted)]">
            <span>{openNotice ? "Viewing notice" : `${orgs.length} orgs · ${tickets.length} open cases`}</span>
            <Link href="/app/platform/audit" className="inline-flex items-center gap-0.5 font-semibold text-[var(--primary)] hover:underline">
              Audit Logs <ArrowUpRight size={12} />
            </Link>
          </div>
        </Panel>
      </section>

      {openNotice && (
        <NoticeModal
          notice={openNotice}
          showHref={false}
          onClose={() => setOpenNotice(null)}
          onDelete={
            canBroadcast && deletableNoticeIds.includes(openNotice.id)
              ? async () => {
                  const id = openNotice.id;
                  setOpenNotice(null);
                  await onRun(platformDeleteNoticesAction([id]));
                }
              : undefined
          }
        />
      )}
    </>
  );
}

function Status({ org }: { org: PlatformAccount }) {
  const tone = org.status === "active" ? "ok" : org.status === "suspended" ? "wait" : "muted";
  const label = org.status === "active" ? "Active" : org.status === "suspended" ? "Suspended" : "Pending";
  return <span className={`status-dot ${tone}`}><i />{label}</span>;
}

function OrgTable({ orgs, onOpen }: { orgs: PlatformAccount[]; onOpen?: (id: string) => void }) {
  return (
    <div className="overflow-auto">
      <table className="data-table desk-table">
        <thead>
          <tr>
            <th>Logo</th><th>Organisation</th><th>Industry</th><th>Country</th><th>Structure</th><th>Plan</th><th>Status</th><th>Seats (Used / Total)</th><th>Renewal Date</th><th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {orgs.map((org) => (
            <tr key={org.id} className={onOpen ? "is-click" : undefined} onClick={onOpen ? () => onOpen(org.id) : undefined}>
              <td>{org.logoUrl ? <img className="org-logo" src={org.logoUrl} alt="" /> : <Face name={org.name} mark="place" size={36} />}</td>
              <td>
                <b>{org.name}</b>
                <div className="text-xs text-[var(--muted)]">{org.type}</div>
              </td>
              <td>{industryName(org.industry)}</td>
              <td>{org.country}</td>
              <td className="whitespace-nowrap">{structureBrief(org)}</td>
              <td>{planLabelOf(org.plan)}</td>
              <td><Status org={org} /></td>
              <td className="whitespace-nowrap" style={{ minWidth: 145 }}>
                <div className="text-xs font-semibold">{seatLine(org)}</div>
                <div className="mt-1">
                  <ProgressBar
                    value={org.seats ? Math.round((org.usedSeats / org.seats) * 100) : 0}
                    color={org.seats && org.usedSeats / org.seats >= 0.85 ? "#F59E0B" : "#2563EB"}
                    height={5}
                  />
                </div>
              </td>
              <td className="whitespace-nowrap">{org.renewsOn}{org.renewsOn < todayIso() ? " · lapsed" : ""}</td>
              <td onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                <RowActionMenu
                  label={`Actions for ${org.name}`}
                  trigger={<span className="inline-flex items-center gap-1">View <ChevronDown size={14} /></span>}
                  triggerClassName="btn ghost slim inline-flex items-center gap-1"
                  items={[
                    onOpen
                      ? { label: "Details", onClick: () => onOpen(org.id) }
                      : { label: "Details", href: `/app/platform/organisations?org=${org.id}` },
                    { label: "Structure", href: `/app/platform/network#${org.id}` },
                    { label: "Subscription", href: "/app/platform/subscriptions" },
                  ]}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function generateStrongPassword(length = 12): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%";
  const bytes = new Uint8Array(length);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function CredentialsBanner({
  creds,
  onDismiss,
}: {
  creds: ProvisionedOrgAdminCredentials;
  onDismiss?: () => void;
}) {
  const [copiedKey, setCopiedKey] = useState("");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const fullOrgUrl = `${origin}${creds.orgPortalUrl}`;
  const fullPersonalUrl = `${origin}${creds.personalPortalUrl}`;
  const fullLoginUrl = `${origin}${creds.loginUrl}`;

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(""), 2000);
    } catch {
      /* ignore clipboard denial */
    }
  }

  const allText = [
    `Organisation: ${creds.orgName}`,
    `Admin Name: ${creds.displayName}`,
    `Username: ${creds.username}`,
    `Email: ${creds.email}`,
    `Password: ${creds.password}`,
    `Admin Portal Link: ${fullPersonalUrl}`,
    `Organisation Portal Link: ${fullOrgUrl}`,
    `Standard Login: ${fullLoginUrl}`,
  ].join("\n");

  return (
    <div className="rounded-2xl border-2 border-emerald-500/40 bg-emerald-500/10 p-4 text-sm space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
            <KeyRound size={15} /> Admin Login Credentials Ready for {creds.orgName}
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Copy and save these credentials now — the plain-text password is only shown once.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn slim"
            onClick={() => void copyText("all", allText)}
          >
            {copiedKey === "all" ? <Check size={13} /> : <Copy size={13} />}
            {copiedKey === "all" ? "Copied All" : "Copy All Credentials"}
          </button>
          {onDismiss && (
            <button type="button" className="btn ghost slim" onClick={onDismiss}>
              Dismiss
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5">
          <span className="block text-[0.68rem] font-bold uppercase tracking-wider text-[var(--muted)]">Username</span>
          <div className="mt-1 flex items-center justify-between gap-1">
            <code className="truncate font-mono text-xs font-bold">{creds.username}</code>
            <button type="button" className="btn ghost slim !px-1.5 !py-0.5 text-[0.7rem]" onClick={() => void copyText("user", creds.username)}>
              {copiedKey === "user" ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5">
          <span className="block text-[0.68rem] font-bold uppercase tracking-wider text-[var(--muted)]">Admin Email</span>
          <div className="mt-1 flex items-center justify-between gap-1">
            <code className="truncate font-mono text-xs font-bold">{creds.email}</code>
            <button type="button" className="btn ghost slim !px-1.5 !py-0.5 text-[0.7rem]" onClick={() => void copyText("email", creds.email)}>
              {copiedKey === "email" ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5">
          <span className="block text-[0.68rem] font-bold uppercase tracking-wider text-[var(--muted)]">Password</span>
          <div className="mt-1 flex items-center justify-between gap-1">
            <code className="truncate font-mono text-xs font-bold">{creds.password}</code>
            <button type="button" className="btn ghost slim !px-1.5 !py-0.5 text-[0.7rem]" onClick={() => void copyText("pass", creds.password)}>
              {copiedKey === "pass" ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5">
          <span className="block text-[0.68rem] font-bold uppercase tracking-wider text-[var(--muted)]">Direct Admin Sign-in</span>
          <div className="mt-1 flex items-center justify-between gap-1">
            <a href={creds.personalPortalUrl} target="_blank" rel="noreferrer" className="truncate font-mono text-xs font-bold text-[var(--primary)] hover:underline">
              {creds.personalPortalUrl}
            </a>
            <button type="button" className="btn ghost slim !px-1.5 !py-0.5 text-[0.7rem]" onClick={() => void copyText("url", fullPersonalUrl)}>
              {copiedKey === "url" ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
        <span>Sign in at</span>
        <a href={creds.personalPortalUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--primary)] hover:underline">
          Personal Admin Portal ({creds.personalPortalUrl})
        </a>
        <span>·</span>
        <a href={creds.orgPortalUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--primary)] hover:underline">
          Organisation Portal ({creds.orgPortalUrl})
        </a>
        <span>·</span>
        <a href={creds.loginUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--primary)] hover:underline">
          Standard Login (/login)
        </a>
      </div>
    </div>
  );
}

function Organisations({ orgs, primaryOrgId, canWrite, onRun }: { orgs: PlatformAccount[]; primaryOrgId: string; canWrite: boolean; onRun: Runner }) {
  const { setData } = useWorkspace();
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedOrgs, setSelectedOrgs] = useState<string[]>([]);
  const [deletingOrgs, setDeletingOrgs] = useState(false);
  const [regPassword, setRegPassword] = useState("");
  const [showRegPass, setShowRegPass] = useState(false);
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState("");
  const [freshCreds, setFreshCreds] = useState<ProvisionedOrgAdminCredentials | null>(null);
  const consumedUrlOrgRef = useRef(false);
  useEffect(() => {
    if (consumedUrlOrgRef.current) return;
    const id = new URLSearchParams(window.location.search).get("org");
    if (id && orgs.some((org) => org.id === id)) {
      consumedUrlOrgRef.current = true;
      setOpenId(id);
    } else if (orgs.length > 0) {
      consumedUrlOrgRef.current = true;
    }
  }, [orgs]);
  const q = query.trim().toLowerCase();
  const filtered = orgs.filter((org) => {
    if (statusFilter !== "all" && org.status !== statusFilter) return false;
    if (!q) return true;
    return [org.name, org.industry, org.country, org.type, org.plan].join(" ").toLowerCase().includes(q);
  });
  const deletable = filtered.filter((o) => o.id !== primaryOrgId);
  const validSelected = selectedOrgs.filter((id) => deletable.some((o) => o.id === id));
  const open = orgs.find((org) => org.id === openId) ?? null;
  return (
    <>
      <PageHead
        icon={<Building2 size={22} />}
        title="Organisations"
        subtitle="Directory, details, and registration. Open an organisation to see its image, regions, branches, and the people named on each unit."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <Link href="/app/platform/trash" className="btn ghost slim">
                <Trash2 size={14} /> 30-Day Trash Can
              </Link>
            )}
            <ExportMenu
              getData={() => ({
                filename: "platform-organisations",
                sheetName: "Organisations",
                headers: ["Name", "Type", "Industry", "Country", "Plan", "Status", "Used Seats", "Purchased Seats", "Renews On", "Contact"],
                rows: filtered.map((o) => [o.name, o.type, o.industry, o.country, planLabelOf(o.plan), o.status, o.usedSeats, o.seats, o.renewsOn, o.contact]),
              })}
            />
          </div>
        )}
      />
      <StatTiles items={[
        { label: "Total Organisations", value: String(orgs.length), tone: "blue" },
        { label: "Active", value: String(orgs.filter((o) => o.status === "active").length), tone: "green" },
        { label: "Pending", value: String(orgs.filter((o) => o.status === "pending").length), tone: "amber" },
        { label: "Suspended", value: String(orgs.filter((o) => o.status === "suspended").length), tone: "red" },
      ]} />
      <div className="filter-row">
        <label className="icon-field max-w-md flex-1">
          <Search size={15} />
          <input className="field" placeholder="Search organisations, industry, country…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <select className="field max-w-[11rem]" aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>
      {canWrite && deletable.length > 0 && (
        <BulkActionBar
          selectedCount={validSelected.length}
          totalCount={deletable.length}
          allSelected={validSelected.length === deletable.length}
          onToggleAll={() => setSelectedOrgs(validSelected.length === deletable.length ? [] : deletable.map((o) => o.id))}
          onClear={() => setSelectedOrgs([])}
          deleting={deletingOrgs}
          onDelete={async () => {
            if (!(await confirmDialog(`Delete ${validSelected.length} organisation(s)?`))) return;
            setDeletingOrgs(true);
            const saved = await onRun(platformDeleteOrgsAction(validSelected));
            setDeletingOrgs(false);
            if (saved) setSelectedOrgs([]);
          }}
        />
      )}
      <div className="suite-card">
        <OrgTable orgs={filtered} onOpen={setOpenId} />
        {canWrite && deletable.length > 0 && (
          <div className="mt-4 border-t border-[var(--line)] pt-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              One-click wipe company data (moves complete backup to 30-day Trash Can)
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {deletable.map((org) => (
                <div key={org.id} className="row-link text-sm">
                  <label className="inline-flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded accent-[var(--primary)]"
                      checked={validSelected.includes(org.id)}
                      onChange={() => setSelectedOrgs((prev) => prev.includes(org.id) ? prev.filter((id) => id !== org.id) : [...prev, org.id])}
                    />
                    <span className="truncate font-medium">{org.name}</span>
                  </label>
                  <button
                    type="button"
                    className="btn ghost slim !border-[var(--danger)]/35 !py-1 !text-xs !text-[var(--danger)] shrink-0"
                    aria-label={`Delete all data for ${org.name}`}
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: `Delete all data for "${org.name}"?`,
                          message: `Deletes all active company data, employees, and logins for "${org.name}" in one click. A recoverable backup stays in the Platform Admin Trash Can for 30 days.`,
                          confirmLabel: "Wipe & Move to Trash",
                          tone: "danger",
                        })
                      ) {
                        void onRun(platformDeleteOrgsAction([org.id]));
                      }
                    }}
                  >
                    <Trash2 size={12} /> Wipe Data
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {open && (
        <Modal wide title={`${open.name} · Organisation Details & Admin Login`} onClose={() => setOpenId(null)}>
          <OrgPortrait org={open} primaryOrgId={primaryOrgId} canWrite={canWrite} onRun={onRun} />
          <StructureMap units={open.units ?? []} members={open.members ?? []} />
          {(open.units ?? []).length === 0 && <p className="text-sm text-[var(--muted)]">No regions or branches are recorded yet.</p>}
        </Modal>
      )}
      {freshCreds && (
        <CredentialsBanner creds={freshCreds} onDismiss={() => setFreshCreds(null)} />
      )}
      {canWrite && (
        <form className="suite-card grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const formEl = event.currentTarget;
          const form = new FormData(formEl);
          setRegError("");
          const adminEmail = String(form.get("adminEmail") ?? "").trim();
          const adminName = String(form.get("adminName") ?? "").trim();
          const adminUsername = String(form.get("adminUsername") ?? "").trim();
          if (regPassword.length < 6) {
            setRegError("Set an admin password of at least 6 characters so the organisation can sign in.");
            return;
          }
          setRegBusy(true);
          const result = await platformOrgAction({
            name: String(form.get("name") ?? ""),
            industry: String(form.get("industry") ?? ""),
            type: String(form.get("type") ?? ""),
            country: String(form.get("country") ?? ""),
            contact: String(form.get("contact") ?? "") || adminEmail,
            locations: String(form.get("locations") ?? ""),
            seats: Number(form.get("seats")),
            plan: String(form.get("plan")) as PlatformAccount["plan"],
            adminName,
            adminEmail,
            adminUsername,
            adminPassword: regPassword,
            activateNow: form.get("activateNow") === "on",
          });
          setRegBusy(false);
          if (!result.ok) {
            setRegError(result.error || "Could not register organisation.");
            return;
          }
          if (!result.snapshot) {
            setRegError("Could not load updated organisation list.");
            return;
          }
          setData(result.snapshot);
          if (result.createdAdmin) {
            setFreshCreds(result.createdAdmin);
          }
          formEl.reset();
          setRegPassword("");
        }}>
          <div className="md:col-span-2">
            <h2 id="register" className="font-semibold">Register an organisation</h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Create the organisation workspace and its initial Institution Administrator login credentials together so they can sign in immediately.
            </p>
          </div>

          <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)] md:col-span-2">1. Organisation Profile</p>
          <label className="field-label">Organisation Name *<input className="field" name="name" required placeholder="e.g. Acme Financial Group" /></label>
          <label className="field-label">Type<input className="field" name="type" placeholder="Bank, hospital, ministry" /></label>
          <label className="field-label">Industry<input className="field" name="industry" placeholder="Commercial banking" /></label>
          <label className="field-label">Country<input className="field" name="country" placeholder="Ghana" /></label>
          <label className="field-label">Contact Email<input className="field" name="contact" type="email" placeholder="contact@institution.com" /></label>
          <label className="field-label">Locations<input className="field" name="locations" placeholder="Accra, Kumasi" /></label>
          <label className="field-label">Seats<input className="field" name="seats" type="number" min={1} defaultValue={25} /></label>
          <label className="field-label">Plan
            <select className="field" name="plan" defaultValue="standard">
              <option value="standard">Standard</option>
              <option value="premium">Premium</option>
              <option value="comprehensive">Comprehensive</option>
            </select>
          </label>

          <p className="mt-2 border-t border-[var(--line)] pt-3 text-xs font-bold uppercase tracking-wider text-[var(--primary)] md:col-span-2">
            2. Organisation Admin Login Account
          </p>
          <label className="field-label">Admin Full Name *<input className="field" name="adminName" required placeholder="e.g. Ama Boateng" /></label>
          <label className="field-label">Admin Login Email *<input className="field" name="adminEmail" type="email" required placeholder="admin@institution.com" /></label>
          <label className="field-label">Admin Username (Optional)<input className="field" name="adminUsername" placeholder="Auto-generated from email if blank" /></label>
          <div className="field-label">
            <span>Admin Password *</span>
            <div className="flex items-center gap-1.5">
              <input
                className="field flex-1"
                type={showRegPass ? "text" : "password"}
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="Min 6 characters"
                minLength={6}
                required
              />
              <button
                type="button"
                className="icon-btn grid shrink-0"
                aria-label={showRegPass ? "Hide password" : "Show password"}
                onClick={() => setShowRegPass((v) => !v)}
              >
                {showRegPass ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              <button
                type="button"
                className="btn ghost slim shrink-0 text-xs"
                onClick={() => {
                  setRegPassword(generateStrongPassword());
                  setShowRegPass(true);
                }}
              >
                Generate
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" name="activateNow" defaultChecked />
            Activate organisation immediately so the admin can sign in right away
          </label>

          {regError && (
            <p className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)] md:col-span-2">
              {regError}
            </p>
          )}

          <button type="submit" className="btn w-fit" disabled={regBusy}>
            {regBusy ? "Registering…" : "Register Organisation & Create Login"}
          </button>
        </form>
      )}
    </>
  );
}

function OrgPortrait({ org, primaryOrgId, canWrite, onRun }: { org: PlatformAccount; primaryOrgId: string; canWrite: boolean; onRun: Runner }) {
  const { data, setData } = useWorkspace();
  const named = org.members?.length ?? 0;
  const isPrimaryOrg = org.id === primaryOrgId || org.id === data.tenant.id;
  const orgAdmins = data.users.filter((u) => {
    if (u.platformRole || u.role === "super_admin") return false;
    if (u.role !== "institution_admin") return false;
    const uOrg = u.linkedOrgId === "ten-meridian" ? "org-meridian" : u.linkedOrgId;
    if (uOrg) return uOrg === org.id;
    return isPrimaryOrg && !u.testInstitutionName;
  });

  const [mode, setMode] = useState<"idle" | "create" | "reset">("idle");
  const [resetTargetId, setResetTargetId] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState(org.contact && org.contact.includes("@") ? org.contact : "");
  const [adminUsername, setAdminUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [creds, setCreds] = useState<ProvisionedOrgAdminCredentials | null>(null);

  async function submitAdminForm(event: React.FormEvent) {
    event.preventDefault();
    setErr("");
    if (password.length < 6) {
      setErr("Password must be at least 6 characters.");
      return;
    }
    setBusy(true);
    const res = await platformProvisionOrgAdminAction({
      orgId: org.id,
      mode: mode === "reset" ? "reset" : "create",
      userId: mode === "reset" ? resetTargetId : undefined,
      displayName: adminName,
      email: adminEmail,
      username: adminUsername,
      password,
      activateOrg: true,
    });
    setBusy(false);
    if (!res.ok) {
      setErr(res.error || "Could not save admin login.");
      return;
    }
    if (!res.snapshot) {
      setErr("Could not refresh organisation details.");
      return;
    }
    setData(res.snapshot);
    if (res.credentials) setCreds(res.credentials);
    setMode("idle");
    setPassword("");
    setAdminName("");
    setAdminUsername("");
  }

  return (
    <>
      <div className="org-banner">
        {org.coverUrl ? <img className="cover" src={org.coverUrl} alt="" /> : <div className="cover is-empty" />}
        {org.logoUrl ? <img className="banner-logo" src={org.logoUrl} alt="" /> : <span className="banner-logo"><Face name={org.name} mark="place" size={72} /></span>}
      </div>
      <div className="org-mast is-over">
        <div>
          <h2>{org.name}</h2>
          <p>{org.type} · {org.country} · {structureSummary(org)}{named ? ` · ${named} named` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Status org={org} />
          {canWrite && org.status !== "active" && <button type="button" className="btn slim" onClick={() => onRun(platformOrgAction({ id: org.id, status: "active" }))}>Activate</button>}
          {canWrite && org.status === "active" && <button type="button" className="btn ghost slim" onClick={() => onRun(platformOrgAction({ id: org.id, status: "suspended" }))}>Suspend</button>}
          {canWrite && org.status === "suspended" && <button type="button" className="btn ghost slim" onClick={() => onRun(platformOrgAction({ id: org.id, status: "pending" }))}>Hold</button>}
        </div>
      </div>
      <dl className="org-facts">
        <div><dt>Plan</dt><dd>{planLabelOf(org.plan)}</dd></div>
        <div><dt>Seats</dt><dd>{org.usedSeats}/{org.seats}</dd></div>
        <div><dt>Renews</dt><dd>{org.renewsOn}</dd></div>
        <div><dt>Industry</dt><dd>{org.industry}</dd></div>
        <div><dt>Contact</dt><dd>{org.contact.includes("@") ? <>{org.contact.split("@")[0]}@<wbr />{org.contact.split("@").slice(1).join("@")}</> : org.contact}</dd></div>
        <div><dt>Locations</dt><dd>{org.locations.join(", ") || "—"}</dd></div>
        <div><dt>Portal URL</dt><dd><a href={`/portal/${orgPortalCodeFor(org.name)}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-[var(--primary)] hover:underline">/portal/{orgPortalCodeFor(org.name)}</a></dd></div>
      </dl>

      <div className="mt-4 space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]">
              <KeyRound size={15} className="text-[var(--primary)]" /> Organisation Admin Login &amp; Access
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Administrators sign in at <a href={`/portal/${orgPortalCodeFor(org.name)}`} target="_blank" rel="noreferrer" className="font-mono text-[var(--primary)] hover:underline">/portal/{orgPortalCodeFor(org.name)}</a> or <a href="/login" target="_blank" rel="noreferrer" className="font-mono text-[var(--primary)] hover:underline">/login</a>.
            </p>
          </div>
          {canWrite && (
            <button
              type="button"
              className="btn slim"
              onClick={() => {
                setMode(mode === "create" ? "idle" : "create");
                setPassword(generateStrongPassword());
                setShowPass(true);
                setErr("");
              }}
            >
              <UserPlus size={14} /> {mode === "create" ? "Close Form" : orgAdmins.length ? "Add Another Admin Login" : "Create Admin Login"}
            </button>
          )}
        </div>

        {creds && <CredentialsBanner creds={creds} onDismiss={() => setCreds(null)} />}

        {orgAdmins.length > 0 ? (
          <ul className="space-y-2">
            {orgAdmins.map((adminUser) => (
              <li key={adminUser.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--ink)]">{adminUser.displayName}</p>
                  <p className="text-xs text-[var(--muted)]">
                    Username: <code className="font-mono font-semibold text-[var(--ink)]">{adminUser.username}</code> · Email: <code className="font-mono">{adminUser.email}</code>
                  </p>
                  {adminUser.portalCode && (
                    <p className="mt-0.5 text-xs">
                      Personal login:{" "}
                      <a href={`/portal/${adminUser.portalCode}`} target="_blank" rel="noreferrer" className="font-mono text-[var(--primary)] hover:underline">
                        /portal/{adminUser.portalCode}
                      </a>
                    </p>
                  )}
                </div>
                {canWrite && (
                  <button
                    type="button"
                    className="btn ghost slim text-xs"
                    onClick={() => {
                      setResetTargetId(adminUser.id);
                      setMode("reset");
                      setPassword(generateStrongPassword());
                      setShowPass(true);
                      setErr("");
                    }}
                  >
                    <KeyRound size={13} /> Reset Password
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            No administrator login account is linked to <b>{org.name}</b> yet. Click <b>Create Admin Login</b> above to set an email and password so you can log into their dashboard.
          </p>
        )}

        {canWrite && mode !== "idle" && (
          <form className="grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 md:grid-cols-2" onSubmit={submitAdminForm}>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)] md:col-span-2">
              {mode === "reset" ? "Reset Organisation Admin Password" : `Create Admin Login for ${org.name}`}
            </p>
            {mode === "create" && (
              <>
                <label className="field-label">
                  Admin Full Name *
                  <input className="field" value={adminName} onChange={(e) => setAdminName(e.target.value)} placeholder={`e.g. ${org.name} Admin`} required />
                </label>
                <label className="field-label">
                  Admin Email *
                  <input className="field" type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="admin@organisation.com" required />
                </label>
                <label className="field-label">
                  Username (Optional)
                  <input className="field" value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} placeholder="Auto-generated if blank" />
                </label>
              </>
            )}
            <div className={`field-label ${mode === "reset" ? "md:col-span-2" : ""}`}>
              <span>{mode === "reset" ? "New Password *" : "Admin Password *"}</span>
              <div className="flex items-center gap-1.5">
                <input
                  className="field flex-1"
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  required
                  placeholder="Min 6 characters"
                />
                <button type="button" className="icon-btn grid shrink-0" aria-label={showPass ? "Hide password" : "Show password"} onClick={() => setShowPass((v) => !v)}>
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
                <button type="button" className="btn ghost slim shrink-0 text-xs" onClick={() => { setPassword(generateStrongPassword()); setShowPass(true); }}>
                  Generate
                </button>
              </div>
            </div>
            {err && <p className="text-xs text-[var(--danger)] md:col-span-2">{err}</p>}
            <div className="flex flex-wrap justify-end gap-2 md:col-span-2">
              <button type="button" className="btn ghost slim" disabled={busy} onClick={() => setMode("idle")}>Cancel</button>
              <button type="submit" className="btn slim" disabled={busy}>
                {busy ? "Saving…" : mode === "reset" ? "Save New Password" : "Create Admin Login"}
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

function StructureMap({ units, members = [], selectedId = null, onSelect }: { units: PlatformUnit[]; members?: PlatformMember[]; selectedId?: string | null; onSelect?: (id: string) => void }) {
  const regions = units.filter((unit) => unit.kind === "region");
  const groups = regions.length > 0 ? regions : units.filter((unit) => !unit.parentId);
  if (groups.length === 0) return null;
  return (
    <div className="region-board">
      {groups.map((group) => {
        const branches = descendants(units, group.id).filter((unit) => unit.kind === "branch" || unit.kind === "office").length;
        return (
          <article key={group.id} className="region-card">
            <header>
              {onSelect ? (
                <button type="button" className={selectedId === group.id ? "region-title on" : "region-title"} onClick={() => onSelect(group.id)}>
                  <span className="kind-tag">{KIND_LABEL[group.kind] ?? group.kind}</span>
                  <b>{group.name}</b>
                  {group.lead && <small>{group.lead}</small>}
                </button>
              ) : (
                <div>
                  <span className="kind-tag">{KIND_LABEL[group.kind] ?? group.kind}</span>
                  <b>{group.name}</b>
                  {group.lead && <small>{group.lead}</small>}
                </div>
              )}
              <span className="pill">{branches} {branches === 1 ? "branch" : "branches"}</span>
            </header>
            <UnitPeople members={members.filter((person) => person.unitId === group.id)} />
            <UnitOutline units={units} members={members} parentId={group.id} selectedId={selectedId} onSelect={onSelect} />
          </article>
        );
      })}
    </div>
  );
}

function UnitPeople({ members }: { members: PlatformMember[] }) {
  if (members.length === 0) return null;
  return (
    <ul className="member-list">
      {members.map((person) => (
        <li key={person.id} className="member-row">
          <Face name={person.name} src={person.photo} size={32} />
          <span><b>{person.name}</b><small>{person.title}</small></span>
        </li>
      ))}
    </ul>
  );
}

function UnitOutline({ units, members, parentId, selectedId, onSelect }: { units: PlatformUnit[]; members: PlatformMember[]; parentId: string; selectedId: string | null; onSelect?: (id: string) => void }) {
  const children = units.filter((unit) => unit.parentId === parentId);
  if (children.length === 0) return null;
  return (
    <ul className="unit-nest">
      {children.map((unit) => (
        <li key={unit.id}>
          {onSelect ? (
            <button type="button" className={selectedId === unit.id ? "unit-line on" : "unit-line"} onClick={() => onSelect(unit.id)}>
              <span><i className="kind-tag">{KIND_LABEL[unit.kind] ?? unit.kind}</i><b>{unit.name}</b></span>
              <small>{unit.lead ? `${unit.lead} · ` : ""}{unit.headcount}</small>
            </button>
          ) : (
            <div className="unit-line">
              <span><i className="kind-tag">{KIND_LABEL[unit.kind] ?? unit.kind}</i><b>{unit.name}</b></span>
              <small>{unit.lead ? `${unit.lead} · ` : ""}{unit.headcount}</small>
            </div>
          )}
          <UnitPeople members={members.filter((person) => person.unitId === unit.id)} />
          <UnitOutline units={units} members={members} parentId={unit.id} selectedId={selectedId} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}

function Usage({ orgs, used, purchased }: { orgs: PlatformAccount[]; used: number; purchased: number }) {
  return (
    <>
      <PageHead
        icon={<BarChart3 size={22} />}
        title="Usage"
        subtitle="Platform seat utilisation. Counts only. Names of employees are not on this page."
        actions={(
          <ExportMenu
            getData={() => ({
              filename: "platform-seat-usage",
              sheetName: "Seat Usage",
              headers: ["Organisation", "Seats Used", "Seats Purchased", "Utilisation %", "Locations"],
              rows: orgs.map((o) => [o.name, o.usedSeats, o.seats, o.seats ? Math.round((o.usedSeats / o.seats) * 100) : 0, o.locations.join("; ")]),
            })}
          />
        )}
      />
      <StatTiles items={[
        { label: "Seats in use", value: used.toLocaleString(), tone: "blue" },
        { label: "Seats purchased", value: purchased.toLocaleString(), tone: "green" },
        { label: "Utilisation", value: purchased ? `${Math.round((used / purchased) * 100)}%` : "—", tone: "amber" },
        { label: "Organisations", value: String(orgs.length), tone: "teal" },
      ]} />
      <Panel title="Seat Usage by Organisation" icon={<BarChart3 size={15} />}>
        <HorizontalBarChart
          rows={[...orgs]
            .sort((a, b) => (b.seats ? b.usedSeats / b.seats : 0) - (a.seats ? a.usedSeats / a.seats : 0))
            .map((org) => ({
              id: org.id,
              label: org.name,
              pct: org.seats ? Math.round((org.usedSeats / org.seats) * 100) : 0,
              detail: `${org.usedSeats.toLocaleString()} / ${org.seats.toLocaleString()} seats`,
            }))}
        />
      </Panel>
      <div className="suite-card overflow-auto">
        <table className="data-table">
          <thead><tr><th>Organisation</th><th>Seats used</th><th>Seats purchased</th><th>Utilisation</th><th>Locations</th></tr></thead>
          <tbody>
            {orgs.map((org) => {
              const pct = org.seats ? Math.round((org.usedSeats / org.seats) * 100) : 0;
              return (
              <tr key={org.id}>
                <td className="font-semibold">{org.name}</td>
                <td>{org.usedSeats.toLocaleString()}</td>
                <td>{org.seats.toLocaleString()}</td>
                <td style={{ minWidth: 150 }}>
                  <div className="flex items-center gap-2">
                    <ProgressBar value={pct} color={pct >= 85 ? "#F59E0B" : "#16A34A"} height={6} />
                    <span className="text-xs font-semibold">{pct}%</span>
                  </div>
                </td>
                <td className="text-sm text-[var(--muted)]">{org.locations.join(", ") || "—"}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Staff({ data, onRun }: { data: Snapshot; onRun: Runner }) {
  const staff = data.users.filter((row) => Boolean(row.platformRole));
  const ids = new Set(staff.map((row) => row.id));
  const sessions = data.sessions.filter((row) => ids.has(row.userId)).slice(0, 10);
  return (
    <>
      <PageHead
        icon={<Users size={22} />}
        title="Platform Staff"
        subtitle="Manage platform administrators, support officers, and system monitors with granular access control. Organisation employees are never listed here."
        actions={(
          <ExportMenu
            getData={() => ({
              filename: "platform-staff",
              sheetName: "Platform Staff",
              headers: ["Name", "Email", "Platform Role", "Status", "MFA", "Sign-in URL"],
              rows: staff.map((r) => [
                r.displayName,
                r.email,
                PLATFORM_LABEL[r.platformRole!],
                r.blocked ? "Suspended" : "Active",
                r.mfaEnabled ? "Enabled" : "Off",
                r.portalCode ? `/portal/${r.portalCode}` : "/admin",
              ]),
            })}
          />
        )}
      />
      <PlatformTeamManager onRun={onRun} />
      <Panel title="Recent Platform Console Sessions" icon={<ListChecks size={15} />}>
        {sessions.length === 0 && <p className="text-sm text-[var(--muted)]">No platform sessions are on record.</p>}
        {sessions.map((row) => {
          const who = staff.find((user) => user.id === row.userId)?.displayName ?? "Platform staff";
          return (
            <div key={row.id} className="activity">
              <Face name={who} size={32} />
              <div>
                <p>{who} · {row.result}</p>
                <span>{row.note} · {ago(row.at)}</span>
              </div>
            </div>
          );
        })}
      </Panel>
    </>
  );
}
