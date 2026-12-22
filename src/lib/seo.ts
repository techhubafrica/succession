import type { Metadata } from "next";

export const SITE_URL = "https://succession.techhubafrica.org";
export const OG_IMAGE_URL = `${SITE_URL}/brand/og-techhubafrica.jpg?v=3`;
export const BRAND_ICON_URL = `${SITE_URL}/brand/techhubafrica-icon.jpg?v=3`;

export function publicOriginFromRequest(request: { headers: Headers; url: string }): string {
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const hostHeader = request.headers.get("host")?.split(",")[0]?.trim();
  const isLocal = (h?: string) => !h || /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(h);

  const chosenHost = !isLocal(fwdHost) ? fwdHost : !isLocal(hostHeader) ? hostHeader : undefined;
  if (chosenHost) {
    const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto = fwdProto === "http" || fwdProto === "https" ? fwdProto : "https";
    return `${proto}://${chosenHost}`;
  }
  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
  if (process.env.NODE_ENV === "production") return SITE_URL;
  try {
    return new URL(request.url).origin;
  } catch {
    return SITE_URL;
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
    "TechHubAfrica — Succession planning, performance management, task tracking, and leave governance for every institution.";
  return {
    title: options.title,
    description,
    openGraph: {
      type: "website",
      siteName: "TechHubAfrica",
      title: ogTitle,
      description,
      images: [
        {
          url: OG_IMAGE_URL,
          secureUrl: OG_IMAGE_URL,
          width: 1200,
          height: 630,
          type: "image/jpeg",
          alt: "TechHubAfrica — Succession, Performance & Leave Platform",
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
