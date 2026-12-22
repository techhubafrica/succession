"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ChevronRight,
  GitFork,
  LayoutGrid,
  List,
  Maximize2,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { Face, PageHead, Panel } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useProfile } from "@/components/workspace/person-sheet";
import { assignHeadAction, createUnitAction, deleteEntriesAction, deleteEntryAction, mergeUnitsAction, renameUnitAction } from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { StructureExtras } from "@/components/workspace/suite-screens";
import { can } from "@/lib/permissions";
import { fullName } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";
import type { OrgUnit, Snapshot } from "@/lib/types";

const ORDER = ["organisation", "country", "region", "office", "branch", "division", "department", "unit", "team"];

function descendants(units: OrgUnit[], id: string) {
  const ids = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const unit of units) {
      if (unit.parentId && ids.has(unit.parentId) && !unit.archived && !ids.has(unit.id)) {
        ids.add(unit.id);
        grew = true;
      }
    }
  }
  return ids;
}

function ancestors(units: OrgUnit[], id: string) {
  const path: OrgUnit[] = [];
  const seen = new Set<string>();
  let current = units.find((unit) => unit.id === id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parentId ? units.find((unit) => unit.id === current?.parentId) : undefined;
  }
  return path;
}

function peopleIn(data: Snapshot, ids: Set<string>) {
  return data.people.filter((person) => ids.has(person.unitId));
}

