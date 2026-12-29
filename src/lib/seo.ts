import type { Metadata } from "next";

export const SITE_URL = "https://succession.techhubafrica.org";
export const OG_IMAGE_URL = `${SITE_URL}/brand/og-techhubafrica.jpg?v=4`;
export const BRAND_ICON_URL = `${SITE_URL}/brand/techhubafrica-icon.jpg?v=4`;

const ALLOWED_PROD_HOSTS = new Set<string>([
  "succession.techhubafrica.org",
  "www.succession.techhubafrica.org",
]);

function allowedHosts(): Set<string> {
  const set = new Set(ALLOWED_PROD_HOSTS);
  for (const raw of [process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (!raw) continue;
    try {
      set.add(new URL(raw).host.toLowerCase());
    } catch {
      // ignore invalid env url
    }
  }
  for (const extra of (process.env.WHITE_LABEL_DOMAINS || "").split(",")) {
    const clean = extra.trim().toLowerCase().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
    if (clean) set.add(clean);
  }
  return set;
}

/** Canonical server-controlled application origin (never accepts untrusted client input). */
export function canonicalAppOrigin(): string {
  const envUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
  return SITE_URL;
}

function isAllowedProdHost(host: string | undefined, allowed: Set<string>): boolean {
  if (!host) return false;
  if (allowed.has(host)) return true;
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.techhubafrica\.org$/i.test(host)) return true;
  return false;
}

export function publicOriginFromRequest(request: { headers: Headers; url: string }): string {
  const allowed = allowedHosts();
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim().toLowerCase();
  const hostHeader = request.headers.get("host")?.split(",")[0]?.trim().toLowerCase();

  // Only accept explicitly allowlisted hosts or *.techhubafrica.org subdomains to prevent Host Header Injection
  const matchedHost =
    (isAllowedProdHost(fwdHost, allowed) ? fwdHost : undefined) ||
    (isAllowedProdHost(hostHeader, allowed) ? hostHeader : undefined);

  if (matchedHost) {
    const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    const proto = fwdProto === "http" || fwdProto === "https" ? fwdProto : "https";
    return `${proto}://${matchedHost}`;
  }

  if (process.env.NODE_ENV === "production") {
    return canonicalAppOrigin();
  }

  // In local development, allow localhost / 127.0.0.1
  const localHost = hostHeader && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader) ? hostHeader : undefined;
  if (localHost) return `http://${localHost}`;
  try {
    return new URL(request.url).origin;
  } catch {
    return canonicalAppOrigin();
  }
}

export function techHubMetadata(options: {
  title: string;
  ogTitle?: string;
  description?: string;
}): Metadata {
  const ogTitle = options.ogTitle ?? options.title;
  const description =
    options.description ??
    "Workforce Development & Continuity by TechHubAfrica — Succession planning, performance management, task tracking, and leave governance for every institution.";
  return {
    title: options.title,
    description,
    openGraph: {
      type: "website",
      siteName: "Workforce Development & Continuity · TechHubAfrica",
      title: ogTitle,
      description,
      images: [
        {
          url: OG_IMAGE_URL,
          secureUrl: OG_IMAGE_URL,
          width: 1200,
          height: 630,
          type: "image/jpeg",
          alt: "Workforce Development & Continuity — TechHubAfrica",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      images: [OG_IMAGE_URL],
    },
  };
}
