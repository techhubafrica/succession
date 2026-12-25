"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Award,
  Briefcase,
  Check,
  CheckCircle2,
  Dices,
  Filter,
  History,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  UserCheck,
  Users,
} from "lucide-react";
import { Face, Modal } from "@/components/workspace/console";
import { useProfile } from "@/components/workspace/person-sheet";
import { useWorkspace } from "@/components/workspace/state";
import { fullName, peopleInScope } from "@/lib/scope";
import {
  evaluateSuccessionCandidates,
  filterCandidatesByCriteria,
  runRandomSuccessionSelector,
  type CandidateCriteriaFilter,
  type RandomSelectorResult,
  type SelectorMode,
  type SuccessionCandidateEvaluation,
} from "@/lib/succession-engine";
import type { CriticalRole, Snapshot } from "@/lib/types";

const READINESS_LABEL: Record<string, string> = {
  ready_now: "Ready now",
  ready_1_2: "1–2 years",
  ready_3_5: "3–5 years",
  not_assessed: "Not assessed",
  not_ready: "In development",
};

/* ============================================================================
 * 1. Position Selector & "Choose Position for Succession" Modal
 * ========================================================================== */

export function PositionSuccessionPicker({
  roles,
  activeRole,
  onSelectRole,
  onPositionCreated,
  onOpenSelector,
  canEdit,
}: {
  roles: CriticalRole[];
  activeRole: CriticalRole | undefined;
  onSelectRole: (roleId: string) => void;
  onPositionCreated: (roleId: string, snapshot: Snapshot, message: string) => void;
  onOpenSelector: () => void;
  canEdit: boolean;
}) {
  const { data } = useWorkspace();
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [unitId, setUnitId] = useState("");
  const [holderId, setHolderId] = useState("");
  const [criticality, setCriticality] = useState<"strategic" | "operational" | "specialist">("strategic");
  const [impact, setImpact] = useState(4);
  const [vacancy, setVacancy] = useState(3);
  const [description, setDescription] = useState("");
  const [selectedSuggestedKeys, setSelectedSuggestedKeys] = useState<string[]>([]);
  const [queuedCustom, setQueuedCustom] = useState<
    Array<{
      key: string;
      title: string;
      unitId: string;
      unitName: string;
      holderId?: string;
      criticality: "strategic" | "operational" | "specialist";
      impact: number;
      vacancy: number;
      description?: string;
    }>
  >([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const activeUnits = useMemo(() => data.units.filter((u) => !u.archived), [data.units]);
  const activePeople = useMemo(() => data.people.filter((p) => p.status !== "separated"), [data.people]);

  // Discover existing job titles across active employees that aren't designated for succession yet
  const suggestedPositions = useMemo(() => {
    const existingKeys = new Set(roles.map((r) => `${r.title.trim().toLowerCase()}::${r.unitId}`));
    const seen = new Set<string>();
    const out: { key: string; title: string; unitId: string; unitName: string; holderId: string; holderName: string }[] = [];
    for (const p of activePeople) {
      const cleanTitle = p.title?.trim();
      if (!cleanTitle) continue;
      const key = `${cleanTitle.toLowerCase()}::${p.unitId}`;
      if (existingKeys.has(key) || seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        title: cleanTitle,
        unitId: p.unitId,
        unitName: activeUnits.find((u) => u.id === p.unitId)?.name ?? "Organisation",
        holderId: p.id,
        holderName: fullName(p),
      });
    }
    return out.slice(0, 16);
  }, [activePeople, activeUnits, roles]);

  function openModal() {
    setErr("");
    setTitle("");
    setUnitId(activeUnits[0]?.id ?? "");
    setHolderId("");
    setCriticality("strategic");
    setImpact(4);
    setVacancy(3);
    setDescription("");
    setSelectedSuggestedKeys([]);
    setQueuedCustom([]);
    setModalOpen(true);
  }

  function toggleSuggested(key: string) {
    setSelectedSuggestedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
    setErr("");
  }

  function queueCustomPosition() {
    const clean = title.trim();
    if (clean.length < 2) {
      setErr("Enter a position title (at least 2 characters) to add it to the list.");
      return;
    }
    const resolvedUnit = unitId || activeUnits[0]?.id || "";
    const unitName = activeUnits.find((u) => u.id === resolvedUnit)?.name ?? "Organisation";
    const key = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setQueuedCustom((prev) => [
      ...prev,
      {
        key,
        title: clean,
        unitId: resolvedUnit,
        unitName,
        holderId: holderId || undefined,
        criticality,
        impact,
        vacancy,
        description: description.trim() || undefined,
      },
    ]);
    setTitle("");
    setHolderId("");
    setDescription("");
    setErr("");
  }

  async function handleCreatePositions(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;

    const batch: Array<{
      title: string;
      unitId?: string;
      holderId?: string;
      criticality: "strategic" | "operational" | "specialist";
      impact: number;
      vacancy: number;
      description?: string;
    }> = [];

    for (const key of selectedSuggestedKeys) {
      const match = suggestedPositions.find((p) => p.key === key);
      if (match) {
        batch.push({
          title: match.title,
          unitId: match.unitId,
          holderId: match.holderId,
          criticality: "strategic",
          impact: 4,
          vacancy: 3,
        });
      }
    }
    for (const item of queuedCustom) {
      batch.push({
        title: item.title,
        unitId: item.unitId,
        holderId: item.holderId,
        criticality: item.criticality,
        impact: item.impact,
        vacancy: item.vacancy,
        description: item.description,
      });
    }
    if (title.trim().length >= 2) {
      batch.push({
        title: title.trim(),
        unitId: unitId || activeUnits[0]?.id,
        holderId: holderId || undefined,
        criticality,
        impact,
        vacancy,
        description: description.trim() || undefined,
      });
    }

    if (batch.length === 0) {
      setErr("Select one or more existing positions above, or type a new strategic role title.");
      return;
    }

    setSaving(true);
    setErr("");
    try {
      const res = await fetch("/api/succession/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          action: "createPositionsBatch",
          positions: batch,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !json?.snapshot || !json?.roleId) {
        setErr(json?.error || "Could not add those strategic positions.");
        setSaving(false);
        return;
      }
      setSaving(false);
      setModalOpen(false);
      onPositionCreated(json.roleId, json.snapshot, json.message || "Strategic positions added for succession planning.");
    } catch {
      setErr("Could not reach the succession service. Please try again.");
      setSaving(false);
    }
  }

  const totalPendingCount =
    selectedSuggestedKeys.length + queuedCustom.length + (title.trim().length >= 2 ? 1 : 0);

  const activeHolder = activeRole?.holderId ? data.people.find((p) => p.id === activeRole.holderId) : undefined;
  const activeUnit = activeRole ? data.units.find((u) => u.id === activeRole.unitId) : undefined;

  return (
    <>
      <section className="glass rounded-2xl border border-[var(--line)] p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                <Target size={12} /> Position for Succession
              </span>
              {activeRole && (
                <span className="text-xs text-[var(--muted)]">
                  {activeUnit?.name ?? "Organisation"} ·{" "}
                  {activeHolder ? `Current holder: ${fullName(activeHolder)}` : "Currently Vacant"} ·{" "}
                  <strong className="text-[var(--ink)]">{activeRole.successors.length}</strong> on slate
                </span>
              )}
            </div>

            {roles.length > 0 ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  className="field max-w-md font-semibold"
                  aria-label="Position in focus for succession"
                  value={activeRole?.id ?? ""}
                  onChange={(e) => onSelectRole(e.target.value)}
                >
                  {roles.map((item) => {
                    const unit = data.units.find((u) => u.id === item.unitId)?.name;
                    return (
                      <option key={item.id} value={item.id}>
                        {item.title}
                        {unit ? ` — ${unit}` : ""} ({item.successors.length} on slate)
                      </option>
                    );
                  })}
                </select>
                <span className="text-xs text-[var(--muted)]">
                  Switch any position above and Aegis AI will immediately analyze candidates for it.
                </span>
              </div>
            ) : (
              <p className="text-sm text-[var(--muted)]">
                No positions have been designated for succession yet. Choose a position below so Aegis AI can analyze your workforce and recommend the best successors.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={openModal}
                className="btn ghost slim !min-h-[40px] !rounded-xl"
              >
                <Plus size={15} /> Add Strategic Roles
              </button>
            )}
            {activeRole && (
              <button
                type="button"
                onClick={onOpenSelector}
                className="btn slim !min-h-[40px] !rounded-xl"
              >
                <Dices size={15} /> AI Random Selector
              </button>
            )}
          </div>
        </div>
        {roles.length > 1 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--line)] pt-3">
            <span className="text-[0.68rem] font-bold uppercase tracking-wider text-[var(--muted)] mr-1">
              Strategic Roles ({roles.length}):
            </span>
            {roles.map((r) => {
              const isSelected = r.id === activeRole?.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRole(r.id)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                    isSelected
                      ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                      : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--primary)]/50"
                  }`}
                >
                  {r.title} ({r.successors.length})
                </button>
              );
            })}
          </div>
        )}
      </section>

      {modalOpen && (
        <Modal
          onClose={() => {
            if (!saving) setModalOpen(false);
          }}
          title="Add One or Multiple Strategic Positions for Succession"
          wide
        >
        <div className="space-y-4">
          <p className="text-sm text-[var(--muted)]">
            Select as many existing workforce positions as you want and/or queue multiple custom strategic roles below. Aegis AI automatically builds each position&apos;s competency profile.
          </p>

          {suggestedPositions.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Multi-Select From Existing Workforce Positions ({selectedSuggestedKeys.length} selected)
                </p>
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    className="font-semibold text-[var(--primary)] hover:underline"
                    onClick={() => setSelectedSuggestedKeys(suggestedPositions.map((p) => p.key))}
                  >
                    Select all
                  </button>
                  {selectedSuggestedKeys.length > 0 && (
                    <button
                      type="button"
                      className="text-[var(--muted)] hover:underline"
                      onClick={() => setSelectedSuggestedKeys([])}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {suggestedPositions.map((pos) => {
                  const picked = selectedSuggestedKeys.includes(pos.key);
                  return (
                    <button
                      key={pos.key}
                      type="button"
                      onClick={() => toggleSuggested(pos.key)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        picked
                          ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]"
                          : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      {picked ? <Check size={12} /> : <Briefcase size={12} />}
                      <span>{pos.title}</span>
                      <span className="text-[var(--muted)]">· {pos.unitName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {queuedCustom.length > 0 && (
            <div className="space-y-1.5 rounded-2xl border border-[var(--line)] bg-[var(--bg)]/50 p-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                Queued Custom Strategic Positions ({queuedCustom.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {queuedCustom.map((item) => (
                  <span
                    key={item.key}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/35 bg-[var(--surface)] px-3 py-1 text-xs font-semibold"
                  >
                    <span>{item.title} · {item.unitName}</span>
                    <button
                      type="button"
                      className="text-[var(--muted)] hover:text-[var(--danger)]"
                      aria-label={`Remove ${item.title}`}
                      onClick={() => setQueuedCustom((prev) => prev.filter((q) => q.key !== item.key))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleCreatePositions} className="space-y-3">
            <label className="field-label">
              Custom Position Title {selectedSuggestedKeys.length > 0 || queuedCustom.length > 0 ? "(optional — add more)" : ""}
              <input
                className="field"
                value={title}
                placeholder="e.g., Head of Operations, Branch Manager, Chief Finance Officer"
                onChange={(e) => {
                  setTitle(e.target.value);
                  setErr("");
                }}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field-label">
                Department / Unit
                <select
                  className="field"
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                >
                  {activeUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.kind})
                    </option>
                  ))}
                </select>
              </label>

              <label className="field-label">
                Current Position Holder (optional)
                <select
                  className="field"
                  value={holderId}
                  onChange={(e) => setHolderId(e.target.value)}
                >
                  <option value="">Vacant / Unassigned</option>
                  {activePeople.map((p) => (
                    <option key={p.id} value={p.id}>
                      {fullName(p)} — {p.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="field-label">
                Criticality
                <select
                  className="field"
                  value={criticality}
                  onChange={(e) => setCriticality(e.target.value as "strategic" | "operational" | "specialist")}
                >
                  <option value="strategic">Strategic (Critical)</option>
                  <option value="operational">Operational (High)</option>
                  <option value="specialist">Specialist</option>
                </select>
              </label>

              <label className="field-label">
                Business Impact (1–5)
                <input
                  type="number"
                  min={1}
                  max={5}
                  className="field"
                  value={impact}
                  onChange={(e) => setImpact(Number(e.target.value))}
                />
              </label>

              <label className="field-label">
                Vacancy Risk (1–5)
                <input
                  type="number"
                  min={1}
                  max={5}
                  className="field"
                  value={vacancy}
                  onChange={(e) => setVacancy(Number(e.target.value))}
                />
              </label>
            </div>

            <label className="field-label">
              Key Responsibilities / Context (optional)
              <textarea
                className="field min-h-[72px]"
                value={description}
                placeholder="Describe what makes this role critical or any key requirements..."
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            {err && (
              <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
                {err}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={saving || title.trim().length < 2}
                onClick={queueCustomPosition}
                className="btn ghost slim"
              >
                <Plus size={14} /> Add Another Position to Batch
              </button>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="btn ghost slim"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving || totalPendingCount === 0} className="btn slim">
                  {saving ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Adding {totalPendingCount} position{totalPendingCount === 1 ? "" : "s"}…
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} /> Add {totalPendingCount || 1} Strategic Position{totalPendingCount === 1 ? "" : "s"}
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
        </Modal>
      )}
    </>
  );
}

/* ============================================================================
 * 2. AI-Weighted Random Selector Engine Panel
 * ========================================================================== */

export function SuccessionRandomSelector({
  role,
  edit,
  onCommitted,
  onNavigateStep,
}: {
  role: CriticalRole;
  edit: boolean;
  onCommitted: (snapshot: Snapshot, message: string) => void;
  onNavigateStep?: (step: "assess" | "readiness" | "appoint", focusPersonId?: string) => void;
}) {
  const { data, user } = useWorkspace();
  const openProfile = useProfile();

  const [mode, setMode] = useState<SelectorMode>("fair_random");
  const [poolSource, setPoolSource] = useState<"ai_all" | "board_pick" | "criteria">("ai_all");
  const [boardPickedIds, setBoardPickedIds] = useState<string[]>([]);
  const [criteria, setCriteria] = useState<CandidateCriteriaFilter>({
    minCompositeScore: 0,
    minPerformanceScore: 0,
    readinessFilter: "all",
    cleanCredentialsOnly: false,
    slateOnly: false,
  });
  const [verifiedIds, setVerifiedIds] = useState<string[]>([]);
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [personalNote, setPersonalNote] = useState("");
  const [spinning, setSpinning] = useState(false);
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const [result, setResult] = useState<RandomSelectorResult | null>(null);
  const [drawHistory, setDrawHistory] = useState<RandomSelectorResult[]>([]);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState("");
  const [committedId, setCommittedId] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);

  // Reset selector state cleanly whenever the user switches to a different position
  useEffect(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    setSpinning(false);
    setSpotlightId(null);
    setResult(null);
    setDrawHistory([]);
    setCommitError("");
    setCommittedId(null);
    setVerifiedIds([]);
    setExcludedIds([]);
    setBoardPickedIds([]);
    setPoolSource("ai_all");
    setCriteria({
      minCompositeScore: 0,
      minPerformanceScore: 0,
      readinessFilter: "all",
      cleanCredentialsOnly: false,
      slateOnly: false,
    });
  }, [role.id]);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) window.clearTimeout(id);
    };
  }, []);

  // Allow AI to evaluate candidates across ALL departments in the organisation based on competencies
  const allActiveIds = useMemo(
    () =>
      data.people
        .filter((p) => p.status !== "separated")
        .map((p) => p.id),
    [data.people],
  );

  const candidates = useMemo(
    () =>
      evaluateSuccessionCandidates(data, role, {
        verifiedIds,
        excludedIds,
        scopedPeopleIds: allActiveIds.length ? allActiveIds : peopleInScope(data, user).map((p) => p.id),
        maxCandidates: 15,
      }),
    [allActiveIds, data, excludedIds, role, user, verifiedIds],
  );

  // Active draw pool depends on which workflow the Board chose:
  // 1) All AI-Recommended Shortlist  2) Board-Picked Finalists  3) Analysis & Performance Criteria Filter
  const eligiblePool = useMemo(() => {
    const base =
      poolSource === "board_pick"
        ? candidates.filter((c) => boardPickedIds.includes(c.person.id))
        : poolSource === "criteria"
          ? filterCandidatesByCriteria(candidates, criteria).filter((c) => !excludedIds.includes(c.person.id))
          : candidates.filter((c) => !excludedIds.includes(c.person.id));

    if (!base.length) return [];
    const equalPct = Math.round((100 / base.length) * 10) / 10;
    if (mode === "fair_random") {
      return base.map((c) => ({ ...c, selectionProbability: equalPct }));
    }
    const maxScore = Math.max(...base.map((c) => c.compositeScore));
    const weights = base.map((c) => {
      const w = Math.exp((c.compositeScore - maxScore) / 5.5);
      return c.credentialBlocker ? w * 0.2 : w;
    });
    const total = weights.reduce((s, w) => s + w, 0) || 1;
    return base.map((c, idx) => ({
      ...c,
      selectionProbability: Math.round((weights[idx] / total) * 1000) / 10,
    }));
  }, [boardPickedIds, candidates, criteria, excludedIds, mode, poolSource]);

  const poolProbMap = useMemo(
    () => new Map(eligiblePool.map((c) => [c.person.id, c.selectionProbability])),
    [eligiblePool],
  );

  const poolDescription =
    poolSource === "board_pick"
      ? "Board-picked finalists"
      : poolSource === "criteria"
        ? "Analysis & performance criteria shortlist"
        : "AI-recommended succession pool";

  const topCandidate = eligiblePool[0] ?? candidates[0];
  const spotlightCandidate = useMemo(
    () => eligiblePool.find((c) => c.person.id === spotlightId) ?? null,
    [eligiblePool, spotlightId],
  );

  function togglePoolMembership(personId: string) {
    if (poolSource === "board_pick") {
      setBoardPickedIds((prev) =>
        prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId],
      );
    } else {
      setExcludedIds((prev) =>
        prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId],
      );
    }
    setResult(null);
    setCommittedId(null);
  }

  function switchPoolSource(next: "ai_all" | "board_pick" | "criteria") {
    setPoolSource(next);
    if (next === "board_pick" && boardPickedIds.length === 0) {
      // Seed Board Pick with the top 3 AI candidates (or slate members) so it's immediately ready
      const slateIds = candidates.filter((c) => c.onSlate).map((c) => c.person.id);
      const initial = slateIds.length >= 2 ? slateIds : candidates.slice(0, Math.min(3, candidates.length)).map((c) => c.person.id);
      setBoardPickedIds(initial);
    }
    setResult(null);
    setCommittedId(null);
  }

  function pickQuickFinalists(preset: "top2" | "top3" | "slate" | "all" | "clear") {
    setPoolSource("board_pick");
    if (preset === "top2") setBoardPickedIds(candidates.slice(0, 2).map((c) => c.person.id));
    else if (preset === "top3") setBoardPickedIds(candidates.slice(0, 3).map((c) => c.person.id));
    else if (preset === "slate") setBoardPickedIds(candidates.filter((c) => c.onSlate).map((c) => c.person.id));
    else if (preset === "all") setBoardPickedIds(candidates.map((c) => c.person.id));
    else setBoardPickedIds([]);
    setResult(null);
    setCommittedId(null);
  }

  function toggleVerified(personId: string) {
    setVerifiedIds((prev) => (prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId]));
    setResult(null);
    setCommittedId(null);
  }

  function handleRunSelector(overrideMode?: SelectorMode) {
    const activeMode = overrideMode ?? mode;
    if (spinning || eligiblePool.length === 0) return;
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];

    const outcome = runRandomSuccessionSelector(eligiblePool, {
      mode: activeMode,
      personalNote,
      poolDescription,
    });
    if (!outcome) return;

    setCommitError("");
    setCommittedId(null);
    setResult(null);
    setSpinning(true);

    // Animated spotlight cycle that slows down gracefully before landing on the winner
    const poolIds = eligiblePool.map((c) => c.person.id);
    const totalTicks = poolIds.length === 1 ? 4 : 18;
    let elapsed = 0;

    for (let i = 0; i < totalTicks; i++) {
      const delay = 60 + Math.round(i * i * 4.2);
      elapsed += delay;
      const tickTarget = i === totalTicks - 1 ? outcome.winner.person.id : poolIds[i % poolIds.length];
      const timer = window.setTimeout(() => {
        setSpotlightId(tickTarget);
        if (i === totalTicks - 1) {
          setSpinning(false);
          setResult(outcome);
          setDrawHistory((prev) => [outcome, ...prev].slice(0, 6));
        }
      }, elapsed);
      timersRef.current.push(timer);
    }
  }

  async function handleCommitWinner(): Promise<boolean> {
    if (!result || committing) return false;
    setCommitting(true);
    setCommitError("");
    try {
      const res = await fetch("/api/succession/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          action: "commitSelectorPick",
          roleId: role.id,
          personId: result.winner.person.id,
          mode: result.mode,
          compositeScore: result.winner.compositeScore,
          rationale: result.rationale,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !json?.snapshot) {
        setCommitError(json?.error || "Could not save the selected successor to the slate.");
        setCommitting(false);
        return false;
      }
      setCommitting(false);
      setCommittedId(result.winner.person.id);
      onCommitted(json.snapshot, json.message || "Selected successor saved as #1 on the slate.");
      return true;
    } catch {
      setCommitError("Could not reach the succession service. Please try again.");
      setCommitting(false);
      return false;
    }
  }

  async function handleProceedWithWinner(targetStep: "assess" | "readiness" | "appoint") {
    if (!result || !onNavigateStep) return;
    const winnerId = result.winner.person.id;
    const alreadyOnSlate =
      committedId === winnerId || role.successors.some((s) => s.personId === winnerId);
    if (!alreadyOnSlate && edit) {
      const saved = await handleCommitWinner();
      if (!saved) return;
    }
    onNavigateStep(targetStep, winnerId);
  }

  const holder = role.holderId ? data.people.find((p) => p.id === role.holderId) : undefined;

  return (
    <div className="space-y-5">
      {/* AI Brief & Engine Controls */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full opacity-20 blur-3xl"
          style={{ background: "radial-gradient(circle, var(--primary), transparent 70%)" }}
          aria-hidden
        />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/30 bg-[color-mix(in_oklab,var(--primary)_12%,var(--surface))] px-3 py-0.5 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
              <Sparkles size={12} /> Board &amp; AI Random Selector Engine
            </span>
            <h2 className="display text-2xl sm:text-3xl">{role.title}</h2>
            <p className="max-w-2xl text-sm text-[var(--muted)]">
              {holder ? `Current holder: ${fullName(holder)}. ` : "This position is currently vacant. "}
              When multiple qualified candidates emerge from AI analysis or board deliberation, use the{" "}
              <strong className="text-[var(--ink)]">Random Selector Engine</strong> on the full AI shortlist, your{" "}
              <strong className="text-[var(--ink)]">Board-picked finalists</strong>, or an{" "}
              <strong className="text-[var(--ink)]">Analysis &amp; Performance filtered pool</strong> to break the tie fairly and transparently.
            </p>
          </div>

          <div className="flex flex-col gap-2 lg:items-end">
            <div className="inline-flex flex-wrap rounded-xl border border-[var(--line)] bg-[var(--bg)] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode("fair_random");
                  setResult(null);
                }}
                className={`rounded-lg px-3 py-1.5 font-bold transition ${
                  mode === "fair_random"
                    ? "bg-[var(--primary)] text-white shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                Fair Random (1/N)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("ai_weighted");
                  setResult(null);
                }}
                className={`rounded-lg px-3 py-1.5 font-bold transition ${
                  mode === "ai_weighted"
                    ? "bg-[var(--primary)] text-white shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                AI-Weighted Random
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("top_consensus");
                  setResult(null);
                }}
                className={`rounded-lg px-3 py-1.5 font-bold transition ${
                  mode === "top_consensus"
                    ? "bg-[var(--primary)] text-white shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                AI Top Pick
              </button>
            </div>
            <p className="text-[0.72rem] text-[var(--muted)]">
              {mode === "fair_random"
                ? `Impartial Board tie-breaker: equal ${eligiblePool.length ? (100 / eligiblePool.length).toFixed(1) : "0"}% chance for each of the ${eligiblePool.length} finalists.`
                : mode === "ai_weighted"
                  ? `Weighted random draw across ${eligiblePool.length} candidates based on AI, performance & personal checks.`
                  : `Selects #1 highest-scoring candidate from ${eligiblePool.length} active candidates by analysis.`}
            </p>
          </div>
        </div>

        {/* Step 1: Choose WHO enters the Random Selector Pool */}
        <div className="relative mt-4 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
              Step 1 · Choose Shortlist Source for the Draw
            </span>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => switchPoolSource("ai_all")}
                className={`rounded-xl border px-3 py-1.5 font-semibold transition ${
                  poolSource === "ai_all"
                    ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]"
                    : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <Sparkles size={12} className="mr-1 inline" />
                All AI Shortlist ({candidates.filter((c) => !excludedIds.includes(c.person.id)).length})
              </button>
              <button
                type="button"
                onClick={() => switchPoolSource("board_pick")}
                className={`rounded-xl border px-3 py-1.5 font-semibold transition ${
                  poolSource === "board_pick"
                    ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]"
                    : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <UserCheck size={12} className="mr-1 inline" />
                Board Picked Finalists ({boardPickedIds.length})
              </button>
              <button
                type="button"
                onClick={() => switchPoolSource("criteria")}
                className={`rounded-xl border px-3 py-1.5 font-semibold transition ${
                  poolSource === "criteria"
                    ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]"
                    : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <Filter size={12} className="mr-1 inline" />
                Performance &amp; Analysis Filter
              </button>
            </div>
          </div>

          {poolSource === "board_pick" && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5 text-xs">
              <span className="text-[var(--muted)]">
                Check the exact finalists below that the Board shortlisted after deliberation, then run the Random Selector.
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className="chip cursor-pointer" onClick={() => pickQuickFinalists("top2")}>Pick Top 2</button>
                <button type="button" className="chip cursor-pointer" onClick={() => pickQuickFinalists("top3")}>Pick Top 3</button>
                {candidates.some((c) => c.onSlate) && (
                  <button type="button" className="chip cursor-pointer" onClick={() => pickQuickFinalists("slate")}>On Slate Only</button>
                )}
                <button type="button" className="chip cursor-pointer" onClick={() => pickQuickFinalists("all")}>Select All</button>
                <button type="button" className="chip cursor-pointer" onClick={() => pickQuickFinalists("clear")}>Clear</button>
              </div>
            </div>
          )}

          {poolSource === "criteria" && (
            <div className="grid gap-2.5 border-t border-[var(--line)] pt-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <label className="field-label">
                Min AI Composite Score
                <select
                  className="field !h-9 !py-1 text-xs"
                  value={criteria.minCompositeScore ?? 0}
                  onChange={(e) => {
                    setCriteria((prev) => ({ ...prev, minCompositeScore: Number(e.target.value) }));
                    setResult(null);
                  }}
                >
                  <option value={0}>Any score</option>
                  <option value={50}>50+ / 100</option>
                  <option value={65}>65+ / 100</option>
                  <option value={75}>75+ / 100 (Strong)</option>
                  <option value={85}>85+ / 100 (Top Tier)</option>
                </select>
              </label>
              <label className="field-label">
                Min Performance / KPI
                <select
                  className="field !h-9 !py-1 text-xs"
                  value={criteria.minPerformanceScore ?? 0}
                  onChange={(e) => {
                    setCriteria((prev) => ({ ...prev, minPerformanceScore: Number(e.target.value) }));
                    setResult(null);
                  }}
                >
                  <option value={0}>Any performance</option>
                  <option value={60}>60%+ Appraisal/KPI</option>
                  <option value={75}>75%+ Appraisal/KPI</option>
                  <option value={85}>85%+ High Performers</option>
                </select>
              </label>
              <label className="field-label">
                Readiness Band
                <select
                  className="field !h-9 !py-1 text-xs"
                  value={criteria.readinessFilter ?? "all"}
                  onChange={(e) => {
                    setCriteria((prev) => ({ ...prev, readinessFilter: e.target.value as CandidateCriteriaFilter["readinessFilter"] }));
                    setResult(null);
                  }}
                >
                  <option value="all">All readiness bands</option>
                  <option value="ready_now">Ready Now only</option>
                  <option value="ready_soon">Ready Now or 1–2 Years</option>
                </select>
              </label>
              <div className="flex flex-col justify-end gap-1.5 pb-1">
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(criteria.cleanCredentialsOnly)}
                    onChange={(e) => {
                      setCriteria((prev) => ({ ...prev, cleanCredentialsOnly: e.target.checked }));
                      setResult(null);
                    }}
                  />
                  Clean credentials only
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(criteria.slateOnly)}
                    onChange={(e) => {
                      setCriteria((prev) => ({ ...prev, slateOnly: e.target.checked }));
                      setResult(null);
                    }}
                  />
                  Nominated slate only
                </label>
              </div>
            </div>
          )}

          {/* Active Draw Pool Preview Strip */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--line)] pt-2.5 text-xs">
            <span className="font-bold text-[var(--ink)]">Entering Draw ({eligiblePool.length}):</span>
            {eligiblePool.length === 0 ? (
              <span className="text-[var(--danger)]">
                No candidates match the current selection. Pick at least 1 finalist or relax the criteria filter.
              </span>
            ) : (
              eligiblePool.map((cand) => (
                <span
                  key={cand.person.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 font-medium"
                >
                  <span>{fullName(cand.person)}</span>
                  <span className="text-[0.68rem] font-bold text-[var(--primary)]">
                    {mode === "top_consensus" ? `${cand.compositeScore} pts` : `${cand.selectionProbability.toFixed(1)}%`}
                  </span>
                </span>
              ))
            )}
          </div>
        </div>

        {/* AI Assistant Quick Insight Strip */}
        {topCandidate && (
          <div className="relative mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] px-4 py-3 text-xs">
            <div className="flex items-start gap-2.5">
              <Sparkles size={15} className="mt-0.5 shrink-0 text-[var(--primary)]" />
              <p className="leading-relaxed text-[var(--muted)]">
                <strong className="text-[var(--ink)]">AI Analysis Summary:</strong>{" "}
                <strong className="text-[var(--ink)]">{fullName(topCandidate.person)}</strong> leads the current pool for{" "}
                <strong className="text-[var(--ink)]">{role.title}</strong> with{" "}
                <strong className="text-[var(--primary)]">{topCandidate.compositeScore}/100</strong>.
                {topCandidate.summary ? ` ${topCandidate.summary}.` : ""}
              </p>
            </div>
          </div>
        )}

        {/* Board / Reviewer Note + Launch Button */}
        <div className="relative mt-4 grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
          <label className="field-label">
            Board Deliberation / Personal Check Note (optional — saved with selection audit trail)
            <input
              className="field"
              value={personalNote}
              placeholder="e.g., Board shortlisted 3 finalists after interview; used Fair Random Selector to break tie..."
              onChange={(e) => setPersonalNote(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={spinning || eligiblePool.length === 0}
            onClick={() => handleRunSelector()}
            className="btn !min-h-[46px] !rounded-xl !px-6 font-semibold shadow-md"
          >
            {spinning ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Selecting from {eligiblePool.length} Finalist{eligiblePool.length === 1 ? "" : "s"}…</span>
              </>
            ) : (
              <>
                <Dices size={16} />
                <span>
                  {mode === "fair_random"
                    ? result
                      ? `Re-run Fair Random Draw (${eligiblePool.length})`
                      : `Run Fair Random Selector (${eligiblePool.length})`
                    : mode === "ai_weighted"
                      ? result
                        ? `Re-run AI-Weighted Random (${eligiblePool.length})`
                        : `Run AI-Weighted Random Selector (${eligiblePool.length})`
                      : `Select Top Candidate by Analysis`}
                </span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Live Animated Spotlight / Selection Verdict */}
      <AnimatePresence mode="wait">
        {spinning && spotlightCandidate && (
          <motion.section
            key="spinning"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="rounded-3xl border-2 border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))] p-6 text-center shadow-lg"
          >
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--primary)]">
              AI Random Selector Engine Running · Blending Scores &amp; Personal Checks
            </p>
            <div className="mt-4 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Face name={fullName(spotlightCandidate.person)} src={spotlightCandidate.person.avatarDataUrl} size={56} />
              <div className="text-center sm:text-left">
                <p className="display text-2xl font-bold">{fullName(spotlightCandidate.person)}</p>
                <p className="text-xs text-[var(--muted)]">
                  {spotlightCandidate.person.title} · {spotlightCandidate.unitName} · Composite {spotlightCandidate.compositeScore}/100
                </p>
              </div>
            </div>
          </motion.section>
        )}

        {!spinning && result && (
          <motion.section
            key={`winner-${result.winner.person.id}-${result.decidedAt}`}
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.32 }}
            className="overflow-hidden rounded-3xl border-2 border-emerald-500/50 bg-[var(--surface)] shadow-xl"
          >
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-white sm:px-6"
              style={{ background: "linear-gradient(135deg, #0F6A4A 0%, #1F8A4C 55%, #D76909 100%)" }}
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em]">
                <Trophy size={15} />
                <span>Selected Best Successor for {role.title}</span>
              </div>
              <span className="rounded-full bg-white/20 px-3 py-0.5 text-xs font-bold">
                Composite Score {result.winner.compositeScore}/100 · {result.winner.selectionProbability.toFixed(1)}% weight
              </span>
            </div>

            <div className="space-y-5 p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <Face name={fullName(result.winner.person)} src={result.winner.person.avatarDataUrl} size={64} />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openProfile(result.winner.person.id)}
                        className="display text-2xl font-bold hover:text-[var(--primary)] hover:underline"
                      >
                        {fullName(result.winner.person)}
                      </button>
                      <span className={`pill ${result.winner.readiness === "ready_now" ? "ok" : "wait"}`}>
                        {READINESS_LABEL[result.winner.readiness] ?? result.winner.readiness}
                      </span>
                      {result.winner.personalVerified && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          <UserCheck size={12} /> Personally Verified
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {result.winner.person.title} · {result.winner.unitName}
                    </p>
                  </div>
                </div>

                {edit && (
                  <div className="flex flex-wrap items-center gap-2">
                    {committedId === result.winner.person.id ? (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 size={15} /> Recorded as #1 Successor on Slate
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={committing}
                        onClick={() => void handleCommitWinner()}
                        className="btn !min-h-[44px] !rounded-xl"
                      >
                        {committing ? (
                          <>
                            <Loader2 size={15} className="animate-spin" /> Saving to Slate…
                          </>
                        ) : (
                          <>
                            <ShieldCheck size={15} /> Save as #1 Successor on Slate
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRunSelector()}
                      className="btn ghost slim !min-h-[44px] !rounded-xl"
                    >
                      <RefreshCw size={14} /> Re-draw
                    </button>
                  </div>
                )}
              </div>

              {commitError && (
                <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2 text-xs text-[var(--danger)]">
                  {commitError}
                </p>
              )}

              <p className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] p-3.5 text-sm leading-relaxed text-[var(--ink)]">
                {result.rationale}
              </p>

              {/* Factor breakdown */}
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {result.winner.factors.map((factor) => (
                  <div
                    key={factor.label}
                    className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/50 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span>{factor.label}</span>
                      <span
                        className={
                          factor.tone === "strong"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : factor.tone === "risk"
                              ? "text-[var(--danger)]"
                              : "text-[var(--primary)]"
                        }
                      >
                        {factor.score}/100
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{factor.detail}</p>
                  </div>
                ))}
              </div>

              {/* Runners-up comparison + next steps */}
              <div className="flex flex-col gap-3 border-t border-[var(--line)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                {result.runnersUp.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                    <span className="font-bold text-[var(--ink)]">Close contenders:</span>
                    {result.runnersUp.map((r) => (
                      <span key={r.person.id} className="rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1">
                        {fullName(r.person)} ({r.compositeScore}/100 · {r.selectionProbability.toFixed(1)}%)
                      </span>
                    ))}
                  </div>
                )}

                {onNavigateStep && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn slim"
                      disabled={committing}
                      onClick={() => void handleProceedWithWinner("assess")}
                    >
                      {committing ? "Saving to slate…" : `Assess ${result.winner.person.firstName} →`}
                    </button>
                    <button
                      type="button"
                      className="btn ghost slim"
                      disabled={committing}
                      onClick={() => void handleProceedWithWinner("appoint")}
                    >
                      Go to Appoint
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Session Draw History */}
      {drawHistory.length > 1 && (
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-xs">
          <p className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[var(--muted)]">
            <History size={13} /> Session Draw Log ({drawHistory.length} draws)
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {drawHistory.map((item, idx) => (
              <span
                key={`${item.decidedAt}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1"
              >
                <strong className="text-[var(--muted)]">#{drawHistory.length - idx}</strong>
                <span className="font-semibold text-[var(--ink)]">{fullName(item.winner.person)}</span>
                <span className="text-[var(--muted)]">
                  ({item.mode === "fair_random" ? "Fair 1/N" : item.mode === "ai_weighted" ? "AI-Weighted" : "Top Pick"} · pool {item.poolSize})
                </span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Candidate Pool for AI Review & Personal Check */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Users size={16} className="text-[var(--primary)]" />
              AI-Suggested &amp; Shortlisted Candidate Pool ({candidates.length})
            </h3>
            <p className="text-xs text-[var(--muted)]">
              {poolSource === "board_pick"
                ? "Select the specific finalists below to include in the Board Random Draw, and optionally mark Personal Checks."
                : "Verify candidates you have personally checked (+8 confidence boost) or uncheck anyone you want excluded from the random draw."}
            </p>
          </div>
          {poolSource !== "board_pick" && excludedIds.length > 0 && (
            <button
              type="button"
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
              onClick={() => setExcludedIds([])}
            >
              Restore all {excludedIds.length} excluded
            </button>
          )}
        </div>

        {candidates.length === 0 ? (
          <div className="glass rounded-2xl p-6 text-center text-sm text-[var(--muted)]">
            No active employees are available in scope to evaluate for <strong className="text-[var(--ink)]">{role.title}</strong>. Add or import employees first under <strong className="text-[var(--ink)]">Employees</strong>.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {candidates.map((cand: SuccessionCandidateEvaluation, index: number) => {
              const inPool = poolProbMap.has(cand.person.id);
              const excluded = !inPool;
              const liveChance = poolProbMap.get(cand.person.id) ?? 0;
              const isSpotlight = spotlightId === cand.person.id;
              const isWinner = !spinning && result?.winner.person.id === cand.person.id;

              return (
                <article
                  key={cand.person.id}
                  className={`rounded-2xl border p-4 transition ${
                    isWinner
                      ? "border-emerald-500 bg-emerald-500/[0.06] shadow-md"
                      : isSpotlight
                        ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] shadow-md"
                        : excluded
                          ? "border-[var(--line)] bg-[var(--surface)]/50 opacity-55"
                          : "border-[var(--line)] bg-[var(--surface)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Face name={fullName(cand.person)} src={cand.person.avatarDataUrl} size={42} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-[var(--muted)]">#{index + 1}</span>
                          <button
                            type="button"
                            onClick={() => openProfile(cand.person.id)}
                            className="truncate text-sm font-bold hover:text-[var(--primary)] hover:underline"
                          >
                            {fullName(cand.person)}
                          </button>
                          {cand.crossDepartment && (
                            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[0.65rem] font-bold text-sky-700 dark:text-sky-300">
                              Cross-Dept
                            </span>
                          )}
                          {cand.onSlate && (
                            <span className="rounded-full bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] px-2 py-0.5 text-[0.65rem] font-bold text-[var(--primary)]">
                              On Slate
                            </span>
                          )}
                          {isWinner && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[0.65rem] font-bold text-emerald-700 dark:text-emerald-300">
                              <Award size={10} /> Selected
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-[var(--muted)]">
                          {cand.person.title} · {cand.unitName}
                        </p>
                        {cand.matchedCompetencies.length > 0 && (
                          <p className="mt-0.5 truncate text-[0.68rem] font-medium text-[var(--primary)]">
                            Competency match: {cand.matchedCompetencies.slice(0, 3).join(", ")}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="text-lg font-extrabold leading-none text-[var(--ink)]">{cand.compositeScore}</p>
                      <p className="mt-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        {excluded
                          ? poolSource === "criteria"
                            ? "Filtered out"
                            : "Not in draw"
                          : mode === "top_consensus"
                            ? "In pool"
                            : `${liveChance.toFixed(1)}% chance`}
                      </p>
                    </div>
                  </div>

                  {/* Score bar */}
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${cand.compositeScore}%`,
                        background:
                          cand.credentialBlocker
                            ? "var(--danger)"
                            : cand.compositeScore >= 80
                              ? "var(--accent)"
                              : "var(--primary)",
                      }}
                    />
                  </div>

                  {/* Factor pills */}
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[0.7rem]">
                    <span className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5">
                      AI Match <strong>{cand.aiMatchScore}</strong>
                    </span>
                    <span className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5">
                      {READINESS_LABEL[cand.readiness] ?? cand.readiness}
                      {cand.assessmentFit !== null ? ` (${cand.assessmentFit}%)` : ""}
                    </span>
                    {cand.tasksAssigned > 0 && (
                      <span className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                        Tasks <strong>{cand.tasksCompleted}/{cand.tasksAssigned}</strong>
                        {cand.taskOnTimeRate !== null ? ` (${cand.taskOnTimeRate}% on time)` : ""}
                      </span>
                    )}
                    {!cand.hasRealActivity && (
                      <span className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                        Awaiting platform activity
                      </span>
                    )}
                    {cand.appraisalScore !== null && (
                      <span className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5">
                        Appraisal <strong>{cand.appraisalScore}%</strong>
                      </span>
                    )}
                    {cand.kpiAttainment !== null && (
                      <span className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5">
                        KPIs <strong>{cand.kpiAttainment}%</strong>
                      </span>
                    )}
                    {cand.credentialBlocker && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-2 py-0.5 font-semibold text-[var(--danger)]">
                        <AlertTriangle size={11} /> Credential gap
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">{cand.summary}</p>

                  {/* Personal Check & Draw Inclusion Controls */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded accent-[var(--primary)]"
                        checked={inPool}
                        onChange={() => togglePoolMembership(cand.person.id)}
                      />
                      {poolSource === "board_pick" ? "Select for Board Draw" : "Include in Draw"}
                    </label>

                    <button
                      type="button"
                      disabled={excluded}
                      onClick={() => toggleVerified(cand.person.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        cand.personalVerified
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] hover:border-[var(--primary)]/40 hover:text-[var(--ink)]"
                      }`}
                    >
                      {cand.personalVerified ? <Check size={13} /> : <UserCheck size={13} />}
                      {cand.personalVerified ? "Personal Check Verified (+8)" : "Mark Personal Check ✓"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
