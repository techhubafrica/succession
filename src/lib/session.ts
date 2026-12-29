import { createHmac, timingSafeEqual } from "crypto";
import { cookies, headers } from "next/headers";
import type { SessionUser } from "./types";

export const WORKSPACE_COOKIE = "aegis_session";
export const PLATFORM_COOKIE = "aegis_platform_session";
export type SessionSurface = "platform" | "workspace";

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
      ...(data.orgId ? { orgId: data.orgId } : {}),
      ...(data.loginOrigin ? { loginOrigin: data.loginOrigin } : {}),
      ...(data.impersonation ? { impersonation: data.impersonation } : {}),
      ...(typeof data.lastActive === "number" ? { lastActive: data.lastActive } : {}),
      ...(typeof data.sv === "number" ? { sv: data.sv } : {}),
    };
  } catch {
    return null;
  }
}

async function detectSurfaceFromRequest(): Promise<SessionSurface | "auto"> {
  try {
    const hdrs = await headers();
    const explicit = hdrs.get("x-aegis-surface");
    if (explicit === "platform" || explicit === "workspace") return explicit;

    const pathname = hdrs.get("x-aegis-pathname") ?? "";
    if (pathname) {
      if (
        pathname.startsWith("/app/platform") ||
        pathname === "/admin" ||
        pathname.startsWith("/login/platform") ||
        pathname.startsWith("/api/platform") ||
        pathname.startsWith("/api/payments/config")
      ) {
        return "platform";
      }
      if (
        pathname.startsWith("/app") ||
        pathname.startsWith("/subscribe") ||
        pathname.startsWith("/api/workspace") ||
        pathname.startsWith("/api/people") ||
        pathname.startsWith("/api/invites") ||
        pathname.startsWith("/api/succession")
      ) {
        return "workspace";
      }
    }

    const referer = hdrs.get("referer") ?? "";
    if (referer) {
      try {
        const refPath = new URL(referer).pathname;
        if (refPath.startsWith("/app/platform") || refPath === "/admin" || refPath.startsWith("/login/platform")) {
          return "platform";
        }
        if (refPath.startsWith("/app") || refPath.startsWith("/subscribe")) {
          return "workspace";
        }
      } catch {
        // ignore malformed referer
      }
    }
  } catch {
    // Outside Next.js request context (tests / scripts)
  }
  return "auto";
}

export async function getSession(surface?: SessionSurface): Promise<SessionUser | null> {
  const jar = await cookies();
  const mode = surface ?? (await detectSurfaceFromRequest());
  const platformTok = decodeSession(jar.get(PLATFORM_COOKIE)?.value);
  const workspaceTok = decodeSession(jar.get(WORKSPACE_COOKIE)?.value);

  if (mode === "platform") {
    if (platformTok) return platformTok;
    // Backward compatibility for pre-split platform cookies stored in aegis_session
    if (workspaceTok?.role === "super_admin") return workspaceTok;
    return null;
  }

  if (mode === "workspace") {
    if (workspaceTok && workspaceTok.role !== "super_admin") return workspaceTok;
    // If only a legacy super_admin cookie exists and no workspace cookie exists, allow /app -> /app/platform redirect
    if (!platformTok && workspaceTok) return workspaceTok;
    return null;
  }

  // Auto fallback when surface cannot be inferred
  return workspaceTok ?? platformTok;
}

export async function setSession(user: SessionUser, ttlMinutes?: number) {
  const jar = await cookies();
  const maxAgeSec =
    typeof ttlMinutes === "number" && Number.isFinite(ttlMinutes) && ttlMinutes >= 15
      ? Math.round(ttlMinutes * 60)
      : 60 * 60 * 24 * 7;
  const isPlatform = user.role === "super_admin";
  const targetCookie = isPlatform ? PLATFORM_COOKIE : WORKSPACE_COOKIE;

  jar.set(targetCookie, encodeSession(user, ttlMinutes), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSec,
  });

  // Clean up any legacy super_admin cookie left in WORKSPACE_COOKIE without touching active org sessions
  if (isPlatform) {
    const existingWs = decodeSession(jar.get(WORKSPACE_COOKIE)?.value);
    if (existingWs?.role === "super_admin") {
      jar.set(WORKSPACE_COOKIE, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 0,
        expires: new Date(0),
      });
      jar.delete(WORKSPACE_COOKIE);
    }
  }
}

export async function clearSession(surface?: SessionSurface) {
  const jar = await cookies();
  const mode = surface ?? (await detectSurfaceFromRequest());
  const expire = (name: string) => {
    jar.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
    jar.delete(name);
  };

  if (mode === "platform") {
    expire(PLATFORM_COOKIE);
    const existingWs = decodeSession(jar.get(WORKSPACE_COOKIE)?.value);
    if (existingWs?.role === "super_admin") expire(WORKSPACE_COOKIE);
    return;
  }
  if (mode === "workspace") {
    expire(WORKSPACE_COOKIE);
    return;
  }
  expire(WORKSPACE_COOKIE);
  expire(PLATFORM_COOKIE);
}
