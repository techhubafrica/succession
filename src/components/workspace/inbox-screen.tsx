"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { Inbox, Sparkles, Trash2 } from "lucide-react";
import { decideAiAction, deleteEntriesAction, deleteEntryAction } from "@/lib/actions";
import { AssistantPanel } from "@/components/assistant/panel";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { LineTabs, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useWorkspace } from "@/components/workspace/state";

export function InboxScreen() {
  const { data, setData, orgName, tx } = useWorkspace();
  const [focus, setFocus] = useState(data.ai[0]?.id ?? "");
  const [kick, setKick] = useState("");
  const [tab, setTab] = useState("pending");
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const panel = useRef<HTMLDivElement>(null);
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

  return (
    <div className="console-page">
      <PageHead
        icon={<Inbox size={22} />}
        title="AutoPilot inbox"
        subtitle="Each card is a suggestion with reasons and a confidence. Approving can write a reliever or a distant successor. Nothing here declines leave or promotes anyone."
        actions={(
          <ExportMenu
            getData={() => ({
              filename: `${orgName}-autopilot-inbox`,
              sheetName: "AutoPilot Drafts",
              headers: ["Title", "Kind", "Status", "Confidence %", "Summary", "Sources", "Created At"],
              rows: shown.map((item) => [item.title, item.kind, item.status, item.confidence, item.summary, item.sources.join("; "), item.createdAt]),
            })}
          />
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
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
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
              if (!window.confirm(`Delete ${validSelected.length} draft(s)?`)) return;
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
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn ghost slim" type="button" onClick={() => askAbout(item.id)}>Ask about this</button>
                  {item.status === "pending" && (
                    <>
                      <button type="button" className="btn slim" onClick={async () => { const result = await decideAiAction(item.id, "approved"); if (result.snapshot) setData(result.snapshot); else setError(result.error ?? "Failed."); }}>{tx("Approve")}</button>
                      <button type="button" className="btn ghost slim" onClick={async () => { const result = await decideAiAction(item.id, "rejected"); if (result.snapshot) setData(result.snapshot); else setError(result.error ?? "Failed."); }}>{tx("Reject")}</button>
                    </>
                  )}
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
                </div>
              </div>
            </motion.article>
          ))}
          {shown.length === 0 && <p className="text-sm text-[var(--muted)]">{tab === "pending" ? "Nothing is waiting for a person." : "No drafts in this view."}</p>}
        </Panel>
        {current && (
          <div ref={panel} className={kick.startsWith(current.id) ? "panel-pop" : undefined}>
            <AssistantPanel
              key={current.id}
              kicker="This draft"
              title={current.title}
              hint="Ask what would happen if a person approved it."
              kick={kick.startsWith(`${current.id}:`) ? kick : undefined}
              prompts={["What happens if I approve?", "Why this confidence?", "What can you not do?"]}
              reply={(question) => {
                const q = question.toLowerCase();
                if (q.includes("not") || q.includes("cannot") || q.includes("can't")) return "I cannot decline leave, skip an approver, or decide a promotion. A person has to press Approve or Reject.";
                if (q.includes("why") || q.includes("confidence")) return `${current.confidence}% because ${current.reasoning[0] ?? current.summary} Sources: ${current.sources.join(", ")}.`;
                if (current.kind === "coverage") return `Approving writes the suggested reliever onto the related leave request, if that request is still open. Rejecting only records the decision. ${current.summary}`;
                if (current.kind === "successor") return `Approving adds the person to the chair at three-to-five years, if they are not already listed. ${current.summary}`;
                return `${current.summary} Status is ${current.status}. A person still has to decide.`;
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
