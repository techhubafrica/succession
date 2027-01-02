import type { OrgUnit, Person, PlatformMember, PlatformUnit, Snapshot, User } from "./types";
import { portalCodeFor } from "./portal";
import { defaultPortraitFor } from "./gender-avatar";
import { resolveAutoFinancialYearStart, resolveAutoPlanningPeriod } from "./fiscal-year";
import { sortPlatformMembersExecutiveFirst, sortPlatformUnitsExecutiveFirst } from "./org-order";

const DEFAULT_PORTRAITS: Record<string, string> = {
  "p-selorm": "/portraits/selorm.jpg",
  "p-akosua": "/portraits/akosua.jpg",
  "p-kwame": "/portraits/kwame.jpg",
  "p-efua": "/portraits/efua.jpg",
  "p-nana": "/portraits/nana.jpg",
  "p-ama": "/portraits/ama.jpg",
  "p-abena": "/portraits/abena.jpg",
  "p-kofi": "/portraits/kofi.jpg",
  "p-yaw": "/portraits/yaw.jpg",
};

function findFallbackUnitId(units: OrgUnit[], preferredId?: string | null): string {
  const active = units.filter((u) => !u.archived);
  if (preferredId && active.some((u) => u.id === preferredId)) return preferredId;
  const root = active.find((u) => !u.parentId) ?? active[0];
  return root?.id ?? units[0]?.id ?? "u-group";
}

function findUnitLead(units: OrgUnit[], unitId: string, activeIds: Set<string>, excludePersonId: string): string | undefined {
  const seen = new Set<string>();
  let current = units.find((u) => u.id === unitId && !u.archived);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.headId && current.headId !== excludePersonId && activeIds.has(current.headId)) {
      return current.headId;
    }
    current = current.parentId ? units.find((u) => u.id === current?.parentId && !u.archived) : undefined;
  }
  return undefined;
}

function buildLivePlatformUnits(snapshot: Snapshot): PlatformUnit[] {
  const activeUnits = snapshot.units.filter((u) => !u.archived);
  const peopleById = new Map(snapshot.people.map((p) => [p.id, p]));
  const activePeople = snapshot.people.filter((p) => p.status !== "separated");

  const childrenMap = new Map<string, string[]>();
  for (const unit of activeUnits) {
    if (!unit.parentId) continue;
    const list = childrenMap.get(unit.parentId) ?? [];
    list.push(unit.id);
    childrenMap.set(unit.parentId, list);
  }

  const headcountCache = new Map<string, number>();
  const countRecursive = (unitId: string, visited = new Set<string>()): number => {
    if (headcountCache.has(unitId)) return headcountCache.get(unitId)!;
    if (visited.has(unitId)) return 0;
    visited.add(unitId);
    const direct = activePeople.filter((p) => p.unitId === unitId).length;
    const kids = (childrenMap.get(unitId) ?? []).reduce((sum, childId) => sum + countRecursive(childId, visited), 0);
    const total = direct + kids;
    headcountCache.set(unitId, total);
    return total;
  };

  const built = activeUnits.map((unit) => {
    const head = unit.headId ? peopleById.get(unit.headId) : undefined;
    const actualCount = countRecursive(unit.id);
    return {
      id: unit.id,
      parentId: unit.parentId,
      name: unit.name,
      kind: unit.kind,
      headcount: actualCount,
      lead: head && head.status !== "separated" ? `${head.firstName} ${head.lastName}` : "",
    };
  });
  return sortPlatformUnitsExecutiveFirst(built);
}

function buildLivePlatformMembers(snapshot: Snapshot): PlatformMember[] {
  const list = snapshot.people
    .filter((person) => person.status !== "separated")
    .map((person) => {
      const name = `${person.firstName} ${person.lastName}`.trim();
      return {
        id: person.id,
        name,
        title: person.title,
        unitId: person.unitId,
        photo: person.avatarDataUrl || defaultPortraitFor(name, person.sex) || DEFAULT_PORTRAITS[person.id],
      };
    });
  return sortPlatformMembersExecutiveFirst(list);
}

