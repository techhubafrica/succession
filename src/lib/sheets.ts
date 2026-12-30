import type { OrgUnit, Person } from "./types";

export type ImportField =
  | "staffId"
  | "ghanaCardNumber"
  | "dateOfBirth"
  | "fullName"
  | "firstName"
  | "lastName"
  | "middleName"
  | "sex"
  | "email"
  | "title"
  | "unitId"
  | "role"
  | "phone"
  | "hiredOn"
  | "status"
  | "supervisor"
  | "skills";

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  staffId: "Staff / Employee ID",
  ghanaCardNumber: "Ghana Card Number",
  dateOfBirth: "Date of Birth",
  fullName: "Full Name",
  firstName: "First Name",
  lastName: "Last Name",
  middleName: "Middle / Other Name",
  sex: "Sex / Gender",
  email: "Work Email",
  title: "Job Title / Position",
  unitId: "Department / Branch / Unit",
  role: "Workspace Role",
  phone: "Phone Number",
  hiredOn: "Hire / Start Date",
  status: "Employment Status",
  supervisor: "Supervisor / Manager",
  skills: "Skills",
};

export type ImportDraft = {
  staffId: string;
  staffIdAuto?: boolean;
  ghanaCardNumber?: string;
  dateOfBirth?: string;
  firstName: string;
  lastName: string;
  sex?: "male" | "female";
  email: string;
  emailAuto?: boolean;
  title: string;
  unitId: string;
  role?: string;
  phone?: string;
  hiredOn?: string;
  status?: "active" | "probation" | "leave";
  supervisorName?: string;
  skills?: string[];
  customFields?: Record<string, string>;
  sourceRow?: number;
  warnings?: string[];
};

export type ParsedEmployeeSheet = {
  sheetNames: string[];
  activeSheet: string;
  allSheets: Record<string, string[][]>;
  headerRowIndex: number;
  hasHeader: boolean;
  headers: string[];
  dataRows: string[][];
  mapping: (ImportField | null)[];
  detectedFormat: string;
};

export type DuplicateCheckResult =
  | { matched: true; person: Person; reason: string }
  | { matched: false; staffIdConflict?: boolean; emailConflict?: boolean };

const HEADER_EXACT: Record<string, ImportField> = {
  // Staff / Employee ID
  staffid: "staffId",
  staff: "staffId",
  staffno: "staffId",
  staffnum: "staffId",
  staffnumber: "staffId",
  staffcode: "staffId",
  employeeid: "staffId",
  employeeno: "staffId",
  employeenum: "staffId",
  employeenumber: "staffId",
  employeecode: "staffId",
  empid: "staffId",
  empno: "staffId",
  empnum: "staffId",
  empnumber: "staffId",
  empcode: "staffId",
  personnelid: "staffId",
  personnelno: "staffId",
  personnelnumber: "staffId",
  workerid: "staffId",
  memberid: "staffId",
  badge: "staffId",
  badgeid: "staffId",
  badgeno: "staffId",
  badgenumber: "staffId",
  payrollid: "staffId",
  payrollno: "staffId",
  payrollnumber: "staffId",
  idno: "staffId",
  idnumber: "staffId",
  idcode: "staffId",
  regno: "staffId",
  pin: "staffId",
  code: "staffId",
  id: "staffId",

  // Full name
  name: "fullName",
  fullname: "fullName",
  employeename: "fullName",
  staffname: "fullName",
  workername: "fullName",
  membername: "fullName",
  personname: "fullName",
  personnelname: "fullName",
  officername: "fullName",
  names: "fullName",
  employee: "fullName",
  staffmember: "fullName",
  personnel: "fullName",
  person: "fullName",
  displayname: "fullName",
  candidate: "fullName",
  candidatename: "fullName",

  // First name
  firstname: "firstName",
  first: "firstName",
  givenname: "firstName",
  given: "firstName",
  forename: "firstName",
  fname: "firstName",

  // Last name
  lastname: "lastName",
  last: "lastName",
  surname: "lastName",
  familyname: "lastName",
  lname: "lastName",

  // Middle name
  middlename: "middleName",
  middle: "middleName",
  othername: "middleName",
  othernames: "middleName",
  mname: "middleName",

  // Sex / Gender
  sex: "sex",
  gender: "sex",
  mf: "sex",
  malefemale: "sex",
  biologicalsex: "sex",
  staffsex: "sex",
  employeesex: "sex",

  // Email
  email: "email",
  emailaddress: "email",
  workemail: "email",
  officialemail: "email",
  corporateemail: "email",
  companyemail: "email",
  businessemail: "email",
  contactemail: "email",
  emailid: "email",
  mail: "email",
  mailaddress: "email",
  eaddress: "email",

  // Title / Position
  title: "title",
  jobtitle: "title",
  position: "title",
  positiontitle: "title",
  jobposition: "title",
  designation: "title",
  jobrole: "title",
  job: "title",
  post: "title",
  occupation: "title",
  rank: "title",
  cadre: "title",
  portfolio: "title",
  appointment: "title",
  function: "title",
  jobfunction: "title",
  currentrole: "title",
  currentposition: "title",
  roleposition: "title",

  // Unit / Department / Branch
  unitid: "unitId",
  unit: "unitId",
  unitname: "unitId",
  orgunit: "unitId",
  workunit: "unitId",
  businessunit: "unitId",
  branch: "unitId",
  branchname: "unitId",
  department: "unitId",
  departmentname: "unitId",
  dept: "unitId",
  deptname: "unitId",
  division: "unitId",
  section: "unitId",
  team: "unitId",
  teamname: "unitId",
  office: "unitId",
  officelocation: "unitId",
  location: "unitId",
  site: "unitId",
  campus: "unitId",
  faculty: "unitId",
  school: "unitId",
  ward: "unitId",
  clinic: "unitId",
  store: "unitId",
  station: "unitId",
  hub: "unitId",
  directorate: "unitId",
  costcenter: "unitId",
  costcentre: "unitId",
  region: "unitId",
  outlet: "unitId",
  group: "unitId",
  reportingunit: "unitId",

  // System Role
  role: "role",
  systemrole: "role",
  workspacerole: "role",
  accessrole: "role",
  userrole: "role",
  accountrole: "role",
  accesslevel: "role",
  permission: "role",
  permissions: "role",
  rolelevel: "role",

  // Phone
  phone: "phone",
  phonenumber: "phone",
  phoneno: "phone",
  mobile: "phone",
  mobilenumber: "phone",
  mobileno: "phone",
  telephone: "phone",
  tel: "phone",
  cell: "phone",
  cellphone: "phone",
  contact: "phone",
  contactnumber: "phone",
  contactno: "phone",
  whatsapp: "phone",

  // Hire date
  hiredon: "hiredOn",
  hiredate: "hiredOn",
  datehired: "hiredOn",
  startdate: "hiredOn",
  datejoined: "hiredOn",
  joiningdate: "hiredOn",
  joindate: "hiredOn",
  employmentdate: "hiredOn",
  dateofemployment: "hiredOn",
  commencementdate: "hiredOn",
  joined: "hiredOn",
  startedon: "hiredOn",

  // Status
  status: "status",
  employmentstatus: "status",
  staffstatus: "status",
  workstatus: "status",
  employeestatus: "status",
  state: "status",

  // Supervisor / Manager
  supervisor: "supervisor",
  supervisorname: "supervisor",
  supervisorid: "supervisor",
  manager: "supervisor",
  managername: "supervisor",
  linemanager: "supervisor",
  reportsto: "supervisor",
  reportingto: "supervisor",
  reportingmanager: "supervisor",
  directmanager: "supervisor",
  teamlead: "supervisor",

  // Skills
  skills: "skills",
  competencies: "skills",
  qualifications: "skills",
  specialties: "skills",
  expertise: "skills",
  certifications: "skills",
};

