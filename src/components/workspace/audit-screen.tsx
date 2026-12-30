"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpDown,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Eye,
  Filter,
  Grid2x2,
  LogIn,
  Pencil,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Users,
  Zap,
} from "lucide-react";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { Face, KpiCardGrid, PageHead, Panel } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { AuditAccessManager, EmployeeAuditTracker } from "@/components/workspace/auditor-dashboard";
import { useProfile } from "@/components/workspace/person-sheet";
import { useWorkspace } from "@/components/workspace/state";
import { deleteAuditLogsAction } from "@/lib/suite-actions";
import { matchesYear } from "@/lib/year-history";

type ActionCategory = "Created" | "Updated" | "Deleted" | "Logged In" | "Exported" | "Viewed" | "Security";
type Severity = "Info" | "Warning" | "Critical";

type NormalizedAuditRow = {
  id: string;
  at: string;
  actor: string;
  actorRole: string;
  actionCategory: ActionCategory;
  rawAction: string;
  module: string;
  details: string;
  reference: string;
  severity: Severity;
};

function classifyAction(raw: string): ActionCategory {
  const u = raw.toUpperCase();
  if (/DELETE|REMOV|DECLIN|REJECT|BLOCK|SUSPEND/.test(u)) return "Deleted";
  if (/LOGIN|SIGN.?IN|SESSION/.test(u)) return "Logged In";
  if (/EXPORT|DOWNLOAD/.test(u)) return "Exported";
  if (/MFA|2FA|LOCK|FAILED|AUTH|SECURITY|CONFIG/.test(u)) return "Security";
  if (/CREATE|ADD|OPEN|SUBMIT|INVITE|REGISTER|NOMINAT|ENROL|SEND|POST|NEW/.test(u)) return "Created";
  if (/VIEW|READ|INSPECT/.test(u)) return "Viewed";
  return "Updated";
}

function classifyModule(action: string, entity: string): string {
  const combined = `${action} ${entity}`.toUpperCase();
  if (/LEAVE|HOLIDAY|BLACKOUT|DELEGAT/.test(combined)) return "Leave";
  if (/KPI|APPRAISAL|PERFORMANCE|GOAL|OBJECTIVE|PIP|CHECKIN|ASSESS/.test(combined)) return "Performance";
  if (/SUCCESSION|ROLE|READINESS|DEVELOPMENT|CAREER|COMPETENC|CYCLE|APPOINT|TALENT/.test(combined)) return "Succession";
  if (/SUPPORT|TICKET/.test(combined)) return "Support";
  if (/ORG|UNIT|TENANT|BRAND|PLAN|SUBSCRIPTION|PLATFORM_ORG/.test(combined)) return "Organisation";
  if (/PERSON|PEOPLE|EMPLOYEE|STAFF|INVITE|TRANSFER|PROMOT/.test(combined)) return "Employee";
  if (/REPORT|EXPORT/.test(combined)) return "Reports";
  if (/PROFILE|PREF|USER|MFA|SESSION|LOGIN|AUTH|CONFIG|NOTICE/.test(combined)) return "System";
  return "System";
}

function classifySeverity(action: string, category: ActionCategory): Severity {
  const u = action.toUpperCase();
  if (category === "Deleted" || /LOCK|FAILED|BROKEN|SUSPEND|BLOCK/.test(u)) return "Critical";
  if (category === "Security" || category === "Exported" || /CONFIG|MFA|DECLIN|WAIT/.test(u)) return "Warning";
  return "Info";
}

function formatAuditDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: iso.slice(0, 10), time: "" };
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }).format(d);
  return { date, time };
}

function ActionIconBadge({ category }: { category: ActionCategory }) {
  switch (category) {
    case "Created":
      return <span className="aegis-act-ico green"><Plus size={14} /></span>;
    case "Deleted":
      return <span className="aegis-act-ico red"><Trash2 size={14} /></span>;
    case "Logged In":
      return <span className="aegis-act-ico green"><LogIn size={14} /></span>;
    case "Exported":
      return <span className="aegis-act-ico amber"><Download size={14} /></span>;
    case "Viewed":
      return <span className="aegis-act-ico purple"><Eye size={14} /></span>;
    case "Security":
      return <span className="aegis-act-ico amber"><ShieldAlert size={14} /></span>;
    default:
      return <span className="aegis-act-ico blue"><Pencil size={14} /></span>;
  }
}

