import { scryptSync, timingSafeEqual } from "crypto";

const SALT = "aegis-demo-salt-v1";

export function hashPassword(password: string) {
  const hash = scryptSync(password, SALT, 32).toString("hex");
  return `scrypt$${SALT}$${hash}`;
}

export function verifyPassword(password: string, stored: string) {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const actual = scryptSync(password, parts[1], 32);
  const expected = Buffer.from(parts[2], "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export const DEMO_PASSWORD = "Admin123!";
export const DEMO_PASSWORD_HASH = hashPassword(DEMO_PASSWORD);

export const PLATFORM_ADMIN_EMAIL = "events@techhubafrica.org";
export const PLATFORM_ADMIN_PASSWORD_HASH = hashPassword(PLATFORM_ADMIN_EMAIL);