/**
 * Enforces strict relational alignment between the organization, org units,
 * employees (people), user accounts, critical roles, invites, blackouts,
 * and platform organization directory records.
 */
export function syncOrgRelationships(snapshot: Snapshot): Snapshot {
  const activeUnits = snapshot.units.filter((u) => !u.archived);
  const activeUnitMap = new Map(activeUnits.map((u) => [u.id, u]));
  const rootUnitId = findFallbackUnitId(snapshot.units);

  // 1. Repair broken unit parent pointers (prevent missing parents or self-cycles)
  for (const unit of snapshot.units) {
    if (unit.parentId === unit.id) {
      unit.parentId = null;
    } else if (unit.parentId && !snapshot.units.some((u) => u.id === unit.parentId)) {
      unit.parentId = unit.id === rootUnitId ? null : rootUnitId;
    }
  }

  // 2. Build active people index and repair person -> unit linkage
  const peopleById = new Map<string, Person>(snapshot.people.map((p) => [p.id, p]));
  const activePeopleIds = new Set(snapshot.people.filter((p) => p.status !== "separated").map((p) => p.id));

  for (const person of snapshot.people) {
    if (!activeUnitMap.has(person.unitId)) {
      const archivedUnit = snapshot.units.find((u) => u.id === person.unitId);
      person.unitId = findFallbackUnitId(snapshot.units, archivedUnit?.parentId);
    }
  }

  // 3. Clear unit heads that point to missing or separated employees
  for (const unit of snapshot.units) {
    if (unit.headId && !activePeopleIds.has(unit.headId)) {
      unit.headId = undefined;
    }
  }

  // 4. Repair supervisorId & reviewerId chains (no self-supervision, no separated supervisors, auto-wire unit heads)
  for (const person of snapshot.people) {
    if (person.status === "separated") continue;
    if (person.supervisorId) {
      if (person.supervisorId === person.id || !activePeopleIds.has(person.supervisorId)) {
        person.supervisorId = findUnitLead(snapshot.units, person.unitId, activePeopleIds, person.id);
      }
    } else if (person.role !== "institution_admin") {
      // Auto-connect employees without a supervisor to their branch/department/regional head
      const inferredLead = findUnitLead(snapshot.units, person.unitId, activePeopleIds, person.id);
      if (inferredLead && inferredLead !== person.id) {
        person.supervisorId = inferredLead;
      }
    }
    if (person.reviewerId) {
      if (person.reviewerId === person.id || !activePeopleIds.has(person.reviewerId)) {
        person.reviewerId = person.supervisorId ?? findUnitLead(snapshot.units, person.unitId, activePeopleIds, person.id);
      }
    } else if (person.supervisorId) {
      person.reviewerId = person.supervisorId;
    }
  }

  // 4b. Ensure every active employee has baseline leave balance rows for the active year
  if (snapshot.leaveTypes?.length) {
    snapshot.balances = snapshot.balances ?? [];
    const currentYear = new Date().getUTCFullYear();
    const balanceKeys = new Set(snapshot.balances.map((b) => `${b.personId}:${b.typeKey}:${b.year}`));
    for (const person of snapshot.people) {
      if (person.status === "separated") continue;
      for (const lt of snapshot.leaveTypes) {
        const key = `${person.id}:${lt.key}:${currentYear}`;
        if (!balanceKeys.has(key)) {
          snapshot.balances.push({
            personId: person.id,
            typeKey: lt.key,
            year: currentYear,
            opening: 0,
            carried: 0,
            used: 0,
            encashed: 0,
          });
          balanceKeys.add(key);
        }
      }
    }
  }

  // 5. Align User <-> Person records (email, blocked status, displayName) strictly within this tenant's org
  const activeOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  for (const user of snapshot.users) {
    if (user.platformRole) continue;
    const userOrg = user.linkedOrgId === "ten-meridian" ? "org-meridian" : user.linkedOrgId;
    if (userOrg && userOrg !== activeOrgId) continue;
    let linked = user.personId ? peopleById.get(user.personId) : undefined;
    // Never auto-link institution_admin or pending-approval users onto employee rows, and never auto-link to separated records
    if (!linked && user.email && user.role !== "institution_admin" && user.joinApprovalStatus !== "pending") {
      linked = snapshot.people.find(
        (p) => p.status !== "separated" && p.email.toLowerCase() === user.email.toLowerCase(),
      );
      if (linked) user.personId = linked.id;
    }
    if (linked) {
      if (linked.status === "separated") {
        // If an institution_admin was accidentally linked to a non-admin employee record that was removed,
        // unlink the employee record cleanly instead of locking the institution admin out of their workspace.
        if (user.role === "institution_admin" && linked.role !== "institution_admin") {
          user.personId = undefined;
          continue;
        }
        user.blocked = true;
        user.blockedReason = user.blockedReason || "Removed from the institution";
        user.portalCode = undefined;
      } else {
        user.email = linked.email;
      }
      if (!user.avatarDataUrl && linked.avatarDataUrl) {
        user.avatarDataUrl = linked.avatarDataUrl;
      }
    }
  }

  // 6. Repair CriticalRoles, Blackouts, and pending Invites pointing to removed/archived units or separated holders
  for (const role of snapshot.roles ?? []) {
    if (!activeUnitMap.has(role.unitId)) {
      const archived = snapshot.units.find((u) => u.id === role.unitId);
      role.unitId = findFallbackUnitId(snapshot.units, archived?.parentId);
    }
    if (role.holderId && !activePeopleIds.has(role.holderId)) {
      role.holderId = undefined;
    }
    role.successors = (role.successors ?? []).filter((s) => activePeopleIds.has(s.personId));
  }

  for (const blackout of snapshot.blackouts ?? []) {
    if (blackout.unitId && !activeUnitMap.has(blackout.unitId)) {
      const archived = snapshot.units.find((u) => u.id === blackout.unitId);
      blackout.unitId = findFallbackUnitId(snapshot.units, archived?.parentId);
    }
  }

  for (const invite of snapshot.invites ?? []) {
    if (invite.unitId && !activeUnitMap.has(invite.unitId)) {
      const archived = snapshot.units.find((u) => u.id === invite.unitId);
      invite.unitId = findFallbackUnitId(snapshot.units, archived?.parentId);
    }
    if (invite.supervisorId && !activePeopleIds.has(invite.supervisorId)) {
      invite.supervisorId = undefined;
    }
  }

  // 7. Synchronize primary workspace organization into platformOrgs so platform views never drift
  snapshot.platformOrgs = snapshot.platformOrgs ?? [];
  const primaryId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const hasWorkspaceUsers = snapshot.users.some((u) => !u.platformRole && !u.blocked);
  const activeHeadcount = activePeopleIds.size;
  snapshot.tenant.size = `${activeHeadcount} employee${activeHeadcount === 1 ? "" : "s"}`;
  if (snapshot.tenant.settings) {
    snapshot.tenant.settings.planningPeriod = resolveAutoPlanningPeriod(snapshot.tenant.settings.planningPeriod);
    snapshot.tenant.settings.financialYearStart = resolveAutoFinancialYearStart(snapshot.tenant.settings.financialYearStart);
  }
  const isEmptyAnchor = primaryId === "ten-aegis" && !hasWorkspaceUsers && activeHeadcount === 0;

  if (isEmptyAnchor) {
    snapshot.platformOrgs = snapshot.platformOrgs.filter((org) => org.id !== "ten-aegis");
  }

  let primaryOrg = isEmptyAnchor ? undefined : snapshot.platformOrgs.find((org) => org.id === primaryId);
  const liveUnits = buildLivePlatformUnits(snapshot);
  const liveMembers = buildLivePlatformMembers(snapshot);

  if (isEmptyAnchor) {
    // Keep platformOrgs free of phantom placeholder organisations when zero workspace accounts exist
  } else if (primaryOrg) {
    primaryOrg.name = snapshot.tenant.brand?.brandName || snapshot.tenant.name || primaryOrg.name;
    primaryOrg.industry = snapshot.tenant.settings?.industry || snapshot.tenant.sectorLabel || primaryOrg.industry;
    primaryOrg.type = snapshot.tenant.settings?.type || primaryOrg.type;
    primaryOrg.country = snapshot.tenant.country || primaryOrg.country;
    primaryOrg.plan = snapshot.tenant.plan;
    primaryOrg.usedSeats = activeHeadcount;
    primaryOrg.seats = Math.max(primaryOrg.seats, activeHeadcount);
    if (snapshot.tenant.settings?.contactEmail) primaryOrg.contact = snapshot.tenant.settings.contactEmail;
    if (snapshot.tenant.settings?.locations?.length) primaryOrg.locations = snapshot.tenant.settings.locations;
    if (snapshot.tenant.brand && "logoDataUrl" in snapshot.tenant.brand) {
      primaryOrg.logoUrl = snapshot.tenant.brand.logoDataUrl || undefined;
    }
    if (snapshot.tenant.brand && "coverDataUrl" in snapshot.tenant.brand) {
      primaryOrg.coverUrl = snapshot.tenant.brand.coverDataUrl || undefined;
    }
    primaryOrg.units = liveUnits;
    primaryOrg.members = liveMembers;
  } else {
    primaryOrg = {
      id: primaryId,
      name: snapshot.tenant.brand?.brandName || snapshot.tenant.name || "Organisation",
      industry: snapshot.tenant.sectorLabel || "Organisation",
      type: snapshot.tenant.settings?.type || "Organisation",
      country: snapshot.tenant.country || "Ghana",
      plan: snapshot.tenant.plan,
      status: "active",
      seats: Math.max(25, activeHeadcount),
      usedSeats: activeHeadcount,
      renewsOn: "2027-03-01",
      contact: snapshot.tenant.settings?.contactEmail || "admin@organisation.local",
      locations: snapshot.tenant.settings?.locations ?? [snapshot.tenant.country || "Ghana"],
      logoUrl: snapshot.tenant.brand?.logoDataUrl || (primaryId === "org-meridian" ? "/brand/meridian-mark.jpg" : undefined),
      coverUrl: snapshot.tenant.brand?.coverDataUrl || (primaryId === "org-meridian" ? "/brand/meridian-hq.jpg" : undefined),
      units: liveUnits,
      members: liveMembers,
    };
    snapshot.platformOrgs.unshift(primaryOrg);
  }

  // Ensure every other platform org also has valid member -> unit linkage and seat consistency
  for (const org of snapshot.platformOrgs) {
    if (primaryOrg && org.id === primaryOrg.id) continue;
    org.units = org.units?.length
      ? org.units
      : [{ id: `${org.id}-root`, parentId: null, name: org.name, kind: "organisation", headcount: org.usedSeats || 0, lead: "" }];
    const unitIds = new Set(org.units.map((u) => u.id));
    const orgRoot = org.units.find((u) => !u.parentId)?.id ?? org.units[0].id;
    org.members = sortPlatformMembersExecutiveFirst(
      (org.members ?? []).map((member) => ({
        ...member,
        unitId: unitIds.has(member.unitId) ? member.unitId : orgRoot,
      })),
    );
    org.units = sortPlatformUnitsExecutiveFirst(org.units, org.members);
    if (org.usedSeats <= 0 && org.members.length > 0) {
      org.usedSeats = org.members.length;
    }
    org.seats = Math.max(org.seats, org.usedSeats);
  }

  return snapshot;
}

