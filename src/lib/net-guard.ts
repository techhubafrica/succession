import dns from "dns/promises";
import https from "https";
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

const PUBLIC_DNS_SERVERS = ["1.1.1.1", "8.8.8.8", "9.9.9.9", "1.0.0.1"];
const DNS_CACHE_TTL_MS = 60_000;

type ResolvedRecord = { address: string; family: 4 | 6 };
const dnsCache = new Map<string, { expiresAt: number; records: ResolvedRecord[] }>();

function createPublicResolver(): dns.Resolver {
  const resolver = new dns.Resolver({ timeout: 4_000, tries: 2 });
  resolver.setServers(PUBLIC_DNS_SERVERS);
  return resolver;
}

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
 * Resolves a hostname using OS DNS first and automatically falls back to reliable public
 * DNS resolvers (1.1.1.1 / 8.8.8.8 / 9.9.9.9) if the server's local stub resolver fails
 * (e.g. Tailscale MagicDNS or broken /etc/resolv.conf). Always prefers IPv4 first.
 */
export async function resolveExternalAddresses(host: string): Promise<ResolvedRecord[]> {
  const clean = host.trim().toLowerCase();
  const ipVer = net.isIP(clean);
  if (ipVer === 4 || ipVer === 6) {
    return [{ address: clean, family: ipVer }];
  }

  const now = Date.now();
  const cached = dnsCache.get(clean);
  if (cached && cached.expiresAt > now) {
    return cached.records;
  }

  let records: ResolvedRecord[] = [];

  // 1. Try system resolver first
  try {
    const sys = await dns.lookup(clean, { all: true });
    records = sys
      .filter((r) => r.address && (r.family === 4 || r.family === 6))
      .map((r) => ({ address: r.address, family: r.family as 4 | 6 }));
  } catch {
    records = [];
  }

  // 2. Fallback to public recursive resolvers (Cloudflare, Google, Quad9) if OS DNS failed
  if (records.length === 0) {
    const resolver = createPublicResolver();
    const [v4Res, v6Res] = await Promise.allSettled([
      resolver.resolve4(clean),
      resolver.resolve6(clean),
    ]);
    if (v4Res.status === "fulfilled") {
      for (const ip of v4Res.value) records.push({ address: ip, family: 4 });
    }
    if (v6Res.status === "fulfilled") {
      for (const ip of v6Res.value) records.push({ address: ip, family: 6 });
    }
  }

  // Sort IPv4 ahead of IPv6 so hosts without IPv6 routing never stall on AAAA records
  records.sort((a, b) => a.family - b.family);

  if (records.length > 0) {
    dnsCache.set(clean, { expiresAt: now + DNS_CACHE_TTL_MS, records });
  }
  return records;
}

/**
 * Resilient TXT record lookup (OS DNS first, automatic public DNS fallback).
 */
export async function resolvePublicTxt(domain: string): Promise<string[][]> {
  try {
    const rows = await dns.resolveTxt(domain);
    if (rows.length > 0) return rows;
  } catch {
    // fall through to public resolver
  }
  const resolver = createPublicResolver();
  return resolver.resolveTxt(domain);
}

/**
 * Resilient MX record lookup (OS DNS first, automatic public DNS fallback).
 */
export async function resolvePublicMx(domain: string): Promise<{ exchange: string; priority: number }[]> {
  try {
    const rows = await dns.resolveMx(domain);
    if (rows.length > 0) return rows;
  } catch {
    // fall through to public resolver
  }
  const resolver = createPublicResolver();
  return resolver.resolveMx(domain);
}

/**
 * Full SSRF guard: validates host syntax AND checks all resolved DNS records so a hostname
 * cannot resolve to loopback, RFC1918 private networks, or cloud metadata IPs.
 * Returns the validated public IP (`resolvedIp`) so callers can connect directly with SNI
 * (preventing both broken OS DNS failures and DNS rebinding attacks).
 */
