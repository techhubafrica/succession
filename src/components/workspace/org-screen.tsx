"use client";

import { useMemo, useState } from "react";
import { ChevronRight, Search, Trash2 } from "lucide-react";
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
  const [layout, setLayout] = useState<"tree" | "list" | "grid" | "network" | "edit">("tree");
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
  const leaders = active.filter((unit) => unit.headId).slice(0, 8);
  const centre = data.people.find((person) => person.id === (roots[0]?.headId)) ?? data.people[0];

  return (
    <div className="console-page studio-page">
      <PageHead
        title="Organisation Structure"
        subtitle="Explore different layout designs for your team structure"
        actions={(
          <>
            <ExportMenu getData={unitsDataset} />
            {can(user.role, "org.manage") && <button type="button" className="btn" onClick={() => { setLayout("edit"); setTab("tools"); }}>{tx("+ Add Unit")}</button>}
          </>
        )}
      />
      <div className="layout-switch" role="tablist" aria-label="Structure layout">
        {(["tree", "list", "grid", "network", "edit"] as const).map((item) => (
          <button key={item} type="button" className={layout === item ? "on" : ""} onClick={() => setLayout(item)}>{tx(item === "edit" ? "Manage" : `${item[0].toUpperCase()}${item.slice(1)} view`)}</button>
        ))}
      </div>
      {layout === "tree" && (
        <Panel>
          <div className="tree-scroll">
            {roots.map((unit) => <TreeBranch key={unit.id} unit={unit} units={active} people={data.people} />)}
          </div>
        </Panel>
      )}
      {layout === "list" && (
        <Panel>
          <table className="data-table">
            <thead><tr><th>Name</th><th>Role</th><th>Department</th><th>Status</th></tr></thead>
            <tbody>
              {active.map((unit) => {
                const head = data.people.find((person) => person.id === unit.headId);
                return (
                  <tr key={unit.id}>
                    <td><span className="inline-flex items-center gap-2">{head && <Face name={fullName(head)} size={28} />}{head ? fullName(head) : unit.name}</span></td>
                    <td>{head?.title ?? unit.kind}</td>
                    <td>{unit.name}</td>
                    <td><span className="pill ok">Active</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
      {layout === "grid" && (
        <div className="leader-grid">
          {active.slice(0, 12).map((unit) => {
            const head = data.people.find((person) => person.id === unit.headId);
            return (
              <button key={unit.id} type="button" className="leader-card" onClick={() => head && openProfile(head.id)}>
                <Face name={head ? fullName(head) : unit.name} src={head?.avatarDataUrl} mark={head ? "person" : "place"} size={72} />
                <p>{head ? fullName(head) : "Vacant"}</p>
                <span>{head?.title ?? unit.kind}</span>
                <small>{unit.name}</small>
              </button>
            );
          })}
          {can(user.role, "org.manage") && <button type="button" className="leader-card" onClick={() => setLayout("edit")}>+ Add New Unit</button>}
        </div>
      )}
      {layout === "network" && centre && (
        <Panel title="Network View">
          <div className="net-map">
            <div className="net-node net-center">
              <Face name={fullName(centre)} size={64} />
              <b>{fullName(centre)}</b>
            </div>
            {leaders.slice(0, 6).map((unit, index) => {
              const head = data.people.find((person) => person.id === unit.headId);
              const angle = (Math.PI * 2 * index) / Math.max(1, Math.min(6, leaders.length)) - Math.PI / 2;
              const left = 50 + Math.cos(angle) * 34;
              const top = 50 + Math.sin(angle) * 34;
              return (
                <div key={unit.id} className="net-node" style={{ left: `${left}%`, top: `${top}%` }}>
                  <Face name={head ? fullName(head) : unit.name} mark={head ? "person" : "place"} size={36} />
                  <b>{unit.name}</b>
                </div>
              );
            })}
          </div>
        </Panel>
      )}
      {layout === "edit" && (
      <div className="space-y-5">
      <div className="room-hero">
        <p className="kicker">{copy("app.org")}</p>
        <h1 className="display text-4xl">{copy("ui.orgLead")}</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">The same path the performance desk uses: pick a level, then step into the unit. Leads update on every home page as soon as they change.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {[...counts.entries()].map(([kind, count]) => (
            <button key={kind} type="button" className="chip cursor-pointer text-xs" onClick={() => setTab(kind)}>
              {`${count} ${count === 1 ? kind : `${kind}s`}`}
            </button>
          ))}
          <span className="chip text-xs">{data.people.length} people</span>
        </div>
      </div>

      <div className="tab-row" role="tablist" aria-label="Organisation">
        {tabs.map((item) => (
          <button key={item} type="button" role="tab" aria-selected={tab === item} className={tab === item ? "tab on" : "tab"} onClick={() => setTab(item)}>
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
                <span className="avatar">{person.firstName.slice(0, 1)}{person.lastName.slice(0, 1)}</span>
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
      {tab === "tools" && can(user.role, "org.manage") && (
        <form className="glass grid gap-3 p-4 md:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const intent = String(form.get("intent"));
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

function TreeBranch({ unit, units, people }: { unit: OrgUnit; units: OrgUnit[]; people: Snapshot["people"] }) {
  const kids = units.filter((item) => item.parentId === unit.id);
  const head = people.find((person) => person.id === unit.headId);
  return (
    <div className={kids.length ? "tree-branch has-kids" : "tree-branch"}>
      <div className="tree-card">
        <Face name={head ? fullName(head) : unit.name} mark={head ? "person" : "place"} size={36} />
        <b>{head?.title ?? unit.kind}</b>
        <span>{head ? fullName(head) : "Vacant"}</span>
        <small>{unit.name}</small>
      </div>
      {kids.length > 0 && (
        <div className="tree-kids">
          {kids.map((child) => <TreeBranch key={child.id} unit={child} units={units} people={people} />)}
        </div>
      )}
    </div>
  );
}
