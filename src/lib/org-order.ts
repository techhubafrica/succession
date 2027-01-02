import type { OrgUnit, Person, PlatformMember, PlatformUnit, Role } from "./types";

/**
 * Executive seniority rank so the CEO always appears FIRST in every
 * organizational structure tree, list, unit hierarchy, and collaborator roster.
 */
export function executiveRankForTitle(title?: string | null, role?: Role | string): number {
  const t = (title ?? "").trim().toLowerCase();

  // Rank 0: Chief Executive Officer / Group CEO / Managing Director (top executive)
  if (
    /\b(group\s+)?c\.?e\.?o\.?\b/.test(t) ||
    /\bchief\s+executive(\s+officer)?\b/.test(t) ||
    /\bmanaging\s+director\b/.test(t) ||
    /\bgroup\s+managing\s+director\b/.test(t)
  ) {
    if (/\bdeputy|assistant|advisor|pa\b|secretary/.test(t)) return 1;
    return 0;
  }

  // Rank 1: Board Chair / Deputy CEO / President
  if (
    /\b(board\s+)?chair(man|person)?\b/.test(t) ||
    /\bpresident\b/.test(t) ||
    /\bdeputy\s+(ceo|chief\s+executive|managing\s+director)\b/.test(t) ||
    /\bgovernor\b/.test(t)
  ) {
    return 1;
  }

  // Rank 2: C-Suite Executives (CFO, COO, CTO, CTIO, CBO, CSSO, CIO, CHRO, Chief ... Officer)
  if (
    /\bchief\s+[a-z&\s]+officer\b/.test(t) ||
    /\b(cfo|coo|cto|ctio|cbo|csso|cio|chro|cmo|cro|cco|ciso)\b/.test(t) ||
    /\bexecutive\s+director\b/.test(t)
  ) {
    return 2;
  }

  // Rank 3: Directors, General Managers, Heads of Department/Division, VPs
  if (
    /\b(director|general\s+manager|vice\s+president|vp|head[\s,]|department\s+head|company\s+secretary|board\s+secretary)\b/.test(t) ||
    role === "institution_admin" ||
    role === "regional_director"
  ) {
    return 3;
  }

  // Rank 4: Managers, HR, Branch Managers
  if (/\bmanager\b/.test(t) || role === "branch_manager" || role === "hr") {
    return 4;
  }

  // Rank 5: Supervisors, Team Leads, Senior Officers
  if (/\b(supervisor|team\s+lead|lead|senior|principal)\b/.test(t) || role === "supervisor") {
    return 5;
  }

  return 6;
}

export function unitExecutiveRank(
  unit: { name: string; kind: string; parentId: string | null; headId?: string; lead?: string },
  peopleById?: Map<string, Person>,
): number {
  const name = unit.name.toLowerCase();
  const head = unit.headId && peopleById ? peopleById.get(unit.headId) : undefined;
  const headRank = head ? executiveRankForTitle(head.title, head.role) : 9;

  // Root / CEO Office / Executive Office always comes FIRST
  if (
    /\b(office\s+of\s+the\s+c\.?e\.?o|c\.?e\.?o\.?\s*office|chief\s+executive)\b/.test(name) ||
    headRank === 0
  ) {
    return 0;
  }
  if (!unit.parentId || unit.kind === "organisation") return 0.5;
  if (/\b(board|governance|executive\s+(management|leadership|committee)|head\s*office|headquarters)\b/.test(name)) {
    return 1;
  }
  if (headRank <= 2) return 2;
  if (headRank === 3) return 3;
  if (unit.kind === "country") return 3.2;
  if (unit.kind === "region") return 3.4;
  if (unit.kind === "division" || unit.kind === "department") return 4;
  if (unit.kind === "branch" || unit.kind === "office") return 4.5;
  if (unit.kind === "team" || unit.kind === "unit") return 5;
  return 6;
}

export function sortPeopleExecutiveFirst<T extends { firstName: string; lastName: string; title: string; role?: Role }>(
  people: T[],
): T[] {
  return [...people].sort((a, b) => {
    const ra = executiveRankForTitle(a.title, a.role);
    const rb = executiveRankForTitle(b.title, b.role);
    if (ra !== rb) return ra - rb;
    const na = `${a.firstName} ${a.lastName}`.trim();
    const nb = `${b.firstName} ${b.lastName}`.trim();
    return na.localeCompare(nb);
  });
}

export function sortUnitsExecutiveFirst(units: OrgUnit[], people: Person[]): OrgUnit[] {
  const peopleById = new Map(people.map((p) => [p.id, p]));
  return [...units].sort((a, b) => {
    const ra = unitExecutiveRank(a, peopleById);
    const rb = unitExecutiveRank(b, peopleById);
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });
}

export function sortPlatformUnitsExecutiveFirst(units: PlatformUnit[], members: PlatformMember[] = []): PlatformUnit[] {
  const memberRankByUnit = new Map<string, number>();
  for (const m of members) {
    const rank = executiveRankForTitle(m.title);
    const prev = memberRankByUnit.get(m.unitId);
    if (prev === undefined || rank < prev) memberRankByUnit.set(m.unitId, rank);
  }
  return [...units].sort((a, b) => {
    const ra = Math.min(unitExecutiveRank(a), memberRankByUnit.get(a.id) ?? 9);
    const rb = Math.min(unitExecutiveRank(b), memberRankByUnit.get(b.id) ?? 9);
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });
}

export function sortPlatformMembersExecutiveFirst(members: PlatformMember[]): PlatformMember[] {
  return [...members].sort((a, b) => {
    const ra = executiveRankForTitle(a.title);
    const rb = executiveRankForTitle(b.title);
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });
}

export function findCeoPerson(people: Person[]): Person | undefined {
  const active = people.filter((p) => p.status !== "separated");
  return active.find((p) => executiveRankForTitle(p.title, p.role) === 0);
}
