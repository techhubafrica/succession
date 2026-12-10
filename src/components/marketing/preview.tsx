"use client";

import { motion } from "framer-motion";
import { getPack, term } from "@/lib/packs";

const boxes = [
  ["low", "medium"],
  ["medium", "high"],
  ["high", "high"],
];

export function DashboardPreview({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const pack = getPack(slug);
  const t = (key: string) => term(slug, key);
  return (
    <motion.div
      key={slug}
      initial={{ opacity: 0, y: 16, filter: "blur(8px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.45 }}
      className="glass overflow-hidden"
      style={{ borderRadius: "var(--radius)" }}
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
        <div>
          <p className="kicker">{pack.codename}</p>
          <p className="display text-xl">{t("workspace")}</p>
        </div>
        <span className="chip text-xs">{t("employee")}</span>
      </div>
      <div className={`grid gap-3 p-4 ${compact ? "" : "md:grid-cols-[1.2fr_.8fr]"}`}>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {[
              [t("leave"), "12.4d"],
              [t("kpi"), "4.2"],
              [t("successor"), "2"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-[calc(var(--radius)*0.6)] border border-[var(--line)] p-3">
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">{label}</p>
                <p className="display text-2xl">{value}</p>
              </div>
            ))}
          </div>
          <div className="rounded-[calc(var(--radius)*0.6)] border border-[var(--line)] p-3">
            <p className="mb-2 text-xs text-[var(--muted)]">Pizza tracker · annual {t("leave").toLowerCase()}</p>
            <div className="flex items-center gap-2">
              {["You", t("manager"), "HR"].map((step, index) => (
                <div key={step} className="flex flex-1 items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-full text-xs font-bold" style={{ background: index === 0 ? "var(--primary)" : "transparent", color: index === 0 ? "#081018" : "var(--ink)", border: "1px solid var(--line)" }}>{index + 1}</span>
                  <span className="text-xs">{step}</span>
                  {index < 2 && <span className="h-px flex-1 bg-[var(--line)]" />}
                </div>
              ))}
            </div>
          </div>
        </div>
        {!compact && (
          <div className="rounded-[calc(var(--radius)*0.6)] border border-[var(--line)] p-3">
            <p className="mb-2 text-xs text-[var(--muted)]">9-box</p>
            <div className="grid grid-cols-3 gap-1">
              {boxes.map(([a, b]) => (
                <div key={a + b} className="aspect-square rounded-md border border-[var(--line)]" style={{ background: a === "high" && b === "high" ? "color-mix(in oklab, var(--primary) 55%, transparent)" : "color-mix(in oklab, var(--accent) 18%, transparent)" }} />
              ))}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">{pack.careerLadder.slice(0, 3).join(" → ")}</p>
          </div>
        )}
      </div>
    </motion.div>
  );
}
