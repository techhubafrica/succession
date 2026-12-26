"use client";

import { useEffect, useMemo, useState } from "react";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { AnimatePresence, motion } from "framer-motion";
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  GitBranch,
  Globe,
  Layers,
  LayoutGrid,
  MapPin,
  Network,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Face, PageHead } from "@/components/workspace/console";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import {
  platformDeleteUnitsAction,
  platformOrgAction,
  platformUnitAction,
} from "@/lib/suite-actions";
import { orgPortalCodeFor } from "@/lib/portal";
import type { PlatformAccount, PlatformMember, PlatformUnit, Snapshot } from "@/lib/types";

type Runner = (pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }>) => Promise<boolean>;

const PLAN_LABEL: Record<string, string> = { trial: "Trial", growth: "Growth", enterprise: "Enterprise" };
function planLabelOf(plan: string) {
  return PLAN_LABEL[plan] ?? plan.replaceAll("-", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const KIND_STYLE: Record<string, { label: string; bg: string; text: string; dot: string }> = {
  organisation: { label: "HQ / Organisation", bg: "rgba(215, 105, 9, 0.14)", text: "#D76909", dot: "#D76909" },
  country: { label: "Country", bg: "rgba(37, 99, 235, 0.14)", text: "#2563EB", dot: "#2563EB" },
  region: { label: "Region", bg: "rgba(124, 58, 237, 0.14)", text: "#7C3AED", dot: "#7C3AED" },
  branch: { label: "Branch", bg: "rgba(31, 138, 76, 0.14)", text: "#1F8A4C", dot: "#1F8A4C" },
  office: { label: "Office", bg: "rgba(13, 148, 136, 0.14)", text: "#0D9488", dot: "#0D9488" },
  division: { label: "Division", bg: "rgba(217, 119, 6, 0.14)", text: "#D97706", dot: "#D97706" },
  department: { label: "Department", bg: "rgba(234, 88, 12, 0.14)", text: "#EA580C", dot: "#EA580C" },
  team: { label: "Team", bg: "rgba(79, 70, 229, 0.14)", text: "#4F46E5", dot: "#4F46E5" },
};

function kindMeta(kind: string) {
  return KIND_STYLE[kind] ?? { label: kind, bg: "rgba(100,116,139,0.14)", text: "#64748B", dot: "#64748B" };
}

function flatUnits(units: PlatformUnit[], parentId: string | null = null, depth = 0): { unit: PlatformUnit; depth: number }[] {
  const out: { unit: PlatformUnit; depth: number }[] = [];
  for (const unit of units.filter((row) => (row.parentId ?? null) === parentId)) {
    out.push({ unit, depth });
    out.push(...flatUnits(units, unit.id, depth + 1));
  }
  return out;
}

function descendantsOf(units: PlatformUnit[], parentId: string): PlatformUnit[] {
  const children = units.filter((u) => u.parentId === parentId);
  return children.flatMap((child) => [child, ...descendantsOf(units, child.id)]);
}

function orgSummary(org: PlatformAccount): string {
  const units = org.units ?? [];
  const regions = units.filter((u) => u.kind === "region").length;
  const branches = units.filter((u) => u.kind === "branch" || u.kind === "office").length;
  if (regions && branches) return `${regions} ${regions === 1 ? "region" : "regions"} · ${branches} ${branches === 1 ? "branch" : "branches"}`;
  if (units.length > 0) return `${units.length} ${units.length === 1 ? "unit" : "units"}`;
  return "No units yet";
}

function statusPillClass(status: PlatformAccount["status"]) {
  if (status === "active") return "ok";
  if (status === "suspended") return "warn";
  return "muted";
}

function TreeNode({
  unit,
  units,
  members,
  depth,
  selectedId,
  collapsed,
  searchTerm,
  onToggleCollapse,
  onSelect,
}: {
  unit: PlatformUnit;
  units: PlatformUnit[];
  members: PlatformMember[];
  depth: number;
  selectedId: string | null;
  collapsed: Set<string>;
  searchTerm: string;
  onToggleCollapse: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const children = units.filter((row) => row.parentId === unit.id);
  const isCollapsed = collapsed.has(unit.id);
  const isSelected = selectedId === unit.id;
  const meta = kindMeta(unit.kind);
  const unitMembers = members.filter((m) => m.unitId === unit.id);
  const totalBranchHeadcount =
    unit.headcount + descendantsOf(units, unit.id).reduce((sum, u) => sum + (u.headcount || 0), 0);

  const matchesSearch =
    !searchTerm ||
    unit.name.toLowerCase().includes(searchTerm) ||
    unit.lead.toLowerCase().includes(searchTerm) ||
    unit.kind.toLowerCase().includes(searchTerm);

  const descendantMatches =
    !searchTerm ||
    descendantsOf(units, unit.id).some(
      (d) =>
        d.name.toLowerCase().includes(searchTerm) ||
        d.lead.toLowerCase().includes(searchTerm) ||
        d.kind.toLowerCase().includes(searchTerm),
    );

  if (!matchesSearch && !descendantMatches) return null;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: Math.min(depth * 0.04, 0.2) }}
      className={depth > 0 ? "relative pl-5 sm:pl-7" : "relative"}
    >
      {depth > 0 && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-2 top-0 h-full w-px bg-[var(--line)] sm:left-3"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-2 top-6 h-px w-3 bg-[var(--line)] sm:left-3 sm:w-4"
          />
        </>
      )}

      <div
        className={`group mb-2.5 rounded-2xl border p-3.5 transition-all duration-200 ${
          isSelected
            ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))] shadow-md ring-2 ring-[var(--primary)]/20"
            : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/45 hover:shadow-sm"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {children.length > 0 ? (
              <button
                type="button"
                aria-label={isCollapsed ? `Expand ${unit.name}` : `Collapse ${unit.name}`}
                onClick={() => onToggleCollapse(unit.id)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] text-[var(--muted)] transition hover:border-[var(--primary)]/40 hover:text-[var(--ink)]"
              >
                {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
              </button>
            ) : (
              <span
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg"
                style={{ background: meta.bg }}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: meta.dot }} />
              </span>
            )}

            <button
              type="button"
              onClick={() => onSelect(unit.id)}
              className="min-w-0 flex-1 text-left"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center rounded-full px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-[0.1em]"
                  style={{ background: meta.bg, color: meta.text }}
                >
                  {meta.label}
                </span>
                <span className="truncate text-sm font-bold text-[var(--ink)] group-hover:text-[var(--primary)]">
                  {unit.name}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
                <span className="inline-flex items-center gap-1">
                  <UserCheck size={12} className="text-[var(--primary)]" />
                  {unit.lead || "No lead assigned"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users size={12} className="text-[var(--accent)]" />
                  {unit.headcount} direct
                  {children.length > 0 && totalBranchHeadcount !== unit.headcount
                    ? ` · ${totalBranchHeadcount} total`
                    : ""}
                </span>
                {children.length > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <GitBranch size={12} />
                    {children.length} sub-{children.length === 1 ? "unit" : "units"}
                  </span>
                )}
              </div>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {unitMembers.length > 0 && (
              <div className="flex -space-x-2">
                {unitMembers.slice(0, 3).map((m) => (
                  <span key={m.id} title={`${m.name} — ${m.title}`} className="rounded-full ring-2 ring-[var(--surface)]">
                    <Face name={m.name} src={m.photo} size={26} />
                  </span>
                ))}
                {unitMembers.length > 3 && (
                  <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-[var(--primary)]/15 text-[0.65rem] font-bold text-[var(--primary)] ring-2 ring-[var(--surface)]">
                    +{unitMembers.length - 3}
                  </span>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => onSelect(unit.id)}
              className={`btn slim ${isSelected ? "" : "ghost"}`}
            >
              <Edit3 size={12} />
              <span className="hidden sm:inline">{isSelected ? "Editing" : "Inspect"}</span>
            </button>
          </div>
        </div>

        {unitMembers.length > 0 && isSelected && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
            {unitMembers.map((person) => (
              <span
                key={person.id}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-2.5 py-1.5 text-xs"
              >
                <Face name={person.name} src={person.photo} size={22} />
                <span>
                  <strong className="font-semibold text-[var(--ink)]">{person.name}</strong>
                  {person.title ? <span className="text-[var(--muted)]"> · {person.title}</span> : null}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        {children.length > 0 && !isCollapsed && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            {children.map((child) => (
              <TreeNode
                key={child.id}
                unit={child}
                units={units}
                members={members}
                depth={depth + 1}
                selectedId={selectedId}
                collapsed={collapsed}
                searchTerm={searchTerm}
                onToggleCollapse={onToggleCollapse}
                onSelect={onSelect}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function PlatformStructureView({
  orgs,
  canWrite,
  onRun,
}: {
  orgs: PlatformAccount[];
  canWrite: boolean;
  onRun: Runner;
}) {
  const [orgId, setOrgId] = useState(orgs[0]?.id ?? "");
  const [orgSearch, setOrgSearch] = useState("");
  const [unitSearch, setUnitSearch] = useState("");
  const [viewMode, setViewMode] = useState<"tree" | "cards">("tree");
  const [unitId, setUnitId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [addOpen, setAddOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [deletingUnits, setDeletingUnits] = useState(false);
  const [copiedPortal, setCopiedPortal] = useState(false);

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (orgs.some((item) => item.id === id)) setOrgId(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredOrgs = useMemo(() => {
    const q = orgSearch.trim().toLowerCase();
    if (!q) return orgs;
    return orgs.filter((o) =>
      `${o.name} ${o.country} ${o.industry} ${o.type}`.toLowerCase().includes(q),
    );
  }, [orgSearch, orgs]);

  const org = orgs.find((item) => item.id === orgId) ?? orgs[0];
  const units = useMemo(() => org?.units ?? [], [org?.units]);
  const members = useMemo(() => org?.members ?? [], [org?.members]);
  const selected = units.find((u) => u.id === unitId) ?? null;
  const selectedChildren = selected ? units.filter((u) => u.parentId === selected.id) : [];

  const globalStats = useMemo(() => {
    const activeOrgs = orgs.filter((o) => o.status === "active").length;
    const totalUnits = orgs.reduce((sum, o) => sum + (o.units?.length ?? 0), 0);
    const totalHeadcount = orgs.reduce(
      (sum, o) => sum + (o.units ?? []).reduce((s, u) => s + (u.headcount || 0), 0),
      0,
    );
    const usedSeats = orgs.reduce((sum, o) => sum + (o.usedSeats || 0), 0);
    const totalSeats = orgs.reduce((sum, o) => sum + (o.seats || 0), 0);
    return { activeOrgs, totalUnits, totalHeadcount, usedSeats, totalSeats };
  }, [orgs]);

  const roots = useMemo(() => {
    const top = units.filter((u) => !u.parentId || !units.some((p) => p.id === u.parentId));
    return top.length > 0 ? top : units.slice(0, 1);
  }, [units]);

  const regionGroups = useMemo(() => {
    const regions = units.filter((u) => u.kind === "region");
    return regions.length > 0 ? regions : roots;
  }, [roots, units]);

  function toggleCollapse(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function expandAll() {
    setCollapsed(new Set());
  }

  function collapseAll() {
    const parentIds = units.filter((u) => units.some((c) => c.parentId === u.id)).map((u) => u.id);
    setCollapsed(new Set(parentIds));
  }

  const portalCode = org ? orgPortalCodeFor(org.name) : "";
  const seatPct = org && org.seats > 0 ? Math.min(100, Math.round((org.usedSeats / org.seats) * 100)) : 0;
  const orgHeadcount = units.reduce((sum, u) => sum + (u.headcount || 0), 0);
  const deletableUnits = units.filter((u) => Boolean(u.parentId));
  const validBulk = selectedUnits.filter((id) => deletableUnits.some((u) => u.id === id));

  return (
    <div className="space-y-5">
      <PageHead
        icon={<Network size={22} />}
        title="Network & Structure"
        subtitle="Visual hierarchy command center across every connected organisation, region, branch, department, and leadership unit."
      />

      {/* Animated Network KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Organisations",
            value: String(orgs.length),
            sub: `${globalStats.activeOrgs} active on platform`,
            icon: Building2,
            accent: "#D76909",
          },
          {
            label: "Structural Units",
            value: String(globalStats.totalUnits),
            sub: "Regions, branches & departments",
            icon: Layers,
            accent: "#7C3AED",
          },
          {
            label: "Mapped Headcount",
            value: globalStats.totalHeadcount.toLocaleString(),
            sub: "Across active hierarchy trees",
            icon: Users,
            accent: "#1F8A4C",
          },
          {
            label: "Seat Allocation",
            value: `${globalStats.usedSeats} / ${globalStats.totalSeats}`,
            sub: `${globalStats.totalSeats > 0 ? Math.round((globalStats.usedSeats / globalStats.totalSeats) * 100) : 0}% network capacity`,
            icon: Sparkles,
            accent: "#2563EB",
          },
        ].map((tile, idx) => {
          const Icon = tile.icon;
          return (
            <motion.div
              key={tile.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="relative overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-12 blur-xl"
                style={{ background: tile.accent }}
              />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                    {tile.label}
                  </p>
                  <p className="display mt-1.5 text-2xl font-bold text-[var(--ink)]">{tile.value}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">{tile.sub}</p>
                </div>
                <span
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-sm"
                  style={{ background: tile.accent }}
                >
                  <Icon size={18} />
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Main 2-Column Interactive Structure Studio */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Organisation Rail */}
        <aside className="space-y-3 lg:col-span-4 xl:col-span-3" aria-label="Organisations">
          <div className="panel space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.15em] text-[var(--muted)]">
                Organisations ({filteredOrgs.length})
              </h2>
            </div>

            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input
                className="field pl-9 text-xs"
                placeholder="Filter organisations..."
                value={orgSearch}
                onChange={(e) => setOrgSearch(e.target.value)}
              />
            </div>

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
              {filteredOrgs.map((item) => {
                const active = item.id === org?.id;
                const pct = item.seats > 0 ? Math.min(100, Math.round((item.usedSeats / item.seats) * 100)) : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOrgId(item.id);
                      setUnitId(null);
                      setSelectedUnits([]);
                      setCollapsed(new Set());
                    }}
                    className={`relative block w-full overflow-hidden rounded-2xl border p-3 text-left transition-all ${
                      active
                        ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_9%,var(--surface))] shadow-sm"
                        : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="structure-active-org"
                        className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-[var(--primary)]"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      />
                    )}
                    <div className="flex items-center gap-3">
                      {item.logoUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          className="h-10 w-10 shrink-0 rounded-xl border border-[var(--line)] object-cover"
                          src={item.logoUrl}
                          alt={item.name}
                        />
                      ) : (
                        <Face name={item.name} mark="place" size={40} />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <p className="truncate text-sm font-bold text-[var(--ink)]">{item.name}</p>
                          <span className={`pill ${statusPillClass(item.status)}`}>{item.status}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[0.72rem] text-[var(--muted)]">
                          {item.country} · {planLabelOf(item.plan)}
                        </p>
                        <p className="mt-0.5 truncate text-[0.7rem] font-medium text-[var(--primary)]">
                          {orgSummary(item)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--line)]">
                        <div
                          className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[0.66rem] font-semibold text-[var(--muted)]">
                        {item.usedSeats}/{item.seats}
                      </span>
                    </div>
                  </button>
                );
              })}

              {filteredOrgs.length === 0 && (
                <p className="py-6 text-center text-xs text-[var(--muted)]">
                  No organisations match &ldquo;{orgSearch}&rdquo;.
                </p>
              )}
            </div>
          </div>
        </aside>

        {/* Right Interactive Hierarchy Stage */}
        <section className="space-y-4 lg:col-span-8 xl:col-span-9">
          {org && (
            <motion.div
              key={org.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
              {/* Organisation Hero Banner Card */}
              <div className="overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-sm">
                <div
                  className="relative h-28 sm:h-36"
                  style={{
                    background: org.coverUrl
                      ? undefined
                      : "linear-gradient(125deg, #172620 0%, #244035 45%, #D76909 100%)",
                  }}
                >
                  {org.coverUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={org.coverUrl} alt="" className="h-full w-full object-cover" />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent"
                  />
                  <div className="absolute right-4 top-3 flex flex-wrap items-center gap-2">
                    <span className={`pill ${statusPillClass(org.status)}`}>{org.status}</span>
                    {canWrite && org.status !== "active" && (
                      <button
                        type="button"
                        className="btn slim"
                        onClick={() => void onRun(platformOrgAction({ id: org.id, status: "active" }))}
                      >
                        Activate
                      </button>
                    )}
                    {canWrite && org.status === "active" && (
                      <button
                        type="button"
                        className="rounded-xl border border-white/25 bg-black/35 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black/55"
                        onClick={() => void onRun(platformOrgAction({ id: org.id, status: "suspended" }))}
                      >
                        Suspend
                      </button>
                    )}
                    {canWrite && org.status === "suspended" && (
                      <button
                        type="button"
                        className="rounded-xl border border-white/25 bg-black/35 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black/55"
                        onClick={() => void onRun(platformOrgAction({ id: org.id, status: "pending" }))}
                      >
                        Hold
                      </button>
                    )}
                  </div>
                </div>

                <div className="px-5 pb-5">
                  <div className="-mt-9 flex flex-wrap items-end justify-between gap-4">
                    <div className="flex items-end gap-3.5">
                      <div className="relative z-10 overflow-hidden rounded-2xl border-4 border-[var(--surface)] bg-[var(--surface)] shadow-md">
                        {org.logoUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={org.logoUrl} alt={org.name} className="h-16 w-16 object-cover sm:h-20 sm:w-20" />
                        ) : (
                          <Face name={org.name} mark="place" size={72} />
                        )}
                      </div>
                      <div className="pb-1">
                        <h2 className="display text-xl font-bold text-[var(--ink)] sm:text-2xl">{org.name}</h2>
                        <p className="text-xs text-[var(--muted)] sm:text-sm">
                          {org.type} · {org.country} · {orgSummary(org)} · {orgHeadcount} headcount
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pb-1">
                      <a
                        href={`/portal/${portalCode}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn ghost slim font-mono text-xs"
                      >
                        /portal/{portalCode} <ExternalLink size={12} />
                      </a>
                      <button
                        type="button"
                        className="btn ghost slim"
                        onClick={async () => {
                          await navigator.clipboard.writeText(`${window.location.origin}/portal/${portalCode}`);
                          setCopiedPortal(true);
                          window.setTimeout(() => setCopiedPortal(false), 1800);
                        }}
                      >
                        {copiedPortal ? <Check size={13} /> : <Copy size={13} />}
                        {copiedPortal ? "Copied" : "Copy URL"}
                      </button>
                    </div>
                  </div>

                  {/* Organisation Metadata Pills */}
                  <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
                    <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3">
                      <p className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">Plan</p>
                      <p className="mt-1 text-sm font-bold text-[var(--ink)]">{planLabelOf(org.plan)}</p>
                    </div>
                    <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3">
                      <div className="flex items-center justify-between text-[0.65rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                        <span>Seats</span>
                        <span>{seatPct}%</span>
                      </div>
                      <p className="mt-1 text-sm font-bold text-[var(--ink)]">
                        {org.usedSeats} / {org.seats}
                      </p>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
                        <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${seatPct}%` }} />
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3">
                      <p className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">Industry</p>
                      <p className="mt-1 truncate text-sm font-bold text-[var(--ink)]">{org.industry || "—"}</p>
                    </div>
                    <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3">
                      <p className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">Renewal</p>
                      <p className="mt-1 text-sm font-bold text-[var(--ink)]">{org.renewsOn || "—"}</p>
                    </div>
                    <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3">
                      <p className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">Locations</p>
                      <p className="mt-1 inline-flex items-center gap-1 truncate text-xs font-semibold text-[var(--ink)]">
                        <MapPin size={12} className="shrink-0 text-[var(--primary)]" />
                        <span className="truncate">{org.locations.join(", ") || org.country}</span>
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Hierarchy Controls Bar */}
              <div className="panel space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-1">
                      <button
                        type="button"
                        onClick={() => setViewMode("tree")}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                          viewMode === "tree" ? "bg-[var(--primary)] text-white shadow-sm" : "text-[var(--muted)] hover:text-[var(--ink)]"
                        }`}
                      >
                        <GitBranch size={13} /> Visual Tree
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("cards")}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                          viewMode === "cards" ? "bg-[var(--primary)] text-white shadow-sm" : "text-[var(--muted)] hover:text-[var(--ink)]"
                        }`}
                      >
                        <LayoutGrid size={13} /> Region Cards
                      </button>
                    </div>

                    {viewMode === "tree" && units.length > 1 && (
                      <div className="flex items-center gap-1.5">
                        <button type="button" className="btn ghost slim" onClick={expandAll}>
                          Expand all
                        </button>
                        <button type="button" className="btn ghost slim" onClick={collapseAll}>
                          Collapse
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 sm:w-48 sm:flex-none">
                      <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                      <input
                        className="field pl-8 text-xs"
                        placeholder="Search units or leads..."
                        value={unitSearch}
                        onChange={(e) => setUnitSearch(e.target.value)}
                      />
                    </div>
                    {canWrite && units.length > 0 && (
                      <button
                        type="button"
                        className="btn slim"
                        onClick={() => setAddOpen((v) => !v)}
                      >
                        {addOpen ? <X size={14} /> : <Plus size={14} />}
                        {addOpen ? "Close" : "Add Unit"}
                      </button>
                    )}
                    {canWrite && deletableUnits.length > 0 && (
                      <button
                        type="button"
                        className={`btn slim ${bulkOpen ? "" : "ghost"}`}
                        onClick={() => setBulkOpen((v) => !v)}
                      >
                        <Trash2 size={13} /> Bulk
                      </button>
                    )}
                  </div>
                </div>

                {/* Animated Add Unit Studio Form */}
                <AnimatePresence initial={false}>
                  {canWrite && addOpen && units.length > 0 && (
                    <motion.form
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.24 }}
                      className="overflow-hidden rounded-2xl border border-[var(--primary)]/30 bg-[color-mix(in_oklab,var(--primary)_5%,var(--surface))] p-4"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const formEl = event.currentTarget;
                        const form = new FormData(formEl);
                        const saved = await onRun(
                          platformUnitAction({
                            orgId: org.id,
                            parentId: String(form.get("parentId") ?? ""),
                            name: String(form.get("name") ?? ""),
                            kind: String(form.get("kind") ?? "branch"),
                            headcount: Number(form.get("headcount")),
                            lead: String(form.get("lead") ?? ""),
                          }),
                        );
                        if (saved) {
                          formEl.reset();
                          setAddOpen(false);
                        }
                      }}
                    >
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-[var(--ink)]">Add a New Structural Unit</h3>
                        <span className="text-xs text-[var(--muted)]">Appears live on the tree</span>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <label className="field-label">
                          Parent Unit
                          <select
                            className="field"
                            name="parentId"
                            defaultValue={selected?.id ?? units.find((u) => !u.parentId)?.id ?? units[0]?.id}
                          >
                            {flatUnits(units, null).map(({ unit, depth }) => (
                              <option key={unit.id} value={unit.id}>
                                {`${"— ".repeat(depth)}${unit.name}`}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field-label">
                          Unit Kind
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
                        <label className="field-label">
                          Unit Name
                          <input className="field" name="name" required minLength={2} placeholder="e.g., Ashanti Region" />
                        </label>
                        <label className="field-label">
                          Unit Lead
                          <input className="field" name="lead" placeholder="Assigned leader name" />
                        </label>
                        <label className="field-label">
                          Headcount
                          <input className="field" name="headcount" type="number" min={0} defaultValue={0} />
                        </label>
                        <div className="flex items-end">
                          <button type="submit" className="btn w-full justify-center">
                            <Plus size={14} /> Add to Structure
                          </button>
                        </div>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>

                {/* Animated Selected Unit Editor */}
                <AnimatePresence initial={false}>
                  {canWrite && selected && (
                    <motion.form
                      key={selected.id}
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.22 }}
                      className="rounded-2xl border border-[var(--primary)]/35 bg-[color-mix(in_oklab,var(--primary)_6%,var(--surface))] p-4"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
                        const saved = await onRun(
                          platformUnitAction({
                            orgId: org.id,
                            unitId: selected.id,
                            name: String(form.get("name") ?? ""),
                            lead: String(form.get("lead") ?? ""),
                            headcount: Number(form.get("headcount")),
                          }),
                        );
                        if (saved) setUnitId(null);
                      }}
                    >
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="rounded-full px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-[0.12em]"
                            style={{ background: kindMeta(selected.kind).bg, color: kindMeta(selected.kind).text }}
                          >
                            {kindMeta(selected.kind).label}
                          </span>
                          <h3 className="text-sm font-bold text-[var(--ink)]">Edit {selected.name}</h3>
                        </div>
                        <button type="button" className="btn ghost slim" onClick={() => setUnitId(null)}>
                          <X size={13} /> Close
                        </button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <label className="field-label">
                          Name
                          <input className="field" name="name" required minLength={2} defaultValue={selected.name} />
                        </label>
                        <label className="field-label">
                          Unit Lead
                          <input className="field" name="lead" defaultValue={selected.lead} />
                        </label>
                        <label className="field-label">
                          Headcount
                          <input className="field" name="headcount" type="number" min={0} defaultValue={selected.headcount} />
                        </label>
                        <div className="flex items-end gap-2">
                          <button type="submit" className="btn flex-1 justify-center">Save</button>
                          {selected.parentId && selectedChildren.length === 0 && (
                            <button
                              type="button"
                              className="btn ghost text-[var(--danger)]"
                              onClick={() =>
                                void onRun(platformUnitAction({ orgId: org.id, unitId: selected.id, remove: true })).then(
                                  (saved) => {
                                    if (saved) setUnitId(null);
                                  },
                                )
                              }
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>

                {/* Bulk Delete Panel */}
                <AnimatePresence initial={false}>
                  {canWrite && bulkOpen && deletableUnits.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4"
                    >
                      <BulkActionBar
                        selectedCount={validBulk.length}
                        totalCount={deletableUnits.length}
                        allSelected={deletableUnits.length > 0 && validBulk.length === deletableUnits.length}
                        onToggleAll={() =>
                          setSelectedUnits(validBulk.length === deletableUnits.length ? [] : deletableUnits.map((u) => u.id))
                        }
                        onClear={() => setSelectedUnits([])}
                        deleting={deletingUnits}
                        onDelete={async () => {
                          if (!(await confirmDialog(`Remove ${validBulk.length} unit(s) from ${org.name}?`))) return;
                          setDeletingUnits(true);
                          const saved = await onRun(platformDeleteUnitsAction(org.id, validBulk));
                          setDeletingUnits(false);
                          if (saved) {
                            setSelectedUnits([]);
                            setUnitId(null);
                          }
                        }}
                      />
                      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {deletableUnits.map((u) => (
                          <label key={u.id} className="row-link cursor-pointer text-xs">
                            <span className="inline-flex items-center gap-2">
                              <input
                                type="checkbox"
                                className="h-4 w-4 rounded accent-[var(--primary)]"
                                checked={validBulk.includes(u.id)}
                                onChange={() =>
                                  setSelectedUnits((prev) =>
                                    prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id],
                                  )
                                }
                              />
                              <span className="font-semibold text-[var(--ink)]">{u.name}</span>
                            </span>
                            <span className="text-[0.7rem] text-[var(--muted)]">{kindMeta(u.kind).label}</span>
                          </label>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Hierarchy Display: Visual Tree vs Region Cards */}
                {units.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--line)] py-12 text-center">
                    <Globe size={28} className="mx-auto text-[var(--muted)] opacity-50" />
                    <p className="mt-2 text-sm font-semibold text-[var(--ink)]">No structural units yet</p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      This organisation has not added regions, branches, or departments yet.
                    </p>
                  </div>
                ) : viewMode === "tree" ? (
                  <div className="pt-1">
                    {roots.map((root) => (
                      <TreeNode
                        key={root.id}
                        unit={root}
                        units={units}
                        members={members}
                        depth={0}
                        selectedId={unitId}
                        collapsed={collapsed}
                        searchTerm={unitSearch.trim().toLowerCase()}
                        onToggleCollapse={toggleCollapse}
                        onSelect={(id) => setUnitId((curr) => (curr === id ? null : id))}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {regionGroups.map((group, idx) => {
                      const desc = descendantsOf(units, group.id);
                      const branchCount = desc.filter((u) => u.kind === "branch" || u.kind === "office").length;
                      const groupHeadcount = group.headcount + desc.reduce((s, u) => s + (u.headcount || 0), 0);
                      const meta = kindMeta(group.kind);
                      const q = unitSearch.trim().toLowerCase();
                      const visibleDesc = q
                        ? desc.filter((d) => `${d.name} ${d.lead} ${d.kind}`.toLowerCase().includes(q))
                        : desc;
                      if (q && !`${group.name} ${group.lead}`.toLowerCase().includes(q) && visibleDesc.length === 0) {
                        return null;
                      }
                      return (
                        <motion.article
                          key={group.id}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.26, delay: idx * 0.05 }}
                          className={`rounded-2xl border p-4 transition-all ${
                            unitId === group.id
                              ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_7%,var(--surface))] shadow-md"
                              : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40 hover:shadow-sm"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setUnitId((curr) => (curr === group.id ? null : group.id))}
                              className="text-left"
                            >
                              <span
                                className="inline-flex rounded-full px-2.5 py-0.5 text-[0.64rem] font-bold uppercase tracking-[0.12em]"
                                style={{ background: meta.bg, color: meta.text }}
                              >
                                {meta.label}
                              </span>
                              <h3 className="mt-1.5 text-base font-bold text-[var(--ink)]">{group.name}</h3>
                              <p className="mt-0.5 text-xs text-[var(--muted)]">
                                {group.lead || "No lead assigned"} · {groupHeadcount} people
                              </p>
                            </button>
                            <span className="pill muted">
                              {branchCount > 0
                                ? `${branchCount} ${branchCount === 1 ? "branch" : "branches"}`
                                : `${desc.length} sub-${desc.length === 1 ? "unit" : "units"}`}
                            </span>
                          </div>

                          {visibleDesc.length > 0 && (
                            <div className="mt-3 space-y-1.5 border-t border-[var(--line)] pt-3">
                              {visibleDesc.map((child) => {
                                const cm = kindMeta(child.kind);
                                return (
                                  <button
                                    key={child.id}
                                    type="button"
                                    onClick={() => setUnitId((curr) => (curr === child.id ? null : child.id))}
                                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                                      unitId === child.id
                                        ? "bg-[var(--primary)]/14 text-[var(--ink)]"
                                        : "bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] hover:bg-[var(--primary)]/8"
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: cm.dot }} />
                                      <span className="truncate font-semibold text-[var(--ink)]">{child.name}</span>
                                      <span className="text-[0.65rem] text-[var(--muted)]">{cm.label}</span>
                                    </span>
                                    <span className="shrink-0 font-semibold text-[var(--muted)]">
                                      {child.headcount}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </motion.article>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </section>
      </div>
    </div>
  );
}
