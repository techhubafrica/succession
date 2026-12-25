import type { DnsRecordItem, Snapshot, WhiteLabelConfig } from "./types";

export const PLATFORM_BASE_DOMAIN = "techhubafrica.org";
export const PLATFORM_DEFAULT_HOST = "succession.techhubafrica.org";
export const PLATFORM_CNAME_TARGET = "succession.techhubafrica.org";
export const PLATFORM_ORIGIN_IP = process.env.TECHHUB_SERVER_IP || "72.61.193.202";

export function normalizeSubdomainSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\.techhubafrica\.org$/i, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

const RESERVED_SUBDOMAINS = new Set([
  "www",
  "api",
  "admin",
  "mail",
  "smtp",
  "imap",
  "ftp",
  "ns1",
  "ns2",
  "cdn",
  "static",
  "app",
  "auth",
  "login",
  "portal",
  "status",
  "support",
  "billing",
  "docs",
]);

export function validateSubdomainSlug(raw: string): { ok: true; slug: string; host: string } | { ok: false; error: string } {
  const slug = normalizeSubdomainSlug(raw);
  if (slug.length < 2) {
    return { ok: false, error: "Subdomain must be at least 2 characters (letters, numbers, or hyphens)." };
  }
  if (slug === "succession") {
    return { ok: false, error: "succession.techhubafrica.org is the default shared domain. Choose a unique company subdomain such as yourcompany." };
  }
  if (RESERVED_SUBDOMAINS.has(slug)) {
    return { ok: false, error: `"${slug}" is reserved by the platform. Please choose another subdomain.` };
  }
  return { ok: true, slug, host: `${slug}.${PLATFORM_BASE_DOMAIN}` };
}

export function normalizeCustomDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.+$/, "");
}

export function validateCustomDomain(raw: string): { ok: true; domain: string; isApex: boolean; label: string } | { ok: false; error: string } {
  const domain = normalizeCustomDomain(raw);
  if (!domain || domain.length < 4 || domain.length > 253) {
    return { ok: false, error: "Enter a valid domain or subdomain (for example, samsuccession.com or succession.ghipps.com)." };
  }
  if (domain === PLATFORM_BASE_DOMAIN || domain.endsWith(`.${PLATFORM_BASE_DOMAIN}`)) {
    return {
      ok: false,
      error: `Domains under ${PLATFORM_BASE_DOMAIN} are configured in the Subdomain section rather than Custom Domain.`,
    };
  }
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some((part) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))) {
    return { ok: false, error: "Invalid domain format. Use only letters, numbers, hyphens, and dots (e.g. succession.ghipps.com)." };
  }
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || /^\d+$/.test(tld)) {
    return { ok: false, error: "Domain must end with a valid top-level domain (such as .com, .org, .co.uk, or .com.gh)." };
  }
  // Treat common two-part public suffixes (.com.gh, .co.uk, .org.gh, .edu.gh, .gov.gh, .com.ng, .co.ke, .co.za) as apex when 3 labels
  const twoPartTlds = new Set(["com.gh", "org.gh", "edu.gh", "gov.gh", "co.uk", "org.uk", "com.ng", "co.ke", "co.za", "com.au"]);
  const lastTwo = `${labels[labels.length - 2]}.${tld}`;
  const isApex = labels.length === 2 || (labels.length === 3 && twoPartTlds.has(lastTwo));
  const subLabels = isApex ? [] : labels.slice(0, twoPartTlds.has(lastTwo) ? labels.length - 3 : labels.length - 2);
  const label = isApex ? "@" : subLabels.join(".");
  return { ok: true, domain, isApex, label };
}

export function buildDnsRecordsForDomain(
  domain: string,
  verificationToken: string,
  serverIp = PLATFORM_ORIGIN_IP,
): DnsRecordItem[] {
  const check = validateCustomDomain(domain);
  if (!check.ok) return [];
  const txtValue = `tha-verify=${verificationToken}`;
  if (check.isApex) {
    return [
      {
        id: "dns-a-apex",
        type: "A",
        host: "@",
        value: serverIp,
        ttl: "Auto / 3600",
        purpose: `Points apex domain (${check.domain}) to TechHubAfrica managed servers`,
        verified: false,
      },
      {
        id: "dns-cname-www",
        type: "CNAME",
        host: "www",
        value: PLATFORM_CNAME_TARGET,
        ttl: "Auto / 3600",
        purpose: `Routes www.${check.domain} to ${PLATFORM_CNAME_TARGET}`,
        verified: false,
      },
      {
        id: "dns-txt-verify",
        type: "TXT",
        host: "_aegis-verify",
        value: txtValue,
        ttl: "Auto / 300",
        purpose: "Confirms domain ownership for automatic SSL & routing activation",
        verified: false,
      },
    ];
  }
  return [
    {
      id: "dns-cname-sub",
      type: "CNAME",
      host: check.label,
      value: PLATFORM_CNAME_TARGET,
      ttl: "Auto / 3600",
      purpose: `Points ${check.domain} to TechHubAfrica managed platform (${PLATFORM_CNAME_TARGET})`,
      verified: false,
    },
    {
      id: "dns-txt-verify",
      type: "TXT",
      host: `_aegis-verify.${check.label}`,
      value: txtValue,
      ttl: "Auto / 300",
      purpose: "Confirms subdomain ownership for automatic SSL & routing activation",
      verified: false,
    },
  ];
}

export function defaultWhiteLabelConfig(): WhiteLabelConfig {
  return {
    serviceModel: "managed_service",
    domainMode: "techhub_subdomain",
    subdomainSlug: "",
    customDomain: "",
    dnsStatus: "not_configured",
    sslStatus: "pending",
    dnsRecords: [],
    hidePlatformBranding: false,
    customPortalTitle: "",
    customLoginHeadline: "",
    customSupportEmail: "",
    customFooterText: "",
  };
}

/**
 * Checks whether an incoming HTTP host matches this tenant's configured
 * branded subdomain (<slug>.techhubafrica.org) or custom domain.
 */
export function matchWhiteLabelHost(
  snapshot: Snapshot,
  rawHost: string | null | undefined,
): { matched: true; kind: "subdomain" | "custom_domain"; host: string; config: WhiteLabelConfig } | { matched: false } {
  const host = normalizeCustomDomain(rawHost ?? "");
  if (!host || host === PLATFORM_DEFAULT_HOST || host === `www.${PLATFORM_DEFAULT_HOST}` || host === "localhost" || host === "127.0.0.1") {
    return { matched: false };
  }
  const wl = snapshot.tenant.settings?.whiteLabel;
  if (!wl) return { matched: false };

  const customDomain = normalizeCustomDomain(wl.customDomain ?? "");
  if (customDomain && (host === customDomain || host === `www.${customDomain}`)) {
    return { matched: true, kind: "custom_domain", host, config: wl };
  }

  const slug = normalizeSubdomainSlug(wl.subdomainSlug ?? "");
  if (slug && host === `${slug}.${PLATFORM_BASE_DOMAIN}`) {
    return { matched: true, kind: "subdomain", host, config: wl };
  }

  return { matched: false };
}
