import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { SessionUser } from "./types";

const COOKIE = "aegis_session";

function secret() {
  const configured = process.env.AEGIS_SESSION_SECRET?.trim();
  if (configured && configured.length >= 24) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AEGIS_SESSION_SECRET must be configured with at least 24 characters in production.");
  }
  return configured || "aegis-dev-session-secret-change-me";
}

function sign(payload: string) {
  const mac = createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${mac}`;
}

export function encodeSession(user: SessionUser, ttlMinutes?: number) {
  const maxAgeMs =
    typeof ttlMinutes === "number" && Number.isFinite(ttlMinutes) && ttlMinutes >= 15
      ? Math.round(ttlMinutes * 60 * 1000)
      : 1000 * 60 * 60 * 24 * 7;
  const now = Date.now();
  const body = Buffer.from(
    JSON.stringify({ ...user, lastActive: user.lastActive ?? now, exp: now + maxAgeMs }),
  ).toString("base64url");
  return sign(body);
}

export function decodeSession(token?: string): SessionUser | null {
  if (!token) return null;
  const split = token.lastIndexOf(".");
  if (split < 0) return null;
  const payload = token.slice(0, split);
  const mac = token.slice(split + 1);
  const expected = createHmac("sha256", secret()).update(payload).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as SessionUser & { exp: number };
    if (!data.exp || data.exp < Date.now()) return null;
    return {
      id: data.id,
      username: data.username,
      displayName: data.displayName,
      role: data.role,
      personId: data.personId,
      ...(data.loginOrigin ? { loginOrigin: data.loginOrigin } : {}),
      ...(data.impersonation ? { impersonation: data.impersonation } : {}),
      ...(typeof data.lastActive === "number" ? { lastActive: data.lastActive } : {}),
      ...(typeof data.sv === "number" ? { sv: data.sv } : {}),
    };
  } catch {
    return null;
  }
}

export async function getSession() {
  const jar = await cookies();
  return decodeSession(jar.get(COOKIE)?.value);
}

export async function setSession(user: SessionUser, ttlMinutes?: number) {
  const jar = await cookies();
  const maxAgeSec =
    typeof ttlMinutes === "number" && Number.isFinite(ttlMinutes) && ttlMinutes >= 15
      ? Math.round(ttlMinutes * 60)
      : 60 * 60 * 24 * 7;
  jar.set(COOKIE, encodeSession(user, ttlMinutes), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSec,
  });
}

export async function clearSession() {
  const jar = await cookies();
  jar.set(COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  jar.delete(COOKIE);
}
