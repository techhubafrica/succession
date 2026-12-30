"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { useWorkspace } from "@/components/workspace/state";
import {
  platformListTrashAction,
  platformPurgeTrashItemAction,
  platformRestoreTrashItemAction,
} from "@/lib/suite-actions";
import type { PlatformTrashItem } from "@/lib/types";

function daysRemaining(expiresAt: string): number {
  const diff = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

export function PlatformTrashPanel() {
  const { setData } = useWorkspace();
  const [items, setItems] = useState<PlatformTrashItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "organization" | "person">("all");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setErr("");
    const res = await platformListTrashAction();
    setLoading(false);
    if (!res.ok) {
      setErr(res.error || "Could not load Trash Can.");
      return;
    }
    setItems(res.items);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const filtered = useMemo(
    () => (filter === "all" ? items : items.filter((item) => item.itemType === filter)),
    [filter, items],
  );

  const orgCount = items.filter((i) => i.itemType === "organization").length;
  const personCount = items.filter((i) => i.itemType === "person").length;

  async function handleRestore(item: PlatformTrashItem) {
    const ok = await confirmDialog({
      title: `Recover "${item.title}"?`,
      message:
        item.itemType === "organization"
          ? `Restore "${item.title}" along with all its archived employees, login accounts, and workspace data?`
          : `Restore deleted record "${item.title}" back into ${item.orgName || "its organisation"}?`,
      confirmLabel: "Recover Now",
    });
    if (!ok) return;
    setBusyId(item.id);
    setErr("");
    setMsg("");
    const res = await platformRestoreTrashItemAction(item.id);
    setBusyId(null);
    if (!res.ok) {
      setErr(res.error || "Could not recover item.");
      return;
    }
    if (res.snapshot) setData(res.snapshot);
    if (res.items) setItems(res.items);
    setMsg(res.message || `Recovered "${item.title}".`);
  }

  async function handlePurge(item: PlatformTrashItem) {
    const ok = await confirmDialog({
      title: `Permanently delete "${item.title}"?`,
      message: "This permanently destroys the archived backup immediately and cannot be undone.",
      confirmLabel: "Delete Permanently",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(item.id);
    setErr("");
    setMsg("");
    const res = await platformPurgeTrashItemAction(item.id);
    setBusyId(null);
    if (!res.ok) {
      setErr(res.error || "Could not permanently delete item.");
      return;
    }
    if (res.snapshot) setData(res.snapshot);
    if (res.items) setItems(res.items);
    setMsg(`Permanently deleted "${item.title}" from Trash Can.`);
  }

  return (
    <div className="console-page">
      <PageHead
        icon={<Trash2 size={22} />}
        title="Trash Can (30-Day Recovery)"
        subtitle="Deleted test companies and removed records are retained safely for 30 days. Only Platform Administrators can recover or permanently purge items."
        actions={(
          <button type="button" className="btn ghost slim" disabled={loading} onClick={() => void refresh()}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        )}
      />

      <FlashBanner tone="success" message={msg} onClose={() => setMsg("")} />
      <FlashBanner tone="error" message={err} onClose={() => setErr("")} />

      <StatTiles
        items={[
          { label: "Items In Trash", value: String(items.length), tone: "amber" },
          { label: "Deleted Companies", value: String(orgCount), tone: "blue" },
          { label: "Deleted Employees", value: String(personCount), tone: "teal" },
          { label: "Retention Window", value: "30 Days", tone: "green" },
        ]}
      />

      <div className="rounded-2xl border border-[#0E7A40]/25 bg-[#0E7A40]/[0.05] px-4 py-3 text-xs text-[var(--ink)] flex items-center gap-2.5">
        <ShieldCheck size={16} className="shrink-0 text-[#0E7A40] dark:text-[#4ADE80]" />
        <span>
          <strong>Platform Admin Recovery Only:</strong> Institutions and employees cannot view or restore deleted items. After 30 days, expired entries are purged automatically.
        </span>
      </div>

      <Panel
        title="Recoverable Deleted Items"
        icon={<RotateCcw size={16} />}
        extra={(
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: `All (${items.length})` },
                { id: "organization", label: `Companies (${orgCount})` },
                { id: "person", label: `Employees (${personCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`rounded-xl px-3 py-1 text-xs font-bold transition ${
                  filter === opt.id
                    ? "bg-[#0E7A40] text-white"
                    : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      >
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--muted)]">
            <Loader2 size={16} className="animate-spin" /> Loading Trash Can…
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line)] p-8 text-center text-sm text-[var(--muted)]">
            Trash Can is empty. When you delete a test organisation or an employee is removed, a 30-day recoverable backup appears here automatically.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const days = daysRemaining(item.expiresAt);
              const busy = busyId === item.id;
              return (
                <article
                  key={item.id}
                  className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${
                        item.itemType === "organization"
                          ? "bg-[#D76909]/12 text-[#D76909]"
                          : "bg-[#0E7A40]/12 text-[#0E7A40]"
                      }`}
                    >
                      {item.itemType === "organization" ? <Building2 size={18} /> : <UserRound size={18} />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-bold text-[var(--ink)]">{item.title}</p>
                        <span className="pill info !py-0.5 !text-[0.65rem] capitalize">{item.itemType}</span>
                        <span className={`pill !py-0.5 !text-[0.65rem] inline-flex items-center gap-1 ${days <= 5 ? "bad" : "wait"}`}>
                          <Clock size={11} /> {days} day{days === 1 ? "" : "s"} left
                        </span>
                      </div>
                      {item.summary && <p className="mt-0.5 text-xs text-[var(--muted)]">{item.summary}</p>}
                      <p className="mt-1 text-[0.7rem] text-[var(--muted)]">
                        Deleted by <strong>{item.deletedBy}</strong> on {item.deletedAt.slice(0, 10)} · Auto-purges {item.expiresAt.slice(0, 10)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      className="btn slim"
                      disabled={busy}
                      onClick={() => void handleRestore(item)}
                    >
                      {busy ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                      Recover
                    </button>
                    <button
                      type="button"
                      className="btn ghost slim !border-[var(--danger)]/35 !text-[var(--danger)]"
                      disabled={busy}
                      onClick={() => void handlePurge(item)}
                    >
                      <Trash2 size={13} /> Purge Now
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
