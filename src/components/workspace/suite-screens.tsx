"use client";

import Link from "next/link";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Gauge,
  GraduationCap,
  Library,
  Pencil,
  PieChart,
  Plus,
  Route,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { addDevelopmentPlanAction, deleteEntriesAction, deleteEntryAction } from "@/lib/actions";
import { PromotionCard, PromotionLetterModal } from "@/components/workspace/promotion-letter-modal";
import { optimizeImageFileToDataUrl } from "@/lib/image-client";
import { AuthenticatorCard } from "@/components/workspace/mfa-card";
import {
  acknowledgeOrgPolicyAction,
  addCompetencyAction,
  addDevelopmentFeedbackAction,
  addFamilyAction,
  addGradeAction,
  decideAssessmentAction,
  deleteOrgPolicyAction,
  enrolTrainingAction,
  markAttendanceAction,
  rankSuccessorAction,
  saveAssessmentAction,
  saveCourseAction,
  saveCycleAction,
  saveNoticePrefAction,
  saveOrgMediaAction,
  saveOrgPolicyAction,
  saveOrgSettingsAction,
  savePathAction,
  savePositionAction,
  setHatsAction,
  setReadinessAction,
  transferPersonAction,
  unenrolTrainingAction,
} from "@/lib/suite-actions";
import { can, permissionsFor } from "@/lib/permissions";
import { activePeopleInScope, directReports, fullName, todayIso } from "@/lib/scope";
import { rolesInScope } from "@/lib/cascade";
import { formatScore, gradeFromScore, rag, weightedScore } from "@/lib/performance-engine";
import { HAT_LABEL, canApprovePlan, canEditSuite, canReviewPlan, competencyGaps, defaultNoticePref, hatsFor, isDirectSuccessionApprover, successionConflicts } from "@/lib/suite";
import { successionHealth } from "@/lib/succession-engine";
import { motion } from "framer-motion";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { EditableOrgCoverFrame } from "@/components/workspace/org-cover-frame";
import { displayFinancialYear, resolveAutoFinancialYearStart, resolveAutoPlanningPeriod } from "@/lib/fiscal-year";
import { Bars, Donut, Face, HBars, HqArt, LineTabs, Modal, PageHead, Panel, ProgressBar, SparkRing, StatTiles, initials } from "@/components/workspace/console";
import { useProfile } from "@/components/workspace/person-sheet";
import { ExportMenu } from "@/components/workspace/export-menu";
import { Stage } from "@/components/workspace/stage";
import { useWorkspace } from "@/components/workspace/state";
import type { Assessment, CycleIndicator, CycleIndicatorCategory, OrgHat, OrgPolicy, OrgPolicyCategory, OrgSettings, Snapshot } from "@/lib/types";

const POLICY_CATEGORY_LABEL: Record<OrgPolicyCategory, string> = {
  hr_conduct: "HR & Conduct",
  leave_attendance: "Leave & Attendance",
  succession_promotion: "Succession & Promotion",
  performance_tasks: "Performance & Tasks",
  security_confidentiality: "Security & Confidentiality",
  operations_governance: "Operations & Governance",
};

const POLICY_AUDIENCE_LABEL: Record<OrgPolicy["audience"], string> = {
  all: "All Staff",
  managers: "Managers & Superiors",
  hr_exec: "HR & Executives",
};

const POLICY_TEMPLATES: Array<{
  title: string;
  category: OrgPolicyCategory;
  summary: string;
  body: string;
  audience: OrgPolicy["audience"];
}> = [
  {
    title: "Workplace Code of Conduct",
    category: "hr_conduct",
    summary: "Professional standards, ethics, respectful workplace behaviour, and conflict-of-interest disclosure.",
    body: "1. Purpose\nThis policy defines expected standards of integrity, respect, and professional accountability across all branches and departments.\n\n2. Core Standards\n- Treat colleagues, clients, and partners with dignity and fairness.\n- Disclose any real or perceived conflict of interest to HR immediately.\n- Protect company assets and report safety or ethical concerns through approved channels.\n\n3. Compliance\nAll employees are expected to review and acknowledge this policy annually.",
    audience: "all",
  },
  {
    title: "Leave & Attendance Governance",
    category: "leave_attendance",
    summary: "Notice timelines, approval workflow, handover expectations, and absence documentation.",
    body: "1. Leave Requests\nSubmit annual leave requests through the platform at least 7 working days in advance for supervisor approval.\n\n2. Handover & Continuity\nBefore departing on approved leave, assign an acting coverage contact and update pending tasks on the platform.\n\n3. Emergency & Sick Leave\nNotify your immediate supervisor as early as possible on the first day of absence and upload supporting records where required.",
    audience: "all",
  },
  {
    title: "Succession & Internal Mobility Policy",
    category: "succession_promotion",
    summary: "Transparent readiness criteria, task evidence, assessment calibration, and committee approval.",
    body: "1. Evidence-Based Readiness\nSuccession nominations are grounded in documented platform activity: completed tasks, performance assessments, learning completions, and role readiness.\n\n2. Fair Selection\nFinal shortlists are reviewed by leadership or the Succession Committee before any formal appointment.\n\n3. Confidentiality\nSuccession deliberations and readiness scores are strictly confidential to authorised reviewers.",
    audience: "managers",
  },
  {
    title: "Information Security & Confidentiality",
    category: "security_confidentiality",
    summary: "Account security, workspace data isolation, credential handling, and breach reporting.",
    body: "1. Account Protection\nNever share login credentials or personal portal links. Enable multi-factor authentication where available and lock unattended workstations.\n\n2. Data Confidentiality\nEmployee records, compensation, performance ratings, and succession plans must not be exported or shared with unauthorised third parties.\n\n3. Incident Reporting\nReport suspected unauthorised access or data exposure to the Organisation Administrator immediately.",
    audience: "all",
  },
];

const BAND: Record<string, string> = {
  ready_now: "Ready now",
  ready_1_2: "Ready in 1–2 years",
  ready_3_5: "Ready in 3–5 years",
  not_ready: "Not currently ready",
};