const ROLE_SYNONYMS: Record<string, string> = {
  employee: "employee",
  staff: "employee",
  member: "employee",
  worker: "employee",
  associate: "employee",
  user: "employee",
  individual: "employee",
  supervisor: "supervisor",
  team_lead: "supervisor",
  teamlead: "supervisor",
  lead: "supervisor",
  line_manager: "supervisor",
  unit_head: "supervisor",
  department_head: "supervisor",
  dept_head: "supervisor",
  head_of_department: "supervisor",
  hod: "supervisor",
  branch_manager: "branch_manager",
  branchmanager: "branch_manager",
  branch_head: "branch_manager",
  branch_lead: "branch_manager",
  manager: "branch_manager",
  site_manager: "branch_manager",
  store_manager: "branch_manager",
  regional_director: "regional_director",
  regionaldirector: "regional_director",
  regional_manager: "regional_director",
  regional_head: "regional_director",
  director: "regional_director",
  area_manager: "regional_director",
  hr: "hr",
  human_resources: "hr",
  hr_manager: "hr",
  hr_officer: "hr",
  hr_admin: "hr",
  people_ops: "hr",
  people_operations: "hr",
};

const VALID_SYSTEM_ROLES = new Set(["employee", "supervisor", "branch_manager", "regional_director", "hr"]);

const GENERIC_EMAIL_LOCALS = new Set([
  "info",
  "admin",
  "hr",
  "office",
  "contact",
  "support",
  "staff",
  "hello",
  "team",
  "mail",
  "enquiries",
  "inquiries",
  "general",
  "reception",
  "noreply",
  "no-reply",
]);

function cleanHeaderKey(header: string) {
  return header
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function matchHeaderToField(header: string): ImportField | null {
  const cleaned = cleanHeaderKey(header);
  if (!cleaned) return null;
  if (HEADER_EXACT[cleaned]) return HEADER_EXACT[cleaned];

  // Fuzzy keyword fallback for verbose/custom headers like "Employee's Work E-mail (Required)"
  const lower = header
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!lower) return null;

  if (/\b(ghana\s*card|nia\s*(card|id|no|num|number)|national\s*id|ecowas\s*card)\b/.test(lower)) return "ghanaCardNumber";
  if (/\b(dob|date\s*of\s*birth|birth\s*date|birthday|born\s*on)\b/.test(lower)) return "dateOfBirth";
  if (/\b(e?mail|mail\s*addr)/.test(lower)) return "email";
  if (/\b(first|given|fore)\s*name\b/.test(lower) || lower === "f name") return "firstName";
  if (/\b(last|sur|family)\s*name\b/.test(lower) || lower === "l name") return "lastName";
  if (/\b(middle|other)\s*names?\b/.test(lower)) return "middleName";
  if (/\b(supervisor|line\s*manager|reports?\s*to|reporting\s*manager)\b/.test(lower)) return "supervisor";
  if (/\b(staff|emp|employee|worker|personnel|badge|payroll)\s*(id|no|num|number|code)\b/.test(lower)) return "staffId";
  if (/\b(phone|mobile|tel|telephone|cell|whatsapp|contact\s*no)\b/.test(lower)) return "phone";
  if (/\b(hire|start|join|joining|employment|commencement)\s*date\b/.test(lower) || /\bdate\s*(hired|joined|started|of\s*employment)\b/.test(lower)) return "hiredOn";
  if (/\b(job\s*title|position|designation|occupation|job\s*role|post|rank|cadre)\b/.test(lower)) return "title";
  if (/\b(dept|department|branch|unit|division|section|team|office|location|campus|faculty|ward|clinic|site|directorate|region|store|station)\b/.test(lower)) return "unitId";
  if (/\b(system|workspace|access|user|account)\s*role\b/.test(lower)) return "role";
  if (/\b(employment|staff|employee|work)\s*status\b/.test(lower)) return "status";
  if (/\b(skill|competenc|qualif|certif|specialt)/.test(lower)) return "skills";
  if (/\b(full|employee|staff|member|worker|officer|person)\s*name\b/.test(lower) || lower === "names") return "fullName";
  return null;
}

function decodeXml(value: string) {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'");
}

function detectDelimiter(text: string): string {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 12);
  if (!lines.length) return ",";

  const candidates = ["\t", ",", ";", "|"];
  let best = ",";
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = lines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (!inQuotes && ch === delim) count += 1;
      }
      return count;
    });
    const nonZero = counts.filter((c) => c > 0);
    if (!nonZero.length) continue;
    const maxCount = Math.max(...nonZero);
    // Reward consistency across rows + number of columns found
    const modeCount = nonZero.reduce<Record<number, number>>((acc, c) => {
      acc[c] = (acc[c] ?? 0) + 1;
      return acc;
    }, {});
    const consistency = Math.max(...Object.values(modeCount)) / lines.length;
    const score = maxCount * (1 + consistency * 2) + (delim === "\t" ? 0.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

export function parseDelimited(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(source);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.trim() === "") {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (char === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell.length || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((line) => line.some((value) => value.trim() !== ""));
}

function isLikelyEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

function isLikelyPhone(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes("@")) return false;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 && /^[\d\s()+-]+$/.test(trimmed);
}

function isLikelyDate(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(v)) return true;
  if (/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(v)) return true;
  if (/^\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}$/.test(v)) return true;
  if (/^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{2,4}$/.test(v)) return true;
  return false;
}

function isLikelyStaffCode(value: string): boolean {
  const v = value.trim();
  if (!v || v.includes("@") || v.includes(" ")) return false;
  return /^[A-Za-z]{1,6}[-_/]?\d{2,8}$/.test(v) || /^\d{3,8}$/.test(v);
}

function isLikelyPersonName(value: string): boolean {
  const v = value.trim();
  if (!v || v.includes("@") || /\d/.test(v)) return false;
  const words = v.split(/[\s,]+/).filter(Boolean);
  return words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-zÀ-ÿ'.-]+$/.test(w));
}

function looksLikeDataRow(row: string[]): boolean {
  const nonEmpty = row.map((c) => c.trim()).filter(Boolean);
  if (!nonEmpty.length) return false;
  if (nonEmpty.some((cell) => isLikelyEmail(cell))) return true;
  if (nonEmpty.some((cell) => isLikelyPhone(cell))) return true;
  if (nonEmpty.some((cell) => isLikelyDate(cell))) return true;
  return false;
}

