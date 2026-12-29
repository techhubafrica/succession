import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

const LEGACY_DEMO_SALT = "aegis-demo-salt-v1";

export function hashPassword(password: string, explicitSalt?: string) {
  const salt = explicitSalt || randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `scrypt$${salt}$${hash}`;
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
export const DEMO_PASSWORD_HASH = hashPassword(DEMO_PASSWORD, LEGACY_DEMO_SALT);

export const PLATFORM_ADMIN_EMAIL = "succession@techhubafrica.org";
export const PLATFORM_ADMIN_PASSWORD_HASH = hashPassword(
  process.env.AEGIS_BOOTSTRAP_ADMIN_PASSWORD || PLATFORM_ADMIN_EMAIL,
  LEGACY_DEMO_SALT,
);