function useSave() {
  const { setData } = useWorkspace();
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!savedMsg) return;
    const t = window.setTimeout(() => setSavedMsg(""), 5000);
    return () => window.clearTimeout(t);
  }, [savedMsg]);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(""), 6000);
    return () => window.clearTimeout(t);
  }, [error]);

  async function run(
    pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }> | { ok: boolean; error?: string; snapshot?: Snapshot },
    message = "Saved.",
  ) {
    setBusy(true);
    setError("");
    setSavedMsg("");
    try {
      const result = await pending;
      if (!result.ok || !result.snapshot) {
        setError(result.error ?? "Could not save.");
        setSavedMsg("");
        return false;
      }
      setError("");
      setData(result.snapshot);
      setSavedMsg(message);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed. Please try again.");
      setSavedMsg("");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { error, savedMsg, busy, run };
}

export function OrganisationScreen() {
  const { data, user, orgName, orgLogo, orgCover } = useWorkspace();
  const openProfile = useProfile();
  const { error, savedMsg, busy, run } = useSave();
  const settings: OrgSettings = data.tenant.settings ?? {
    type: "Organisation",
    industry: data.tenant.sectorLabel || "General",
    contactEmail: "",
    contactPhone: "",
    locations: [data.tenant.country || "Headquarters"],
    financialYearStart: resolveAutoFinancialYearStart(undefined),
    planningPeriod: resolveAutoPlanningPeriod(undefined),
    approvalOwner: "executive",
    retentionYears: 7,
    assessmentMethod: "Each position keeps its own evidence.",
  };
  const edit = can(user.role, "org.settings") || user.role === "institution_admin";
  const canManagePolicies = edit || user.role === "hr";
  const [tab, setTab] = useState("profile");
  const [mediaError, setMediaError] = useState("");
  const [policyQuery, setPolicyQuery] = useState("");
  const [policyCategoryFilter, setPolicyCategoryFilter] = useState<string>("all");
  const [policyStatusFilter, setPolicyStatusFilter] = useState<string>("all");
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<OrgPolicy | null>(null);
  const [policyDraft, setPolicyDraft] = useState<{
    title: string;
    category: OrgPolicyCategory;
    summary: string;
    body: string;
    version: string;
    effectiveDate: string;
    status: OrgPolicy["status"];
    audience: OrgPolicy["audience"];
    requiresAcknowledgement: boolean;
  }>({
    title: "",
    category: "hr_conduct",
    summary: "",
    body: "",
    version: "v1.0",
    effectiveDate: todayIso(),
    status: "published",
    audience: "all",
    requiresAcknowledgement: true,
  });
  const [policyBusyId, setPolicyBusyId] = useState<string | null>(null);
  const [policySaving, setPolicySaving] = useState(false);
  const [expandedAckId, setExpandedAckId] = useState<string | null>(null);
  const [addingMethod, setAddingMethod] = useState(false);
  const [newMethodText, setNewMethodText] = useState("");
  const [methodBusy, setMethodBusy] = useState(false);

  const savedAssessmentMethods = useMemo(() => {
    const list = (settings.assessmentMethods ?? []).map((item) => item.trim()).filter(Boolean);
    if (list.length > 0) return list;
    return settings.assessmentMethod?.trim() ? [settings.assessmentMethod.trim()] : [];
  }, [settings.assessmentMethod, settings.assessmentMethods]);

  async function addAssessmentMethod(rawText?: string) {
    const value = (rawText ?? newMethodText).trim();
    if (!value) return;
    if (savedAssessmentMethods.some((m) => m.toLowerCase() === value.toLowerCase())) {
      setNewMethodText("");
      setAddingMethod(false);
      return;
    }
    setMethodBusy(true);
    try {
      const nextMethods = [...savedAssessmentMethods, value];
      const ok = await run(
        await saveOrgSettingsAction({
          ...settings,
          assessmentMethod: nextMethods[0] ?? value,
          assessmentMethods: nextMethods,
        }),
        "Assessment method added.",
      );
      if (ok) {
        setNewMethodText("");
        setAddingMethod(false);
      }
    } finally {
      setMethodBusy(false);
    }
  }

  async function removeAssessmentMethod(index: number) {
    if (savedAssessmentMethods.length <= 1) return;
    setMethodBusy(true);
    try {
      const nextMethods = savedAssessmentMethods.filter((_, i) => i !== index);
      await run(
        await saveOrgSettingsAction({
          ...settings,
          assessmentMethod: nextMethods[0] ?? "",
          assessmentMethods: nextMethods,
        }),
        "Assessment method removed.",
      );
    } finally {
      setMethodBusy(false);
    }
  }

  const allPolicies = useMemo(() => settings.policies ?? [], [settings.policies]);
  const activeOrgUsers = useMemo(
    () => data.users.filter((u) => !u.platformRole && !u.blocked),
    [data.users],
  );
  const visiblePolicies = useMemo(() => {
    const isManager = ["institution_admin", "hr", "regional_director", "branch_manager", "supervisor"].includes(user.role);
    const isHrExec = ["institution_admin", "hr", "auditor"].includes(user.role);
    const q = policyQuery.trim().toLowerCase();
    return allPolicies.filter((p) => {
      if (!canManagePolicies) {
        if (p.status !== "published") return false;
        if (p.audience === "hr_exec" && !isHrExec) return false;
        if (p.audience === "managers" && !isManager) return false;
      } else if (policyStatusFilter !== "all" && p.status !== policyStatusFilter) {
        return false;
      }
      if (policyCategoryFilter !== "all" && p.category !== policyCategoryFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.summary} ${p.body} ${p.version} ${POLICY_CATEGORY_LABEL[p.category]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allPolicies, canManagePolicies, policyCategoryFilter, policyQuery, policyStatusFilter, user.role]);

  function openNewPolicyModal(template?: (typeof POLICY_TEMPLATES)[number]) {
    setEditingPolicy(null);
    setPolicyDraft({
      title: template?.title ?? "",
      category: template?.category ?? "hr_conduct",
      summary: template?.summary ?? "",
      body: template?.body ?? "",
      version: "v1.0",
      effectiveDate: todayIso(),
      status: "published",
      audience: template?.audience ?? "all",
      requiresAcknowledgement: true,
    });
    setPolicyModalOpen(true);
  }

  function openEditPolicyModal(policy: OrgPolicy) {
    setEditingPolicy(policy);
    setPolicyDraft({
      title: policy.title,
      category: policy.category,
      summary: policy.summary,
      body: policy.body,
      version: policy.version,
      effectiveDate: policy.effectiveDate,
      status: policy.status,
      audience: policy.audience,
      requiresAcknowledgement: policy.requiresAcknowledgement,
    });
    setPolicyModalOpen(true);
  }

  function audienceCount(audience: OrgPolicy["audience"]) {
    if (audience === "hr_exec") {
      return activeOrgUsers.filter((u) => ["institution_admin", "hr", "auditor"].includes(u.role)).length;
    }
    if (audience === "managers") {
      return activeOrgUsers.filter((u) =>
        ["institution_admin", "hr", "regional_director", "branch_manager", "supervisor"].includes(u.role),
      ).length;
    }
    return activeOrgUsers.length;
  }
  async function onMedia(file: File | undefined, kind: "logo" | "cover") {
    if (!file) return;
    setMediaError("");
    try {
      const dataUrl = await optimizeImageFileToDataUrl(file, kind);
      const saved = await run(
        saveOrgMediaAction(kind === "logo" ? { logoDataUrl: dataUrl } : { coverDataUrl: dataUrl }),
        kind === "logo" ? "Organisation logo updated." : "Cover photo updated.",
      );
      if (!saved) setMediaError("Could not save that image. Try a PNG, JPEG, or WebP file.");
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "Could not upload that image. Try a PNG, JPEG, or WebP file.");
    }
  }
  const staff = data.people.filter((person) => person.status !== "separated");
  const established = staff.map((person) => person.hiredOn).sort()[0]?.slice(0, 4) ?? "—";
  const contacts = data.users
    .filter((account) => !account.platformRole)
    .map((account) => ({ account, hats: hatsFor(data, account.id) }))
    .filter((row) => row.hats.some((hat) => ["org_admin", "hr_director", "hr_manager", "hr_officer", "executive"].includes(hat)))
    .slice(0, 4);

  return (
    <div className="console-page">
      <PageHead
        plain
        title="Organization"
        actions={edit ? <button type="button" className="btn" onClick={() => setTab("settings")}>Edit Profile</button> : undefined}
      />
      <LineTabs
        variant="underline"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "profile", label: "Profile" },
          { id: "settings", label: "Settings" },
          { id: "policies", label: "Policies" },
          { id: "branding", label: "Branding" },
        ]}
      />
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      {tab === "profile" && (
        <div className="aegis-org-profile">
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
            className="org-profile-card"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="org-badge-circle">
                {orgLogo ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={orgLogo} alt={orgName} className="h-full w-full object-cover" />
                ) : (
                  <Users size={22} />
                )}
              </div>
              {edit && (
                <div className="flex flex-wrap gap-1.5">
                  <label className="btn ghost slim text-xs">
                    <Camera size={13} /> Logo
                    <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void onMedia(file, "logo"); }} />
                  </label>
                  <label className="btn ghost slim text-xs">
                    <Building2 size={13} /> Cover
                    <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void onMedia(file, "cover"); }} />
                  </label>
                </div>
              )}
            </div>
            <h2 className="mt-4 text-3xl font-extrabold tracking-tight">{orgName}</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">{settings.industry}</p>

            <EditableOrgCoverFrame />

            {mediaError && <p className="mt-2 text-sm text-[var(--danger)]">{mediaError}</p>}

            <div className="mt-4">
              <span className="verified-pill">
                <CheckCircle2 size={15} /> Verified Organisation
              </span>
            </div>

            <dl className="profile-meta-dl mt-5">
              <div><dt>Established:</dt><dd>{established}</dd></div>
              <div><dt>Employees:</dt><dd>{staff.length.toLocaleString()}</dd></div>
              <div><dt>Departments / Units:</dt><dd>{data.units.filter((u) => !u.archived).length.toLocaleString()}</dd></div>
              <div><dt>Headquarters:</dt><dd>{settings.locations[0] ? `${settings.locations[0]}, ${data.tenant.country}` : data.tenant.country}</dd></div>
            </dl>
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="org-profile-card space-y-7"
          >
            <dl className="profile-meta-dl">
              <div><dt>Industry:</dt><dd>{settings.industry}</dd></div>
              <div><dt>Country:</dt><dd>{data.tenant.country}</dd></div>
              <div><dt>Financial Year:</dt><dd>{displayFinancialYear(settings.planningPeriod)}</dd></div>
            </dl>

            <div className="border-t border-[var(--line)] pt-5">
              <h3 className="mb-3 text-base font-bold">Key Contacts</h3>
              <div className="space-y-2">
                {contacts.map((row) => {
                  const person = data.people.find((p) => p.id === row.account.personId);
                  const isMe = row.account.id === user.id;
                  return (
                    <button
                      key={row.account.id}
                      type="button"
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-[color-mix(in_oklab,var(--primary)_5%,transparent)]"
                      onClick={() => person && openProfile(person.id)}
                    >
                      <Face name={row.account.displayName} src={row.account.avatarDataUrl || person?.avatarDataUrl} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          <span className="font-bold">{row.hats.map((hat) => HAT_LABEL[hat]).slice(0, 1)}</span>
                          <span className="text-[var(--muted)]"> — </span>
                          <span>{row.account.displayName}</span>
                        </p>
                        <p className="truncate text-xs text-[var(--muted)]">{row.account.email}</p>
                      </div>
                      <span className={isMe ? "pill ok" : "pill muted"}>{isMe ? "Online" : "Active"}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[var(--line)] pt-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold">Assessment Methods</h3>
                  <p className="text-xs text-[var(--muted)]">Methods used to evaluate staff readiness, competencies, and promotions.</p>
                </div>
                {canManagePolicies && (
                  <button
                    type="button"
                    className="btn slim"
                    onClick={() => setAddingMethod((open) => !open)}
                  >
                    <Plus size={14} /> Add New
                  </button>
                )}
              </div>

              {addingMethod && canManagePolicies && (
                <div className="mb-3 space-y-2 rounded-2xl border border-[var(--primary)]/30 bg-[color-mix(in_oklab,var(--primary)_5%,var(--surface))] p-3">
                  <label className="field-label">
                    New assessment method
                    <input
                      className="field"
                      value={newMethodText}
                      onChange={(e) => setNewMethodText(e.target.value)}
                      placeholder="e.g. 360-degree leadership feedback & competency panel review"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void addAssessmentMethod();
                        }
                      }}
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn slim"
                      disabled={methodBusy || !newMethodText.trim()}
                      onClick={() => void addAssessmentMethod()}
                    >
                      <Plus size={13} /> {methodBusy ? "Saving…" : "Save Method"}
                    </button>
                    <button
                      type="button"
                      className="btn ghost slim"
                      disabled={methodBusy}
                      onClick={() => {
                        setAddingMethod(false);
                        setNewMethodText("");
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <ul className="space-y-2">
                {savedAssessmentMethods.map((method, idx) => (
                  <li
                    key={`${method}-${idx}`}
                    className="flex items-start justify-between gap-2.5 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] px-3 py-2.5 text-sm"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <ClipboardCheck size={16} className="mt-0.5 shrink-0 text-[var(--primary)]" />
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--ink)]">{method}</p>
                        {idx === 0 && (
                          <span className="mt-1 inline-block rounded-full bg-[var(--primary)]/12 px-2 py-0.5 text-[0.66rem] font-semibold text-[var(--primary)]">
                            Primary method
                          </span>
                        )}
                      </div>
                    </div>
                    {canManagePolicies && savedAssessmentMethods.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn shrink-0 text-[var(--muted)] hover:text-[var(--danger)]"
                        title="Remove assessment method"
                        disabled={methodBusy}
                        onClick={() => void removeAssessmentMethod(idx)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-[var(--line)] pt-5">
              <h3 className="mb-3 text-base font-bold">Security & Compliance</h3>
              <ul className="space-y-1.5">
                <li className="compliance-item">
                  <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                  <span>
                    <b>Record Retention Policy</b> — Active ({settings.retentionYears} years audited)
                  </span>
                </li>
                <li className="compliance-item">
                  <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                  <span>
                    <b>Succession Plan Governance</b> — {settings.approvalOwner === "committee" ? "Succession Committee" : "Executive Management"} (In Force)
                  </span>
                </li>
                <li className="compliance-item">
                  <ShieldCheck size={18} className="shrink-0 text-[#0E7A40]" />
                  <span>
                    <b>Session & Audit Protection</b> — Active ({data.platformConfig.sessionMinutes}m timeout · SHA-256 chain)
                  </span>
                </li>
              </ul>
            </div>
          </motion.section>
        </div>
      )}
      {tab === "policies" && (
        <div className="space-y-5">
          <div className="policy-grid">
            <Panel title="How decisions are made">
              <ul className="space-y-1.5 text-sm">
                {savedAssessmentMethods.map((method, idx) => (
                  <li key={`pol-method-${idx}`} className="flex items-start gap-2">
                    <ClipboardCheck size={15} className="mt-0.5 shrink-0 text-[var(--primary)]" />
                    <span>{method}</span>
                  </li>
                ))}
              </ul>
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

          <Panel
            title="Organisation Policies & Governance Handbook"
            extra={
              <div className="flex flex-wrap items-center gap-2">
                {visiblePolicies.length > 0 && (
                  <ExportMenu
                    getData={() => ({
                      filename: `${orgName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-policies`,
                      sheetName: "Policies",
                      title: `${orgName} — Organisation Policies`,
                      headers: ["Policy", "Category", "Version", "Status", "Audience", "Effective Date", "Acknowledged"],
                      rows: visiblePolicies.map((p) => [
                        p.title,
                        POLICY_CATEGORY_LABEL[p.category],
                        p.version,
                        p.status,
                        POLICY_AUDIENCE_LABEL[p.audience],
                        p.effectiveDate,
                        `${(p.acknowledgedBy ?? []).length}/${Math.max(1, audienceCount(p.audience))}`,
                      ]),
                    })}
                  />
                )}
                {canManagePolicies && (
                  <button type="button" className="btn" onClick={() => openNewPolicyModal()}>
                    <Plus size={15} /> Add Policy
                  </button>
                )}
              </div>
            }
          >
            <p className="mb-3 text-sm text-[var(--muted)]">
              Published policies apply across the organisation and track staff acknowledgements in the audit ledger.
            </p>
            {error && <p className="mb-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">{error}</p>}

            <div className="mb-4 flex flex-wrap items-center gap-2.5">
              <div className="search-box w-full min-w-0 flex-1 sm:min-w-[220px]">
                <Search size={15} className="search-box-icon" />
                <input
                  type="search"
                  value={policyQuery}
                  onChange={(e) => setPolicyQuery(e.target.value)}
                  placeholder="Search policies by title, clause, or category…"
                />
              </div>
              <select
                className="field w-full sm:w-auto sm:min-w-[180px]"
                value={policyCategoryFilter}
                onChange={(e) => setPolicyCategoryFilter(e.target.value)}
                aria-label="Filter by category"
              >
                <option value="all">All categories</option>
                {(Object.keys(POLICY_CATEGORY_LABEL) as OrgPolicyCategory[]).map((cat) => (
                  <option key={cat} value={cat}>{POLICY_CATEGORY_LABEL[cat]}</option>
                ))}
              </select>
              {canManagePolicies && (
                <select
                  className="field w-auto min-w-[140px]"
                  value={policyStatusFilter}
                  onChange={(e) => setPolicyStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                >
                  <option value="all">All statuses</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              )}
            </div>

            {visiblePolicies.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-2)]/40 p-6 text-center">
                <FileText size={28} className="mx-auto text-[var(--muted)]" />
                <p className="mt-2 font-semibold">
                  {allPolicies.length === 0 ? "No organisation policies have been published yet" : "No policies match your current filter"}
                </p>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {canManagePolicies
                    ? "Create a custom policy or start from one of the governance templates below."
                    : "Published organisation policies from HR and leadership will appear here."}
                </p>
                {canManagePolicies && allPolicies.length === 0 && (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {POLICY_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.title}
                        type="button"
                        className="btn ghost slim text-xs"
                        onClick={() => openNewPolicyModal(tpl)}
                      >
                        <Plus size={13} /> {tpl.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {visiblePolicies.map((policy) => {
                  const acks = policy.acknowledgedBy ?? [];
                  const myAck = acks.find((row) => row.userId === user.id);
                  const targetCount = Math.max(1, audienceCount(policy.audience));
                  const ackPct = Math.min(100, Math.round((acks.length / targetCount) * 100));
                  const busy = policyBusyId === policy.id;
                  return (
                    <article
                      key={policy.id}
                      className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 transition hover:border-[var(--primary)]/40"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="pill muted">{POLICY_CATEGORY_LABEL[policy.category]}</span>
                            <span className={policy.status === "published" ? "pill ok" : policy.status === "draft" ? "pill warn" : "pill muted"}>
                              {policy.status === "published" ? "Published" : policy.status === "draft" ? "Draft" : "Archived"}
                            </span>
                            <span className="pill muted">{policy.version}</span>
                            <span className="text-xs text-[var(--muted)]">· {POLICY_AUDIENCE_LABEL[policy.audience]}</span>
                            <span className="text-xs text-[var(--muted)]">· Effective {policy.effectiveDate}</span>
                          </div>
                          <h3 className="mt-2 text-base font-bold">{policy.title}</h3>
                          {policy.summary && <p className="mt-1 text-sm text-[var(--muted)]">{policy.summary}</p>}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {policy.status === "published" && policy.requiresAcknowledgement && (
                            myAck ? (
                              <span className="pill ok inline-flex items-center gap-1">
                                <CheckCircle2 size={13} /> Acknowledged {myAck.at.slice(0, 10)}
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="btn slim"
                                disabled={busy}
                                onClick={async () => {
                                  setPolicyBusyId(policy.id);
                                  await run(acknowledgeOrgPolicyAction(policy.id), `Acknowledged "${policy.title}".`);
                                  setPolicyBusyId(null);
                                }}
                              >
                                <CheckCircle2 size={14} /> {busy ? "Recording…" : "Acknowledge Policy"}
                              </button>
                            )
                          )}
                          {canManagePolicies && (
                            <>
                              <button
                                type="button"
                                className="btn ghost slim"
                                onClick={() => openEditPolicyModal(policy)}
                              >
                                <Pencil size={13} /> Edit
                              </button>
                              <button
                                type="button"
                                className="btn ghost slim text-[var(--danger)]"
                                disabled={busy}
                                onClick={async () => {
                                  if (!(await confirmDialog(`Delete policy "${policy.title}"? This removes it from the organisation handbook.`))) return;
                                  setPolicyBusyId(policy.id);
                                  await run(deleteOrgPolicyAction(policy.id), `Deleted "${policy.title}".`);
                                  setPolicyBusyId(null);
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 rounded-xl border border-[var(--line)]/70 bg-[var(--surface-2)]/50 p-3.5 text-sm leading-relaxed whitespace-pre-line">
                        {policy.body}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--muted)]">
                        <span>
                          Last updated {policy.updatedAt.slice(0, 10)} by <b className="text-[var(--ink)]">{policy.updatedBy}</b>
                        </span>
                        {policy.requiresAcknowledgement && policy.status === "published" && (
                          <div className="flex items-center gap-2.5">
                            <div className="w-28">
                              <ProgressBar value={ackPct} />
                            </div>
                            <button
                              type="button"
                              className="font-semibold text-[var(--primary)] hover:underline"
                              onClick={() => setExpandedAckId(expandedAckId === policy.id ? null : policy.id)}
                            >
                              {acks.length} / {targetCount} acknowledged ({ackPct}%)
                            </button>
                          </div>
                        )}
                      </div>

                      {expandedAckId === policy.id && (
                        <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/30 p-3 text-xs">
                          <p className="font-semibold text-[var(--ink)]">Acknowledgements ({acks.length})</p>
                          {acks.length === 0 ? (
                            <p className="mt-1 text-[var(--muted)]">No staff have acknowledged this policy yet.</p>
                          ) : (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {acks.map((row) => (
                                <span key={row.userId} className="pill ok">
                                  {row.name} · {row.at.slice(0, 10)}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </Panel>

          {policyModalOpen && canManagePolicies && (
            <Modal
              title={editingPolicy ? `Edit Policy — ${editingPolicy.title}` : "Create Organisation Policy"}
              wide
              onClose={() => !policySaving && setPolicyModalOpen(false)}
            >
              <form
                className="grid gap-3 md:grid-cols-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  setPolicySaving(true);
                  const ok = await run(
                    saveOrgPolicyAction({
                      id: editingPolicy?.id,
                      ...policyDraft,
                    }),
                    editingPolicy ? `Updated "${policyDraft.title}".` : `Published "${policyDraft.title}".`,
                  );
                  setPolicySaving(false);
                  if (ok) {
                    setPolicyModalOpen(false);
                    setEditingPolicy(null);
                  }
                }}
              >
                {!editingPolicy && (
                  <div className="md:col-span-2">
                    <p className="mb-1.5 text-xs font-semibold text-[var(--muted)]">Quick templates (optional)</p>
                    <div className="flex flex-wrap gap-1.5">
                      {POLICY_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.title}
                          type="button"
                          className="btn ghost slim text-xs"
                          onClick={() =>
                            setPolicyDraft((prev) => ({
                              ...prev,
                              title: tpl.title,
                              category: tpl.category,
                              summary: tpl.summary,
                              body: tpl.body,
                              audience: tpl.audience,
                            }))
                          }
                        >
                          {tpl.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className="field-label md:col-span-2">
                  Policy title
                  <input
                    className="field"
                    required
                    minLength={3}
                    placeholder="e.g. Leave & Attendance Governance"
                    value={policyDraft.title}
                    onChange={(e) => setPolicyDraft((prev) => ({ ...prev, title: e.target.value }))}
                  />
                </label>

                <label className="field-label">
                  Category
                  <select
                    className="field"
                    value={policyDraft.category}
                    onChange={(e) => setPolicyDraft((prev) => ({ ...prev, category: e.target.value as OrgPolicyCategory }))}
                  >
                    {(Object.keys(POLICY_CATEGORY_LABEL) as OrgPolicyCategory[]).map((cat) => (
                      <option key={cat} value={cat}>{POLICY_CATEGORY_LABEL[cat]}</option>
                    ))}
                  </select>
                </label>

                <label className="field-label">
                  Audience
                  <select
                    className="field"
                    value={policyDraft.audience}
                    onChange={(e) => setPolicyDraft((prev) => ({ ...prev, audience: e.target.value as OrgPolicy["audience"] }))}
                  >
                    <option value="all">All Staff</option>
                    <option value="managers">Managers &amp; Superiors</option>
                    <option value="hr_exec">HR &amp; Executives</option>
                  </select>
                </label>

                <label className="field-label">
                  Status
                  <select
                    className="field"
                    value={policyDraft.status}
                    onChange={(e) => setPolicyDraft((prev) => ({ ...prev, status: e.target.value as OrgPolicy["status"] }))}
                  >
                    <option value="published">Published (visible to target audience)</option>
                    <option value="draft">Draft (only HR &amp; Admins)</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="field-label">
                    Version
                    <input
                      className="field"
                      value={policyDraft.version}
                      onChange={(e) => setPolicyDraft((prev) => ({ ...prev, version: e.target.value }))}
                      placeholder="v1.0"
                    />
                  </label>
                  <label className="field-label">
                    Effective date
                    <input
                      className="field"
                      type="date"
                      value={policyDraft.effectiveDate}
                      onChange={(e) => setPolicyDraft((prev) => ({ ...prev, effectiveDate: e.target.value }))}
                    />
                  </label>
                </div>

                <label className="field-label md:col-span-2">
                  Short summary
                  <input
                    className="field"
                    placeholder="One-line overview of what this policy governs"
                    value={policyDraft.summary}
                    onChange={(e) => setPolicyDraft((prev) => ({ ...prev, summary: e.target.value }))}
                  />
                </label>

                <label className="field-label md:col-span-2">
                  Policy terms &amp; clauses
                  <textarea
                    className="field min-h-[180px]"
                    required
                    minLength={10}
                    placeholder="Write the organisation policy sections, rules, and compliance expectations..."
                    value={policyDraft.body}
                    onChange={(e) => setPolicyDraft((prev) => ({ ...prev, body: e.target.value }))}
                  />
                </label>

                <label className="md:col-span-2 flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={policyDraft.requiresAcknowledgement}
                    onChange={(e) => setPolicyDraft((prev) => ({ ...prev, requiresAcknowledgement: e.target.checked }))}
                  />
                  Require staff in the target audience to acknowledge this policy
                </label>

                {error && <p className="md:col-span-2 text-sm text-[var(--danger)]">{error}</p>}

                <div className="md:col-span-2 flex justify-end gap-2 pt-2">
                  <button type="button" className="btn ghost" disabled={policySaving} onClick={() => setPolicyModalOpen(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn" disabled={policySaving}>
                    {policySaving ? "Saving…" : editingPolicy ? "Save Policy Changes" : "Save & Publish Policy"}
                  </button>
                </div>
              </form>
            </Modal>
          )}
        </div>
      )}
      {tab === "branding" && (
        <div className="org-profile">
          <Panel>
            <EditableOrgCoverFrame className="!mt-0" imgClassName="!h-48" />
            <div className="profile-identity">
              {orgLogo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img className="org-logo" src={orgLogo} alt="" />
              ) : (
                <span className="org-logo grid place-items-center text-lg font-bold text-white" style={{ background: "var(--primary)" }}>
                  {initials(orgName)}
                </span>
              )}
              <h2 className="text-xl font-bold">{orgName}</h2>
              <p className="text-sm text-[var(--muted)]">{data.tenant.welcome}</p>
              {edit && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <label className="btn ghost slim text-xs cursor-pointer">
                    <Camera size={13} /> Change Logo
                    <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void onMedia(file, "logo"); }} />
                  </label>
                  <label className="btn ghost slim text-xs cursor-pointer">
                    <Building2 size={13} /> Change Cover
                    <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void onMedia(file, "cover"); }} />
                  </label>
                </div>
              )}
              {mediaError && <p className="mt-2 text-sm text-[var(--danger)]">{mediaError}</p>}
            </div>
          </Panel>
          <Panel title="Company Setup">
            <p className="text-sm text-[var(--muted)]">Colours, sidebar theme, fonts, system configuration, and the welcome line live in Company Setup. Changes update immediately for everyone in {orgName}.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/app/company-setup" className="btn">Open Company Setup</Link>
              {user.role === "institution_admin" && (
                <Link href="/app/white-label" className="btn ghost">White Labelling &amp; DNS</Link>
              )}
            </div>
          </Panel>
        </div>
      )}
      {tab === "settings" && (
      <form
        className="space-y-5"
        onSubmit={async (event) => {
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
            retirementAge: Math.max(45, Math.min(80, Number(form.get("retirementAge")) || 60)),
            assessmentMethod: String(form.get("method")).trim() || savedAssessmentMethods[0] || settings.assessmentMethod,
            assessmentMethods: (() => {
              const primary = String(form.get("method")).trim();
              const rest = savedAssessmentMethods.slice(1);
              return primary ? Array.from(new Set([primary, ...rest])) : savedAssessmentMethods;
            })(),
          };
          await run(await saveOrgSettingsAction(next), "Organisation settings saved.");
        }}
      >
        {/* Header Banner */}
        <div
          className="relative overflow-hidden rounded-3xl border border-[var(--line)] px-6 py-5 text-white shadow-sm"
          style={{
            background:
              "radial-gradient(420px 200px at 96% 10%, rgba(234, 145, 33, 0.38), transparent 60%), linear-gradient(135deg, #094F2A 0%, #0E7A40 60%, #11924D 100%)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-[#FEF3C7]">
                Organisation Configuration
              </p>
              <h2 className="display mt-1 text-xl font-extrabold text-white sm:text-2xl">
                {orgName} — Core Settings &amp; Governance
              </h2>
              <p className="mt-1 text-xs text-white/85 sm:text-sm">
                Manage Organisation Identity, Annual Cycle Schedule, Record Storage Rules, and Assessment Methods.
              </p>
            </div>
            {edit && (
              <button
                type="submit"
                className="btn shrink-0 !border-white/25 !bg-[#D76909] !text-white hover:!bg-[#EA9121]"
                disabled={busy}
              >
                <CheckCircle2 size={15} /> {busy ? "Saving…" : "Save Changes"}
              </button>
            )}
          </div>
        </div>

        {/* Section 1: Organisation Identity & Contact */}
        <section className="panel space-y-4">
          <div className="flex items-center gap-3 border-b border-[var(--line)] pb-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#0E7A40]/12 text-[#0E7A40] dark:text-[#4ADE80]">
              <Building2 size={18} />
            </span>
            <div>
              <h3 className="text-base font-bold text-[var(--ink)]">Organisation Identity &amp; Contact</h3>
              <p className="text-xs text-[var(--muted)]">
                Displayed on Official Reports, Succession Briefings, and Employee Directory Profiles.
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="field-label">
              Organisation Type
              <input className="field" name="type" defaultValue={settings.type} placeholder="e.g. Private Limited, Group of Companies, Public Institution" disabled={!edit} />
            </label>
            <label className="field-label">
              Industry Sector
              <input className="field" name="industry" defaultValue={settings.industry} placeholder="e.g. Financial Services, Technology, Healthcare" disabled={!edit} />
            </label>
            <label className="field-label">
              Contact Email
              <input className="field" type="email" name="email" defaultValue={settings.contactEmail} placeholder="info@organisation.com" disabled={!edit} />
            </label>
            <label className="field-label">
              Phone Number
              <input className="field" type="tel" name="phone" defaultValue={settings.contactPhone} placeholder="+233 ..." disabled={!edit} />
            </label>
            <label className="field-label md:col-span-2">
              Office Locations (Separated by Commas)
              <input className="field" name="locations" defaultValue={settings.locations.join(", ")} placeholder="Accra, Kumasi, Takoradi" disabled={!edit} />
            </label>
          </div>
        </section>

        {/* Section 2: Annual Cycle, Governance & Data Retention */}
        <section className="panel space-y-4">
          <div className="flex items-center gap-3 border-b border-[var(--line)] pb-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#D76909]/12 text-[#D76909] dark:text-[#EA9121]">
              <ShieldCheck size={18} />
            </span>
            <div>
              <h3 className="text-base font-bold text-[var(--ink)]">Annual Cycle &amp; Record Governance</h3>
              <p className="text-xs text-[var(--muted)]">
                Define When Your Operational Year Starts, Which Planning Year Is Active, Who Approves Succession Plans, and How Long Records Are Kept.
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4 space-y-1.5">
              <label className="field-label">
                Start Year
                <input
                  className="field bg-[var(--surface)]"
                  name="yearStart"
                  defaultValue={resolveAutoFinancialYearStart(settings.financialYearStart)}
                  placeholder="e.g. January or 2027"
                  disabled={!edit}
                />
              </label>
              <p className="text-[0.72rem] leading-relaxed text-[var(--muted)]">
                When your organisation&apos;s annual operating &amp; leave cycle starts. Rolls forward automatically at the start of every new calendar year.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4 space-y-1.5">
              <label className="field-label">
                Active Planning Cycle (Auto-Updates Yearly)
                <input
                  className="field bg-[var(--surface)]"
                  name="period"
                  defaultValue={resolveAutoPlanningPeriod(settings.planningPeriod)}
                  placeholder={`e.g. ${displayFinancialYear(undefined)} or ${resolveAutoPlanningPeriod(undefined)}`}
                  disabled={!edit}
                />
              </label>
              <p className="text-[0.72rem] leading-relaxed text-[var(--muted)]">
                Automatically advances to the new financial year every January 1st (currently <strong>{resolveAutoPlanningPeriod(settings.planningPeriod)}</strong>). Shown on dashboards, reports, and appraisals.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4 space-y-1.5">
              <label className="field-label">
                Succession Plan Approval Authority
                <select className="field bg-[var(--surface)]" name="owner" defaultValue={settings.approvalOwner} disabled={!edit}>
                  <option value="executive">Executive Management</option>
                  <option value="committee">Succession Committee</option>
                </select>
              </label>
              <p className="text-[0.72rem] leading-relaxed text-[var(--muted)]">
                Decides whether final succession plans are signed off by <strong>Executive Management</strong> or a dedicated <strong>Succession Committee</strong>.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4 space-y-1.5">
              <label className="field-label">
                Record Storage Duration (Years)
                <input
                  className="field bg-[var(--surface)]"
                  name="retention"
                  type="number"
                  min={1}
                  max={25}
                  defaultValue={settings.retentionYears}
                  disabled={!edit}
                />
              </label>
              <p className="text-[0.72rem] leading-relaxed text-[var(--muted)]">
                How many years employee records, appraisals, leave history, and audit logs are safely archived for compliance (standard is <strong>7 years</strong>).
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4 space-y-1.5 md:col-span-2">
              <label className="field-label">
                Statutory Retirement Age (Years)
                <input
                  className="field bg-[var(--surface)] max-w-[14rem]"
                  name="retirementAge"
                  type="number"
                  min={45}
                  max={80}
                  defaultValue={settings.retirementAge ?? 60}
                  disabled={!edit}
                />
              </label>
              <p className="text-[0.72rem] leading-relaxed text-[var(--muted)]">
                Used to automatically calculate each employee&apos;s retirement month &amp; year from their Date of Birth and trigger early alerts for legacy holders approaching retirement (standard in Ghana is <strong>60 years</strong>).
              </p>
            </div>
          </div>
        </section>

        {/* Section 3: Assessment Methods */}
        <section className="panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3.5">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#0E7A40]/12 text-[#0E7A40] dark:text-[#4ADE80]">
                <ClipboardCheck size={18} />
              </span>
              <div>
                <h3 className="text-base font-bold text-[var(--ink)]">Assessment Methods</h3>
                <p className="text-xs text-[var(--muted)]">
                  Define the Evaluation Frameworks Used to Assess Staff Readiness and Competency.
                </p>
              </div>
            </div>
            {edit && (
              <button
                type="button"
                className="btn ghost slim"
                onClick={() => setAddingMethod((open) => !open)}
              >
                <Plus size={14} /> Add New
              </button>
            )}
          </div>

          <div className="space-y-3">
            <label className="field-label" htmlFor="org-primary-assessment-method">
              Primary Assessment Method
              <textarea
                id="org-primary-assessment-method"
                className="field"
                rows={2}
                name="method"
                defaultValue={settings.assessmentMethod}
                disabled={!edit}
              />
            </label>

            {addingMethod && edit && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--primary)]/30 bg-[color-mix(in_oklab,var(--primary)_5%,var(--surface))] p-3">
                <input
                  className="field min-w-[200px] flex-1"
                  value={newMethodText}
                  onChange={(e) => setNewMethodText(e.target.value)}
                  placeholder="Enter another assessment method (e.g. Competency Panel Interview)"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void addAssessmentMethod();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn slim"
                  disabled={methodBusy || !newMethodText.trim()}
                  onClick={() => void addAssessmentMethod()}
                >
                  <Plus size={13} /> Save Method
                </button>
              </div>
            )}

            {savedAssessmentMethods.length > 1 && (
              <div className="space-y-2 pt-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Additional Assessment Methods ({savedAssessmentMethods.length - 1})
                </p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {savedAssessmentMethods.slice(1).map((method, idx) => (
                    <li
                      key={`set-method-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 px-3.5 py-2.5 text-sm"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <ClipboardCheck size={14} className="shrink-0 text-[#0E7A40]" />
                        <span className="truncate font-medium">{method}</span>
                      </span>
                      {edit && (
                        <button
                          type="button"
                          className="icon-btn shrink-0 text-[var(--muted)] hover:text-[var(--danger)]"
                          title="Remove assessment method"
                          disabled={methodBusy}
                          onClick={() => void removeAssessmentMethod(idx + 1)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        {error && (
          <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-[var(--danger)]">
            {error}
          </p>
        )}

        {edit && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 py-3.5 shadow-xs">
            <p className="text-xs text-[var(--muted)]">
              Changes apply immediately across {orgName}&apos;s profile, reports, and succession cycles.
            </p>
            <button type="submit" className="btn" disabled={busy}>
              <CheckCircle2 size={15} /> {busy ? "Saving…" : "Save Organisation Settings"}
            </button>
          </div>
        )}
      </form>
      )}
    </div>
  );
}

export function PositionsScreen() {
  const { data, user, orgName, tx } = useWorkspace();
  const { error, savedMsg, busy, run } = useSave();
  const roles = rolesInScope(data, user);
  const [query, setQuery] = useState("");
  const [criticality, setCriticality] = useState("all");
  const [desk, setDesk] = useState("all");
  const [open, setOpen] = useState(roles[0]?.id ?? "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const edit = can(user.role, "succession.edit");
  const filtered = roles.filter((role) => {
    const hay = `${role.title} ${role.criticality ?? ""} ${role.description ?? ""}`.toLowerCase();
    if (query && !hay.includes(query.trim().toLowerCase())) return false;
    if (criticality !== "all" && (role.criticality ?? "operational") !== criticality) return false;
    if (desk === "strategic" && (role.criticality ?? "operational") !== "strategic" && role.impact < 4) return false;
    if (desk === "risk" && !(role.impact >= 3 && !role.successors.some((row) => row.readiness === "ready_now"))) return false;
    return true;
  });
  const validSelected = selectedIds.filter((id) => filtered.some((r) => r.id === id));
  const selected = roles.find((role) => role.id === open) ?? filtered[0];
  const strategic = roles.filter((role) => (role.criticality ?? "operational") === "strategic" || role.impact >= 4).length;
  const covered = roles.filter((role) => role.successors.some((row) => row.readiness === "ready_now")).length;
  const atRisk = roles.filter((role) => role.impact >= 3 && !role.successors.some((row) => row.readiness === "ready_now")).length;
  const [adding, setAdding] = useState(false);
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Briefcase size={22} />}
        title="Position & Strategic Roles"
        subtitle="A Position Can Exist Without a Succession Plan. Strategic Roles Carry Their Own Requirements."
        actions={(
          <>
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-positions`,
                sheetName: "Positions",
                headers: ["Position", "Criticality", "Holder", "Department", "Impact", "Vacancy", "Risk Score", "Bench", "Status"],
                rows: filtered.map((role) => {
                  const safe = role.successors.some((row) => row.readiness === "ready_now");
                  const holder = data.people.find((p) => p.id === role.holderId);
                  return [
                    role.title,
                    role.criticality ?? "operational",
                    holder ? fullName(holder) : "Vacant",
                    data.units.find((u) => u.id === role.unitId)?.name ?? "",
                    role.impact,
                    role.vacancy,
                    `${role.impact * role.vacancy}/25`,
                    role.successors.length,
                    safe ? "Covered" : "At Risk",
                  ];
                }),
              })}
            />
            {edit && <button type="button" className="btn" onClick={() => setAdding(true)}>{tx("+ Add Position")}</button>}
          </>
        )}
      />
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      <StatTiles items={[
        { label: "Total Positions", value: String(roles.length), tone: "blue" },
        { label: "Strategic Roles", value: String(strategic), tone: "red" },
        { label: "Coverage", value: roles.length ? `${Math.round((covered / roles.length) * 100)}%` : "—", tone: "green" },
        { label: "At Risk", value: String(atRisk), tone: "amber" },
      ]} />
      <LineTabs value={desk} onChange={setDesk} tabs={[{ id: "all", label: "All Positions" }, { id: "strategic", label: "Strategic" }, { id: "risk", label: "At Risk" }]} />
      <div className="filter-row">
        <input className="field max-w-xs" placeholder="Search positions" aria-label="Search positions" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select className="field max-w-xs" aria-label="Criticality" value={criticality} onChange={(event) => setCriticality(event.target.value)}>
          <option value="all">All criticality</option>
          <option value="strategic">Strategic</option>
          <option value="operational">Operational</option>
          <option value="specialist">Specialist</option>
        </select>
      </div>
      {edit && filtered.length > 0 && (
        <BulkActionBar
          selectedCount={validSelected.length}
          totalCount={filtered.length}
          allSelected={validSelected.length === filtered.length}
          onToggleAll={() => setSelectedIds(validSelected.length === filtered.length ? [] : filtered.map((r) => r.id))}
          onClear={() => setSelectedIds([])}
          deleting={deleting}
          onDelete={async () => {
            if (!(await confirmDialog(`Delete ${validSelected.length} position(s)?`))) return;
            setDeleting(true);
            await run(deleteEntriesAction("position", validSelected), "Positions deleted.");
            setDeleting(false);
            setSelectedIds([]);
          }}
        />
      )}
      <div className="suite-split">
        <div className="suite-card overflow-auto">
          <table className="data-table">
            <thead><tr>{edit && <th style={{ width: 36 }} aria-label="Select" />}<th>Position</th><th>Holder</th><th>Department</th><th>Risk Score</th><th>Bench</th><th>Status</th>{edit && <th />}</tr></thead>
            <tbody>
              {filtered.map((role) => {
                const safe = role.successors.some((row) => row.readiness === "ready_now");
                const holder = data.people.find((p) => p.id === role.holderId);
                const riskPct = Math.round(((role.impact * role.vacancy) / 25) * 100);
                return (
                  <tr key={role.id} className={selected?.id === role.id ? "is-on is-click" : "is-click"} onClick={() => setOpen(role.id)}>
                    {edit && (
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded accent-[var(--primary)]"
                          checked={validSelected.includes(role.id)}
                          onChange={() => setSelectedIds((prev) => prev.includes(role.id) ? prev.filter((id) => id !== role.id) : [...prev, role.id])}
                          aria-label={`Select ${role.title}`}
                        />
                      </td>
                    )}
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
                    {edit && (
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="icon-btn grid"
                          aria-label={`Delete ${role.title}`}
                          onClick={async () => {
                            if (await confirmDialog(`Delete position "${role.title}"?`)) {
                              void run(deleteEntryAction("position", role.id), "Position deleted.");
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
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
          const formEl = event.currentTarget;
          const form = new FormData(formEl);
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
          }), "Position saved.");
          if (saved) {
            formEl.reset();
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
          <input className="field md:col-span-2" name="replacement" placeholder="How the strategic role would be covered" aria-label="Replacement" />
          <button type="submit" className="btn w-fit" disabled={busy}>{busy ? "Saving…" : "Save position"}</button>
        </form>
        </Modal>
      )}
    </div>
  );
}

export function CompetencyScreen() {
  const { data, user, orgName, tx } = useWorkspace();
  const { error, savedMsg, busy, run } = useSave();
  const [category, setCategory] = useState("all");
  const [tab, setTab] = useState("competencies");
  const [adding, setAdding] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const categories = [...new Set(data.competencies.map((item) => item.category))];
  const rows = data.competencies.filter((item) => category === "all" || item.category === category);
  const validSelected = selectedIds.filter((id) => rows.some((r) => r.id === id));
  const gaps = useMemo(() => competencyGaps(data).slice(0, 8), [data]);
  const edit = canEditSuite(data, user);
  const linked = data.roles.filter((role) => (role.requirements ?? []).some((item) => item.kind === "competency")).length;
  function levelFor(key: string, name: string) {
    const match = data.roles.flatMap((role) => role.requirements ?? []).find((item) => item.key === key || item.label === name);
    return match?.required ?? "advanced";
  }
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Library size={22} />}
        title="Required Competencies"
        subtitle="Basic, Intermediate, Advanced, or Expert"
        actions={(
          <>
            <ExportMenu
              getData={() =>
                tab === "requirements"
                  ? {
                      filename: `${orgName}-position-requirements`,
                      sheetName: "Requirements",
                      headers: ["Position", "Requirement", "Kind", "Required Level", "Weight"],
                      rows: data.roles.flatMap((role) => (role.requirements ?? []).map((item) => [role.title, item.label, item.kind, item.required, item.weight])),
                    }
                  : {
                      filename: `${orgName}-competencies`,
                      sheetName: "Competencies",
                      headers: ["Competency", "Category", "Level", "Description"],
                      rows: rows.map((item) => [item.name, item.category, levelFor(item.key, item.name), item.description]),
                    }
              }
            />
            {edit && <button type="button" className="btn" onClick={() => setAdding(true)}>{tx("+ Add Competency")}</button>}
          </>
        )}
      />
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      <LineTabs value={tab} onChange={setTab} tabs={[
        { id: "competencies", label: "Competencies" },
        { id: "categories", label: "Categories" },
        { id: "levels", label: "Levels" },
        { id: "requirements", label: "Requirements" },
      ]} />
      <StatTiles items={[
        { label: "Total Competencies", value: String(data.competencies.length), tone: "blue" },
        { label: "Categories", value: String(categories.length), tone: "teal" },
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
      {edit && rows.length > 0 && (
        <BulkActionBar
          selectedCount={validSelected.length}
          totalCount={rows.length}
          allSelected={validSelected.length === rows.length}
          onToggleAll={() => setSelectedIds(validSelected.length === rows.length ? [] : rows.map((r) => r.id))}
          onClear={() => setSelectedIds([])}
          deleting={deleting}
          onDelete={async () => {
            if (!(await confirmDialog(`Delete ${validSelected.length} competenc${validSelected.length === 1 ? "y" : "ies"}?`))) return;
            setDeleting(true);
            await run(deleteEntriesAction("competency", validSelected), "Competencies deleted.");
            setDeleting(false);
            setSelectedIds([]);
          }}
        />
      )}
      <div className="suite-card overflow-auto">
        <table className="data-table">
          <thead><tr>{edit && <th style={{ width: 36 }} aria-label="Select" />}<th>Competency</th><th>Category</th><th>Level</th><th>Description</th>{edit && <th />}</tr></thead>
          <tbody>
            {rows.map((item) => (
              <tr key={item.id}>
                {edit && (
                  <td>
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded accent-[var(--primary)]"
                      checked={validSelected.includes(item.id)}
                      onChange={() => setSelectedIds((prev) => prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id])}
                      aria-label={`Select ${item.name}`}
                    />
                  </td>
                )}
                <td>{item.name}</td>
                <td>{item.category}</td>
                <td className="capitalize">{levelFor(item.key, item.name)}</td>
                <td>{item.description}</td>
                {edit && (
                  <td>
                    <button
                      type="button"
                      className="icon-btn grid"
                      aria-label={`Delete ${item.name}`}
                      onClick={async () => {
                        if (await confirmDialog(`Delete competency "${item.name}"?`)) {
                          void run(deleteEntryAction("competency", item.id), "Competency deleted.");
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                )}
              </tr>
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
        <Modal title="Add a competency" onClose={() => setAdding(false)}>
          <form className="grid gap-3" onSubmit={async (event) => {
            event.preventDefault();
            const formEl = event.currentTarget;
            const form = new FormData(formEl);
            const ok = await run(await addCompetencyAction({ name: String(form.get("name")), category: String(form.get("category")), description: String(form.get("description")) }), "Competency added.");
            if (ok) {
              formEl.reset();
              setAdding(false);
            }
          }}>
            <input className="field" name="name" placeholder="Competency" aria-label="Competency" required />
            <input className="field" name="category" placeholder="Category" aria-label="Category" />
            <input className="field" name="description" placeholder="What good looks like" aria-label="Description" />
            <button type="submit" className="btn w-fit" disabled={busy}>{busy ? "Saving…" : "Add to this organisation"}</button>
            {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
          </form>
        </Modal>
      )}
    </div>
  );
}

const DEFAULT_CYCLE_INDICATORS: CycleIndicator[] = [
  { id: "ind-skill", label: "Has required technical & role skills", category: "skill", required: true },
  { id: "ind-comp", label: "Meets required competency proficiency", category: "competency", required: true },
  { id: "ind-lead", label: "Demonstrated leadership readiness", category: "leadership", required: true },
];

export function CycleBar() {
  const { data, user } = useWorkspace();
  const { error, savedMsg, busy, run } = useSave();
  const [selectedCycles, setSelectedCycles] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [newIndicators, setNewIndicators] = useState<CycleIndicator[]>(DEFAULT_CYCLE_INDICATORS);
  const [indText, setIndText] = useState("");
  const [indCat, setIndCat] = useState<CycleIndicatorCategory>("skill");
  const conflicts = successionConflicts(data);
  const review = canReviewPlan(data, user);
  const approve = canApprovePlan(data, user) || isDirectSuccessionApprover(data, user);
  const edit = canEditSuite(data, user);
  const validCycles = selectedCycles.filter((id) => data.cycles.some((c) => c.id === id));

  function evaluateIndicatorForRole(roleId: string, indicator: CycleIndicator): { met: boolean; detail: string } {
    const role = data.roles.find((r) => r.id === roleId);
    if (!role || role.successors.length === 0) return { met: false, detail: "No successor nominated" };
    const candidates = role.successors
      .map((s) => data.people.find((p) => p.id === s.personId))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (indicator.category === "skill") {
      const ok = candidates.some((p) => (p.skills ?? []).length > 0);
      return { met: ok, detail: ok ? `${candidates.filter((p) => (p.skills ?? []).length > 0).length}/${candidates.length} have recorded skills` : "Skills not recorded yet" };
    }
    if (indicator.category === "competency") {
      const ok = candidates.some((p) =>
        (data.competencyRatings ?? []).some((r) => r.personId === p.id && r.roleId === role.id && (r.level === "advanced" || r.level === "expert")),
      );
      return { met: ok, detail: ok ? "Competency bar met" : "Pending competency assessment" };
    }
    if (indicator.category === "qualification") {
      const ok = candidates.some((p) => p.credentials.some((c) => c.status === "valid"));
      return { met: ok, detail: ok ? "Valid qualifications on file" : "Check qualifications" };
    }
    if (indicator.category === "leadership") {
      const ok = candidates.some((p) => p.potential === 3 || p.leadershipPotential === "high");
      return { met: ok, detail: ok ? "High leadership potential" : "Developing leadership" };
    }
    if (indicator.category === "performance") {
      const ok = candidates.some((p) =>
        data.appraisals.some((a) => a.personId === p.id && (a.finalScore ?? a.managerScore ?? 0) >= 3.5) ||
        data.nineBox.some((b) => b.personId === p.id && b.performance === "high"),
      );
      return { met: ok, detail: ok ? "Strong performance record" : "Review performance data" };
    }
    const ok = candidates.some((p) => (p.history?.length ?? 0) > 0 || (p.priorEmployment?.length ?? 0) > 0);
    return { met: ok, detail: ok ? "Relevant experience logged" : "Add work history" };
  }

  return (
    <section className="space-y-3">
      <div className="suite-card">
        <h2 className="font-semibold">Planning cycles &amp; readiness indicators</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">A cycle selects strategic roles, an objective, and readiness indicators (whether candidates have the required skills, competencies, qualifications, and performance). Approving the plan does not appoint anyone.</p>
        {savedMsg && <p className="mt-2 text-sm text-[var(--success)]">{savedMsg}</p>}
        {edit && data.cycles.length > 0 && (
          <div className="mt-3">
            <BulkActionBar
              selectedCount={validCycles.length}
              totalCount={data.cycles.length}
              allSelected={validCycles.length === data.cycles.length}
              onToggleAll={() => setSelectedCycles(validCycles.length === data.cycles.length ? [] : data.cycles.map((c) => c.id))}
              onClear={() => setSelectedCycles([])}
              deleting={deleting}
              onDelete={async () => {
                if (!(await confirmDialog(`Delete ${validCycles.length} planning cycle(s)?`))) return;
                setDeleting(true);
                await run(deleteEntriesAction("cycle", validCycles), "Planning cycles deleted.");
                setDeleting(false);
                setSelectedCycles([]);
              }}
            />
          </div>
        )}
        <ul className="mt-3 space-y-3">
          {data.cycles.map((cycle) => {
            const inds = cycle.indicators ?? [];
            return (
            <li key={cycle.id} className="rounded-2xl border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                {edit && (
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded accent-[var(--primary)]"
                    checked={validCycles.includes(cycle.id)}
                    onChange={() => setSelectedCycles((prev) => prev.includes(cycle.id) ? prev.filter((id) => id !== cycle.id) : [...prev, cycle.id])}
                    aria-label={`Select cycle ${cycle.name}`}
                  />
                )}
                <p className="font-semibold">{cycle.name}</p>
                <span className={`pill ${cycle.status === "approved" ? "ok" : cycle.status === "in_review" ? "wait" : "info"}`}>
                  {cycle.status === "approved"
                    ? "Approved by HR"
                    : cycle.status === "in_review"
                      ? "Pending HR Final Approval"
                      : cycle.status.replaceAll("_", " ")}
                </span>
                <span className="text-xs text-[var(--muted)]">{cycle.period}</span>
              </div>
              <p className="mt-1 text-sm">{cycle.objective}</p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Strategic roles: {cycle.positionIds.map((id) => data.roles.find((role) => role.id === id)?.title ?? id).join(" · ") || "None linked yet"}
              </p>
              {inds.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {inds.map((ind) => {
                    const checks = cycle.positionIds.map((pid) => evaluateIndicatorForRole(pid, ind));
                    const metCount = checks.filter((c) => c.met).length;
                    const allMet = checks.length > 0 && metCount === checks.length;
                    return (
                      <span
                        key={ind.id}
                        className={`pill text-[0.7rem] ${allMet ? "ok" : metCount > 0 ? "info" : "wait"}`}
                        title={checks[0]?.detail}
                      >
                        {allMet ? "✓ " : "• "}
                        {ind.label}
                        {checks.length > 0 ? ` (${metCount}/${checks.length})` : ""}
                      </span>
                    );
                  })}
                </div>
              )}
              <div className="mt-2.5 flex flex-wrap gap-2">
                {edit && cycle.status === "draft" && <button type="button" className="btn slim" disabled={busy} onClick={() => void run(saveCycleAction({ id: cycle.id, status: "open" }), "Nominations opened.")}>Open nominations</button>}
                {review && cycle.status === "open" && <button type="button" className="btn slim" disabled={busy} onClick={() => void run(saveCycleAction({ id: cycle.id, status: "in_review" }), "Sent for approval.")}>Send to approval</button>}
                {review && cycle.status === "in_review" && <button type="button" className="btn ghost slim" disabled={busy} onClick={() => void run(saveCycleAction({ id: cycle.id, status: "open", comment: "Returned for another nomination pass." }), "Returned to open.")}>Return</button>}
                {approve && cycle.status === "in_review" && <button type="button" className="btn slim" disabled={busy} onClick={() => void run(saveCycleAction({ id: cycle.id, status: "approved" }), "Succession plan approved.")}>Approve plan</button>}
                {edit && cycle.status === "approved" && <button type="button" className="btn ghost slim" disabled={busy} onClick={() => void run(saveCycleAction({ id: cycle.id, status: "archived" }), "Cycle archived.")}>Archive</button>}
                {edit && (
                  <button
                    type="button"
                    className="btn ghost slim"
                    disabled={busy}
                    onClick={async () => {
                      if (await confirmDialog(`Delete planning cycle "${cycle.name}"?`)) {
                        void run(deleteEntryAction("cycle", cycle.id), "Planning cycle deleted.");
                      }
                    }}
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                )}
              </div>
            </li>
            );
          })}
        </ul>
        {edit && (
          <form className="mt-4 grid gap-2 md:grid-cols-2" onSubmit={async (event) => {
            event.preventDefault();
            const formEl = event.currentTarget;
            const form = new FormData(formEl);
            const ok = await run(
              saveCycleAction({
                name: String(form.get("name")),
                period: String(form.get("period")),
                objective: String(form.get("objective")),
                positionIds: form.getAll("position").map(String),
                indicators: newIndicators,
              }),
              "Planning cycle created.",
            );
            if (ok) {
              formEl.reset();
              setNewIndicators(DEFAULT_CYCLE_INDICATORS);
            }
          }}>
            <input className="field" name="name" placeholder="Plan name" aria-label="Plan name" required />
            <input className="field" name="period" placeholder="Period" aria-label="Period" defaultValue={data.tenant.settings?.planningPeriod} />
            <textarea className="field md:col-span-2" name="objective" placeholder="Objective" aria-label="Objective" />
            <div className="md:col-span-2 flex flex-wrap gap-3 text-sm">
              {data.roles.filter((role) => role.impact >= 3).map((role) => (
                <label key={role.id} className="inline-flex items-center gap-2"><input type="checkbox" name="position" value={role.id} />{role.title}</label>
              ))}
            </div>
            <div className="md:col-span-2 space-y-2 rounded-xl border border-[var(--line)] bg-[var(--bg)]/40 p-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                Readiness Indicators (Does the person have the skill etc. for the role?)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {newIndicators.map((ind) => (
                  <span key={ind.id} className="pill info inline-flex items-center gap-1.5 text-xs">
                    <span>{ind.label}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${ind.label}`}
                      onClick={() => setNewIndicators((prev) => prev.filter((i) => i.id !== ind.id))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <select className="field max-w-[9rem] text-xs" value={indCat} onChange={(e) => setIndCat(e.target.value as CycleIndicatorCategory)}>
                  <option value="skill">Skill</option>
                  <option value="competency">Competency</option>
                  <option value="qualification">Qualification</option>
                  <option value="experience">Experience</option>
                  <option value="performance">Performance</option>
                  <option value="leadership">Leadership</option>
                </select>
                <input
                  className="field flex-1 min-w-[180px] text-xs"
                  value={indText}
                  onChange={(e) => setIndText(e.target.value)}
                  placeholder="Add indicator (e.g. Has credit analysis skill)"
                />
                <button
                  type="button"
                  className="btn ghost slim"
                  onClick={() => {
                    if (indText.trim().length < 2) return;
                    setNewIndicators((prev) => [...prev, { id: `ind-${Date.now()}`, label: indText.trim(), category: indCat, required: true }]);
                    setIndText("");
                  }}
                >
                  + Add Indicator
                </button>
              </div>
            </div>
            <button type="submit" className="btn w-fit" disabled={busy}>{busy ? "Creating…" : "Create plan"}</button>
          </form>
        )}
        {error && <p className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
      </div>
      <div className="suite-card">
        <h2 className="font-semibold">Succession conflicts</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">One person can be considered for more than one strategic role. When that happens, the slate shows the clash so two strategic roles do not assume the same name.</p>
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
  const { data, user, orgName } = useWorkspace();
  const { error, run } = useSave();
  const roles = rolesInScope(data, user);
  const people = activePeopleInScope(data, user);
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
  const role = roles.find((item) => item.id === roleId) ?? roles[0];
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
        icon={<Gauge size={22} />}
        title="Readiness Management"
        subtitle="Helps to Identify Employees Who Have Met All Criteria and Are Ready to Take on a New Role."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-readiness`,
                sheetName: "Readiness",
                headers: ["Position", "Successor", "Rank", "Readiness", "Note"],
                rows: roles.flatMap((r) =>
                  r.successors.map((s) => [
                    r.title,
                    fullName(data.people.find((p) => p.id === s.personId)),
                    s.rank ?? "",
                    BAND[s.readiness] ?? s.readiness,
                    s.note,
                  ]),
                ),
              })}
            />
            <select className="field" aria-label="All positions" value={roleId} onChange={(event) => setRoleId(event.target.value)}>
              {roles.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </div>
        )}
      />
      <div className="console-split grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <Panel title="Ready now" icon={<PieChart size={15} />}>
          <Donut
            center={`${readyShare}%`}
            caption="Ready"
            legendFormat="count-pct"
            parts={[
              { name: "Ready Now", value: counts.ready_now, color: "#2563EB" },
              { name: "1–2 Years", value: counts.ready_1_2, color: "#0EA5E9" },
              { name: "3–5 Years", value: counts.ready_3_5, color: "#F59E0B" },
              { name: "Not Ready", value: counts.not_ready, color: "#94A3B8" },
            ]}
          />
        </Panel>
        <Panel title="By Department" icon={<BarChart3 size={15} />}>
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
                        <button key={band} type="button" className="btn ghost slim" onClick={() => run(setReadinessAction(role.id, row.personId, band, row.note), "Readiness updated.")}>{BAND[band]}</button>
                      ))}
                      {(row.rank ?? 1) > 1 && (
                        <button type="button" className="btn ghost slim" onClick={() => run(rankSuccessorAction(role.id, row.personId, Math.max(1, (row.rank ?? 2) - 1)), "Rank updated.")}>Raise rank</button>
                      )}
                      <button type="button" className="btn ghost slim" onClick={() => run(rankSuccessorAction(role.id, row.personId, (row.rank ?? 1) + 1), "Rank updated.")}>Lower rank</button>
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
  const { data, user, orgName, tx } = useWorkspace();
  const { error, savedMsg, busy, run } = useSave();
  const people = activePeopleInScope(data, user);
  const roles = rolesInScope(data, user);
  const plans = data.developmentPlans.filter((plan) => people.some((person) => person.id === plan.personId) || plan.personId === user.personId);
  const gaps = useMemo(() => competencyGaps(data), [data]);
  const featuredRoleId = plans[0]?.roleId;
  const featuredRoleTitle = data.roles.find((r) => r.id === featuredRoleId)?.title;
  const featuredRolePlans = featuredRoleId ? plans.filter((plan) => plan.roleId === featuredRoleId) : [];
  const edit = can(user.role, "succession.edit") || user.role === "supervisor";
  const [tab, setTab] = useState("readiness");
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [prefillPersonId, setPrefillPersonId] = useState(people[0]?.id ?? "");
  const [prefillRoleId, setPrefillRoleId] = useState(roles[0]?.id ?? "");
  const [prefillTitle, setPrefillTitle] = useState("");
  const [selectedPlans, setSelectedPlans] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const grouped = new Map<string, typeof plans>();
  for (const plan of plans) {
    const list = grouped.get(plan.personId) ?? [];
    list.push(plan);
    grouped.set(plan.personId, list);
  }
  const visiblePlans =
    tab === "mine"
      ? plans.filter((plan) => plan.personId === user.personId)
      : tab === "progress"
        ? plans.filter((plan) => plan.progress > 0 || plan.status === "completed")
        : plans;
  const validPlans = selectedPlans.filter((id) => visiblePlans.some((p) => p.id === id));
  const visibleGroups = [...grouped.entries()].filter(([personId]) => tab !== "mine" || personId === user.personId);
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<GraduationCap size={22} />}
        title="Development Plans"
        subtitle="Required — Skills, Training, Mentorship, Certifications, and Assignments to Close Readiness Gaps."
        actions={(
          <>
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-development-plans`,
                sheetName: "Development Plans",
                headers: ["Employee", "Target Strategic Role", "Kind", "What Is Needed", "Status", "Progress %", "Due", "Feedback"],
                rows: visiblePlans.map((plan) => [
                  fullName(data.people.find((p) => p.id === plan.personId)),
                  data.roles.find((r) => r.id === plan.roleId)?.title ?? "",
                  plan.kind,
                  plan.title,
                  plan.status,
                  plan.progress,
                  plan.due ?? "",
                  plan.feedback ?? "",
                ]),
              })}
            />
            {edit && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setPrefillPersonId(people[0]?.id ?? "");
                  setPrefillRoleId(roles[0]?.id ?? "");
                  setPrefillTitle("");
                  setAddModalOpen(true);
                }}
              >
                <Plus size={15} /> {tx("Add What's Needed")}
              </button>
            )}
          </>
        )}
      />
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "readiness", label: "What We Need (Readiness)" },
          { id: "mine", label: "Development Plan" },
          { id: "team", label: "Team" },
          { id: "progress", label: "Progress" },
        ]}
      />
      <StatTiles items={[
        { label: "Things Needed", value: String(visiblePlans.length), tone: "blue" },
        { label: "In progress", value: String(visiblePlans.filter((plan) => plan.status === "in_progress").length), tone: "amber" },
        { label: "Completed", value: String(visiblePlans.filter((plan) => plan.status === "completed").length), tone: "green" },
        { label: "Open Gaps to Close", value: String(gaps.length), tone: gaps.length ? "amber" : "teal" },
      ]} />

      {tab === "readiness" && (
        <Panel
          title="The Skills Needed to Get Them Ready"
          icon={<GraduationCap size={15} />}
          extra={<span className={`pill ${gaps.length ? "wait" : "ok"}`}>{gaps.length} skill / competency gap{gaps.length === 1 ? "" : "s"}</span>}
        >
          {gaps.length > 0 ? (
            <div className="overflow-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Successor</th>
                    <th>Target Strategic Role</th>
                    <th>What They Need</th>
                    <th>Current → Required</th>
                    {edit && <th>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {gaps.map((gap) => {
                    const person = data.people.find((p) => p.id === gap.personId);
                    return (
                      <tr key={`${gap.personId}-${gap.roleId}-${gap.gap}`}>
                        <td>
                          <span className="inline-flex items-center gap-2">
                            <Face name={fullName(person)} src={person?.avatarDataUrl} size={28} />
                            <span className="font-semibold">{fullName(person)}</span>
                          </span>
                        </td>
                        <td>{gap.role}</td>
                        <td className="font-medium">{gap.gap}</td>
                        <td>
                          <span className="pill wait capitalize">{gap.actual}</span> → <span className="pill ok capitalize">{gap.required}</span>
                        </td>
                        {edit && (
                          <td>
                            <button
                              type="button"
                              className="btn ghost slim"
                              onClick={() => {
                                setPrefillPersonId(gap.personId);
                                setPrefillRoleId(gap.roleId);
                                setPrefillTitle(`Close ${gap.gap} gap (${gap.actual} → ${gap.required})`);
                                setAddModalOpen(true);
                              }}
                            >
                              <Plus size={13} /> Add Plan
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-[var(--muted)]">
              No unaddressed competency gaps detected on current slates. Use <strong>Add What&apos;s Needed</strong> above to log training, mentorship, certifications, or leadership assignments to get employees ready.
            </p>
          )}
        </Panel>
      )}

      {addModalOpen && edit && (
        <Modal title="Add What's Needed to Get Them Ready" onClose={() => !busy && setAddModalOpen(false)}>
          <form
            className="grid gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const ok = await run(
                addDevelopmentPlanAction(
                  String(form.get("roleId")),
                  String(form.get("personId")),
                  String(form.get("kind")) as "training" | "mentorship" | "certification" | "assignment",
                  String(form.get("title")),
                ),
                "Development item added to readiness plan.",
              );
              if (ok) setAddModalOpen(false);
            }}
          >
            {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
            <label className="field-label">
              Employee / Successor
              <select className="field" name="personId" defaultValue={prefillPersonId} required>
                {people.filter((p) => p.status !== "separated").map((p) => (
                  <option key={p.id} value={p.id}>{fullName(p)} · {p.title}</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Target Strategic Role
              <select className="field" name="roleId" defaultValue={prefillRoleId} required>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>{r.title}</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Development Type
              <select className="field" name="kind" defaultValue="training">
                <option value="training">Training Programme</option>
                <option value="mentorship">Executive Mentorship / Shadowing</option>
                <option value="certification">Certification / Qualification</option>
                <option value="assignment">Stretch / Leadership Assignment</option>
              </select>
            </label>
            <label className="field-label">
              What do we need to get them ready?
              <input
                className="field"
                name="title"
                required
                minLength={3}
                defaultValue={prefillTitle}
                placeholder="e.g. Complete Advanced Risk Certification & shadow Head of Operations"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn ghost slim" disabled={busy} onClick={() => setAddModalOpen(false)}>Cancel</button>
              <button type="submit" className="btn slim" disabled={busy}>{busy ? "Saving…" : "Save to Plan"}</button>
            </div>
          </form>
        </Modal>
      )}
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
      {featuredRolePlans.length > 0 && (
        <section className="suite-card">
          <h2 className="font-semibold">{featuredRoleTitle ? `${featuredRoleTitle} preparation` : "Role preparation"}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Employee</th><th>Activity</th><th>Target</th><th>Progress</th><th>Supervisor note</th></tr></thead>
              <tbody>
                {featuredRolePlans.map((plan) => (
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
          </div>
        </section>
      )}
      {edit && visiblePlans.length > 0 && (
        <BulkActionBar
          selectedCount={validPlans.length}
          totalCount={visiblePlans.length}
          allSelected={validPlans.length === visiblePlans.length}
          onToggleAll={() => setSelectedPlans(validPlans.length === visiblePlans.length ? [] : visiblePlans.map((p) => p.id))}
          onClear={() => setSelectedPlans([])}
          deleting={deleting}
          onDelete={async () => {
            if (!(await confirmDialog(`Delete ${validPlans.length} development plan(s)?`))) return;
            setDeleting(true);
            await run(deleteEntriesAction("developmentPlan", validPlans), "Development plans deleted.");
            setDeleting(false);
            setSelectedPlans([]);
          }}
        />
      )}
      <div className="grid gap-3">
        {visiblePlans.map((plan) => (
          <article key={plan.id} className="suite-card">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {edit && (
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                    checked={validPlans.includes(plan.id)}
                    onChange={() => setSelectedPlans((prev) => prev.includes(plan.id) ? prev.filter((id) => id !== plan.id) : [...prev, plan.id])}
                    aria-label={`Select plan ${plan.title}`}
                  />
                )}
                <div>
                  <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{plan.kind} · {data.roles.find((role) => role.id === plan.roleId)?.title}</p>
                  <h2 className="mt-1 font-semibold">{plan.title}</h2>
                  <p className="text-sm text-[var(--muted)]">{fullName(data.people.find((person) => person.id === plan.personId))} · due {plan.due ?? "unset"} · {plan.progress}%</p>
                </div>
              </div>
              {edit && (
                <button
                  type="button"
                  className="icon-btn grid shrink-0"
                  aria-label={`Delete ${plan.title}`}
                  onClick={async () => {
                    if (await confirmDialog(`Delete development plan "${plan.title}"?`)) {
                      void run(deleteEntryAction("developmentPlan", plan.id), "Development plan deleted.");
                    }
                  }}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
            {plan.feedback && <p className="mt-2 text-sm">{plan.feedback}</p>}
            {edit && (
              <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                await run(await addDevelopmentFeedbackAction(plan.id, String(form.get("feedback")), Number(form.get("progress"))), "Progress saved.");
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
  const { data, user, orgName, tx } = useWorkspace();
  const { error, savedMsg, busy, run } = useSave();
  const people = activePeopleInScope(data, user);
  const activePersonIds = useMemo(
    () => new Set(data.people.filter((p) => p.status !== "separated").map((p) => p.id)),
    [data.people],
  );
  const edit = canEditSuite(data, user);
  const canSelfEnrol = Boolean(user.personId && activePersonIds.has(user.personId) && user.role !== "super_admin");
  const [category, setCategory] = useState("all");
  const [selectedCourses, setSelectedCourses] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  // Schedule Training modal state
  const [formTitle, setFormTitle] = useState("");
  const [formCategory, setFormCategory] = useState("");
  const [formProvider, setFormProvider] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formStartsOn, setFormStartsOn] = useState(() => todayIso());
  const [formEndsOn, setFormEndsOn] = useState(() => todayIso());
  const [formBudget, setFormBudget] = useState("0");
  const [formSeats, setFormSeats] = useState("20");
  const [formImage, setFormImage] = useState("");
  const [formError, setFormError] = useState("");

  function resetScheduleForm() {
    const today = todayIso();
    setFormTitle("");
    setFormCategory("");
    setFormProvider("");
    setFormDescription("");
    setFormStartsOn(today);
    setFormEndsOn(today);
    setFormBudget("0");
    setFormSeats("20");
    setFormImage("");
    setFormError("");
  }

  function handleCourseImageChange(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setFormError("Please upload a PNG, JPEG, or WebP image (SVG files are not supported).");
      return;
    }
    if (file.size > 2_000_000) {
      setFormError("Training cover image must be 2 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setFormImage(reader.result);
        setFormError("");
      }
    };
    reader.readAsDataURL(file);
  }

  const categories = [...new Set(data.courses.map((course) => course.category))];
  const courses = data.courses.filter((course) => category === "all" || course.category === category);
  const spend = data.courses.reduce((sum, course) => sum + course.budget, 0);
  const done = data.courses.reduce(
    (sum, course) => sum + course.enrolments.filter((row) => activePersonIds.has(row.personId) && row.attendance === "completed").length,
    0,
  );
  const [tab, setTab] = useState("upcoming");
  const today = todayIso();
  const listed = courses.filter((course) => tab === "all" || (tab === "completed" ? course.endsOn < today : course.endsOn >= today));
  const validCourses = selectedCourses.filter((id) => listed.some((c) => c.id === id));

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<BookOpen size={22} />}
        title="Training Management"
        subtitle="Browse Scheduled Learning Programmes, Enrol in Open Sessions, and Track Completion Toward Your Development Goals."
        actions={(
          <>
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-training-programmes`,
                sheetName: "Training Programmes",
                headers: ["Title", "Category", "Provider", "Starts", "Ends", "Budget", "Seats", "Enrolled"],
                rows: listed.map((c) => [
                  c.title,
                  c.category,
                  c.provider,
                  c.startsOn,
                  c.endsOn,
                  c.budget,
                  c.seats,
                  c.enrolments.filter((e) => activePersonIds.has(e.personId)).length,
                ]),
              })}
            />
            {edit && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  resetScheduleForm();
                  setScheduleOpen(true);
                }}
              >
                <Plus size={15} /> {tx("Schedule Training")}
              </button>
            )}
          </>
        )}
      />
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      {error && <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2 text-sm text-[var(--danger)]">{error}</p>}

      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "upcoming", label: "Upcoming" }, { id: "completed", label: "Completed" }, { id: "all", label: "All" }]} />
      <StatTiles items={[
        { label: "Programmes", value: String(data.courses.length), tone: "blue" },
        { label: "Budget", value: spend.toLocaleString(), tone: "teal" },
        { label: "Completions", value: String(done), tone: "green" },
        { label: "Categories", value: String(categories.length), tone: "amber" },
      ]} />

      <div className="grid gap-3">
        {listed.map((course) => {
          const activeEnrolments = course.enrolments.filter((e) => activePersonIds.has(e.personId));
          const myEnrolment = user.personId ? activeEnrolments.find((e) => e.personId === user.personId) : undefined;
          const isFull = activeEnrolments.length >= course.seats;
          const isPast = course.endsOn < today;
          return (
            <article key={course.id} className="panel flex flex-wrap items-center gap-3">
              {course.imageDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={course.imageDataUrl} alt={course.title} className="h-12 w-16 shrink-0 rounded-xl object-cover ring-1 ring-[var(--line)]" />
              ) : (
                <Face name={course.title} size={42} mark="place" />
              )}
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">{course.title}</h2>
                <p className="text-sm text-[var(--muted)]">
                  {course.startsOn} to {course.endsOn} · {course.category} · {course.provider} · {activeEnrolments.length}/{course.seats} seats
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canSelfEnrol && !isPast && (
                  myEnrolment ? (
                    <span className="pill ok">{myEnrolment.attendance === "completed" ? "Completed" : "Enrolled"}</span>
                  ) : isFull ? (
                    <span className="pill muted">Full</span>
                  ) : (
                    <button
                      type="button"
                      className="btn slim"
                      disabled={busy}
                      onClick={() => void run(enrolTrainingAction(course.id, user.personId), `Enrolled in "${course.title}".`)}
                    >
                      Enrol
                    </button>
                  )
                )}
                <button
                  type="button"
                  className="btn ghost slim"
                  onClick={() => document.getElementById(course.id)?.scrollIntoView({ behavior: "smooth" })}
                >
                  Details
                </button>
              </div>
            </article>
          );
        })}
        {listed.length === 0 && (
          <p className="text-sm text-[var(--muted)]">
            No training programmes in this view yet.{edit ? " Click Schedule Training to create one." : ""}
          </p>
        )}
      </div>

      {categories.length > 0 && (
        <select className="field max-w-xs" aria-label="Training category" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="all">All categories</option>
          {categories.map((item) => <option key={item}>{item}</option>)}
        </select>
      )}

      {edit && listed.length > 0 && (
        <BulkActionBar
          selectedCount={validCourses.length}
          totalCount={listed.length}
          allSelected={validCourses.length === listed.length}
          onToggleAll={() => setSelectedCourses(validCourses.length === listed.length ? [] : listed.map((c) => c.id))}
          onClear={() => setSelectedCourses([])}
          deleting={deleting}
          onDelete={async () => {
            if (!(await confirmDialog(`Delete ${validCourses.length} training programme(s)?`))) return;
            setDeleting(true);
            await run(deleteEntriesAction("course", validCourses), "Training programmes deleted.");
            setDeleting(false);
            setSelectedCourses([]);
          }}
        />
      )}

      {listed.map((course) => {
        const activeEnrolments = course.enrolments.filter((e) => activePersonIds.has(e.personId));
        const visibleEnrolments = activeEnrolments.filter((row) => people.some((person) => person.id === row.personId) || row.personId === user.personId);
        const enrolledSet = new Set(activeEnrolments.map((e) => e.personId));
        const eligibleToEnrol = people.filter((person) => !enrolledSet.has(person.id));
        const myEnrolment = user.personId ? activeEnrolments.find((e) => e.personId === user.personId) : undefined;
        const isFull = activeEnrolments.length >= course.seats;
        const isPast = course.endsOn < today;
        const seatPct = course.seats ? Math.round((activeEnrolments.length / course.seats) * 100) : 0;

        return (
          <article key={course.id} id={course.id} className="suite-card overflow-hidden">
            {course.imageDataUrl && (
              <div className="-mx-4 -mt-4 mb-4 h-44 w-[calc(100%+2rem)] overflow-hidden border-b border-[var(--line)] bg-[var(--bg)] sm:h-52">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={course.imageDataUrl} alt={course.title} className="h-full w-full object-cover" />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {edit && (
                  <input
                    type="checkbox"
                    className="mt-1.5 h-4 w-4 rounded accent-[var(--primary)]"
                    checked={validCourses.includes(course.id)}
                    onChange={() => setSelectedCourses((prev) => prev.includes(course.id) ? prev.filter((id) => id !== course.id) : [...prev, course.id])}
                    aria-label={`Select programme ${course.title}`}
                  />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold">{course.title}</h2>
                    <span className="pill ok">{course.category}</span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    {course.provider} · {course.startsOn} to {course.endsOn} · Budget {course.budget.toLocaleString()} · {activeEnrolments.length}/{course.seats} seats
                  </p>
                  {course.description && (
                    <p className="mt-1.5 text-sm text-[var(--ink)]">{course.description}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canSelfEnrol && !isPast && (
                  myEnrolment ? (
                    <div className="flex items-center gap-2">
                      <span className="pill ok">
                        {myEnrolment.attendance === "completed" ? "Completed" : "You are enrolled"}
                      </span>
                      {myEnrolment.attendance !== "completed" && (
                        <button
                          type="button"
                          className="btn ghost slim"
                          disabled={busy}
                          onClick={async () => {
                            if (await confirmDialog(`Withdraw your enrolment from "${course.title}"?`)) {
                              void run(unenrolTrainingAction(course.id, user.personId), `Withdrew from "${course.title}".`);
                            }
                          }}
                        >
                          Withdraw
                        </button>
                      )}
                    </div>
                  ) : isFull ? (
                    <span className="pill muted">Programme Full</span>
                  ) : (
                    <button
                      type="button"
                      className="btn slim"
                      disabled={busy}
                      onClick={() => void run(enrolTrainingAction(course.id, user.personId), `Enrolled in "${course.title}".`)}
                    >
                      Enrol Myself
                    </button>
                  )
                )}
                <SparkRing value={seatPct} size={46} color="#2563EB" label="Seat fill" />
                {edit && (
                  <button
                    type="button"
                    className="icon-btn grid"
                    aria-label={`Delete ${course.title}`}
                    onClick={async () => {
                      if (await confirmDialog(`Delete training programme "${course.title}"?`)) {
                        void run(deleteEntryAction("course", course.id), "Training programme deleted.");
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
            <div className="mt-3"><ProgressBar value={seatPct} /></div>
            <div className="mt-3 overflow-auto">
              <table className="data-table">
                <thead><tr><th>Employee</th><th>Attendance</th><th>Evaluation</th><th>Actions</th></tr></thead>
                <tbody>
                  {visibleEnrolments.map((row) => {
                    const person = data.people.find((p) => p.id === row.personId && p.status !== "separated");
                    if (!person) return null;
                    return (
                      <tr key={row.personId}>
                        <td><span className="inline-flex items-center gap-2"><Face name={fullName(person)} src={person.avatarDataUrl} size={28} /><span className="font-semibold">{fullName(person)}</span></span></td>
                        <td><span className={`pill ${row.attendance === "completed" ? "ok" : row.attendance === "absent" ? "bad" : "wait"} capitalize`}>{row.attendance}</span></td>
                        <td>{row.score != null ? <span className="font-semibold">{row.score} / 5</span> : "—"}</td>
                        <td>
                          {edit && (
                            <span className="flex flex-wrap gap-1">
                              {(["attended", "completed", "absent"] as const).map((state) => (
                                <button key={state} type="button" className="btn ghost slim" disabled={busy} onClick={() => void run(markAttendanceAction(course.id, row.personId, state, state === "completed" ? 4 : undefined), "Attendance updated.")}>{state}</button>
                              ))}
                              <button
                                type="button"
                                className="btn ghost slim text-[var(--danger)]"
                                disabled={busy}
                                onClick={async () => {
                                  if (await confirmDialog(`Remove ${fullName(person)} from "${course.title}"?`)) {
                                    void run(unenrolTrainingAction(course.id, row.personId), "Enrolment removed.");
                                  }
                                }}
                              >
                                Remove
                              </button>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {visibleEnrolments.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-sm text-[var(--muted)]">
                        No employees enrolled yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {edit && !isFull && eligibleToEnrol.length > 0 && (
              <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const chosenId = String(form.get("personId") || "");
                if (!chosenId) return;
                await run(enrolTrainingAction(course.id, chosenId), "Employee enrolled.");
              }}>
                <select className="field max-w-xs" name="personId" aria-label="Enrol employee" required>
                  {eligibleToEnrol.map((person) => (
                    <option key={person.id} value={person.id}>{fullName(person)} · {person.title}</option>
                  ))}
                </select>
                <button type="submit" className="btn slim" disabled={busy}>Enrol Employee</button>
              </form>
            )}
          </article>
        );
      })}

      {scheduleOpen && edit && (
        <Modal
          title="Schedule a New Training Programme"
          wide
          onClose={() => {
            if (!busy) setScheduleOpen(false);
          }}
        >
          <form
            className="grid gap-4 md:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              setFormError("");
              if (!formImage) {
                setFormError("Please upload a cover image for this training programme before registering.");
                return;
              }
              if (formEndsOn < formStartsOn) {
                setFormError("End date must be on or after the start date.");
                return;
              }
              const ok = await run(
                saveCourseAction({
                  title: formTitle,
                  category: formCategory,
                  provider: formProvider,
                  description: formDescription,
                  imageDataUrl: formImage,
                  startsOn: formStartsOn,
                  endsOn: formEndsOn,
                  budget: Number(formBudget) || 0,
                  seats: Math.max(1, Number(formSeats) || 1),
                }),
                "Training programme registered and shared with all employees.",
              );
              if (ok) {
                resetScheduleForm();
                setScheduleOpen(false);
              }
            }}
          >
            <p className="text-sm text-[var(--muted)] md:col-span-2">
              Once registered, every active employee in {orgName} will immediately see this session and can choose to enrol.
            </p>

            <div className="md:col-span-2">
              <span className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                Programme Cover Image
                <span className="pill bad !px-2 !py-0.5 text-[0.65rem]">Required</span>
              </span>
              <label className="group flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed border-[var(--line)] bg-[var(--bg)]/50 p-4 text-center transition hover:border-[var(--primary)]">
                {formImage ? (
                  <div className="relative w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={formImage} alt="Training preview" className="h-44 w-full rounded-xl object-cover" />
                    <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)]">
                      <Camera size={14} /> Click to replace cover image
                    </span>
                  </div>
                ) : (
                  <>
                    <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
                      <Camera size={20} />
                    </span>
                    <span className="text-sm font-semibold text-[var(--ink)]">Click to upload a training cover image</span>
                    <span className="text-xs text-[var(--muted)]">PNG, JPEG, or WebP · Max 2 MB (compulsory)</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleCourseImageChange(e.target.files?.[0])}
                />
              </label>
            </div>

            <label className="field-label md:col-span-2">
              Programme Title *
              <input
                className="field"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Executive Leadership & Succession Workshop"
                required
                minLength={2}
              />
            </label>

            <label className="field-label">
              Category *
              <input
                className="field"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                placeholder="e.g. Leadership, Compliance, Technical, Workshop"
                required
              />
            </label>

            <label className="field-label">
              Training Provider *
              <input
                className="field"
                value={formProvider}
                onChange={(e) => setFormProvider(e.target.value)}
                placeholder="e.g. Internal L&D Academy or External Institute"
                required
              />
            </label>

            <label className="field-label">
              Start Date *
              <input
                className="field"
                type="date"
                value={formStartsOn}
                onChange={(e) => setFormStartsOn(e.target.value)}
                required
              />
            </label>

            <label className="field-label">
              End Date *
              <input
                className="field"
                type="date"
                min={formStartsOn}
                value={formEndsOn}
                onChange={(e) => setFormEndsOn(e.target.value)}
                required
              />
            </label>

            <label className="field-label">
              Estimated Budget
              <input
                className="field"
                type="number"
                min={0}
                value={formBudget}
                onChange={(e) => setFormBudget(e.target.value)}
                placeholder="0"
              />
            </label>

            <label className="field-label">
              Available Seats *
              <input
                className="field"
                type="number"
                min={1}
                value={formSeats}
                onChange={(e) => setFormSeats(e.target.value)}
                required
              />
            </label>

            <label className="field-label md:col-span-2">
              Programme Summary &amp; Objectives (Optional)
              <textarea
                className="field"
                rows={3}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Describe who should attend, key skills covered, and expected outcomes..."
              />
            </label>

            {formError && (
              <p className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)] md:col-span-2">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3 md:col-span-2">
              <button type="button" className="btn ghost" disabled={busy} onClick={() => setScheduleOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn" disabled={busy}>
                {busy ? "Registering…" : "Register Training Programme"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function CareerScreen() {
  const { data, setData, user, orgName, tx } = useWorkspace();
  const { error, savedMsg, busy, run } = useSave();
  const people = activePeopleInScope(data, user);
  const activePeople = people.filter((p) => p.status !== "separated");
  const edit = canEditSuite(data, user);
  const hr = can(user.role, "appraisal.hr") || can(user.role, "appraisal.finalize");
  const me = data.people.find((person) => person.id === user.personId);
  const featured = data.paths.find((path) => path.rungs.some((rung) => rung.title === me?.title)) ?? data.paths[0];
  const currentLevel = featured?.rungs.find((rung) => rung.title === me?.title)?.level ?? featured?.rungs[0]?.level;
  const next = featured?.rungs.find((rung) => rung.level === (currentLevel ?? 0) + 1);
  const [pathTab, setPathTab] = useState("progression");
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoMsg, setPromoMsg] = useState("");
  const [promoErr, setPromoErr] = useState("");
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const validPaths = selectedPaths.filter((id) => data.paths.some((p) => p.id === id));

  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "promotions" || tab === "mine" || tab === "paths" || tab === "people" || tab === "progression") {
      setPathTab(tab);
    }
  }, []);

  const scopeIds = new Set(activePeople.map((p) => p.id));
  const visiblePromotions = data.promotions.filter(
    (row) => (user.personId && row.personId === user.personId) || scopeIds.has(row.personId),
  );

  const progressionRows = useMemo(() => {
    return activePeople.map((person) => {
      const promotionsCount = data.promotions.filter((p) => p.personId === person.id && p.status === "approved").length;
      const roleMoves = Math.max(0, (person.history?.length ?? 1) - 1);
      const completedDev = data.developmentPlans.filter((d) => d.personId === person.id && d.status === "completed").length;
      const activeDev = data.developmentPlans.filter((d) => d.personId === person.id && d.status !== "completed").length;
      const completedTraining = data.courses.reduce(
        (sum, c) => sum + c.enrolments.filter((e) => e.personId === person.id && e.attendance === "completed").length,
        0,
      );
      const readyNowRoles = data.roles.filter((r) =>
        r.successors.some((s) => s.personId === person.id && s.readiness === "ready_now" && !s.provisional),
      ).length;
      const matchedPath = data.paths.find((path) =>
        path.rungs.some((r) => r.title.toLowerCase() === person.title.toLowerCase()),
      );
      const currentRung = matchedPath?.rungs.find((r) => r.title.toLowerCase() === person.title.toLowerCase());
      const nextRung = matchedPath?.rungs.find((r) => r.level === (currentRung?.level ?? 0) + 1);

      const progressSignals = promotionsCount * 2 + roleMoves + completedDev + completedTraining + readyNowRoles * 2;
      const status: "progressing" | "on_track" | "stagnant" =
        progressSignals >= 2 ? "progressing" : progressSignals >= 1 || activeDev > 0 ? "on_track" : "stagnant";
      const summaryParts = [
        promotionsCount > 0 ? `${promotionsCount} promotion${promotionsCount === 1 ? "" : "s"}` : null,
        roleMoves > 0 ? `${roleMoves} role move${roleMoves === 1 ? "" : "s"}` : null,
        completedDev > 0 ? `${completedDev} dev plan${completedDev === 1 ? "" : "s"} done` : null,
        completedTraining > 0 ? `${completedTraining} training completed` : null,
        readyNowRoles > 0 ? "Ready-now successor" : null,
      ].filter(Boolean);

      return {
        person,
        status,
        nextStep: nextRung?.title ?? person.aspirations ?? "Define next career step",
        evidence: summaryParts.length ? summaryParts.join(" · ") : activeDev > 0 ? `${activeDev} active development plan(s)` : "No recorded progression activity yet",
      };
    });
  }, [activePeople, data.courses, data.developmentPlans, data.paths, data.promotions, data.roles]);

  const progressingCount = progressionRows.filter((r) => r.status === "progressing").length;
  const onTrackCount = progressionRows.filter((r) => r.status === "on_track").length;
  const stagnantCount = progressionRows.filter((r) => r.status === "stagnant").length;

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Route size={22} />}
        title="Career Progression"
        subtitle="Is the Person's Career Progressing? Track Role Growth, Promotions, Completed Development, Training, and Next Career Progression Ladder."
        actions={(
          <>
            <ExportMenu
              getData={() =>
                pathTab === "progression"
                  ? {
                      filename: `${orgName}-career-progression`,
                      sheetName: "Career Progression",
                      headers: ["Employee", "Current Title", "Progressing?", "Evidence", "Next Step"],
                      rows: progressionRows.map((r) => [
                        fullName(r.person),
                        r.person.title,
                        r.status === "progressing" ? "Yes — Progressing" : r.status === "on_track" ? "On Track" : "Needs Attention",
                        r.evidence,
                        r.nextStep,
                      ]),
                    }
                  : pathTab === "people"
                  ? {
                      filename: `${orgName}-aspirations`,
                      sheetName: "Aspirations",
                      headers: ["Employee", "Current Title", "Aspiration", "Mobility"],
                      rows: people.filter((p) => p.aspirations || p.mobility).map((p) => [fullName(p), p.title, p.aspirations ?? "", p.mobility ?? ""]),
                    }
                  : {
                      filename: `${orgName}-career-paths`,
                      sheetName: "Career Paths",
                      headers: ["Path", "Family", "Rungs"],
                      rows: data.paths.map((p) => [
                        p.name,
                        data.families.find((f) => f.id === p.familyId)?.name ?? "",
                        p.rungs.map((r) => `L${r.level} ${r.title}`).join(" -> "),
                      ]),
                    }
              }
            />
            {hr && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setPathTab("promotions");
                  setPromoOpen(true);
                }}
              >
                <FileText size={14} /> {tx("Issue Promotion Letter")}
              </button>
            )}
            <button type="button" className="btn ghost" onClick={() => setPathTab("paths")}>{tx("Cross Functional")}</button>
          </>
        )}
      />
      {(savedMsg || promoMsg) && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{promoMsg || savedMsg}</p>}
      {promoErr && <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2 text-sm text-[var(--danger)]">{promoErr}</p>}
      <StatTiles items={[
        { label: "Progressing", value: String(progressingCount), tone: "green" },
        { label: "On Track", value: String(onTrackCount), tone: "blue" },
        { label: "Needs Attention", value: String(stagnantCount), tone: stagnantCount ? "amber" : "teal" },
        { label: "Promotion Letters", value: String(visiblePromotions.length), tone: "teal" },
      ]} />
      <LineTabs
        value={pathTab}
        onChange={setPathTab}
        tabs={[
          { id: "progression", label: "Is Career Progressing?" },
          { id: "promotions", label: `Promotions & Letters (${visiblePromotions.length})` },
          { id: "mine", label: "Career Progression" },
          { id: "paths", label: "Cross Functional" },
          { id: "people", label: "Aspirations" },
        ]}
      />
      {pathTab === "promotions" && (
        <Panel
          title="Promotions & Promotion Letters"
          icon={<FileText size={15} />}
          extra={hr ? (
            <button type="button" className="btn slim" onClick={() => setPromoOpen(true)}>
              <Plus size={14} /> Issue Promotion Letter
            </button>
          ) : undefined}
        >
          <p className="mb-3 text-xs text-[var(--muted)]">
            Promotions and promotion letters are initiated, reviewed, and decided exclusively by HR. Institution Administrators monitor all records.
          </p>
          {visiblePromotions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
              {hr
                ? "No promotion letters issued yet. Click \"Issue Promotion Letter\" to create one for approval."
                : "No promotion letters on your record yet. Promotion decisions are managed by HR."}
            </div>
          ) : (
            <div className="space-y-3">
              {visiblePromotions.map((row) => (
                <PromotionCard
                  key={row.id}
                  row={row}
                  person={data.people.find((p) => p.id === row.personId)}
                  canDecide={hr}
                  isRecipient={Boolean(user.personId && row.personId === user.personId)}
                  onDecided={(snapshot, message) => {
                    setPromoErr("");
                    setPromoMsg(message);
                    setData(snapshot);
                  }}
                  onError={(msg) => setPromoErr(msg)}
                />
              ))}
            </div>
          )}
        </Panel>
      )}
      {pathTab === "progression" && (
        <Panel title="Career Progression Tracker — Is the Person's Career Progressing?" icon={<Route size={15} />}>
          <div className="overflow-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Current Role</th>
                  <th>Career Progressing?</th>
                  <th>Progression Evidence</th>
                  <th>Next Rung / Goal</th>
                </tr>
              </thead>
              <tbody>
                {progressionRows.map((row) => (
                  <tr key={row.person.id}>
                    <td>
                      <span className="inline-flex items-center gap-2">
                        <Face name={fullName(row.person)} src={row.person.avatarDataUrl} size={28} />
                        <span className="font-semibold">{fullName(row.person)}</span>
                      </span>
                    </td>
                    <td className="text-[var(--muted)]">{row.person.title}</td>
                    <td>
                      <span className={`pill ${row.status === "progressing" ? "ok" : row.status === "on_track" ? "info" : "wait"}`}>
                        {row.status === "progressing" ? "Yes · Progressing" : row.status === "on_track" ? "On Track" : "Stagnant · Review"}
                      </span>
                    </td>
                    <td className="text-sm text-[var(--muted)]">{row.evidence}</td>
                    <td className="text-sm font-medium">{row.nextStep}</td>
                  </tr>
                ))}
                {progressionRows.length === 0 && (
                  <tr><td colSpan={5} className="py-8 text-center text-sm text-[var(--muted)]">No active employees in view yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {pathTab === "mine" && !featured && (
        <div className="panel text-sm text-[var(--muted)]">
          No career paths have been published yet. HR or management can add structured progression tracks under Cross Functional.
        </div>
      )}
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
      <div id="career-paths" className="space-y-3">
        {edit && data.paths.length > 0 && (
          <BulkActionBar
            selectedCount={validPaths.length}
            totalCount={data.paths.length}
            allSelected={validPaths.length === data.paths.length}
            onToggleAll={() => setSelectedPaths(validPaths.length === data.paths.length ? [] : data.paths.map((p) => p.id))}
            onClear={() => setSelectedPaths([])}
            deleting={deleting}
            onDelete={async () => {
              if (!(await confirmDialog(`Delete ${validPaths.length} career path(s)?`))) return;
              setDeleting(true);
              await run(deleteEntriesAction("careerPath", validPaths), "Career paths deleted.");
              setDeleting(false);
              setSelectedPaths([]);
            }}
          />
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {data.paths.map((path) => (
            <article key={path.id} className="suite-card">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  {edit && (
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                      checked={validPaths.includes(path.id)}
                      onChange={() => setSelectedPaths((prev) => prev.includes(path.id) ? prev.filter((id) => id !== path.id) : [...prev, path.id])}
                      aria-label={`Select career path ${path.name}`}
                    />
                  )}
                  <div>
                    <p className="text-xs text-[var(--muted)]">{data.families.find((family) => family.id === path.familyId)?.name}</p>
                    <h2 className="mt-1 text-xl font-semibold">{path.name}</h2>
                  </div>
                </div>
                {edit && (
                  <button
                    type="button"
                    className="icon-btn grid"
                    aria-label={`Delete ${path.name}`}
                    onClick={async () => {
                      if (await confirmDialog(`Delete career path "${path.name}"?`)) {
                        void run(deleteEntryAction("careerPath", path.id), "Career path deleted.");
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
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
          const formEl = event.currentTarget;
          const form = new FormData(formEl);
          const ok = await run(await savePathAction(String(form.get("name")), String(form.get("familyId")), String(form.get("titles"))), "Career path saved.");
          if (ok) formEl.reset();
        }}>
          <h2 className="font-semibold">Add a path</h2>
          <input className="field" name="name" placeholder="Path name" aria-label="Path name" required />
          <select className="field" name="familyId" aria-label="Family">{data.families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}</select>
          <textarea className="field" name="titles" placeholder={"One title per line\nAssistant Manager\nManager\nDirector"} aria-label="Titles" />
          <button type="submit" className="btn w-fit" disabled={busy}>{busy ? "Saving…" : "Save path"}</button>
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
        </form>
      )}
      {hr && (
        <PromotionLetterModal
          open={promoOpen}
          onClose={() => setPromoOpen(false)}
          people={activePeople}
          defaultPersonId={activePeople[0]?.id}
          canSelectPerson={true}
          onSubmitted={(snapshot, message) => {
            setPromoErr("");
            setPromoMsg(message);
            setData(snapshot);
          }}
        />
      )}
    </div>
  );
}

export function SecurityScreen() {
  const { data, user, orgName } = useWorkspace();
  const { error, run } = useSave();
  const allHats = Object.keys(HAT_LABEL) as OrgHat[];
  const orgUsers = data.users.filter((account) => !account.platformRole);
  const [securityTab, setSecurityTab] = useState("roles");
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Shield size={22} />}
        title="Security & Access Control"
        subtitle="Access is a role plus a boundary. Platform staff never receive employee records, and approval rules enforce committee or executive governance."
        actions={(
          <ExportMenu
            getData={() =>
              securityTab === "history"
                ? {
                    filename: `${orgName}-signin-history`,
                    sheetName: "Sign-in History",
                    headers: ["Timestamp", "Account", "Result", "Note"],
                    rows: data.sessions.map((row) => [
                      row.at,
                      data.users.find((a) => a.id === row.userId)?.displayName ?? "Account",
                      row.result,
                      row.note,
                    ]),
                  }
                : {
                    filename: `${orgName}-security-roles`,
                    sheetName: "Security Roles",
                    headers: ["Account", "System Role", "Hats"],
                    rows: orgUsers.map((account) => [
                      account.displayName,
                      account.role,
                      hatsFor(data, account.id).map((h) => HAT_LABEL[h]).join("; "),
                    ]),
                  }
            }
          />
        )}
      />
      <LineTabs value={securityTab} onChange={setSecurityTab} tabs={[{ id: "roles", label: "Roles" }, { id: "access", label: "Your Access" }, { id: "history", label: "Sign-In History" }]} />
      <StatTiles items={[
        { label: "Organisation Accounts", value: String(orgUsers.length), tone: "blue" },
        { label: "Recent Sign-Ins", value: String(data.sessions.length), tone: "green" },
        { label: "Retention", value: `${data.tenant.settings?.retentionYears ?? data.platformConfig.retentionYears} Years`, tone: "amber" },
        { label: "Session Limit", value: `${data.platformConfig.sessionMinutes} Min`, tone: "blue" },
      ]} />
      {securityTab === "roles" && (
      <section className="suite-card overflow-auto">
        <h2 className="font-semibold">Organisation roles</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">An organisation administrator assigns hats. The underlying permission still blocks an auditor from editing, and an employee from opening other people&apos;s slates.</p>
        <table className="data-table mt-3">
          <thead><tr><th>Account</th><th>System role</th><th>2FA</th><th>Hats</th></tr></thead>
          <tbody>
            {orgUsers.map((account) => {
              const mine = hatsFor(data, account.id);
              return (
                <tr key={account.id}>
                  <td>{account.displayName}</td>
                  <td>{account.role.replaceAll("_", " ")}</td>
                  <td><span className={`pill ${account.mfaEnabled ? "ok" : "wait"}`}>{account.mfaEnabled ? "Enabled" : "Off"}</span></td>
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
      <div className="space-y-4">
        <AuthenticatorCard id="security-authenticator" />
        <section className="suite-card">
          <h2 className="font-semibold">What your account can do</h2>
          <p className="mt-2 text-sm">{permissionsFor(user.role).join(" · ")}</p>
          <p className="mt-3 text-sm text-[var(--muted)]">{data.platformConfig.exportRole} Documents on an employee profile are visible only inside that person&apos;s scope.</p>
        </section>
      </div>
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

function resolveAssessmentCategory(row: Assessment): NonNullable<Assessment["category"]> {
  if (row.category) return row.category;
  const kind = (row.kind || "").toLowerCase();
  if (kind.includes("qualif") || kind.includes("certif") || kind.includes("educat") || kind.includes("degree")) return "qualifications";
  if (kind.includes("experien") || kind.includes("tenure") || kind.includes("history")) return "experience";
  if (kind.includes("leader") || kind.includes("manage") || kind.includes("supervis") || kind.includes("readiness")) return "leadership";
  if (kind.includes("competen") || kind.includes("complianc") || kind.includes("skill") || kind.includes("technic")) return "competency";
  if (kind.includes("potent") || kind.includes("9-box") || kind.includes("talent")) return "potential";
  if (kind.includes("develop") || kind.includes("train") || kind.includes("coach") || kind.includes("growth")) return "development";
  return "performance";
}

const READINESS_BADGE: Record<string, { label: string; cls: string }> = {
  ready_now: { label: "Ready now", cls: "ok" },
  ready_1_2: { label: "1–2 years", cls: "wait" },
  ready_3_5: { label: "3–5 years", cls: "muted" },
  not_ready: { label: "Not ready", cls: "bad" },
};

export function AssessmentDesk() {
  const { data, user, orgName, tx } = useWorkspace();
  const openProfile = useProfile();
  const { error, savedMsg, busy, run } = useSave();
  // Strictly exclude removed / separated employees from every Assessment & Evaluation view and dropdown
  const activePeople = activePeopleInScope(data, user);
  const activePersonIds = new Set(activePeople.map((person) => person.id));
  const [selectedAssessments, setSelectedAssessments] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);

  const ASSESSMENT_TABS = [
    {
      id: "qualifications_experience",
      label: "Qualifications & Experience",
      categories: ["qualifications", "experience"] as const,
      defaultCategory: "qualifications",
      summary: "Verify credentials, academic qualifications, professional licenses, and prior work experience.",
      methodPlaceholder: "e.g. Credential audit, degree & CV verification",
      evidencePlaceholder: "e.g. MBA, CIB certification, 6 yrs branch operations",
    },
    {
      id: "performance",
      label: "Performance",
      categories: ["performance"] as const,
      defaultCategory: "performance",
      summary: "Review weighted KPI attainment, appraisal outcomes, and verified task execution.",
      methodPlaceholder: "e.g. Quarterly KPI review, output scorecard",
      evidencePlaceholder: "e.g. 4.35/5 weighted KPI, 94% on-time task delivery",
    },
    {
      id: "competence",
      label: "Competence",
      categories: ["competency"] as const,
      defaultCategory: "competency",
      summary: "Measure proficiency against strategic role competencies, approved ratings, and skill gaps.",
      methodPlaceholder: "e.g. Competency panel, technical case study",
      evidencePlaceholder: "e.g. Rated Advanced in Credit Risk & Compliance",
    },
    {
      id: "leadership",
      label: "Leadership Readiness",
      categories: ["leadership"] as const,
      defaultCategory: "leadership",
      summary: "Assess span of control, succession bench standing, acting-cover readiness, and leadership delivery.",
      methodPlaceholder: "e.g. Acting-cover review, leadership simulation",
      evidencePlaceholder: "e.g. Led 7 direct reports; covered branch manager chair",
    },
    {
      id: "potential",
      label: "Potential",
      categories: ["potential"] as const,
      defaultCategory: "potential",
      summary: "Evaluate growth trajectory, 9-Box potential placement, talent pool standing, 360° feedback, and peer kudos.",
      methodPlaceholder: "e.g. 9-Box calibration, growth-potential interview",
      evidencePlaceholder: "e.g. High learning agility, 360° avg 4.6/5, Talent Pool",
    },
    {
      id: "development",
      label: "Development",
      categories: ["development"] as const,
      defaultCategory: "development",
      summary: "Track active development plans, training programme completions, and career progression mobility.",
      methodPlaceholder: "e.g. Development milestone check, training follow-up",
      evidencePlaceholder: "e.g. Completed Executive Leadership course; 85% plan progress",
    },
  ] as const;

  type AssessmentTabId = (typeof ASSESSMENT_TABS)[number]["id"];
  const [tab, setTab] = useState<AssessmentTabId>("qualifications_experience");
  const activeTabDef = ASSESSMENT_TABS.find((t) => t.id === tab) ?? ASSESSMENT_TABS[0];

  const scopedAssessments = data.assessments.filter((row) => activePersonIds.has(row.personId));
  const shown = scopedAssessments.filter((row) =>
    (activeTabDef.categories as readonly string[]).includes(resolveAssessmentCategory(row)),
  );
  const scopedRoles = rolesInScope(data, user);
  const allGaps = competencyGaps(data).filter((g) => activePersonIds.has(g.personId));
  const review = canReviewPlan(data, user);
  const canDel = user.role !== "auditor" && user.role !== "employee" && user.role !== "super_admin";
  const validSelected = selectedAssessments.filter((id) => shown.some((r) => r.id === id));

  const tabStats = (() => {
    const approvedCount = shown.filter((r) => r.status === "approved").length;
    const pendingCount = shown.filter((r) => r.status === "submitted").length;
    if (tab === "qualifications_experience") {
      const validCreds = activePeople.reduce((s, p) => s + p.credentials.filter((c) => c.status === "valid").length, 0);
      const flaggedCreds = activePeople.reduce((s, p) => s + p.credentials.filter((c) => c.status !== "valid").length, 0);
      return [
        { label: "Active Staff", value: String(activePeople.length), tone: "blue" as const },
        { label: "Valid Credentials", value: String(validCreds), tone: "green" as const },
        { label: "Expiring / Missing", value: String(flaggedCreds), tone: flaggedCreds ? ("amber" as const) : ("green" as const) },
        { label: "Recorded Evaluations", value: String(shown.length), tone: "teal" as const },
      ];
    }
    if (tab === "performance") {
      const scores = activePeople
        .map((p) => weightedScore(data.kpis.filter((k) => k.personId === p.id)))
        .filter((s) => s > 0);
      const avgKpi = scores.length ? formatScore(scores.reduce((a, b) => a + b, 0) / scores.length) : "—";
      const openAppraisals = data.appraisals.filter((a) => activePersonIds.has(a.personId) && a.stage !== "finalized").length;
      return [
        { label: "Avg KPI Score", value: avgKpi, tone: "blue" as const },
        { label: "Open Appraisals", value: String(openAppraisals), tone: "amber" as const },
        { label: "Performance Evals", value: String(shown.length), tone: "teal" as const },
        { label: "Approved", value: String(approvedCount), tone: "green" as const },
      ];
    }
    if (tab === "competence") {
      const approvedRatings = (data.competencyRatings ?? []).filter((r) => activePersonIds.has(r.personId) && r.status === "approved").length;
      return [
        { label: "Approved Ratings", value: String(approvedRatings), tone: "green" as const },
        { label: "Open Competency Gaps", value: String(allGaps.length), tone: allGaps.length ? ("amber" as const) : ("green" as const) },
        { label: "Competence Evals", value: String(shown.length), tone: "blue" as const },
        { label: "Pending Review", value: String(pendingCount), tone: "teal" as const },
      ];
    }
    if (tab === "leadership") {
      const readyNowIds = new Set(
        scopedRoles.flatMap((r) => r.successors.filter((s) => activePersonIds.has(s.personId) && s.readiness === "ready_now").map((s) => s.personId)),
      );
      const benchIds = new Set(
        scopedRoles.flatMap((r) => r.successors.filter((s) => activePersonIds.has(s.personId)).map((s) => s.personId)),
      );
      return [
        { label: "Ready-Now Leaders", value: String(readyNowIds.size), tone: "green" as const },
        { label: "On Succession Bench", value: String(benchIds.size), tone: "blue" as const },
        { label: "Leadership Evals", value: String(shown.length), tone: "teal" as const },
        { label: "Pending Review", value: String(pendingCount), tone: "amber" as const },
      ];
    }
    if (tab === "potential") {
      const highPot = activePeople.filter((p) => (p.potential ?? 0) >= 3).length;
      const poolCount = data.talentPool.filter((t) => activePersonIds.has(t.personId)).length;
      return [
        { label: "High Potential", value: String(highPot), tone: "green" as const },
        { label: "In Talent Pool", value: String(poolCount), tone: "blue" as const },
        { label: "Potential Evals", value: String(shown.length), tone: "teal" as const },
        { label: "Pending Review", value: String(pendingCount), tone: "amber" as const },
      ];
    }
    const scopedPlans = (data.developmentPlans ?? []).filter((pl) => activePersonIds.has(pl.personId));
    const avgProgress = scopedPlans.length
      ? `${Math.round(scopedPlans.reduce((s, pl) => s + pl.progress, 0) / scopedPlans.length)}%`
      : "—";
    return [
      { label: "Development Plans", value: String(scopedPlans.length), tone: "blue" as const },
      { label: "Avg Plan Progress", value: avgProgress, tone: "green" as const },
      { label: "Development Evals", value: String(shown.length), tone: "teal" as const },
      { label: "Pending Review", value: String(pendingCount), tone: "amber" as const },
    ];
  })();

  return (
    <section className="console-page studio-page">
      <PageHead
        icon={<ClipboardCheck size={22} />}
        title="Assessment & Evaluation"
        subtitle="Evaluate Active Employees Based on Qualifications, Experience, Performance, Competence, Leadership Readiness, Potential, and Development."
        actions={(
          <>
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-assessments-${tab}`,
                sheetName: activeTabDef.label,
                headers: ["Employee", "Category", "Method", "Score", "Assessor", "Status", "Evidence", "Date"],
                rows: shown.map((row) => [
                  fullName(activePeople.find((p) => p.id === row.personId)),
                  resolveAssessmentCategory(row),
                  row.kind,
                  row.score,
                  row.assessor ?? "",
                  row.status ?? "recorded",
                  row.evidence || row.notes,
                  row.date,
                ]),
              })}
            />
            {user.role !== "auditor" && user.role !== "employee" && activePeople.length > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => document.getElementById("new-assessment")?.scrollIntoView({ behavior: "smooth" })}
              >
                {tx("+ New Assessment")}
              </button>
            )}
          </>
        )}
      />
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      <LineTabs
        value={tab}
        onChange={(next) => {
          setTab(next as AssessmentTabId);
          setSelectedAssessments([]);
        }}
        tabs={ASSESSMENT_TABS.map((t) => ({ id: t.id, label: t.label }))}
      />

      <Stage tab={tab}>
        <div className="space-y-4">
          <p className="text-sm text-[var(--muted)]">{tx(activeTabDef.summary)}</p>

          <StatTiles items={tabStats} />

          {tab === "qualifications_experience" && (
            <Panel title="Recorded Qualifications & Work Experience">
              {activePeople.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No active employees in scope. Add or import staff on the Employee Management page to review qualifications and experience.</p>
              ) : (
                <div className="overflow-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Position</th>
                        <th>Qualifications / Credentials</th>
                        <th>Experience History</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePeople.slice(0, 15).map((person) => (
                        <tr key={person.id}>
                          <td>
                            <button type="button" className="inline-flex items-center gap-2 text-left hover:underline" onClick={() => openProfile(person.id)}>
                              <Face name={fullName(person)} src={person.avatarDataUrl} size={28} />
                              <span className="font-semibold">{fullName(person)}</span>
                            </button>
                          </td>
                          <td className="text-[var(--muted)]">{person.title}</td>
                          <td className="text-sm">
                            {person.credentials.length > 0
                              ? person.credentials.map((c) => `${c.label} (${c.status})`).join(", ")
                              : person.education?.length
                                ? person.education.map((e) => `${e.qualification} (${e.year})`).join(", ")
                                : "—"}
                          </td>
                          <td className="text-sm text-[var(--muted)]">
                            {person.history?.length
                              ? person.history.map((h) => `${h.title} (${h.from})`).join(" → ")
                              : `Hired ${person.hiredOn}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {tab === "performance" && (
            <Panel title="KPI, Appraisal & Task Performance Snapshot">
              {activePeople.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No active employees in scope to evaluate performance.</p>
              ) : (
                <div className="overflow-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Weighted KPI</th>
                        <th>KPIs On Target</th>
                        <th>Latest Appraisal</th>
                        <th>Task Execution</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePeople.slice(0, 15).map((person) => {
                        const kpis = data.kpis.filter((k) => k.personId === person.id);
                        const score = weightedScore(kpis);
                        const onTarget = kpis.filter((k) => rag(k) === "green").length;
                        const appraisal = data.appraisals.find((a) => a.personId === person.id);
                        const pTasks = (data.tasks ?? []).filter((t) => t.assigneePersonId === person.id);
                        const doneTasks = pTasks.filter((t) => t.status === "completed");
                        const onTimeTasks = doneTasks.filter((t) => t.onTime !== false).length;
                        return (
                          <tr key={person.id}>
                            <td>
                              <button type="button" className="inline-flex items-center gap-2 text-left hover:underline" onClick={() => openProfile(person.id)}>
                                <Face name={fullName(person)} src={person.avatarDataUrl} size={28} />
                                <span className="font-semibold">{fullName(person)}</span>
                              </button>
                            </td>
                            <td>
                              {score > 0 ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="font-semibold">{formatScore(score)}</span>
                                  <span className={`pill ${score >= 4 ? "ok" : score >= 3 ? "wait" : "bad"}`}>{gradeFromScore(score)}</span>
                                </span>
                              ) : (
                                <span className="text-[var(--muted)]">Not scored</span>
                              )}
                            </td>
                            <td className="text-sm">{kpis.length ? `${onTarget} / ${kpis.length}` : "—"}</td>
                            <td className="text-sm text-[var(--muted)]">
                              {appraisal
                                ? `${appraisal.cycle} · ${appraisal.stage}${appraisal.finalScore ? ` (${appraisal.finalScore})` : ""}`
                                : "No appraisal"}
                            </td>
                            <td className="text-sm">
                              {pTasks.length
                                ? `${doneTasks.length}/${pTasks.length} done${doneTasks.length ? ` · ${Math.round((onTimeTasks / doneTasks.length) * 100)}% on-time` : ""}`
                                : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {tab === "competence" && (
            <Panel title="Competency Ratings & Skill Gaps">
              {activePeople.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No active employees in scope to review competencies.</p>
              ) : (
                <div className="overflow-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Approved Ratings</th>
                        <th>Open Competency Gaps</th>
                        <th>Key Skills</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePeople.slice(0, 15).map((person) => {
                        const ratings = (data.competencyRatings ?? []).filter((r) => r.personId === person.id);
                        const approved = ratings.filter((r) => r.status === "approved").length;
                        const pGaps = allGaps.filter((g) => g.personId === person.id);
                        return (
                          <tr key={person.id}>
                            <td>
                              <button type="button" className="inline-flex items-center gap-2 text-left hover:underline" onClick={() => openProfile(person.id)}>
                                <Face name={fullName(person)} src={person.avatarDataUrl} size={28} />
                                <span className="font-semibold">{fullName(person)}</span>
                              </button>
                            </td>
                            <td className="text-sm">{ratings.length ? `${approved} / ${ratings.length} approved` : "Not rated"}</td>
                            <td className="text-sm">
                              {pGaps.length > 0 ? (
                                <span className="text-[var(--warning)]">{pGaps.slice(0, 2).map((g) => `${g.gap} (${g.actual} → ${g.required})`).join(", ")}{pGaps.length > 2 ? ` +${pGaps.length - 2} more` : ""}</span>
                              ) : ratings.length > 0 ? (
                                <span className="pill ok">All met</span>
                              ) : (
                                <span className="text-[var(--muted)]">—</span>
                              )}
                            </td>
                            <td className="text-sm text-[var(--muted)]">{person.skills.length ? person.skills.slice(0, 4).join(", ") : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {tab === "leadership" && (
            <Panel title="Leadership Readiness & Succession Standing">
              {activePeople.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No active employees in scope to evaluate leadership readiness.</p>
              ) : (
                <div className="overflow-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Direct Reports</th>
                        <th>Succession Bench</th>
                        <th>Readiness Band</th>
                        <th>Leadership Tasks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePeople.slice(0, 15).map((person) => {
                        const reports = directReports(data, person.id).filter((r) => r.status !== "separated").length;
                        const slates = scopedRoles
                          .map((r) => ({ role: r, entry: r.successors.find((s) => s.personId === person.id) }))
                          .filter((x): x is { role: (typeof scopedRoles)[number]; entry: NonNullable<typeof x.entry> } => Boolean(x.entry));
                        const topSlate = slates[0];
                        const badge = topSlate ? READINESS_BADGE[topSlate.entry.readiness] ?? { label: topSlate.entry.readiness, cls: "muted" } : null;
                        const leaderTasks = (data.tasks ?? []).filter((t) => t.assigneePersonId === person.id && t.category === "leadership" && t.status === "completed").length;
                        return (
                          <tr key={person.id}>
                            <td>
                              <button type="button" className="inline-flex items-center gap-2 text-left hover:underline" onClick={() => openProfile(person.id)}>
                                <Face name={fullName(person)} src={person.avatarDataUrl} size={28} />
                                <span className="font-semibold">{fullName(person)}</span>
                              </button>
                            </td>
                            <td className="text-sm">{reports > 0 ? `${reports} report${reports === 1 ? "" : "s"}` : "Individual contributor"}</td>
                            <td className="text-sm text-[var(--muted)]">
                              {slates.length ? slates.map((s) => `${s.role.title} (#${s.entry.rank})`).join(", ") : "Not nominated"}
                            </td>
                            <td>
                              {badge ? <span className={`pill ${badge.cls}`}>{badge.label}</span> : <span className="pill muted">Unrated</span>}
                            </td>
                            <td className="text-sm">{leaderTasks > 0 ? `${leaderTasks} completed` : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {tab === "potential" && (
            <Panel title="High-Potential, 9-Box & Peer Endorsement">
              {activePeople.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No active employees in scope to review potential.</p>
              ) : (
                <div className="overflow-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Leadership Potential</th>
                        <th>9-Box Placement</th>
                        <th>Talent Pool</th>
                        <th>360° Feedback</th>
                        <th>Recognition</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePeople.slice(0, 15).map((person) => {
                        const potLevel = person.potential ?? 2;
                        const potLabel = potLevel >= 3 ? "High" : potLevel === 2 ? "Medium" : "Developing";
                        const box = data.nineBox.find((b) => b.personId === person.id);
                        const pool = data.talentPool.find((t) => t.personId === person.id);
                        const fb = data.feedback360.filter((f) => f.subjectId === person.id);
                        const fbAvg = fb.length ? (fb.reduce((s, f) => s + f.score, 0) / fb.length).toFixed(1) : null;
                        const pts = data.kudos.filter((k) => k.toId === person.id).reduce((s, k) => s + k.points, 0);
                        return (
                          <tr key={person.id}>
                            <td>
                              <button type="button" className="inline-flex items-center gap-2 text-left hover:underline" onClick={() => openProfile(person.id)}>
                                <Face name={fullName(person)} src={person.avatarDataUrl} size={28} />
                                <span className="font-semibold">{fullName(person)}</span>
                              </button>
                            </td>
                            <td>
                              <span className={`pill ${potLevel >= 3 ? "ok" : potLevel === 2 ? "wait" : "muted"}`}>{potLabel}</span>
                            </td>
                            <td className="text-sm capitalize text-[var(--muted)]">
                              {box ? `${box.performance} perf · ${box.potential} pot` : "Auto / unplaced"}
                            </td>
                            <td className="text-sm">{pool ? <span className="pill ok">{pool.pool}</span> : "—"}</td>
                            <td className="text-sm">{fbAvg ? `${fbAvg} / 5 (${fb.length})` : "—"}</td>
                            <td className="text-sm">{pts > 0 ? `${pts} pts` : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {tab === "development" && (
            <Panel title="Development Plans, Training & Career Mobility">
              {activePeople.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No active employees in scope to review development progress.</p>
              ) : (
                <div className="overflow-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Development Plans</th>
                        <th>Avg Progress</th>
                        <th>Training Courses</th>
                        <th>Career Aspiration</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePeople.slice(0, 15).map((person) => {
                        const plans = (data.developmentPlans ?? []).filter((pl) => pl.personId === person.id);
                        const donePlans = plans.filter((pl) => pl.progress >= 100 || pl.status === "completed").length;
                        const avgPct = plans.length ? Math.round(plans.reduce((s, pl) => s + pl.progress, 0) / plans.length) : 0;
                        const enrolled = (data.courses ?? []).flatMap((c) => c.enrolments.filter((e) => e.personId === person.id));
                        const completedCourses = enrolled.filter((e) => e.attendance === "completed").length;
                        return (
                          <tr key={person.id}>
                            <td>
                              <button type="button" className="inline-flex items-center gap-2 text-left hover:underline" onClick={() => openProfile(person.id)}>
                                <Face name={fullName(person)} src={person.avatarDataUrl} size={28} />
                                <span className="font-semibold">{fullName(person)}</span>
                              </button>
                            </td>
                            <td className="text-sm">{plans.length ? `${donePlans} / ${plans.length} completed` : "No active plans"}</td>
                            <td style={{ minWidth: 130 }}>
                              {plans.length ? (
                                <div className="flex items-center gap-2">
                                  <ProgressBar value={avgPct} color={avgPct >= 80 ? "#16A34A" : avgPct >= 40 ? "#2563EB" : "#F59E0B"} />
                                  <span className="text-xs font-semibold">{avgPct}%</span>
                                </div>
                              ) : (
                                <span className="text-sm text-[var(--muted)]">—</span>
                              )}
                            </td>
                            <td className="text-sm">{enrolled.length ? `${completedCourses} / ${enrolled.length} completed` : "—"}</td>
                            <td className="text-sm text-[var(--muted)]">
                              {person.aspirations || person.mobility
                                ? `${person.aspirations ?? ""}${person.aspirations && person.mobility ? " · " : ""}${person.mobility ?? ""}`
                                : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {canDel && shown.length > 0 && (
            <BulkActionBar
              selectedCount={validSelected.length}
              totalCount={shown.length}
              allSelected={validSelected.length === shown.length}
              onToggleAll={() => setSelectedAssessments(validSelected.length === shown.length ? [] : shown.map((r) => r.id))}
              onClear={() => setSelectedAssessments([])}
              deleting={deleting}
              onDelete={async () => {
                if (!(await confirmDialog(`Delete ${validSelected.length} assessment(s)?`))) return;
                setDeleting(true);
                await run(deleteEntriesAction("assessment", validSelected), "Assessments deleted.");
                setDeleting(false);
                setSelectedAssessments([]);
              }}
            />
          )}

          <Panel title={`${activeTabDef.label} Evaluations (${shown.length})`}>
            <div className="overflow-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    {canDel && <th style={{ width: 36 }} aria-label="Select" />}
                    <th>Employee</th>
                    <th>Category</th>
                    <th>Method</th>
                    <th>Score</th>
                    <th>Assessor</th>
                    <th>Status</th>
                    <th>Evidence</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => {
                    const person = activePeople.find((p) => p.id === row.personId);
                    return (
                      <tr key={row.id}>
                        {canDel && (
                          <td>
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded accent-[var(--primary)]"
                              checked={validSelected.includes(row.id)}
                              onChange={() => setSelectedAssessments((prev) => prev.includes(row.id) ? prev.filter((id) => id !== row.id) : [...prev, row.id])}
                              aria-label="Select assessment"
                            />
                          </td>
                        )}
                        <td className="font-semibold">
                          {person ? (
                            <button type="button" className="hover:underline" onClick={() => openProfile(person.id)}>
                              {fullName(person)}
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="capitalize">{resolveAssessmentCategory(row)}</td>
                        <td>{row.kind}</td>
                        <td className="font-semibold">{row.score} / 5</td>
                        <td>{row.assessor ?? "—"}</td>
                        <td><span className={`pill ${row.status === "approved" ? "ok" : row.status === "submitted" ? "wait" : "muted"}`}>{row.status ?? "recorded"}</span></td>
                        <td>{row.evidence || row.notes}</td>
                        <td>
                          <span className="inline-flex items-center gap-1.5">
                            {review && row.status === "submitted" && <button type="button" className="btn slim" disabled={busy} onClick={() => void run(decideAssessmentAction(row.id, "approved"), "Assessment approved.")}>Approve</button>}
                            {canDel && (
                              <button
                                type="button"
                                className="icon-btn grid"
                                aria-label="Delete assessment"
                                disabled={busy}
                                onClick={async () => {
                                  if (await confirmDialog("Delete this assessment?")) {
                                    void run(deleteEntryAction("assessment", row.id), "Assessment deleted.");
                                  }
                                }}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {shown.length === 0 && (
                    <tr>
                      <td colSpan={canDel ? 9 : 8} className="py-8 text-center text-sm text-[var(--muted)]">
                        No {activeTabDef.label.toLowerCase()} evaluations recorded yet for active employees.{user.role !== "auditor" && user.role !== "employee" && activePeople.length > 0 ? " Use the form below to submit one." : ""}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          {user.role !== "auditor" && user.role !== "employee" && (
            <form key={tab} id="new-assessment" className="suite-card grid gap-2 md:grid-cols-2" onSubmit={async (event) => {
              event.preventDefault();
              if (activePeople.length === 0) return;
              const formEl = event.currentTarget;
              const form = new FormData(formEl);
              const ok = await run(
                saveAssessmentAction({
                  personId: String(form.get("personId")),
                  roleId: String(form.get("roleId") || "") || undefined,
                  category: String(form.get("category") || activeTabDef.defaultCategory),
                  kind: String(form.get("kind")),
                  score: Number(form.get("score")),
                  notes: String(form.get("notes")),
                  evidence: String(form.get("evidence")),
                }),
                `${activeTabDef.label} evaluation submitted.`,
              );
              if (ok) formEl.reset();
            }}>
              <h2 className="font-semibold md:col-span-2">Record a {activeTabDef.label} Evaluation</h2>
              <p className="text-sm text-[var(--muted)] md:col-span-2">{data.tenant.settings?.assessmentMethod || activeTabDef.summary}</p>
              {activePeople.length === 0 ? (
                <p className="text-sm text-[var(--muted)] md:col-span-2">No active employees are available in your scope. Add or import staff on Employee Management before recording an evaluation.</p>
              ) : (
                <>
                  <select className="field" name="personId" aria-label="Employee" required>
                    {activePeople.map((person) => <option key={person.id} value={person.id}>{fullName(person)}</option>)}
                  </select>
                  <select className="field" name="roleId" aria-label="Strategic role">
                    <option value="">No target strategic role</option>
                    {scopedRoles.map((role) => <option key={role.id} value={role.id}>{role.title}</option>)}
                  </select>
                  {activeTabDef.categories.length > 1 ? (
                    <select className="field" name="category" aria-label="Category" defaultValue={activeTabDef.defaultCategory}>
                      {activeTabDef.categories.map((item) => <option key={item} value={item} className="capitalize">{item}</option>)}
                    </select>
                  ) : (
                    <input type="hidden" name="category" value={activeTabDef.defaultCategory} />
                  )}
                  <input className="field" name="kind" placeholder={activeTabDef.methodPlaceholder} aria-label="Method" />
                  <input className="field" name="score" type="number" min={1} max={5} step={0.1} defaultValue={3} aria-label="Score" />
                  <input className="field" name="evidence" placeholder={activeTabDef.evidencePlaceholder} aria-label="Evidence" />
                  <textarea className="field md:col-span-2" name="notes" placeholder={`Comments for this ${activeTabDef.label.toLowerCase()} evaluation`} aria-label="Comments" />
                  <button type="submit" className="btn w-fit" disabled={busy}>{busy ? "Submitting…" : "Submit for approval"}</button>
                </>
              )}
            </form>
          )}
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
        </div>
      </Stage>
    </section>
  );
}

export function SuccessionReports() {
  const { data, user, orgName } = useWorkspace();
  const roles = rolesInScope(data, user);
  const people = activePeopleInScope(data, user);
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
      <PageHead
        icon={<BarChart3 size={22} />}
        title="Reports & Analytics"
        subtitle="Succession Coverage, Leadership Pipeline, and Retirement Risk Across Strategic Roles."
        actions={(
          <>
            <ExportMenu
              label="Export Report"
              getData={() => ({
                filename: `${orgName}-succession-report`,
                sheetName: "Succession Report",
                headers: ["Position", "Unit", "Impact", "Vacancy Risk", "Retirement Risk", "Ready Now Count", "Total Bench"],
                rows: roles.map((r) => [
                  r.title,
                  data.units.find((u) => u.id === r.unitId)?.name ?? "",
                  r.impact,
                  r.vacancy,
                  r.retirementRisk ?? 1,
                  r.successors.filter((s) => s.readiness === "ready_now" && !s.provisional).length,
                  r.successors.length,
                ]),
              })}
            />
            <button type="button" className="btn ghost slim" onClick={() => window.print()}>Print</button>
          </>
        )}
      />
      <StatTiles items={[
        { label: "Coverage", value: `${health.coverage}%`, tone: "green" },
        { label: "Strategic roles without ready now", value: String(uncovered.length), tone: "red" },
        { label: "Competency gaps", value: String(gaps.length), tone: "amber" },
        { label: "Conflicts", value: String(conflicts.length), tone: "blue" },
      ]} />
      <div className="console-main">
        <Panel title="Succession Coverage" icon={<PieChart size={15} />}>
          <Donut center={`${health.coverage}%`} caption="Covered" parts={[{ name: "Covered", value: health.coverage, color: "#2563EB" }, { name: "Open", value: Math.max(0, 100 - health.coverage), color: "#E2E8F0" }]} />
        </Panel>
        <Panel title="Talent Pipeline" icon={<BarChart3 size={15} />}>
          <Bars rows={pipeline.length ? pipeline : [{ label: "Bench", value: people.length, color: "#3B82F6" }]} />
        </Panel>
        <Panel title="Retirement Risk" icon={<AlertTriangle size={15} />}>
          <Bars rows={risk.slice(0, 6).map((value, index) => ({ label: roles[index]?.title.split(" ")[0] ?? String(index + 1), value, color: value >= 4 ? "#DC2626" : "#93C5FD" }))} />
        </Panel>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <article className="suite-card">
          <h2 className="font-semibold">Strategic roles without a ready-now successor</h2>
          <ul className="mt-2 space-y-1 text-sm">{uncovered.map((role) => <li key={role.id}>{role.title}</li>)}{uncovered.length === 0 && <li>Every strategic role in view has a ready-now name.</li>}</ul>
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
    <form className="panel space-y-4" onSubmit={async (event) => {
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
      <div className="flex items-center gap-3">
        <span className="page-head-ico !h-10 !w-10 shrink-0"><Bell size={18} /></span>
        <div>
          <h2 className="text-base font-bold">Notification Preferences</h2>
          <p className="text-sm text-[var(--muted)]">Choose which workspace updates and reminders appear in your alert stream.</p>
        </div>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {fields.map((field) => (
          <label key={field.key} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_40%,var(--surface))] px-3.5 py-2.5 text-sm font-medium transition hover:border-[var(--primary)]/40">
            <span>{field.label}</span>
            <input type="checkbox" className="h-4 w-4 rounded accent-[var(--primary)]" name={field.key} defaultChecked={Boolean(pref[field.key])} />
          </label>
        ))}
      </div>
      <button className="btn slim">Save preferences</button>
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
    </form>
  );
}

export function StructureExtras() {
  const { data, user } = useWorkspace();
  const { error, savedMsg, run } = useSave();
  const [selectedFamilies, setSelectedFamilies] = useState<string[]>([]);
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  if (!can(user.role, "org.manage")) return null;
  const validFamilies = selectedFamilies.filter((id) => data.families.some((f) => f.id === id));
  const validGrades = selectedGrades.filter((id) => data.grades.some((g) => g.id === id));
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="suite-card">
        <h2 className="font-semibold">Job families and grades</h2>
        {savedMsg && <p className="mt-2 text-sm text-[var(--success)]">{savedMsg}</p>}
        {data.families.length > 0 && (
          <div className="mt-2">
            <BulkActionBar
              selectedCount={validFamilies.length}
              totalCount={data.families.length}
              allSelected={validFamilies.length === data.families.length}
              onToggleAll={() => setSelectedFamilies(validFamilies.length === data.families.length ? [] : data.families.map((f) => f.id))}
              onClear={() => setSelectedFamilies([])}
              deleting={deleting}
              onDelete={async () => {
                if (!(await confirmDialog(`Delete ${validFamilies.length} job famil${validFamilies.length === 1 ? "y" : "ies"}?`))) return;
                setDeleting(true);
                await run(deleteEntriesAction("family", validFamilies), "Job families deleted.");
                setDeleting(false);
                setSelectedFamilies([]);
              }}
            />
          </div>
        )}
        <ul className="mt-2 space-y-1.5 text-sm">
          {data.families.map((family) => (
            <li key={family.id} className="flex items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-[var(--primary)]"
                  checked={validFamilies.includes(family.id)}
                  onChange={() => setSelectedFamilies((prev) => prev.includes(family.id) ? prev.filter((id) => id !== family.id) : [...prev, family.id])}
                />
                <span><span className="font-semibold">{family.name}.</span> {family.description}</span>
              </label>
              <button type="button" className="icon-btn grid shrink-0" aria-label={`Delete ${family.name}`} onClick={() => void run(deleteEntryAction("family", family.id), "Job family deleted.")}>
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
        {data.grades.length > 0 && (
          <div className="mt-3">
            <BulkActionBar
              selectedCount={validGrades.length}
              totalCount={data.grades.length}
              allSelected={validGrades.length === data.grades.length}
              onToggleAll={() => setSelectedGrades(validGrades.length === data.grades.length ? [] : data.grades.map((g) => g.id))}
              onClear={() => setSelectedGrades([])}
              deleting={deleting}
              onDelete={async () => {
                if (!(await confirmDialog(`Delete ${validGrades.length} job grade(s)?`))) return;
                setDeleting(true);
                await run(deleteEntriesAction("grade", validGrades), "Job grades deleted.");
                setDeleting(false);
                setSelectedGrades([]);
              }}
            />
          </div>
        )}
        <ul className="mt-2 space-y-1.5 text-sm text-[var(--muted)]">
          {data.grades.map((grade) => (
            <li key={grade.id} className="flex items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-[var(--primary)]"
                  checked={validGrades.includes(grade.id)}
                  onChange={() => setSelectedGrades((prev) => prev.includes(grade.id) ? prev.filter((id) => id !== grade.id) : [...prev, grade.id])}
                />
                <span>{grade.name} · level {grade.level}</span>
              </label>
              <button type="button" className="icon-btn grid shrink-0" aria-label={`Delete ${grade.name}`} onClick={() => void run(deleteEntryAction("grade", grade.id), "Job grade deleted.")}>
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
        <form className="mt-3 grid gap-2" onSubmit={async (event) => {
          event.preventDefault();
          const formEl = event.currentTarget;
          const form = new FormData(formEl);
          const ok = await run(await addFamilyAction(String(form.get("name")), String(form.get("description"))), "Job family added.");
          if (ok) formEl.reset();
        }}>
          <input className="field" name="name" placeholder="New job family" aria-label="Job family" required />
          <input className="field" name="description" placeholder="What this family covers" aria-label="Family description" />
          <button className="btn slim w-fit">Add family</button>
        </form>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (event) => {
          event.preventDefault();
          const formEl = event.currentTarget;
          const form = new FormData(formEl);
          const ok = await run(await addGradeAction(String(form.get("name")), Number(form.get("level")), String(form.get("familyId"))), "Job grade added.");
          if (ok) formEl.reset();
        }}>
          <input className="field max-w-[10rem]" name="name" placeholder="Grade name" aria-label="Grade name" required />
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
