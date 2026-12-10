export type ImportDraft = {
  staffId: string;
  firstName: string;
  lastName: string;
  email: string;
  title: string;
  unitId: string;
  role?: string;
};

const HEADER: Record<string, keyof ImportDraft> = {
  staffid: "staffId",
  staff: "staffId",
  employeeid: "staffId",
  employeenumber: "staffId",
  id: "staffId",
  firstname: "firstName",
  first: "firstName",
  givenname: "firstName",
  given: "firstName",
  lastname: "lastName",
  last: "lastName",
  surname: "lastName",
  familyname: "lastName",
  email: "email",
  emailaddress: "email",
  mail: "email",
  title: "title",
  jobtitle: "title",
  position: "title",
  job: "title",
  designation: "title",
  unitid: "unitId",
  unit: "unitId",
  unitname: "unitId",
  branch: "unitId",
  department: "unitId",
  team: "unitId",
  office: "unitId",
  role: "role",
  systemrole: "role",
};

const SYSTEM_ROLES = new Set(["employee", "supervisor", "branch_manager", "hr", "branch manager"]);

function keyOf(header: string) {
  return HEADER[header.toLowerCase().replace(/[^a-z]/g, "")] ?? null;
}

function decodeXml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function parseDelimited(text: string): string[][] {
  const sample = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = sample.includes("\t") ? "\t" : sample.includes(";") && !sample.includes(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (char === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  if (cell.length || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((line) => line.some((value) => value));
}

export function rowsToPeople(rows: string[][]): ImportDraft[] {
  if (rows.length < 2) throw new Error("The file needs a header row and at least one employee.");
  const headers = rows[0].map((cell) => keyOf(cell));
  if (!headers.includes("email") || (!headers.includes("firstName") && !headers.includes("lastName"))) {
    throw new Error("Use columns for email and name, plus title and unit. Download the template if you want the exact header.");
  }
  const people: ImportDraft[] = [];
  rows.slice(1).forEach((line, index) => {
    const draft: Partial<ImportDraft> = {};
    headers.forEach((key, column) => {
      if (key && line[column]) draft[key] = line[column];
    });
    const email = draft.email?.trim().toLowerCase() ?? "";
    if (!email.includes("@")) throw new Error(`Row ${index + 2} needs a work email.`);
    let firstName = draft.firstName?.trim() ?? "";
    let lastName = draft.lastName?.trim() ?? "";
    if (!firstName && lastName.includes(" ")) {
      const parts = lastName.split(/\s+/);
      firstName = parts[0];
      lastName = parts.slice(1).join(" ");
    }
    if (!lastName && firstName.includes(" ")) {
      const parts = firstName.split(/\s+/);
      firstName = parts[0];
      lastName = parts.slice(1).join(" ");
    }
    let title = draft.title?.trim() ?? "";
    let role = draft.role?.trim().toLowerCase().replace(/\s+/g, "_");
    if (role === "branch_manager") role = "branch_manager";
    if (role && !SYSTEM_ROLES.has(role) && !title) {
      title = draft.role?.trim() ?? "";
      role = undefined;
    }
    if (role === "branch manager") role = "branch_manager";
    if (!firstName || !lastName) throw new Error(`Row ${index + 2} needs a first and last name.`);
    if (title.length < 2) throw new Error(`Row ${index + 2} needs a job title.`);
    const unitId = draft.unitId?.trim();
    if (!unitId) throw new Error(`Row ${index + 2} needs a unit, branch, or department.`);
    const staffId = draft.staffId?.trim() || `IMP-${index + 1}-${email.slice(0, 4).toUpperCase()}`;
    people.push({
      staffId,
      firstName,
      lastName,
      email,
      title,
      unitId,
      role: role && SYSTEM_ROLES.has(role) ? (role === "branch manager" ? "branch_manager" : role) : undefined,
    });
  });
  if (!people.length) throw new Error("No employee rows were found.");
  return people;
}

async function unzip(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 22 - 65536); index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw new Error("That workbook could not be opened. Save it as .xlsx or .csv.");
  const count = view.getUint16(eocd + 10, true);
  let cursor = view.getUint32(eocd + 16, true);
  const files = new Map<string, string>();
  const decoder = new TextDecoder();
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true);
    const size = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const local = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith("/")) continue;
    const localName = view.getUint16(local + 26, true);
    const localExtra = view.getUint16(local + 28, true);
    const start = local + 30 + localName + localExtra;
    const compressed = bytes.subarray(start, start + size);
    let raw: Uint8Array;
    if (method === 0) raw = compressed;
    else if (method === 8) {
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      raw = new Uint8Array(await new Response(stream).arrayBuffer());
    } else continue;
    files.set(name, decoder.decode(raw));
  }
  return files;
}

