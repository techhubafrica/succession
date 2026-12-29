import { createHash } from "crypto";
import { isAccountExpired } from "./suite";
import { normalizeSubdomainSlug } from "./white-label";
import type { PlatformRole, Role, Snapshot, User } from "./types";

export type PortalWhiteLabel = {
  hidePlatformBranding: boolean;
  portalTitle?: string;
  loginHeadline?: string;
  supportEmail?: string;
  footerText?: string;
  host?: string;
};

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
  boundUserId?: string;
  boundOrgId?: string;
  blocked?: boolean;
  expired?: boolean;
  expiresAt?: string;
  whiteLabel?: PortalWhiteLabel;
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
    linkedOrgId?: string;
    testInstitutionName?: string;
    blocked?: boolean;
    joinApprovalStatus?: "pending" | "approved" | "rejected";
  },
>(users: T[], orgName?: string, platformOrgs?: { id: string; name: string }[]): T[] {
  const used = new Set<string>();
  return users.map((user) => {
    if (user.blocked || user.joinApprovalStatus === "rejected") {
      return user.portalCode ? { ...user, portalCode: undefined } : user;
    }
    const isPlatform = Boolean(user.platformRole) || user.role === "super_admin";
    const linkedOrgName = user.linkedOrgId
      ? platformOrgs?.find((o) => o.id === user.linkedOrgId)?.name
      : undefined;
    const effectiveOrg = linkedOrgName || user.testInstitutionName || orgName;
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

function extractWhiteLabel(snapshot: Snapshot, hostOverride?: string): PortalWhiteLabel | undefined {
  const wl = snapshot.tenant.settings?.whiteLabel;
  if (!wl) return undefined;
  const hasAny =
    Boolean(wl.hidePlatformBranding) ||
    Boolean(wl.customPortalTitle?.trim()) ||
    Boolean(wl.customLoginHeadline?.trim()) ||
    Boolean(wl.customSupportEmail?.trim()) ||
    Boolean(wl.customFooterText?.trim()) ||
    Boolean(wl.customDomain?.trim()) ||
    Boolean(wl.subdomainSlug?.trim());
  if (!hasAny) return undefined;
  return {
    hidePlatformBranding: Boolean(wl.hidePlatformBranding),
    portalTitle: wl.customPortalTitle?.trim() || undefined,
    loginHeadline: wl.customLoginHeadline?.trim() || undefined,
    supportEmail: wl.customSupportEmail?.trim() || undefined,
    footerText: wl.customFooterText?.trim() || undefined,
    host: hostOverride || wl.customDomain?.trim() || (wl.subdomainSlug?.trim() ? `${wl.subdomainSlug.trim()}.techhubafrica.org` : undefined),
  };
}

export function buildPortalProfile(snapshot: Snapshot, account: User): PortalProfile {
  const person = account.personId ? snapshot.people.find((p) => p.id === account.personId) : undefined;
  const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const linkedOrg =
    account.linkedOrgId && account.linkedOrgId !== primaryOrgId && account.linkedOrgId !== snapshot.tenant.id
      ? snapshot.platformOrgs?.find((o) => o.id === account.linkedOrgId)
      : undefined;
  const isSecondaryOrg = Boolean(linkedOrg || account.testInstitutionName);
  const orgName = linkedOrg?.name || account.testInstitutionName || snapshot.tenant.brand.brandName || snapshot.tenant.name || "Organisation";
  const fallbackLogo = !isSecondaryOrg && snapshot.tenant.id === "ten-meridian" ? "/brand/meridian-mark.jpg" : undefined;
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
    orgLogoUrl: isSecondaryOrg ? linkedOrg?.logoUrl : snapshot.tenant.brand.logoDataUrl || fallbackLogo,
    orgPrimary: snapshot.tenant.brand.primary,
    orgAccent: snapshot.tenant.brand.accent,
    orgSecondary: snapshot.tenant.brand.secondary,
    avatarDataUrl: account.avatarDataUrl || person?.avatarDataUrl,
    isPlatform,
    boundUserId: account.id,
    boundOrgId: isPlatform
      ? undefined
      : account.linkedOrgId || (snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id),
    blocked: Boolean(account.blocked || expired || person?.status === "separated"),
    expired,
    expiresAt: account.expiresAt,
    whiteLabel: isPlatform ? undefined : extractWhiteLabel(snapshot),
  };
}

export function buildOrgPortalProfile(
  snapshot: Snapshot,
  matchedOrg?: { id?: string; name: string; logoUrl?: string },
  opts?: { codeOverride?: string; hostOverride?: string },
): PortalProfile {
  const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const isPrimary = !matchedOrg || matchedOrg.name.toLowerCase() === (snapshot.tenant.brand.brandName || snapshot.tenant.name || "").toLowerCase();
  const orgName = matchedOrg?.name || snapshot.tenant.brand.brandName || snapshot.tenant.name || "Organisation";
  const fallbackLogo = isPrimary && snapshot.tenant.id === "ten-meridian" ? "/brand/meridian-mark.jpg" : undefined;
  return {
    code: opts?.codeOverride || orgPortalCodeFor(orgName),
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
    boundOrgId: matchedOrg?.id || primaryOrgId,
    blocked: false,
    whiteLabel: isPrimary ? extractWhiteLabel(snapshot, opts?.hostOverride) : undefined,
  };
}

export function findPortalProfile(snapshot: Snapshot, rawCode: string): PortalProfile | null {
  const code = rawCode.trim().toLowerCase();
  if (!code) return null;

  const account = snapshot.users.find(
    (user) =>
      (user.portalCode && user.portalCode.toLowerCase() === code) ||
      (!user.blocked && legacyPortalCodeFor(user.username).toLowerCase() === code),
  );
  if (account) {
    const linkedPerson = account.personId ? snapshot.people.find((p) => p.id === account.personId) : undefined;
    const removed =
      linkedPerson?.status === "separated" ||
      (account.blocked && !isAccountExpired(account));
    if (removed) return null;
    return buildPortalProfile(snapshot, account);
  }

  const wlSlug = normalizeSubdomainSlug(snapshot.tenant.settings?.whiteLabel?.subdomainSlug ?? "");
  if (wlSlug && wlSlug === code) {
    return buildOrgPortalProfile(snapshot, undefined, { codeOverride: wlSlug });
  }

  const primaryName = snapshot.tenant.brand.brandName || snapshot.tenant.name || "";
  if (primaryName && orgPortalCodeFor(primaryName) === code) {
    return buildOrgPortalProfile(snapshot);
  }

  const org = (snapshot.platformOrgs ?? []).find(
    (item) => orgPortalCodeFor(item.name) === code,
  );
  if (org) {
    return buildOrgPortalProfile(snapshot, { id: org.id, name: org.name, logoUrl: org.logoUrl });
  }

  return null;
}

/**
 * Enforces strict unique portal link isolation during authentication:
 * - A personal unique link (/portal/<user-code>) can ONLY sign in that exact user account.
 * - An organisation unique link (/portal/<org-slug>) can ONLY sign in members of that exact organisation.
 */
export function validatePortalLoginBinding(
  snapshot: Snapshot,
  rawPortalCode: string | undefined,
  user: User,
): { ok: true } | { ok: false; error: string } {
  const code = String(rawPortalCode ?? "").trim().toLowerCase();
  if (!code) return { ok: true };

  // 1. Check if this code is a personal user portal link
  const owner = snapshot.users.find(
    (row) =>
      row.portalCode?.toLowerCase() === code ||
      legacyPortalCodeFor(row.username).toLowerCase() === code,
  );
  if (owner) {
    if (owner.id !== user.id) {
      return {
        ok: false,
        error:
          "This unique sign-in link belongs to another account. You cannot access your dashboard through someone else's link — please sign in using your own unique portal link or the main login page.",
      };
    }
    return { ok: true };
  }

  // 2. Check if this code is an organisation/company unique portal link (or white-label subdomain slug)
  const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const primaryName = snapshot.tenant.brand.brandName || snapshot.tenant.name || "";
  const wlSlug = normalizeSubdomainSlug(snapshot.tenant.settings?.whiteLabel?.subdomainSlug ?? "");
  const matchedOrg =
    (wlSlug && wlSlug === code) || (primaryName && orgPortalCodeFor(primaryName) === code)
      ? { id: primaryOrgId, name: primaryName || wlSlug, isPrimary: true }
      : (() => {
          const org = (snapshot.platformOrgs ?? []).find((item) => orgPortalCodeFor(item.name) === code);
          return org
            ? { id: org.id, name: org.name, isPrimary: org.id === primaryOrgId || org.id === snapshot.tenant.id }
            : null;
        })();

  if (!matchedOrg) {
    return {
      ok: false,
      error: "This portal sign-in link is invalid or no longer active. Please use your own unique link or the main login page.",
    };
  }

  if (user.platformRole || user.role === "super_admin") {
    return {
      ok: false,
      error: `This portal link belongs exclusively to ${matchedOrg.name}. Platform staff must sign in via the Platform Admin portal.`,
    };
  }

  // Determine whether the authenticating user belongs to matchedOrg
  const userLinkedOrg = user.linkedOrgId === "ten-meridian" ? "org-meridian" : user.linkedOrgId;
  const testInstMatches =
    Boolean(user.testInstitutionName) &&
    orgPortalCodeFor(user.testInstitutionName!) === orgPortalCodeFor(matchedOrg.name);
  const belongsToOrg = userLinkedOrg
    ? userLinkedOrg === matchedOrg.id
    : user.testInstitutionName
      ? testInstMatches
      : matchedOrg.isPrimary && (!user.personalCategory || Boolean(user.personId));

  if (!belongsToOrg) {
    return {
      ok: false,
      error: `This sign-in link belongs exclusively to ${matchedOrg.name}. Your account is not linked to this institution — please use your own unique portal link.`,
    };
  }

  return { ok: true };
}