export async function assertSafeExternalHost(
  rawHost: string,
  label = "Server host",
): Promise<{ ok: true; host: string; resolvedIp: string; family: 4 | 6 } | { ok: false; error: string }> {
  const syntax = validateExternalHostSyntax(rawHost, label);
  if (!syntax.ok) return syntax;

  const directVer = net.isIP(syntax.host);
  if (directVer === 4 || directVer === 6) {
    return { ok: true, host: syntax.host, resolvedIp: syntax.host, family: directVer };
  }

  try {
    const records = await resolveExternalAddresses(syntax.host);
    if (!records.length) {
      return {
        ok: false,
        error: `Could not find ${label.toLowerCase()} "${syntax.host}". Verify the hostname spelling (e.g., smtp.gmail.com or mail.yourdomain.com).`,
      };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          error: `${label} "${syntax.host}" resolves to a private or restricted network address and was blocked for security.`,
        };
      }
    }
    const preferred = records.find((r) => r.family === 4) ?? records[0];
    return {
      ok: true,
      host: syntax.host,
      resolvedIp: preferred.address,
      family: preferred.family,
    };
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

/**
 * Outbound HTTPS fetch with automatic public DNS + IPv4 fallback if native fetch()
 * fails due to a broken local stub resolver (e.g. Tailscale MagicDNS on cPanel hosts).
 * Always enforces SSRF checks before connecting.
 */
export async function resilientFetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (nativeErr) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw nativeErr;
    }
    if (parsed.protocol !== "https:") {
      throw nativeErr;
    }
    const hostCheck = await assertSafeExternalHost(parsed.hostname, "API host");
    if (!hostCheck.ok) {
      throw new Error(hostCheck.error);
    }

    const method = (init?.method || "GET").toUpperCase();
    const outHeaders: Record<string, string> = {};
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => {
        outHeaders[key] = value;
      });
    }
    if (!Object.keys(outHeaders).some((k) => k.toLowerCase() === "host")) {
      outHeaders.Host = parsed.host;
    }

    let bodyBuf: Buffer | undefined;
    if (typeof init?.body === "string") {
      bodyBuf = Buffer.from(init.body, "utf8");
    } else if (init?.body instanceof URLSearchParams) {
      bodyBuf = Buffer.from(init.body.toString(), "utf8");
      if (!Object.keys(outHeaders).some((k) => k.toLowerCase() === "content-type")) {
        outHeaders["Content-Type"] = "application/x-www-form-urlencoded;charset=UTF-8";
      }
    } else if (init?.body instanceof Uint8Array) {
      bodyBuf = Buffer.from(init.body);
    }
    if (bodyBuf && !Object.keys(outHeaders).some((k) => k.toLowerCase() === "content-length")) {
      outHeaders["Content-Length"] = String(bodyBuf.byteLength);
    }

    return await new Promise<Response>((resolve, reject) => {
      const req = https.request(
        {
          host: hostCheck.resolvedIp,
          port: parsed.port ? Number(parsed.port) : 443,
          path: `${parsed.pathname}${parsed.search}`,
          method,
          headers: outHeaders,
          servername: hostCheck.host,
          minVersion: "TLSv1.2",
          rejectUnauthorized: true,
          timeout: 18_000,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => {
            const respHeaders = new Headers();
            for (const [k, v] of Object.entries(res.headers)) {
              if (Array.isArray(v)) respHeaders.set(k, v.join(", "));
              else if (typeof v === "string") respHeaders.set(k, v);
            }
            const status = res.statusCode ?? 502;
            const payload = Buffer.concat(chunks);
            resolve(new Response(payload, { status, statusText: res.statusMessage ?? "", headers: respHeaders }));
          });
        },
      );
      req.on("timeout", () => {
        req.destroy(new Error(`Request to ${parsed.hostname} timed out.`));
      });
      req.on("error", reject);
      if (bodyBuf) req.write(bodyBuf);
      req.end();
    });
  }
}
