"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  addCompetencyAction,
  addDevelopmentFeedbackAction,
  addFamilyAction,
  addGradeAction,
  decideAssessmentAction,
  enrolTrainingAction,
  markAttendanceAction,
  rankSuccessorAction,
  saveAssessmentAction,
  saveCourseAction,
  saveCycleAction,
  saveNoticePrefAction,
  saveOrgMediaAction,
  saveOrgSettingsAction,
  savePathAction,
  savePositionAction,
  setHatsAction,
  setReadinessAction,
  transferPersonAction,
} from "@/lib/suite-actions";
import { can, permissionsFor } from "@/lib/permissions";
import { fullName, peopleInScope } from "@/lib/scope";
import { rolesInScope } from "@/lib/cascade";
import { HAT_LABEL, canApprovePlan, canEditSuite, canReviewPlan, competencyGaps, defaultNoticePref, hatsFor, successionConflicts } from "@/lib/suite";
import { successionHealth } from "@/lib/succession-engine";
import { motion } from "framer-motion";
import { Bars, Donut, Face, HBars, LineTabs, Modal, ORG_COVER, ORG_MARK, PageHead, Panel, ProgressBar, SparkRing, StatTiles } from "@/components/workspace/console";
import { useWorkspace } from "@/components/workspace/state";
import type { OrgHat, OrgSettings, Snapshot } from "@/lib/types";

const BAND: Record<string, string> = {
  ready_now: "Ready now",
  ready_1_2: "Ready in 1–2 years",
  ready_3_5: "Ready in 3–5 years",
  not_ready: "Not currently ready",
};

function useSave() {
  const { setData } = useWorkspace();
  const [error, setError] = useState("");
  async function run(pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot }) {
    const result = await pending;
    if (!result.ok || !result.snapshot) {
      setError(result.error ?? "Could not save.");
      return false;
    }
    setError("");
    setData(result.snapshot);
    return true;
  }
  return { error, run };
}

function Hero({ kicker, title, body }: { kicker: string; title: string; body: string }) {
  return (
    <div className="room-hero">
      <p className="kicker">{kicker}</p>
      <h1 className="display mt-2 text-3xl md:text-4xl">{title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{body}</p>
    </div>
  );
}

function Stats({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <div className="suite-stats">
      {items.map((item) => (
        <article key={item.label} className="suite-stat">
          <p>{item.label}</p>
          <b>{item.value}</b>
          {item.note && <small>{item.note}</small>}
        </article>
      ))}
    </div>
  );
}

export function OrganisationScreen() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const settings = data.tenant.settings;
  const edit = can(user.role, "org.manage") || user.role === "institution_admin";
  const [tab, setTab] = useState("profile");
  const [mediaError, setMediaError] = useState("");
  if (!settings) return null;
  const logo = data.tenant.brand.logoDataUrl || ORG_MARK;
  const cover = data.tenant.brand.coverDataUrl || ORG_COVER;
  async function onMedia(file: File | undefined, kind: "logo" | "cover") {
    if (!file) return;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(new Error("Could not read that image."));
      reader.readAsDataURL(file);
    });
    const saved = await run(saveOrgMediaAction(kind === "logo" ? { logoDataUrl: dataUrl } : { coverDataUrl: dataUrl }));
    setMediaError(saved ? "" : "Could not save that image.");
  }
  const staff = data.people.filter((person) => person.status !== "separated");
  const established = staff.map((person) => person.hiredOn).sort()[0]?.slice(0, 4) ?? "—";
  const contacts = data.users.filter((account) => !account.platformRole).map((account) => ({ account, hats: hatsFor(data, account.id) })).filter((row) => row.hats.some((hat) => ["org_admin", "hr_director", "hr_manager", "hr_officer", "executive"].includes(hat))).slice(0, 4);
  return (
    <div className="console-page">
      <PageHead
        title="Organisation Profile"
        actions={edit ? <button type="button" className="btn" onClick={() => setTab("settings")}>Edit Profile</button> : undefined}
      />
      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "profile", label: "Profile" },
          { id: "settings", label: "Settings" },
          { id: "policies", label: "Policies" },
          { id: "branding", label: "Branding" },
        ]}
      />
      {tab === "profile" && (
        <div className="org-profile">
          <Panel className="org-hero">
            <img className="org-cover" src={cover} alt={`${data.tenant.name} headquarters`} />
            <div className="profile-identity">
              <img className="org-logo" src={logo} alt="" />
              <h2 className="text-2xl font-bold">{data.tenant.name}</h2>
              <p className="text-sm text-[var(--muted)]">{settings.industry}</p>
            </div>
            {edit && (
              <div className="media-actions">
                <label className="btn ghost slim">Replace logo<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void onMedia(event.target.files?.[0], "logo")} /></label>
                <label className="btn ghost slim">Replace cover<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void onMedia(event.target.files?.[0], "cover")} /></label>
              </div>
            )}
            {mediaError && <p className="mt-2 text-sm text-[var(--danger)]">{mediaError}</p>}
            <p className="verified mt-3">Verified Organisation</p>
            <dl className="fact-list mt-4">
              <div><dt>Established</dt><dd>{established}</dd></div>
              <div><dt>Employees</dt><dd>{staff.length.toLocaleString()}</dd></div>
              <div><dt>Headquarters</dt><dd>{settings.locations[0] ?? data.tenant.country}</dd></div>
            </dl>
          </Panel>
          <div className="grid gap-3">
            <Panel>
              <dl className="fact-list">
                <div><dt>Industry</dt><dd>{settings.industry}</dd></div>
                <div><dt>Country</dt><dd>{data.tenant.country}</dd></div>
                <div><dt>Financial Year</dt><dd>{settings.planningPeriod.replace("FY", "")}</dd></div>
              </dl>
            </Panel>
            <Panel title="Key Contacts">
              {contacts.map((row) => (
                <div key={row.account.id} className="contact-row">
                  <Face name={row.account.displayName} size={36} />
                  <div className="min-w-0 flex-1">
                    <p>{row.hats.map((hat) => HAT_LABEL[hat]).slice(0, 1)} — {row.account.displayName}</p>
                    <span>{row.account.email}</span>
                  </div>
                  <span className={row.account.id === user.id ? "pill ok" : "pill"}>{row.account.id === user.id ? "Online" : "Active"}</span>
                </div>
              ))}
            </Panel>
            <Panel title="Security & Compliance">
              <ul className="space-y-2 text-sm">
                <li className="flex items-center justify-between gap-3"><span>Record retention — {settings.retentionYears} years</span><span className="pill ok">Active</span></li>
                <li className="flex items-center justify-between gap-3"><span>Plan approval — {settings.approvalOwner === "committee" ? "Succession committee" : "Executive management"}</span><span className="pill ok">In force</span></li>
                <li className="flex items-center justify-between gap-3"><span>Session limit — {data.platformConfig.sessionMinutes} minutes</span><span className="pill ok">Active</span></li>
              </ul>
            </Panel>
          </div>
        </div>
      )}
      {tab === "policies" && (
        <div className="policy-grid">
          <Panel title="How decisions are made">
            <p className="text-sm">{settings.assessmentMethod}</p>
          </Panel>
          <Panel title="Who approves a plan">
            <p className="text-2xl font-semibold">{settings.approvalOwner === "committee" ? "Succession committee" : "Executive management"}</p>
            <p className="mt-2 text-sm text-[var(--muted)]">Approving a plan records the decision. It does not appoint the successor.</p>
          </Panel>
          <Panel title="How long records stay">
            <p className="text-2xl font-semibold">{settings.retentionYears} years</p>
            <p className="mt-2 text-sm text-[var(--muted)]">Leave, assessments, and succession history follow this retention.</p>
          </Panel>
        </div>
      )}
      {tab === "branding" && (
        <div className="org-profile">
          <Panel>
            <img className="org-cover" src={cover} alt="" />
            <div className="profile-identity">
              <img className="org-logo" src={logo} alt="" />
              <h2 className="text-xl font-bold">{data.tenant.brand.brandName || data.tenant.name}</h2>
              <p className="text-sm text-[var(--muted)]">{data.tenant.welcome}</p>
            </div>
          </Panel>
          <Panel title="Brand studio">
            <p className="text-sm text-[var(--muted)]">Colours and the welcome line live in Brand studio. The logo and cover on this profile update here, and everyone in the workspace sees the new image.</p>
            <Link href="/app/brand" className="btn mt-4">Open Brand studio</Link>
          </Panel>
        </div>
      )}
      {tab === "settings" && (
      <form className="panel org-form grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const next: OrgSettings = {
          type: String(form.get("type")),
          industry: String(form.get("industry")),
          contactEmail: String(form.get("email")),
          contactPhone: String(form.get("phone")),
          locations: String(form.get("locations")).split(",").map((item) => item.trim()).filter(Boolean),
          financialYearStart: String(form.get("yearStart")),
          planningPeriod: String(form.get("period")),
          approvalOwner: String(form.get("owner")) === "committee" ? "committee" : "executive",
          retentionYears: Number(form.get("retention")),
          assessmentMethod: String(form.get("method")),
        };
        await run(await saveOrgSettingsAction(next));
      }}>
        <label className="field-label">Organisation type<input className="field" name="type" defaultValue={settings.type} disabled={!edit} /></label>
        <label className="field-label">Industry<input className="field" name="industry" defaultValue={settings.industry} disabled={!edit} /></label>
        <label className="field-label">Contact email<input className="field" name="email" defaultValue={settings.contactEmail} disabled={!edit} /></label>
        <label className="field-label">Phone<input className="field" name="phone" defaultValue={settings.contactPhone} disabled={!edit} /></label>
        <label className="field-label md:col-span-2">Locations, separated by commas<input className="field" name="locations" defaultValue={settings.locations.join(", ")} disabled={!edit} /></label>
        <label className="field-label">Financial year starts<input className="field" name="yearStart" defaultValue={settings.financialYearStart} disabled={!edit} /></label>
        <label className="field-label">Planning period<input className="field" name="period" defaultValue={settings.planningPeriod} disabled={!edit} /></label>
        <label className="field-label">Who approves succession plans
          <select className="field" name="owner" defaultValue={settings.approvalOwner} disabled={!edit}>
            <option value="executive">Executive management</option>
            <option value="committee">Succession committee</option>
          </select>
        </label>
        <label className="field-label">Retention, years<input className="field" name="retention" type="number" min={1} max={25} defaultValue={settings.retentionYears} disabled={!edit} /></label>
        <label className="field-label md:col-span-2">Assessment method<textarea className="field" name="method" defaultValue={settings.assessmentMethod} disabled={!edit} /></label>
        {edit && <button className="btn md:col-span-2 w-fit">Save organisation settings</button>}
        {error && <p className="text-sm text-[var(--danger)] md:col-span-2">{error}</p>}
      </form>
      )}
    </div>
  );
}

