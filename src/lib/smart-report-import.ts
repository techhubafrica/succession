import { parseDelimited, parseEmployeeFileRaw } from "./sheets";
import type { ImportedReport, ImportedReportColumnMeta } from "./types";

export type ParsedSmartReport = {
  title: string;
  fileName: string;
  fileFormat: string;
  sheetNames: string[];
  activeSheet: string;
  allSheets: Record<string, string[][]>;
  headers: string[];
  rows: Record<string, string>[];
  columnsMeta: ImportedReportColumnMeta[];
  detectedYears: number[];
  suggestedYear?: number;
  insights: string[];
};

const YEAR_RE = /\b(199\d|20[0-3]\d)\b/g;
const CURRENCY_RE = /^(?:gh[s₵¢]|usd|eur|gbp|ngn|kes|zar|[$€£₦₵])\s*[-+]?\d[\d,]*(?:\.\d+)?$/i;
const CURRENCY_SUFFIX_RE = /^[-+]?\d[\d,]*(?:\.\d+)?\s*(?:ghs|usd|eur|gbp|ngn|kes|zar)$/i;
const PERCENT_RE = /^[-+]?\d[\d,]*(?:\.\d+)?\s*%$/;
const NUMBER_RE = /^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const ISO_DATE_RE = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/;
const DMY_DATE_RE = /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/;

function parseNumericValue(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/^(?:gh[s₵¢]|usd|eur|gbp|ngn|kes|zar|[$€£₦₵])\s*/i, "")
    .replace(/\s*(?:ghs|usd|eur|gbp|ngn|kes|zar|%)$/i, "")
    .replace(/,/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function cleanGrid(rawRows: string[][]): { headers: string[]; dataRows: string[][] } {
  const nonEmpty = rawRows
    .map((row) => row.map((cell) => String(cell ?? "").trim()))
    .filter((row) => row.some((cell) => cell.length > 0));
  if (nonEmpty.length === 0) return { headers: [], dataRows: [] };

  const maxCols = nonEmpty.reduce((m, row) => Math.max(m, row.length), 0);
  const padded = nonEmpty.map((row) => {
    const copy = [...row];
    while (copy.length < maxCols) copy.push("");
    return copy;
  });

  // Pick the first row with >= 2 non-empty text cells (or the widest non-empty row in top 8) as header
  let headerIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < Math.min(8, padded.length); i++) {
    const row = padded[i];
    const filled = row.filter((c) => c.length > 0);
    const textCells = filled.filter((c) => !NUMBER_RE.test(c) && !CURRENCY_RE.test(c) && !PERCENT_RE.test(c));
    const score = filled.length * 2 + textCells.length * 1.5 - i * 0.25;
    if (score > bestScore) {
      bestScore = score;
      headerIdx = i;
    }
  }

  const candidateHeader = padded[headerIdx];
  const candidateAllNumeric = candidateHeader.filter(Boolean).every((c) => NUMBER_RE.test(c));
  const usedNames = new Set<string>();
  const makeUnique = (base: string, colIdx: number) => {
    const clean = base.trim() || `Column ${colIdx + 1}`;
    if (!usedNames.has(clean.toLowerCase())) {
      usedNames.add(clean.toLowerCase());
      return clean;
    }
    let suffix = 2;
    while (usedNames.has(`${clean} (${suffix})`.toLowerCase())) suffix += 1;
    const unique = `${clean} (${suffix})`;
    usedNames.add(unique.toLowerCase());
    return unique;
  };

  if (candidateAllNumeric || padded.length === 1) {
    const headers = Array.from({ length: maxCols }, (_, i) => `Column ${i + 1}`);
    return { headers, dataRows: padded };
  }

  const headers = candidateHeader.map((cell, idx) => makeUnique(cell, idx));
  const dataRows = padded.slice(headerIdx + 1);
  return { headers, dataRows };
}

