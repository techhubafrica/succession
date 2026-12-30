"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, ArrowUpRight, CheckCircle2, Info, RefreshCw, Sparkles } from "lucide-react";
import { openAegisAssistant } from "@/components/assistant/panel";
import { Panel } from "@/components/workspace/console";
import { useWorkspace } from "@/components/workspace/state";
import { runAutopilotScanAction } from "@/lib/actions";
import { computeDashboardInsights, type AiInsight } from "@/lib/ai-engine";
import { can } from "@/lib/permissions";

function severityStyle(severity: AiInsight["severity"]) {
  if (severity === "critical") {
    return {
      pill: "bad",
      icon: AlertTriangle,
      accent: "#EF4444",
    };
  }
  if (severity === "warn") {
    return {
      pill: "wait",
      icon: AlertTriangle,
      accent: "#F59E0B",
    };
  }
  if (severity === "ok") {
    return {
      pill: "ok",
      icon: CheckCircle2,
      accent: "#10B981",
    };
  }
  return {
    pill: "muted",
    icon: Info,
    accent: "#2563EB",
  };
}

export function AiInsightsStrip({
  title,
  showScan = false,
}: {
  title?: string;
  showScan?: boolean;
}) {
  const { data, setData, user } = useWorkspace();
  const pathname = usePathname();
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState("");

  const insights = useMemo(
    () => computeDashboardInsights(data, user, pathname),
    [data, pathname, user],
  );
  const canScan = showScan && user.role !== "super_admin" && can(user.role, "ai.review");

  async function handleScan() {
    setScanning(true);
    setScanMsg("");
    const result = await runAutopilotScanAction();
    setScanning(false);
    if (!result.ok) {
      setScanMsg(result.error ?? "Scan failed.");
      return;
    }
    setData(result.snapshot);
    setScanMsg(
      result.createdCount > 0
        ? `Generated ${result.createdCount} new AutoPilot draft${result.createdCount === 1 ? "" : "s"} for review.`
        : "Workspace scanned — no new gaps or uncovered requests found.",
    );
  }

  return (
    <Panel
      title={title ?? (user.role === "super_admin" ? "Platform AI Briefing" : "AI Insights & AutoPilot")}
      icon={<Sparkles size={15} />}
      extra={(
        <div className="flex flex-wrap items-center gap-2">
          {canScan && (
            <button
              type="button"
              className="btn ghost slim"
              disabled={scanning}
              onClick={() => void handleScan()}
            >
              <RefreshCw size={13} className={scanning ? "animate-spin" : undefined} />
              {scanning ? "Scanning…" : "Run AutoPilot Scan"}
            </button>
          )}
          <button
            type="button"
            className="btn slim"
            onClick={() => openAegisAssistant("Executive briefing")}
          >
            <Sparkles size={13} /> Ask THA Assistant
          </button>
        </div>
      )}
    >
      {scanMsg && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[var(--primary)]/30 bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))] px-3.5 py-2 text-xs font-medium text-[var(--ink)]">
          <span>{scanMsg}</span>
          <Link href="/app/inbox" className="font-semibold text-[var(--primary)] hover:underline">
            Open Inbox →
          </Link>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {insights.map((insight, index) => {
          const style = severityStyle(insight.severity);
          const Icon = style.icon;
          return (
            <motion.article
              key={insight.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
              whileHover={{ y: -2 }}
              className="flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-sm shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg"
                    style={{ background: `${style.accent}1a`, color: style.accent }}
                  >
                    <Icon size={14} />
                  </span>
                  {insight.metric && <span className={`pill ${style.pill}`}>{insight.metric}</span>}
                </div>
                <h3 className="mt-2.5 font-semibold leading-snug text-[var(--ink)]">{insight.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{insight.detail}</p>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--line)]/60 pt-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => openAegisAssistant(insight.prompt)}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                >
                  <Sparkles size={12} /> Explain With THA Assistant
                </button>
                {insight.href && (
                  <Link
                    href={insight.href}
                    className="inline-flex items-center gap-0.5 font-medium text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    Open <ArrowUpRight size={12} />
                  </Link>
                )}
              </div>
            </motion.article>
          );
        })}
      </div>
    </Panel>
  );
}
