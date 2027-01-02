import type { Appraisal, Kpi } from "./types";

export function achievement(kpi: Kpi) {
  if (kpi.target === 0 && kpi.direction !== "LOWER_IS_BETTER") return kpi.actual > 0 ? 1 : 0;
  if (kpi.direction === "LOWER_IS_BETTER") {
    if (kpi.actual <= 0) return 1;
    return Math.max(0, kpi.target / kpi.actual);
  }
  if (kpi.direction === "EXACT_TARGET") {
    const delta = Math.abs(kpi.actual - kpi.target);
    return Math.max(0, 1 - delta / Math.max(kpi.target, 1));
  }
  return kpi.target === 0 ? 0 : kpi.actual / kpi.target;
}

export function rag(kpi: Kpi): "green" | "amber" | "red" {
  const ratio = achievement(kpi);
  if (ratio >= 0.95) return "green";
  if (ratio >= 0.75) return "amber";
  return "red";
}

export function weightedScore(kpis: Kpi[]) {
  const weight = kpis.reduce((sum, kpi) => sum + kpi.weight, 0);
  if (!weight) return 0;
  const earned = kpis.reduce((sum, kpi) => sum + Math.min(achievement(kpi), 1.25) * kpi.weight, 0);
  return Math.round((earned / weight) * 500) / 100;
}

/** 5.00 means every weighted target is met. A higher figure is stretch above target. */
export function formatScore(score: number | null) {
  if (score === null) return "no index";
  const text = score.toFixed(2);
  return score > 5 ? `${text}, over target` : `${text} of 5`;
}

export function gradeFromScore(score: number) {
  if (score >= 4.5) return "Outstanding";
  if (score >= 4) return "Exceeds";
  if (score >= 3) return "Meets";
  if (score >= 2) return "Developing";
  return "Below";
}

export function performanceBand(score: number): "low" | "medium" | "high" {
  if (score >= 4) return "high";
  if (score >= 3) return "medium";
  return "low";
}

export const APPRAISAL_STAGES = ["self", "supervisor", "reviewer", "hr", "finalized"] as const;

export function nextStage(stage: Appraisal["stage"]): Appraisal["stage"] | null {
  // HR is the final approval stage; any legacy "executive" record also completes into "finalized" via HR.
  if (stage === "hr" || stage === "executive") return "finalized";
  const index = APPRAISAL_STAGES.indexOf(stage as (typeof APPRAISAL_STAGES)[number]);
  if (index < 0 || index >= APPRAISAL_STAGES.length - 1) return null;
  return APPRAISAL_STAGES[index + 1];
}

export function prorateForLeave(score: number, pausedDays: number, cycleDays: number) {
  if (pausedDays <= 0 || cycleDays <= 0) return { score, note: null as string | null };
  const active = Math.max(cycleDays - pausedDays, 1);
  return {
    score: Math.round(score * 100) / 100,
    note: `Evaluation clock paused for ${pausedDays} protected days. Score is read against ${active} active days, not the full cycle.`,
  };
}

export const GOAL_CATEGORIES = [
  { value: "FINANCIAL", label: "Financial" },
  { value: "CUSTOMER", label: "Customer" },
  { value: "PROCESS", label: "Process" },
  { value: "LEARNING_GROWTH", label: "Learning & growth" },
  { value: "COMPLIANCE", label: "Compliance" },
];
