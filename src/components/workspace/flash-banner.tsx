"use client";

import { useEffect } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

/**
 * Automatically clears a transient status/error message after `durationMs` (default 5000ms).
 */
export function useAutoDismiss(value: string, clear: () => void, durationMs = 5000) {
  useEffect(() => {
    if (!value) return;
    const timer = window.setTimeout(() => clear(), durationMs);
    return () => window.clearTimeout(timer);
  }, [value, clear, durationMs]);
}

export function FlashBanner({
  tone = "info",
  message,
  onClose,
  durationMs = 5000,
  className = "",
}: {
  tone?: "success" | "error" | "info";
  message: string;
  onClose: () => void;
  durationMs?: number;
  className?: string;
}) {
  useEffect(() => {
    if (!message || durationMs <= 0) return;
    const timer = window.setTimeout(() => onClose(), durationMs);
    return () => window.clearTimeout(timer);
  }, [message, onClose, durationMs]);

  if (!message) return null;

  const styles =
    tone === "error"
      ? "border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]"
      : tone === "success"
        ? "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]"
        : "border-[var(--primary)]/35 bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] text-[var(--ink)]";

  const Icon = tone === "error" ? AlertCircle : tone === "success" ? CheckCircle2 : Info;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-2.5 text-sm font-medium transition-opacity ${styles} ${className}`}
    >
      <span className="flex items-start gap-2.5">
        <Icon size={16} className="mt-0.5 shrink-0" />
        <span>{message}</span>
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="shrink-0 rounded-lg p-0.5 opacity-70 transition hover:opacity-100"
      >
        <X size={15} />
      </button>
    </div>
  );
}