function detectHeaderAndColumns(rawRows: string[][]): {
  headerRowIndex: number;
  hasHeader: boolean;
  headers: string[];
  dataRows: string[][];
  mapping: (ImportField | null)[];
} {
  const nonEmptyRows = rawRows.filter((r) => r.some((c) => c.trim() !== ""));
  if (!nonEmptyRows.length) {
    throw new Error("The file does not contain any readable rows.");
  }

  // Normalize width across all rows
  const maxCols = Math.max(...nonEmptyRows.map((r) => r.length));
  const padded = nonEmptyRows.map((r) => Array.from({ length: maxCols }, (_, i) => (r[i] ?? "").trim()));

  // Scan the first 12 rows to find the strongest header row
  let bestHeaderIdx = -1;
  let bestHeaderScore = 0;
  const scanLimit = Math.min(12, padded.length);

  for (let i = 0; i < scanLimit; i += 1) {
    const row = padded[i];
    if (looksLikeDataRow(row)) continue;
    const matched = row.map((cell) => matchHeaderToField(cell));
    const uniqueMatched = new Set(matched.filter(Boolean));
    const nonEmptyCount = row.filter(Boolean).length;
    if (uniqueMatched.size === 0 || nonEmptyCount < 2) continue;

    // Bonus if the following row looks like actual data
    const nextRow = padded[i + 1];
    const nextLooksLikeData = nextRow ? (looksLikeDataRow(nextRow) ? 1.5 : 0.5) : 0;
    const score = uniqueMatched.size * 3 + (matched.filter(Boolean).length / nonEmptyCount) * 2 + nextLooksLikeData;
    if (score > bestHeaderScore) {
      bestHeaderScore = score;
      bestHeaderIdx = i;
    }
  }

  let hasHeader = false;
  let headerRowIndex = 0;
  let headers: string[] = [];
  let dataRows: string[][] = [];

  if (bestHeaderIdx >= 0 && bestHeaderScore >= 3) {
    hasHeader = true;
    headerRowIndex = bestHeaderIdx;
    headers = padded[bestHeaderIdx].map((h, i) => h || `Column ${i + 1}`);
    dataRows = padded.slice(bestHeaderIdx + 1);
  } else if (padded.length >= 2 && !looksLikeDataRow(padded[0]) && looksLikeDataRow(padded[1])) {
    // Row 0 has custom non-standard headers (e.g. "Col A", "Person", "Dept 1") and Row 1 has data
    hasHeader = true;
    headerRowIndex = 0;
    headers = padded[0].map((h, i) => h || `Column ${i + 1}`);
    dataRows = padded.slice(1);
  } else {
    // Headerless file! Treat all rows as data and infer column meanings from cell values
    hasHeader = false;
    headerRowIndex = -1;
    headers = Array.from({ length: maxCols }, (_, i) => `Column ${i + 1}`);
    dataRows = padded;
  }

  // Drop completely trailing empty columns
  const activeColCount = Math.max(
    1,
    headers.reduce((last, h, i) => {
      const hasVal = (hasHeader && h !== `Column ${i + 1}`) || dataRows.some((r) => Boolean(r[i]?.trim()));
      return hasVal ? i + 1 : last;
    }, 0),
  );
  headers = headers.slice(0, activeColCount);
  dataRows = dataRows.map((r) => r.slice(0, activeColCount));

  // Initial mapping from headers
  const mapping: (ImportField | null)[] = hasHeader
    ? headers.map((h) => matchHeaderToField(h))
    : Array.from({ length: activeColCount }, () => null);

  // Deduplicate exact repeated header guesses (keep first occurrence unless firstName/lastName)
  const seenFields = new Set<ImportField>();
  for (let col = 0; col < mapping.length; col += 1) {
    const field = mapping[col];
    if (!field) continue;
    if (seenFields.has(field)) {
      mapping[col] = null;
    } else {
      seenFields.add(field);
    }
  }

  // Content-based column inference for any unmapped columns (handles headerless or weirdly named files!)
  const sampleRows = dataRows.slice(0, 25);
  if (sampleRows.length > 0) {
    for (let col = 0; col < activeColCount; col += 1) {
      if (mapping[col]) continue;
      const values = sampleRows.map((r) => r[col]?.trim() ?? "").filter(Boolean);
      if (!values.length) continue;

      const emailRatio = values.filter(isLikelyEmail).length / values.length;
      if (emailRatio >= 0.5 && !seenFields.has("email")) {
        mapping[col] = "email";
        seenFields.add("email");
        continue;
      }

      const phoneRatio = values.filter(isLikelyPhone).length / values.length;
      if (phoneRatio >= 0.5 && !seenFields.has("phone")) {
        mapping[col] = "phone";
        seenFields.add("phone");
        continue;
      }

      const dateRatio = values.filter(isLikelyDate).length / values.length;
      if (dateRatio >= 0.5 && !seenFields.has("hiredOn")) {
        mapping[col] = "hiredOn";
        seenFields.add("hiredOn");
        continue;
      }

      const codeRatio = values.filter(isLikelyStaffCode).length / values.length;
      if (codeRatio >= 0.6 && !seenFields.has("staffId")) {
        mapping[col] = "staffId";
        seenFields.add("staffId");
        continue;
      }

      const nameRatio = values.filter(isLikelyPersonName).length / values.length;
      if (nameRatio >= 0.5 && !seenFields.has("fullName") && !seenFields.has("firstName")) {
        mapping[col] = "fullName";
        seenFields.add("fullName");
        continue;
      }
    }

    // If still no name column found, look for two adjacent single-word alphabetic columns -> firstName, lastName
    if (!seenFields.has("fullName") && !seenFields.has("firstName") && !seenFields.has("lastName")) {
      for (let col = 0; col < activeColCount - 1; col += 1) {
        if (mapping[col] || mapping[col + 1]) continue;
        const valsA = sampleRows.map((r) => r[col]?.trim() ?? "").filter(Boolean);
        const valsB = sampleRows.map((r) => r[col + 1]?.trim() ?? "").filter(Boolean);
        const isSingleAlpha = (v: string) => /^[A-Za-zÀ-ÿ'-]{2,25}$/.test(v);
        if (
          valsA.length > 0 &&
          valsB.length > 0 &&
          valsA.filter(isSingleAlpha).length / valsA.length >= 0.7 &&
          valsB.filter(isSingleAlpha).length / valsB.length >= 0.7
        ) {
          mapping[col] = "firstName";
          mapping[col + 1] = "lastName";
          seenFields.add("firstName");
          seenFields.add("lastName");
          break;
        }
      }
    }

    // Infer remaining text columns as title / unit if still unmapped in a headerless or opaque file
    const unmappedTextCols: { col: number; uniqueRatio: number }[] = [];
    for (let col = 0; col < activeColCount; col += 1) {
      if (mapping[col]) continue;
      const values = sampleRows.map((r) => r[col]?.trim() ?? "").filter(Boolean);
      if (!values.length) continue;
      if (values.every((v) => /^\d+(\.\d+)?$/.test(v))) continue; // skip pure numeric/serial columns
      const uniqueRatio = new Set(values.map((v) => v.toLowerCase())).size / values.length;
      unmappedTextCols.push({ col, uniqueRatio });
    }
    if (unmappedTextCols.length > 0 && !seenFields.has("title") && !seenFields.has("unitId")) {
      // Lower unique ratio usually means department/unit (repeated across employees); higher means job title
      const sorted = [...unmappedTextCols].sort((a, b) => a.uniqueRatio - b.uniqueRatio);
      if (sorted.length >= 2) {
        mapping[sorted[0].col] = "unitId";
        mapping[sorted[sorted.length - 1].col] = "title";
      } else if (sorted.length === 1) {
        mapping[sorted[0].col] = "title";
      }
    } else if (unmappedTextCols.length === 1 && !seenFields.has("title")) {
      mapping[unmappedTextCols[0].col] = "title";
    } else if (unmappedTextCols.length === 1 && !seenFields.has("unitId")) {
      mapping[unmappedTextCols[0].col] = "unitId";
    }
  }

  return { headerRowIndex, hasHeader, headers, dataRows, mapping };
}

function parseExcelDate(raw: string): string | undefined {
  const v = raw.trim();
  if (!v) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);

  // Excel serial date (roughly years 1970 to 2099: 25569..73050)
  if (/^\d{5}(\.\d+)?$/.test(v)) {
    const serial = Math.floor(Number(v));
    if (serial >= 25569 && serial <= 73050) {
      const utc = new Date((serial - 25569) * 86400 * 1000);
      if (!Number.isNaN(utc.getTime())) return utc.toISOString().slice(0, 10);
    }
  }

  // DD/MM/YYYY or MM/DD/YYYY
  const slash = v.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    let y = Number(slash[3]);
    if (y < 100) y += y >= 50 ? 1900 : 2000;
    // If first part > 12, it must be DD/MM/YYYY
    let month = a;
    let day = b;
    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      day = b;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const parsed = new Date(v);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 1950 && parsed.getFullYear() <= 2100) {
    return parsed.toISOString().slice(0, 10);
  }
  return undefined;
}

