import { createHash } from "crypto";
import type { Role, Snapshot, User } from "./types";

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
  blocked?: boolean;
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

export function portalCodeFor(username: string) {
  const slug = username.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 18) || "member";
  const tag = createHash("sha256").update(`aegis:${username.toLowerCase()}`).digest("hex").slice(0, 6);
  return `${slug}-${tag}`;
}

export function withPortalCodes<T extends { username: string; portalCode?: string }>(users: T[]): T[] {
  const used = new Set<string>();
  return users.map((user) => {
    let code = user.portalCode || portalCodeFor(user.username);
    while (used.has(code)) code = `${code}x`;
    used.add(code);
    return user.portalCode === code ? user : { ...user, portalCode: code };
  });
}

export function buildPortalProfile(snapshot: Snapshot, account: User): PortalProfile {
  const person = account.personId ? snapshot.people.find((p) => p.id === account.personId) : undefined;
  const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name || "Organisation";
  const fallbackLogo = snapshot.tenant.id === "ten-meridian" ? "/brand/meridian-mark.jpg" : undefined;
  return {
    code: account.portalCode || portalCodeFor(account.username),
    username: account.username,
    displayName: account.displayName,
    roleLabel: ROLE_DISPLAY[account.role] ?? account.role.replaceAll("_", " "),
    title: person?.title,
    orgName,
    orgLogoUrl: snapshot.tenant.brand.logoDataUrl || fallbackLogo,
    orgPrimary: snapshot.tenant.brand.primary,
    orgAccent: snapshot.tenant.brand.accent,
    orgSecondary: snapshot.tenant.brand.secondary,
    avatarDataUrl: account.avatarDataUrl || person?.avatarDataUrl,
    isPlatform: account.role === "super_admin" || Boolean(account.platformRole),
    blocked: Boolean(account.blocked || person?.status === "separated"),
  };
}
