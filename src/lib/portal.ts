import { createHash } from "crypto";
import { isAccountExpired } from "./suite";
import type { PlatformRole, Role, Snapshot, User } from "./types";

export type PortalProfile = {
  code: string;
  username: string;
  displayName: string;
  roleLabel: string;
  title?: string;
  orgName: string;
  orgLogoUrl?: string;
  orgPrimary?: string;
  orgAccent?: string;
  orgSecondary?: string;
  avatarDataUrl?: string;
  isPlatform?: boolean;
  isOrgPortal?: boolean;
  blocked?: boolean;
  expired?: boolean;
  expiresAt?: string;
};

export const ROLE_DISPLAY: Record<Role, string> = {
  super_admin: "System Admin",
  institution_admin: "Admin",
  hr: "HR Officer",
  regional_director: "Regional Director",
  branch_manager: "Branch Manager",
  supervisor: "Supervisor",
  employee: "Employee",
  auditor: "Auditor",
};

export function slugifyPortalPart(value: string, maxLen = 24): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/g, "");
}

export function legacyPortalCodeFor(username: string): string {
  const slug = username.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 18) || "member";
  const tag = createHash("sha256").update(`aegis:${username.toLowerCase()}`).digest("hex").slice(0, 6);
  return `${slug}-${tag}`;
}

export function orgPortalCodeFor(orgName: string): string {
  return slugifyPortalPart(orgName, 40) || "organisation";
}

export function portalCodeFor(
  username: string,
  opts?: { orgName?: string; displayName?: string; isPlatform?: boolean },
): string {
  const tag = createHash("sha256").update(`aegis:${username.toLowerCase()}`).digest("hex").slice(0, 6);
  const personSlug = slugifyPortalPart(opts?.displayName ?? "", 22);
  if (opts?.isPlatform) {
    const base = personSlug
      ? personSlug.startsWith("aegis")
        ? personSlug
        : `aegis-${personSlug}`
      : `aegis-${slugifyPortalPart(username, 18) || "admin"}`;
    return `${base}-${tag}`;
  }
  const orgSlug = slugifyPortalPart(opts?.orgName ?? "", 22);
  if (orgSlug && personSlug) {
    if (personSlug.includes(orgSlug)) return `${personSlug}-${tag}`;
    if (orgSlug.includes(personSlug)) return `${orgSlug}-${tag}`;
    return `${orgSlug}-${personSlug}-${tag}`;
  }
  if (orgSlug) return `${orgSlug}-${tag}`;
  if (personSlug) return `${personSlug}-${tag}`;
  const fallback = slugifyPortalPart(username, 20) || "member";
  return `${fallback}-${tag}`;
}

export function withPortalCodes<
  T extends {
    username: string;
    displayName?: string;
    portalCode?: string;
    role?: Role;
    platformRole?: PlatformRole;
    testInstitutionName?: string;
  },
>(users: T[], orgName?: string): T[] {
  const used = new Set<string>();
  return users.map((user) => {
    const isPlatform = Boolean(user.platformRole) || user.role === "super_admin";
    const effectiveOrg = user.testInstitutionName || orgName;
    const expected = portalCodeFor(user.username, {
      orgName: isPlatform ? undefined : effectiveOrg,
      displayName: user.displayName,
      isPlatform,
    });
    const legacy = legacyPortalCodeFor(user.username);
    // Use existing custom code only if it is already descriptive (not missing and not legacy username-only)
    const shouldRefresh =
      !user.portalCode ||
      user.portalCode === legacy ||
      (effectiveOrg && !isPlatform && !user.portalCode.includes(slugifyPortalPart(effectiveOrg, 12)));
    let code = shouldRefresh ? expected : user.portalCode!;
    while (used.has(code)) code = `${code}x`;
    used.add(code);
    return user.portalCode === code ? user : { ...user, portalCode: code };
  });
}

export function buildPortalProfile(snapshot: Snapshot, account: User): PortalProfile {
  const person = account.personId ? snapshot.people.find((p) => p.id === account.personId) : undefined;
  const orgName = account.testInstitutionName || snapshot.tenant.brand.brandName || snapshot.tenant.name || "Organisation";
  const fallbackLogo = !account.testInstitutionName && snapshot.tenant.id === "ten-meridian" ? "/brand/meridian-mark.jpg" : undefined;
  const isPlatform = account.role === "super_admin" || Boolean(account.platformRole);
  const expired = isAccountExpired(account);
  return {
    code:
      account.portalCode ||
      portalCodeFor(account.username, {
        orgName: isPlatform ? undefined : orgName,
        displayName: account.displayName,
        isPlatform,
      }),
    username: account.username,
    displayName: account.displayName,
    roleLabel: ROLE_DISPLAY[account.role] ?? account.role.replaceAll("_", " "),
    title: person?.title,
    orgName,
    orgLogoUrl: account.testInstitutionName ? undefined : snapshot.tenant.brand.logoDataUrl || fallbackLogo,
    orgPrimary: snapshot.tenant.brand.primary,
    orgAccent: snapshot.tenant.brand.accent,
    orgSecondary: snapshot.tenant.brand.secondary,
    avatarDataUrl: account.avatarDataUrl || person?.avatarDataUrl,
    isPlatform,
    blocked: Boolean(account.blocked || expired || person?.status === "separated"),
    expired,
    expiresAt: account.expiresAt,
  };
}

export function buildOrgPortalProfile(snapshot: Snapshot, matchedOrg?: { name: string; logoUrl?: string }): PortalProfile {
  const isPrimary = !matchedOrg || matchedOrg.name.toLowerCase() === (snapshot.tenant.brand.brandName || snapshot.tenant.name || "").toLowerCase();
  const orgName = matchedOrg?.name || snapshot.tenant.brand.brandName || snapshot.tenant.name || "Organisation";
  const fallbackLogo = isPrimary && snapshot.tenant.id === "ten-meridian" ? "/brand/meridian-mark.jpg" : undefined;
  return {
    code: orgPortalCodeFor(orgName),
    username: "",
    displayName: orgName,
    roleLabel: "Institution Portal",
    orgName,
    orgLogoUrl: isPrimary ? (snapshot.tenant.brand.logoDataUrl || fallbackLogo) : matchedOrg?.logoUrl,
    orgPrimary: isPrimary ? snapshot.tenant.brand.primary : undefined,
    orgAccent: isPrimary ? snapshot.tenant.brand.accent : undefined,
    orgSecondary: isPrimary ? snapshot.tenant.brand.secondary : undefined,
    isPlatform: false,
    isOrgPortal: true,
    blocked: false,
  };
}

export function findPortalProfile(snapshot: Snapshot, rawCode: string): PortalProfile | null {
  const code = rawCode.trim().toLowerCase();
  if (!code) return null;

  const account = snapshot.users.find(
    (user) =>
      user.portalCode?.toLowerCase() === code ||
      legacyPortalCodeFor(user.username).toLowerCase() === code,
  );
  if (account) return buildPortalProfile(snapshot, account);

  const primaryName = snapshot.tenant.brand.brandName || snapshot.tenant.name || "";
  if (primaryName && orgPortalCodeFor(primaryName) === code) {
    return buildOrgPortalProfile(snapshot);
  }

  const org = (snapshot.platformOrgs ?? []).find(
    (item) => orgPortalCodeFor(item.name) === code,
  );
  if (org) {
    return buildOrgPortalProfile(snapshot, { name: org.name, logoUrl: org.logoUrl });
  }

  return null;
}