function splitFullName(raw: string): { firstName: string; lastName: string } {
  const clean = raw.trim().replace(/\s+/g, " ");
  if (!clean) return { firstName: "", lastName: "" };
  // Handle "Last, First Middle"
  if (clean.includes(",")) {
    const [lastPart, rest] = clean.split(",").map((s) => s.trim());
    if (rest) {
      return { firstName: rest, lastName: lastPart };
    }
  }
  const parts = clean.split(" ").filter(Boolean);
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

function nameFromEmail(email: string): { firstName: string; lastName: string } {
  const local = email.split("@")[0] ?? "";
  const parts = local
    .replace(/\d+$/g, "")
    .split(/[._-]+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase());
  if (parts.length >= 2) return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: "", lastName: "" };
}

function slugToken(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

function normalizeSystemRole(raw?: string): { role?: string; fallbackTitle?: string } {
  if (!raw?.trim()) return {};
  const trimmed = raw.trim();
  const key = trimmed.toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "");
  const mapped = ROLE_SYNONYMS[key] ?? (VALID_SYSTEM_ROLES.has(key) ? key : undefined);
  if (mapped) return { role: mapped };
  return { fallbackTitle: trimmed };
}

function normalizeStatus(raw?: string): "active" | "probation" | "leave" | undefined {
  if (!raw?.trim()) return undefined;
  const v = raw.trim().toLowerCase();
  if (v.includes("probation")) return "probation";
  if (v.includes("leave") || v.includes("absent") || v.includes("maternity") || v.includes("sabbatical")) return "leave";
  if (v.includes("active") || v.includes("confirmed") || v.includes("permanent") || v.includes("full")) return "active";
  return undefined;
}

function isSummaryOrNoiseRow(cells: string[]): boolean {
  const nonEmpty = cells.map((c) => c.trim()).filter(Boolean);
  if (!nonEmpty.length) return true;
  if (nonEmpty.length === 1) {
    const only = nonEmpty[0].toLowerCase();
    if (/^(total|subtotal|count|summary|grand total|end of|generated|note:|prepared by)/.test(only)) return true;
  }
  const joined = nonEmpty.join(" ").toLowerCase();
  if (/^(total|grand total|subtotal)\b/.test(joined) && !joined.includes("@")) return true;
  return false;
}

export type BuildDraftsOptions = {
  defaultUnit?: string;
  orgDomain?: string;
  headerRowIndex?: number;
  headers?: string[];
};

