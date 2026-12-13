"use client";

import { Check, Copy, X } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Face } from "@/components/workspace/console";
import { TransferForm } from "@/components/workspace/suite-screens";
import { fullName } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";

const ProfileContext = createContext<(id: string) => void>(() => {});

export function useProfile() {
  return useContext(ProfileContext);
}

export function ProfileHost({ children }: { children: ReactNode }) {
  const [personId, setPersonId] = useState("");
  return (
    <ProfileContext.Provider value={setPersonId}>
      {children}
      {personId && <PersonSheet personId={personId} onClose={() => setPersonId("")} />}
    </ProfileContext.Provider>
  );
}

export function PersonSheet({ personId, onClose }: { personId: string; onClose: () => void }) {
  const { data, pack } = useWorkspace();
  const open = useProfile();
  const [mounted, setMounted] = useState(false);
  const [copiedPortal, setCopiedPortal] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const person = data.people.find((item) => item.id === personId);
  if (!person || !mounted) return null;
  const unit = data.units.find((item) => item.id === person.unitId);
  const supervisor = data.people.find((item) => item.id === person.supervisorId);
  const reports = data.people.filter((item) => item.supervisorId === person.id && item.status !== "separated");
  const account = data.users.find((u) => u.personId === person.id || u.email.toLowerCase() === person.email.toLowerCase());
  const tone = person.status === "active" ? "ok" : person.status === "separated" ? "bad" : "wait";
  return createPortal(
    <div className="sheet-scrim" onClick={onClose}>
      <article className="profile-sheet" onClick={(event) => event.stopPropagation()}>
        <div className="profile-banner">
          <Face name={fullName(person)} src={person.avatarDataUrl} size={84} />
          <div>
            <p className="kicker">{person.staffId}</p>
            <h2>{fullName(person)}</h2>
            <p>{person.title} · {unit?.name ?? "No department"}</p>
          </div>
          <button type="button" className="icon-btn grid" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>
        <span className={`pill ${tone}`}>{person.status}</span>
        <dl className="profile-facts">
          <div><dt>Email</dt><dd>{person.email}</dd></div>
          <div><dt>Phone</dt><dd>{person.phone ?? "Not recorded"}</dd></div>
          <div><dt>Department</dt><dd>{unit?.name ?? "—"}</dd></div>
          <div><dt>Position</dt><dd>{person.title}</dd></div>
          <div><dt>Reports to</dt><dd>{supervisor ? <button type="button" className="text-link" onClick={() => open(supervisor.id)}>{fullName(supervisor)}</button> : "No supervisor"}</dd></div>
          <div><dt>Role</dt><dd>{pack.roleTitles[person.role] ?? person.role}</dd></div>
          <div><dt>Joined</dt><dd>{person.hiredOn}</dd></div>
          <div><dt>Potential</dt><dd>{person.leadershipPotential ?? (person.potential === 3 ? "High" : person.potential === 2 ? "Medium" : "Developing")}</dd></div>
          {account?.portalCode && (
            <div className="col-span-2">
              <dt>Personal sign-in URL</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <a href={`/portal/${account.portalCode}`} target="_blank" rel="noreferrer" className="font-semibold text-[var(--primary)] hover:underline">
                  /portal/{account.portalCode}
                </a>
                <button
                  type="button"
                  className="btn ghost slim"
                  onClick={async () => {
                    await navigator.clipboard.writeText(`${window.location.origin}/portal/${account.portalCode}`);
                    setCopiedPortal(true);
                    window.setTimeout(() => setCopiedPortal(false), 1800);
                  }}
                >
                  {copiedPortal ? <Check size={12} /> : <Copy size={12} />}
                  {copiedPortal ? "Copied" : "Copy"}
                </button>
              </dd>
            </div>
          )}
        </dl>
        <h3>Direct reports</h3>
        {reports.length === 0 && <p className="muted">Nobody reports to {person.firstName}.</p>}
        <div className="report-row">
          {reports.map((item) => (
            <button key={item.id} type="button" onClick={() => open(item.id)}>
              <Face name={fullName(item)} src={item.avatarDataUrl} size={36} />
              <span>{fullName(item)}</span>
            </button>
          ))}
        </div>
        <h3>Employment history</h3>
        <ul>
          {(person.history ?? [{ title: person.title, unit: unit?.name ?? "", from: person.hiredOn }]).map((stint) => (
            <li key={stint.title + stint.from}>{stint.title} · {stint.unit} · {stint.from}{stint.to ? ` – ${stint.to}` : " – present"}</li>
          ))}
        </ul>
        <h3>Qualifications</h3>
        <ul>
          {person.credentials.map((item) => <li key={item.key}>{item.label} · {item.status}{item.expiresOn ? ` · ${item.expiresOn}` : ""}</li>)}
          {person.credentials.length === 0 && <li className="muted">None recorded.</li>}
        </ul>
        <h3>Education</h3>
        <ul>
          {(person.education ?? []).map((item) => <li key={item.qualification}>{item.qualification} · {item.institution} · {item.year}</li>)}
          {(person.education ?? []).length === 0 && <li className="muted">None recorded.</li>}
        </ul>
        <h3>Skills</h3>
        <p className="muted">{person.skills.join(", ") || "None recorded."}</p>
        <TransferForm personId={person.id} />
      </article>
    </div>,
    document.body,
  );
}