/**
 * Matches newly imported employee rows against existing unlinked personal user accounts
 * strictly by exact email address (never loose name/substring matching, and never auto-elevating
 * privileges above employee without explicit admin approval).
 */
export function autoLinkPersonalAccountsOnImport(
  draft: Snapshot,
  importedPeople: Person[],
  orgId: string,
  orgName: string,
): { user: User; person: Person }[] {
  const linked: { user: User; person: Person }[] = [];

  for (const person of importedPeople) {
    const emailLower = person.email.trim().toLowerCase();
    if (!emailLower) continue;

    const matchedUser = draft.users.find((u) => {
      if (u.platformRole || u.role === "super_admin" || u.role === "institution_admin" || u.blocked) return false;
      if (u.personId && draft.people.some((p) => p.id === u.personId && p.status !== "separated")) {
        // Already linked to an active employee record
        return false;
      }
      // Only auto-link personal accounts awaiting their employer (not existing admins/staff)
      if (!u.personalCategory && u.joinApprovalStatus !== "pending") return false;
      return u.email.trim().toLowerCase() === emailLower;
    });

    if (!matchedUser) continue;

    matchedUser.personId = person.id;
    matchedUser.linkedOrgId = orgId;
    matchedUser.pendingOrgName = undefined;
    matchedUser.pendingJobTitle = undefined;
    if (matchedUser.joinApprovalStatus === "pending") {
      matchedUser.joinApprovalStatus = "approved";
      matchedUser.joinReviewedAt = new Date().toISOString();
      matchedUser.joinReviewedBy = "Employee Directory Import";
    }
    // Never auto-elevate privileges during import; keep existing role or default to employee
    if (!matchedUser.role || matchedUser.role === "super_admin") {
      matchedUser.role = "employee";
    }
    matchedUser.portalCode = portalCodeFor(matchedUser.username, {
      orgName,
      displayName: matchedUser.displayName,
    });
    linked.push({ user: matchedUser, person });
  }

  return linked;
}