export function PositionsScreen() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const roles = rolesInScope(data, user);
  const [query, setQuery] = useState("");
  const [criticality, setCriticality] = useState("all");
  const [desk, setDesk] = useState("all");
  const [open, setOpen] = useState(roles[0]?.id ?? "");
  const edit = can(user.role, "succession.edit");
  const filtered = roles.filter((role) => {
    const hay = `${role.title} ${role.criticality ?? ""} ${role.description ?? ""}`.toLowerCase();
    if (query && !hay.includes(query.trim().toLowerCase())) return false;
    if (criticality !== "all" && (role.criticality ?? "operational") !== criticality) return false;
    if (desk === "strategic" && (role.criticality ?? "operational") !== "strategic" && role.impact < 4) return false;
    if (desk === "risk" && !(role.impact >= 3 && !role.successors.some((row) => row.readiness === "ready_now"))) return false;
    return true;
  });
  const selected = roles.find((role) => role.id === open) ?? filtered[0];
  const strategic = roles.filter((role) => (role.criticality ?? "operational") === "strategic" || role.impact >= 4).length;
  const covered = roles.filter((role) => role.successors.some((row) => row.readiness === "ready_now")).length;
  const atRisk = roles.filter((role) => role.impact >= 3 && !role.successors.some((row) => row.readiness === "ready_now")).length;
  const [adding, setAdding] = useState(false);
  return (
    <div className="console-page studio-page">
      <PageHead title="Positions & Critical Roles" subtitle="A position can exist without a succession plan. Strategic chairs carry their own requirements." actions={edit ? <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add Position</button> : undefined} />
      <StatTiles items={[
        { label: "Total Positions", value: String(roles.length), tone: "blue" },
        { label: "Critical Positions", value: String(strategic), tone: "red" },
        { label: "Coverage", value: roles.length ? `${Math.round((covered / roles.length) * 100)}%` : "—", tone: "green" },
        { label: "At Risk", value: String(atRisk), tone: "red" },
      ]} />
      <LineTabs value={desk} onChange={setDesk} tabs={[{ id: "all", label: "All positions" }, { id: "strategic", label: "Critical" }, { id: "risk", label: "At risk" }]} />
      <div className="filter-row">
        <input className="field max-w-xs" placeholder="Search positions" aria-label="Search positions" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select className="field max-w-xs" aria-label="Criticality" value={criticality} onChange={(event) => setCriticality(event.target.value)}>
          <option value="all">All criticality</option>
          <option value="strategic">Strategic</option>
          <option value="operational">Operational</option>
          <option value="specialist">Specialist</option>
        </select>
      </div>
      <div className="suite-split">
        <div className="suite-card overflow-auto">
          <table className="data-table">
            <thead><tr><th>Position</th><th>Holder</th><th>Department</th><th>Risk Score</th><th>Bench</th><th>Status</th></tr></thead>
            <tbody>
              {filtered.map((role) => {
                const safe = role.successors.some((row) => row.readiness === "ready_now");
                const holder = data.people.find((p) => p.id === role.holderId);
                const riskPct = Math.round(((role.impact * role.vacancy) / 25) * 100);
                return (
                  <tr key={role.id} className={selected?.id === role.id ? "is-on is-click" : "is-click"} onClick={() => setOpen(role.id)}>
                    <td>
                      <div className="font-semibold">{role.title}</div>
                      <span className="text-xs capitalize text-[var(--muted)]">{role.criticality ?? "operational"}</span>
                    </td>
                    <td>
                      {holder ? (
                        <span className="inline-flex items-center gap-2">
                          <Face name={fullName(holder)} src={holder.avatarDataUrl} size={26} />
                          <span className="text-sm">{fullName(holder)}</span>
                        </span>
                      ) : (
                        <span className="pill wait">Vacant</span>
                      )}
                    </td>
                    <td>{data.units.find((unit) => unit.id === role.unitId)?.name ?? "—"}</td>
                    <td style={{ minWidth: 110 }}>
                      <div className="flex items-center gap-2">
                        <ProgressBar value={riskPct} color={riskPct >= 60 ? "#EF4444" : riskPct >= 36 ? "#F59E0B" : "#10B981"} height={6} />
                        <span className="text-xs font-semibold">{role.impact * role.vacancy}/25</span>
                      </div>
                    </td>
                    <td><span className="font-semibold">{role.successors.length}</span></td>
                    <td><span className={`pill ${safe ? "ok" : "bad"}`}>{safe ? "Covered" : "At Risk"}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {selected && (
          <motion.article
            key={selected.id}
            initial={{ opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25 }}
            className="suite-card space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className={`pill ${selected.impact >= 4 ? "bad" : "ok"}`}>{selected.criticality ?? "operational"}</span>
                <h2 className="mt-2 text-xl font-semibold">{selected.title}</h2>
                <p className="mt-1 text-xs text-[var(--muted)]">{data.units.find((unit) => unit.id === selected.unitId)?.name} · {data.grades.find((grade) => grade.id === selected.gradeId)?.name ?? "No grade"} · {data.families.find((family) => family.id === selected.familyId)?.name ?? "No family"}</p>
              </div>
              <SparkRing
                value={Math.round(((selected.impact * selected.vacancy) / 25) * 100)}
                size={52}
                color={selected.impact * selected.vacancy >= 15 ? "#EF4444" : "#F59E0B"}
                label="Risk index"
              />
            </div>
            {selected.description && <p className="text-sm leading-relaxed text-[var(--muted)]">{selected.description}</p>}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl border border-[var(--line)] p-2.5"><span className="block text-[var(--muted)]">Impact</span><b className="mt-1 block text-base">{selected.impact}/5</b></div>
              <div className="rounded-xl border border-[var(--line)] p-2.5"><span className="block text-[var(--muted)]">Vacancy</span><b className="mt-1 block text-base">{selected.vacancy}/5</b></div>
              <div className="rounded-xl border border-[var(--line)] p-2.5"><span className="block text-[var(--muted)]">Retirement</span><b className="mt-1 block text-base">{selected.retirementRisk ?? 2}/5</b></div>
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Responsibilities</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{(selected.responsibilities ?? []).map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Requirements</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(selected.requirements ?? []).map((item) => (
                  <span key={item.key} className="pill muted">{item.label} · {item.required}</span>
                ))}
                {(selected.requirements ?? []).length === 0 && <span className="text-sm text-[var(--muted)]">No requirements yet.</span>}
              </div>
            </div>
            <p className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-3 text-sm"><span className="font-semibold">Replacement: </span>{selected.replacement || "Not recorded."}</p>
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Succession history</h3>
              <ul className="mt-2 space-y-1.5 text-sm">{(selected.successionHistory ?? []).map((item) => <li key={item.at + item.event} className="flex gap-2"><span className="text-xs font-semibold text-[var(--muted)]">{item.at}</span><span>{item.event}</span></li>)}</ul>
            </div>
          </motion.article>
        )}
      </div>
      {edit && adding && (
        <Modal title="Add a position" onClose={() => setAdding(false)}>
        <form className="grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const saved = await run(await savePositionAction({
            title: String(form.get("title")),
            unitId: String(form.get("unitId")),
            description: String(form.get("description")),
            responsibilities: String(form.get("responsibilities")),
            criticality: String(form.get("criticality")) as "strategic" | "operational" | "specialist",
            impact: Number(form.get("impact")),
            vacancy: Number(form.get("vacancy")),
            retirementRisk: Number(form.get("retirement")),
            gradeId: String(form.get("gradeId")),
            familyId: String(form.get("familyId")),
            replacement: String(form.get("replacement")),
          }));
          if (saved) {
            event.currentTarget.reset();
            setAdding(false);
          }
        }}>
          {error && <p className="text-sm text-[var(--danger)] md:col-span-2">{error}</p>}
          <input className="field" name="title" placeholder="Position title" aria-label="Position title" required />
          <select className="field" name="unitId" aria-label="Unit">{data.units.filter((unit) => !unit.archived).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select>
          <textarea className="field md:col-span-2" name="description" placeholder="What this position is for" aria-label="Description" />
          <textarea className="field md:col-span-2" name="responsibilities" placeholder="One responsibility per line" aria-label="Responsibilities" />
          <select className="field" name="criticality" aria-label="Criticality" defaultValue="operational">
            <option value="strategic">Strategic</option>
            <option value="operational">Operational</option>
            <option value="specialist">Specialist — no plan required</option>
          </select>
          <select className="field" name="gradeId" aria-label="Grade"><option value="">Grade</option>{data.grades.map((grade) => <option key={grade.id} value={grade.id}>{grade.name}</option>)}</select>
          <select className="field" name="familyId" aria-label="Job family"><option value="">Job family</option>{data.families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}</select>
          <input className="field" name="impact" type="number" min={1} max={5} defaultValue={3} aria-label="Impact" />
          <input className="field" name="vacancy" type="number" min={1} max={5} defaultValue={2} aria-label="Vacancy risk" />
          <input className="field" name="retirement" type="number" min={1} max={5} defaultValue={1} aria-label="Retirement risk" />
          <input className="field md:col-span-2" name="replacement" placeholder="How the chair would be covered" aria-label="Replacement" />
          <button className="btn w-fit">Save position</button>
        </form>
        </Modal>
      )}
    </div>
  );
}

