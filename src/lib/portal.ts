import { createHash } from "crypto";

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