export function buildDraftsFromTable(
  dataRows: string[][],
  mapping: (ImportField | null)[],
  options?: BuildDraftsOptions,
): { drafts: ImportDraft[]; skippedEmpty: number } {
  const defaultUnit = options?.defaultUnit?.trim() || "General";
  const orgDomain = (options?.orgDomain?.trim().toLowerCase().replace(/^@/, "") || "directory.local").replace(/[^a-z0-9.-]/g, "") || "directory.local";
  const baseRowOffset = (options?.headerRowIndex ?? 0) + 2;
  const headers = options?.headers ?? [];

  const drafts: ImportDraft[] = [];
  let skippedEmpty = 0;

  dataRows.forEach((line, idx) => {
    if (isSummaryOrNoiseRow(line)) {
      skippedEmpty += 1;
      return;
    }

    const raw: Partial<Record<ImportField, string>> = {};
    const customFields: Record<string, string> = {};
    line.forEach((cell, col) => {
      const val = String(cell ?? "").trim();
      if (!val) return;
      const field = mapping[col];
      if (field) {
        if (!raw[field]) raw[field] = val;
      } else {
        const headerLabel = (headers[col] ?? "").trim() || `Column ${col + 1}`;
        customFields[headerLabel] = val;
      }
    });

    // Determine name
    let firstName = raw.firstName?.trim() ?? "";
    let lastName = raw.lastName?.trim() ?? "";
    const middleName = raw.middleName?.trim() ?? "";
    if (!firstName && !lastName && raw.fullName) {
      const split = splitFullName(raw.fullName);
      firstName = split.firstName;
      lastName = split.lastName;
    } else if (firstName && !lastName && firstName.includes(" ")) {
      const split = splitFullName(firstName);
      firstName = split.firstName;
      lastName = split.lastName;
    } else if (!firstName && lastName && lastName.includes(" ")) {
      const split = splitFullName(lastName);
      firstName = split.firstName;
      lastName = split.lastName;
    }
    if (middleName) {
      firstName = firstName ? `${firstName} ${middleName}` : middleName;
    }

    // Determine email
    let email = raw.email?.trim().toLowerCase() ?? "";
    // Sometimes email is formatted like "Name <email@domain.com>"
    const angleMatch = email.match(/<([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/);
    if (angleMatch) email = angleMatch[1].toLowerCase();

    // If email wasn't mapped or cell isn't an email, check if any unmapped cell in this row has an email
    if (!isLikelyEmail(email)) {
      const foundEmail = line.find((cell, col) => !mapping[col] && isLikelyEmail(cell));
      if (foundEmail) email = foundEmail.trim().toLowerCase();
    }

    // If name is still empty, try deriving from email
    if (!firstName && !lastName && isLikelyEmail(email)) {
      const fromEmail = nameFromEmail(email);
      firstName = fromEmail.firstName;
      lastName = fromEmail.lastName;
    }

    // Flexible fallback: if file uses completely custom headers with no matched name/email,
    // use the first non-empty text cell in the row so NO valid record is ever blocked by rigid rules.
    if (!firstName && !lastName && !isLikelyEmail(email)) {
      const firstText = line.map((c) => String(c ?? "").trim()).find((c) => c.length >= 2 && /[a-zA-Z]/.test(c));
      if (firstText) {
        const split = splitFullName(firstText);
        firstName = split.firstName;
        lastName = split.lastName;
      }
    }

    // Skip rows that are completely blank
    if (!firstName && !lastName && !isLikelyEmail(email)) {
      skippedEmpty += 1;
      return;
    }

    const warnings: string[] = [];
    let emailAuto = false;
    if (!isLikelyEmail(email)) {
      const base = slugToken(`${firstName} ${lastName}`) || `employee.${idx + 1}`;
      email = `${base}@${orgDomain}`;
      emailAuto = true;
      warnings.push("Email auto-generated (missing in file)");
    }

    if (!firstName && lastName) {
      firstName = lastName;
      lastName = "";
    }

    // Role vs Job Title disambiguation
    let title = raw.title?.trim() ?? "";
    const parsedRole = normalizeSystemRole(raw.role);
    const role = parsedRole.role;
    if (!title && parsedRole.fallbackTitle) {
      title = parsedRole.fallbackTitle;
    }
    if (title.length < 2) {
      title = "Team Member";
      warnings.push("Default title applied");
    }

    const unitId = raw.unitId?.trim() || defaultUnit;
    const rawStaffId = raw.staffId?.trim() ?? "";
    const staffIdAuto = rawStaffId.length < 1;
    const initialsCode = slugToken(`${firstName} ${lastName}`).replace(/\./g, "").slice(0, 4).toUpperCase() || "EMP";
    const staffId = staffIdAuto ? `IMP-${String(idx + 1).padStart(3, "0")}-${initialsCode}` : rawStaffId;

    const hiredOn = raw.hiredOn ? parseExcelDate(raw.hiredOn) : undefined;
    const dateOfBirth = raw.dateOfBirth ? parseExcelDate(raw.dateOfBirth) : undefined;
    const ghanaCardNumber = raw.ghanaCardNumber ? raw.ghanaCardNumber.trim().toUpperCase().replace(/\s+/g, "") : undefined;
    const status = normalizeStatus(raw.status);
    const rawSex = raw.sex?.trim().toLowerCase() ?? "";
    const sex: "male" | "female" | undefined =
      rawSex === "m" || rawSex === "male" || rawSex === "man" || rawSex === "boy" || rawSex === "gentleman" || rawSex === "mr"
        ? "male"
        : rawSex === "f" || rawSex === "female" || rawSex === "woman" || rawSex === "girl" || rawSex === "lady" || rawSex === "ms" || rawSex === "mrs" || rawSex === "miss"
          ? "female"
          : undefined;
    const phone = raw.phone?.trim() || undefined;
    const supervisorName = raw.supervisor?.trim() || undefined;
    const skills = raw.skills
      ? raw.skills
          .split(/[;,|]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    drafts.push({
      staffId,
      staffIdAuto,
      ghanaCardNumber,
      dateOfBirth,
      firstName,
      lastName,
      sex,
      email,
      emailAuto,
      title,
      unitId,
      role,
      phone,
      hiredOn,
      status,
      supervisorName,
      skills,
      ...(Object.keys(customFields).length > 0 ? { customFields } : {}),
      sourceRow: baseRowOffset + idx,
      warnings: warnings.length ? warnings : undefined,
    });
  });

  return { drafts, skippedEmpty };
}

export function rowsToPeople(rows: string[][], options?: BuildDraftsOptions): ImportDraft[] {
  if (!rows.length) throw new Error("The file has no employee rows.");
  const detected = detectHeaderAndColumns(rows);
  const { drafts } = buildDraftsFromTable(detected.dataRows, detected.mapping, {
    ...options,
    headerRowIndex: detected.headerRowIndex,
    headers: detected.headers,
  });
  if (!drafts.length) {
    throw new Error("No employee records could be read from this file. Check that it has names or email addresses.");
  }
  return drafts;
}

// ---------------------------------------------------------------------------
// Smart Duplicate Comparison (shared by UI preview & server import action)
// ---------------------------------------------------------------------------

function normText(value?: string | null): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normPhoneDigits(value?: string | null): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length < 7) return "";
  return digits.length > 9 ? digits.slice(-9) : digits;
}

function normUnitLabel(value?: string | null): string {
  return normText(value).replace(/\b(department|dept|branch|unit|team|division|office|section)\b/g, "").replace(/\s+/g, " ").trim();
}

function areNamesSamePerson(aFirst: string, aLast: string, bFirst: string, bLast: string): boolean {
  const af = normText(aFirst);
  const al = normText(aLast);
  const bf = normText(bFirst);
  const bl = normText(bLast);
  const aFull = `${af} ${al}`.trim();
  const bFull = `${bf} ${bl}`.trim();
  if (!aFull || !bFull) return false;
  if (aFull === bFull) return true;
  // Reversed order ("Mensah Kwame" vs "Kwame Mensah")
  if (af && al && bf && bl && `${al} ${af}` === bFull) return true;
  // Same last name and same first given name (handles middle names / initials like "Ama K. Serwaa" vs "Ama Serwaa")
  if (al && bl && al === bl) {
    const aFirstTok = af.split(" ")[0];
    const bFirstTok = bf.split(" ")[0];
    if (aFirstTok && bFirstTok && aFirstTok === bFirstTok) return true;
  }
  return false;
}

function isAutoStaffId(staffId?: string): boolean {
  if (!staffId) return true;
  return /^IMP-\d+-/i.test(staffId.trim());
}

function isPlaceholderEmail(email?: string): boolean {
  if (!email) return true;
  return email.toLowerCase().endsWith(".local");
}

function isGenericSharedEmail(email?: string): boolean {
  if (!email || !email.includes("@")) return false;
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  return GENERIC_EMAIL_LOCALS.has(local);
}

/**
 * Compares an incoming employee record against existing directory people to decide
 * whether it represents the SAME person (skip) or a DIFFERENT person (add).
 */
export function compareEmployeeAgainstDirectory(
  incoming: {
    staffId?: string;
    staffIdAuto?: boolean;
    firstName: string;
    lastName: string;
    email: string;
    emailAuto?: boolean;
    title?: string;
    unitId?: string;
    phone?: string;
  },
  existingPeople: Person[],
  units: OrgUnit[] = [],
): DuplicateCheckResult {
  const unitNameById = new Map(units.map((u) => [u.id, u.name]));
  const inEmail = incoming.email.trim().toLowerCase();
  const inEmailIsReal = Boolean(inEmail && !incoming.emailAuto && !isPlaceholderEmail(inEmail));
  const inStaffId = incoming.staffId?.trim().toLowerCase() ?? "";
  const inStaffIdIsReal = Boolean(inStaffId && !incoming.staffIdAuto && !isAutoStaffId(inStaffId));
  const inPhone = normPhoneDigits(incoming.phone);
  const inTitle = normText(incoming.title);
  const inUnitRaw = unitNameById.get(incoming.unitId ?? "") ?? incoming.unitId ?? "";
  const inUnit = normUnitLabel(inUnitRaw);

  let staffIdConflict = false;
  let emailConflict = false;

  // Compare against active/non-separated people first, then separated only for exact email match
  const activeExisting = existingPeople.filter((p) => p.status !== "separated");

  for (const existing of activeExisting) {
    const exEmail = existing.email.trim().toLowerCase();
    const exEmailIsReal = Boolean(exEmail && !isPlaceholderEmail(exEmail));
    const exStaffId = existing.staffId.trim().toLowerCase();
    const exStaffIdIsReal = Boolean(exStaffId && !isAutoStaffId(exStaffId));
    const exPhone = normPhoneDigits(existing.phone);
    const exTitle = normText(existing.title);
    const exUnit = normUnitLabel(unitNameById.get(existing.unitId) ?? existing.unitId);

    const sameName = areNamesSamePerson(incoming.firstName, incoming.lastName, existing.firstName, existing.lastName);
    const sameEmail = Boolean(inEmail && exEmail && inEmail === exEmail);
    const sameStaffId = Boolean(inStaffId && exStaffId && inStaffId === exStaffId);
    const samePhone = Boolean(inPhone && exPhone && inPhone === exPhone);
    const sameTitle = Boolean(inTitle && exTitle && inTitle !== "team member" && inTitle === exTitle);
    const sameUnit = Boolean(inUnit && exUnit && (inUnit === exUnit || inUnit.includes(exUnit) || exUnit.includes(inUnit)));

    // 1. Real personal email matches
    if (sameEmail && inEmailIsReal && exEmailIsReal) {
      if (sameName || sameStaffId || samePhone) {
        return { matched: true, person: existing, reason: `Same email & details as ${existing.firstName} ${existing.lastName}` };
      }
      // If it's a generic shared inbox (e.g. info@company.com) and clearly a different name, don't wrongly skip them!
      if (isGenericSharedEmail(inEmail)) {
        emailConflict = true;
        continue;
      }
      // Non-generic personal work email already belongs to an existing employee
      return { matched: true, person: existing, reason: `Same work email (${exEmail}) as ${existing.firstName} ${existing.lastName}` };
    }

    // 2. Real Staff ID matches -> check if it's the SAME person or a different person reusing a row/badge number
    if (sameStaffId && inStaffIdIsReal && exStaffIdIsReal) {
      if (sameName || sameEmail || samePhone) {
        return { matched: true, person: existing, reason: `Same staff ID (${existing.staffId}) & name` };
      }
      // Different name and different email -> NOT the same person! Mark conflict so import assigns a unique ID.
      staffIdConflict = true;
      continue;
    }

    // 3. Same name + same phone number
    if (sameName && samePhone) {
      return { matched: true, person: existing, reason: `Same name & phone as ${existing.firstName} ${existing.lastName}` };
    }

    // 4. Same name comparison across other attributes
    if (sameName) {
      // If both have explicit, DIFFERENT real emails AND explicit, DIFFERENT real staff IDs -> definitely two different people with the same name!
      const conflictingRealEmails = inEmailIsReal && exEmailIsReal && inEmail !== exEmail;
      const conflictingRealStaffIds = inStaffIdIsReal && exStaffIdIsReal && inStaffId !== exStaffId;

      if (conflictingRealEmails && conflictingRealStaffIds) {
        continue;
      }

      // Same name + same title + same unit (and not contradicting both email & ID) -> same person!
      if (sameTitle && sameUnit && !conflictingRealEmails) {
        return { matched: true, person: existing, reason: `Same name, title & department as ${existing.firstName} ${existing.lastName}` };
      }

      // If the incoming file lacked a real email (auto-generated) and name + (title or unit or same auto-email) matches -> same person!
      if (!inEmailIsReal && (sameTitle || sameUnit || sameEmail)) {
        return { matched: true, person: existing, reason: `Same name & role/unit as ${existing.firstName} ${existing.lastName}` };
      }

      // If both have identical placeholder email (meaning same name in same org without real emails) -> same person if unit or title isn't clearly different
      if (sameEmail && (!inTitle || inTitle === "team member" || sameTitle) && (!inUnit || sameUnit)) {
        return { matched: true, person: existing, reason: `Same name as ${existing.firstName} ${existing.lastName}` };
      }
    }

    // Track passive conflicts so new people never collide on staffId or auto-email
    if (sameStaffId) staffIdConflict = true;
    if (sameEmail) emailConflict = true;
  }

  return { matched: false, staffIdConflict, emailConflict };
}

// ---------------------------------------------------------------------------
// File Format Decoders (ZIP/XLSX/ODS/DOCX, CSV/TSV, JSON, HTML/XML)
// ---------------------------------------------------------------------------

async function unzip(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 22 - 65536); index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw new Error("That file could not be unpacked. Save it as .xlsx, .csv, or .docx.");
  const count = view.getUint16(eocd + 10, true);
  let cursor = view.getUint32(eocd + 16, true);
  const files = new Map<string, string>();
  const decoder = new TextDecoder();
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true);
    const size = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const local = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith("/") || local + 30 > bytes.length) continue;
    const localName = view.getUint16(local + 26, true);
    const localExtra = view.getUint16(local + 28, true);
    const start = local + 30 + localName + localExtra;
    const compressed = bytes.subarray(start, start + size);
    let raw: Uint8Array;
    if (method === 0) {
      raw = compressed;
    } else if (method === 8) {
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      raw = new Uint8Array(await new Response(stream).arrayBuffer());
    } else {
      continue;
    }
    files.set(name, decoder.decode(raw));
  }
  return files;
}

