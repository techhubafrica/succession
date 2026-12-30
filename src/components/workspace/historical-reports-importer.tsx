"use client";

import { useMemo, useRef, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { deleteImportedReportAction, importHistoricalReportAction } from "@/lib/actions";
import {
  analyzeSheetGrid,
  buildImportedReportPayload,
  parseAnyReportFile,
  type ParsedSmartReport,
} from "@/lib/smart-report-import";
import { ExportMenu } from "@/components/workspace/export-menu";
import { Modal, Panel, ProgressBar } from "@/components/workspace/console";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { useWorkspace } from "@/components/workspace/state";
import type { ImportedReport } from "@/lib/types";

export function HistoricalReportsSection({
  selectedYear,
}: {
  selectedYear?: number | "all";
}) {
  const { data, setData, user } = useWorkspace();
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [draft, setDraft] = useState<ParsedSmartReport | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftYear, setDraftYear] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [rowSearch, setRowSearch] = useState("");

  const canImport = user.role !== "employee" && user.role !== "auditor";
  const canDelete = user.role === "institution_admin" || user.role === "hr";

  const reports = useMemo(() => {
    const all = data.importedReports ?? [];
    if (!selectedYear || selectedYear === "all") return all;
    return all.filter(
      (r) =>
        r.reportYear === selectedYear ||
        r.detectedYears.includes(selectedYear) ||
        (!r.reportYear && r.detectedYears.length === 0),
    );
  }, [data.importedReports, selectedYear]);

  const activeReport: ImportedReport | null = useMemo(() => {
    if (!reports.length) return null;
    if (activeReportId) return reports.find((r) => r.id === activeReportId) ?? reports[0];
    return reports[0];
  }, [activeReportId, reports]);

  async function onPickFile(file: File | null) {
    if (!file) return;
    setError("");
    setSavedMsg("");
    setParsing(true);
    try {
      const parsed = await parseAnyReportFile(file);
      if (parsed.headers.length === 0) {
        setError("Could not detect any columns or data rows in that file.");
        setParsing(false);
        return;
      }
      setDraft(parsed);
      setDraftTitle(parsed.title);
      setDraftYear(parsed.suggestedYear ? String(parsed.suggestedYear) : "");
      setDraftNotes("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not parse that file.");
    } finally {
      setParsing(false);
    }
  }

  function switchDraftSheet(sheetName: string) {
    if (!draft) return;
    const grid = draft.allSheets[sheetName];
    if (!grid) return;
    const next = analyzeSheetGrid(grid, {
      title: draftTitle || draft.title,
      fileName: draft.fileName,
      fileFormat: draft.fileFormat,
      activeSheet: sheetName,
      sheetNames: draft.sheetNames,
      allSheets: draft.allSheets,
    });
    setDraft(next);
    if (next.suggestedYear && !draftYear) setDraftYear(String(next.suggestedYear));
  }

  async function confirmImport() {
    if (!draft || saving) return;
    setSaving(true);
    setError("");
    const parsedYear = draftYear.trim() ? Number(draftYear.trim()) : undefined;
    const payload = buildImportedReportPayload(draft, {
      title: draftTitle,
      reportYear: parsedYear && Number.isFinite(parsedYear) ? parsedYear : undefined,
      notes: draftNotes,
    });
    const res = await importHistoricalReportAction(payload);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || "Could not import report.");
      return;
    }
    setData(res.snapshot);
    setDraft(null);
    setSavedMsg(`Imported "${payload.title}" (${payload.rowCount.toLocaleString()} rows, ${payload.headers.length} columns auto-detected).`);
    const newest = res.snapshot.importedReports?.[0];
    if (newest) setActiveReportId(newest.id);
  }

  async function handleDelete(report: ImportedReport) {
    const ok = await confirmDialog({
      title: `Delete "${report.title}"?`,
      message: "This removes the imported historical dataset from your Reports & Analytics workspace.",
      confirmLabel: "Delete Report",
      tone: "danger",
    });
    if (!ok) return;
    const res = await deleteImportedReportAction(report.id);
    if (res.ok) {
      setData(res.snapshot);
      setSavedMsg(`Deleted imported report "${report.title}".`);
      if (activeReportId === report.id) setActiveReportId(null);
    } else {
      setError(res.error || "Could not delete report.");
    }
  }

  const filteredActiveRows = useMemo(() => {
    if (!activeReport) return [];
    const q = rowSearch.trim().toLowerCase();
    if (!q) return activeReport.rows;
    return activeReport.rows.filter((row) =>
      Object.values(row).some((val) => String(val ?? "").toLowerCase().includes(q)),
    );
  }, [activeReport, rowSearch]);

  return (
    <Panel
      title="Imported Previous Years Reports & Analytics (Any File · Zero Template)"
      icon={<Database size={16} />}
      extra={
        canImport ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xlsm,.csv,.tsv,.json,.ods,.docx,.txt,.html,.xml"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                e.target.value = "";
                void onPickFile(f);
              }}
            />
            <button
              type="button"
              className="btn slim"
              disabled={parsing}
              onClick={() => fileRef.current?.click()}
            >
              {parsing ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {parsing ? "Analyzing File…" : "Import Any Report File"}
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          Upload any historical report or analytics file from previous years (Excel <code>.xlsx</code>, <code>.csv</code>, <code>.tsv</code>, <code>.json</code>, Word tables, or text). No template or rigid column rules required — the system automatically detects every column, infers metrics and categories, recognizes years, and generates analytics around your data.
        </p>

        {savedMsg && (
          <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {savedMsg}
          </p>
        )}
        {error && (
          <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2 text-xs font-semibold text-[var(--danger)]">
            {error}
          </p>
        )}

        {reports.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--bg)]/45 px-6 py-8 text-center">
            <FileSpreadsheet size={28} className="text-[#0E7A40] dark:text-[#4ADE80]" />
            <p className="mt-2 text-sm font-bold text-[var(--ink)]">
              No imported historical reports{selectedYear && selectedYear !== "all" ? ` for ${selectedYear}` : ""} yet
            </p>
            <p className="mt-1 max-w-md text-xs text-[var(--muted)]">
              Upload any spreadsheet or report file from 2020–2026 regardless of its column structure. Every column and row is fetched and analyzed automatically.
            </p>
            {canImport && (
              <button
                type="button"
                className="btn slim mt-4"
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={14} /> Upload Historical Report
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Selector Strip of Imported Reports */}
            <div className="flex flex-wrap gap-2">
              {reports.map((rep) => {
                const selected = activeReport?.id === rep.id;
                return (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => {
                      setActiveReportId(rep.id);
                      setRowSearch("");
                    }}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      selected
                        ? "border-[#0E7A40] bg-[#0E7A40] text-white shadow-sm"
                        : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[#0E7A40]/45"
                    }`}
                  >
                    <FileSpreadsheet size={14} />
                    <span>{rep.title}</span>
                    {rep.reportYear && (
                      <span className={`rounded-full px-1.5 py-0.5 text-[0.65rem] ${selected ? "bg-white/20 text-white" : "bg-[#D76909]/12 text-[#D76909]"}`}>
                        {rep.reportYear}
                      </span>
                    )}
                    <span className={`text-[0.65rem] ${selected ? "text-white/80" : "text-[var(--muted)]"}`}>
                      {rep.rowCount} rows · {rep.headers.length} cols
                    </span>
                  </button>
                );
              })}
            </div>

            {activeReport && (
              <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_35%,var(--surface))] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] pb-3">
                  <div>
                    <h3 className="text-base font-extrabold text-[var(--ink)]">{activeReport.title}</h3>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      File: <strong>{activeReport.fileName}</strong> ({activeReport.fileFormat.toUpperCase()})
                      {activeReport.sheetName ? ` · Sheet: ${activeReport.sheetName}` : ""}
                      {activeReport.reportYear ? ` · Year: ${activeReport.reportYear}` : ""}
                      {" · "}Uploaded by {activeReport.uploadedBy} on {activeReport.uploadedAt.slice(0, 10)}
                    </p>
                    {activeReport.notes && (
                      <p className="mt-1 text-xs text-[var(--ink)]">{activeReport.notes}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ExportMenu
                      label="Export Dataset"
                      getData={() => ({
                        filename: activeReport.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                        sheetName: activeReport.sheetName || "Imported",
                        headers: activeReport.headers,
                        rows: activeReport.rows.map((r) => activeReport.headers.map((h) => r[h] ?? "")),
                      })}
                    />
                    {canDelete && (
                      <button
                        type="button"
                        className="btn ghost slim !border-[var(--danger)]/35 !text-[var(--danger)]"
                        onClick={() => void handleDelete(activeReport)}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    )}
                  </div>
                </div>

                {/* Auto-detected Insights */}
                {activeReport.insights.length > 0 && (
                  <div className="rounded-xl border border-[#0E7A40]/20 bg-[#0E7A40]/[0.05] p-3 space-y-1">
                    <p className="inline-flex items-center gap-1.5 text-[0.7rem] font-extrabold uppercase tracking-[0.14em] text-[#0E7A40] dark:text-[#4ADE80]">
                      <Sparkles size={12} /> Auto-Detected Analytics &amp; Insights
                    </p>
                    <ul className="space-y-1 text-xs text-[var(--ink)]">
                      {activeReport.insights.map((ins, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-[#0E7A40] dark:text-[#4ADE80]" />
                          <span>{ins}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Auto-generated Numeric Metric Cards */}
                {activeReport.columnsMeta.some((c) => c.sum !== undefined) && (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {activeReport.columnsMeta
                      .filter((c) => c.sum !== undefined)
                      .slice(0, 8)
                      .map((col) => (
                        <div key={col.name} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                          <p className="truncate text-[0.7rem] font-bold uppercase tracking-wide text-[var(--muted)]" title={col.name}>
                            {col.name}
                          </p>
                          <p className="mt-1 text-xl font-extrabold text-[var(--ink)]">
                            {col.kind === "percent" ? `${col.average}%` : col.sum?.toLocaleString()}
                          </p>
                          <p className="mt-0.5 text-[0.68rem] text-[var(--muted)]">
                            {col.kind === "percent"
                              ? `Min ${col.min}% · Max ${col.max}%`
                              : `Avg ${col.average?.toLocaleString()} · Range ${col.min?.toLocaleString()}–${col.max?.toLocaleString()}`}
                          </p>
                        </div>
                      ))}
                  </div>
                )}

                {/* Auto-generated Category Breakdown Charts */}
                {activeReport.columnsMeta.some((c) => c.topValues && c.topValues.length > 0) && (
                  <div className="grid gap-3 md:grid-cols-2">
                    {activeReport.columnsMeta
                      .filter((c) => c.topValues && c.topValues.length > 0)
                      .slice(0, 4)
                      .map((col) => {
                        const maxVal = col.topValues![0]?.count || 1;
                        return (
                          <div key={col.name} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 space-y-2">
                            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                              <BarChart3 size={14} className="text-[#D76909]" />
                              {col.name} Breakdown ({col.uniqueCount} distinct)
                            </p>
                            <div className="space-y-1.5">
                              {col.topValues!.slice(0, 5).map((item) => (
                                <div key={item.value} className="space-y-0.5">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="truncate font-medium text-[var(--ink)]">{item.value}</span>
                                    <span className="font-mono text-[0.7rem] text-[var(--muted)]">{item.count}</span>
                                  </div>
                                  <ProgressBar value={Math.round((item.count / maxVal) * 100)} color="#0E7A40" height={5} />
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}

                {/* Full Schema-Free Data Table */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[var(--ink)]">
                      All Fetched Columns ({activeReport.headers.length}) &amp; Rows ({filteredActiveRows.length.toLocaleString()})
                    </p>
                    <label className="icon-field max-w-xs flex-1">
                      <Search size={14} />
                      <input
                        className="field !py-1.5 !text-xs"
                        placeholder="Search any column or value…"
                        value={rowSearch}
                        onChange={(e) => setRowSearch(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="max-h-[420px] overflow-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                    <table className="data-table">
                      <thead>
                        <tr>
                          {activeReport.headers.map((h) => (
                            <th key={h}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredActiveRows.slice(0, 200).map((row, idx) => (
                          <tr key={idx}>
                            {activeReport.headers.map((h) => (
                              <td key={h} className="text-xs">{row[h] || "—"}</td>
                            ))}
                          </tr>
                        ))}
                        {filteredActiveRows.length === 0 && (
                          <tr>
                            <td colSpan={activeReport.headers.length} className="py-6 text-center text-xs text-[var(--muted)]">
                              No rows match your search.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {filteredActiveRows.length > 200 && (
                    <p className="text-[0.7rem] text-[var(--muted)]">
                      Showing first 200 of {filteredActiveRows.length.toLocaleString()} rows. Use Export Dataset to download all rows.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preview & Confirm Import Modal */}
      {draft && (
        <Modal title="Smart Report Preview — Auto-Detected Columns & Data" wide onClose={() => !saving && setDraft(null)}>
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <label className="field-label md:col-span-2">
                Report Title
                <input className="field" value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} />
              </label>
              <label className="field-label">
                Report Year (auto-detected)
                <input
                  className="field"
                  type="number"
                  min={1980}
                  max={2040}
                  placeholder="e.g. 2024"
                  value={draftYear}
                  onChange={(e) => setDraftYear(e.target.value)}
                />
              </label>
            </div>

            {draft.sheetNames.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[var(--muted)]">Sheets detected:</span>
                {draft.sheetNames.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      s === draft.activeSheet
                        ? "bg-[#0E7A40] text-white"
                        : "border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                    }`}
                    onClick={() => switchDraftSheet(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            <label className="field-label">
              Notes (Optional)
              <input
                className="field"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                placeholder="e.g. Annual HR & Performance report archived from previous system"
              />
            </label>

            <div>
              <p className="mb-2 text-xs font-bold text-[var(--ink)]">
                Detected Columns ({draft.headers.length}) — Every column will be imported:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {draft.columnsMeta.map((c) => (
                  <span key={c.name} className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--bg)]/60 px-2.5 py-1 text-xs">
                    <strong className="text-[var(--ink)]">{c.name}</strong>
                    <span className="rounded bg-[#0E7A40]/12 px-1.5 py-0.5 text-[0.62rem] font-bold uppercase text-[#0E7A40] dark:text-[#4ADE80]">
                      {c.kind}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="max-h-56 overflow-auto rounded-xl border border-[var(--line)]">
              <table className="data-table">
                <thead>
                  <tr>
                    {draft.headers.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {draft.rows.slice(0, 8).map((row, idx) => (
                    <tr key={idx}>
                      {draft.headers.map((h) => (
                        <td key={h} className="text-xs">{row[h] || "—"}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
              <span className="text-xs text-[var(--muted)]">
                Ready to import <strong>{draft.rows.length.toLocaleString()}</strong> rows across{" "}
                <strong>{draft.headers.length}</strong> columns.
              </span>
              <div className="flex items-center gap-2">
                <button type="button" className="btn ghost slim" disabled={saving} onClick={() => setDraft(null)}>
                  <X size={14} /> Cancel
                </button>
                <button type="button" className="btn slim" disabled={saving} onClick={() => void confirmImport()}>
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  {saving ? "Saving Report…" : "Import & Analyze Report"}
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </Panel>
  );
}
