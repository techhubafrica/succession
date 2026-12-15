"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Mail, Send } from "lucide-react";
import { deleteEntriesAction, deleteEntryAction, inviteDirectoryAction } from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { Face, LineTabs, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { can } from "@/lib/permissions";
import { fullName, managedUnitIds, matchesInviteAudience, peopleInScope } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";
import type { OrgUnit, Person, Role } from "@/lib/types";

const AUDIENCES: { id: "workforce" | Role; label: string }[] = [
  { id: "workforce", label: "ui.workforce" },
  { id: "regional_director", label: "ui.regionalDirectors" },
  { id: "branch_manager", label: "ui.branchManagers" },
  { id: "supervisor", label: "ui.supervisors" },
  { id: "employee", label: "ui.allEmployees" },
  { id: "hr", label: "ui.duty.hr" },
];

function treeIds(units: OrgUnit[], rootId: string) {
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const unit of units) {
      if (unit.parentId && ids.has(unit.parentId) && !ids.has(unit.id)) {
        ids.add(unit.id);
        grew = true;
      }
    }
  }
  return ids;
}

function stateOf(person: Person, users: { email: string; personId?: string; blocked?: boolean }[], invites: { email: string; status: string; sentAt?: string }[]) {
  const account = users.find((user) => user.personId === person.id || user.email.toLowerCase() === person.email.toLowerCase());
  if (account && !account.blocked && person.status !== "separated") return "registered" as const;
  const invite = invites.find((item) => item.email.toLowerCase() === person.email.toLowerCase() && item.status === "pending");
  if (invite?.sentAt) return "sent" as const;
  if (invite) return "waiting" as const;
  return "missing" as const;
}

