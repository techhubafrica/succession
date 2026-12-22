import dns from "dns/promises";
import net from "net";

if (typeof window !== "undefined") {
  throw new Error("src/lib/net-guard.ts must never be imported in browser/client code.");
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT / Tailscale)
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = String(ipRaw || "").trim().toLowerCase();
  if (!ip) return true;
  const ver = net.isIP(ip);
  if (ver === 4) return isPrivateIpv4(ip);
  if (ver === 6) {
    if (ip === "::" || ip === "::1") return true;
    // IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
    const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (v4Mapped) return isPrivateIpv4(v4Mapped[1]);
    // Unique local fc00::/7 (fc.. / fd..) and link-local fe80::/10 (fe8.. / fe9.. / fea.. / feb..)
    if (/^(fc|fd|fe[89ab]|ff)/i.test(ip)) return true;
    return false;
  }
  return false;
}

/**
 * Synchronous hostname & IP syntax validation (blocks SSRF targets before any network socket opens).
 */
export function validateExternalHostSyntax(
  rawHost: string,
  label = "Server host",
): { ok: true; host: string } | { ok: false; error: string } {
  const host = String(rawHost || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host.length > 253) {
    return { ok: false, error: `Enter a valid ${label.toLowerCase()}.` };
  }
  if (/[\s/\\@:?#]/.test(host)) {
    return {
      ok: false,
      error: `${label} should be a plain hostname (e.g., smtp.gmail.com or mail.yourdomain.com) without http:// or paths.`,
    };
  }
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return {
      ok: false,
      error: `${label} cannot point to a local or internal server address.`,
    };
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        error: `${label} cannot point to a private, loopback, or internal IP address.`,
      };
    }
    return { ok: true, host };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host)) {
    return {
      ok: false,
      error: `Enter a valid public domain name for ${label.toLowerCase()} (for example mail.yourdomain.com).`,
    };
  }
  return { ok: true, host };
}

/**
 * Full SSRF guard: validates host syntax AND checks resolved DNS records so a hostname
 * cannot resolve to loopback, RFC1918 private networks, or cloud metadata IPs.
 */
export async function assertSafeExternalHost(
  rawHost: string,
  label = "Server host",
): Promise<{ ok: true; host: string } | { ok: false; error: string }> {
  const syntax = validateExternalHostSyntax(rawHost, label);
  if (!syntax.ok) return syntax;

  if (net.isIP(syntax.host)) {
    return syntax;
  }

  try {
    const records = await dns.lookup(syntax.host, { all: true });
    if (!records.length) {
      return { ok: false, error: `Could not resolve ${label.toLowerCase()} "${syntax.host}". Check the spelling.` };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          error: `${label} "${syntax.host}" resolves to a private or restricted network address and was blocked for security.`,
        };
      }
    }
    return syntax;
  } catch {
    return {
      ok: false,
      error: `Could not find ${label.toLowerCase()} "${syntax.host}". Verify the hostname spelling (e.g., smtp.gmail.com or mail.yourdomain.com).`,
    };
  }
}

/**
 * Validates an outbound HTTPS API base URL (such as RushPay API Base URL) against SSRF and protocol downgrade.
 */
export async function validateSafeHttpsBaseUrl(
  rawUrl: string,
  fallback: string,
  label = "API base URL",
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const trimmed = String(rawUrl || fallback).trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: `${label} must be a valid HTTPS URL (for example ${fallback}).` };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: `${label} must use HTTPS for secure encrypted transmission.` };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: `${label} must not embed credentials inside the URL.` };
  }
  const hostCheck = await assertSafeExternalHost(parsed.hostname, label);
  if (!hostCheck.ok) return hostCheck;
  return { ok: true, url: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "") };
}