export function analyzeSheetGrid(
  rawRows: string[][],
  meta: { title: string; fileName: string; fileFormat: string; activeSheet: string; sheetNames: string[]; allSheets: Record<string, string[][]> },
): ParsedSmartReport {
  const { headers, dataRows } = cleanGrid(rawRows);
  const limitedRows = dataRows.slice(0, 1500);

  const rows: Record<string, string>[] = limitedRows.map((cells) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cells[idx] ?? "";
    });
    return obj;
  });

  const yearCounts = new Map<number, number>();
  const bumpYears = (text: string, weight = 1) => {
    for (const match of text.matchAll(YEAR_RE)) {
      const y = Number(match[1]);
      if (y >= 1995 && y <= 2035) {
        yearCounts.set(y, (yearCounts.get(y) ?? 0) + weight);
      }
    }
  };
  bumpYears(meta.fileName, 10);
  bumpYears(meta.activeSheet, 5);

  const columnsMeta: ImportedReportColumnMeta[] = headers.map((colName) => {
    const values = rows.map((r) => (r[colName] ?? "").trim()).filter((v) => v.length > 0);
    const uniqueMap = new Map<string, number>();
    for (const v of values) uniqueMap.set(v, (uniqueMap.get(v) ?? 0) + 1);

    let currencyHits = 0;
    let percentHits = 0;
    let numberHits = 0;
    let dateHits = 0;
    let yearHits = 0;
    const nums: number[] = [];

    for (const v of values) {
      if (CURRENCY_RE.test(v) || CURRENCY_SUFFIX_RE.test(v)) {
        currencyHits += 1;
        const n = parseNumericValue(v);
        if (n !== null) nums.push(n);
      } else if (PERCENT_RE.test(v)) {
        percentHits += 1;
        const n = parseNumericValue(v);
        if (n !== null) nums.push(n);
      } else if (ISO_DATE_RE.test(v) || DMY_DATE_RE.test(v)) {
        dateHits += 1;
        bumpYears(v, 1);
      } else if (NUMBER_RE.test(v)) {
        const n = parseNumericValue(v);
        if (n !== null) {
          if (Number.isInteger(n) && n >= 1995 && n <= 2035 && /year|fy|period|session/i.test(colName)) {
            yearHits += 1;
            yearCounts.set(n, (yearCounts.get(n) ?? 0) + 2);
          } else {
            numberHits += 1;
            nums.push(n);
          }
        }
      }
    }

    const total = values.length || 1;
    let kind: ImportedReportColumnMeta["kind"] = "text";
    if (yearHits / total >= 0.6) kind = "year";
    else if (currencyHits / total >= 0.5) kind = "currency";
    else if (percentHits / total >= 0.5) kind = "percent";
    else if (dateHits / total >= 0.5) kind = "date";
    else if ((numberHits + currencyHits + percentHits) / total >= 0.65 && nums.length > 0) kind = "number";
    else if (uniqueMap.size > 1 && uniqueMap.size <= Math.max(25, Math.floor(total * 0.6))) kind = "category";

    const result: ImportedReportColumnMeta = {
      name: colName,
      kind,
      nonEmptyCount: values.length,
      uniqueCount: uniqueMap.size,
    };

    if ((kind === "number" || kind === "currency" || kind === "percent") && nums.length > 0) {
      const sum = nums.reduce((acc, n) => acc + n, 0);
      result.sum = Math.round(sum * 100) / 100;
      result.average = Math.round((sum / nums.length) * 100) / 100;
      result.min = Math.min(...nums);
      result.max = Math.max(...nums);
    }

    if (kind === "category" || kind === "year") {
      result.topValues = [...uniqueMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([value, count]) => ({ value, count }));
    }

    return result;
  });

  const detectedYears = [...yearCounts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0] - a[0])
    .map(([year]) => year)
    .slice(0, 6);

  const insights: string[] = [];
  insights.push(`Auto-detected ${headers.length} columns across ${rows.length.toLocaleString()} records with zero template restrictions.`);
  if (detectedYears.length > 0) {
    insights.push(`Detected historical year${detectedYears.length > 1 ? "s" : ""}: ${detectedYears.join(", ")}.`);
  }
  const numericCols = columnsMeta.filter((c) => c.kind === "number" || c.kind === "currency" || c.kind === "percent");
  for (const col of numericCols.slice(0, 3)) {
    if (col.kind === "percent" && col.average !== undefined) {
      insights.push(`${col.name}: average ${col.average}% (range ${col.min}% – ${col.max}%).`);
    } else if (col.sum !== undefined && col.average !== undefined) {
      insights.push(`${col.name}: total ${col.sum.toLocaleString()} · avg ${col.average.toLocaleString()}.`);
    }
  }
  const catCols = columnsMeta.filter((c) => c.kind === "category" && c.topValues?.length);
  for (const col of catCols.slice(0, 2)) {
    const top = col.topValues![0];
    insights.push(`Top ${col.name}: "${top.value}" (${top.count} rows, ${col.uniqueCount} unique values).`);
  }

  return {
    title: meta.title,
    fileName: meta.fileName,
    fileFormat: meta.fileFormat,
    sheetNames: meta.sheetNames,
    activeSheet: meta.activeSheet,
    allSheets: meta.allSheets,
    headers,
    rows,
    columnsMeta,
    detectedYears,
    suggestedYear: detectedYears[0],
    insights,
  };
}

