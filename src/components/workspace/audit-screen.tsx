"use client";

import { useWorkspace } from "@/components/workspace/state";

export function AuditScreen() {
  const { data } = useWorkspace();
  let intact = true;
  let prev = "GENESIS";
  data.audit.forEach((entry) => {
    if (entry.prevHash !== prev) intact = false;
    prev = entry.hash;
  });
  return (
    <div className="console-page studio-page">
      <div>
        <p className="kicker">Audit</p>
        <h1 className="display text-4xl">{intact ? "The chain holds." : "The chain is broken."}</h1>
      </div>
      <ol className="space-y-2">
        {[...data.audit].reverse().map((entry) => (
          <li key={entry.id} className="glass p-3 text-sm">
            <p className="font-semibold">{entry.action} · {entry.actor}</p>
            <p className="text-[var(--muted)]">{entry.at} · {entry.entity}{entry.after ? ` · ${entry.after}` : ""}</p>
            <p className="mt-1 truncate text-xs text-[var(--muted)]">{entry.hash}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
