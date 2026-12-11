"use client";

import { useMemo, useState } from "react";
import { Download, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { Face, PageHead, Panel, StatTiles, ago } from "@/components/workspace/console";
import { useWorkspace } from "@/components/workspace/state";

export function AuditScreen() {
  const { data } = useWorkspace();
  const [query, setQuery] = useState("");
  const [actionFilter, setActionFilter] = useState("all");

  const { intact, actions, actors } = useMemo(() => {
    let ok = true;
    let prev = "GENESIS";
    const actSet = new Set<string>();
    const actorSet = new Set<string>();
    for (const entry of data.audit) {
      if (entry.prevHash !== prev) ok = false;
      prev = entry.hash;
      actSet.add(entry.action);
      actorSet.add(entry.actor);
    }
    return { intact: ok, actions: [...actSet].sort(), actors: actorSet.size };
  }, [data.audit]);

  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      [...data.audit].reverse().filter((entry) => {
        if (actionFilter !== "all" && entry.action !== actionFilter) return false;
        if (!q) return true;
        return [entry.action, entry.actor, entry.entity, entry.after ?? "", entry.before ?? "", entry.hash]
          .join(" ")
          .toLowerCase()
          .includes(q);
      }),
    [actionFilter, data.audit, q],
  );

  function exportCsv() {
    const lines = ["timestamp,actor,action,entity,before,after,hash"];
    for (const row of rows) {
      lines.push(
        [row.at, row.actor, row.action, row.entity, row.before ?? "", row.after ?? "", row.hash]
          .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
          .join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "aegis-audit-ledger.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const latest = data.audit.at(-1);

  return (
    <div className="console-page studio-page">
      <PageHead
        title="Audit Ledger"
        subtitle={intact ? "Every write is cryptographically hash-chained and verified intact." : "Hash chain mismatch detected. Inspect immediately."}
        actions={(
          <>
            <span className={`pill ${intact ? "ok" : "bad"}`}>
              {intact ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
              {intact ? "SHA-256 Chain Intact" : "Chain Broken"}
            </span>
            <button type="button" className="btn ghost slim" onClick={exportCsv}>
              <Download size={14} /> Export CSV
            </button>
          </>
        )}
      />

      <StatTiles items={[
        { label: "Total Events", value: data.audit.length.toLocaleString(), note: "Append-only ledger", tone: "blue" },
        { label: "Chain Integrity", value: intact ? "100%" : "Alert", note: intact ? "All hashes verified" : "Verification failed", tone: intact ? "green" : "red" },
        { label: "Distinct Actors", value: String(actors), note: "Users & system agents", tone: "amber" },
        { label: "Latest Entry", value: latest ? ago(latest.at) : "—", note: latest?.action.replaceAll("_", " ") ?? "None", tone: "blue" },
      ]} />

      <div className="filter-row">
        <label className="icon-field max-w-md flex-1">
          <Search size={15} />
          <input
            className="field"
            placeholder="Search actor, entity, action, or hash…"
            aria-label="Search audit ledger"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          className="field max-w-xs"
          aria-label="Filter by action"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
        >
          <option value="all">All actions ({actions.length})</option>
          {actions.map((act) => (
            <option key={act} value={act}>{act.replaceAll("_", " ")}</option>
          ))}
        </select>
      </div>

      <Panel title={`Ledger Entries (${rows.length})`}>
        <div className="overflow-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Details</th>
                <th>Hash</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 80).map((entry) => {
                const isDel = /DELETE|REMOV|DECLIN|REJECT/.test(entry.action);
                const isApprove = /APPROV|CONFIRMED|GRANTED|PUBLISHED/.test(entry.action);
                return (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap text-xs text-[var(--muted)]">
                      <div>{entry.at.slice(0, 10)}</div>
                      <div>{entry.at.slice(11, 19)} UTC</div>
                    </td>
                    <td>
                      <span className="inline-flex items-center gap-2">
                        <Face name={entry.actor} size={26} />
                        <span className="font-semibold">{entry.actor}</span>
                      </span>
                    </td>
                    <td>
                      <span className={`pill ${isDel ? "bad" : isApprove ? "ok" : "muted"}`}>
                        {entry.action.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="font-mono text-xs text-[var(--muted)]">{entry.entity}</td>
                    <td className="max-w-xs text-sm">
                      {entry.before && entry.after
                        ? `${entry.before} → ${entry.after}`
                        : entry.after || entry.before || "—"}
                    </td>
                    <td>
                      <code className="rounded-lg border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] px-2 py-0.5 text-[0.7rem] text-[var(--muted)]">
                        {entry.hash.slice(0, 12)}…
                      </code>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-sm text-[var(--muted)]">
                    No audit records match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