function sharedStrings(xml: string): string[] {
  if (!xml) return [];
  return xml.split(/<si[\s>]/).slice(1).map((item) => {
    const body = item.split("</si>")[0] ?? "";
    return [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1] ?? "")).join("");
  });
}

function columnIndex(ref: string): number {
  const letters = ref.replace(/\d/g, "");
  let value = 0;
  for (const char of letters) value = value * 26 + (char.charCodeAt(0) - 64);
  return Math.max(0, value - 1);
}

export function sheetXmlToRows(xml: string, strings: string[]): string[][] {
  const rows: string[][] = [];
  for (const row of xml.split(/<(?:[a-z0-9]+:)?row[\s>]/i).slice(1)) {
    const rowBody = row.split(/<\/(?:[a-z0-9]+:)?row>/i)[0] ?? row;
    const cells: string[] = [];
    // Properly handle BOTH self-closing empty cells (<c r="B2" s="1"/>) AND full cells (<c r="C2">...</c>)
    for (const match of rowBody.matchAll(/<(?:[a-z0-9]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[a-z0-9]+:)?c>)/gi)) {
      const attrs = match[1] ?? "";
      const body = match[2] ?? "";
      const ref = attrs.match(/\br="([A-Z]+)\d+"/)?.[1];
      const type = attrs.match(/\bt="([^"]+)"/)?.[1];
      const index = ref ? columnIndex(ref) : cells.length;
      if (!body) {
        cells[index] = "";
        continue;
      }
      let value = "";
      if (type === "inlineStr") {
        value = [...body.matchAll(/<(?:[a-z0-9]+:)?t[^>]*>([\s\S]*?)<\/(?:[a-z0-9]+:)?t>/gi)].map((m) => decodeXml(m[1] ?? "")).join("");
      } else if (type === "str") {
        value = decodeXml(body.match(/<(?:[a-z0-9]+:)?v>([\s\S]*?)<\/(?:[a-z0-9]+:)?v>/i)?.[1] ?? "");
      } else if (type === "b") {
        const raw = body.match(/<(?:[a-z0-9]+:)?v>([\s\S]*?)<\/(?:[a-z0-9]+:)?v>/i)?.[1] ?? "";
        value = raw === "1" ? "TRUE" : "FALSE";
      } else {
        const raw = body.match(/<(?:[a-z0-9]+:)?v>([\s\S]*?)<\/(?:[a-z0-9]+:)?v>/i)?.[1] ?? "";
        value = type === "s" ? strings[Number(raw)] ?? "" : decodeXml(raw);
      }
      cells[index] = value.trim();
    }
    if (cells.some((c) => Boolean(c))) {
      rows.push(Array.from(cells, (cell) => cell ?? ""));
    }
  }
  return rows;
}