function actionPillTone(category: ActionCategory) {
  switch (category) {
    case "Created":
    case "Logged In":
      return "green";
    case "Deleted":
      return "red";
    case "Exported":
    case "Security":
      return "amber";
    case "Viewed":
      return "purple";
    default:
      return "blue";
  }
}

function severityTone(sev: Severity) {
  if (sev === "Critical") return "red";
  if (sev === "Warning") return "amber";
  return "green";
}

export function AuditScreen({ scope = "workspace" }: { scope?: "workspace" | "platform" }) {
  const { data, setData, user, orgName, currentYear, selectedYear, setSelectedYear, availableYears } = useWorkspace();
  const openProfile = useProfile();

  const [draftRange, setDraftRange] = useState("all");
  const [draftUser, setDraftUser] = useState("all");
  const [draftAction, setDraftAction] = useState("all");
  const [draftModule, setDraftModule] = useState("all");
  const [platformYear, setPlatformYear] = useState<string>("all");

  const [appliedRange, setAppliedRange] = useState("all");
  const [appliedUser, setAppliedUser] = useState("all");
  const [appliedAction, setAppliedAction] = useState("all");
  const [appliedModule, setAppliedModule] = useState("all");
  const activeYearFilter = scope === "workspace" ? selectedYear : platformYear === "all" ? "all" : Number(platformYear);

  const [sortBy, setSortBy] = useState<"at" | "actor" | "action" | "module" | "severity">("at");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const canDelete =
    scope === "platform"
      ? user.role === "super_admin"
      : user.role === "institution_admin" || user.role === "hr" || user.role === "super_admin";

  const { intact, allRows, uniqueUsers, todayCount, securityCount } = useMemo(() => {
    let ok = true;
    let prev = "GENESIS";
    for (const entry of data.audit) {
      if (entry.prevHash !== prev) ok = false;
      prev = entry.hash;
    }

    const roleByName = new Map<string, string>();
    for (const u of data.users) {
      const label = u.platformRole
        ? "Platform Admin"
        : u.role === "institution_admin"
          ? "Admin"
          : u.role === "hr"
            ? "HR Manager"
            : u.role.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
      roleByName.set(u.displayName.toLowerCase(), label);
    }

    const isPlatformAuditAction = (action: string) =>
      action.startsWith("PLATFORM_") ||
      action.startsWith("SUPPORT_") ||
      action.startsWith("PUBLIC_") ||
      action.startsWith("PAYMENT_") ||
      action.startsWith("SUBSCRIPTION_");

    const fromAudit: NormalizedAuditRow[] = data.audit
      .filter((entry) =>
        scope === "platform"
          ? isPlatformAuditAction(entry.action)
          : !entry.action.startsWith("PLATFORM_") && !entry.action.startsWith("PUBLIC_") && !entry.action.startsWith("PAYMENT_"),
      )
      .map((entry) => {
        const actionCategory = classifyAction(entry.action);
        const mod = classifyModule(entry.action, entry.entity);
        const severity = classifySeverity(entry.action, actionCategory);
        const detailBody =
          entry.before && entry.after
            ? `${entry.action.replaceAll("_", " ").toLowerCase()}: ${entry.before} → ${entry.after}`
            : entry.after
              ? `${entry.action.replaceAll("_", " ").toLowerCase()}: ${entry.after}`
              : entry.action.replaceAll("_", " ").toLowerCase();
        return {
          id: entry.id,
          at: entry.at,
          actor: entry.actor,
          actorRole: roleByName.get(entry.actor.toLowerCase()) ?? (scope === "platform" ? "Platform" : "Staff"),
          actionCategory,
          rawAction: entry.action,
          module: mod,
          details: detailBody.charAt(0).toUpperCase() + detailBody.slice(1),
          reference: entry.hash ? `${entry.hash.slice(0, 12)}` : entry.entity,
          severity,
        };
      });

    const staffIds = new Set(data.users.filter((u) => (scope === "platform" ? Boolean(u.platformRole) : !u.platformRole)).map((u) => u.id));
    const fromSessions: NormalizedAuditRow[] = (data.sessions ?? [])
      .filter((s) => staffIds.has(s.userId))
      .map((s) => {
        const u = data.users.find((row) => row.id === s.userId);
        const failed = s.result !== "success";
        return {
          id: `ses-${s.id}`,
          at: s.at,
          actor: u?.displayName ?? "User",
          actorRole: u ? (roleByName.get(u.displayName.toLowerCase()) ?? "User") : "User",
          actionCategory: failed ? "Security" : "Logged In",
          rawAction: failed ? "LOGIN_FAILED" : "LOGIN_SUCCESS",
          module: "System",
          details: s.note || (failed ? "Failed sign-in attempt" : "Successful login"),
          reference: s.id.slice(0, 12),
          severity: s.result === "locked" ? "Critical" : failed ? "Warning" : "Info",
        };
      });

    const merged = [...fromAudit, ...fromSessions].sort((a, b) => b.at.localeCompare(a.at));
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const actors = new Set(merged.map((r) => r.actor));

    return {
      intact: ok,
      allRows: merged,
      uniqueUsers: actors.size,
      todayCount: merged.filter((r) => r.at.startsWith(todayPrefix)).length,
      securityCount: merged.filter((r) => r.severity === "Critical" || r.severity === "Warning" || r.actionCategory === "Security").length,
    };
  }, [data.audit, data.sessions, data.users, scope]);

  const distinctActors = useMemo(() => [...new Set(allRows.map((r) => r.actor))].sort(), [allRows]);
  const distinctModules = useMemo(() => [...new Set(allRows.map((r) => r.module))].sort(), [allRows]);
  const actionOptions: ActionCategory[] = ["Created", "Updated", "Deleted", "Logged In", "Exported", "Viewed", "Security"];

  const filtered = useMemo(() => {
    const now = Date.now();
    const cutoff =
      appliedRange === "7d"
        ? now - 7 * 86400000
        : appliedRange === "30d"
          ? now - 30 * 86400000
          : appliedRange === "90d"
            ? now - 90 * 86400000
            : 0;

    const list = allRows.filter((row) => {
      if (activeYearFilter !== "all" && !matchesYear(row.at, activeYearFilter)) return false;
      if (cutoff > 0) {
        const ts = new Date(row.at).getTime();
        if (Number.isFinite(ts) && ts < cutoff) return false;
      }
      if (appliedUser !== "all" && row.actor !== appliedUser) return false;
      if (appliedAction !== "all" && row.actionCategory !== appliedAction) return false;
      if (appliedModule !== "all" && row.module !== appliedModule) return false;
      return true;
    });

    const mult = sortDir === "asc" ? 1 : -1;
    const sevOrder = { Critical: 3, Warning: 2, Info: 1 };
    return [...list].sort((a, b) => {
      if (sortBy === "at") return a.at.localeCompare(b.at) * mult;
      if (sortBy === "actor") return a.actor.localeCompare(b.actor) * mult;
      if (sortBy === "action") return a.actionCategory.localeCompare(b.actionCategory) * mult;
      if (sortBy === "module") return a.module.localeCompare(b.module) * mult;
      return (sevOrder[a.severity] - sevOrder[b.severity]) * mult;
    });
  }, [activeYearFilter, allRows, appliedAction, appliedModule, appliedRange, appliedUser, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageSlice = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const validSelected = selectedIds.filter((id) => filtered.some((r) => r.id === id));

  async function handleDeleteLogs(ids: string[]) {
    if (!canDelete || ids.length === 0 || deleting) return;
    const ok = await confirmDialog(
      ids.length === 1
        ? "Delete this audit log entry?"
        : `Delete ${ids.length} selected audit log entries?`,
    );
    if (!ok) return;
    setDeleting(true);
    setErrorMsg("");
    setStatusMsg("");
    const res = await deleteAuditLogsAction(ids, scope);
    setDeleting(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Could not delete selected audit log entries.");
      return;
    }
    if (!res.snapshot) {
      setErrorMsg("Could not refresh audit logs after deletion.");
      return;
    }
    setData(res.snapshot);
    setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    setStatusMsg(
      res.removed === 1
        ? "1 audit log entry deleted."
        : `${res.removed} audit log entries deleted.`,
    );
  }

  function toggleSort(col: typeof sortBy) {
    if (sortBy === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
  }

  function applyFilters() {
    setAppliedRange(draftRange);
    setAppliedUser(draftUser);
    setAppliedAction(draftAction);
    setAppliedModule(draftModule);
    setPage(1);
  }

  function resetFilters() {
    setDraftRange("all");
    setDraftUser("all");
    setDraftAction("all");
    setDraftModule("all");
    setAppliedRange("all");
    setAppliedUser("all");
    setAppliedAction("all");
    setAppliedModule("all");
    if (scope === "workspace") setSelectedYear("all");
    else setPlatformYear("all");
    setPage(1);
  }

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<ShieldCheck size={24} />}
        title="Audit Logs"
        subtitle={
          scope === "platform"
            ? "Track all platform activities, organisation events, and administrator actions for accountability."
            : "Track all system activities and user actions for transparency and accountability."
        }
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <span className={`aegis-pill ${intact ? "green" : "red"}`}>
              {intact ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
              {intact ? "Chain Verified" : "Integrity Alert"}
            </span>
            <ExportMenu
              getData={() => ({
                filename: `${scope === "platform" ? "platform" : orgName}-audit-logs`,
                sheetName: "Audit Logs",
                headers: ["Date & Time", "User", "Role", "Action", "Module", "Details", "Reference", "Severity"],
                rows: filtered.map((r) => [r.at, r.actor, r.actorRole, r.actionCategory, r.module, r.details, r.reference, r.severity]),
              })}
            />
          </div>
        )}
      />

      <KpiCardGrid
        variant="audit"
        items={[
          {
            label: "Total Events",
            value: allRows.length.toLocaleString(),
            icon: <ClipboardList size={20} />,
            tone: "blue",
            trend: allRows.length > 0 ? "SHA-256" : undefined,
            trendTone: "flat",
          },
          {
            label: "Unique Users",
            value: uniqueUsers.toLocaleString(),
            icon: <Users size={20} />,
            tone: "green",
          },
          {
            label: "Today's Activities",
            value: todayCount.toLocaleString(),
            icon: <CalendarDays size={20} />,
            tone: "purple",
          },
          {
            label: "Security Events",
            value: securityCount.toLocaleString(),
            icon: <AlertTriangle size={20} />,
            tone: "amber",
            trend: securityCount === 0 ? "Clear" : `${securityCount} flagged`,
            trendTone: securityCount === 0 ? "up" : "down",
          },
        ]}
      />

      {scope === "workspace" && (
        <>
          <AuditAccessManager />
          <EmployeeAuditTracker onOpenPerson={openProfile} />
        </>
      )}

      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="aegis-filter-card"
        aria-label="Audit log filters"
      >
        <label className="aegis-filter-group">
          <span>Year</span>
          <span className="aegis-filter-select">
            <CalendarDays size={15} />
            <select
              value={String(activeYearFilter)}
              onChange={(e) => {
                const val = e.target.value;
                if (scope === "workspace") {
                  setSelectedYear(val === "all" ? "all" : Number(val));
                } else {
                  setPlatformYear(val);
                }
                setPage(1);
              }}
              aria-label="Filter audit logs by year"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr === currentYear ? `${yr} (Current)` : String(yr)}
                </option>
              ))}
              <option value="all">All Years</option>
            </select>
          </span>
        </label>

        <label className="aegis-filter-group">
          <span>Date Range</span>
          <span className="aegis-filter-select">
            <CalendarDays size={15} />
            <select value={draftRange} onChange={(e) => setDraftRange(e.target.value)} aria-label="Date Range">
              <option value="all">All time</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </select>
          </span>
        </label>

        <label className="aegis-filter-group">
          <span>User</span>
          <span className="aegis-filter-select">
            <UserIcon size={15} />
            <select value={draftUser} onChange={(e) => setDraftUser(e.target.value)} aria-label="User">
              <option value="all">All Users</option>
              {distinctActors.map((actor) => (
                <option key={actor} value={actor}>{actor}</option>
              ))}
            </select>
          </span>
        </label>

        <label className="aegis-filter-group">
          <span>Action Type</span>
          <span className="aegis-filter-select">
            <Zap size={15} />
            <select value={draftAction} onChange={(e) => setDraftAction(e.target.value)} aria-label="Action Type">
              <option value="all">All Actions</option>
              {actionOptions.map((act) => (
                <option key={act} value={act}>{act}</option>
              ))}
            </select>
          </span>
        </label>

        <label className="aegis-filter-group">
          <span>Module</span>
          <span className="aegis-filter-select">
            <Grid2x2 size={15} />
            <select value={draftModule} onChange={(e) => setDraftModule(e.target.value)} aria-label="Module">
              <option value="all">All Modules</option>
              {distinctModules.map((mod) => (
                <option key={mod} value={mod}>{mod}</option>
              ))}
            </select>
          </span>
        </label>

        <div className="flex items-center gap-2">
          <button type="button" className="btn slim !rounded-xl !px-4 !py-2.5" onClick={applyFilters}>
            <Filter size={14} /> Apply Filters
          </button>
          <button type="button" className="btn ghost slim !rounded-xl !px-4 !py-2.5" onClick={resetFilters}>
            <RotateCcw size={14} /> Reset
          </button>
        </div>
      </motion.section>

      {statusMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{statusMsg}</p>}
      {errorMsg && <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2 text-sm text-[var(--danger)]">{errorMsg}</p>}

      {canDelete && filtered.length > 0 && (
        <BulkActionBar
          selectedCount={validSelected.length}
          totalCount={filtered.length}
          allSelected={filtered.length > 0 && validSelected.length === filtered.length}
          onToggleAll={() => setSelectedIds(validSelected.length === filtered.length ? [] : filtered.map((r) => r.id))}
          onClear={() => setSelectedIds([])}
          deleting={deleting}
          onDelete={() => void handleDeleteLogs(validSelected)}
        />
      )}

      <Panel>
        <div className="overflow-auto">
          <table className="data-table">
            <thead>
              <tr>
                {canDelete && (
                  <th style={{ width: 38 }}>
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded accent-[var(--primary)]"
                      checked={pageSlice.length > 0 && pageSlice.every((r) => validSelected.includes(r.id))}
                      onChange={() => {
                        const pageIds = pageSlice.map((r) => r.id);
                        const allOnPage = pageIds.every((id) => validSelected.includes(id));
                        if (allOnPage) {
                          setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                        } else {
                          setSelectedIds((prev) => [...new Set([...prev, ...pageIds])]);
                        }
                      }}
                      aria-label="Select all entries on this page"
                    />
                  </th>
                )}
                <th>
                  <button type="button" className="inline-flex items-center gap-1 font-semibold hover:text-[var(--ink)]" onClick={() => toggleSort("at")}>
                    Date &amp; Time <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>
                  <button type="button" className="inline-flex items-center gap-1 font-semibold hover:text-[var(--ink)]" onClick={() => toggleSort("actor")}>
                    User <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>
                  <button type="button" className="inline-flex items-center gap-1 font-semibold hover:text-[var(--ink)]" onClick={() => toggleSort("action")}>
                    Action <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>
                  <button type="button" className="inline-flex items-center gap-1 font-semibold hover:text-[var(--ink)]" onClick={() => toggleSort("module")}>
                    Module <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>Details</th>
                <th>Reference</th>
                <th>
                  <button type="button" className="inline-flex items-center gap-1 font-semibold hover:text-[var(--ink)]" onClick={() => toggleSort("severity")}>
                    Severity <ArrowUpDown size={12} />
                  </button>
                </th>
                {canDelete && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {pageSlice.map((row, idx) => {
                const stamp = formatAuditDate(row.at);
                const sevTone = severityTone(row.severity);
                const checked = validSelected.includes(row.id);
                return (
                  <motion.tr
                    key={row.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: idx * 0.025 }}
                  >
                    {canDelete && (
                      <td>
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded accent-[var(--primary)]"
                          checked={checked}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(row.id) ? prev.filter((id) => id !== row.id) : [...prev, row.id],
                            )
                          }
                          aria-label={`Select audit entry ${row.reference}`}
                        />
                      </td>
                    )}
                    <td className="whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <ActionIconBadge category={row.actionCategory} />
                        <div>
                          <div className="text-xs font-semibold text-[var(--ink)]">{stamp.date}</div>
                          <div className="text-[0.72rem] text-[var(--muted)]">{stamp.time}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <Face name={row.actor} size={32} />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[var(--ink)]">{row.actor}</div>
                          <div className="truncate text-[0.72rem] text-[var(--muted)]">{row.actorRole}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`aegis-pill ${actionPillTone(row.actionCategory)}`}>{row.actionCategory}</span>
                    </td>
                    <td className="font-medium text-[var(--ink)]">{row.module}</td>
                    <td className="max-w-xs text-sm text-[var(--muted)]">{row.details}</td>
                    <td className="whitespace-nowrap font-mono text-xs text-[var(--muted)]">{row.reference}</td>
                    <td>
                      <span className={`aegis-pill ${sevTone}`}>
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            background: sevTone === "red" ? "#DC2626" : sevTone === "amber" ? "#D97706" : "#16A34A",
                          }}
                        />
                        {row.severity}
                      </span>
                    </td>
                    {canDelete && (
                      <td>
                        <button
                          type="button"
                          className="icon-btn grid"
                          aria-label={`Delete audit entry ${row.reference}`}
                          disabled={deleting}
                          onClick={() => void handleDeleteLogs([row.id])}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
                  </motion.tr>
                );
              })}
              {pageSlice.length === 0 && (
                <tr>
                  <td colSpan={canDelete ? 9 : 7} className="py-12 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
                      <span className="aegis-kpi-circle tone-blue"><ShieldCheck size={20} /></span>
                      <p className="text-sm font-semibold text-[var(--ink)]">No audit events recorded yet</p>
                      <p className="text-xs text-[var(--muted)]">
                        System actions, sign-ins, and updates will appear here automatically in real time.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="plat-pager">
          <span>
            Showing {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1} – {Math.min(filtered.length, safePage * pageSize)} of {filtered.length.toLocaleString()} entries
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <div className="plat-pager-btns">
              <button
                type="button"
                className="plat-pager-btn"
                aria-label="Previous page"
                disabled={safePage <= 1}
                onClick={() => setPage(safePage - 1)}
              >
                <ChevronLeft size={14} />
              </button>
              {Array.from({ length: Math.min(5, totalPages) }).map((_, i) => {
                const start = Math.max(1, Math.min(safePage - 2, totalPages - 4));
                const num = start + i;
                if (num > totalPages) return null;
                return (
                  <button
                    key={num}
                    type="button"
                    className={num === safePage ? "plat-pager-btn on" : "plat-pager-btn"}
                    onClick={() => setPage(num)}
                  >
                    {num}
                  </button>
                );
              })}
              <button
                type="button"
                className="plat-pager-btn"
                aria-label="Next page"
                disabled={safePage >= totalPages}
                onClick={() => setPage(safePage + 1)}
              >
                <ChevronRight size={14} />
              </button>
            </div>
            <select
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)]"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Rows per page"
            >
              <option value={10}>10 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
            </select>
          </div>
        </div>
      </Panel>
    </div>
  );
}
