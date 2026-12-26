"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, HelpCircle, ShieldAlert, X } from "lucide-react";

export type ConfirmTone = "danger" | "warning" | "primary";

export type ConfirmOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
};

type ConfirmInput = string | ConfirmOptions;
type ConfirmFn = (input: ConfirmInput) => Promise<boolean>;

const ConfirmCtx = createContext<ConfirmFn | null>(null);
let activeConfirmHandler: ConfirmFn | null = null;

/**
 * Opens the app-wide blurred-backdrop confirmation modal from any client event handler.
 */
export function confirmDialog(input: ConfirmInput): Promise<boolean> {
  if (activeConfirmHandler) {
    return activeConfirmHandler(input);
  }
  const msg = typeof input === "string" ? input : input.message;
  return Promise.resolve(typeof window !== "undefined" ? window.confirm(msg) : false);
}

function normalizeOptions(input: ConfirmInput): Required<ConfirmOptions> {
  if (typeof input === "string") {
    const lower = input.toLowerCase();
    const isDanger =
      /\b(delete|remove|permanently|decline|revoke|clear|disable|reset|withdraw)\b/.test(lower);
    const tone: ConfirmTone = isDanger ? "danger" : "warning";
    const title = /\bremove\b/.test(lower)
      ? "Confirm Removal"
      : /\bdelete\b/.test(lower)
        ? "Confirm Deletion"
        : /\bdecline\b/.test(lower)
          ? "Decline Request"
          : /\bwithdraw\b/.test(lower)
            ? "Withdraw Request"
            : /\bdisable\b/.test(lower)
              ? "Confirm Disable"
              : /\breset\b/.test(lower)
                ? "Confirm Reset"
                : /\bclear\b/.test(lower)
                  ? "Confirm Clear"
                  : "Please Confirm";
    const confirmLabel = /\bremove\b/.test(lower)
      ? "Remove"
      : /\bdelete\b/.test(lower)
        ? "Delete"
        : /\bdecline\b/.test(lower)
          ? "Decline"
          : /\bwithdraw\b/.test(lower)
            ? "Withdraw"
            : /\bdisable\b/.test(lower)
              ? "Disable"
              : /\breset\b/.test(lower)
                ? "Reset"
                : /\bclear\b/.test(lower)
                  ? "Clear"
                  : "Confirm";
    return {
      title,
      message: input,
      confirmLabel,
      cancelLabel: "Cancel",
      tone,
    };
  }
  return {
    title: input.title || (input.tone === "danger" ? "Confirm Action" : "Please Confirm"),
    message: input.message,
    confirmLabel: input.confirmLabel || (input.tone === "danger" ? "Delete" : "Confirm"),
    cancelLabel: input.cancelLabel || "Cancel",
    tone: input.tone || "danger",
  };
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<Required<ConfirmOptions> | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);
  const [mounted, setMounted] = useState(false);

  const settle = useCallback((result: boolean) => {
    const fn = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    fn?.(result);
  }, []);

  const confirm = useCallback<ConfirmFn>((input) => {
    // If another confirm was somehow open, cancel it cleanly first
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
    setDialog(normalizeOptions(input));
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    setMounted(true);
    activeConfirmHandler = confirm;
    return () => {
      if (activeConfirmHandler === confirm) {
        activeConfirmHandler = null;
      }
    };
  }, [confirm]);

  useEffect(() => {
    if (!dialog) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        settle(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, settle]);

  const Icon =
    dialog?.tone === "danger"
      ? ShieldAlert
      : dialog?.tone === "warning"
        ? AlertTriangle
        : HelpCircle;

  const iconToneClass =
    dialog?.tone === "danger"
      ? "bg-red-500/12 text-red-600 dark:text-red-400 ring-1 ring-red-500/25"
      : dialog?.tone === "warning"
        ? "bg-amber-500/12 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/25"
        : "bg-[var(--primary)]/12 text-[var(--primary)] ring-1 ring-[var(--primary)]/25";

  const confirmBtnClass =
    dialog?.tone === "danger"
      ? "btn !bg-red-600 !text-white hover:!bg-red-700 !border-red-600"
      : dialog?.tone === "warning"
        ? "btn !bg-amber-600 !text-white hover:!bg-amber-700 !border-amber-600"
        : "btn";

  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {dialog && (
              <motion.div
                key="confirm-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 z-[120] grid place-items-center bg-black/55 p-4 backdrop-blur-md"
                onClick={() => settle(false)}
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="aegis-confirm-title"
                aria-describedby="aegis-confirm-message"
              >
                <motion.div
                  key="confirm-card"
                  initial={{ opacity: 0, scale: 0.94, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 8 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-[0_28px_80px_-18px_rgba(15,23,42,0.55)]"
                >
                  <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-2">
                    <div className="flex items-start gap-3.5">
                      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${iconToneClass}`}>
                        <Icon size={21} />
                      </span>
                      <div className="min-w-0 pt-0.5">
                        <h2 id="aegis-confirm-title" className="text-lg font-bold leading-snug text-[var(--ink)]">
                          {dialog.title}
                        </h2>
                        <p
                          id="aegis-confirm-message"
                          className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[var(--muted)]"
                        >
                          {dialog.message}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-btn grid h-8 w-8 shrink-0"
                      aria-label="Close confirmation"
                      onClick={() => settle(false)}
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-6 py-4">
                    <button
                      type="button"
                      className="btn ghost slim"
                      onClick={() => settle(false)}
                    >
                      {dialog.cancelLabel}
                    </button>
                    <button
                      type="button"
                      autoFocus
                      className={`${confirmBtnClass} slim`}
                      onClick={() => settle(true)}
                    >
                      {dialog.confirmLabel}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </ConfirmCtx.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmCtx);
  if (!ctx) {
    return async (input: ConfirmInput) => {
      const msg = typeof input === "string" ? input : input.message;
      return typeof window !== "undefined" ? window.confirm(msg) : false;
    };
  }
  return ctx;
}
