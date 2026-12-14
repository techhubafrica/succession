"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CreditCard,
  Database,
  FileBarChart2,
  Headphones,
  Info,
  ListChecks,
  MoreHorizontal,
  Network,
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
  Users,
  Zap,
} from "lucide-react";
import { CountUp, Donut, Face, HorizontalBarChart, Modal, PageHead, Panel, ProgressBar, Sparkline, StatTiles, ago } from "@/components/workspace/console";
import { BulkActionBar, NoticeModal } from "@/components/workspace/bulk-bar";
import { ExportMenu } from "@/components/workspace/export-menu";
import { AuthenticatorCard } from "@/components/workspace/mfa-card";
import { useWorkspace } from "@/components/workspace/state";
import {
  getDbHealthAction,
  platformConfigAction,
  platformDeleteNoticesAction,
  platformDeleteOrgsAction,
  platformDeleteTicketsAction,
  platformDeleteUnitsAction,
  platformNoticeAction,
  platformOrgAction,
  platformTicketAction,
  platformUnitAction,
} from "@/lib/suite-actions";
import type { DbHealth } from "@/lib/db";
import { PLATFORM_LABEL } from "@/lib/suite";
import { TODAY } from "@/lib/scope";
import type { Notice, PlatformAccount, PlatformMember, PlatformRole, PlatformUnit, Snapshot, SupportTicket } from "@/lib/types";

const PLAN_LABEL = { trial: "Trial", growth: "Growth", enterprise: "Enterprise" } as const;
const SECTIONS = ["organisations", "network", "subscriptions", "support", "usage", "staff", "configuration", "audit"] as const;
type Section = "operations" | (typeof SECTIONS)[number];
type Runner = (pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }>) => Promise<boolean>;