export function OrgScreen() {
  const { data, setData, user, copy, tx, orgName } = useWorkspace();
  const openProfile = useProfile();
  const active = data.units.filter((unit) => !unit.archived);
  const kinds = ORDER.filter((kind) => active.some((unit) => unit.kind === kind));
  const extra = [...new Set(active.map((unit) => unit.kind))].filter((kind) => !ORDER.includes(kind));
  const tabs = [...kinds, ...extra, "positions", "people", ...(can(user.role, "org.manage") ? ["tools"] : [])];
  const [tab, setTab] = useState(kinds[0] ?? "people");
  const [layout, setLayout] = useState<"all" | "tree" | "list" | "grid" | "network" | "edit">("all");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const savedLayout = params.get("layout");
    if (savedLayout && ["all", "tree", "list", "grid", "network", "edit"].includes(savedLayout)) {
      setLayout(savedLayout as typeof layout);
    }
    const savedTab = params.get("tab");
    if (savedTab && tabs.includes(savedTab)) {
      setTab(savedTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchLayout(next: "all" | "tree" | "list" | "grid" | "network" | "edit") {
    setLayout(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("layout", next);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }

  function switchOrgTab(next: string) {
    setTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }
  const [selectedId, setSelectedId] = useState(active.find((unit) => !unit.parentId)?.id ?? active[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [deletingUnits, setDeletingUnits] = useState(false);
  const selected = active.find((unit) => unit.id === selectedId) ?? active[0];

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const unit of active) map.set(unit.kind, (map.get(unit.kind) ?? 0) + 1);
    return map;
  }, [active]);

  const pool = tab === "positions" || tab === "people" || tab === "tools"
    ? active
    : active.filter((unit) => unit.kind === tab);
  const q = query.trim().toLowerCase();
  const visible = pool.filter((unit) => !q || unit.name.toLowerCase().includes(q) || unit.kind.includes(q));
  const tree = selected ? descendants(active, selected.id) : new Set<string>();
  const staff = selected ? peopleIn(data, tree) : [];
  const children = selected ? active.filter((unit) => unit.parentId === selected.id) : [];
  const branches = selected ? active.filter((unit) => tree.has(unit.id) && unit.kind === "branch" && unit.id !== selected.id) : [];
  const regions = selected ? active.filter((unit) => tree.has(unit.id) && unit.kind === "region" && unit.id !== selected.id) : [];
  const titles = useMemo(() => {
    const map = new Map<string, number>();
    for (const person of data.people) map.set(person.title, (map.get(person.title) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [data.people]);

  async function apply(result: { ok: boolean; error?: string; snapshot?: Snapshot }) {
    if (!result.ok || !result.snapshot) setError(result.error ?? "Could not change the tree.");
    else {
      setError("");
      setData(result.snapshot);
    }
  }

  function unitsDataset() {
    if (layout === "edit" && tab === "positions") {
      return {
        filename: `${orgName}-org-positions`,
        sheetName: "Positions",
        headers: ["Title", "Headcount"],
        rows: titles.map(([title, count]) => [title, count]),
      };
    }
    if (layout === "edit" && tab === "people") {
      return {
        filename: `${orgName}-org-people`,
        sheetName: "People",
        headers: ["Name", "Title", "Unit"],
        rows: data.people.map((person) => [
          fullName(person),
          person.title,
          active.find((u) => u.id === person.unitId)?.name ?? "",
        ]),
      };
    }
    return {
      filename: `${orgName}-organisation-structure`,
      sheetName: "Structure",
      headers: ["Unit Name", "Kind", "Parent", "Lead"],
      rows: active.map((unit) => {
        const head = data.people.find((person) => person.id === unit.headId);
        const parent = active.find((p) => p.id === unit.parentId);
        return [unit.name, unit.kind, parent?.name ?? "", head ? fullName(head) : ""];
      }),
    };
  }

  const roots = active.filter((unit) => !unit.parentId || !active.some((parent) => parent.id === unit.parentId));
  const centre = data.people.find((person) => person.id === roots[0]?.headId) ?? data.people[0];
  const namedLeaders = useMemo(() => {
    const seen = new Set<string>();
    const rows: { unit: OrgUnit; head: Snapshot["people"][number] }[] = [];
    for (const unit of active) {
      const head = data.people.find((p) => p.id === unit.headId);
      if (head && !seen.has(head.id)) {
        seen.add(head.id);
        rows.push({ unit, head });
      }
    }
    if (rows.length < 5) {
      for (const person of data.people) {
        if (seen.has(person.id)) continue;
        const unit = active.find((u) => u.id === person.unitId) ?? active[0];
        if (unit) {
          seen.add(person.id);
          rows.push({ unit, head: person });
        }
      }
    }
    return rows;
  }, [active, data.people]);

  const leafUnits = useMemo(() => {
    const primary = namedLeaders.filter((row) => row.head.id !== centre?.id).slice(0, 4);
    if (primary.length > 0) return primary;
    return active.slice(1, 5).map((unit) => ({
      unit,
      head: data.people.find((p) => p.id === unit.headId) ?? data.people[0],
    })).filter((r) => Boolean(r.head));
  }, [active, centre?.id, data.people, namedLeaders]);

  const canManage = can(user.role, "org.manage");

  function renderCompactTree() {
    return (
      <div className="aegis-tree-stage">
        {centre && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="aegis-tree-pill"
            onClick={() => openProfile(centre.id)}
          >
            <Face name={fullName(centre)} src={centre.avatarDataUrl} size={38} />
            <div className="min-w-0">
              <p className="text-[0.68rem] font-bold uppercase tracking-wider text-[var(--primary)]">
                {centre.title}
              </p>
              <p className="truncate text-sm font-bold">{fullName(centre)}</p>
            </div>
          </motion.button>
        )}
        <span className="aegis-tree-stem" aria-hidden />
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.08 }}
          className="aegis-tree-banner"
        >
          Executive Committee · {orgName}
        </motion.div>
        <span className="aegis-tree-stem" aria-hidden />
        <div className="aegis-tree-row">
          {leafUnits.map(({ unit, head }, idx) => (
            <motion.button
              key={unit.id}
              type="button"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.14 + idx * 0.05 }}
              className="aegis-tree-leaf"
              onClick={() => head && openProfile(head.id)}
            >
              <Face name={head ? fullName(head) : unit.name} src={head?.avatarDataUrl} size={30} />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold">{unit.name}</p>
                <p className="truncate text-[0.7rem] text-[var(--muted)]">{head ? fullName(head) : "Vacant"}</p>
              </div>
            </motion.button>
          ))}
        </div>
      </div>
    );
  }

  function renderListTable(limit?: number) {
    const list = limit ? namedLeaders.slice(0, limit) : namedLeaders;
    return (
      <div className="overflow-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Department</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {list.map(({ unit, head }) => (
              <tr key={`${unit.id}-${head.id}`}>
                <td>
                  <button
                    type="button"
                    className="inline-flex items-center gap-2.5 text-left font-semibold transition hover:text-[var(--primary)]"
                    onClick={() => openProfile(head.id)}
                  >
                    <Face name={fullName(head)} src={head.avatarDataUrl} size={28} />
                    <span>{fullName(head)}</span>
                  </button>
                </td>
                <td className="text-[var(--muted)]">{head.title}</td>
                <td>{unit.name}</td>
                <td>
                  <span className={`status-dot ${head.status === "active" ? "ok" : head.status === "separated" ? "bad" : "wait"}`}>
                    <i />
                    {head.status === "leave"
                      ? "On Leave"
                      : head.status === "probation"
                        ? "On Probation"
                        : head.status[0].toUpperCase() + head.status.slice(1)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  function renderGridCards(limit?: number) {
    const cards = limit ? namedLeaders.slice(0, limit) : namedLeaders;
    return (
      <div className="aegis-grid-cards">
        {cards.map(({ unit, head }, idx) => (
          <motion.article
            key={`${unit.id}-${head.id}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.04 }}
            className="aegis-member-card"
          >
            <button
              type="button"
              className="flex items-center gap-2.5 text-left"
              onClick={() => openProfile(head.id)}
            >
              <Face name={fullName(head)} src={head.avatarDataUrl} size={42} />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{fullName(head)}</p>
                <p className="truncate text-xs text-[var(--muted)]">{unit.name}</p>
              </div>
            </button>
            <Link href="/app/messages" className="aegis-msg-btn">
              Message
            </Link>
          </motion.article>
        ))}
        {canManage && (
          <button
            type="button"
            className="aegis-add-unit-card"
            onClick={() => { setLayout("edit"); setTab("tools"); }}
          >
            <span className="inline-flex items-center gap-1.5">
              <Plus size={15} /> Add New Unit
            </span>
          </button>
        )}
      </div>
    );
  }

  function renderNetworkStage(tall = false) {
    if (!centre && leafUnits.length === 0) {
      return (
        <div className="grid min-h-[14rem] place-items-center p-6 text-center text-sm text-[var(--muted)]">
          Add units and employees to visualize the organisation network.
        </div>
      );
    }
    const orbit = leafUnits.slice(0, 4);
    const anchors = [
      { x: 20, y: 24 },
      { x: 80, y: 24 },
      { x: 20, y: 78 },
      { x: 80, y: 78 },
    ];
    return (
      <div className="aegis-network-stage" style={tall ? { minHeight: "26rem" } : undefined}>
        <svg className="aegis-network-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {orbit.map(({ unit }, idx) => {
            const pt = anchors[idx % anchors.length];
            const path = `M 50 50 Q ${(50 + pt.x) / 2} ${pt.y}, ${pt.x} ${pt.y}`;
            return (
              <g key={unit.id}>
                <motion.path
                  d={path}
                  fill="none"
                  stroke="#94A3B8"
                  strokeOpacity="0.45"
                  strokeWidth="0.45"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.9, delay: idx * 0.1, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d={path}
                  fill="none"
                  stroke="#3B82F6"
                  strokeOpacity="0.7"
                  strokeWidth="0.65"
                  strokeDasharray="3 18"
                  animate={{ strokeDashoffset: [21, 0] }}
                  transition={{ duration: 2.8 + idx * 0.35, repeat: Infinity, ease: "linear" }}
                />
              </g>
            );
          })}
        </svg>

        {centre && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="aegis-net-pill is-center"
            style={{ left: "50%", top: "50%" }}
            onClick={() => openProfile(centre.id)}
          >
            <Face name={fullName(centre)} src={centre.avatarDataUrl} size={40} />
            <span>{fullName(centre)}</span>
          </motion.button>
        )}

        {orbit.map(({ unit, head }, idx) => {
          const pt = anchors[idx % anchors.length];
          return (
            <motion.button
              key={unit.id}
              type="button"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.16 + idx * 0.08 }}
              className="aegis-net-pill"
              style={{ left: `${pt.x}%`, top: `${pt.y}%` }}
              onClick={() => head && openProfile(head.id)}
            >
              <Face name={head ? fullName(head) : unit.name} src={head?.avatarDataUrl} size={28} />
              <span>{unit.name}</span>
            </motion.button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="console-page">
      <PageHead
        plain
        title="Organisation Structure"
        subtitle="Explore different layout designs for your team structure"
        actions={(
          <>
            <ExportMenu getData={unitsDataset} />
            {canManage && (
              <button type="button" className="btn" onClick={() => { setLayout("edit"); setTab("tools"); }}>
                <Plus size={15} /> {tx("Add Unit")}
              </button>
            )}
          </>
        )}
      />

      <div className="layout-switch" role="tablist" aria-label="Structure layout">
        {([
          { id: "all", label: "All Views", Icon: LayoutGrid },
          { id: "tree", label: "Tree View", Icon: GitFork },
          { id: "list", label: "List View", Icon: List },
          { id: "grid", label: "Grid View", Icon: LayoutGrid },
          { id: "network", label: "Network View", Icon: Share2 },
          { id: "edit", label: "Manage", Icon: SlidersHorizontal },
        ] as const).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={layout === id ? "on inline-flex items-center gap-1.5" : "inline-flex items-center gap-1.5"}
            onClick={() => switchLayout(id)}
          >
            <Icon size={14} />
            <span>{tx(label)}</span>
          </button>
        ))}
      </div>

      {layout === "all" && (
        <section className="org-bento-grid">
          <motion.article
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.04 }}
            className="org-view-card"
          >
            <header className="org-view-head">
              <h2><GitFork size={16} className="text-[var(--primary)]" /> {tx("Tree View")}</h2>
              <button type="button" className="org-view-expand" onClick={() => setLayout("tree")}>
                <Maximize2 size={13} /> Expand
              </button>
            </header>
            <div className="flex flex-1 items-center justify-center">{renderCompactTree()}</div>
          </motion.article>

          <motion.article
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.1 }}
            className="org-view-card"
          >
            <header className="org-view-head">
              <h2><List size={16} className="text-[var(--primary)]" /> {tx("List View")}</h2>
              <button type="button" className="org-view-expand" onClick={() => setLayout("list")}>
                <Maximize2 size={13} /> Expand
              </button>
            </header>
            {renderListTable(5)}
          </motion.article>

          <motion.article
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.16 }}
            className="org-view-card"
          >
            <header className="org-view-head">
              <h2><LayoutGrid size={16} className="text-[var(--primary)]" /> {tx("Grid View")}</h2>
              <button type="button" className="org-view-expand" onClick={() => setLayout("grid")}>
                <Maximize2 size={13} /> Expand
              </button>
            </header>
            {renderGridCards(5)}
          </motion.article>

          <motion.article
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.22 }}
            className="org-view-card"
          >
            <header className="org-view-head">
              <h2><Share2 size={16} className="text-[var(--primary)]" /> {tx("Network View")}</h2>
              <button type="button" className="org-view-expand" onClick={() => setLayout("network")}>
                <Maximize2 size={13} /> Expand
              </button>
            </header>
            {renderNetworkStage(false)}
          </motion.article>
        </section>
      )}

      {layout === "tree" && (
        <Panel title="Full Hierarchy Tree" icon={<GitFork size={15} />}>
          <div className="tree-scroll">
            {roots.map((unit) => (
              <TreeBranch key={unit.id} unit={unit} units={active} people={data.people} onOpen={openProfile} />
            ))}
          </div>
        </Panel>
      )}

      {layout === "list" && (
        <Panel title="Leadership & Unit Directory" icon={<List size={15} />}>
          {renderListTable()}
        </Panel>
      )}

      {layout === "grid" && (
        <Panel title="Team Structure Cards" icon={<LayoutGrid size={15} />}>
          {renderGridCards()}
        </Panel>
      )}

      {layout === "network" && centre && (
        <Panel title="Interactive Network Topology" icon={<Share2 size={15} />}>
          {renderNetworkStage(true)}
        </Panel>
      )}

      {layout === "edit" && (
        <div className="space-y-5">
          <div className="panel">
            <p className="kicker">{copy("app.org")}</p>
            <h2 className="mt-1 text-2xl font-bold">{copy("ui.orgLead")}</h2>
            <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">The same path the performance desk uses: pick a level, then step into the unit. Leads update on every home page as soon as they change.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {[...counts.entries()].map(([kind, count]) => (
                <button key={kind} type="button" className="chip cursor-pointer text-xs font-semibold" onClick={() => setTab(kind)}>
                  {`${count} ${count === 1 ? kind : `${kind}s`}`}
                </button>
              ))}
              <span className="chip text-xs font-semibold">{data.people.length} people</span>
            </div>
          </div>

          <div className="tab-row" role="tablist" aria-label="Organisation">
            {tabs.map((item) => (
              <button key={item} type="button" role="tab" aria-selected={tab === item} className={tab === item ? "tab on" : "tab"} onClick={() => switchOrgTab(item)}>
                {copy(`ui.kind.${item}`) === `ui.kind.${item}` ? item : copy(`ui.kind.${item}`)}
              </button>
            ))}
          </div>

          {tab !== "tools" && (
            <label className="icon-field block max-w-md">
              <Search size={16} />
              <input className="field" value={query} placeholder={tab === "people" || tab === "positions" ? "Search people or titles" : "Search this level"} aria-label="Search organisation" onChange={(event) => setQuery(event.target.value)} />
            </label>
          )}

          {tab === "positions" && (
            <div className="org-board">
              {titles.filter(([title]) => !q || title.toLowerCase().includes(q)).map(([title, count]) => (
                <button key={title} type="button" className="org-card" onClick={() => { setQuery(title); setTab("people"); }}>
                  <span className="chip text-xs">position</span>
                  <span className="mt-2 block font-semibold">{title}</span>
                  <span className="mt-1 block text-sm text-[var(--muted)]">{count} {count === 1 ? "person" : "people"}</span>
                </button>
              ))}
            </div>
          )}

          {tab === "people" && (
            <div className="org-board">
              {data.people.filter((person) => {
                const unit = active.find((item) => item.id === person.unitId);
                const hay = `${fullName(person)} ${person.title} ${unit?.name ?? ""}`.toLowerCase();
                return !q || hay.includes(q);
              }).map((person) => {
                const unit = active.find((item) => item.id === person.unitId);
                return (
                  <button key={person.id} type="button" className="org-card" onClick={() => unit && setSelectedId(unit.id)}>
                    <Face name={fullName(person)} src={person.avatarDataUrl} size={42} />
                    <span className="mt-2 block font-semibold">{fullName(person)}</span>
                    <span className="mt-1 block text-sm">{person.title}</span>
                    <span className="mt-1 block text-xs text-[var(--muted)]">{unit?.name ?? "No unit"}</span>
                  </button>
                );
              })}
            </div>
          )}

          {tab !== "positions" && tab !== "people" && tab !== "tools" && (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.85fr)]">
              <div className="org-board">
                {visible.map((unit) => {
                  const head = data.people.find((person) => person.id === unit.headId);
                  const inside = descendants(active, unit.id);
                  const count = peopleIn(data, inside).length;
                  const childCount = active.filter((item) => item.parentId === unit.id).length;
                  return (
                    <button key={unit.id} type="button" className={unit.id === selected?.id ? "org-card on" : "org-card"} onClick={() => setSelectedId(unit.id)}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="chip text-xs">{unit.kind}</span>
                        <ChevronRight size={14} />
                      </span>
                      <span className="mt-2 block font-semibold">{unit.name}</span>
                      <span className="mt-1 block text-xs text-[var(--muted)]">{head ? fullName(head) : "No lead assigned"}</span>
                      <span className="mt-2 block text-xs">{count} people · {childCount} inside</span>
                    </button>
                  );
                })}
                {visible.length === 0 && <p className="text-sm text-[var(--muted)]">Nothing matches that search.</p>}
              </div>
              {selected && (
                <aside className="glass h-fit p-4">
                  <ol className="flex flex-wrap items-center gap-1 text-xs text-[var(--muted)]">
                    {ancestors(active, selected.id).map((unit, index) => (
                      <li key={unit.id} className="inline-flex items-center gap-1">
                        {index > 0 && <ChevronRight size={12} />}
                        <button type="button" className={unit.id === selected.id ? "font-semibold text-[var(--ink)]" : "crumb"} onClick={() => { setSelectedId(unit.id); setTab(unit.kind); }}>
                          {unit.name}
                        </button>
                      </li>
                    ))}
                  </ol>
                  <h2 className="mt-3 text-2xl font-semibold">{selected.name}</h2>
                  <p className="text-sm text-[var(--muted)]">{selected.kind} · {staff.length} people in this tree</p>
                  <p className="mt-2 text-sm">Lead <span className="font-semibold">{fullName(data.people.find((person) => person.id === selected.headId))}</span></p>
                  {regions.length > 0 && (
                    <div className="mt-4">
                      <h3 className="text-sm font-semibold">Regions</h3>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {regions.map((unit) => (
                          <button key={unit.id} type="button" className="chip cursor-pointer text-xs" onClick={() => { setSelectedId(unit.id); setTab("region"); }}>{unit.name}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  {branches.length > 0 && (
                    <div className="mt-4">
                      <h3 className="text-sm font-semibold">Branches</h3>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {branches.map((unit) => (
                          <button key={unit.id} type="button" className="chip cursor-pointer text-xs" onClick={() => { setSelectedId(unit.id); setTab("branch"); }}>{unit.name}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  {children.length > 0 && (
                    <div className="mt-4">
                      <h3 className="text-sm font-semibold">Directly inside</h3>
                      <ul className="mt-2 space-y-1">
                        {children.map((unit) => (
                          <li key={unit.id}>
                            <button type="button" className="row-link w-full text-sm" onClick={() => { setSelectedId(unit.id); setTab(unit.kind); }}>
                              <span>{unit.name}</span>
                              <span className="text-[var(--muted)]">{unit.kind}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="mt-4">
                    <h3 className="text-sm font-semibold">People</h3>
                    <ul className="mt-2 max-h-72 space-y-1 overflow-auto">
                      {staff.map((person) => (
                        <li key={person.id} className="row-link text-sm">
                          <span>{fullName(person)}</span>
                          <span className="text-[var(--muted)]">{person.title}</span>
                        </li>
                      ))}
                      {staff.length === 0 && <li className="text-sm text-[var(--muted)]">Nobody is assigned in this tree yet.</li>}
                    </ul>
                  </div>
                </aside>
              )}
            </div>
          )}

          <StructureExtras />
          {tab === "tools" && canManage && (
            <form className="glass grid gap-3 p-4 md:grid-cols-2" onSubmit={async (event) => {
              event.preventDefault();
              const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
              const form = new FormData(event.currentTarget, submitter);
              const intent = String(form.get("intent") ?? "");
              if (intent === "create") await apply(await createUnitAction(String(form.get("name")), String(form.get("parent")), String(form.get("kind"))));
              if (intent === "rename") await apply(await renameUnitAction(String(form.get("unit")), String(form.get("next"))));
              if (intent === "merge") await apply(await mergeUnitsAction(String(form.get("source")), String(form.get("target"))));
              if (intent === "head") await apply(await assignHeadAction(String(form.get("headUnit")), String(form.get("head"))));
            }}>
              <div className="space-y-3">
                <h2 className="font-semibold">Add a section</h2>
                {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
                <input className="field" name="name" placeholder="New section name" aria-label="New section name" />
                <select className="field" name="parent" aria-label="Parent unit">{active.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select>
                <select className="field" name="kind" aria-label="Kind" defaultValue="department">
                  {ORDER.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                </select>
                <button className="btn" name="intent" value="create">Create</button>
                <select className="field" name="unit" aria-label="Unit to rename">{active.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select>
                <input className="field" name="next" placeholder="New name" aria-label="New name" />
                <button className="btn ghost" name="intent" value="rename">Rename</button>
              </div>
              <div className="space-y-3">
                <h2 className="font-semibold">Merge or change a lead</h2>
                <select className="field" name="source" aria-label="Merge from">{active.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select>
                <select className="field" name="target" aria-label="Merge into">{active.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select>
                <button className="btn ghost" name="intent" value="merge">Merge and move people</button>
                <select className="field" name="headUnit" aria-label="Unit whose lead changes">{active.map((unit) => <option key={unit.id} value={unit.id}>{unit.kind} · {unit.name}</option>)}</select>
                <select className="field" name="head" aria-label="New lead">
                  <option value="">Vacant</option>
                  {data.people.map((person) => <option key={person.id} value={person.id}>{fullName(person)} · {person.title}</option>)}
                </select>
                <button className="btn" name="intent" value="head" type="submit">Update lead</button>
                <select className="field" name="dropUnit" aria-label={copy("ui.deleteSection")} defaultValue="">
                  <option value="">{copy("ui.deleteSection")}</option>
                  {active.filter((unit) => unit.parentId).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
                <button className="btn ghost" type="button" onClick={async (event) => {
                  const form = event.currentTarget.form;
                  const id = String(new FormData(form ?? undefined).get("dropUnit") ?? "");
                  if (!id) return;
                  await apply(await deleteEntryAction("unit", id));
                }}>{copy("ui.delete")}</button>
              </div>
              <div className="border-t border-[var(--line)] pt-4 md:col-span-2">
                <h3 className="mb-2 text-sm font-semibold">Single or Multi-Select Delete Units</h3>
                {(() => {
                  const deletableUnits = active.filter((unit) => Boolean(unit.parentId));
                  const valid = selectedUnits.filter((id) => deletableUnits.some((u) => u.id === id));
                  return (
                    <>
                      <BulkActionBar
                        selectedCount={valid.length}
                        totalCount={deletableUnits.length}
                        allSelected={deletableUnits.length > 0 && valid.length === deletableUnits.length}
                        onToggleAll={() => setSelectedUnits(valid.length === deletableUnits.length ? [] : deletableUnits.map((u) => u.id))}
                        onClear={() => setSelectedUnits([])}
                        deleting={deletingUnits}
                        onDelete={async () => {
                          if (!valid.length || !window.confirm(`Delete ${valid.length} unit(s)? Employees inside will move to each unit's parent.`)) return;
                          setDeletingUnits(true);
                          await apply(await deleteEntriesAction("unit", valid));
                          setDeletingUnits(false);
                          setSelectedUnits([]);
                        }}
                      />
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {deletableUnits.map((unit) => (
                          <div key={unit.id} className="row-link text-sm">
                            <label className="inline-flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                className="h-4 w-4 rounded accent-[var(--primary)]"
                                checked={valid.includes(unit.id)}
                                onChange={() => setSelectedUnits((prev) => prev.includes(unit.id) ? prev.filter((id) => id !== unit.id) : [...prev, unit.id])}
                              />
                              <span className="truncate font-medium">{unit.name}</span>
                            </label>
                            <span className="text-xs text-[var(--muted)]">{unit.kind}</span>
                            <button
                              type="button"
                              className="icon-btn grid shrink-0"
                              aria-label={`Delete ${unit.name}`}
                              onClick={async () => {
                                if (!window.confirm(`Delete "${unit.name}"?`)) return;
                                await apply(await deleteEntryAction("unit", unit.id));
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function TreeBranch({
  unit,
  units,
  people,
  onOpen,
}: {
  unit: OrgUnit;
  units: OrgUnit[];
  people: Snapshot["people"];
  onOpen: (id: string) => void;
}) {
  const kids = units.filter((item) => item.parentId === unit.id);
  const head = people.find((person) => person.id === unit.headId);
  return (
    <div className={kids.length ? "tree-branch has-kids" : "tree-branch"}>
      <button
        type="button"
        className="tree-card"
        onClick={() => head && onOpen(head.id)}
      >
        <div className="flex justify-center">
          <Face name={head ? fullName(head) : unit.name} src={head?.avatarDataUrl} mark={head ? "person" : "place"} size={40} />
        </div>
        <b>{head?.title ?? unit.kind}</b>
        <span>{head ? fullName(head) : "Vacant"}</span>
        <small>{unit.name}</small>
      </button>
      {kids.length > 0 && (
        <div className="tree-kids">
          {kids.map((child) => <TreeBranch key={child.id} unit={child} units={units} people={people} onOpen={onOpen} />)}
        </div>
      )}
    </div>
  );
}
