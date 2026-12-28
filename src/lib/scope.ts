import type { IndustryPack, OrgUnit, Person, Role, SessionUser, Snapshot, User } from "./types";

export function fullName(person?: Pick<Person, "firstName" | "lastName">) {
  return person ? `${person.firstName} ${person.lastName}` : "Unassigned";
}

const AREA_ROLES: Role[] = ["branch_manager", "regional_director", "supervisor"];

function expandUnits(units: Snapshot["units"], roots: Set<string>) {
  const ids = new Set(roots);
  let grew = true;
  while (grew) {
    grew = false;
    for (const unit of units) {
      if (unit.parentId && ids.has(unit.parentId) && !ids.has(unit.id) && !unit.archived) {
        ids.add(unit.id);
        grew = true;
      }
    }
  }
  return ids;
}

function ancestorOfKind(snapshot: Snapshot, unitId: string | undefined, kinds: string[]) {
  const seen = new Set<string>();
  let current = snapshot.units.find((unit) => unit.id === unitId);
  while (current && !seen.has(current.id)) {
    if (kinds.includes(current.kind)) return current.id;
    seen.add(current.id);
    current = current.parentId ? snapshot.units.find((unit) => unit.id === current?.parentId) : undefined;
  }
  return undefined;
}

/** Units a manager, regional director, or supervisor may act inside. Null means the whole institution. */
export function managedUnitIds(snapshot: Snapshot, session: SessionUser) {
  if (!AREA_ROLES.includes(session.role)) return null;
  const roots = new Set<string>();
  for (const unit of snapshot.units) {
    if (!unit.archived && unit.headId && unit.headId === session.personId) roots.add(unit.id);
  }
  const self = snapshot.people.find((person) => person.id === session.personId);
  if (self?.unitId) roots.add(self.unitId);
  if (session.role === "regional_director" && self) {
    const region = ancestorOfKind(snapshot, self.unitId, ["region", "country", "organisation"]);
    if (region) roots.add(region);
  }
  if (session.role === "branch_manager" && self) {
    const branch = ancestorOfKind(snapshot, self.unitId, ["branch"]);
    if (branch) roots.add(branch);
  }
  return expandUnits(snapshot.units, roots);
}

function reportingIds(snapshot: Snapshot, personId?: string) {
  const ids = new Set<string>();
  if (!personId) return ids;
  ids.add(personId);
  let grew = true;
  while (grew) {
    grew = false;
    for (const person of snapshot.people) {
      if (person.supervisorId && ids.has(person.supervisorId) && !ids.has(person.id)) {
        ids.add(person.id);
        grew = true;
      }
    }
  }
  return ids;
}

export function peopleInScope(snapshot: Snapshot, session: SessionUser) {
  if (session.role === "employee") return snapshot.people.filter((person) => person.id === session.personId);
  if (session.role === "super_admin") return [];
  if (session.role === "auditor" || session.role === "hr" || session.role === "institution_admin") {
    return snapshot.people;
  }
  const managed = managedUnitIds(snapshot, session);
  const reports = reportingIds(snapshot, session.personId);
  return snapshot.people.filter((person) => reports.has(person.id) || (managed ? managed.has(person.unitId) : false));
}

/** Active (non-separated) people in scope for operational dashboards, reports, assessments, training, and succession. */
export function activePeopleInScope(snapshot: Snapshot, session: SessionUser) {
  return peopleInScope(snapshot, session).filter((person) => person.status !== "separated");
}

export function directReports(snapshot: Snapshot, personId?: string) {
  if (!personId) return [];
  return snapshot.people.filter((person) => person.supervisorId === personId);
}

/** People this account is responsible for watching, excluding themselves. */
export function monitoredPeople(snapshot: Snapshot, session: SessionUser) {
  return peopleInScope(snapshot, session).filter((person) => person.id !== session.personId && person.status !== "separated");
}

export function unitChoices(snapshot: Snapshot, session: SessionUser) {
  const managed = managedUnitIds(snapshot, session);
  return snapshot.units.filter((unit) => !unit.archived && (!managed || managed.has(unit.id)));
}

/** Every working rank is part of the workforce. Choosing “employee” or “workforce” means all of them. */
export function matchesInviteAudience(person: Pick<Person, "role">, audience: "workforce" | Role) {
  if (audience === "workforce" || audience === "employee") return true;
  return person.role === audience;
}

export type MessageAudience = "team" | "regional_director" | "branch_manager" | "supervisor" | "employee";

function employeeReach(snapshot: Snapshot, session: SessionUser) {
  const me = snapshot.people.find((person) => person.id === session.personId);
  const unitIds = new Set<string>();
  if (me) {
    let current = snapshot.units.find((unit) => unit.id === me.unitId);
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      unitIds.add(current.id);
      if (current.kind === "branch" || current.kind === "region") break;
      current = current.parentId ? snapshot.units.find((unit) => unit.id === current?.parentId) : undefined;
    }
  }
  const chain = new Set<string>();
  let cursor = me;
  const seenPeople = new Set<string>();
  while (cursor && !seenPeople.has(cursor.id)) {
    seenPeople.add(cursor.id);
    if (cursor.supervisorId) chain.add(cursor.supervisorId);
    cursor = cursor.supervisorId ? snapshot.people.find((person) => person.id === cursor?.supervisorId) : undefined;
  }
  return snapshot.people.filter((person) => person.status !== "separated" && (person.id === me?.id || unitIds.has(person.unitId) || chain.has(person.id)));
}

