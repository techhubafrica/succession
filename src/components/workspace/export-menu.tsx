"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Download, FileJson, FileSpreadsheet, FileText } from "lucide-react";
import { exportAsCsv, exportAsExcel, exportAsJson, type ExportDataset } from "@/lib/export";
import { useWorkspace } from "@/components/workspace/state";

type MenuCoords = {
  top: number;
  left: number;
  width: number;
  openUp: boolean;
};

export function ExportMenu({
  getData,
  label = "Export",
  className = "",
}: {
  getData: () => ExportDataset;
  label?: string;
  className?: string;
}) {
  const { tx, mode } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 236;
    const menuHeight = 196;
    const gap = 8;
    const pad = 12;

    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < menuHeight + gap && rect.top > menuHeight + gap;

    // Prefer right-aligned to the button, clamped cleanly inside viewport
    let left = rect.right - menuWidth;
    if (left < pad) left = Math.max(pad, rect.left);
    if (left + menuWidth > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - pad - menuWidth);
    }

    const top = openUp ? Math.max(pad, rect.top - menuHeight - gap) : rect.bottom + gap;
    setCoords({ top, left, width: menuWidth, openUp });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      const target = event.target as Node | null;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onReposition() {
      updatePosition();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, updatePosition]);

  function run(format: "csv" | "xlsx" | "json") {
    const dataset = getData();
    if (format === "csv") exportAsCsv(dataset);
    else if (format === "xlsx") exportAsExcel(dataset);
    else exportAsJson(dataset);
    setOpen(false);
  }

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        className="btn ghost slim"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Download size={14} />
        <span>{tx(label)}</span>
        <ChevronDown
          size={13}
          className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {mounted &&
        open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            data-mode={mode}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 140,
            }}
            className={
              mode === "dark"
                ? "export-portal-menu rounded-2xl border border-[#1E4431] bg-[#0F271B] p-1.5 text-[#ECFDF5] shadow-[0_20px_50px_-10px_rgba(0,0,0,0.55)] ring-1 ring-white/10"
                : "export-portal-menu rounded-2xl border border-[#DCEAE1] bg-white p-1.5 text-[#10241A] shadow-[0_18px_46px_-10px_rgba(9,79,42,0.22),0_4px_12px_rgba(15,23,42,0.08)] ring-1 ring-black/5"
            }
          >
            <div
              className={`px-2.5 pb-1.5 pt-1 text-[0.65rem] font-extrabold uppercase tracking-[0.14em] ${
                mode === "dark" ? "text-[#94B8A3]" : "text-[#547163]"
              }`}
            >
              {tx("Download Format")}
            </div>
            <button
              type="button"
              role="menuitem"
              className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition focus-visible:outline-none ${
                mode === "dark"
                  ? "hover:bg-[#11924D]/22 focus-visible:bg-[#11924D]/22"
                  : "hover:bg-[#0E7A40]/8 focus-visible:bg-[#0E7A40]/8"
              }`}
              onClick={() => run("csv")}
            >
              <span
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                  mode === "dark" ? "bg-[#11924D]/25 text-[#4ADE80]" : "bg-[#0E7A40]/12 text-[#0E7A40]"
                }`}
              >
                <FileText size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold">{tx("CSV Spreadsheet")}</span>
                <span className={`block text-[0.68rem] ${mode === "dark" ? "text-[#94B8A3]" : "text-[#547163]"}`}>
                  {tx("Universal .csv table")}
                </span>
              </span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[0.62rem] font-bold uppercase ${
                  mode === "dark" ? "bg-[#11924D]/25 text-[#4ADE80]" : "bg-[#0E7A40]/10 text-[#0E7A40]"
                }`}
              >
                CSV
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className={`group mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition focus-visible:outline-none ${
                mode === "dark"
                  ? "hover:bg-[#15803D]/25 focus-visible:bg-[#15803D]/25"
                  : "hover:bg-[#15803D]/8 focus-visible:bg-[#15803D]/8"
              }`}
              onClick={() => run("xlsx")}
            >
              <span
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                  mode === "dark" ? "bg-[#22C55E]/20 text-[#86EFAC]" : "bg-[#15803D]/12 text-[#15803D]"
                }`}
              >
                <FileSpreadsheet size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold">{tx("Excel Workbook")}</span>
                <span className={`block text-[0.68rem] ${mode === "dark" ? "text-[#94B8A3]" : "text-[#547163]"}`}>
                  {tx("Formatted .xlsx sheet")}
                </span>
              </span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[0.62rem] font-bold uppercase ${
                  mode === "dark" ? "bg-[#22C55E]/20 text-[#86EFAC]" : "bg-[#15803D]/10 text-[#15803D]"
                }`}
              >
                XLSX
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className={`group mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition focus-visible:outline-none ${
                mode === "dark"
                  ? "hover:bg-[#EA9121]/22 focus-visible:bg-[#EA9121]/22"
                  : "hover:bg-[#D76909]/8 focus-visible:bg-[#D76909]/8"
              }`}
              onClick={() => run("json")}
            >
              <span
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                  mode === "dark" ? "bg-[#EA9121]/20 text-[#FCD34D]" : "bg-[#D76909]/12 text-[#D76909]"
                }`}
              >
                <FileJson size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold">{tx("JSON Data")}</span>
                <span className={`block text-[0.68rem] ${mode === "dark" ? "text-[#94B8A3]" : "text-[#547163]"}`}>
                  {tx("Structured .json file")}
                </span>
              </span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[0.62rem] font-bold uppercase ${
                  mode === "dark" ? "bg-[#EA9121]/20 text-[#FCD34D]" : "bg-[#D76909]/10 text-[#D76909]"
                }`}
              >
                JSON
              </span>
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
