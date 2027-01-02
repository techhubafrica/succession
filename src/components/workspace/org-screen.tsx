"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Building2,
  GitFork,
  Globe2,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Users,
} from "lucide-react";
import { Face, Modal, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useProfile } from "@/components/workspace/person-sheet";
import {
  assignHeadAction,
  createUnitAction,
  deleteEntriesAction,
  deleteEntryAction,
  mergeUnitsAction,
  renameUnitAction,
} from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { StructureExtras } from "@/components/workspace/suite-screens";
import { can } from "@/lib/permissions";
import { findCeoPerson, sortPeopleExecutiveFirst, sortUnitsExecutiveFirst } from "@/lib/org-order";
import { fullName } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";
import type { OrgUnit, Snapshot } from "@/lib/types";

const ORDER = ["organisation", "country", "region", "office", "branch", "division", "department", "unit", "team"];

type OrgViewTab = "headoffice" | "department" | "region" | "team" | "collaborators";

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

function peopleIn(data: Snapshot, ids: Set<string>) {
  return data.people.filter((person) => person.status !== "separated" && ids.has(person.unitId));
}

export function OrgScreen() {
  const { data, setData, user, tx, orgName } = useWorkspace();
  const openProfile = useProfile();
  const active = useMemo(() => data.units.filter((unit) => !unit.archived), [data.units]);
  const [view, setView] = useState<OrgViewTab>("headoffice");
  const [treeZoom, setTreeZoom] = useState(1);
  const [query, setQuery] = useState("");
  const [manageOpen, setManageOpen] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [deletingUnits, setDeletingUnits] = useState(false);

  // Explicit form states for structure tools so buttons never rely on fragile submitter parsing
  const [newName, setNewName] = useState("");
  const [newParent, setNewParent] = useState(active[0]?.id ?? "");
  const [newKind, setNewKind] = useState("department");
  const [renameId, setRenameId] = useState(active[0]?.id ?? "");
  const [renameNext, setRenameNext] = useState("");
  const [mergeSource, setMergeSource] = useState(active[1]?.id ?? active[0]?.id ?? "");
  const [mergeTarget, setMergeTarget] = useState(active[0]?.id ?? "");
  const [headUnitId, setHeadUnitId] = useState(active[0]?.id ?? "");
  const [headPersonId, setHeadPersonId] = useState("");

  useEffect(() => {
    if (active.length > 0) {
      if (!active.some((u) => u.id === newParent)) setNewParent(active[0].id);
      if (!active.some((u) => u.id === renameId)) setRenameId(active[0].id);
      if (!active.some((u) => u.id === mergeTarget)) setMergeTarget(active[0].id);
      if (!active.some((u) => u.id === mergeSource)) setMergeSource(active[1]?.id ?? active[0].id);
      if (!active.some((u) => u.id === headUnitId)) setHeadUnitId(active[0].id);
    }
  }, [active, headUnitId, mergeSource, mergeTarget, newParent, renameId]);

  const canManage = can(user.role, "org.manage");
  const activePeople = useMemo(
    () => sortPeopleExecutiveFirst(data.people.filter((p) => p.status !== "separated")),
    [data.people],
  );
  const orderedActive = useMemo(
    () => sortUnitsExecutiveFirst(active, data.people),
    [active, data.people],
  );
  const ceoPerson = useMemo(() => findCeoPerson(data.people), [data.people]);

  const roots = useMemo(
    () =>
      sortUnitsExecutiveFirst(
        active.filter((unit) => !unit.parentId || !active.some((parent) => parent.id === unit.parentId)),
        data.people,
      ),
    [active, data.people],
  );
  const departmentUnits = useMemo(
    () =>
      sortUnitsExecutiveFirst(
        active.filter((u) => ["department", "division", "unit", "office"].includes(u.kind)),
        data.people,
      ),
    [active, data.people],
  );
  const regionUnits = useMemo(
    () =>
      sortUnitsExecutiveFirst(
        active.filter((u) => ["region", "country", "branch"].includes(u.kind)),
        data.people,
      ),
    [active, data.people],
  );
  const teamUnits = useMemo(
    () =>
      sortUnitsExecutiveFirst(
        active.filter((u) => u.kind === "team"),
        data.people,
      ),
    [active, data.people],
  );

  const q = query.trim().toLowerCase();

  async function runAction(
    pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }>,
    okText: string,
  ) {
    setBusy(true);
    setError("");
    setSavedMsg("");
    try {
      const result = await pending;
      if (!result.ok || !result.snapshot) {
        setError(result.error ?? "Could not update the organizational structure.");
        return false;
      }
      setData(result.snapshot);
      setSavedMsg(okText);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the organizational structure.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function unitsDataset() {
    return {
      filename: `${orgName}-organizational-structure`,
      sheetName: "Structure",
      headers: ["Unit Name", "Kind", "Parent", "Lead", "Staff Count"],
      rows: active.map((unit) => {
        const head = data.people.find((person) => person.id === unit.headId);
        const parent = active.find((p) => p.id === unit.parentId);
        const count = peopleIn(data, descendants(active, unit.id)).length;
        return [unit.name, unit.kind, parent?.name ?? "", head ? fullName(head) : "", count];
      }),
    };
  }

  function renderUnitTable(list: OrgUnit[], emptyMsg: string) {
    const ordered = sortUnitsExecutiveFirst(list, data.people);
    const filtered = ordered.filter((unit) => {
      if (!q) return true;
      const head = data.people.find((p) => p.id === unit.headId);
      return `${unit.name} ${unit.kind} ${head ? fullName(head) : ""}`.toLowerCase().includes(q);
    });
    if (filtered.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-[var(--line)] p-8 text-center text-sm text-[var(--muted)]">
          {emptyMsg}
        </div>
      );
    }
    return (
      <div className="overflow-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Unit</th>
              <th>Type</th>
              <th>Parent</th>
              <th>Lead / Head</th>
              <th>Staff</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((unit) => {
              const head = data.people.find((p) => p.id === unit.headId);
              const parent = active.find((p) => p.id === unit.parentId);
              const count = peopleIn(data, descendants(active, unit.id)).length;
              return (
                <tr key={unit.id}>
                  <td className="font-semibold">{unit.name}</td>
                  <td><span className="pill muted capitalize">{unit.kind}</span></td>
                  <td className="text-[var(--muted)]">{parent?.name ?? "Head Office"}</td>
                  <td>
                    {head ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-2 text-left font-semibold transition hover:text-[var(--primary)]"
                        onClick={() => openProfile(head.id)}
                      >
                        <Face name={fullName(head)} src={head.avatarDataUrl} size={28} />
                        <span>{fullName(head)}</span>
                      </button>
                    ) : (
                      <span className="pill wait">Vacant</span>
                    )}
                  </td>
                  <td><span className="pill info">{count} staff</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="console-page studio-page">
      <PageHead
        plain
        icon={<GitFork size={22} />}
        title="Organizational Structure"
        subtitle="Head office hierarchy, departments, regional views, teams, and collaborators across your institution."
        actions={(
          <>
            <ExportMenu getData={unitsDataset} />
            {canManage && (
              <button type="button" className="btn" onClick={() => { setError(""); setManageOpen(true); }}>
                <Plus size={15} /> {tx("Add / Manage Unit")}
              </button>
            )}
          </>
        )}
      />

      {savedMsg && (
        <p className="rounded-xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm font-medium text-[var(--success)]" role="status">
          {savedMsg}
        </p>
      )}
      {error && !manageOpen && (
        <p className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2 text-sm text-[var(--danger)]" role="alert">
          {error}
        </p>
      )}

      <StatTiles items={[
        { label: "Total Units", value: String(active.length), tone: "blue" },
        { label: "Departments", value: String(departmentUnits.length), tone: "teal" },
        { label: "Regions & Branches", value: String(regionUnits.length), tone: "green" },
        { label: "Collaborators", value: String(activePeople.length), tone: "amber" },
      ]} />

      <div className="layout-switch" role="tablist" aria-label="Organizational structure views">
        {([
          { id: "headoffice", label: "Head office view", Icon: Building2 },
          { id: "department", label: "Department", Icon: Layers },
          { id: "region", label: "Region view", Icon: Globe2 },
          { id: "team", label: "Team", Icon: Users },
          { id: "collaborators", label: "Collaborators", Icon: SlidersHorizontal },
        ] as const).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            className={view === id ? "on inline-flex items-center gap-1.5" : "inline-flex items-center gap-1.5"}
            onClick={() => setView(id)}
          >
            <Icon size={14} />
            <span>{tx(label)}</span>
          </button>
        ))}
      </div>

      {view !== "headoffice" && (
        <label className="icon-field block max-w-md">
          <Search size={16} />
          <input
            className="field"
            value={query}
            placeholder={`Search ${view}...`}
            aria-label="Search organizational structure"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      )}

      {view === "headoffice" && (
        <div className="space-y-4">
          <Panel
            title="Head office view — Executive Hierarchy"
            icon={<Building2 size={15} />}
            extra={(
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-1.5 py-1 text-xs">
                  <button
                    type="button"
                    className="grid h-6 w-6 place-items-center rounded-lg hover:bg-[var(--bg2)]"
                    aria-label="Zoom out"
                    onClick={() => setTreeZoom((z) => Math.max(0.65, Math.round((z - 0.1) * 100) / 100))}
                  >
                    <Minus size={12} />
                  </button>
                  <span className="min-w-[2.6rem] text-center font-mono text-[0.72rem] font-bold">
                    {Math.round(treeZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    className="grid h-6 w-6 place-items-center rounded-lg hover:bg-[var(--bg2)]"
                    aria-label="Zoom in"
                    onClick={() => setTreeZoom((z) => Math.min(1.2, Math.round((z + 0.1) * 100) / 100))}
                  >
                    <Plus size={12} />
                  </button>
                  {treeZoom !== 1 && (
                    <button
                      type="button"
                      className="grid h-6 w-6 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--bg2)] hover:text-[var(--ink)]"
                      aria-label="Reset zoom"
                      onClick={() => setTreeZoom(1)}
                    >
                      <RotateCcw size={11} />
                    </button>
                  )}
                </div>
                {canManage && (
                  <button type="button" className="btn ghost slim" onClick={() => setManageOpen(true)}>
                    <SlidersHorizontal size={13} /> Manage Tree
                  </button>
                )}
              </div>
            )}
          >
            {roots.length > 0 ? (
              <div className="tree-scroll">
                <div
                  className="tree-canvas"
                  style={treeZoom !== 1 ? { zoom: treeZoom } : undefined}
                >
                  {roots.map((unit) => (
                    <TreeBranch
                      key={unit.id}
                      unit={unit}
                      units={orderedActive}
                      people={data.people}
                      ceoFallback={ceoPerson}
                      depth={0}
                      onOpen={openProfile}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-[var(--muted)]">
                No head office root unit yet. Click <strong>Add / Manage Unit</strong> to build your organizational tree.
              </p>
            )}
          </Panel>
          <StructureExtras />
        </div>
      )}

      {view === "department" && (
        <Panel
          title={`Department (${departmentUnits.length})`}
          icon={<Layers size={15} />}
          extra={canManage ? (
            <button type="button" className="btn ghost slim" onClick={() => { setNewKind("department"); setManageOpen(true); }}>
              <Plus size={13} /> Add Department
            </button>
          ) : undefined}
        >
          {renderUnitTable(
            departmentUnits.length ? departmentUnits : active,
            "No departments match your search. Click Add Department to create one.",
          )}
        </Panel>
      )}

      {view === "region" && (
        <Panel
          title={`Region view (${regionUnits.length})`}
          icon={<Globe2 size={15} />}
          extra={canManage ? (
            <button type="button" className="btn ghost slim" onClick={() => { setNewKind("region"); setManageOpen(true); }}>
              <Plus size={13} /> Add Region / Branch
            </button>
          ) : undefined}
        >
          {renderUnitTable(
            regionUnits.length ? regionUnits : active,
            "No regions or branches configured yet. Click Add Region / Branch to establish regional offices.",
          )}
        </Panel>
      )}

      {view === "team" && (
        <Panel
          title={`Team (${teamUnits.length})`}
          icon={<Users size={15} />}
          extra={canManage ? (
            <button type="button" className="btn ghost slim" onClick={() => { setNewKind("team"); setManageOpen(true); }}>
              <Plus size={13} /> Add Team
            </button>
          ) : undefined}
        >
          {teamUnits.length > 0 ? (
            renderUnitTable(teamUnits, "No teams match your search.")
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-[var(--muted)]">
                Showing functional units with assigned teams. Create dedicated teams using <strong>Add Team</strong>.
              </p>
              <div className="aegis-grid-cards">
                {orderedActive
                  .filter((u) => !q || u.name.toLowerCase().includes(q))
                  .map((unit, idx) => {
                    const head = data.people.find((p) => p.id === unit.headId);
                    const members = peopleIn(data, descendants(active, unit.id));
                    return (
                      <motion.article
                        key={unit.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.03 }}
                        className="aegis-member-card"
                      >
                        <div className="flex items-center gap-2.5">
                          <Face
                            name={head ? fullName(head) : unit.name}
                            src={head?.avatarDataUrl}
                            mark={head ? "person" : "place"}
                            size={40}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">{unit.name}</p>
                            <p className="truncate text-xs text-[var(--muted)]">
                              {head ? `Lead: ${fullName(head)}` : "No lead"} · {members.length} member{members.length === 1 ? "" : "s"}
                            </p>
                          </div>
                        </div>
                        {head && (
                          <button type="button" className="aegis-msg-btn" onClick={() => openProfile(head.id)}>
                            View Lead
                          </button>
                        )}
                      </motion.article>
                    );
                  })}
              </div>
            </div>
          )}
        </Panel>
      )}

      {view === "collaborators" && (
        <Panel title={`Collaborators (${activePeople.length})`} icon={<Users size={15} />}>
          <div className="aegis-grid-cards">
            {activePeople
              .filter((person) => {
                if (!q) return true;
                const unit = active.find((u) => u.id === person.unitId);
                return `${fullName(person)} ${person.title} ${person.email} ${unit?.name ?? ""}`.toLowerCase().includes(q);
              })
              .map((person, idx) => {
                const unit = active.find((u) => u.id === person.unitId);
                return (
                  <motion.article
                    key={person.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(idx * 0.025, 0.25) }}
                    className="aegis-member-card"
                  >
                    <button
                      type="button"
                      className="flex items-center gap-2.5 text-left"
                      onClick={() => openProfile(person.id)}
                    >
                      <Face name={fullName(person)} src={person.avatarDataUrl} size={42} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{fullName(person)}</p>
                        <p className="truncate text-xs text-[var(--muted)]">{person.title}</p>
                        <p className="truncate text-[0.68rem] text-[var(--primary)]">{unit?.name ?? "Organisation"}</p>
                      </div>
                    </button>
                    <Link href="/app/messages" className="aegis-msg-btn">
                      Message
                    </Link>
                  </motion.article>
                );
              })}
            {activePeople.length === 0 && (
              <p className="text-sm text-[var(--muted)]">No active collaborators in the directory yet.</p>
            )}
          </div>
        </Panel>
      )}

      {manageOpen && canManage && (
        <Modal title="Manage Organizational Structure" wide onClose={() => !busy && setManageOpen(false)}>
          <div className="space-y-5">
            {error && (
              <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]" role="alert">
                {error}
              </p>
            )}
            {savedMsg && (
              <p className="rounded-xl border border-[var(--success)]/35 bg-[var(--success)]/10 px-3 py-2 text-sm text-[var(--success)]" role="status">
                {savedMsg}
              </p>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <form
                className="space-y-3 rounded-2xl border border-[var(--line)] p-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!newName.trim()) {
                    setError("Enter a unit name.");
                    return;
                  }
                  const ok = await runAction(
                    createUnitAction(newName.trim(), newParent || active[0]?.id || "", newKind),
                    `Created ${newKind} "${newName.trim()}".`,
                  );
                  if (ok) setNewName("");
                }}
              >
                <h3 className="font-semibold">Add a new unit</h3>
                <input
                  className="field"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Unit name (e.g. Finance, Ashanti Region, Product Team)"
                  required
                />
                <select className="field" value={newParent} onChange={(e) => setNewParent(e.target.value)} aria-label="Parent unit">
                  {active.map((unit) => <option key={unit.id} value={unit.id}>Under: {unit.name} ({unit.kind})</option>)}
                </select>
                <select className="field" value={newKind} onChange={(e) => setNewKind(e.target.value)} aria-label="Unit type">
                  {ORDER.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                </select>
                <button type="submit" className="btn slim" disabled={busy}>
                  <Plus size={14} /> {busy ? "Saving…" : "Create unit"}
                </button>
              </form>

              <form
                className="space-y-3 rounded-2xl border border-[var(--line)] p-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!renameId || !renameNext.trim()) {
                    setError("Choose a unit and enter the new name.");
                    return;
                  }
                  const ok = await runAction(
                    renameUnitAction(renameId, renameNext.trim()),
                    `Renamed unit to "${renameNext.trim()}".`,
                  );
                  if (ok) setRenameNext("");
                }}
              >
                <h3 className="font-semibold">Rename a unit</h3>
                <select className="field" value={renameId} onChange={(e) => setRenameId(e.target.value)} aria-label="Unit to rename">
                  {active.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.kind})</option>)}
                </select>
                <input
                  className="field"
                  value={renameNext}
                  onChange={(e) => setRenameNext(e.target.value)}
                  placeholder="New unit name"
                  required
                />
                <button type="submit" className="btn ghost slim" disabled={busy}>
                  {busy ? "Saving…" : "Rename unit"}
                </button>
              </form>

              <form
                className="space-y-3 rounded-2xl border border-[var(--line)] p-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!headUnitId) return;
                  await runAction(
                    assignHeadAction(headUnitId, headPersonId),
                    "Unit lead updated.",
                  );
                }}
              >
                <h3 className="font-semibold">Assign or change unit lead</h3>
                <select className="field" value={headUnitId} onChange={(e) => setHeadUnitId(e.target.value)} aria-label="Unit">
                  {active.map((unit) => <option key={unit.id} value={unit.id}>{unit.kind} · {unit.name}</option>)}
                </select>
                <select className="field" value={headPersonId} onChange={(e) => setHeadPersonId(e.target.value)} aria-label="New lead">
                  <option value="">Vacant</option>
                  {activePeople.map((person) => <option key={person.id} value={person.id}>{fullName(person)} · {person.title}</option>)}
                </select>
                <button type="submit" className="btn slim" disabled={busy}>
                  {busy ? "Saving…" : "Update lead"}
                </button>
              </form>

              <form
                className="space-y-3 rounded-2xl border border-[var(--line)] p-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!mergeSource || !mergeTarget || mergeSource === mergeTarget) {
                    setError("Choose two different units to merge.");
                    return;
                  }
                  await runAction(
                    mergeUnitsAction(mergeSource, mergeTarget),
                    "Units merged and employees moved.",
                  );
                }}
              >
                <h3 className="font-semibold">Merge two units</h3>
                <select className="field" value={mergeSource} onChange={(e) => setMergeSource(e.target.value)} aria-label="Merge from">
                  {active.map((unit) => <option key={unit.id} value={unit.id}>From: {unit.name}</option>)}
                </select>
                <select className="field" value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)} aria-label="Merge into">
                  {active.map((unit) => <option key={unit.id} value={unit.id}>Into: {unit.name}</option>)}
                </select>
                <button type="submit" className="btn ghost slim" disabled={busy}>
                  {busy ? "Merging…" : "Merge and move people"}
                </button>
              </form>
            </div>

            <div className="border-t border-[var(--line)] pt-4">
              <h3 className="mb-2 text-sm font-semibold">Delete Units (Single or Multi-Select)</h3>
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
                        if (!valid.length || !(await confirmDialog(`Delete ${valid.length} unit(s)? Employees inside will move to each unit's parent.`))) return;
                        setDeletingUnits(true);
                        await runAction(deleteEntriesAction("unit", valid), `Deleted ${valid.length} unit(s).`);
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
                              if (!(await confirmDialog(`Delete "${unit.name}"?`))) return;
                              await runAction(deleteEntryAction("unit", unit.id), `Deleted "${unit.name}".`);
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
          </div>
        </Modal>
      )}
    </div>
  );
}

