"use client";

import { useState } from "react";
import { Download, MoreHorizontal, UserMinus } from "lucide-react";
import { Face, Modal, PageHead, StatTiles } from "@/components/workspace/console";
import { ImportPanel } from "@/components/workspace/import-panel";
import { useProfile } from "@/components/workspace/person-sheet";
import { deleteEntriesAction, importPeopleAction, separatePersonAction } from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { can } from "@/lib/permissions";
import { fullName, peopleInScope } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";
import type { Person, Role } from "@/lib/types";

export function PeopleScreen() {
  const { data, setData, user, copy } = useWorkspace();
  const people = peopleInScope(data, user);
  const mayImport = can(user.role, "people.import") || can(user.role, "people.edit");
  const mayRemove = can(user.role, "people.remove");
  const [showFormer, setShowFormer] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [unitId, setUnitId] = useState("all");
  const [status, setStatus] = useState("all");
  const openProfile = useProfile();
  const [composer, setComposer] = useState<"add" | "import" | null>(null);
  const [page, setPage] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const needle = query.trim().toLowerCase();
  const matches = (person: Person) => {
    if (unitId !== "all" && person.unitId !== unitId) return false;
    if (status !== "all" && person.status !== status) return false;
    if (!needle) return true;
    const unit = data.units.find((item) => item.id === person.unitId)?.name ?? "";
    return [person.firstName, person.lastName, person.title, person.email, person.staffId, unit, ...person.skills].join(" ").toLowerCase().includes(needle);
  };
  const active = people.filter((person) => person.status !== "separated" && matches(person));
  const former = people.filter((person) => person.status === "separated" && matches(person));

  function exportDirectory() {
    const lines = ["staffId,firstName,lastName,email,title,unit,role,status"];
    for (const person of people) {
      const unit = data.units.find((item) => item.id === person.unitId)?.name ?? person.unitId;
      lines.push([person.staffId, person.firstName, person.lastName, person.email, person.title, unit, person.role, person.status].map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","));
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "aegis-directory.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function remove(person: Person) {
    const confirmed = window.confirm(`${copy("ui.remove")}: ${fullName(person)}?`);
    if (!confirmed) return;
    const result = await separatePersonAction(person.id);
    if (!result.ok || !result.snapshot) setError(result.error ?? "Could not remove that person.");
    else {
      setError("");
      setData(result.snapshot);
    }
  }

  const roster = showFormer ? [...active, ...former] : active;
  const pageSize = 8;
  const pages = Math.max(1, Math.ceil(roster.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const slice = roster.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const onLeave = people.filter((person) => person.status === "leave" || data.requests.some((request) => request.personId === person.id && ["approved", "in_progress"].includes(request.status))).length;
  const removableSlice = slice.filter((person) => mayRemove && person.id !== user.personId && person.status !== "separated");
  const validSelected = selectedIds.filter((id) => roster.some((p) => p.id === id && p.id !== user.personId && p.status !== "separated"));

  async function removeMany() {
    if (!validSelected.length) return;
    if (!window.confirm(`Remove ${validSelected.length} selected employee${validSelected.length === 1 ? "" : "s"} from the institution?`)) return;
    setDeleting(true);
    const result = await deleteEntriesAction("person", validSelected);
    setDeleting(false);
    if (!result.ok || !result.snapshot) setError(result.error ?? "Could not remove selected employees.");
    else {
      setError("");
      setData(result.snapshot);
      setSelectedIds([]);
    }
  }

  return (
    <div className="console-page">
      <PageHead
        title="Employees"
        subtitle="Profiles, employment history, qualifications, and current position."
        actions={(
          <>
            {former.length > 0 && <button type="button" className={showFormer ? "btn slim" : "btn ghost slim"} onClick={() => setShowFormer((value) => !value)}>{copy("ui.showFormer")}</button>}
            <button type="button" className="btn ghost" onClick={exportDirectory}><Download size={15} /> Export</button>
            {mayImport && <button type="button" className="btn ghost" onClick={() => setComposer("import")}>Import</button>}
            {mayImport && <button type="button" className="btn" onClick={() => setComposer("add")}>+ Add Employee</button>}
          </>
        )}
      />
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      <StatTiles items={[
        { label: "Total", value: String(people.filter((person) => person.status !== "separated").length), tone: "blue" },
        { label: "Active", value: String(people.filter((person) => person.status === "active").length), tone: "green" },
        { label: "On Leave", value: String(onLeave), tone: "amber" },
        { label: "On Probation", value: String(people.filter((person) => person.status === "probation").length), tone: "green" },
      ]} />
      <div className="filter-row">
        <select className="field max-w-xs" aria-label="Department" value={unitId} onChange={(event) => { setUnitId(event.target.value); setPage(0); }}>
          <option value="all">All Departments</option>
          {data.units.filter((unit) => !unit.archived).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
        </select>
        <select className="field max-w-[10rem]" aria-label="Employment status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(0); }}>
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="probation">Probation</option>
          <option value="leave">Leave</option>
          <option value="separated">Separated</option>
        </select>
        <input className="field max-w-md" placeholder="Search employees..." aria-label="Search employees" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} />
      </div>
      {mayRemove && (
        <BulkActionBar
          selectedCount={validSelected.length}
          totalCount={removableSlice.length}
          allSelected={removableSlice.length > 0 && removableSlice.every((p) => validSelected.includes(p.id))}
          onToggleAll={() => {
            const ids = removableSlice.map((p) => p.id);
            const allOn = ids.every((id) => validSelected.includes(id));
            setSelectedIds(allOn ? validSelected.filter((id) => !ids.includes(id)) : [...new Set([...validSelected, ...ids])]);
          }}
          onClear={() => setSelectedIds([])}
          onDelete={() => void removeMany()}
          deleting={deleting}
          deleteLabel="Remove selected"
        />
      )}
      <section className="panel overflow-auto">
        <table className="data-table">
          <thead><tr>{mayRemove && <th style={{ width: 36 }} aria-label="Select" />}<th>Photo</th><th>Name</th><th>Employee No.</th><th>Department</th><th>Position</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {slice.map((person) => {
              const unit = data.units.find((item) => item.id === person.unitId);
              const tone = person.status === "active" ? "ok" : person.status === "leave" ? "wait" : person.status === "separated" ? "bad" : "wait";
              const canPick = mayRemove && person.id !== user.personId && person.status !== "separated";
              return (
                <tr key={person.id}>
                  {mayRemove && (
                    <td>
                      {canPick && (
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded accent-[var(--primary)]"
                          checked={validSelected.includes(person.id)}
                          onChange={() => setSelectedIds((prev) => prev.includes(person.id) ? prev.filter((id) => id !== person.id) : [...prev, person.id])}
                          aria-label={`Select ${fullName(person)}`}
                        />
                      )}
                    </td>
                  )}
                  <td><Face name={fullName(person)} src={person.avatarDataUrl} size={32} /></td>
                  <td><button type="button" className="text-link" onClick={() => openProfile(person.id)}>{fullName(person)}</button></td>
                  <td>{person.staffId}</td>
                  <td>{unit?.name ?? "—"}</td>
                  <td>{person.title}</td>
                  <td><span className={`pill ${tone}`}>{person.status === "leave" ? "On Leave" : person.status === "probation" ? "On Probation" : person.status[0].toUpperCase() + person.status.slice(1)}</span></td>
                  <td>
                    <details className="row-menu">
                      <summary aria-label={`Actions for ${fullName(person)}`}><MoreHorizontal size={16} /></summary>
                      <div>
                        <button type="button" onClick={() => openProfile(person.id)}>Profile</button>
                        {mayRemove && person.id !== user.personId && person.status !== "separated" && (
                          <button type="button" onClick={() => remove(person)}><UserMinus size={14} /> {copy("ui.remove")}</button>
                        )}
                      </div>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-3 flex items-center justify-between text-sm text-[var(--muted)]">
          <span>Showing {roster.length === 0 ? 0 : safePage * pageSize + 1} to {Math.min(roster.length, safePage * pageSize + pageSize)} of {roster.length} entries</span>
          <span className="flex gap-2">
            <button type="button" className="btn ghost slim" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Previous</button>
            <button type="button" className="btn ghost slim" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}>Next</button>
          </span>
        </div>
      </section>
      {composer === "add" && <AddEmployee onClose={() => setComposer(null)} onError={setError} />}
      {composer === "import" && (
        <Modal title="Import employees" onClose={() => setComposer(null)}>
          <ImportPanel />
        </Modal>
      )}
    </div>
  );
}

function AddEmployee({ onClose, onError }: { onClose: () => void; onError: (message: string) => void }) {
  const { data, setData } = useWorkspace();
  const [pending, setPending] = useState(false);
  const managers = data.people.filter((person) => person.status !== "separated");
  return (
    <Modal title="Add an employee" onClose={onClose}>
      <form className="grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setPending(true);
        const result = await importPeopleAction([{
          staffId: String(form.get("staffId")),
          firstName: String(form.get("firstName")),
          lastName: String(form.get("lastName")),
          email: String(form.get("email")),
          title: String(form.get("title")),
          unitId: String(form.get("unitId")),
          role: String(form.get("role")) as Role,
          supervisorId: String(form.get("supervisorId") || "") || undefined,
        }], { invite: form.get("invite") === "on" });
        setPending(false);
        if (!result.ok || !result.snapshot) {
          onError(result.error ?? "Could not add that employee.");
          return;
        }
        setData(result.snapshot);
        onError(result.imported ? "" : result.error ?? "That person is already on the directory.");
        if (result.imported) onClose();
      }}>
        <label className="field-label">Employee number<input className="field" name="staffId" required minLength={2} placeholder="MB-1500" /></label>
        <label className="field-label">Work email<input className="field" name="email" type="email" required placeholder="name@meridian.bank" /></label>
        <label className="field-label">First name<input className="field" name="firstName" required /></label>
        <label className="field-label">Last name<input className="field" name="lastName" required /></label>
        <label className="field-label">Position<input className="field" name="title" required minLength={2} placeholder="Teller" /></label>
        <label className="field-label">Department
          <select className="field" name="unitId" required>{data.units.filter((unit) => !unit.archived).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select>
        </label>
        <label className="field-label">Workspace role
          <select className="field" name="role" defaultValue="employee">
            <option value="employee">Employee</option>
            <option value="supervisor">Supervisor</option>
            <option value="branch_manager">Branch manager</option>
            <option value="regional_director">Regional director</option>
            <option value="hr">HR</option>
          </select>
        </label>
        <label className="field-label">Reports to
          <select className="field" name="supervisorId" defaultValue="">
            <option value="">No supervisor yet</option>
            {managers.map((person) => <option key={person.id} value={person.id}>{fullName(person)} · {person.title}</option>)}
          </select>
        </label>
        <label className="inline-flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="invite" defaultChecked /> Prepare a registration link</label>
        <button className="btn w-fit" disabled={pending}>{pending ? "Saving…" : "Add employee"}</button>
      </form>
    </Modal>
  );
}