export type MessageRecipient = User & {
  pendingInvite?: boolean;
  unitName?: string;
  jobTitle?: string;
};

export function messageRecipients(snapshot: Snapshot, session: SessionUser, audience: MessageAudience): MessageRecipient[] {
  const pool = session.role === "employee" ? employeeReach(snapshot, session) : peopleInScope(snapshot, session);
  const people = pool.filter((person) => person.status !== "separated" && (audience === "team" || person.role === audience));
  const ids = new Set(people.map((person) => person.id));
  const orgWide = session.role === "institution_admin" || session.role === "hr";
  const unitNameById = new Map(snapshot.units.map((u) => [u.id, u.name]));
  const personById = new Map(snapshot.people.map((p) => [p.id, p]));

  const registered: MessageRecipient[] = snapshot.users
    .filter((user) => {
      if (user.id === session.id || user.blocked || user.platformRole) return false;
      if (user.personId) return ids.has(user.personId);
      // Include workspace accounts without a personId (e.g. institution admins / platform-provisioned accounts)
      if (audience === "team") return orgWide || user.role === "institution_admin" || user.role === "hr";
      return orgWide && user.role === audience;
    })
    .map((user) => {
      const p = user.personId ? personById.get(user.personId) : undefined;
      return {
        ...user,
        avatarDataUrl: user.avatarDataUrl || p?.avatarDataUrl,
        unitName: p ? unitNameById.get(p.unitId) : undefined,
        jobTitle: p?.title,
      };
    });

  // Also include imported / directory active employees who haven't activated a login yet
  // so they appear IMMEDIATELY in Messages right after import (and messages auto-link on invite acceptance!)
  const coveredPersonIds = new Set(
    snapshot.users.filter((u) => u.personId).map((u) => u.personId as string),
  );
  const coveredEmails = new Set(
    snapshot.users.map((u) => u.email.trim().toLowerCase()).filter(Boolean),
  );

  const importedPending: MessageRecipient[] = [];
  for (const person of people) {
    if (person.id === session.personId) continue;
    const emailLower = person.email.trim().toLowerCase();
    if (coveredPersonIds.has(person.id) || (emailLower && coveredEmails.has(emailLower))) continue;
    importedPending.push({
      id: `person:${person.id}`,
      username: emailLower || person.staffId,
      email: person.email,
      passwordHash: "",
      role: person.role,
      personId: person.id,
      displayName: fullName(person),
      avatarDataUrl: person.avatarDataUrl,
      failedAttempts: 0,
      pendingInvite: true,
      unitName: unitNameById.get(person.unitId),
      jobTitle: person.title,
    });
  }

  return [...registered, ...importedPending];
}

export function accountForPerson(snapshot: Snapshot, person: Pick<Person, "id" | "email">) {
  return snapshot.users.find((user) => user.personId === person.id || user.email.toLowerCase() === person.email.toLowerCase());
}

export type PlacementNode = {
  id?: string;
  kind: string;
  label: string;
  name: string;
};

export type OrgPlacement = {
  organisation: string;
  country: string;
  region: string;
  branch: string;
  department: string;
  team: string;
  /** Additional non-standard hierarchy levels (e.g. division, zone, ward, desk) */
  extraLevels: PlacementNode[];
  /** Ordered display levels from Country → Region → Branch → Department → Team (+ extra) */
  levels: PlacementNode[];
  /** Full chain of OrgUnits from root to assigned unit */
  chain: PlacementNode[];
  /** Compact single-line breadcrumb (e.g. "Ghana › Greater Accra › Accra Branch › Operations") */
  pathText: string;
  /** Direct assigned OrgUnit if available */
  unit?: OrgUnit;
  /** Direct supervisor if available */
  supervisor?: Person;
  /** True if user has no linked person/unit and represents org-wide scope */
  orgWideFallback: boolean;
};

const CANONICAL_KIND_LABEL: Record<string, string> = {
  organisation: "Organisation",
  organization: "Organisation",
  country: "Country",
  region: "Region",
  zone: "Region",
  territory: "Region",
  branch: "Branch",
  site: "Branch",
  office: "Branch",
  facility: "Branch",
  hub: "Branch",
  hospital: "Branch",
  campus: "Branch",
  plant: "Branch",
  department: "Department",
  division: "Department",
  directorate: "Department",
  faculty: "Department",
  unit: "Department",
  team: "Team",
  desk: "Team",
  squad: "Team",
  section: "Team",
};

