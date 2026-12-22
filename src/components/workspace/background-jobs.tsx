"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, AlertTriangle, ArrowUpRight, CheckCircle2, Info, Loader2, X } from "lucide-react";

export type JobTone = "running" | "ok" | "warn" | "err" | "info";

export type BackgroundJobToast = {
  id: string;
  title: string;
  detail?: string;
  tone: JobTone;
  href?: string;
  hrefLabel?: string;
  createdAt: number;
  finishedAt?: number;
};

export type RunJobOptions<T> = {
  title: string;
  detail?: string;
  href?: string;
  hrefLabel?: string;
  work: () => Promise<T>;
  onSuccess?: (result: T) => {
    title?: string;
    detail?: string;
    tone?: "ok" | "warn" | "err" | "info";
    href?: string;
    hrefLabel?: string;
  };
  onError?: (err: unknown) => { title?: string; detail: string } | string;
};

type BackgroundJobsContextValue = {
  jobs: BackgroundJobToast[];
  runJob: <T>(options: RunJobOptions<T>) => Promise<T>;
  notify: (input: {
    title: string;
    detail?: string;
    tone?: "ok" | "warn" | "err" | "info";
    href?: string;
    hrefLabel?: string;
    autoDismissMs?: number;
  }) => string;
  dismiss: (id: string) => void;
};

const BackgroundJobsContext = createContext<BackgroundJobsContextValue | null>(null);

export function useBackgroundJobs(): BackgroundJobsContextValue {
  const ctx = useContext(BackgroundJobsContext);
  if (!ctx) {
    // Safe fallback if rendered outside WorkspaceProvider
    return {
      jobs: [],
      runJob: async <T,>(opts: RunJobOptions<T>) => opts.work(),
      notify: () => "",
      dismiss: () => undefined,
    };
  }
  return ctx;
}

export function BackgroundJobsProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<BackgroundJobToast[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setJobs((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const scheduleDismiss = useCallback(
    (id: string, ms: number) => {
      const existing = timersRef.current.get(id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setJobs((prev) => prev.filter((item) => item.id !== id));
      }, ms);
      timersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  const notify = useCallback(
    (input: {
      title: string;
      detail?: string;
      tone?: "ok" | "warn" | "err" | "info";
      href?: string;
      hrefLabel?: string;
      autoDismissMs?: number;
    }) => {
      const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const tone = input.tone ?? "ok";
      setJobs((prev) => [
        ...prev.slice(-4),
        {
          id,
          title: input.title,
          detail: input.detail,
          tone,
          href: input.href,
          hrefLabel: input.hrefLabel,
          createdAt: Date.now(),
          finishedAt: Date.now(),
        },
      ]);
      const delay = input.autoDismissMs ?? (tone === "err" ? 14_000 : 9_000);
      if (delay > 0) scheduleDismiss(id, delay);
      return id;
    },
    [scheduleDismiss],
  );

  const runJob = useCallback(
    <T,>(options: RunJobOptions<T>): Promise<T> => {
      const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setJobs((prev) => [
        ...prev.slice(-4),
        {
          id,
          title: options.title,
          detail: options.detail ?? "Running in background — you can switch tabs freely.",
          tone: "running",
          href: options.href,
          hrefLabel: options.hrefLabel,
          createdAt: Date.now(),
        },
      ]);

      return Promise.resolve()
        .then(() => options.work())
        .then((result) => {
          const summary = options.onSuccess
            ? options.onSuccess(result)
            : { title: `${options.title} — Done`, detail: "Completed successfully.", tone: "ok" as const };
          const tone = summary.tone ?? "ok";
          setJobs((prev) =>
            prev.map((item) =>
              item.id === id
                ? {
                    ...item,
                    title: summary.title ?? item.title,
                    detail: summary.detail ?? item.detail,
                    tone,
                    href: summary.href ?? item.href,
                    hrefLabel: summary.hrefLabel ?? item.hrefLabel,
                    finishedAt: Date.now(),
                  }
                : item,
            ),
          );
          // Auto-dismiss success/info after 9s, warnings after 13s; keep errors longer (16s)
          scheduleDismiss(id, tone === "err" ? 16_000 : tone === "warn" ? 13_000 : 9_000);
          return result;
        })
        .catch((err) => {
          const formatted = options.onError
            ? options.onError(err)
            : err instanceof Error
              ? err.message
              : "Background task failed.";
          const errTitle = typeof formatted === "string" ? `${options.title} failed` : formatted.title ?? `${options.title} failed`;
          const errDetail = typeof formatted === "string" ? formatted : formatted.detail;
          setJobs((prev) =>
            prev.map((item) =>
              item.id === id
                ? {
                    ...item,
                    title: errTitle,
                    detail: errDetail,
                    tone: "err",
                    finishedAt: Date.now(),
                  }
                : item,
            ),
          );
          scheduleDismiss(id, 16_000);
          throw err;
        });
    },
    [scheduleDismiss],
  );

  return (
    <BackgroundJobsContext.Provider value={{ jobs, runJob, notify, dismiss }}>
      {children}

      {/* Persistent Bottom-Right Popup Toast Stack (survives navigating across tabs & pages) */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2.5 sm:bottom-5 sm:right-5"
      >
        <AnimatePresence initial={false}>
          {jobs.map((job) => {
            const borderCls =
              job.tone === "ok"
                ? "border-emerald-500/40"
                : job.tone === "warn"
                  ? "border-amber-500/45"
                  : job.tone === "err"
                    ? "border-rose-500/45"
                    : "border-[var(--primary)]/35";
            const iconBgCls =
              job.tone === "ok"
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : job.tone === "warn"
                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                  : job.tone === "err"
                    ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                    : "bg-[var(--primary)]/15 text-[var(--primary)]";

            return (
              <motion.div
                key={job.id}
                layout
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.2 }}
                className={`pointer-events-auto flex items-start gap-3 rounded-2xl border ${borderCls} bg-[var(--surface)] px-4 py-3.5 text-[var(--ink)] shadow-[0_18px_48px_-12px_rgba(15,23,42,0.35)] backdrop-blur-md`}
                role="status"
              >
                <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl ${iconBgCls}`}>
                  {job.tone === "running" && <Loader2 size={16} className="animate-spin" />}
                  {job.tone === "ok" && <CheckCircle2 size={16} />}
                  {job.tone === "warn" && <AlertTriangle size={16} />}
                  {job.tone === "err" && <AlertCircle size={16} />}
                  {job.tone === "info" && <Info size={16} />}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold leading-snug text-[var(--ink)]">{job.title}</p>
                  {job.detail && (
                    <p className="mt-0.5 text-[0.75rem] leading-relaxed text-[var(--muted)]">
                      {job.detail}
                    </p>
                  )}
                  {job.href && job.tone !== "running" && (
                    <Link
                      href={job.href}
                      onClick={() => dismiss(job.id)}
                      className="mt-1.5 inline-flex items-center gap-1 text-[0.72rem] font-bold text-[var(--primary)] hover:underline"
                    >
                      {job.hrefLabel ?? "View details"} <ArrowUpRight size={12} />
                    </Link>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => dismiss(job.id)}
                  aria-label="Dismiss notification"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--bg)] hover:text-[var(--ink)]"
                >
                  <X size={14} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </BackgroundJobsContext.Provider>
  );
}
