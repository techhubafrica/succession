"use client";

import { motion } from "framer-motion";
import { ArrowUpRight, CheckCircle2, Sparkles, TrendingUp, Users } from "lucide-react";
import { getPack, term } from "@/lib/packs";

const NINE_BOX = [
  { row: "High", col: "Developing", tone: "mid", dot: false },
  { row: "High", col: "Strong", tone: "good", dot: true },
  { row: "High", col: "Ready Now", tone: "star", dot: true },
  { row: "Moderate", col: "Developing", tone: "low", dot: false },
  { row: "Moderate", col: "Strong", tone: "mid", dot: true },
  { row: "Moderate", col: "Exceeding", tone: "good", dot: true },
  { row: "Focused", col: "Developing", tone: "low", dot: false },
  { row: "Focused", col: "Solid", tone: "low", dot: false },
  { row: "Focused", col: "Specialist", tone: "mid", dot: true },
] as const;

export function DashboardPreview({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const pack = getPack(slug);
  const t = (key: string) => term(slug, key);

  return (
    <motion.div
      key={slug}
      initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden border border-[var(--line)] bg-[var(--surface)] shadow-2xl"
      style={{ borderRadius: "var(--radius)" }}
    >
      {/* Window chrome header */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_6%,var(--surface))] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="hidden items-center gap-1.5 sm:flex" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full bg-[color-mix(in_oklab,var(--danger)_65%,transparent)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[color-mix(in_oklab,var(--primary)_70%,transparent)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[color-mix(in_oklab,var(--accent)_70%,transparent)]" />
          </div>
          <div className="min-w-0">
            <p className="text-[0.65rem] font-bold uppercase tracking-[0.18em] text-[var(--primary)]">{pack.codename}</p>
            <p className="display truncate text-lg sm:text-xl">{t("workspace")}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--accent)_32%,var(--line))] bg-[color-mix(in_oklab,var(--accent)_12%,var(--surface))] px-2.5 py-1 text-[0.68rem] font-semibold text-[var(--accent)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            Live pack
          </span>
          <span className="chip hidden text-[0.7rem] font-semibold sm:inline-flex">{t("employee")}</span>
        </div>
      </div>

      {/* Main dashboard content */}
      <div className={`grid gap-3 p-3 sm:gap-3.5 sm:p-5 ${compact ? "" : "md:grid-cols-[1.22fr_0.78fr]"}`}>
        {/* Left column: metrics + tracker + AI note */}
        <div className="min-w-0 space-y-3 sm:space-y-3.5">
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
            {[
              { label: t("leave"), value: "12.4d", delta: "74% left", pct: 74, accent: "var(--accent)" },
              { label: t("kpi"), value: "4.2", delta: "+0.4 Q4", pct: 84, accent: "var(--primary)" },
              { label: t("successor"), value: "2", delta: "Ready now", pct: 92, accent: "var(--accent)" },
            ].map((item) => (
              <div
                key={item.label}
                className="min-w-0 rounded-[calc(var(--radius)*0.55)] border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_68%,var(--surface))] p-2 sm:p-3"
              >
                <p className="truncate text-[0.6rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)] sm:text-[0.65rem] sm:tracking-[0.1em]">{item.label}</p>
                <div className="mt-1 flex items-baseline justify-between gap-1">
                  <p className="display text-lg font-bold sm:text-2xl">{item.value}</p>
                  <span className="hidden items-center gap-0.5 text-[0.65rem] font-semibold sm:inline-flex" style={{ color: item.accent }}>
                    <TrendingUp size={10} /> {item.delta}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--ink)_9%,transparent)]">
                  <div className="h-full rounded-full" style={{ width: `${item.pct}%`, background: item.accent }} />
                </div>
              </div>
            ))}
          </div>

          {/* Approval tracker */}
          <div className="rounded-[calc(var(--radius)*0.55)] border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_68%,var(--surface))] p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--ink)]">Approval chain · Annual {t("leave").toLowerCase()}</p>
              <span className="text-[0.68rem] font-semibold text-[var(--primary)]">Step 2 of 3</span>
            </div>
            <div className="flex items-center gap-1.5">
              {["You", t("manager"), "HR"].map((step, index) => {
                const done = index === 0;
                const active = index === 1;
                return (
                  <div key={step} className="flex flex-1 items-center gap-1.5 min-w-0">
                    <span
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[0.68rem] font-bold"
                      style={
                        done
                          ? { background: "var(--accent)", color: "#ffffff" }
                          : active
                            ? { background: "var(--primary)", color: "#ffffff", boxShadow: "0 0 0 4px color-mix(in oklab, var(--primary) 20%, transparent)" }
                            : { background: "transparent", color: "var(--muted)", border: "1px solid var(--line)" }
                      }
                    >
                      {done ? <CheckCircle2 size={13} /> : index + 1}
                    </span>
                    <span className={`truncate text-xs ${active ? "font-semibold text-[var(--ink)]" : "text-[var(--muted)]"}`}>{step}</span>
                    {index < 2 && (
                      <span
                        className="h-0.5 flex-1 rounded-full"
                        style={{ background: done ? "var(--accent)" : "var(--line)" }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* AutoPilot summary line */}
          <div className="flex items-center justify-between gap-3 rounded-[calc(var(--radius)*0.55)] border border-[color-mix(in_oklab,var(--primary)_24%,var(--line))] bg-[color-mix(in_oklab,var(--primary)_7%,var(--surface))] px-3.5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--primary)] text-white">
                <Sparkles size={13} />
              </span>
              <p className="truncate text-xs text-[var(--ink)]">
                <strong>AutoPilot:</strong> 86% cover match ready for human review
              </p>
            </div>
            <ArrowUpRight size={14} className="shrink-0 text-[var(--primary)]" />
          </div>
        </div>

        {/* Right column: real 3x3 9-Box + Career ladder */}
        {!compact && (
          <div className="flex flex-col justify-between rounded-[calc(var(--radius)*0.55)] border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_68%,var(--surface))] p-3.5">
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <Users size={13} className="text-[var(--primary)]" /> 9-Box Readiness
                </span>
                <span className="text-[0.65rem] font-semibold text-[var(--accent)]">Top right: Ready now</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {NINE_BOX.map((cell, idx) => {
                  const bg =
                    cell.tone === "star"
                      ? "color-mix(in oklab, var(--primary) 78%, var(--surface))"
                      : cell.tone === "good"
                        ? "color-mix(in oklab, var(--accent) 32%, var(--surface))"
                        : cell.tone === "mid"
                          ? "color-mix(in oklab, var(--primary) 16%, var(--surface))"
                          : "color-mix(in oklab, var(--ink) 5%, var(--surface))";
                  return (
                    <div
                      key={idx}
                      title={`${cell.row} potential · ${cell.col}`}
                      className="relative flex aspect-square items-center justify-center rounded-lg border border-[var(--line)]"
                      style={{ background: bg }}
                    >
                      {cell.dot && (
                        <span
                          className="h-2.5 w-2.5 rounded-full ring-2 ring-white/80"
                          style={{ background: cell.tone === "star" ? "#ffffff" : "var(--ink)" }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 border-t border-[var(--line)] pt-2.5">
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Career ladder</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[0.7rem] font-medium text-[var(--ink)]">
                {pack.careerLadder.slice(0, 3).map((rung, idx) => (
                  <span key={rung} className="inline-flex items-center gap-1">
                    <span className="rounded-md bg-[color-mix(in_oklab,var(--ink)_6%,transparent)] px-1.5 py-0.5">{rung}</span>
                    {idx < 2 && <span className="text-[var(--muted)]">→</span>}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}