export async function parseAnyReportFile(file: File): Promise<ParsedSmartReport> {
  const baseTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Imported Report";
  const ext = (file.name.split(".").pop() || "csv").toLowerCase();

  try {
    const parsed = await parseEmployeeFileRaw(file);
    const activeRows = parsed.allSheets[parsed.activeSheet] ?? [parsed.headers, ...parsed.dataRows];
    return analyzeSheetGrid(activeRows, {
      title: baseTitle,
      fileName: file.name,
      fileFormat: parsed.detectedFormat || ext,
      activeSheet: parsed.activeSheet,
      sheetNames: parsed.sheetNames,
      allSheets: parsed.allSheets,
    });
  } catch {
    // Fallback for plain text / key-value / arbitrary text reports
    const text = await file.text();
    const delimited = parseDelimited(text);
    if (delimited.length > 0 && delimited.some((r) => r.length > 1)) {
      return analyzeSheetGrid(delimited, {
        title: baseTitle,
        fileName: file.name,
        fileFormat: ext,
        activeSheet: "Report",
        sheetNames: ["Report"],
        allSheets: { Report: delimited },
      });
    }
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const kvRows: string[][] = [["Line", "Field / Entry", "Value"]];
    lines.forEach((line, idx) => {
      const sep = line.indexOf(":");
      if (sep > 0 && sep < 60) {
        kvRows.push([String(idx + 1), line.slice(0, sep).trim(), line.slice(sep + 1).trim()]);
      } else {
        kvRows.push([String(idx + 1), "Entry", line]);
      }
    });
    return analyzeSheetGrid(kvRows, {
      title: baseTitle,
      fileName: file.name,
      fileFormat: ext,
      activeSheet: "Extracted Text",
      sheetNames: ["Extracted Text"],
      allSheets: { "Extracted Text": kvRows },
    });
  }
}

export function buildImportedReportPayload(
  parsed: ParsedSmartReport,
  overrides: { title?: string; reportYear?: number; notes?: string },
): Omit<ImportedReport, "id" | "uploadedBy" | "uploadedAt"> {
  const reportYear = overrides.reportYear ?? parsed.suggestedYear;
  const years = reportYear && !parsed.detectedYears.includes(reportYear)
    ? [reportYear, ...parsed.detectedYears]
    : parsed.detectedYears;
  return {
    title: overrides.title?.trim() || parsed.title,
    fileName: parsed.fileName,
    fileFormat: parsed.fileFormat,
    sheetName: parsed.activeSheet,
    reportYear,
    detectedYears: years,
    rowCount: parsed.rows.length,
    headers: parsed.headers,
    columnsMeta: parsed.columnsMeta,
    rows: parsed.rows.slice(0, 1500),
    insights: parsed.insights,
    notes: overrides.notes?.trim() || undefined,
  };
}
