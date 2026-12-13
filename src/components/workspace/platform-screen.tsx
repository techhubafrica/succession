"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Building2, CalendarDays, ChevronDown, CircleCheck, Database, Info, LifeBuoy, Pause, Play, Plus, RefreshCw, Search, Trash2, Users } from "lucide-react";
import { Donut, Face, Modal, PageHead, Panel, ProgressBar, StatTiles, ago } from "@/components/workspace/console";
import { BulkActionBar, NoticeModal } from "@/components/workspace/bulk-bar";
import { ExportMenu } from "@/components/workspace/export-menu";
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

const PLAN_COLOR = { trial: "#3B82F6", growth: "#22C55E", enterprise: "#7C3AED" } as const;
const INDUSTRY_COLOR = ["#3B82F6", "#22C55E", "#7C3AED", "#F59E0B", "#94A3B8"];
const BAR_COLOR = ["#3B82F6", "#2563EB", "#22C55E", "#F59E0B", "#60A5FA", "#8B5CF6"];

function Operations({
  orgs, active, used, purchased, lapsed, due, pending, tickets, note, canWrite, canSupport, canBroadcast, audit, sessions, users, notices, userId, onRun,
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
  const top = [...plans].sort((a, b) => b.value - a.value)[0];
  const topPct = orgs.length ? Math.round(((top?.value ?? 0) / orgs.length) * 100) : 0;
  const industryMap = new Map<string, number>();
  for (const org of orgs) {
    const name = industryName(org.industry);
    industryMap.set(name, (industryMap.get(name) ?? 0) + 1);
  }
  const industries = [...industryMap.entries()].map(([name, value], index) => ({
    name,
    value,
    color: INDUSTRY_COLOR[index % INDUSTRY_COLOR.length],
  }));
  const feed = platformFeed({ orgs, audit, tickets, sessions, users });
  const [shown, setShown] = useState(feed[0]?.at ?? "");
  const [notesOpen, setNotesOpen] = useState(false);
  const [dbHealth, setDbHealth] = useState<DbHealth | null>(null);
  const [selectedNoticeIds, setSelectedNoticeIds] = useState<string[]>([]);
  const [deletingNotices, setDeletingNotices] = useState(false);
  const [openNotice, setOpenNotice] = useState<Notice | null>(null);

  const refreshDbHealth = useCallback(() => {
    void getDbHealthAction().then(setDbHealth).catch(() => setDbHealth(null));
  }, []);

  useEffect(() => {
    refreshDbHealth();
  }, [refreshDbHealth]);

  const quiet = !note || /no maintenance/i.test(note);
  const openCase = tickets.find((ticket) => ticket.status === "open");
  const waiting = tickets.filter((ticket) => ticket.status === "waiting").length;
  const userNotices = notices.filter((row) => row.userId === userId);
  const highUsageOrgs = orgs.filter((org) => org.seats > 0 && org.usedSeats / org.seats >= 0.8);
  const noticeItems = [
    ...(!quiet ? [{ id: "maint", title: "Maintenance note", body: note, at: shown || feed[0]?.at || TODAY, deletable: false, raw: undefined as Notice | undefined }] : []),
    ...(due.length ? [{ id: "due", title: `${due.length} organisation${due.length === 1 ? " has a renewal" : "s have renewals"} due within 60 days`, body: due.map((org) => org.name).join(", "), at: TODAY, deletable: false, raw: undefined as Notice | undefined }] : []),
    ...userNotices.map((row) => ({ id: row.id, title: row.title, body: row.body, at: row.at, deletable: true, raw: row })),
  ];
  const visibleNotes = notesOpen ? noticeItems : noticeItems.slice(0, 6);
  const deletableNoticeIds = userNotices.map((n) => n.id);
  const validSelectedNotices = selectedNoticeIds.filter((id) => deletableNoticeIds.includes(id));

  return (
    <>
      <header className="desk-head">
        <div>
          <h1>Platform Overview</h1>
          <p>Live view of the Aegis platform across all organisations</p>
        </div>
        <div className="desk-updated">
          <span suppressHydrationWarning>Last updated: {formatStamp(shown || feed[0]?.at || TODAY)}</span>
          <button type="button" className="btn slim" onClick={() => { setShown(new Date().toISOString()); refreshDbHealth(); router.refresh(); }}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </header>
      {(lapsed.length > 0 || highUsageOrgs.length > 0) && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm"
        >
          <AlertTriangle size={16} className="shrink-0 text-amber-500" />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {lapsed.length > 0 && (
              <span><b>{lapsed.length} lapsed renewal{lapsed.length === 1 ? "" : "s"}:</b> {lapsed.map((o) => o.name).join(", ")}</span>
            )}
            {highUsageOrgs.length > 0 && (
              <span><b>High seat utilisation (&ge;80%):</b> {highUsageOrgs.map((o) => `${o.name} (${Math.round((o.usedSeats / o.seats) * 100)}%)`).join(", ")}</span>
            )}
          </div>
          <Link href="/app/platform/subscriptions" className="ml-auto text-xs font-semibold text-[var(--primary)] hover:underline">Manage plans →</Link>
        </motion.div>
      )}
      <section className="kpi-row" aria-label="Platform totals">
        <motion.article initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.03 }} whileHover={{ y: -2 }} className="kpi">
          <span className="kpi-ico green"><Building2 size={18} /></span>
          <div>
            <strong>{active}</strong>
            <p>Active Organisations</p>
            <small className="up">{pending.length ? `${pending.length} waiting to go live` : "Live on the platform"}</small>
          </div>
        </motion.article>
        <motion.article initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} whileHover={{ y: -2 }} className="kpi">
          <span className="kpi-ico slate"><Pause size={18} /></span>
          <div>
            <strong>{suspended}</strong>
            <p>Suspended Organisations</p>
            <small>{suspended ? "Access is paused" : "— No change"}</small>
          </div>
        </motion.article>
        <motion.article initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.13 }} whileHover={{ y: -2 }} className="kpi">
          <span className="kpi-ico blue"><Users size={18} /></span>
          <div>
            <strong>{used.toLocaleString()} / {purchased.toLocaleString()}</strong>
            <p>Seats in Use</p>
            <span className="seat-meter" aria-label={`${pct}% of purchased seats`}><span><motion.i initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6 }} /></span><b>{pct}%</b></span>
          </div>
        </motion.article>
        <motion.article initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }} whileHover={{ y: -2 }} className={`kpi${due.length || lapsed.length ? " is-alert" : ""}`}>
          <span className="kpi-ico amber"><CalendarDays size={18} />{(due.length > 0 || lapsed.length > 0) && <AlertTriangle size={12} className="kpi-warn" />}</span>
          <div>
            <strong>{due.length}</strong>
            <p>Renewals Due <em>(within 60 days)</em></p>
            <small>{lapsed.length ? `${lapsed.length} already lapsed` : "Inside the renewal window"}</small>
          </div>
        </motion.article>
        <motion.article initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.23 }} whileHover={{ y: -2 }} className="kpi">
          <span className="kpi-ico blue"><LifeBuoy size={18} /></span>
          <div>
            <strong>{tickets.length}</strong>
            <p>Open Support Cases</p>
            <small className={tickets.length ? "up" : ""}>{waiting ? `${waiting} marked waiting` : tickets.length ? "Needs a reply" : "Queue is clear"}</small>
          </div>
        </motion.article>
      </section>
      <section className="desk-charts">
        <Panel title="Subscription Plans Mix">
          <Donut center={`${topPct}%`} caption={top?.name ?? "Plans"} parts={plans} />
        </Panel>
        <Panel title="Seat Usage by Organisation" extra={<Link href="/app/platform/usage">Usage</Link>}>
          <SeatChart orgs={orgs} />
        </Panel>
        <Panel title="Quick Actions">
          <div className="quick-actions">
            {pending[0] && canWrite ? (
              <button type="button" className="qa qa-blue" onClick={() => onRun(platformOrgAction({ id: pending[0].id, status: "active" }))}><Play size={15} /> Activate Organisation</button>
            ) : (
              <Link className="qa qa-blue" href="/app/platform/organisations"><Play size={15} /> Activate Organisation</Link>
            )}
            <Link className="qa qa-green" href="/app/platform/organisations#register"><Plus size={15} /> Register Organisation</Link>
            {lapsed[0] && canWrite ? (
              <button type="button" className="qa qa-amber" onClick={() => onRun(platformOrgAction({ id: lapsed[0].id, renewsOn: plusYear(TODAY) }))}><CalendarDays size={15} /> Record Lapsed Renewal</button>
            ) : (
              <Link className="qa qa-amber" href="/app/platform/subscriptions"><CalendarDays size={15} /> Record Lapsed Renewal</Link>
            )}
            {openCase && canSupport ? (
              <button type="button" className="qa qa-purple" onClick={() => onRun(platformTicketAction(openCase.id, "waiting"))}><Pause size={15} /> Mark Support Case as Waiting</button>
            ) : (
              <Link className="qa qa-purple" href="/app/platform/support"><Pause size={15} /> Mark Support Case as Waiting</Link>
            )}
          </div>
        </Panel>
        <Panel title="System Status">
          <div className="sys-head">
            <span className={quiet && (dbHealth === null || dbHealth.ok) ? "sys-mark ok" : "sys-mark wait"}>
              {quiet && (dbHealth === null || dbHealth.ok) ? <CircleCheck size={18} /> : <AlertTriangle size={18} />}
            </span>
            <div>
              <b>{dbHealth && !dbHealth.ok ? "Database Check Needed" : quiet ? "All Systems Online" : "Maintenance note"}</b>
              <span>
                {dbHealth?.ok
                  ? `${dbHealth.version ?? "PostgreSQL"} · ${dbHealth.database} :${dbHealth.port} (${dbHealth.latencyMs}ms)`
                  : dbHealth && !dbHealth.ok
                    ? dbHealth.error ?? "PostgreSQL not connected yet"
                    : quiet
                      ? "Platform is operating normally"
                      : note}
              </span>
            </div>
          </div>
          <ul className="sys-list">
            <li>
              <i style={{ background: dbHealth?.ok ? "#22C55E" : dbHealth ? "#F59E0B" : undefined }} />
              <span className="inline-flex items-center gap-1.5"><Database size={13} /> PostgreSQL {dbHealth?.tables ? `(${dbHealth.tables} tables)` : ""}</span>
              <b>{dbHealth === null ? "Checking…" : dbHealth.ok ? `${dbHealth.latencyMs}ms` : dbHealth.engine === "json-fallback" ? "Local JSON" : "Offline"}</b>
            </li>
            {["API Services", "Authentication", "Notifications"].map((service) => (
              <li key={service}><i />{service}<b>Healthy</b></li>
            ))}
          </ul>
        </Panel>
      </section>
      <section className="desk-mid">
        <Panel title="Recent Platform Activity" extra={<Link href="/app/platform/audit">View All →</Link>}>
          <ActivityTable rows={feed.slice(0, 5)} />
        </Panel>
        <Panel title="Organisations by Industry" extra={<Link href="/app/platform/organisations">View Report →</Link>}>
          <Donut center={String(orgs.length)} caption="Total" parts={industries.length ? industries : [{ name: "None", value: 1, color: "#E2E8F0" }]} />
        </Panel>
        <Panel title="System Notices" extra={noticeItems.length > 4 ? <button type="button" className="text-link" onClick={() => setNotesOpen((value) => !value)}>{notesOpen ? "Show less" : "View All →"}</button> : undefined}>
          {canBroadcast && deletableNoticeIds.length > 0 && (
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
          {visibleNotes.length === 0 && <p className="text-sm text-[var(--muted)]">No system notice is on this console yet.</p>}
          <ul className="notice-list">
            {visibleNotes.map((item) => (
              <li key={item.id} className="items-center">
                {canBroadcast && item.deletable && (
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 rounded accent-[var(--primary)]"
                    checked={validSelectedNotices.includes(item.id)}
                    onChange={() => setSelectedNoticeIds((prev) => prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id])}
                    aria-label={`Select notice ${item.title}`}
                  />
                )}
                <span className={item.id === "due" ? "notice-ico warn" : "notice-ico"}>{item.id === "due" ? <AlertTriangle size={15} /> : <Info size={15} />}</span>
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
                  <p>{item.title}</p>
                  <span className="line-clamp-2">{item.body}</span>
                </button>
                <time suppressHydrationWarning>{ago(item.at.includes("T") ? item.at : `${item.at}T09:00:00.000Z`)}</time>
                {canBroadcast && item.deletable && (
                  <button
                    type="button"
                    className="icon-btn grid shrink-0"
                    aria-label="Delete notice"
                    onClick={() => void onRun(platformDeleteNoticesAction([item.id]))}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {canBroadcast && (
            <form className="mt-3 grid gap-2" onSubmit={async (event) => {
              event.preventDefault();
              const formEl = event.currentTarget;
              const form = new FormData(formEl);
              const saved = await onRun(platformNoticeAction({ title: String(form.get("title") ?? ""), body: String(form.get("body") ?? "") }));
              if (saved) formEl.reset();
            }}>
              <label className="field-label">Title<input className="field" name="title" required minLength={3} maxLength={80} placeholder="Maintenance this evening" /></label>
              <label className="field-label">Message<textarea className="field" name="body" required minLength={3} maxLength={280} placeholder="Platform staff only. This does not reach organisation employees." /></label>
              <button className="btn slim w-fit">Post to platform staff</button>
            </form>
          )}
        </Panel>
      </section>
      <Panel title="Organisations" extra={<Link href="/app/platform/organisations">View All Organisations →</Link>}>
        <OrgTable orgs={orgs} />
      </Panel>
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

function SeatChart({ orgs }: { orgs: PlatformAccount[] }) {
  const rows = orgs.slice(0, 6);
  const [hovered, setHovered] = useState<string | null>(null);
  return (
    <div className="seat-chart">
      <div className="seat-axis" aria-hidden>
        {["100%", "75%", "50%", "25%", "0%"].map((mark) => <span key={mark}>{mark}</span>)}
      </div>
      <div className="seat-plot">
        {rows.map((org, index) => {
          const pct = org.seats ? Math.round((org.usedSeats / org.seats) * 100) : 0;
          const isHot = hovered === org.id;
          return (
            <div
              key={org.id}
              className="seat-col"
              onMouseEnter={() => setHovered(org.id)}
              onMouseLeave={() => setHovered(null)}
              style={{ cursor: "pointer", opacity: hovered && !isHot ? 0.55 : 1, transition: "opacity 0.18s ease" }}
              title={`${org.name}: ${org.usedSeats} / ${org.seats} seats (${pct}%)`}
            >
              <b>{pct}%</b>
              <span className="seat-track">
                <motion.i
                  initial={{ height: "0%" }}
                  animate={{ height: `${Math.max(pct, 2)}%` }}
                  transition={{ duration: 0.55, delay: index * 0.06, ease: "easeOut" }}
                  style={{ background: BAR_COLOR[index % BAR_COLOR.length] }}
                />
              </span>
              <small>{org.name}</small>
            </div>
          );
        })}
        {rows.length === 0 && <p className="text-sm text-[var(--muted)]">No organisations yet.</p>}
      </div>
    </div>
  );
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
      <PageHead title="Structure" subtitle="Organisation hierarchy management. Pick an organisation, then read its regions, branches, and the people named on each unit." />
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
        { label: "Total Subscriptions", value: String(orgs.length), tone: "blue" },
        { label: "Active Plans", value: String(activeCount), tone: "green" },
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
        { label: "Organisations", value: String(orgs.length), tone: "blue" },
      ]} />
      <Panel title="Seat Usage by Organisation">
        <SeatChart orgs={orgs} />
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
                <td><span className={`pill ${row.mfaEnabled ? "ok" : "wait"}`}>{row.mfaEnabled ? "Required" : "Off"}</span></td>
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
      <PageHead title="Configuration" subtitle={locked ? "Global platform settings. The super administrator is the only role that changes these rules." : "Global platform settings. Session length, retention, the export rule, and the maintenance note apply across the system."} />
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
