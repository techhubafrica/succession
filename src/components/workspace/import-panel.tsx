"use client";

import { useMemo, useRef, useState, type DragEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  IMPORT_FIELD_LABELS,
  buildDraftsFromTable,
  buildParsedSheet,
  compareEmployeeAgainstDirectory,
  parseEmployeeFileRaw,
  type ImportDraft,
  type ImportField,
  type ParsedEmployeeSheet,
} from "@/lib/sheets";
import { useWorkspace } from "@/components/workspace/state";
import type { Person } from "@/lib/types";

const FIELD_OPTIONS: { value: ImportField | ""; label: string }[] = [
  { value: "", label: "Keep as Extra Column (Auto-Fetched)" },
  ...(Object.entries(IMPORT_FIELD_LABELS) as [ImportField, string][]).map(([value, label]) => ({
    value,
    label,
  })),
];

type EvaluatedRow = {
  draft: ImportDraft;
  status: "new" | "duplicate";
  reason?: string;
};

export function ImportPanel() {
  const { data, setData, copy, orgName } = useWorkspace();
  const activeUnits = useMemo(() => data.units.filter((u) => !u.archived), [data.units]);
  const fallbackUnit = useMemo(
    () =>
      activeUnits.find((u) => u.kind === "department") ??
      activeUnits.find((u) => u.kind === "branch") ??
      activeUnits.find((u) => !u.parentId) ??
      activeUnits[0],
    [activeUnits],
  );

  const [parsed, setParsed] = useState<ParsedEmployeeSheet | null>(null);
  const [mapping, setMapping] = useState<(ImportField | null)[]>([]);
  const [showMapper, setShowMapper] = useState(false);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [invite, setInvite] = useState(true);
  const [createMissingUnits, setCreateMissingUnits] = useState(true);
  const [defaultUnitId, setDefaultUnitId] = useState("");
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [filterMode, setFilterMode] = useState<"all" | "new" | "duplicate">("all");
  const [showAllRows, setShowAllRows] = useState(false);

  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resolvedDefaultUnitId = defaultUnitId || fallbackUnit?.id || "";
  const resolvedDefaultUnitName =
    activeUnits.find((u) => u.id === resolvedDefaultUnitId)?.name ?? fallbackUnit?.name ?? "General";

  const orgDomain = useMemo(() => {
    const contact = data.tenant.settings?.contactEmail ?? "";
    const fromContact = contact.includes("@") ? contact.split("@")[1]?.trim().toLowerCase() : "";
    if (fromContact && !["gmail.com", "yahoo.com", "outlook.com", "hotmail.com"].includes(fromContact)) {
      return fromContact;
    }
    const slug = (orgName || "organisation")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 24);
    return `${slug || "org"}.local`;
  }, [data.tenant.settings?.contactEmail, orgName]);

  const { drafts, skippedEmpty } = useMemo(() => {
    if (!parsed) return { drafts: [] as ImportDraft[], skippedEmpty: 0 };
    return buildDraftsFromTable(parsed.dataRows, mapping, {
      defaultUnit: resolvedDefaultUnitName,
      orgDomain,
      headerRowIndex: parsed.headerRowIndex,
      headers: parsed.headers,
    });
  }, [parsed, mapping, resolvedDefaultUnitName, orgDomain]);

  const extraColumnNames = useMemo(() => {
    if (!parsed) return [] as string[];
    const cols: string[] = [];
    parsed.headers.forEach((h, idx) => {
      if (!mapping[idx]) {
        const label = h.trim() || `Column ${idx + 1}`;
        if (!cols.includes(label)) cols.push(label);
      }
    });
    return cols;
  }, [parsed, mapping]);

  // Evaluate every parsed row against the existing directory AND previous rows in this same file
  const evaluatedRows = useMemo<EvaluatedRow[]>(() => {
    const runningPeople: Person[] = [...data.people];
    return drafts.map((draft, idx) => {
      const check = compareEmployeeAgainstDirectory(draft, runningPeople, data.units);
      if (check.matched) {
        return { draft, status: "duplicate", reason: check.reason };
      }
      runningPeople.push({
        id: `preview-${idx}`,
        staffId: draft.staffId,
        firstName: draft.firstName,
        lastName: draft.lastName,
        email: draft.email,
        title: draft.title,
        unitId: draft.unitId,
        role: "employee",
        hiredOn: draft.hiredOn ?? new Date().toISOString().slice(0, 10),
        status: draft.status ?? "active",
        potential: 2,
        skills: draft.skills ?? [],
        credentials: [],
        phone: draft.phone,
      });
      return { draft, status: "new" };
    });
  }, [drafts, data.people, data.units]);

  const newRows = useMemo(() => evaluatedRows.filter((r) => r.status === "new"), [evaluatedRows]);
  const duplicateRows = useMemo(() => evaluatedRows.filter((r) => r.status === "duplicate"), [evaluatedRows]);

  // Detect any brand-new departments/units mentioned in the new rows
  const newUnitsToCreate = useMemo(() => {
    if (!createMissingUnits) return [] as string[];
    const existingNames = new Set(activeUnits.map((u) => u.name.trim().toLowerCase()));
    const existingIds = new Set(activeUnits.map((u) => u.id.trim().toLowerCase()));
    const seen = new Set<string>();
    const list: string[] = [];
    for (const row of newRows) {
      const raw = row.draft.unitId?.trim();
      if (!raw) continue;
      const lower = raw.toLowerCase();
      if (lower === "general" || lower === "default" || lower === "unassigned") continue;
      if (existingNames.has(lower) || existingIds.has(lower)) continue;
      // Check fuzzy normalized match against existing units
      const stripped = lower.replace(/\b(department|dept|branch|unit|team|division|office|section)\b/g, "").replace(/\s+/g, " ").trim();
      const fuzzyExists = activeUnits.some((u) => {
        const uNorm = u.name.toLowerCase().replace(/\b(department|dept|branch|unit|team|division|office|section)\b/g, "").replace(/\s+/g, " ").trim();
        return uNorm === stripped || (uNorm.length >= 3 && stripped.length >= 3 && (uNorm.includes(stripped) || stripped.includes(uNorm)));
      });
      if (fuzzyExists || seen.has(lower)) continue;
      seen.add(lower);
      list.push(raw);
    }
    return list;
  }, [activeUnits, createMissingUnits, newRows]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setNote("");
    setFileName(file.name);
    setShowAllRows(false);
    setFilterMode("all");
    try {
      const sheet = await parseEmployeeFileRaw(file);
      setParsed(sheet);
      setMapping(sheet.mapping);
      // Auto-open the column mapper if no name or email column was auto-recognized
      const hasName = sheet.mapping.includes("fullName") || sheet.mapping.includes("firstName") || sheet.mapping.includes("lastName");
      const hasEmail = sheet.mapping.includes("email");
      setShowMapper(!hasName || (!hasEmail && !sheet.hasHeader));
    } catch (reason) {
      setParsed(null);
      setMapping([]);
      setError(reason instanceof Error ? reason.message : "Could not read that file.");
    }
  }

  function extractDroppedFile(event: DragEvent<HTMLElement>): File | undefined {
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      return event.dataTransfer.files[0];
    }
    if (event.dataTransfer?.items && event.dataTransfer.items.length > 0) {
      for (let i = 0; i < event.dataTransfer.items.length; i += 1) {
        const item = event.dataTransfer.items[i];
        if (item.kind === "file") {
          const file = item.getAsFile();
          if (file) return file;
        }
      }
    }
    return undefined;
  }

  function handleDragEnter(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    setDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "copy";
    }
    if (!dragging) setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setDragging(false);
    const file = extractDroppedFile(event);
    if (!file) {
      setError("Could not read the dropped item. Drop a spreadsheet, CSV, JSON, or Word file.");
      return;
    }
    void onFile(file);
  }

  function handleSheetChange(sheetName: string) {
    if (!parsed) return;
    try {
      const switched = buildParsedSheet(parsed.allSheets, sheetName, parsed.detectedFormat);
      setParsed(switched);
      setMapping(switched.mapping);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not read that sheet.");
    }
  }

  function updateColumnMapping(colIndex: number, nextField: ImportField | "") {
    setMapping((prev) => {
      const updated = [...prev];
      const value = nextField || null;
      // Avoid mapping two columns to the exact same field
      if (value) {
        for (let i = 0; i < updated.length; i += 1) {
          if (i !== colIndex && updated[i] === value) {
            updated[i] = null;
          }
        }
      }
      updated[colIndex] = value;
      return updated;
    });
  }

  function clearFile() {
    setParsed(null);
    setMapping([]);
    setFileName("");
    setError("");
    setNote("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function submitImport() {
    if (!drafts.length) return;
    setPending(true);
    setError("");
    setNote("");
    try {
      const res = await fetch("/api/people/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          rows: drafts,
          invite,
          createMissingUnits,
          defaultUnitId: resolvedDefaultUnitId || undefined,
        }),
      });
      const result = await res.json().catch(() => null);
      setPending(false);
      if (!res.ok || !result?.ok || !result.snapshot) {
        setError(result?.error ?? "Import failed. Please check the file and try again.");
        return;
      }
      setData(result.snapshot);
      setParsed(null);
      setMapping([]);
      setFileName("");
      if (fileInputRef.current) fileInputRef.current.value = "";

      const added = result.imported ?? 0;
      const skipped = result.skipped ?? 0;
      const invited = result.invited ?? 0;
      const linked = result.linked ?? 0;
      const createdUnitCount = Array.isArray(result.createdUnits) ? result.createdUnits.length : 0;
      const parts: string[] = [];
      parts.push(`${added} employee${added === 1 ? "" : "s"} added`);
      if (skipped > 0) parts.push(`${skipped} already in directory (skipped)`);
      if (createdUnitCount > 0) parts.push(`${createdUnitCount} new department${createdUnitCount === 1 ? "" : "s"} created`);
      if (linked > 0) parts.push(`${linked} personal account${linked === 1 ? "" : "s"} auto-linked`);
      if (invited > 0) parts.push(`${invited} invitation${invited === 1 ? "" : "s"} prepared`);
      setNote(`${parts.join(" · ")}.`);
      if (result.error) setError(result.error);
    } catch {
      setPending(false);
      setError("Network error while importing employees. Please try again.");
    }
  }

  const visibleRows = useMemo(() => {
    const list =
      filterMode === "new"
        ? newRows
        : filterMode === "duplicate"
          ? duplicateRows
          : evaluatedRows;
    return showAllRows ? list : list.slice(0, 12);
  }, [evaluatedRows, newRows, duplicateRows, filterMode, showAllRows]);

  const totalFiltered =
    filterMode === "new" ? newRows.length : filterMode === "duplicate" ? duplicateRows.length : evaluatedRows.length;

  return (
    <section
      className="glass p-5"
      onDragOver={(event) => {
        event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">Smart File Import · No Template Required</p>
          <h2 className="mt-1 text-xl font-semibold">{copy("ui.importTitle")}</h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
            Upload any employee spreadsheet or file in your organisation&apos;s own layout (CSV, Excel .xlsx, TSV, ODS, JSON, HTML, or Word .docx).
            There is no template or rigid format — the system automatically fetches all columns and data from your file, maps standard fields, and saves every extra column directly onto each employee record.
          </p>
        </div>
      </div>

      <div
        role="button"
        tabIndex={0}
        aria-label="Drop an employee file or click to browse"
        className={`drop mt-4 transition ${dragging ? "dragging" : ""}`}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <Upload size={20} />
        <span className="font-medium">
          {dragging
            ? "Release to load your employee file"
            : fileName
              ? fileName
              : copy("ui.dropFile")}
        </span>
        <span className="text-xs text-[var(--muted)]">
          {parsed
            ? `${parsed.detectedFormat} · ${parsed.headers.length} columns detected · Click or drop another file to replace`
            : "CSV, Excel (.xlsx), TSV, ODS, JSON, HTML, or Word (.docx) — any column layout"}
        </span>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xls,.ods,.docx,.json,.xml,.html,.htm"
          aria-label="Employee file"
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => {
            const file = event.target.files?.[0];
            void onFile(file);
            event.target.value = "";
          }}
        />
      </div>

      {parsed && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)]/70 px-3.5 py-2.5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles size={15} className="text-[var(--primary)]" />
            <span className="font-medium">
              {parsed.hasHeader ? "Headers auto-matched" : "Headerless file detected (columns inferred from data)"}
            </span>
            {parsed.sheetNames.length > 1 && (
              <select
                className="field !h-8 !py-1 text-xs"
                aria-label="Select worksheet"
                value={parsed.activeSheet}
                onChange={(event) => handleSheetChange(event.target.value)}
              >
                {parsed.sheetNames.map((sheet) => (
                  <option key={sheet} value={sheet}>
                    Sheet: {sheet}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn ghost slim"
              onClick={() => setShowMapper((open) => !open)}
            >
              <SlidersHorizontal size={14} />
              {showMapper ? "Hide column mapping" : "Map columns"}
              {showMapper ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            <button type="button" className="btn ghost slim" onClick={clearFile} aria-label="Clear file">
              <X size={14} /> Clear
            </button>
          </div>
        </div>
      )}

      {parsed && showMapper && (
        <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Column Mapping — adjust any column if needed
          </p>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {parsed.headers.map((header, colIdx) => {
              const sample = parsed.dataRows.find((r) => r[colIdx]?.trim())?.[colIdx] ?? "";
              return (
                <div
                  key={`${header}-${colIdx}`}
                  className="rounded-lg border border-[var(--line)] bg-[var(--bg)]/50 p-2.5"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-[var(--ink)]" title={header}>
                      {header}
                    </span>
                  </div>
                  {sample && (
                    <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]" title={sample}>
                      e.g. {sample}
                    </p>
                  )}
                  <select
                    className="field mt-1.5 !h-8 !py-1 text-xs"
                    aria-label={`Map column ${header}`}
                    value={mapping[colIdx] ?? ""}
                    onChange={(event) => updateColumnMapping(colIdx, event.target.value as ImportField | "")}
                  >
                    {FIELD_OPTIONS.map((opt) => (
                      <option key={opt.value || "ignore"} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={invite} onChange={(event) => setInvite(event.target.checked)} />
          {copy("ui.alsoInvite")}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={createMissingUnits}
            onChange={(event) => setCreateMissingUnits(event.target.checked)}
          />
          Auto-create new departments/units found in the file
        </label>
        {activeUnits.length > 0 && (
          <label className="field-label sm:col-span-2">
            <span className="text-xs text-[var(--muted)]">
              Default department / unit (used when a row has no department column)
            </span>
            <select
              className="field !h-9 !py-1 text-sm"
              value={resolvedDefaultUnitId}
              onChange={(event) => setDefaultUnitId(event.target.value)}
            >
              {activeUnits.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name} ({unit.kind})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {error && (
        <p className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2 text-sm text-[var(--danger)]" role="alert">
          <AlertCircle size={16} className="shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {note && (
        <p className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-3.5 py-2 text-sm text-[var(--success)]">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{note}</span>
        </p>
      )}

      {parsed && drafts.length === 0 && (
        <p className="mt-3 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-3.5 py-2.5 text-sm text-[var(--ink)]">
          No employee rows matched yet. Use <strong>Map columns</strong> above to pick your Name or Email column.
        </p>
      )}

      {drafts.length > 0 && (
        <div className="mt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                className={`chip cursor-pointer ${filterMode === "all" ? "font-semibold ring-1 ring-[var(--primary)]" : ""}`}
                onClick={() => setFilterMode("all")}
              >
                All ({evaluatedRows.length})
              </button>
              <button
                type="button"
                className={`chip cursor-pointer ${filterMode === "new" ? "font-semibold ring-1 ring-[var(--success)]" : ""}`}
                onClick={() => setFilterMode("new")}
              >
                New to add ({newRows.length})
              </button>
              {duplicateRows.length > 0 && (
                <button
                  type="button"
                  className={`chip cursor-pointer ${filterMode === "duplicate" ? "font-semibold ring-1 ring-[var(--warning)]" : ""}`}
                  onClick={() => setFilterMode("duplicate")}
                >
                  Already in directory · will skip ({duplicateRows.length})
                </button>
              )}
              {newUnitsToCreate.length > 0 && (
                <span className="chip text-[var(--primary)]">
                  +{newUnitsToCreate.length} new unit{newUnitsToCreate.length === 1 ? "" : "s"}: {newUnitsToCreate.slice(0, 3).join(", ")}
                  {newUnitsToCreate.length > 3 ? ` +${newUnitsToCreate.length - 3}` : ""}
                </span>
              )}
              {extraColumnNames.length > 0 && (
                <span className="chip text-[#0E7A40] dark:text-[#4ADE80]">
                  +{extraColumnNames.length} extra column{extraColumnNames.length === 1 ? "" : "s"} auto-fetched ({extraColumnNames.slice(0, 4).join(", ")}{extraColumnNames.length > 4 ? ` +${extraColumnNames.length - 4}` : ""})
                </span>
              )}
              {skippedEmpty > 0 && (
                <span className="text-[var(--muted)]">({skippedEmpty} blank/summary row{skippedEmpty === 1 ? "" : "s"} ignored)</span>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-[var(--surface)]">
                <tr className="text-xs text-[var(--muted)]">
                  <th className="px-3 py-2">Status</th>
                  <th className="py-2 pr-3">Staff ID</th>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Sex</th>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Unit</th>
                  <th className="py-2 pr-3">Email</th>
                  {extraColumnNames.map((colName) => (
                    <th key={colName} className="py-2 pr-3 whitespace-nowrap text-[#0E7A40] dark:text-[#4ADE80]">
                      {colName}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map(({ draft: row, status, reason }, idx) => (
                  <tr
                    key={`${row.email}-${row.staffId}-${idx}`}
                    className={`border-t border-[var(--line)] ${status === "duplicate" ? "opacity-65" : ""}`}
                  >
                    <td className="px-3 py-2 align-top">
                      {status === "duplicate" ? (
                        <span
                          className="pill wait whitespace-nowrap text-[11px]"
                          title={reason}
                        >
                          Skip (exists)
                        </span>
                      ) : (
                        <span className="pill ok whitespace-nowrap text-[11px]">New</span>
                      )}
                      {status === "duplicate" && reason && (
                        <p className="mt-0.5 max-w-[14rem] text-[11px] text-[var(--muted)]">{reason}</p>
                      )}
                    </td>
                    <td className="py-2 pr-3 align-top font-mono text-xs">{row.staffId}</td>
                    <td className="py-2 pr-3 align-top font-medium">
                      {row.firstName} {row.lastName}
                      {row.phone && <p className="text-[11px] font-normal text-[var(--muted)]">{row.phone}</p>}
                    </td>
                    <td className="py-2 pr-3 align-top text-xs capitalize text-[var(--muted)]">
                      {row.sex ? (
                        <span className={`pill ${row.sex === "female" ? "info" : "muted"} text-[11px]`}>
                          {row.sex}
                        </span>
                      ) : "—"}
                    </td>
                    <td className="py-2 pr-3 align-top">{row.title}</td>
                    <td className="py-2 pr-3 align-top">{row.unitId}</td>
                    <td className="py-2 pr-3 align-top">
                      <span>{row.email}</span>
                      {row.emailAuto && (
                        <p className="text-[11px] text-[var(--muted)]">Auto-generated (no email in file)</p>
                      )}
                    </td>
                    {extraColumnNames.map((colName) => (
                      <td key={colName} className="py-2 pr-3 align-top text-xs text-[var(--ink)]">
                        {row.customFields?.[colName] || "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalFiltered > 12 && (
            <button
              type="button"
              className="mt-2 text-xs font-semibold text-[var(--primary)] hover:underline"
              onClick={() => setShowAllRows((prev) => !prev)}
            >
              {showAllRows ? "Show fewer rows" : `Show all ${totalFiltered} rows`}
            </button>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn"
              disabled={pending || newRows.length === 0}
              onClick={() => void submitImport()}
            >
              <FileSpreadsheet size={16} />
              {pending
                ? "Importing…"
                : newRows.length === 0
                  ? "All employees are already in the directory"
                  : duplicateRows.length > 0
                    ? `Add ${newRows.length} new & skip ${duplicateRows.length} existing`
                    : `Add ${newRows.length} employee${newRows.length === 1 ? "" : "s"} to directory`}
            </button>
            {newRows.length === 0 && duplicateRows.length > 0 && (
              <span className="text-xs text-[var(--muted)]">
                Every employee in this file matched an existing person in your directory.
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