function sharedStrings(xml: string) {
  return xml.split(/<si[\s>]/).slice(1).map((item) => {
    const body = item.split("</si>")[0] ?? "";
    return [...body.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((match) => decodeXml(match[1] ?? "")).join("");
  });
}

function columnIndex(ref: string) {
  const letters = ref.replace(/\d/g, "");
  let value = 0;
  for (const char of letters) value = value * 26 + (char.charCodeAt(0) - 64);
  return value - 1;
}

function sheetToRows(xml: string, strings: string[]) {
  const rows: string[][] = [];
  for (const row of xml.split(/<row[\s>]/).slice(1)) {
    const cells: string[] = [];
    for (const match of row.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = match[1] ?? "";
      const body = match[2] ?? "";
      const ref = attrs.match(/\br="([A-Z]+)\d+"/)?.[1];
      const type = attrs.match(/\bt="([^"]+)"/)?.[1];
      const index = ref ? columnIndex(ref) : cells.length;
      let value = "";
      if (type === "inlineStr") value = decodeXml(body.match(/<t[^>]*>([^<]*)<\/t>/)?.[1] ?? "");
      else {
        const raw = body.match(/<v>([^<]*)<\/v>/)?.[1] ?? "";
        value = type === "s" ? strings[Number(raw)] ?? "" : decodeXml(raw);
      }
      cells[index] = value.trim();
    }
    if (cells.some(Boolean)) rows.push(Array.from(cells, (cell) => cell ?? ""));
  }
  return rows;
}

function htmlTables(text: string) {
  const tables = [...text.matchAll(/<table[\s\S]*?<\/table>/gi)].map((match) => match[0]);
  return tables.map((table) =>
    [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((row) =>
      [...row[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) =>
        decodeXml(cell[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim(),
      ),
    ),
  );
}

function docxTables(xml: string) {
  return xml.split(/<w:tbl[\s>]/).slice(1).map((table) =>
    table.split(/<w:tr[\s>]/).slice(1).map((row) =>
      row.split(/<w:tc[\s>]/).slice(1).map((cell) => {
        const body = cell.split("</w:tc>")[0] ?? cell;
        return [...body.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((match) => decodeXml(match[1] ?? "")).join("").trim();
      }),
    ),
  );
}

function firstUseful(tables: string[][][]) {
  for (const table of tables) {
    if (table.length < 2) continue;
    const headers = table[0].map((cell) => keyOf(cell));
    if (headers.includes("email")) return table;
  }
  throw new Error("No employee table was found. Put a header row in the first sheet or the first Word table.");
}

export async function readEmployeeFile(file: File): Promise<ImportDraft[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls") && !name.endsWith(".xlsx")) {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const zip = head[0] === 0x50 && head[1] === 0x4b;
    if (!zip) throw new Error("Old .xls workbooks need to be saved as .xlsx or .csv.");
  }
  if (name.endsWith(".csv") || name.endsWith(".tsv") || name.endsWith(".txt")) {
    return rowsToPeople(parseDelimited(await file.text()));
  }
  if (name.endsWith(".xml") || name.endsWith(".html") || name.endsWith(".htm")) {
    const text = await file.text();
    if (/<table/i.test(text)) return rowsToPeople(firstUseful(htmlTables(text)));
    if (/<row/i.test(text)) {
      const rows = [...text.matchAll(/<row[\s\S]*?<\/row>/gi)].map((row) =>
        [...row[0].matchAll(/<data[^>]*>([\s\S]*?)<\/data>/gi)].map((cell) => decodeXml(cell[1].replace(/<[^>]+>/g, "")).trim()),
      );
      return rowsToPeople(rows);
    }
  }
  if (name.endsWith(".xlsx") || name.endsWith(".xlsm") || name.endsWith(".xls") || name.endsWith(".docx")) {
    const files = await unzip(await file.arrayBuffer());
    if (name.endsWith(".docx")) {
      const document = [...files.entries()].find(([path]) => path.endsWith("word/document.xml"))?.[1];
      if (!document) throw new Error("That Word file has no document body.");
      const tables = docxTables(document);
      if (tables.length) return rowsToPeople(firstUseful(tables));
      throw new Error("Put the employee list in a Word table with a header row.");
    }
    const strings = sharedStrings([...files.entries()].find(([path]) => path.endsWith("sharedStrings.xml"))?.[1] ?? "");
    const sheet = [...files.keys()].filter((path) => /xl\/worksheets\/sheet\d+\.xml$/.test(path)).sort()[0];
    const xml = sheet ? files.get(sheet) : undefined;
    if (!xml) throw new Error("The workbook has no worksheet.");
    return rowsToPeople(sheetToRows(xml, strings));
  }
  const text = await file.text();
  if (text.includes(",") || text.includes("\t")) return rowsToPeople(parseDelimited(text));
  throw new Error("Use CSV, TSV, Excel (.xlsx), or a Word table (.docx).");
}

export function employeeTemplate() {
  return "staffId,firstName,lastName,email,title,unit,role\nMB-2001,Ama,Serwaa,ama.serwaa@meridian.bank,Teller,Airport City Branch,employee\n";
}
