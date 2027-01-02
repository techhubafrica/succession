/**
 * Automatic Financial / Planning Year rollover helpers.
 * Whenever the calendar moves into a new year (e.g. 2026 -> 2027 -> 2028),
 * any prior-year financial year or planning period label automatically rolls forward.
 */

export function currentCalendarYear(asOf = new Date()): number {
  return asOf.getFullYear();
}

export function resolveAutoPlanningPeriod(stored?: string | null, asOf = new Date()): string {
  const currentYear = currentCalendarYear(asOf);
  const raw = (stored ?? "").trim();
  if (!raw) return `FY${currentYear}`;

  // Handle split fiscal year like "2025/2026" or "FY2025/2026"
  const splitMatch = /^([A-Za-z\s-]*)(20\d{2})\s*([/-])\s*(20\d{2})$/.exec(raw);
  if (splitMatch) {
    const [, prefix, y1Str, sep, y2Str] = splitMatch;
    const y1 = Number(y1Str);
    const y2 = Number(y2Str);
    if (y2 < currentYear) {
      return `${prefix}${currentYear}${sep}${currentYear + 1}`;
    }
    if (y1 < currentYear && y2 === currentYear) {
      return raw;
    }
    return raw;
  }

  // Handle single year with optional prefix/suffix (e.g. "FY2026", "2026", "FY 2026")
  const singleMatch = /^([A-Za-z\s-]*)(20\d{2})(.*)$/.exec(raw);
  if (singleMatch) {
    const [, prefix, yearStr, suffix] = singleMatch;
    const storedYear = Number(yearStr);
    if (storedYear < currentYear) {
      return `${prefix}${currentYear}${suffix}`;
    }
    return raw;
  }

  return raw;
}

export function resolveAutoFinancialYearStart(stored?: string | null, asOf = new Date()): string {
  const currentYear = currentCalendarYear(asOf);
  const raw = (stored ?? "").trim();
  if (!raw) return "01-01";
  // If an organisation stored a bare year like "2026" as Start Year, advance it automatically
  if (/^20\d{2}$/.test(raw) && Number(raw) < currentYear) {
    return String(currentYear);
  }
  return raw;
}

export function displayFinancialYear(stored?: string | null, asOf = new Date()): string {
  const resolved = resolveAutoPlanningPeriod(stored, asOf);
  return resolved.replace(/^FY\s*/i, "");
}
