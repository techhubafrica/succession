"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Inbox, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { decideAiAction, deleteEntriesAction, deleteEntryAction, runAutopilotScanAction } from "@/lib/actions";
import { answerAssistantQuery, getContextualPrompts } from "@/lib/ai-engine";
import { can } from "@/lib/permissions";
import { hatsFor } from "@/lib/suite";
import { AssistantPanel } from "@/components/assistant/panel";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { LineTabs, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { useWorkspace } from "@/components/workspace/state";

export function InboxScreen() {
  const { data, setData, user, orgName, t, tx } = useWorkspace();
  const [focus, setFocus] = useState(data.ai[0]?.id ?? "");
  const [kick, setKick] = useState("");
  const [tab, setTab] = useState("pending");
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [error, setError] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const autoScannedRef = useRef(false);
  const userHats = hatsFor(data, user.id);
  const canAutoScan =
    can(user.role, "ai.review") ||
    user.role === "institution_admin" ||
    user.role === "hr" ||
    user.role === "super_admin" ||
    userHats.some((h) => ["org_admin", "hr_director", "hr_manager", "hr_officer", "executive"].includes(h));

  const pending = data.ai.filter((item) => item.status === "pending");
  const decided = data.ai.filter((item) => item.status !== "pending");
  const shown = tab === "pending" ? pending : tab === "decided" ? decided : data.ai;
  const current = shown.find((item) => item.id === focus) ?? shown[0];
  const confidence = data.ai.length ? Math.round(data.ai.reduce((sum, item) => sum + item.confidence, 0) / data.ai.length) : 0;
  const validSelected = selected.filter((id) => shown.some((item) => item.id === id));

  function askAbout(id: string) {
    setFocus(id);
    setKick(`${id}:${Date.now()}:What happens if I approve?`);
    requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  const handleRunScan = useCallback(async (silent = false) => {
    setScanning(true);
    if (!silent) {
      setError("");
      setScanMessage("");
    }
    const result = await runAutopilotScanAction();
    setScanning(false);
    if (!result.ok) {
      if (!silent) setError(result.error ?? "Could not run AutoPilot scan.");
      return;
    }
    setData(result.snapshot);
    if (result.createdCount > 0) {
      setTab("pending");
      setFocus(result.snapshot.ai[0]?.id ?? "");
      setScanMessage(`AutoPilot generated ${result.createdCount} new recommendation${result.createdCount === 1 ? "" : "s"} for review.`);
    } else if (!silent) {
      setScanMessage("AutoPilot scan complete: all open leave requests, strategic roles, KPIs, and credentials are up to date.");
    }
  }, [setData]);

  // Automatically generate AI suggestions on open for HR and administrators
  useEffect(() => {
    if (!canAutoScan || autoScannedRef.current) return;
    autoScannedRef.current = true;
    void handleRunScan(true);
  }, [canAutoScan, handleRunScan]);

  return (
    <div className="console-page">
      <PageHead
        icon={<Inbox size={22} />}
        title="AI Inbox"
        subtitle="Scan live leave requests, strategic roles, KPIs, and credentials to draft explainable recommendations. Every decision stays human-approved."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn slim"
              disabled={scanning}
              onClick={() => void handleRunScan()}
            >
              <RefreshCw size={14} className={scanning ? "animate-spin" : undefined} />
              {scanning ? "Scanning workspace…" : "Run AutoPilot Scan"}
            </button>
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-autopilot-inbox`,
                sheetName: "AutoPilot Drafts",
                headers: ["Title", "Kind", "Status", "Confidence %", "Summary", "Sources", "Created At"],
                rows: shown.map((item) => [item.title, item.kind, item.status, item.confidence, item.summary, item.sources.join("; "), item.createdAt]),
              })}
            />
          </div>
        )}
      />
      <StatTiles items={[
        { label: "Waiting", value: String(pending.length), tone: "amber" },
        { label: "Decided", value: String(decided.length), tone: "green" },
        { label: "Drafts", value: String(data.ai.length), tone: "blue" },
        { label: "Average confidence", value: `${confidence}%`, tone: "blue" },
      ]} />
      <LineTabs value={tab} onChange={(v) => { setTab(v); setSelected([]); }} tabs={[
        { id: "pending", label: `Waiting (${pending.length})` },
        { id: "decided", label: `Decided (${decided.length})` },
        { id: "all", label: "All" },
      ]} />
      <FlashBanner tone="info" message={scanMessage} onClose={() => setScanMessage("")} />
      <FlashBanner tone="error" message={error} onClose={() => setError("")} />
      <div className="grid gap-4 xl:grid-cols-[1.3fr_.7fr]">
        <Panel title={tab === "decided" ? "Decisions" : "Drafts"} icon={<Sparkles size={15} />}>
          <BulkActionBar
            selectedCount={validSelected.length}
            totalCount={shown.length}
            allSelected={shown.length > 0 && validSelected.length === shown.length}
            onToggleAll={() => setSelected(validSelected.length === shown.length ? [] : shown.map((i) => i.id))}
            onClear={() => setSelected([])}
            deleting={deleting}
            onDelete={async () => {
              if (!(await confirmDialog(`Delete ${validSelected.length} draft(s)?`))) return;
              setDeleting(true);
              const res = await deleteEntriesAction("ai", validSelected);
              setDeleting(false);
              if (res.ok && res.snapshot) {
                setData(res.snapshot);
                setSelected([]);
                setError("");
              } else {
                setError(res.error ?? "Could not delete selected drafts.");
              }
            }}
          />
          {shown.map((item, index) => (
            <motion.article key={item.id} className="approval-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }} style={{ outline: item.id === current?.id ? "2px solid var(--primary)" : undefined, borderRadius: 12, padding: "0.85rem" }}>
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--primary)]"
                checked={validSelected.includes(item.id)}
                onChange={() => setSelected((prev) => prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id])}
                aria-label={`Select draft ${item.title}`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">{item.title}</h2>
                  <span className={`pill ${item.status === "pending" ? "wait" : item.status === "approved" ? "ok" : "bad"}`}>{item.status} · {item.confidence}%</span>
                </div>
                <p className="mt-2 text-sm">{item.summary}</p>
                <div className="progress-track mt-3"><i style={{ width: `${item.confidence}%` }} /></div>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
                  {item.reasoning.map((reason) => <li key={reason}>{reason}</li>)}
                </ul>
                <p className="mt-2 text-xs text-[var(--muted)]">Sources: {item.sources.join(", ")}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button className="btn ghost slim" type="button" onClick={() => askAbout(item.id)}>Ask about this</button>
                  {item.status === "pending" && can(user.role, "ai.review") && (
                    <>
                      <button type="button" className="btn slim" onClick={async () => { const result = await decideAiAction(item.id, "approved"); if (result.snapshot) setData(result.snapshot); else setError(result.error ?? "Failed."); }}>{tx("Approve")}</button>
                      <button type="button" className="btn ghost slim" onClick={async () => { const result = await decideAiAction(item.id, "rejected"); if (result.snapshot) setData(result.snapshot); else setError(result.error ?? "Failed."); }}>{tx("Reject")}</button>
                    </>
                  )}
                  {item.status === "pending" && user.role === "institution_admin" && (
                    <span className="chip text-xs">Monitor Only · Awaiting HR Approval</span>
                  )}
                  {can(user.role, "ai.review") && (
                    <button
                      type="button"
                      className="btn ghost slim"
                      onClick={async () => {
                        const result = await deleteEntryAction("ai", item.id);
                        if (result.ok && result.snapshot) setData(result.snapshot);
                        else setError(result.error ?? "Could not delete draft.");
                      }}
                    >
                      <Trash2 size={13} /> {tx("Delete")}
                    </button>
                  )}
                </div>
              </div>
            </motion.article>
          ))}
          {shown.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[var(--line)] p-6 text-center">
              <p className="text-sm font-medium text-[var(--ink)]">
                {tab === "pending" ? "No AutoPilot drafts waiting right now." : "No drafts in this view."}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Run an on-demand AutoPilot scan to analyze leave cover, succession risks, KPI trends, and compliance credentials.
              </p>
              <button
                type="button"
                className="btn slim mt-4"
                disabled={scanning}
                onClick={() => void handleRunScan()}
              >
                <Sparkles size={14} /> {scanning ? "Scanning…" : "Run AutoPilot Scan"}
              </button>
            </div>
          )}
        </Panel>
        <div ref={panel} className={`overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-sm ${current && kick.startsWith(current.id) ? "panel-pop" : ""}`}>
          {current ? (
            <AssistantPanel
              key={current.id}
              kicker="AutoPilot Draft Analyst"
              contextBadge={`${current.confidence}% confidence`}
              scopeBadge={`Locked to ${data.tenant.brand?.brandName || data.tenant.name} · Confidential`}
              userName={user.displayName}
              title={current.title}
              hint="Ask what happens if you approve this draft, why it scored this confidence, or chat naturally about your workspace."
              kick={kick.startsWith(`${current.id}:`) ? kick : undefined}
              prompts={["What happens if I approve?", "Why this confidence?", "What can you not do?", "Executive briefing"]}
              reply={(question, history) => {
                const q = question.toLowerCase();
                if (q.includes("not") || q.includes("cannot") || q.includes("can't")) {
                  return "I cannot decline leave, skip an approver, issue discipline, or decide a promotion. A person must explicitly press Approve or Reject.";
                }
                if (q.includes("why") || q.includes("confidence")) {
                  return `Confidence is ${current.confidence}% based on:\n• ${current.reasoning.join("\n• ")}\nSources: ${current.sources.join(", ")}.`;
                }
                if (q.includes("approve") || q.includes("happen")) {
                  if (current.kind === "coverage") {
                    return `Approving assigns the suggested reliever onto the open leave request and notifies them. Rejecting only logs the decision in the audit trail.\n\n${current.summary}`;
                  }
                  if (current.kind === "successor") {
                    return `Approving adds the candidate onto the strategic role's succession slate (3–5 year horizon) for leadership review. It does not promote anyone.\n\n${current.summary}`;
                  }
                  if (current.suggestion?.kind === "compliance") {
                    return `Approving sends a credential renewal reminder notification to the employee and records the action in the audit log.\n\n${current.summary}`;
                  }
                  return `Approving shares this manager-reviewed note as a notification and logs it in the audit trail. No rating or promotion is altered automatically.\n\n${current.summary}`;
                }
                return answerAssistantQuery(
                  data,
                  user,
                  question,
                  "/app/inbox",
                  {
                    kpi: t("kpi"),
                    leave: t("leave"),
                    successor: t("successor"),
                    employees: t("employees"),
                  },
                  history,
                );
              }}
            />
          ) : (
            <AssistantPanel
              kicker="THA Assistant"
              contextBadge="AI Inbox"
              scopeBadge={`Locked to ${data.tenant.brand?.brandName || data.tenant.name} · Confidential`}
              userName={user.displayName}
              title="THA Assistant"
              hint="Chat naturally or ask THA Assistant to analyze your workspace, check succession gaps, or find leave cover."
              prompts={getContextualPrompts(user, "/app/inbox")}
              reply={(question, history) =>
                answerAssistantQuery(
                  data,
                  user,
                  question,
                  "/app/inbox",
                  {
                    kpi: t("kpi"),
                    leave: t("leave"),
                    successor: t("successor"),
                    employees: t("employees"),
                  },
                  history,
                )
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
