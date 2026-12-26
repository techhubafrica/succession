"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileJson, FileSpreadsheet, FileText } from "lucide-react";
import { exportAsCsv, exportAsExcel, exportAsJson, type ExportDataset } from "@/lib/export";
import { useWorkspace } from "@/components/workspace/state";

export function ExportMenu({
  getData,
  label = "Export",
  className = "",
}: {
  getData: () => ExportDataset;
  label?: string;
  className?: string;
}) {
  const { tx } = useWorkspace();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function run(format: "csv" | "xlsx" | "json") {
    const dataset = getData();
    if (format === "csv") exportAsCsv(dataset);
    else if (format === "xlsx") exportAsExcel(dataset);
    else exportAsJson(dataset);
    setOpen(false);
  }

  return (
    <div ref={ref} className={`relative inline-block ${className}`}>
      <button
        type="button"
        className="btn ghost slim"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Download size={14} />
        <span>{tx(label)}</span>
        <ChevronDown size={13} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 z-50 mt-1.5 min-w-[11.5rem] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-xl sm:left-auto sm:right-0"
        >
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink)] transition hover:bg-[color-mix(in_oklab,var(--primary)_12%,transparent)]"
            onClick={() => run("csv")}
          >
            <FileText size={14} className="text-[var(--primary)]" />
            <span>{tx("Export as CSV (.csv)")}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink)] transition hover:bg-[color-mix(in_oklab,var(--primary)_12%,transparent)]"
            onClick={() => run("xlsx")}
          >
            <FileSpreadsheet size={14} className="text-[var(--success)]" />
            <span>{tx("Export as Excel (.xlsx)")}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink)] transition hover:bg-[color-mix(in_oklab,var(--primary)_12%,transparent)]"
            onClick={() => run("json")}
          >
            <FileJson size={14} className="text-[var(--accent)]" />
            <span>{tx("Export as JSON (.json)")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