function extractWorkbookSheets(files: Map<string, string>): Record<string, string[][]> {
  const strings = sharedStrings([...files.entries()].find(([path]) => path.endsWith("sharedStrings.xml"))?.[1] ?? "");
  const sheets: Record<string, string[][]> = {};

  // Try to read real sheet names from xl/workbook.xml + xl/_rels/workbook.xml.rels
  const wbXml = files.get("xl/workbook.xml") ?? "";
  const relsXml = files.get("xl/_rels/workbook.xml.rels") ?? "";
  const relTargetById = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*\bId="([^"]+)"[^>]*\bTarget="([^"]+)"/g)) {
    relTargetById.set(m[1], m[2]);
  }
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*\bTarget="([^"]+)"[^>]*\bId="([^"]+)"/g)) {
    if (!relTargetById.has(m[2])) relTargetById.set(m[2], m[1]);
  }

  for (const m of wbXml.matchAll(/<sheet\b([^>]+)\/?>/g)) {
    const attrs = m[1] ?? "";
    const name = decodeXml(attrs.match(/\bname="([^"]+)"/)?.[1] ?? "");
    const rId = attrs.match(/\br:id="([^"]+)"/)?.[1] ?? "";
    const target = relTargetById.get(rId);
    if (!name || !target) continue;
    const normalizedPath = target.startsWith("/") ? target.slice(1) : target.startsWith("xl/") ? target : `xl/${target}`;
    const xml = files.get(normalizedPath);
    if (!xml) continue;
    const rows = sheetXmlToRows(xml, strings);
    if (rows.length) sheets[name] = rows;
  }

  // Fallback: scan all xl/worksheets/sheet*.xml if workbook.xml didn't map cleanly
  if (Object.keys(sheets).length === 0) {
    const sheetPaths = [...files.keys()]
      .filter((path) => /xl\/worksheets\/sheet\d+\.xml$/i.test(path))
      .sort((a, b) => {
        const na = Number(a.match(/sheet(\d+)\.xml$/i)?.[1] ?? 0);
        const nb = Number(b.match(/sheet(\d+)\.xml$/i)?.[1] ?? 0);
        return na - nb;
      });
    sheetPaths.forEach((path, idx) => {
      const xml = files.get(path);
      if (!xml) return;
      const rows = sheetXmlToRows(xml, strings);
      if (rows.length) sheets[`Sheet ${idx + 1}`] = rows;
    });
  }

  return sheets;
}

function extractOdsSheets(contentXml: string): Record<string, string[][]> {
  const sheets: Record<string, string[][]> = {};
  const tables = contentXml.split(/<table:table\b/).slice(1);
  tables.forEach((tbl, idx) => {
    const nameMatch = tbl.match(/^[^>]*table:name="([^"]+)"/);
    const name = nameMatch ? decodeXml(nameMatch[1]) : `Sheet ${idx + 1}`;
    const body = tbl.split("</table:table>")[0] ?? tbl;
    const rows: string[][] = [];
    for (const rowChunk of body.split(/<table:table-row\b/).slice(1)) {
      const rowBody = rowChunk.split("</table:table-row>")[0] ?? rowChunk;
      const cells: string[] = [];
      for (const cellMatch of rowBody.matchAll(/<table:table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-cell>)/g)) {
        const attrs = cellMatch[1] ?? "";
        const cellBody = cellMatch[2] ?? "";
        const repeat = Math.min(30, Number(attrs.match(/table:number-columns-repeated="(\d+)"/)?.[1] ?? 1));
        const text = [...cellBody.matchAll(/<text:p[^>]*>([\s\S]*?)<\/text:p>/g)]
          .map((m) => decodeXml(m[1].replace(/<[^>]+>/g, "")))
          .join(" ")
          .trim();
        for (let r = 0; r < repeat; r += 1) {
          if (text || cells.length < 40) cells.push(text);
        }
      }
      if (cells.some(Boolean)) rows.push(cells);
    }
    if (rows.length) sheets[name] = rows;
  });
  return sheets;
}

function htmlTables(text: string): string[][][] {
  const tables = [...text.matchAll(/<table[\s\S]*?<\/table>/gi)].map((match) => match[0]);
  return tables
    .map((table) =>
      [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)]
        .map((row) =>
          [...row[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) =>
            decodeXml(cell[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim(),
          ),
        )
        .filter((r) => r.some(Boolean)),
    )
    .filter((t) => t.length > 0);
}

function docxTables(xml: string): string[][][] {
  return xml
    .split(/<w:tbl[\s>]/)
    .slice(1)
    .map((table) => {
      const tblBody = table.split("</w:tbl>")[0] ?? table;
      return tblBody
        .split(/<w:tr[\s>]/)
        .slice(1)
        .map((row) => {
          const trBody = row.split("</w:tr>")[0] ?? row;
          return trBody
            .split(/<w:tc[\s>]/)
            .slice(1)
            .map((cell) => {
              const body = cell.split("</w:tc>")[0] ?? cell;
              return [...body.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((match) => decodeXml(match[1] ?? "")).join("").trim();
            });
        })
        .filter((r) => r.some(Boolean));
    })
    .filter((t) => t.length > 0);
}

function docxParagraphLines(xml: string): string[] {
  return xml
    .split(/<w:p[\s>]/)
    .slice(1)
    .map((p) => {
      const body = p.split("</w:p>")[0] ?? p;
      return [...body.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => decodeXml(m[1] ?? "")).join("").trim();
    })
    .filter(Boolean);
}

function jsonToRows(text: string): string[][] {
  const parsed = JSON.parse(text);
  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === "object") {
    const record = parsed as Record<string, unknown>;
    const arrayKey = Object.keys(record).find((k) => Array.isArray(record[k]));
    if (arrayKey && Array.isArray(record[arrayKey])) {
      list = record[arrayKey] as unknown[];
    }
  }
  const objects = list.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item));
  if (!objects.length) {
    if (list.every((item) => Array.isArray(item))) {
      return (list as unknown[][]).map((row) => row.map((v) => (v == null ? "" : String(v).trim())));
    }
    throw new Error("That JSON file does not contain a list of employee records.");
  }
  const keySet = new Set<string>();
  for (const obj of objects) {
    for (const k of Object.keys(obj)) keySet.add(k);
  }
  const headers = [...keySet];
  const rows = objects.map((obj) =>
    headers.map((k) => {
      const val = obj[k];
      if (val == null) return "";
      if (Array.isArray(val)) return val.map((v) => String(v)).join("; ");
      if (typeof val === "object") return JSON.stringify(val);
      return String(val).trim();
    }),
  );
  return [headers, ...rows];
}