function labelForUnitKind(kind: string, pack?: Pick<IndustryPack, "hierarchy">): string {
  const key = kind.trim().toLowerCase();
  const packMatch = pack?.hierarchy?.find((item) => item.key.toLowerCase() === key);
  if (packMatch?.label) return packMatch.label;
  if (CANONICAL_KIND_LABEL[key]) return CANONICAL_KIND_LABEL[key];
  return key
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase()) || "Unit";
}

function canonicalBucket(kind: string): "organisation" | "country" | "region" | "branch" | "department" | "team" | "other" {
  const k = kind.trim().toLowerCase();
  if (k === "organisation" || k === "organization") return "organisation";
  if (k === "country") return "country";
  if (k === "region" || k === "zone" || k === "territory") return "region";
  if (["branch", "site", "office", "facility", "hub", "hospital", "campus", "plant"].includes(k)) return "branch";
  if (["department", "division", "directorate", "faculty", "unit"].includes(k)) return "department";
  if (["team", "desk", "squad", "section"].includes(k)) return "team";
  return "other";
}

/**
 * Resolves a person's full organisational placement (Organisation, Country, Region, Branch,
 * Department, Team, plus any custom hierarchy levels and Supervisor) from the snapshot's OrgUnit tree.
 */
export function resolvePlacement(
  snapshot: Snapshot,
  person?: Pick<Person, "unitId" | "supervisorId"> | null,
  pack?: Pick<IndustryPack, "hierarchy">,
): OrgPlacement {
  const unitById = new Map(snapshot.units.map((u) => [u.id, u]));
  const rawChain: OrgUnit[] = [];
  const seen = new Set<string>();

  let cursor = person?.unitId ? unitById.get(person.unitId) : undefined;
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    rawChain.unshift(cursor);
    cursor = cursor.parentId ? unitById.get(cursor.parentId) : undefined;
  }

  const chain: PlacementNode[] = rawChain.map((u) => ({
    id: u.id,
    kind: u.kind,
    label: labelForUnitKind(u.kind, pack),
    name: u.name,
  }));

  let organisation = snapshot.tenant.brand.brandName || snapshot.tenant.name;
  let country = "";
  let region = "";
  let branch = "";
  let department = "";
  let team = "";
  const extraLevels: PlacementNode[] = [];

  for (const node of chain) {
    const bucket = canonicalBucket(node.kind);
    if (bucket === "organisation") {
      organisation = node.name;
    } else if (bucket === "country" && !country) {
      country = node.name;
    } else if (bucket === "region" && !region) {
      region = node.name;
    } else if (bucket === "branch" && !branch) {
      branch = node.name;
    } else if (bucket === "department" && !department) {
      department = node.name;
    } else if (bucket === "team" && !team) {
      team = node.name;
    } else {
      extraLevels.push(node);
    }
  }

  if (!country) {
    const fallbackCountryNode = snapshot.units.find((u) => !u.archived && canonicalBucket(u.kind) === "country");
    country =
      snapshot.tenant.country?.trim() ||
      fallbackCountryNode?.name ||
      snapshot.tenant.settings?.locations?.[0]?.trim() ||
      "";
  }

  // Build ordered display levels (Country → Region → Branch → Department → Team + any extra levels)
  const levels: PlacementNode[] = [];
  const seenNames = new Set<string>();
  const pushLevel = (kind: string, label: string, name: string, id?: string) => {
    const clean = name.trim();
    if (!clean) return;
    const dedupeKey = `${kind}:${clean.toLowerCase()}`;
    if (seenNames.has(dedupeKey)) return;
    seenNames.add(dedupeKey);
    levels.push({ id, kind, label, name: clean });
  };

  if (country) {
    const cNode = chain.find((n) => canonicalBucket(n.kind) === "country");
    pushLevel("country", cNode?.label || labelForUnitKind("country", pack), country, cNode?.id);
  }
  for (const node of chain) {
    const bucket = canonicalBucket(node.kind);
    if (bucket === "organisation" || bucket === "country") continue;
    pushLevel(node.kind, node.label, node.name, node.id);
  }

  // Fallback for org-wide accounts with no linked person/unit: show primary HQ location if distinct from country
  const orgWideFallback = !person?.unitId || rawChain.length === 0;
  if (orgWideFallback && levels.length <= 1) {
    const primaryLocation = snapshot.tenant.settings?.locations?.[0]?.trim();
    if (primaryLocation && primaryLocation.toLowerCase() !== country.toLowerCase()) {
      pushLevel("location", "Headquarters", primaryLocation);
    }
  }

  const supervisor = person?.supervisorId
    ? snapshot.people.find((p) => p.id === person.supervisorId)
    : undefined;

  return {
    organisation,
    country,
    region,
    branch,
    department,
    team,
    extraLevels,
    levels,
    chain,
    pathText: levels.map((l) => l.name).join(" › "),
    unit: rawChain[rawChain.length - 1],
    supervisor,
    orgWideFallback,
  };
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export const TODAY = "2026-12-07";