/**
 * Walks up the organisation hierarchy from a branch/unit and returns every superior
 * user account ID (unit head, branch manager, regional director, supervisor, HR,
 * institution admins, and platform admins) so delegated onboarding feeds all superior dashboards.
 */
export function superiorUserIdsForUnit(
  snapshot: Snapshot,
  unitId: string,
  options?: { supervisorPersonId?: string; excludeUserIds?: string[] },
): string[] {
  const excluded = new Set(options?.excludeUserIds ?? []);
  const superiorPersonIds = new Set<string>();
  if (options?.supervisorPersonId) superiorPersonIds.add(options.supervisorPersonId);

  const seenUnits = new Set<string>();
  let cursor = snapshot.units.find((u) => u.id === unitId && !u.archived);
  while (cursor && !seenUnits.has(cursor.id)) {
    seenUnits.add(cursor.id);
    if (cursor.headId) superiorPersonIds.add(cursor.headId);
    // Also include branch_manager / regional_director assigned directly to this unit or ancestor
    for (const p of snapshot.people) {
      if (
        p.status !== "separated" &&
        p.unitId === cursor.id &&
        (p.role === "branch_manager" || p.role === "regional_director" || p.role === "supervisor")
      ) {
        superiorPersonIds.add(p.id);
      }
    }
    cursor = cursor.parentId ? snapshot.units.find((u) => u.id === cursor?.parentId && !u.archived) : undefined;
  }

  const activeOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const userIds = new Set<string>();
  for (const u of snapshot.users) {
    if (u.blocked || excluded.has(u.id)) continue;
    const uOrg = u.linkedOrgId === "ten-meridian" ? "org-meridian" : u.linkedOrgId;
    if (!u.platformRole && u.role !== "super_admin" && uOrg && uOrg !== activeOrgId) continue;
    if (
      u.role === "institution_admin" ||
      u.role === "hr" ||
      u.role === "super_admin" ||
      (u.personId && superiorPersonIds.has(u.personId))
    ) {
      userIds.add(u.id);
    }
  }
  return [...userIds];
}
