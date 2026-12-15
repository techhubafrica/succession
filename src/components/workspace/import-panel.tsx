"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { employeeTemplate, readEmployeeFile, type ImportDraft } from "@/lib/sheets";
import { useWorkspace } from "@/components/workspace/state";

export function ImportPanel() {
  const { setData, copy } = useWorkspace();
  const [rows, setRows] = useState<ImportDraft[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [invite, setInvite] = useState(true);
  const [pending, setPending] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setNote("");
    setFileName(file.name);
    try {
      setRows(await readEmployeeFile(file));
    } catch (reason) {
      setRows([]);
      setError(reason instanceof Error ? reason.message : "Could not read that file.");
    }
  }

  function downloadTemplate() {
    const blob = new Blob([employeeTemplate()], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "aegis-employees.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="glass p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">Directory</p>
          <h2 className="mt-1 text-xl font-semibold">{copy("ui.importTitle")}</h2>
          <p className="mt-1 max-w-xl text-sm text-[var(--muted)]">{copy("ui.importLead")}</p>
        </div>
        <button type="button" className="btn ghost slim" onClick={downloadTemplate}>
          <Download size={15} /> {copy("ui.template")}
        </button>
      </div>
      <label className="drop mt-4">
        <Upload size={18} />
        <span>{fileName ? fileName : copy("ui.dropFile")}</span>
        <input
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xls,.docx,.xml,.html,.htm"
          aria-label="Employee file"
          onChange={(event) => onFile(event.target.files?.[0])}
        />
      </label>
      <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={invite} onChange={(event) => setInvite(event.target.checked)} />
        {copy("ui.alsoInvite")}
      </label>
      {error && <p className="mt-3 text-sm text-[var(--danger)]" role="alert">{error}</p>}
      {note && <p className="mt-3 text-sm text-[var(--success)]">{note}</p>}
      {rows.length > 0 && (
        <div className="mt-4 overflow-auto">
          <p className="mb-2 text-sm font-semibold">{rows.length} ready to add</p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[var(--muted)]">
                <th className="py-2 pr-3">Staff id</th>
                <th className="pr-3">Name</th>
                <th className="pr-3">Title</th>
                <th className="pr-3">Unit</th>
                <th>Email</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 8).map((row) => (
                <tr key={row.email} className="border-t border-[var(--line)]">
                  <td className="py-2 pr-3">{row.staffId}</td>
                  <td className="pr-3">{row.firstName} {row.lastName}</td>
                  <td className="pr-3">{row.title}</td>
                  <td className="pr-3">{row.unitId}</td>
                  <td>{row.email}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 8 && <p className="mt-2 text-xs text-[var(--muted)]">{rows.length - 8} more rows stay in this import.</p>}
          <button
            type="button"
            className="btn mt-4"
            disabled={pending}
            onClick={async () => {
              setPending(true);
              setError("");
              setNote("");
              const res = await fetch("/api/people/import", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                cache: "no-store",
                body: JSON.stringify({ rows, invite }),
              });
              const result = await res.json().catch(() => null);
              setPending(false);
              if (!result?.ok || !result.snapshot) {
                setError(result?.error ?? "Import failed.");
                return;
              }
              setData(result.snapshot);
              setRows([]);
              setFileName("");
              const added = result.imported ?? 0;
              const skipped = result.skipped ?? 0;
              const invited = result.invited ?? 0;
              const linked = result.linked ?? 0;
              setNote(
                `${added} added${skipped ? `, ${skipped} already in the directory` : ""}${linked ? `, ${linked} existing personal account${linked === 1 ? "" : "s"} auto-linked` : ""}${invited ? `. ${invited} invitation${invited === 1 ? "" : "s"} waiting` : ""}.`,
              );
              if (result.error) setError(result.error);
            }}
          >
            <FileSpreadsheet size={16} /> {pending ? "Importing…" : "Add to the directory"}
          </button>
        </div>
      )}
    </section>
  );
}