function TreeBranch({
  unit,
  units,
  people,
  ceoFallback,
  depth = 0,
  onOpen,
}: {
  unit: OrgUnit;
  units: OrgUnit[];
  people: Snapshot["people"];
  ceoFallback?: Snapshot["people"][number];
  depth?: number;
  onOpen: (id: string) => void;
}) {
  const isRoot = depth === 0;
  const kids = sortUnitsExecutiveFirst(
    units.filter((item) => item.parentId === unit.id),
    people,
  );
  const directHead = people.find((person) => person.id === unit.headId && person.status !== "separated");
  // On the root Executive node, always surface the CEO first if no head is explicitly assigned
  const head = directHead ?? (isRoot ? ceoFallback : undefined);
  const subIds = descendants(units, unit.id);
  const staffCount = people.filter((p) => p.status !== "separated" && subIds.has(p.unitId)).length;
  const tierClass = isRoot ? "is-root" : depth === 1 ? "is-tier-1" : "is-tier-2";

  return (
    <div className={kids.length ? "tree-branch has-kids" : "tree-branch"}>
      <button
        type="button"
        className={`tree-card ${tierClass}`}
        onClick={() => head && onOpen(head.id)}
      >
        <div className="tree-card-meta">
          <span className="tree-kind-tag">{isRoot ? "Executive Lead" : unit.kind}</span>
          <span className="tree-count-tag">{staffCount} staff</span>
        </div>
        <div className="tree-avatar-wrap">
          <Face
            name={head ? fullName(head) : unit.name}
            src={head?.avatarDataUrl}
            mark={head ? "person" : "place"}
            size={isRoot ? 52 : 44}
          />
        </div>
        <b className="tree-role-title">{head?.title ?? unit.kind}</b>
        <span className="tree-person-name">{head ? fullName(head) : "Vacant Position"}</span>
        <small className="tree-unit-label">{unit.name}</small>
      </button>
      {kids.length > 0 && (
        <div className="tree-kids">
          {kids.map((child) => (
            <TreeBranch
              key={child.id}
              unit={child}
              units={units}
              people={people}
              depth={depth + 1}
              onOpen={onOpen}
            />
          ))}
        </div>
      )}
    </div>
  );
}
