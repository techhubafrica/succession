"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, CheckCheck, Clock, ExternalLink, MailOpen, Trash2, X } from "lucide-react";
import { Modal, ago } from "@/components/workspace/console";
import { useOptionalTx } from "@/components/workspace/state";
import type { Notice } from "@/lib/types";

export function BulkActionBar({
  selectedCount,
  totalCount,
  allSelected,
  onToggleAll,
  onClear,
  onDelete,
  deleting = false,
  deleteLabel = "Delete selected",
}: {
  selectedCount: number;
  totalCount: number;
  allSelected: boolean;
  onToggleAll: () => void;
  onClear: () => void;
  onDelete: () => void;
  deleting?: boolean;
  deleteLabel?: string;
}) {
  const tx = useOptionalTx();
  if (totalCount === 0) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--surface)_88%,var(--primary)_4%)] px-3.5 py-2.5 text-sm">
      <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          className="h-4 w-4 rounded accent-[var(--primary)]"
          checked={allSelected && totalCount > 0}
          onChange={onToggleAll}
        />
        <span>{allSelected ? tx("Deselect all") : tx(`Select all (${totalCount})`)}</span>
      </label>
      <AnimatePresence>
        {selectedCount > 0 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            className="flex flex-wrap items-center gap-2"
          >
            <span className="rounded-full bg-[color-mix(in_oklab,var(--primary)_14%,transparent)] px-2.5 py-0.5 text-xs font-semibold text-[var(--primary)]">
              {tx(`${selectedCount} selected`)}
            </span>
            <button type="button" className="btn ghost slim" onClick={onClear} disabled={deleting}>
              <X size={13} /> {tx("Clear")}
            </button>
            <button
              type="button"
              className="btn slim"
              style={{ background: "var(--danger, #dc2626)", color: "#fff" }}
              onClick={onDelete}
              disabled={deleting}
            >
              <Trash2 size={13} /> {deleting ? tx("Deleting…") : `${tx(deleteLabel)} (${selectedCount})`}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function formatFullTimestamp(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function NoticeModal({
  notice,
  onClose,
  onToggleRead,
  onDelete,
  showHref = true,
}: {
  notice: Notice;
  onClose: () => void;
  onToggleRead?: (read: boolean) => void;
  onDelete?: () => void;
  showHref?: boolean;
}) {
  const safeHref = showHref && notice.href && notice.href !== "/app" && notice.href !== "/app/platform" ? notice.href : undefined;
  return (
    <Modal title="Notification" onClose={onClose}>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="space-y-4"
      >
        <div className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4">
          <span
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
            style={{
              background: notice.read
                ? "color-mix(in oklab, var(--muted) 15%, transparent)"
                : "color-mix(in oklab, var(--primary) 16%, transparent)",
              color: notice.read ? "var(--muted)" : "var(--primary)",
            }}
          >
            {notice.read ? <MailOpen size={18} /> : <Bell size={18} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`pill ${notice.read ? "muted" : "ok"}`}>{notice.read ? "Read" : "Unread"}</span>
              <span className="inline-flex items-center gap-1 text-xs text-[var(--muted)]">
                <Clock size={12} /> {formatFullTimestamp(notice.at)} ({ago(notice.at)})
              </span>
            </div>
            <h3 className="mt-2 text-lg font-semibold leading-snug">{notice.title}</h3>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm leading-relaxed whitespace-pre-wrap">
          {notice.body}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {onToggleRead && (
              <button
                type="button"
                className="btn ghost slim"
                onClick={() => onToggleRead(!notice.read)}
              >
                <CheckCheck size={14} /> {notice.read ? "Mark as unread" : "Mark as read"}
              </button>
            )}
            {safeHref && (
              <Link href={safeHref} className="btn slim" onClick={onClose}>
                Open related view <ExternalLink size={14} />
              </Link>
            )}
          </div>
          {onDelete && (
            <button
              type="button"
              className="btn ghost slim"
              style={{ color: "var(--danger, #dc2626)" }}
              onClick={onDelete}
            >
              <Trash2 size={14} /> Delete
            </button>
          )}
        </div>
      </motion.div>
    </Modal>
  );
}