function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function plusYear(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${Number(year) + 1}-${month}-${day}`;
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
};

function actionCopy(action: string, after?: string) {
  if (action === "PLATFORM_ORG_UPDATED") {
    const parts = (after ?? "").split(" · ").map((part) => part.trim()).filter(Boolean);
    const change = parts.length === 2 ? parts[1] : parts.find((part) => part.startsWith("renews ")) ?? "";
    if (change.startsWith("renews ")) return "Renewal recorded";
    if (change === "active") return "Organisation activated";
    if (change === "suspended") return "Organisation suspended";
    if (change === "pending") return "Organisation held";
    if (change === "trial" || change === "growth" || change === "enterprise") return "Plan updated";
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
  const nameOf = (id: string) => input.orgs.find((org) => org.id === id)?.name ?? "Platform";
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

function flatUnits(units: PlatformUnit[], parentId: string | null, depth = 0): { unit: PlatformUnit; depth: number }[] {
  const kids = units.filter((unit) => unit.parentId === parentId);
  const loose = depth === 0 ? units.filter((unit) => unit.parentId && !units.some((parent) => parent.id === unit.parentId)) : [];
  return [...kids, ...loose].flatMap((unit) => [{ unit, depth }, ...flatUnits(units, unit.id, depth + 1)]);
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
  const power: PlatformRole = account?.platformRole ?? "super_admin";
  const canWrite = power === "super_admin" || power === "subscription_admin";
  const canSupport = power === "super_admin" || power === "support";
  const orgs = data.platformOrgs;
  const horizon = addDays(TODAY, 60);
  const lapsed = orgs.filter((org) => org.renewsOn < TODAY);
  const due = orgs.filter((org) => org.renewsOn >= TODAY && org.renewsOn <= horizon);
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
        <PageHead title="That section is not on the console" subtitle="Overview, organisations, structure, subscriptions, support, usage, staff, configuration, and audit are the platform rooms." />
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
          canWrite={canWrite}
          canSupport={canSupport}
          canBroadcast={power === "super_admin"}
          audit={data.audit}
          sessions={data.sessions}
          users={data.users}
          notices={data.notices}
          userId={user.id}
          onRun={run}
        />
      )}
      {section === "organisations" && <Organisations orgs={orgs} primaryOrgId={primaryOrgId} canWrite={canWrite} onRun={run} />}
      {section === "network" && <Structure orgs={orgs} canWrite={canWrite} onRun={run} />}
      {section === "subscriptions" && <Subscriptions orgs={orgs} lapsed={lapsed} due={due} canWrite={canWrite} onRun={run} />}
      {section === "support" && <Support tickets={data.tickets} orgs={orgs} canSupport={canSupport} onRun={run} />}
      {section === "usage" && <Usage orgs={orgs} used={used} purchased={purchased} />}
      {section === "staff" && <Staff data={data} />}
      {section === "configuration" && <Configuration power={power} config={data.platformConfig} onRun={run} />}
      {section === "audit" && <Audit data={data} />}
    </div>
  );
}

const PLAN_COLOR = { trial: "#2563EB", growth: "#22C55E", enterprise: "#8B5CF6" } as const;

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
  orgs, active, used, purchased, lapsed, due, pending, tickets, note, canBroadcast, audit, sessions, users, notices, userId, onRun,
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
  const plans = (["trial", "growth", "enterprise"] as const).map((plan) => ({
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

  const quiet = !note || /no maintenance/i.test(note);
  const systemHealthy = quiet && (dbHealth === null || dbHealth.ok);
  const userNotices = notices.filter((row) => row.userId === userId);
  const noticeItems = [
    ...(!quiet ? [{ id: "maint", title: `Scheduled maintenance: ${note}`, body: note, at: feed[0]?.at || TODAY, deletable: false, raw: undefined as Notice | undefined }] : []),
    ...(due.length ? [{ id: "due", title: `${due.length} renewal reminder${due.length === 1 ? "" : "s"} due within 60 days`, body: due.map((org) => org.name).join(", "), at: TODAY, deletable: false, raw: undefined as Notice | undefined }] : []),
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
            <p>Monitor and manage the entire Aegis platform</p>
          </div>
        </div>
        <div className="plat-status-bar">
          <span className="plat-date-pill" suppressHydrationWarning>
            <CalendarDays size={14} className="text-[var(--primary)]" />
            <span>{liveNow || formatStamp(feed[0]?.at || TODAY)}</span>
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
            <span className="plat-trend up">
              {pending.length ? `+${pending.length} pending` : `↑ +${Math.max(1, active > 0 ? 1 : 0)}`}
            </span>
          </div>
          <div className="plat-kpi-foot">
            <span className="plat-kpi-sub">of {orgs.length} total</span>
            <Sparkline points={[4, 6, 5, 8, 7, 11, Math.max(8, active)]} color="#2563EB" width={104} height={30} />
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
            <span className="plat-trend flat">— {suspended === 0 ? "0" : "paused"}</span>
          </div>
          <div className="plat-kpi-foot">
            <span className="plat-kpi-sub">of {orgs.length} total</span>
            <Sparkline points={[2, 2, 1, 3, 2, 2, Math.max(1, suspended)]} color="#94A3B8" width={104} height={30} />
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
            <span className="plat-trend up">{pct}%</span>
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
            <Sparkline points={[1, 2, 1, 3, 2, 4, Math.max(2, due.length + lapsed.length)]} color="#F59E0B" width={104} height={30} />
          </div>
        </motion.article>
      </section>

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
                        : org.plan === "trial"
                          ? "Trial"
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
                      <td>{PLAN_LABEL[org.plan]}</td>
                      <td><span className={pillClass}>{statusLabel}</span></td>
                      <td className="whitespace-nowrap font-medium">
                        {org.usedSeats.toLocaleString()} / {org.seats.toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap text-[var(--muted)]">
                        {org.renewsOn ? formatStamp(org.renewsOn) : "—"}
                      </td>
                      <td>
                        <details className="row-menu">
                          <summary aria-label={`Actions for ${org.name}`}><MoreHorizontal size={16} /></summary>
                          <div>
                            <Link href={`/app/platform/organisations?org=${org.id}`}>Details</Link>
                            <Link href={`/app/platform/network#${org.id}`}>Structure</Link>
                            <Link href="/app/platform/subscriptions">Subscription</Link>
                          </div>
                        </details>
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
                  {tickets.slice(0, 4).map((ticket, i) => {
                    const org = orgs.find((o) => o.id === ticket.orgId);
                    const caseCode = `SUP-${1045 - i}`;
                    const pillTone = ticket.status === "closed" ? "ok" : ticket.status === "waiting" ? "wait" : "blue";
                    return (
                      <tr key={ticket.id}>
                        <td className="whitespace-nowrap font-mono text-xs font-semibold text-[var(--muted)]">{caseCode}</td>
                        <td className="font-semibold">{org?.name ?? "Platform"}</td>
                        <td className="max-w-[9rem] truncate text-[var(--muted)]" title={ticket.subject}>{ticket.subject}</td>
                        <td>
                          <span
                            className={`pill ${pillTone === "blue" ? "" : pillTone}`}
                            style={pillTone === "blue" ? { background: "rgba(37,99,235,0.12)", color: "#2563EB" } : undefined}
                          >
                            {ticket.status[0].toUpperCase() + ticket.status.slice(1)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap text-xs text-[var(--muted)]" suppressHydrationWarning>{ago(ticket.at)}</td>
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
                if (!window.confirm(`Delete ${validSelectedNotices.length} system notice(s)?`)) return;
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
            <Link href="/app/platform/organisations#register" className="plat-qa-tile">
              <Building2 size={18} />
              <span>Register Organisation</span>
            </Link>
            <Link href="/app/platform/configuration" className="plat-qa-tile">
              <Settings size={18} />
              <span>Update Configuration</span>
            </Link>
            <Link href="/app/platform/audit" className="plat-qa-tile">
              <ListChecks size={18} />
              <span>View Audit Logs</span>
            </Link>
            <Link href="/app/platform/subscriptions" className="plat-qa-tile">
              <CreditCard size={18} />
              <span>Manage Subscriptions</span>
            </Link>
            <Link href="/app/platform/support" className="plat-qa-tile">
              <Headphones size={18} />
              <span>Respond to Support</span>
            </Link>
            <Link href="/app/platform/usage" className="plat-qa-tile">
              <FileBarChart2 size={18} />
              <span>Generate Report</span>
            </Link>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-2.5 text-xs text-[var(--muted)]">
            <span>{openNotice ? "Viewing notice" : `${orgs.length} orgs · ${tickets.length} open cases`}</span>
            <Link href="/app/platform/network" className="inline-flex items-center gap-0.5 font-semibold text-[var(--primary)] hover:underline">
              Structure <ArrowUpRight size={12} />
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

function TicketStatus({ status }: { status: SupportTicket["status"] }) {
  const tone = status === "closed" ? "ok" : status === "waiting" ? "muted" : "wait";
  const label = status === "closed" ? "Closed" : status === "waiting" ? "Waiting" : "Open";
  return <span className={`status-dot ${tone}`}><i />{label}</span>;
}

function ActivityTable({ rows }: { rows: FeedRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-[var(--muted)]">No platform activity yet.</p>;
  return (
    <div className="overflow-auto">
      <table className="data-table desk-table">
        <thead><tr><th>Date & Time</th><th>Action</th><th>Organisation</th><th>Performed By</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="whitespace-nowrap">{formatStamp(row.at)}</td>
              <td>{row.action}</td>
              <td>{row.organisation}</td>
              <td>{row.who}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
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
              <td>{PLAN_LABEL[org.plan]}</td>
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
              <td className="whitespace-nowrap">{org.renewsOn}{org.renewsOn < TODAY ? " · lapsed" : ""}</td>
              <td onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                <details className="row-menu view-menu">
                  <summary>View <ChevronDown size={14} /></summary>
                  <div>
                    {onOpen ? <button type="button" onClick={() => onOpen(org.id)}>Details</button> : <Link href={`/app/platform/organisations?org=${org.id}`}>Details</Link>}
                    <Link href={`/app/platform/network#${org.id}`}>Structure</Link>
                    <Link href="/app/platform/subscriptions">Subscription</Link>
                  </div>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Organisations({ orgs, primaryOrgId, canWrite, onRun }: { orgs: PlatformAccount[]; primaryOrgId: string; canWrite: boolean; onRun: Runner }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedOrgs, setSelectedOrgs] = useState<string[]>([]);
  const [deletingOrgs, setDeletingOrgs] = useState(false);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("org");
    if (id && orgs.some((org) => org.id === id)) setOpenId(id);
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
          <ExportMenu
            getData={() => ({
              filename: "platform-organisations",
              sheetName: "Organisations",
              headers: ["Name", "Type", "Industry", "Country", "Plan", "Status", "Used Seats", "Purchased Seats", "Renews On", "Contact"],
              rows: filtered.map((o) => [o.name, o.type, o.industry, o.country, PLAN_LABEL[o.plan], o.status, o.usedSeats, o.seats, o.renewsOn, o.contact]),
            })}
          />
        )}
      />
      <StatTiles items={[
        { label: "Total Organisations", value: String(orgs.length), tone: "blue", spark: [4, 6, 7, 9, 11, orgs.length] },
        { label: "Active", value: String(orgs.filter((o) => o.status === "active").length), tone: "green", spark: [3, 4, 5, 7, 8, orgs.filter((o) => o.status === "active").length] },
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
            if (!window.confirm(`Delete ${validSelected.length} organisation(s)?`)) return;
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
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Remove organisations (single or multi-select)</p>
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
                    className="icon-btn grid shrink-0"
                    aria-label={`Delete ${org.name}`}
                    onClick={() => {
                      if (window.confirm(`Delete organisation "${org.name}"?`)) {
                        void onRun(platformDeleteOrgsAction([org.id]));
                      }
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {open && (
        <Modal wide title="Organisation structure" onClose={() => setOpenId(null)}>
          <OrgPortrait org={open} canWrite={canWrite} onRun={onRun} />
          <StructureMap units={open.units ?? []} members={open.members ?? []} />
          {(open.units ?? []).length === 0 && <p className="text-sm text-[var(--muted)]">No regions or branches are recorded yet.</p>}
        </Modal>
      )}
      {canWrite && (
        <form className="suite-card grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const formEl = event.currentTarget;
          const form = new FormData(formEl);
          const saved = await onRun(platformOrgAction({
            name: String(form.get("name") ?? ""),
            industry: String(form.get("industry") ?? ""),
            type: String(form.get("type") ?? ""),
            country: String(form.get("country") ?? ""),
            contact: String(form.get("contact") ?? ""),
            locations: String(form.get("locations") ?? ""),
            seats: Number(form.get("seats")),
            plan: String(form.get("plan")) as PlatformAccount["plan"],
          }));
          if (saved) formEl.reset();
        }}>
          <h2 id="register" className="font-semibold md:col-span-2">Register an organisation</h2>
          <label className="field-label">Name<input className="field" name="name" required placeholder="Institution name" /></label>
          <label className="field-label">Type<input className="field" name="type" placeholder="Bank, hospital, ministry" /></label>
          <label className="field-label">Industry<input className="field" name="industry" placeholder="Commercial banking" /></label>
          <label className="field-label">Country<input className="field" name="country" placeholder="Ghana" /></label>
          <label className="field-label">Contact<input className="field" name="contact" placeholder="people@institution.example" /></label>
          <label className="field-label">Locations<input className="field" name="locations" placeholder="Accra, Kumasi" /></label>
          <label className="field-label">Seats<input className="field" name="seats" type="number" min={1} defaultValue={25} /></label>
          <label className="field-label">Plan
            <select className="field" name="plan" defaultValue="trial">
              <option value="trial">Trial</option>
              <option value="growth">Growth</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </label>
          <button className="btn w-fit">Register</button>
        </form>
      )}
    </>
  );
}

function Structure({ orgs, canWrite, onRun }: { orgs: PlatformAccount[]; canWrite: boolean; onRun: Runner }) {
  const [orgId, setOrgId] = useState(orgs[0]?.id ?? "");
  const [unitId, setUnitId] = useState<string | null>(null);
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [deletingUnits, setDeletingUnits] = useState(false);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (orgs.some((item) => item.id === id)) setOrgId(id);
    // Read the address once. Later clicks choose the organisation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const org = orgs.find((item) => item.id === orgId) ?? orgs[0];
  const units = org?.units ?? [];
  const selected = units.find((unit) => unit.id === unitId) ?? null;
  const children = selected ? units.filter((unit) => unit.parentId === selected.id) : [];
  return (
    <>
      <PageHead icon={<Network size={22} />} title="Structure" subtitle="Organisation hierarchy management. Pick an organisation, then read its regions, branches, and the people named on each unit." />
      <div className="structure-desk">
        <aside className="org-rail" aria-label="Organisations">
          {orgs.map((item) => (
            <button key={item.id} type="button" className={item.id === org?.id ? "org-pick on" : "org-pick"} onClick={() => { setOrgId(item.id); setUnitId(null); }}>
              {item.logoUrl ? <img className="org-mark" src={item.logoUrl} alt="" /> : <Face name={item.name} mark="place" size={36} />}
              <b>{item.name}</b>
              <span style={{ gridColumn: 2 }}>{item.country} · {PLAN_LABEL[item.plan]}</span>
              <small style={{ gridColumn: 2 }}>{structureSummary(item)}</small>
              <Status org={item} />
            </button>
          ))}
        </aside>
        {org && (
          <section className="structure-stage suite-card">
            <OrgPortrait org={org} canWrite={canWrite} onRun={onRun} />
            <StructureMap units={units} members={org.members ?? []} selectedId={unitId} onSelect={(id) => setUnitId((current) => current === id ? null : id)} />
            {units.length === 0 && <p className="text-sm text-[var(--muted)]">This organisation has no units yet.</p>}
            {canWrite && selected && (
              <form key={selected.id} className="mt-4 grid gap-3 border-t border-[var(--line)] pt-4 md:grid-cols-4" onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const saved = await onRun(platformUnitAction({
                  orgId: org.id,
                  unitId: selected.id,
                  name: String(form.get("name") ?? ""),
                  lead: String(form.get("lead") ?? ""),
                  headcount: Number(form.get("headcount")),
                }));
                if (saved) setUnitId(null);
              }}>
                <h3 className="font-semibold md:col-span-4">Edit {selected.name}</h3>
                <label className="field-label">Name<input className="field" name="name" required minLength={2} defaultValue={selected.name} /></label>
                <label className="field-label">Unit lead<input className="field" name="lead" defaultValue={selected.lead} /></label>
                <label className="field-label">Headcount<input className="field" name="headcount" type="number" min={0} defaultValue={selected.headcount} /></label>
                <span className="flex items-end gap-2">
                  <button className="btn">Save</button>
                  {selected.parentId && children.length === 0 && (
                    <button type="button" className="btn ghost" onClick={() => onRun(platformUnitAction({ orgId: org.id, unitId: selected.id, remove: true })).then((saved) => { if (saved) setUnitId(null); })}>Remove</button>
                  )}
                </span>
              </form>
            )}
            {canWrite && units.length > 0 && (
              <form className="mt-4 grid gap-3 border-t border-[var(--line)] pt-4 md:grid-cols-3" onSubmit={async (event) => {
                event.preventDefault();
                const formEl = event.currentTarget;
                const form = new FormData(formEl);
                const saved = await onRun(platformUnitAction({
                  orgId: org.id,
                  parentId: String(form.get("parentId") ?? ""),
                  name: String(form.get("name") ?? ""),
                  kind: String(form.get("kind") ?? "branch"),
                  headcount: Number(form.get("headcount")),
                  lead: String(form.get("lead") ?? ""),
                }));
                if (saved) formEl.reset();
              }}>
                <h3 className="font-semibold md:col-span-3">Add a unit</h3>
                <label className="field-label">Inside
                  <select className="field" name="parentId" defaultValue={units.find((unit) => !unit.parentId)?.id ?? units[0]?.id}>
                    {flatUnits(units, null).map(({ unit, depth }) => (
                      <option key={unit.id} value={unit.id}>{`${"· ".repeat(depth)}${unit.name}`}</option>
                    ))}
                  </select>
                </label>
                <label className="field-label">Kind
                  <select className="field" name="kind" defaultValue="branch">
                    <option value="country">Country</option>
                    <option value="region">Region</option>
                    <option value="branch">Branch</option>
                    <option value="office">Office</option>
                    <option value="division">Division</option>
                    <option value="department">Department</option>
                    <option value="team">Team</option>
                  </select>
                </label>
                <label className="field-label">Name<input className="field" name="name" required minLength={2} placeholder="Ashanti" /></label>
                <label className="field-label">Unit lead<input className="field" name="lead" placeholder="Name on the tree" /></label>
                <label className="field-label">Headcount<input className="field" name="headcount" type="number" min={0} defaultValue={0} /></label>
                <button className="btn w-fit self-end">Add unit</button>
              </form>
            )}
            {canWrite && units.filter((u) => Boolean(u.parentId)).length > 0 && (
              <div className="mt-4 border-t border-[var(--line)] pt-4">
                <h3 className="mb-2 text-sm font-semibold">Single or Multi-Select Delete Units</h3>
                {(() => {
                  const deletable = units.filter((u) => Boolean(u.parentId));
                  const valid = selectedUnits.filter((id) => deletable.some((u) => u.id === id));
                  return (
                    <>
                      <BulkActionBar
                        selectedCount={valid.length}
                        totalCount={deletable.length}
                        allSelected={deletable.length > 0 && valid.length === deletable.length}
                        onToggleAll={() => setSelectedUnits(valid.length === deletable.length ? [] : deletable.map((u) => u.id))}
                        onClear={() => setSelectedUnits([])}
                        deleting={deletingUnits}
                        onDelete={async () => {
                          if (!window.confirm(`Remove ${valid.length} unit(s) from ${org.name}?`)) return;
                          setDeletingUnits(true);
                          const saved = await onRun(platformDeleteUnitsAction(org.id, valid));
                          setDeletingUnits(false);
                          if (saved) {
                            setSelectedUnits([]);
                            setUnitId(null);
                          }
                        }}
                      />
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {deletable.map((u) => (
                          <label key={u.id} className="row-link cursor-pointer text-sm">
                            <span className="inline-flex items-center gap-2">
                              <input
                                type="checkbox"
                                className="h-4 w-4 rounded accent-[var(--primary)]"
                                checked={valid.includes(u.id)}
                                onChange={() => setSelectedUnits((prev) => prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id])}
                              />
                              <span className="font-medium">{u.name}</span>
                            </span>
                            <span className="text-xs text-[var(--muted)]">{KIND_LABEL[u.kind] ?? u.kind}</span>
                          </label>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}

function OrgPortrait({ org, canWrite, onRun }: { org: PlatformAccount; canWrite: boolean; onRun: Runner }) {
  const named = org.members?.length ?? 0;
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
        <div><dt>Plan</dt><dd>{PLAN_LABEL[org.plan]}</dd></div>
        <div><dt>Seats</dt><dd>{org.usedSeats}/{org.seats}</dd></div>
        <div><dt>Renews</dt><dd>{org.renewsOn}</dd></div>
        <div><dt>Industry</dt><dd>{org.industry}</dd></div>
        <div><dt>Contact</dt><dd>{org.contact.includes("@") ? <>{org.contact.split("@")[0]}@<wbr />{org.contact.split("@").slice(1).join("@")}</> : org.contact}</dd></div>
        <div><dt>Locations</dt><dd>{org.locations.join(", ") || "—"}</dd></div>
      </dl>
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

function Subscriptions({ orgs, lapsed, due, canWrite, onRun }: { orgs: PlatformAccount[]; lapsed: PlatformAccount[]; due: PlatformAccount[]; canWrite: boolean; onRun: Runner }) {
  const activeCount = orgs.filter((o) => o.status === "active").length;
  return (
    <>
      <PageHead
        icon={<CreditCard size={22} />}
        title="Subscriptions"
        subtitle={`Plans and renewals. ${lapsed.length} lapsed and ${due.length} due within 60 days. A renewal records the next date. It does not open the organisation's workspace.`}
        actions={(
          <ExportMenu
            getData={() => ({
              filename: "platform-subscriptions",
              sheetName: "Subscriptions",
              headers: ["Organisation", "Plan", "Status", "Used Seats", "Total Seats", "Renews On"],
              rows: orgs.map((o) => [o.name, PLAN_LABEL[o.plan], o.status, o.usedSeats, o.seats, o.renewsOn]),
            })}
          />
        )}
      />
      <StatTiles items={[
        { label: "Total Subscriptions", value: String(orgs.length), tone: "blue", spark: [5, 7, 8, 10, orgs.length] },
        { label: "Active Plans", value: String(activeCount), tone: "green", spark: [4, 5, 6, 8, activeCount] },
        { label: "Due in 60 Days", value: String(due.length), tone: due.length ? "amber" : "green" },
        { label: "Lapsed Renewals", value: String(lapsed.length), tone: lapsed.length ? "red" : "green" },
      ]} />
      <div className="suite-card overflow-auto">
        <table className="data-table">
          <thead><tr><th>Organisation</th><th>Plan</th><th>Status</th><th>Seat Utilisation</th><th>Renews</th><th>Action</th></tr></thead>
          <tbody>
            {orgs.map((org) => {
              const pct = org.seats ? Math.round((org.usedSeats / org.seats) * 100) : 0;
              return (
              <tr key={org.id}>
                <td>
                  <span className="inline-flex items-center gap-2.5">
                    {org.logoUrl ? <img className="org-logo" src={org.logoUrl} alt="" /> : <Face name={org.name} mark="place" size={32} />}
                    <span className="font-semibold">{org.name}</span>
                  </span>
                </td>
                <td>
                  {canWrite ? (
                    <select className="field" aria-label={`Plan for ${org.name}`} value={org.plan} onChange={(event) => onRun(platformOrgAction({ id: org.id, plan: event.target.value as PlatformAccount["plan"] }))}>
                      <option value="trial">Trial</option>
                      <option value="growth">Growth</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  ) : <span className="pill muted">{PLAN_LABEL[org.plan]}</span>}
                </td>
                <td><Status org={org} /></td>
                <td style={{ minWidth: 145 }}>
                  <div className="text-xs font-semibold">{org.usedSeats} / {org.seats} ({pct}%)</div>
                  <div className="mt-1"><ProgressBar value={pct} color={pct >= 85 ? "#F59E0B" : "#2563EB"} height={5} /></div>
                </td>
                <td>
                  <span className={org.renewsOn < TODAY ? "pill bad" : org.renewsOn <= addDays(TODAY, 60) ? "pill wait" : "text-sm"}>
                    {org.renewsOn}{org.renewsOn < TODAY ? " · lapsed" : org.renewsOn <= addDays(TODAY, 60) ? " · due" : ""}
                  </span>
                </td>
                <td>
                  {canWrite && (
                    <button type="button" className="btn ghost slim" onClick={() => onRun(platformOrgAction({ id: org.id, renewsOn: plusYear(org.renewsOn < TODAY ? TODAY : org.renewsOn) }))}>Record renewal</button>
                  )}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Support({ tickets, orgs, canSupport, onRun }: { tickets: SupportTicket[]; orgs: PlatformAccount[]; canSupport: boolean; onRun: Runner }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const valid = selected.filter((id) => tickets.some((t) => t.id === id));
  return (
    <>
      <PageHead
        icon={<Headphones size={22} />}
        title="Support"
        subtitle="Support case management. Closing or deleting a case records the decision. It does not change employee files."
        actions={(
          <ExportMenu
            getData={() => ({
              filename: "platform-support-cases",
              sheetName: "Support Cases",
              headers: ["Subject", "Organisation", "Status", "Opened At", "Details"],
              rows: tickets.map((t) => [t.subject, orgs.find((o) => o.id === t.orgId)?.name ?? t.orgId, t.status, t.at, t.body]),
            })}
          />
        )}
      />
      <StatTiles items={[
        { label: "Total Cases", value: String(tickets.length), tone: "blue" },
        { label: "Open", value: String(tickets.filter((t) => t.status === "open").length), tone: "amber" },
        { label: "Waiting", value: String(tickets.filter((t) => t.status === "waiting").length), tone: "teal" },
        { label: "Resolved", value: String(tickets.filter((t) => t.status === "closed").length), tone: "green" },
      ]} />
      {canSupport && tickets.length > 0 && (
        <BulkActionBar
          selectedCount={valid.length}
          totalCount={tickets.length}
          allSelected={valid.length === tickets.length}
          onToggleAll={() => setSelected(valid.length === tickets.length ? [] : tickets.map((t) => t.id))}
          onClear={() => setSelected([])}
          deleting={deleting}
          onDelete={async () => {
            if (!window.confirm(`Delete ${valid.length} support case(s)?`)) return;
            setDeleting(true);
            const saved = await onRun(platformDeleteTicketsAction(valid));
            setDeleting(false);
            if (saved) setSelected([]);
          }}
        />
      )}
      <div className="space-y-3">
        {tickets.length === 0 && <p className="suite-card text-sm text-[var(--muted)]">No support cases.</p>}
        {tickets.map((ticket) => {
          const org = orgs.find((item) => item.id === ticket.orgId);
          return (
            <article key={ticket.id} className="suite-card text-sm">
              <div className="flex items-start gap-3">
                {canSupport && (
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                    checked={valid.includes(ticket.id)}
                    onChange={() => setSelected((prev) => prev.includes(ticket.id) ? prev.filter((id) => id !== ticket.id) : [...prev, ticket.id])}
                    aria-label={`Select support case ${ticket.subject}`}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{ticket.subject}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-[var(--muted)]"><TicketStatus status={ticket.status} /> {org?.name ?? "Unknown organisation"} · {ago(ticket.at)}</p>
                  <p className="mt-2">{ticket.body}</p>
                  {canSupport && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {ticket.status === "open" && <button type="button" className="btn ghost slim" onClick={() => onRun(platformTicketAction(ticket.id, "waiting"))}>Mark waiting</button>}
                      {ticket.status !== "closed" && <button type="button" className="btn slim" onClick={() => onRun(platformTicketAction(ticket.id, "closed"))}>Close case</button>}
                      <button
                        type="button"
                        className="btn ghost slim"
                        style={{ color: "var(--danger, #dc2626)" }}
                        onClick={() => {
                          if (window.confirm(`Delete support case "${ticket.subject}"?`)) {
                            void onRun(platformDeleteTicketsAction([ticket.id]));
                          }
                        }}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </>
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
        { label: "Seats in use", value: used.toLocaleString(), tone: "blue", spark: [300, 420, 510, 590, used] },
        { label: "Seats purchased", value: purchased.toLocaleString(), tone: "green", spark: [600, 750, 900, 1000, purchased] },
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

function Staff({ data }: { data: Snapshot }) {
  const staff = data.users.filter((row) => row.platformRole === "super_admin");
  const ids = new Set(staff.map((row) => row.id));
  const sessions = data.sessions.filter((row) => ids.has(row.userId)).slice(0, 8);
  return (
    <>
      <PageHead
        icon={<Users size={22} />}
        title="Platform Staff"
        subtitle="Administrator and console sessions. Only the super administrator signs in here. Organisation employees are not listed."
        actions={(
          <ExportMenu
            getData={() => ({
              filename: "platform-staff",
              sheetName: "Platform Staff",
              headers: ["Name", "Username", "Platform Role", "MFA", "Sign-in URL"],
              rows: staff.map((r) => [r.displayName, r.username, PLATFORM_LABEL[r.platformRole!], r.mfaEnabled ? "Required" : "Off", r.portalCode ? `/portal/${r.portalCode}` : "/admin"]),
            })}
          />
        )}
      />
      <div className="suite-card overflow-auto">
        <table className="data-table">
          <thead><tr><th>Name</th><th>Username</th><th>Platform role</th><th>MFA</th></tr></thead>
          <tbody>
            {staff.map((row) => (
              <tr key={row.id}>
                <td><span className="inline-flex items-center gap-2.5"><Face name={row.displayName} size={30} /><span className="font-semibold">{row.displayName}</span></span></td>
                <td className="font-mono text-xs">{row.username}</td>
                <td><span className="pill ok">{PLATFORM_LABEL[row.platformRole!]}</span></td>
                <td>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`pill ${row.mfaEnabled ? "ok" : "wait"}`}>{row.mfaEnabled ? "Enabled" : "Off"}</span>
                    <Link href="/app/platform/configuration#authenticator" className="text-xs font-semibold text-[var(--primary)] hover:underline">
                      Manage 2FA
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Panel title="Recent console sessions">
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

function Configuration({ power, config, onRun }: { power: PlatformRole; config: Snapshot["platformConfig"]; onRun: Runner }) {
  const locked = power !== "super_admin";
  return (
    <>
      <PageHead icon={<Settings size={22} />} title="Configuration" subtitle={locked ? "Global platform settings. The super administrator is the only role that changes these rules." : "Global platform settings and administrator security. Session length, retention, authenticator verification, and maintenance notices apply here."} />
      {!locked && <AuthenticatorCard id="authenticator" />}
      <form className="suite-card grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        await onRun(platformConfigAction({
          sessionMinutes: Number(form.get("sessionMinutes")),
          retentionYears: Number(form.get("retentionYears")),
          exportRole: String(form.get("exportRole")),
          maintenanceNote: String(form.get("maintenanceNote")),
        }));
      }}>
        <label className="field-label">Session length, minutes<input className="field" name="sessionMinutes" type="number" min={15} max={1440} defaultValue={config.sessionMinutes} disabled={locked} /></label>
        <label className="field-label">Default retention, years<input className="field" name="retentionYears" type="number" min={1} max={25} defaultValue={config.retentionYears} disabled={locked} /></label>
        <label className="field-label md:col-span-2">Export rule<textarea className="field" name="exportRole" defaultValue={config.exportRole} disabled={locked} /></label>
        <label className="field-label md:col-span-2">Maintenance note<textarea className="field" name="maintenanceNote" defaultValue={config.maintenanceNote} disabled={locked} /></label>
        {!locked && <button className="btn w-fit">Save configuration</button>}
      </form>
    </>
  );
}

function Audit({ data }: { data: Snapshot }) {
  const [query, setQuery] = useState("");
  const rows = platformFeed({ orgs: data.platformOrgs, audit: data.audit, tickets: data.tickets, sessions: data.sessions, users: data.users });
  const q = query.trim().toLowerCase();
  const filtered = rows.filter((row) => !q || [row.action, row.organisation, row.who, row.at].join(" ").toLowerCase().includes(q));
  return (
    <>
      <PageHead
        icon={<ListChecks size={22} />}
        title="Audit"
        subtitle="Platform action history. Organisation audit rows stay inside the organisation."
        actions={(
          <ExportMenu
            getData={() => ({
              filename: "platform-audit",
              sheetName: "Platform Audit",
              headers: ["Timestamp", "Action", "Organisation", "Performed By"],
              rows: filtered.map((r) => [r.at, r.action, r.organisation, r.who]),
            })}
          />
        )}
      />
      <StatTiles items={[
        { label: "Platform Events", value: String(rows.length), tone: "blue" },
        { label: "Organisations", value: String(data.platformOrgs.length), tone: "green" },
        { label: "Console Sign-ins", value: String(rows.filter((r) => r.action === "Console sign-in").length), tone: "amber" },
        { label: "Latest Activity", value: rows[0] ? ago(rows[0].at) : "—", tone: "blue" },
      ]} />
      <div className="filter-row">
        <label className="icon-field max-w-md flex-1">
          <Search size={15} />
          <input className="field" placeholder="Search platform events, organisations, or actors…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      <div className="suite-card">
        <ActivityTable rows={filtered.slice(0, 60)} />
      </div>
    </>
  );
}