function scoreTableForEmployees(rows: string[][]): number {
  if (!rows.length) return -1;
  try {
    const detected = detectHeaderAndColumns(rows);
    const mappedCount = detected.mapping.filter(Boolean).length;
    const hasIdentity = detected.mapping.includes("email") || detected.mapping.includes("fullName") || detected.mapping.includes("firstName");
    return (hasIdentity ? 20 : 0) + mappedCount * 5 + Math.min(20, detected.dataRows.length);
  } catch {
    return -1;
  }
}

function pickBestSheet(sheets: Record<string, string[][]>): string {
  const names = Object.keys(sheets);
  if (names.length === 1) return names[0];
  let bestName = names[0];
  let bestScore = -1;
  for (const name of names) {
    const score = scoreTableForEmployees(sheets[name]);
    if (score > bestScore) {
      bestScore = score;
      bestName = name;
    }
  }
  return bestName;
}

export function buildParsedSheet(
  allSheets: Record<string, string[][]>,
  activeSheet: string,
  detectedFormat: string,
): ParsedEmployeeSheet {
  const rows = allSheets[activeSheet] ?? [];
  const detected = detectHeaderAndColumns(rows);
  return {
    sheetNames: Object.keys(allSheets),
    activeSheet,
    allSheets,
    headerRowIndex: detected.headerRowIndex,
    hasHeader: detected.hasHeader,
    headers: detected.headers,
    dataRows: detected.dataRows,
    mapping: detected.mapping,
    detectedFormat,
  };
}

export async function parseEmployeeFileRaw(file: File): Promise<ParsedEmployeeSheet> {
  const name = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();
  const head = new Uint8Array(buffer.slice(0, 8));
  const isZip = head[0] === 0x50 && head[1] === 0x4b;

  // Legacy binary .xls (OLE2 compound file: D0 CF 11 E0)
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) {
    throw new Error("Legacy binary .xls files cannot be read directly in the browser. Open it in Excel and Save As .xlsx or .csv.");
  }

  // ZIP-based office files (.xlsx, .xlsm, .docx, .ods, or misnamed zip spreadsheets)
  if (isZip || name.endsWith(".xlsx") || name.endsWith(".xlsm") || name.endsWith(".docx") || name.endsWith(".ods")) {
    const files = await unzip(buffer);
    if (files.has("word/document.xml") || name.endsWith(".docx")) {
      const docXml = [...files.entries()].find(([path]) => path.endsWith("word/document.xml"))?.[1];
      if (!docXml) throw new Error("That Word file has no readable document body.");
      const tables = docxTables(docXml);
      if (tables.length > 0) {
        const allSheets: Record<string, string[][]> = {};
        tables.forEach((tbl, i) => {
          allSheets[`Table ${i + 1}`] = tbl;
        });
        return buildParsedSheet(allSheets, pickBestSheet(allSheets), "Word (.docx)");
      }
      // Fallback: delimited lines inside Word paragraphs
      const lines = docxParagraphLines(docXml);
      if (lines.length >= 2) {
        const parsed = parseDelimited(lines.join("\n"));
        if (parsed.length && parsed[0].length >= 2) {
          return buildParsedSheet({ Document: parsed }, "Document", "Word (.docx)");
        }
      }
      throw new Error("Put the employee list in a Word table (or comma/tab-separated lines) inside the .docx file.");
    }

    if (files.has("content.xml") || name.endsWith(".ods")) {
      const contentXml = files.get("content.xml") ?? "";
      const sheets = extractOdsSheets(contentXml);
      if (!Object.keys(sheets).length) throw new Error("That OpenDocument spreadsheet has no readable rows.");
      return buildParsedSheet(sheets, pickBestSheet(sheets), "Spreadsheet (.ods)");
    }

    const sheets = extractWorkbookSheets(files);
    if (!Object.keys(sheets).length) throw new Error("The Excel workbook has no readable worksheet rows.");
    return buildParsedSheet(sheets, pickBestSheet(sheets), "Excel (.xlsx)");
  }

  const text = new TextDecoder().decode(buffer);
  const trimmed = text.trim();
  if (!trimmed) throw new Error("That file is empty.");

  // JSON
  if (name.endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const rows = jsonToRows(trimmed);
      return buildParsedSheet({ JSON: rows }, "JSON", "JSON (.json)");
    } catch (err) {
      if (name.endsWith(".json")) {
        throw new Error(err instanceof Error ? err.message : "Could not parse that JSON file.");
      }
    }
  }

  // HTML / SpreadsheetML XML
  if (name.endsWith(".html") || name.endsWith(".htm") || name.endsWith(".xml") || /<table[\s>]/i.test(trimmed) || /<Row[\s>]/i.test(trimmed)) {
    if (/<table[\s>]/i.test(trimmed)) {
      const tables = htmlTables(trimmed);
      if (tables.length) {
        const allSheets: Record<string, string[][]> = {};
        tables.forEach((tbl, i) => {
          allSheets[`Table ${i + 1}`] = tbl;
        });
        return buildParsedSheet(allSheets, pickBestSheet(allSheets), "HTML Table");
      }
    }
    if (/<row[\s>]/i.test(trimmed)) {
      const rows = [...trimmed.matchAll(/<row[\s\S]*?<\/row>/gi)]
        .map((row) =>
          [...row[0].matchAll(/<data[^>]*>([\s\S]*?)<\/data>/gi)].map((cell) => decodeXml(cell[1].replace(/<[^>]+>/g, "")).trim()),
        )
        .filter((r) => r.some(Boolean));
      if (rows.length) {
        return buildParsedSheet({ XML: rows }, "XML", "Excel XML");
      }
    }
  }

  // CSV / TSV / Semicolon / Pipe-delimited text
  const rows = parseDelimited(trimmed);
  if (!rows.length) {
    throw new Error("Could not find any employee rows. Use CSV, TSV, Excel (.xlsx), OpenDocument (.ods), JSON, or Word (.docx).");
  }
  const format = name.endsWith(".tsv") ? "TSV" : name.endsWith(".txt") ? "Text" : "CSV";
  return buildParsedSheet({ Sheet1: rows }, "Sheet1", format);
}

export async function readEmployeeFile(file: File, options?: BuildDraftsOptions): Promise<ImportDraft[]> {
  const parsed = await parseEmployeeFileRaw(file);
  const { drafts } = buildDraftsFromTable(parsed.dataRows, parsed.mapping, {
    ...options,
    headerRowIndex: parsed.headerRowIndex,
  });
  if (!drafts.length) {
    throw new Error("No employee rows were found in that file.");
  }
  return drafts;
}

export function employeeTemplate() {
  return "staffId,firstName,lastName,sex,email,title,unit,role,phone,hiredOn\nMB-2001,Ama,Serwaa,female,ama.serwaa@meridian.bank,Teller,Airport City Branch,employee,+233240001122,2026-01-15\nMB-2002,Kwame,Mensah,male,kwame.mensah@meridian.bank,Relationship Officer,Airport City Branch,employee,+233240001123,2026-01-15\n";
}