export function InvitesScreen() {
  const { data, setData, user, copy, orgName } = useWorkspace();
  const allowed = can(user.role, "invites.manage") || can(user.role, "people.edit");
  const invites = data.invites ?? [];
  const managed = managedUnitIds(data, user);
  const scope = peopleInScope(data, user).filter((person) => person.status !== "separated");
  const units = data.units.filter((unit) => !unit.archived && ["organisation", "country", "region", "branch", "department"].includes(unit.kind) && (!managed || managed.has(unit.id)));
  const [unitId, setUnitId] = useState("");
  const [audience, setAudience] = useState<(typeof AUDIENCES)[number]["id"]>("workforce");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
  const [pending, setPending] = useState(false);
  const [tab, setTab] = useState("directory");
  const [selectedInvites, setSelectedInvites] = useState<string[]>([]);
  const [deletingInvites, setDeletingInvites] = useState(false);

  const selectedIds = useMemo(() => (unitId ? treeIds(data.units, unitId) : null), [data.units, unitId]);
  const pool = scope.filter((person) => {
    if (selectedIds && !selectedIds.has(person.unitId)) return false;
    return matchesInviteAudience(person, audience);
  });
  const counts = {
    registered: pool.filter((person) => stateOf(person, data.users, invites) === "registered").length,
    waiting: pool.filter((person) => ["waiting", "sent"].includes(stateOf(person, data.users, invites))).length,
    missing: pool.filter((person) => stateOf(person, data.users, invites) === "missing").length,
  };

  function linkFor(token: string) {
    if (typeof window === "undefined") return `/join/${token}`;
    return `${window.location.origin}/join/${token}`;
  }

  async function send() {
    setPending(true);
    setError("");
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const result = await inviteDirectoryAction({ unitId: unitId || undefined, audience, origin });
    setPending(false);
    if (!result.ok || !result.snapshot) setError(result.error ?? "Could not prepare the invitations.");
    else {
      setData(result.snapshot);
      const emailedCount = "emailed" in result && typeof result.emailed === "number" ? result.emailed : 0;
      setNote(
        emailedCount > 0
          ? `${result.prepared ?? 0} ${copy("ui.preparedN")} (${emailedCount} emailed automatically)`
          : `${result.prepared ?? 0} ${copy("ui.preparedN")}`,
      );
    }
  }

  if (!allowed) {
    return (
      <div className="console-page">
        <PageHead title={copy("ui.access")} subtitle={copy("ui.accessLead")} />
      </div>
    );
  }

  const visibleInvites = invites.filter((invite) => {
    if (invite.unitId && selectedIds && !selectedIds.has(invite.unitId)) return false;
    if (managed && invite.unitId && !managed.has(invite.unitId)) return false;
    return true;
  });

  return (
    <div className="console-page">
      <PageHead
        icon={<Mail size={22} />}
        title={copy("ui.invitesTitle")}
        subtitle={copy("ui.invitesLead")}
        actions={(
          <>
            <ExportMenu
              getData={() =>
                tab === "links"
                  ? {
                      filename: `${orgName}-invitations`,
                      sheetName: "Prepared Invitations",
                      headers: ["Email", "Role", "Status", "Created At", "Invite Link"],
                      rows: visibleInvites.map((inv) => [inv.email, inv.role, inv.status, inv.createdAt, linkFor(inv.token)]),
                    }
                  : {
                      filename: `${orgName}-directory-invites`,
                      sheetName: "Directory Status",
                      headers: ["Name", "Email", "Role", "Unit", "Registration Status"],
                      rows: pool.map((p) => [
                        fullName(p),
                        p.email,
                        p.role,
                        data.units.find((u) => u.id === p.unitId)?.name ?? "",
                        stateOf(p, data.users, invites),
                      ]),
                    }
              }
            />
            <button className="btn" type="button" disabled={pending} onClick={() => void send()}><Send size={14} /> {pending ? "…" : copy("ui.prepareInvites")}</button>
          </>
        )}
      />
      <StatTiles items={[
        { label: copy("ui.registered"), value: String(counts.registered), tone: "green" },
        { label: copy("ui.waiting"), value: String(counts.waiting), tone: "amber" },
        { label: copy("ui.notInvited"), value: String(counts.missing), tone: "blue" },
        { label: copy("ui.audience"), value: String(pool.length), tone: "blue" },
      ]} />
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "directory", label: "Directory" }, { id: "links", label: `Prepared (${visibleInvites.length})` }]} />
      {tab === "directory" && (
      <Panel>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="md:col-span-2">
          <h2 className="font-semibold">{copy("ui.prepareInvites")}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{copy("ui.fromDirectory")}</p>
        </div>
        <label className="field-label">{copy("ui.scope") || "Scope"}
          <select className="field" value={unitId} onChange={(event) => setUnitId(event.target.value)}>
            <option value="">{managed ? copy("ui.inYourArea") : copy("ui.wholeInstitution")}</option>
            {units.map((unit) => <option key={unit.id} value={unit.id}>{copy(`ui.kind.${unit.kind}`) === `ui.kind.${unit.kind}` ? unit.kind : copy(`ui.kind.${unit.kind}`)} · {unit.name}</option>)}
          </select>
        </label>
        <label className="field-label">{copy("ui.audience")}
          <select className="field" value={audience} onChange={(event) => setAudience(event.target.value as typeof audience)}>
            {AUDIENCES.map((item) => <option key={item.id} value={item.id}>{copy(item.label)}</option>)}
          </select>
        </label>
        <p className="text-sm text-[var(--muted)] md:col-span-2">{pool.length} · {pool.filter((person) => stateOf(person, data.users, invites) !== "registered").length}</p>
        {error && <p className="text-sm text-[var(--danger)] md:col-span-2">{error}</p>}
        {note && <p className="text-sm text-[var(--success)] md:col-span-2">{note}</p>}
      </div>
      </Panel>
      )}
      {tab === "directory" && (
      <Panel title="People in this audience">
        {pool.map((person) => {
          const status = stateOf(person, data.users, invites);
          const invite = invites.find((item) => item.email.toLowerCase() === person.email.toLowerCase());
          const href = invite ? linkFor(invite.token) : "";
          const unit = data.units.find((item) => item.id === person.unitId);
          const label = status === "registered" ? copy("ui.registered") : status === "sent" ? copy("ui.linkSent") : status === "waiting" ? copy("ui.waiting") : copy("ui.notInvited");
          return (
            <article key={person.id} className="approval-card">
              <Face name={fullName(person)} src={person.avatarDataUrl} size={40} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{fullName(person)}</p>
                <p className="mt-1 break-all text-sm text-[var(--muted)]">{person.email} · {person.role.replaceAll("_", " ")} · {unit?.name}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip text-xs" style={{ background: status === "registered" ? "var(--mint)" : undefined }}>{label}</span>
                {invite && invite.status === "pending" && (
                  <>
                    <button type="button" className="btn ghost slim" onClick={async () => { await navigator.clipboard.writeText(href); setCopied(person.id); }}>
                      {copied === person.id ? <Check size={14} /> : <Copy size={14} />} {copy("ui.copyLink")}
                    </button>
                    <a className="btn slim" href={`mailto:${person.email}?subject=${encodeURIComponent(`Join ${data.tenant.name}`)}&body=${encodeURIComponent(href)}`}>
                      <Mail size={14} /> {copy("ui.emailLink")}
                    </a>
                  </>
                )}
              </div>
            </article>
          );
        })}
        {pool.length === 0 && <p className="text-sm text-[var(--muted)]">Nobody in this audience.</p>}
      </Panel>
      )}
      {tab === "links" && (
        <Panel title={copy("app.invites")}>
          <BulkActionBar
            selectedCount={selectedInvites.filter((id) => visibleInvites.some((i) => i.id === id)).length}
            totalCount={visibleInvites.length}
            allSelected={visibleInvites.length > 0 && selectedInvites.filter((id) => visibleInvites.some((i) => i.id === id)).length === visibleInvites.length}
            onToggleAll={() => {
              const ids = visibleInvites.map((i) => i.id);
              setSelectedInvites(selectedInvites.length === ids.length ? [] : ids);
            }}
            onClear={() => setSelectedInvites([])}
            deleting={deletingInvites}
            onDelete={async () => {
              const valid = selectedInvites.filter((id) => visibleInvites.some((i) => i.id === id));
              if (!valid.length || !window.confirm(`Delete ${valid.length} invitation(s)?`)) return;
              setDeletingInvites(true);
              const result = await deleteEntriesAction("invite", valid);
              setDeletingInvites(false);
              if (result.ok && result.snapshot) { setData(result.snapshot); setSelectedInvites([]); }
            }}
          />
          {visibleInvites.map((invite) => (
            <article key={invite.id} className="approval-card">
              <input
                type="checkbox"
                className="h-4 w-4 rounded accent-[var(--primary)]"
                checked={selectedInvites.includes(invite.id)}
                onChange={() => setSelectedInvites((prev) => prev.includes(invite.id) ? prev.filter((id) => id !== invite.id) : [...prev, invite.id])}
                aria-label={`Select invite for ${invite.email}`}
              />
              <div>
                <p className="font-semibold">{invite.email}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">{invite.role.replaceAll("_", " ")} · {invite.status}</p>
              </div>
              <button type="button" className="btn ghost slim ml-auto" onClick={async () => {
                const result = await deleteEntryAction("invite", invite.id);
                if (result.ok && result.snapshot) setData(result.snapshot);
              }}>{copy("ui.delete")}</button>
            </article>
          ))}
          {visibleInvites.length === 0 && <p className="text-sm text-[var(--muted)]">No invitations prepared for this scope yet.</p>}
        </Panel>
      )}
    </div>
  );
}