export function CompetencyScreen() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const [category, setCategory] = useState("all");
  const [tab, setTab] = useState("competencies");
  const [adding, setAdding] = useState(false);
  const categories = [...new Set(data.competencies.map((item) => item.category))];
  const rows = data.competencies.filter((item) => category === "all" || item.category === category);
  const gaps = useMemo(() => competencyGaps(data).slice(0, 8), [data]);
  const edit = canEditSuite(data, user);
  const linked = data.roles.filter((role) => (role.requirements ?? []).some((item) => item.kind === "competency")).length;
  function levelFor(key: string, name: string) {
    const match = data.roles.flatMap((role) => role.requirements ?? []).find((item) => item.key === key || item.label === name);
    return match?.required ?? "advanced";
  }
  return (
    <div className="console-page studio-page">
      <PageHead title="Competency Framework" subtitle="Proficiency is basic, intermediate, advanced, or expert, scored against a position." actions={edit ? <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add Competency</button> : undefined} />
      <LineTabs value={tab} onChange={setTab} tabs={[
        { id: "competencies", label: "Competencies" },
        { id: "categories", label: "Categories" },
        { id: "levels", label: "Levels" },
        { id: "requirements", label: "Requirements" },
      ]} />
      <StatTiles items={[
        { label: "Total Competencies", value: String(data.competencies.length), tone: "blue" },
        { label: "Categories", value: String(categories.length), tone: "blue" },
        { label: "Linked to Positions", value: String(linked), tone: "green" },
        { label: "Open gaps", value: String(competencyGaps(data).length), tone: "amber" },
      ]} />
      {tab === "categories" && (
        <div className="leader-grid">
          {categories.map((item) => (
            <article key={item} className="panel">
              <h2 className="font-semibold">{item}</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">{data.competencies.filter((row) => row.category === item).length} competencies</p>
            </article>
          ))}
        </div>
      )}
      {tab === "levels" && (
        <Panel title="Proficiency levels">
          <ul className="space-y-2 text-sm">
            {["basic", "intermediate", "advanced", "expert"].map((level) => <li key={level} className="flex items-center justify-between border-b border-[var(--line)] py-2"><span className="capitalize">{level}</span><span className="pill">{level === "basic" ? "Foundation" : level === "expert" ? "Role model" : "Working level"}</span></li>)}
          </ul>
        </Panel>
      )}
      {tab === "requirements" && (
        <div className="suite-card overflow-auto">
          <table className="data-table">
            <thead><tr><th>Position</th><th>Requirement</th><th>Level</th></tr></thead>
            <tbody>
              {data.roles.flatMap((role) => (role.requirements ?? []).map((item) => (
                <tr key={role.id + item.key}><td>{role.title}</td><td>{item.label}</td><td className="capitalize">{item.required}</td></tr>
              )))}
            </tbody>
          </table>
        </div>
      )}
      {tab === "competencies" && (
      <>
      <div className="filter-row">
        <select className="field max-w-xs" aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="all">All categories</option>
          {categories.map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      <div className="suite-card overflow-auto">
        <table className="data-table">
          <thead><tr><th>Competency</th><th>Category</th><th>Level</th><th>Description</th></tr></thead>
          <tbody>
            {rows.map((item) => (
              <tr key={item.id}><td>{item.name}</td><td>{item.category}</td><td className="capitalize">{levelFor(item.key, item.name)}</td><td>{item.description}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      </>
      )}
      <Panel title="Gap analysis on current slates" extra={<span className={`pill ${gaps.length ? "wait" : "ok"}`}>{gaps.length} open</span>}>
        {gaps.length > 0 ? (
          <div className="overflow-auto">
            <table className="data-table">
              <thead><tr><th>Employee</th><th>Target Position</th><th>Competency</th><th>Current</th><th>Required</th></tr></thead>
              <tbody>
                {gaps.map((gap) => {
                  const person = data.people.find((p) => p.id === gap.personId);
                  return (
                    <tr key={gap.personId + gap.roleId + gap.gap}>
                      <td><span className="inline-flex items-center gap-2"><Face name={fullName(person)} src={person?.avatarDataUrl} size={28} /><span className="font-semibold">{fullName(person)}</span></span></td>
                      <td>{gap.role}</td>
                      <td>{gap.gap}</td>
                      <td><span className="pill wait capitalize">{gap.actual}</span></td>
                      <td><span className="pill ok capitalize">{gap.required}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-[var(--muted)]">No open gaps on the slates in view.</p>
        )}
      </Panel>
      {edit && adding && (
        <form className="suite-card grid gap-3 md:grid-cols-3" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await run(await addCompetencyAction({ name: String(form.get("name")), category: String(form.get("category")), description: String(form.get("description")) }));
          event.currentTarget.reset();
        }}>
          <input className="field" name="name" placeholder="Competency" aria-label="Competency" required />
          <input className="field" name="category" placeholder="Category" aria-label="Category" />
          <input className="field" name="description" placeholder="What good looks like" aria-label="Description" />
          <button className="btn w-fit">Add to this organisation</button>
          {error && <p className="text-sm text-[var(--danger)] md:col-span-3">{error}</p>}
        </form>
      )}
    </div>
  );
}

export function CycleBar() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const conflicts = successionConflicts(data);
  const review = canReviewPlan(data, user);
  const approve = canApprovePlan(data, user);
  const edit = canEditSuite(data, user);
  return (
    <section className="space-y-3">
      <div className="suite-card">
        <h2 className="font-semibold">Planning cycles</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">A cycle selects positions and an objective. Approving the plan does not appoint anyone.</p>
        <ul className="mt-3 space-y-3">
          {data.cycles.map((cycle) => (
            <li key={cycle.id} className="rounded-2xl border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{cycle.name}</p>
                <span className="pill">{cycle.status.replaceAll("_", " ")}</span>
                <span className="text-xs text-[var(--muted)]">{cycle.period}</span>
              </div>
              <p className="mt-1 text-sm">{cycle.objective}</p>
              <p className="mt-1 text-xs text-[var(--muted)]">{cycle.positionIds.map((id) => data.roles.find((role) => role.id === id)?.title ?? id).join(" · ")}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {edit && cycle.status === "draft" && <button type="button" className="btn slim" onClick={() => run(saveCycleAction({ id: cycle.id, status: "open" }))}>Open nominations</button>}
                {review && cycle.status === "open" && <button type="button" className="btn slim" onClick={() => run(saveCycleAction({ id: cycle.id, status: "in_review" }))}>Send to approval</button>}
                {review && cycle.status === "in_review" && <button type="button" className="btn ghost slim" onClick={() => run(saveCycleAction({ id: cycle.id, status: "open", comment: "Returned for another nomination pass." }))}>Return</button>}
                {approve && cycle.status === "in_review" && <button type="button" className="btn slim" onClick={() => run(saveCycleAction({ id: cycle.id, status: "approved" }))}>Approve plan</button>}
                {edit && cycle.status === "approved" && <button type="button" className="btn ghost slim" onClick={() => run(saveCycleAction({ id: cycle.id, status: "archived" }))}>Archive</button>}
              </div>
            </li>
          ))}
        </ul>
        {edit && (
          <form className="mt-4 grid gap-2 md:grid-cols-2" onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            await run(await saveCycleAction({ name: String(form.get("name")), period: String(form.get("period")), objective: String(form.get("objective")), positionIds: form.getAll("position").map(String) }));
            event.currentTarget.reset();
          }}>
            <input className="field" name="name" placeholder="Plan name" aria-label="Plan name" required />
            <input className="field" name="period" placeholder="Period" aria-label="Period" defaultValue={data.tenant.settings?.planningPeriod} />
            <textarea className="field md:col-span-2" name="objective" placeholder="Objective" aria-label="Objective" />
            <div className="md:col-span-2 flex flex-wrap gap-3 text-sm">
              {data.roles.filter((role) => role.impact >= 3).map((role) => (
                <label key={role.id} className="inline-flex items-center gap-2"><input type="checkbox" name="position" value={role.id} />{role.title}</label>
              ))}
            </div>
            <button className="btn w-fit">Create plan</button>
          </form>
        )}
        {error && <p className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
      </div>
      <div className="suite-card">
        <h2 className="font-semibold">Succession conflicts</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">One person can be considered for more than one position. When that happens, the slate shows the clash so two chairs do not assume the same name.</p>
        <ul className="mt-3 space-y-2 text-sm">
          {conflicts.map((row) => (
            <li key={row.personId}><span className="font-semibold">{fullName(data.people.find((person) => person.id === row.personId))}</span> is named for {row.posts.map((post) => `${post.title} (${BAND[post.readiness] ?? post.readiness})`).join("; ")}.</li>
          ))}
          {conflicts.length === 0 && <li className="text-[var(--muted)]">No person is on more than one slate.</li>}
        </ul>
      </div>
    </section>
  );
}

export function ReadinessScreen() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const roles = rolesInScope(data, user);
  const people = peopleInScope(data, user);
  const [roleId, setRoleId] = useState(roles.find((role) => role.id === "cr-finance")?.id ?? roles[0]?.id ?? "");
  const role = roles.find((item) => item.id === roleId);
  const counts = { ready_now: 0, ready_1_2: 0, ready_3_5: 0, not_ready: 0 };
  const seen = new Set<string>();
  for (const item of roles) {
    for (const successor of item.successors) {
      counts[successor.readiness] += 1;
      seen.add(`${item.id}:${successor.personId}`);
    }
  }
  for (const entry of data.readinessLog) {
    if (entry.band === "not_ready" && !seen.has(`${entry.roleId}:${entry.personId}`)) {
      counts.not_ready += 1;
      seen.add(`${entry.roleId}:${entry.personId}`);
    }
  }
  const review = canReviewPlan(data, user) || can(user.role, "succession.edit");
  const visibleLog = data.readinessLog.filter((entry) => people.some((person) => person.id === entry.personId) || roles.some((item) => item.id === entry.roleId));
  const total = counts.ready_now + counts.ready_1_2 + counts.ready_3_5 + counts.not_ready;
  const readyShare = total ? Math.round((counts.ready_now / total) * 100) : 0;
  const byUnit = new Map<string, { ready: number; all: number }>();
  for (const item of roles) {
    const name = data.units.find((unit) => unit.id === item.unitId)?.name ?? "Other";
    const row = byUnit.get(name) ?? { ready: 0, all: 0 };
    for (const successor of item.successors) {
      row.all += 1;
      if (successor.readiness === "ready_now") row.ready += 1;
    }
    byUnit.set(name, row);
  }
  return (
    <div className="console-page studio-page">
      <PageHead
        title="Readiness Overview"
        subtitle="Ready now means the person meets the approved requirements for this chair."
        actions={(
          <select className="field" aria-label="All positions" value={roleId} onChange={(event) => setRoleId(event.target.value)}>
            {roles.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        )}
      />
      <div className="console-split lg:grid-cols-[1.2fr_0.8fr]" style={{ display: "grid", gridTemplateColumns: "minmax(0,1.2fr) minmax(16rem,0.8fr)" }}>
        <Panel title="Ready now">
          <Donut
            center={`${readyShare}%`}
            caption="Ready"
            parts={[
              { name: "Ready Now", value: counts.ready_now, color: "#2563EB" },
              { name: "1–2 Years", value: counts.ready_1_2, color: "#38BDF8" },
              { name: "3–5 Years", value: counts.ready_3_5, color: "#F59E0B" },
              { name: "Not Ready", value: counts.not_ready, color: "#94A3B8" },
            ]}
          />
        </Panel>
        <Panel title="By Department">
          <HBars rows={[...byUnit.entries()].slice(0, 6).map(([name, row]) => ({ label: name, value: row.all ? Math.round((row.ready / row.all) * 100) : 0 }))} />
        </Panel>
      </div>
      {role && (
        <div className="suite-card overflow-auto">
          <table className="data-table">
            <thead><tr><th>Successor</th><th>Rank</th><th>Readiness for this position</th><th>Note</th><th></th></tr></thead>
            <tbody>
              {[...role.successors].sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9)).map((row) => {
                const person = data.people.find((p) => p.id === row.personId);
                return (
                <tr key={row.personId}>
                  <td>
                    <span className="inline-flex items-center gap-2.5">
                      <Face name={fullName(person)} src={person?.avatarDataUrl} size={30} />
                      <span><b className="block">{fullName(person)}</b><small className="text-xs text-[var(--muted)]">{person?.title}</small></span>
                    </span>
                  </td>
                  <td><span className="pill muted">#{row.rank ?? "—"}</span></td>
                  <td><span className={`pill ${row.readiness === "ready_now" ? "ok" : row.readiness === "not_ready" ? "bad" : "wait"}`}>{BAND[row.readiness]}</span></td>
                  <td className="max-w-xs text-sm text-[var(--muted)]">{row.note}</td>
                  <td>{review && (
                    <span className="flex flex-wrap gap-1">
                      {(["ready_now", "ready_1_2", "ready_3_5", "not_ready"] as const).map((band) => (
                        <button key={band} type="button" className="btn ghost slim" onClick={() => run(setReadinessAction(role.id, row.personId, band, row.note))}>{BAND[band]}</button>
                      ))}
                      <button type="button" className="btn ghost slim" onClick={() => run(rankSuccessorAction(role.id, row.personId, (row.rank ?? 1) + 1))}>Lower rank</button>
                    </span>
                  )}</td>
                </tr>
                );
              })}
              {role.successors.length === 0 && <tr><td colSpan={5}>No names on this position. Nominate on the succession desk first.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <Panel title="Readiness history" extra={<span className="text-xs text-[var(--muted)]">{visibleLog.length} recorded decisions</span>}>
        <div className="overflow-auto">
          <table className="data-table">
            <thead><tr><th>Date</th><th>Employee</th><th>Position</th><th>Readiness</th><th>Assessor</th><th>Note</th></tr></thead>
            <tbody>
              {visibleLog.map((entry) => {
                const person = data.people.find((p) => p.id === entry.personId);
                return (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap text-xs text-[var(--muted)]">{entry.at.slice(0, 10)}</td>
                    <td><span className="inline-flex items-center gap-2"><Face name={fullName(person)} src={person?.avatarDataUrl} size={26} /><span className="font-semibold">{fullName(person)}</span></span></td>
                    <td>{data.roles.find((item) => item.id === entry.roleId)?.title}</td>
                    <td><span className={`pill ${entry.band === "ready_now" ? "ok" : entry.band === "not_ready" ? "bad" : "wait"}`}>{BAND[entry.band]}</span></td>
                    <td>{entry.actor}</td>
                    <td className="text-sm text-[var(--muted)]">{entry.note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {error && <p className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
      </Panel>
    </div>
  );
}

export function DevelopmentScreen() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const people = peopleInScope(data, user);
  const plans = data.developmentPlans.filter((plan) => people.some((person) => person.id === plan.personId) || plan.personId === user.personId);
  const finance = plans.filter((plan) => plan.roleId === "cr-finance");
  const edit = can(user.role, "succession.edit") || user.role === "supervisor";
  const [tab, setTab] = useState("team");
  const grouped = new Map<string, typeof plans>();
  for (const plan of plans) {
    const list = grouped.get(plan.personId) ?? [];
    list.push(plan);
    grouped.set(plan.personId, list);
  }
  const visiblePlans = tab === "mine" ? plans.filter((plan) => plan.personId === user.personId) : plans;
  const visibleGroups = [...grouped.entries()].filter(([personId]) => tab !== "mine" || personId === user.personId);
  return (
    <div className="console-page studio-page">
      <PageHead title="Development Plans" subtitle="An individual plan says what the person still has to learn. Completing it does not promote them." actions={<Link href="/app/succession" className="btn">Create Plan</Link>} />
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "mine", label: "My Plans" }, { id: "team", label: "Team" }, { id: "progress", label: "Progress" }]} />
      <StatTiles items={[
        { label: "Plans in view", value: String(visiblePlans.length), tone: "blue" },
        { label: "In progress", value: String(visiblePlans.filter((plan) => plan.status === "in_progress").length), tone: "amber" },
        { label: "Completed", value: String(visiblePlans.filter((plan) => plan.status === "completed").length), tone: "green" },
        { label: "Waiting", value: String(visiblePlans.filter((plan) => plan.status === "planned").length), tone: "blue" },
      ]} />
      <div className="grid gap-3 md:grid-cols-2">
        {visibleGroups.map(([personId, rows], idx) => {
          const person = data.people.find((item) => item.id === personId);
          const progress = Math.round(rows.reduce((sum, plan) => sum + plan.progress, 0) / rows.length);
          return (
            <motion.article
              key={personId}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.06 }}
              whileHover={{ y: -2 }}
              className="panel"
            >
              <div className="flex items-center gap-3">
                <Face name={fullName(person)} src={person?.avatarDataUrl} size={44} />
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold">{fullName(person)}</h2>
                  <p className="text-xs text-[var(--muted)]">{person?.title} · {rows.length} active plan{rows.length === 1 ? "" : "s"}</p>
                </div>
                <SparkRing value={progress} size={46} color={progress >= 75 ? "#16A34A" : progress >= 35 ? "#2563EB" : "#F59E0B"} />
              </div>
              <div className="mt-3"><ProgressBar value={progress} /></div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {rows.slice(0, 3).map((plan) => (
                  <li key={plan.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{plan.title}</span>
                    <span className={`pill ${plan.status === "completed" ? "ok" : plan.status === "in_progress" ? "wait" : "muted"}`}>{plan.progress}%</span>
                  </li>
                ))}
              </ul>
              <Link href="/app/succession" className="btn ghost slim mt-3">View Plan</Link>
            </motion.article>
          );
        })}
      </div>
      <section className="suite-card">
        <h2 className="font-semibold">Finance Director preparation</h2>
        <table className="data-table mt-3">
          <thead><tr><th>Employee</th><th>Activity</th><th>Target</th><th>Progress</th><th>Supervisor note</th></tr></thead>
          <tbody>
            {finance.map((plan) => (
              <tr key={plan.id}>
                <td>{fullName(data.people.find((person) => person.id === plan.personId))}</td>
                <td>{plan.title}</td>
                <td>{plan.milestone ?? plan.status.replaceAll("_", " ")}</td>
                <td>{plan.progress}%</td>
                <td>{plan.feedback || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="grid gap-3">
        {plans.map((plan) => (
          <article key={plan.id} className="suite-card">
            <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{plan.kind} · {data.roles.find((role) => role.id === plan.roleId)?.title}</p>
            <h2 className="mt-1 font-semibold">{plan.title}</h2>
            <p className="text-sm text-[var(--muted)]">{fullName(data.people.find((person) => person.id === plan.personId))} · due {plan.due ?? "unset"} · {plan.progress}%</p>
            {plan.feedback && <p className="mt-2 text-sm">{plan.feedback}</p>}
            {edit && (
              <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                await run(await addDevelopmentFeedbackAction(plan.id, String(form.get("feedback")), Number(form.get("progress"))));
              }}>
                <input className="field max-w-sm" name="feedback" placeholder="Supervisor feedback" aria-label="Feedback" defaultValue={plan.feedback ?? ""} />
                <input className="field max-w-[8rem]" name="progress" type="number" min={0} max={100} defaultValue={plan.progress} aria-label="Progress" />
                <button className="btn slim">Save progress</button>
              </form>
            )}
          </article>
        ))}
      </div>
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      <p className="text-sm text-[var(--muted)]">New activities are added from the succession desk, on the develop step, against a named position.</p>
    </div>
  );
}

export function TrainingScreen() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const people = peopleInScope(data, user);
  const edit = canEditSuite(data, user);
  const [category, setCategory] = useState("all");
  const categories = [...new Set(data.courses.map((course) => course.category))];
  const courses = data.courses.filter((course) => category === "all" || course.category === category);
  const spend = data.courses.reduce((sum, course) => sum + course.budget, 0);
  const done = data.courses.reduce((sum, course) => sum + course.enrolments.filter((row) => row.attendance === "completed").length, 0);
  const [tab, setTab] = useState("upcoming");
  const today = "2026-12-09";
  const listed = courses.filter((course) => tab === "all" || (tab === "completed" ? course.endsOn < today : course.endsOn >= today));
  return (
    <div className="console-page studio-page">
      <PageHead title="Training Programmes" subtitle="Completion feeds a development plan. It does not change a person's job." actions={edit ? <button type="button" className="btn" onClick={() => document.getElementById("register-programme")?.scrollIntoView({ behavior: "smooth" })}>+ Schedule Training</button> : undefined} />
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "upcoming", label: "Upcoming" }, { id: "completed", label: "Completed" }, { id: "all", label: "All" }]} />
      <StatTiles items={[
        { label: "Programmes", value: String(data.courses.length), tone: "blue" },
        { label: "Budget", value: spend.toLocaleString(), tone: "blue" },
        { label: "Completions", value: String(done), tone: "green" },
        { label: "Categories", value: String(categories.length), tone: "amber" },
      ]} />
      <div className="grid gap-3">
        {listed.map((course) => (
          <article key={course.id} className="panel flex flex-wrap items-center gap-3">
            <Face name={course.title} size={42} mark="place" />
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">{course.title}</h2>
              <p className="text-sm text-[var(--muted)]">{course.startsOn} · {course.category.toLowerCase().includes("workshop") ? "Workshop" : "Online"} · {course.provider}</p>
            </div>
            <button type="button" className="btn ghost slim" onClick={() => document.getElementById(course.id)?.scrollIntoView({ behavior: "smooth" })}>Register</button>
          </article>
        ))}
        {listed.length === 0 && <p className="text-sm text-[var(--muted)]">Nothing in this tab.</p>}
      </div>
      <select className="field max-w-xs" aria-label="Training category" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="all">All categories</option>
        {categories.map((item) => <option key={item}>{item}</option>)}
      </select>
      {listed.map((course) => {
        const seatPct = course.seats ? Math.round((course.enrolments.length / course.seats) * 100) : 0;
        return (
        <article key={course.id} id={course.id} className="suite-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">{course.title}</h2>
                <span className="pill ok">{course.category}</span>
              </div>
              <p className="mt-1 text-sm text-[var(--muted)]">{course.provider} · {course.startsOn} to {course.endsOn} · budget {course.budget.toLocaleString()} · {course.enrolments.length}/{course.seats} seats</p>
            </div>
            <SparkRing value={seatPct} size={46} color="#2563EB" label="Seat fill" />
          </div>
          <div className="mt-3"><ProgressBar value={seatPct} /></div>
          <div className="mt-3 overflow-auto">
          <table className="data-table">
            <thead><tr><th>Employee</th><th>Attendance</th><th>Evaluation</th><th>Actions</th></tr></thead>
            <tbody>
              {course.enrolments.filter((row) => people.some((person) => person.id === row.personId) || row.personId === user.personId).map((row) => {
                const person = data.people.find((p) => p.id === row.personId);
                return (
                <tr key={row.personId}>
                  <td><span className="inline-flex items-center gap-2"><Face name={fullName(person)} src={person?.avatarDataUrl} size={28} /><span className="font-semibold">{fullName(person)}</span></span></td>
                  <td><span className={`pill ${row.attendance === "completed" ? "ok" : row.attendance === "absent" ? "bad" : "wait"} capitalize`}>{row.attendance}</span></td>
                  <td>{row.score != null ? <span className="font-semibold">{row.score} / 5</span> : "—"}</td>
                  <td>{edit && (
                    <span className="flex flex-wrap gap-1">
                      {(["attended", "completed", "absent"] as const).map((state) => (
                        <button key={state} type="button" className="btn ghost slim" onClick={() => run(markAttendanceAction(course.id, row.personId, state, state === "completed" ? 4 : undefined))}>{state}</button>
                      ))}
                    </span>
                  )}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
          </div>
          {edit && (
            <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              await run(await enrolTrainingAction(course.id, String(form.get("personId"))));
            }}>
              <select className="field max-w-xs" name="personId" aria-label="Enrol">{people.map((person) => <option key={person.id} value={person.id}>{fullName(person)}</option>)}</select>
              <button className="btn slim">Enrol</button>
            </form>
          )}
        </article>
        );
      })}
      {edit && (
        <form id="register-programme" className="suite-card grid gap-2 md:grid-cols-3" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await run(await saveCourseAction({
            title: String(form.get("title")),
            category: String(form.get("category")),
            provider: String(form.get("provider")),
            startsOn: String(form.get("startsOn")),
            endsOn: String(form.get("endsOn")),
            budget: Number(form.get("budget")),
            seats: Number(form.get("seats")),
          }));
          event.currentTarget.reset();
        }}>
          <h2 className="font-semibold md:col-span-3">Register a programme</h2>
          <input className="field" name="title" placeholder="Title" aria-label="Title" required />
          <input className="field" name="category" placeholder="Category" aria-label="Category" />
          <input className="field" name="provider" placeholder="Provider" aria-label="Provider" />
          <input className="field" name="startsOn" type="date" aria-label="Starts" required />
          <input className="field" name="endsOn" type="date" aria-label="Ends" required />
          <input className="field" name="budget" type="number" min={0} placeholder="Budget" aria-label="Budget" />
          <input className="field" name="seats" type="number" min={1} defaultValue={10} aria-label="Seats" />
          <button className="btn w-fit">Register</button>
        </form>
      )}
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
    </div>
  );
}

export function CareerScreen() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const people = peopleInScope(data, user);
  const edit = canEditSuite(data, user);
  const me = data.people.find((person) => person.id === user.personId);
  const featured = data.paths.find((path) => path.rungs.some((rung) => rung.title === me?.title)) ?? data.paths[0];
  const currentLevel = featured?.rungs.find((rung) => rung.title === me?.title)?.level ?? featured?.rungs[0]?.level;
  const next = featured?.rungs.find((rung) => rung.level === (currentLevel ?? 0) + 1);
  const [pathTab, setPathTab] = useState("mine");
  return (
    <div className="console-page studio-page">
      <PageHead title="Career Paths" subtitle="A path shows a possible progression. It is not a promise of promotion." actions={<button type="button" className="btn" onClick={() => setPathTab("paths")}>Explore Paths</button>} />
      <LineTabs value={pathTab} onChange={setPathTab} tabs={[{ id: "mine", label: "My path" }, { id: "paths", label: "All paths" }, { id: "people", label: "Aspirations" }]} />
      {pathTab === "mine" && featured && (
        <div className="grid gap-3 lg:grid-cols-2">
          <article className="panel">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Your Career Path</p>
            <h2 className="mt-2 text-2xl font-bold">{featured.name}</h2>
            <p className="mt-3 text-sm">Next step: <span className="font-semibold">{next?.title ?? "You are at the top of this path"}</span></p>
            <p className="mt-6 text-4xl text-[var(--primary)]" aria-hidden>↑</p>
          </article>
          <article className="panel">
            <div className="path-flow">
              {[...featured.rungs].sort((a, b) => a.level - b.level).map((rung) => (
                <div key={rung.level} className={rung.level === currentLevel ? "path-rung now" : "path-rung"}>
                  <div className="rail-bit"><i className="dot" /></div>
                  <article>
                    <p className="text-xs text-[var(--muted)]">Level {rung.level}</p>
                    <p className="font-semibold">{rung.title}</p>
                  </article>
                </div>
              ))}
            </div>
          </article>
        </div>
      )}
      {pathTab === "paths" && (
      <div id="career-paths" className="grid gap-4 lg:grid-cols-2">
        {data.paths.map((path) => (
          <article key={path.id} className="suite-card">
            <p className="text-xs text-[var(--muted)]">{data.families.find((family) => family.id === path.familyId)?.name}</p>
            <h2 className="mt-1 text-xl font-semibold">{path.name}</h2>
            <ol className="mt-4 space-y-2">
              {path.rungs.map((rung) => (
                <li key={rung.level} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-2 text-sm">
                  <span>Level {rung.level} · {rung.title}</span>
                  <span className="text-[var(--muted)]">{data.grades.find((grade) => grade.id === rung.gradeId)?.name}</span>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </div>
      )}
      {pathTab === "people" && (
      <section className="suite-card overflow-auto">
        <h2 className="font-semibold">Aspirations and mobility</h2>
        <table className="data-table mt-3">
          <thead><tr><th>Employee</th><th>Current title</th><th>Aspiration</th><th>Mobility</th></tr></thead>
          <tbody>
            {people.filter((person) => person.aspirations || person.mobility).map((person) => (
              <tr key={person.id}><td>{fullName(person)}</td><td>{person.title}</td><td>{person.aspirations ?? "—"}</td><td>{person.mobility ?? "—"}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      )}
      {pathTab === "paths" && edit && (
        <form className="suite-card grid gap-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await run(await savePathAction(String(form.get("name")), String(form.get("familyId")), String(form.get("titles"))));
          event.currentTarget.reset();
        }}>
          <h2 className="font-semibold">Add a path</h2>
          <input className="field" name="name" placeholder="Path name" aria-label="Path name" required />
          <select className="field" name="familyId" aria-label="Family">{data.families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}</select>
          <textarea className="field" name="titles" placeholder={"One title per line\nAssistant Manager\nManager\nDirector"} aria-label="Titles" />
          <button className="btn w-fit">Save path</button>
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
        </form>
      )}
    </div>
  );
}

export function SecurityScreen() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const allHats = Object.keys(HAT_LABEL) as OrgHat[];
  const orgUsers = data.users.filter((account) => !account.platformRole);
  const [securityTab, setSecurityTab] = useState("roles");
  return (
    <div className="console-page studio-page">
      <Hero kicker="Security" title="Access is a role, plus a boundary" body="Platform staff do not receive employee records. Inside the organisation, hats can be combined, and the approval rule decides whether the committee or executive management signs the plan." />
      <LineTabs value={securityTab} onChange={setSecurityTab} tabs={[{ id: "roles", label: "Roles" }, { id: "access", label: "Your access" }, { id: "history", label: "Sign-in history" }]} />
      <StatTiles items={[
        { label: "Organisation accounts", value: String(orgUsers.length), tone: "blue" },
        { label: "Recent sign-ins", value: String(data.sessions.length), tone: "green" },
        { label: "Retention", value: `${data.tenant.settings?.retentionYears ?? data.platformConfig.retentionYears} years`, tone: "amber" },
        { label: "Session limit", value: `${data.platformConfig.sessionMinutes} min`, tone: "blue" },
      ]} />
      {securityTab === "roles" && (
      <section className="suite-card overflow-auto">
        <h2 className="font-semibold">Organisation roles</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">An organisation administrator assigns hats. The underlying permission still blocks an auditor from editing, and an employee from opening other people&apos;s slates.</p>
        <table className="data-table mt-3">
          <thead><tr><th>Account</th><th>System role</th><th>Hats</th></tr></thead>
          <tbody>
            {orgUsers.map((account) => {
              const mine = hatsFor(data, account.id);
              return (
                <tr key={account.id}>
                  <td>{account.displayName}</td>
                  <td>{account.role.replaceAll("_", " ")}</td>
                  <td>
                    {user.role === "institution_admin" ? (
                      <span className="flex flex-wrap gap-2">
                        {allHats.map((hat) => (
                          <label key={hat} className="inline-flex items-center gap-1 text-xs">
                            <input type="checkbox" checked={mine.includes(hat)} onChange={async (event) => {
                              const next = event.target.checked ? [...mine, hat] : mine.filter((item) => item !== hat);
                              await run(await setHatsAction(account.id, next));
                            }} />
                            {HAT_LABEL[hat]}
                          </label>
                        ))}
                      </span>
                    ) : (
                      mine.map((hat) => HAT_LABEL[hat]).join(", ") || "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {error && <p className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
      </section>
      )}
      {securityTab === "access" && (
      <section className="suite-card">
        <h2 className="font-semibold">What your account can do</h2>
        <p className="mt-2 text-sm">{permissionsFor(user.role).join(" · ")}</p>
        <p className="mt-3 text-sm text-[var(--muted)]">{data.platformConfig.exportRole} Documents on an employee profile are visible only inside that person&apos;s scope.</p>
      </section>
      )}
      {securityTab === "history" && (
      <Panel title="Sign-in history" extra={<span className="text-xs text-[var(--muted)]">Latest {Math.min(12, data.sessions.length)} sessions</span>}>
        <div className="overflow-auto">
          <table className="data-table">
            <thead><tr><th>Timestamp</th><th>Account</th><th>Result</th><th>Note</th></tr></thead>
            <tbody>
              {data.sessions.slice(0, 12).map((row) => {
                const who = data.users.find((account) => account.id === row.userId)?.displayName ?? "Account";
                return (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap text-xs text-[var(--muted)]">{row.at.slice(0, 16).replace("T", " ")}</td>
                    <td><span className="inline-flex items-center gap-2"><Face name={who} size={26} /><span className="font-semibold">{who}</span></span></td>
                    <td><span className={`pill ${row.result === "success" ? "ok" : "bad"} capitalize`}>{row.result}</span></td>
                    <td className="text-sm text-[var(--muted)]">{row.note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm"><Link href="/app/audit" className="font-semibold text-[var(--primary)]">Open the audit chain</Link> · <Link href="/app/governance" className="font-semibold">Governance notes</Link></p>
      </Panel>
      )}
    </div>
  );
}

export function AssessmentDesk() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const people = peopleInScope(data, user);
  const [category, setCategory] = useState("all");
  const rows = data.assessments.filter((row) => people.some((person) => person.id === row.personId) && (category === "all" || (row.category ?? "performance") === category));
  const categories = ["performance", "competency", "leadership", "potential", "experience", "qualifications", "development"];
  const review = canReviewPlan(data, user);
  const [desk, setDesk] = useState("team");
  const mine = rows.filter((row) => row.personId === user.personId);
  const shown = desk === "mine" ? mine : desk === "results" ? rows.filter((row) => row.status === "approved") : rows;
  return (
    <section className="console-page studio-page">
      <PageHead title="Assessments" subtitle="Each record stays evidence for one person and one method." actions={review ? <button type="button" className="btn" onClick={() => document.getElementById("new-assessment")?.scrollIntoView({ behavior: "smooth" })}>+ New Assessment</button> : undefined} />
      <LineTabs value={desk} onChange={setDesk} tabs={[{ id: "mine", label: "My Assessments" }, { id: "team", label: "Team" }, { id: "templates", label: "Templates" }, { id: "results", label: "Results" }]} />
      {desk === "templates" ? (
        <div className="grid gap-3 md:grid-cols-2">
          {categories.map((item) => <article key={item} className="panel"><h2 className="font-semibold capitalize">{item}</h2><p className="mt-1 text-sm text-[var(--muted)]">Use this category when you submit a new assessment.</p></article>)}
        </div>
      ) : (
        <div className="grid gap-3">
          {shown.map((row) => {
            const person = data.people.find((item) => item.id === row.personId);
            return (
              <article key={row.id} className="panel flex flex-wrap items-center gap-3">
                <Face name={fullName(person)} size={40} />
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold capitalize">{row.category ?? row.kind}</h2>
                  <p className="text-sm text-[var(--muted)]">{fullName(person)} · due {row.date}</p>
                </div>
                <span className={`pill ${row.status === "approved" ? "ok" : row.status === "submitted" ? "wait" : ""}`}>{row.status ?? "recorded"}</span>
              </article>
            );
          })}
          {shown.length === 0 && <p className="text-sm text-[var(--muted)]">Nothing in this tab.</p>}
        </div>
      )}
      <StatTiles items={categories.slice(0, 4).map((item) => ({ label: item, value: String(data.assessments.filter((row) => (row.category ?? "performance") === item && people.some((person) => person.id === row.personId)).length), tone: "blue" as const }))} />
      <div className="filter-row">
        {["all", ...categories].map((item) => (
          <button key={item} type="button" className={category === item ? "btn slim" : "btn ghost slim"} onClick={() => setCategory(item)}>{item}</button>
        ))}
      </div>
      <div className="suite-card overflow-auto">
        <table className="data-table">
          <thead><tr><th>Employee</th><th>Category</th><th>Method</th><th>Score</th><th>Assessor</th><th>Status</th><th>Evidence</th><th></th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{fullName(data.people.find((person) => person.id === row.personId))}</td>
                <td>{row.category ?? "performance"}</td>
                <td>{row.kind}</td>
                <td>{row.score}</td>
                <td>{row.assessor ?? "—"}</td>
                <td>{row.status ?? "recorded"}</td>
                <td>{row.evidence || row.notes}</td>
                <td>{review && row.status === "submitted" && <button type="button" className="btn slim" onClick={() => run(decideAssessmentAction(row.id, "approved"))}>Approve</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {user.role !== "auditor" && user.role !== "employee" && (
        <form id="new-assessment" className="suite-card grid gap-2 md:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await run(await saveAssessmentAction({
            personId: String(form.get("personId")),
            roleId: String(form.get("roleId") || "") || undefined,
            category: String(form.get("category")),
            kind: String(form.get("kind")),
            score: Number(form.get("score")),
            notes: String(form.get("notes")),
            evidence: String(form.get("evidence")),
          }));
          event.currentTarget.reset();
        }}>
          <h2 className="font-semibold md:col-span-2">Record an evaluation</h2>
          <p className="text-sm text-[var(--muted)] md:col-span-2">{data.tenant.settings?.assessmentMethod}</p>
          <select className="field" name="personId" aria-label="Employee">{people.map((person) => <option key={person.id} value={person.id}>{fullName(person)}</option>)}</select>
          <select className="field" name="roleId" aria-label="Position"><option value="">No target position</option>{data.roles.map((role) => <option key={role.id} value={role.id}>{role.title}</option>)}</select>
          <select className="field" name="category" aria-label="Category">{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select>
          <input className="field" name="kind" placeholder="Method name, for example manager review" aria-label="Method" />
          <input className="field" name="score" type="number" min={1} max={5} step={0.1} defaultValue={3} aria-label="Score" />
          <input className="field" name="evidence" placeholder="Evidence" aria-label="Evidence" />
          <textarea className="field md:col-span-2" name="notes" placeholder="Comments" aria-label="Comments" />
          <button className="btn w-fit">Submit for approval</button>
        </form>
      )}
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
    </section>
  );
}

export function SuccessionReports() {
  const { data, user } = useWorkspace();
  const roles = rolesInScope(data, user);
  const people = peopleInScope(data, user);
  const health = successionHealth(roles);
  const gaps = competencyGaps(data);
  const conflicts = successionConflicts(data);
  const uncovered = roles.filter((role) => role.impact >= 3 && !role.successors.some((row) => row.readiness === "ready_now" && !row.provisional));
  const plans = data.developmentPlans.filter((plan) => people.some((person) => person.id === plan.personId));
  const byUnit = new Map<string, { chairs: number; covered: number }>();
  for (const role of roles.filter((item) => item.impact >= 3)) {
    const name = data.units.find((unit) => unit.id === role.unitId)?.name ?? role.unitId;
    const row = byUnit.get(name) ?? { chairs: 0, covered: 0 };
    row.chairs += 1;
    if (role.successors.some((item) => item.readiness === "ready_now" && !item.provisional)) row.covered += 1;
    byUnit.set(name, row);
  }
  if (!can(user.role, "succession.view") && user.role === "employee") {
    return <p className="text-sm text-[var(--muted)]">Succession reports stay with managers. Your development plan is on the development page.</p>;
  }
  const pipeline = data.paths[0]?.rungs.map((rung) => ({ label: rung.title, value: data.people.filter((person) => person.title === rung.title).length })) ?? [];
  const risk = roles.map((role) => role.retirementRisk ?? 1);
  return (
    <div className="console-page studio-page">
      <PageHead title="Reports & Analytics" actions={<button type="button" className="btn" onClick={() => window.print()}>Export Report</button>} />
      <StatTiles items={[
        { label: "Coverage", value: `${health.coverage}%`, tone: "green" },
        { label: "Critical without ready now", value: String(uncovered.length), tone: "red" },
        { label: "Competency gaps", value: String(gaps.length), tone: "amber" },
        { label: "Conflicts", value: String(conflicts.length), tone: "blue" },
      ]} />
      <div className="console-main">
        <Panel title="Succession Coverage">
          <Donut center={`${health.coverage}%`} caption="Covered" parts={[{ name: "Covered", value: health.coverage, color: "#2563EB" }, { name: "Open", value: Math.max(0, 100 - health.coverage), color: "#E2E8F0" }]} />
        </Panel>
        <Panel title="Talent Pipeline">
          <Bars rows={pipeline.length ? pipeline : [{ label: "Bench", value: people.length, color: "#3B82F6" }]} />
        </Panel>
        <Panel title="Retirement Risk">
          <Bars rows={risk.slice(0, 6).map((value, index) => ({ label: roles[index]?.title.split(" ")[0] ?? String(index + 1), value, color: value >= 4 ? "#DC2626" : "#93C5FD" }))} />
        </Panel>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <article className="suite-card">
          <h2 className="font-semibold">Critical positions without a ready-now successor</h2>
          <ul className="mt-2 space-y-1 text-sm">{uncovered.map((role) => <li key={role.id}>{role.title}</li>)}{uncovered.length === 0 && <li>Every critical chair in view has a ready-now name.</li>}</ul>
        </article>
        <article className="suite-card">
          <h2 className="font-semibold">Retirement risk</h2>
          <ul className="mt-2 space-y-1 text-sm">{roles.filter((role) => (role.retirementRisk ?? 0) >= 4).map((role) => <li key={role.id}>{role.title} · risk {role.retirementRisk}</li>)}</ul>
        </article>
        <article className="suite-card">
          <h2 className="font-semibold">Department succession</h2>
          <HBars rows={[...byUnit.entries()].map(([name, row]) => ({ label: name, value: row.chairs ? Math.round((row.covered / row.chairs) * 100) : 0 }))} />
        </article>
        <article className="suite-card">
          <h2 className="font-semibold">Plan approval</h2>
          <ul className="mt-2 space-y-1 text-sm">{data.cycles.map((cycle) => <li key={cycle.id}>{cycle.name} · {cycle.status.replaceAll("_", " ")}{cycle.approvedOn ? ` · ${cycle.approvedOn}` : ""}</li>)}</ul>
        </article>
        <article className="suite-card">
          <h2 className="font-semibold">Development progress</h2>
          <ul className="mt-2 space-y-1 text-sm">{plans.map((plan) => <li key={plan.id}>{plan.title} · {plan.progress}%</li>)}</ul>
        </article>
        <article className="suite-card">
          <h2 className="font-semibold">Talent in view</h2>
          <ul className="mt-2 space-y-1 text-sm">{data.talentPool.filter((row) => people.some((person) => person.id === row.personId)).map((row) => <li key={row.personId}>{fullName(data.people.find((person) => person.id === row.personId))} · {row.pool}</li>)}</ul>
        </article>
      </div>
      <article className="suite-card">
        <h2 className="font-semibold">Leadership pipeline</h2>
        <p className="mt-2 text-sm">{data.paths.map((path) => `${path.name}: ${path.rungs.map((rung) => rung.title).join(" → ")}`).join(" · ")}</p>
      </article>
    </div>
  );
}

export function NoticePrefs() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  const pref = data.noticePrefs.find((row) => row.userId === user.id) ?? defaultNoticePref(user.id);
  const fields: { key: keyof typeof pref; label: string }[] = [
    { key: "inApp", label: "In-app" },
    { key: "email", label: "Email" },
    { key: "assessments", label: "Assessment reminders" },
    { key: "approvals", label: "Approval reminders" },
    { key: "training", label: "Training reminders" },
    { key: "development", label: "Development milestones" },
    { key: "succession", label: "Succession reviews" },
    { key: "subscription", label: "Subscription notices" },
  ];
  return (
    <form className="suite-card" onSubmit={async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      await run(await saveNoticePrefAction({
        inApp: form.get("inApp") === "on",
        email: form.get("email") === "on",
        assessments: form.get("assessments") === "on",
        approvals: form.get("approvals") === "on",
        training: form.get("training") === "on",
        development: form.get("development") === "on",
        succession: form.get("succession") === "on",
        subscription: form.get("subscription") === "on",
      }));
    }}>
      <h2 className="font-semibold">Notification preferences</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">Email is recorded as a preference. This workspace does not send mail yet. In-app notices still arrive when the preference is on.</p>
      <div className="mt-3 flex flex-wrap gap-3 text-sm">
        {fields.map((field) => (
          <label key={field.key} className="inline-flex items-center gap-2">
            <input type="checkbox" name={field.key} defaultChecked={Boolean(pref[field.key])} />
            {field.label}
          </label>
        ))}
      </div>
      <button className="btn slim mt-3">Save preferences</button>
      {error && <p className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
    </form>
  );
}

export function StructureExtras() {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  if (!can(user.role, "org.manage")) return null;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="suite-card">
        <h2 className="font-semibold">Job families and grades</h2>
        <ul className="mt-2 space-y-1 text-sm">{data.families.map((family) => <li key={family.id}><span className="font-semibold">{family.name}.</span> {family.description}</li>)}</ul>
        <ul className="mt-2 space-y-1 text-sm text-[var(--muted)]">{data.grades.map((grade) => <li key={grade.id}>{grade.name} · level {grade.level}</li>)}</ul>
        <form className="mt-3 grid gap-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await run(await addFamilyAction(String(form.get("name")), String(form.get("description"))));
        }}>
          <input className="field" name="name" placeholder="New job family" aria-label="Job family" />
          <input className="field" name="description" placeholder="What this family covers" aria-label="Family description" />
          <button className="btn slim w-fit">Add family</button>
        </form>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await run(await addGradeAction(String(form.get("name")), Number(form.get("level")), String(form.get("familyId"))));
        }}>
          <input className="field max-w-[10rem]" name="name" placeholder="Grade name" aria-label="Grade name" />
          <input className="field max-w-[6rem]" name="level" type="number" min={1} defaultValue={1} aria-label="Level" />
          <select className="field max-w-xs" name="familyId" aria-label="Family">{data.families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}</select>
          <button className="btn ghost slim">Add grade</button>
        </form>
        {error && <p className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
      </section>
      <section className="suite-card text-sm">
        <h2 className="font-semibold">Build the tree without a software change</h2>
        <p className="mt-2 text-[var(--muted)]">Departments, divisions, units, branches, regional offices, and teams are kinds on the same tree. Add one from the tools tab. Reporting lines follow the lead on each unit and the supervisor on each employee.</p>
      </section>
    </div>
  );
}

export function TransferForm({ personId }: { personId: string }) {
  const { data, user } = useWorkspace();
  const { error, run } = useSave();
  if (!can(user.role, "people.edit")) return null;
  return (
    <form className="mt-4 grid gap-2" onSubmit={async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      await run(await transferPersonAction(personId, String(form.get("unitId")), String(form.get("title"))));
    }}>
      <h3 className="font-semibold">Transfer</h3>
      <select className="field" name="unitId" aria-label="Transfer to">{data.units.filter((unit) => !unit.archived).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select>
      <input className="field" name="title" placeholder="New title, if it changes" aria-label="New title" />
      <button className="btn slim w-fit">Record transfer</button>
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      <p className="text-xs text-[var(--muted)]">A transfer updates the record and opens a pending promotion line. It does not appoint the person.</p>
    </form>
  );
}
