import type { Metadata } from "next";

export const SITE_URL = "https://succession.techhubafrica.org";
export const OG_IMAGE_URL = `${SITE_URL}/brand/og-techhubafrica.jpg?v=3`;
export const BRAND_ICON_URL = `${SITE_URL}/brand/techhubafrica-icon.jpg?v=3`;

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
