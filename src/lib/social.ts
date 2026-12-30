export type SocialPlatformId =
  | "whatsapp"
  | "facebook"
  | "linkedin"
  | "youtube"
  | "instagram"
  | "x"
  | "tiktok"
  | "threads"
  | "telegram"
  | "github"
  | "pinterest"
  | "discord"
  | "website";

export type SocialLink = {
  id: string;
  url: string;
  label?: string;
  platform?: SocialPlatformId;
  enabled?: boolean;
};

export type PublicContactInfo = {
  phones: string[];
  email: string;
  address: string;
};

export type SocialPlatformMeta = {
  id: SocialPlatformId;
  name: string;
  color: string;
};

export const SOCIAL_PLATFORM_META: Record<SocialPlatformId, SocialPlatformMeta> = {
  whatsapp: { id: "whatsapp", name: "WhatsApp", color: "#25D366" },
  facebook: { id: "facebook", name: "Facebook", color: "#1877F2" },
  linkedin: { id: "linkedin", name: "LinkedIn", color: "#0A66C2" },
  youtube: { id: "youtube", name: "YouTube", color: "#FF0000" },
  instagram: { id: "instagram", name: "Instagram", color: "#E4405F" },
  x: { id: "x", name: "X (Twitter)", color: "#14171A" },
  tiktok: { id: "tiktok", name: "TikTok", color: "#111111" },
  threads: { id: "threads", name: "Threads", color: "#111111" },
  telegram: { id: "telegram", name: "Telegram", color: "#229ED9" },
  github: { id: "github", name: "GitHub", color: "#24292F" },
  pinterest: { id: "pinterest", name: "Pinterest", color: "#E60023" },
  discord: { id: "discord", name: "Discord", color: "#5865F2" },
  website: { id: "website", name: "Website", color: "#D76909" },
};

export const DEFAULT_PUBLIC_CONTACT: PublicContactInfo = {
  phones: ["+233 550 425 321", "+1 (973) 216-7869"],
  email: "info@techhubafrica.org",
  address: "48 IPS Road — East Legon, Accra, Ghana",
};

export const DEFAULT_SOCIAL_LINKS: SocialLink[] = [
  {
    id: "soc-whatsapp",
    url: "https://www.whatsapp.com/channel/0029Vb5t0vZGpLHSbGtLzU2S",
    label: "WhatsApp",
    platform: "whatsapp",
    enabled: true,
  },
  {
    id: "soc-facebook",
    url: "https://www.facebook.com/people/Tech-Hub-Africa/61558147625486/",
    label: "Facebook",
    platform: "facebook",
    enabled: true,
  },
  {
    id: "soc-linkedin",
    url: "https://www.linkedin.com/company/tech-hub-africa-llc/",
    label: "LinkedIn",
    platform: "linkedin",
    enabled: true,
  },
  {
    id: "soc-youtube",
    url: "https://www.youtube.com/@TechHubAfricallc",
    label: "YouTube",
    platform: "youtube",
    enabled: true,
  },
];

export function normalizeSocialUrl(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return "";
}

export function detectSocialPlatform(rawUrl: string): SocialPlatformMeta {
  const normalized = normalizeSocialUrl(rawUrl);
  let host = "";
  try {
    if (normalized) {
      host = new URL(normalized).hostname.toLowerCase().replace(/^www\.|^m\./, "");
    }
  } catch {
    host = String(rawUrl || "").toLowerCase();
  }

  if (host === "wa.me" || host.includes("whatsapp.com")) return SOCIAL_PLATFORM_META.whatsapp;
  if (host === "fb.com" || host === "fb.me" || host.includes("facebook.com")) return SOCIAL_PLATFORM_META.facebook;
  if (host.includes("linkedin.com") || host === "lnkd.in") return SOCIAL_PLATFORM_META.linkedin;
  if (host === "youtu.be" || host.includes("youtube.com")) return SOCIAL_PLATFORM_META.youtube;
  if (host.includes("instagram.com") || host === "instagr.am") return SOCIAL_PLATFORM_META.instagram;
  if (host === "x.com" || host.includes("twitter.com")) return SOCIAL_PLATFORM_META.x;
  if (host.includes("tiktok.com")) return SOCIAL_PLATFORM_META.tiktok;
  if (host.includes("threads.net") || host.includes("threads.com")) return SOCIAL_PLATFORM_META.threads;
  if (host === "t.me" || host.includes("telegram.me") || host.includes("telegram.org")) return SOCIAL_PLATFORM_META.telegram;
  if (host.includes("github.com")) return SOCIAL_PLATFORM_META.github;
  if (host.includes("pinterest.com") || host === "pin.it") return SOCIAL_PLATFORM_META.pinterest;
  if (host.includes("discord.gg") || host.includes("discord.com")) return SOCIAL_PLATFORM_META.discord;
  return SOCIAL_PLATFORM_META.website;
}

export function sanitizeSocialLinks(links?: SocialLink[]): SocialLink[] {
  if (!Array.isArray(links)) return DEFAULT_SOCIAL_LINKS;
  const out: SocialLink[] = [];
  for (let i = 0; i < links.length; i++) {
    const item = links[i];
    if (!item || typeof item !== "object") continue;
    const url = normalizeSocialUrl(item.url);
    if (!url) continue;
    const meta = detectSocialPlatform(url);
    out.push({
      id: item.id?.trim() || `soc-${meta.id}-${i + 1}`,
      url,
      label: item.label?.trim() || meta.name,
      platform: meta.id,
      enabled: item.enabled !== false,
    });
  }
  return out;
}

export function sanitizePublicContact(contact?: Partial<PublicContactInfo>): PublicContactInfo {
  const phones = Array.isArray(contact?.phones)
    ? contact.phones.map((p) => String(p || "").trim()).filter(Boolean)
    : DEFAULT_PUBLIC_CONTACT.phones;
  const email = contact?.email?.trim() || DEFAULT_PUBLIC_CONTACT.email;
  const address = contact?.address?.trim() || DEFAULT_PUBLIC_CONTACT.address;
  return {
    phones: phones.length ? phones : DEFAULT_PUBLIC_CONTACT.phones,
    email,
    address,
  };
}

export function telHrefFor(phone: string): string {
  const cleaned = String(phone || "").replace(/[^\d+]/g, "");
  return `tel:${cleaned}`;
}

export type PublicSiteContent = {
  brandTitle: string;
  brandSubtitle: string;
  announcementEnabled: boolean;
  announcementText: string;
  heroBadge: string;
  heroHeadlineLine1: string;
  heroHeadlineLine2: string;
  heroSubheadline: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  trustBarTitle: string;
  suiteKicker: string;
  suiteTitle: string;
  suiteSubtitle: string;
  morphKicker: string;
  morphTitle: string;
  morphSubtitle: string;
  pricingTitle: string;
  pricingSubtitle: string;
  finalCtaTitle: string;
  finalCtaBody: string;
  finalCtaPrimary: string;
  finalCtaSecondary: string;
  footerTagline: string;
};

export const DEFAULT_PUBLIC_CONTENT: PublicSiteContent = {
  brandTitle: "Workforce Development & Continuity",
  brandSubtitle: "TechHubAfrica",
  announcementEnabled: false,
  announcementText: "",
  heroBadge: "Succession Planning & Workforce Continuity Platform",
  heroHeadlineLine1: "Build leadership that lasts.",
  heroHeadlineLine2: "Never leave a strategic role uncovered.",
  heroSubheadline:
    "Identify high-potential successors across departments, assess competency readiness, close development gaps, and govern every approval and handover from one unified platform.",
  heroPrimaryCta: "Start Free Trial",
  heroSecondaryCta: "Explore Live Preview",
  trustBarTitle: "Built for regulated institutions. Trusted by design.",
  suiteKicker: "The Operating Suite",
  suiteTitle: "Five rooms. One operating picture.",
  suiteSubtitle:
    "Everything you need to map readiness, cascade goals, and ensure zero-gap coverage when it matters most.",
  morphKicker: "Live Industry Morph",
  morphTitle: "The same product. A different institution.",
  morphSubtitle:
    "Colours, type, radius and words come from the industry pack. Click any sector below to watch Workforce Development & Continuity morph instantly into your world.",
  pricingTitle: "Start on the sample. Grow into the institution.",
  pricingSubtitle:
    "Flexible subscription plans with local (Ghana Cedis / Mobile Money) and foreign-currency checkout.",
  finalCtaTitle: "Put a name next to every critical chair.",
  finalCtaBody:
    "Create your institution's workspace in under two minutes or book a guided walkthrough with TechHubAfrica.",
  finalCtaPrimary: "Start Free Trial",
  finalCtaSecondary: "Sign In To Workspace",
  footerTagline:
    "Workforce Development & Continuity keeps a human in the loop. The system drafts. People decide.",
};

function cleanStr(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== "string") return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

export function sanitizePublicContent(input?: Partial<PublicSiteContent>): PublicSiteContent {
  if (!input || typeof input !== "object") return { ...DEFAULT_PUBLIC_CONTENT };
  return {
    brandTitle: cleanStr(input.brandTitle, DEFAULT_PUBLIC_CONTENT.brandTitle, 100),
    brandSubtitle: cleanStr(input.brandSubtitle, DEFAULT_PUBLIC_CONTENT.brandSubtitle, 60),
    announcementEnabled: Boolean(input.announcementEnabled),
    announcementText: typeof input.announcementText === "string" ? input.announcementText.trim().slice(0, 220) : "",
    heroBadge: cleanStr(input.heroBadge, DEFAULT_PUBLIC_CONTENT.heroBadge, 120),
    heroHeadlineLine1: cleanStr(input.heroHeadlineLine1, DEFAULT_PUBLIC_CONTENT.heroHeadlineLine1, 140),
    heroHeadlineLine2: cleanStr(input.heroHeadlineLine2, DEFAULT_PUBLIC_CONTENT.heroHeadlineLine2, 140),
    heroSubheadline: cleanStr(input.heroSubheadline, DEFAULT_PUBLIC_CONTENT.heroSubheadline, 420),
    heroPrimaryCta: cleanStr(input.heroPrimaryCta, DEFAULT_PUBLIC_CONTENT.heroPrimaryCta, 50),
    heroSecondaryCta: cleanStr(input.heroSecondaryCta, DEFAULT_PUBLIC_CONTENT.heroSecondaryCta, 50),
    trustBarTitle: cleanStr(input.trustBarTitle, DEFAULT_PUBLIC_CONTENT.trustBarTitle, 140),
    suiteKicker: cleanStr(input.suiteKicker, DEFAULT_PUBLIC_CONTENT.suiteKicker, 60),
    suiteTitle: cleanStr(input.suiteTitle, DEFAULT_PUBLIC_CONTENT.suiteTitle, 140),
    suiteSubtitle: cleanStr(input.suiteSubtitle, DEFAULT_PUBLIC_CONTENT.suiteSubtitle, 300),
    morphKicker: cleanStr(input.morphKicker, DEFAULT_PUBLIC_CONTENT.morphKicker, 60),
    morphTitle: cleanStr(input.morphTitle, DEFAULT_PUBLIC_CONTENT.morphTitle, 140),
    morphSubtitle: cleanStr(input.morphSubtitle, DEFAULT_PUBLIC_CONTENT.morphSubtitle, 360),
    pricingTitle: cleanStr(input.pricingTitle, DEFAULT_PUBLIC_CONTENT.pricingTitle, 140),
    pricingSubtitle: cleanStr(input.pricingSubtitle, DEFAULT_PUBLIC_CONTENT.pricingSubtitle, 300),
    finalCtaTitle: cleanStr(input.finalCtaTitle, DEFAULT_PUBLIC_CONTENT.finalCtaTitle, 140),
    finalCtaBody: cleanStr(input.finalCtaBody, DEFAULT_PUBLIC_CONTENT.finalCtaBody, 300),
    finalCtaPrimary: cleanStr(input.finalCtaPrimary, DEFAULT_PUBLIC_CONTENT.finalCtaPrimary, 50),
    finalCtaSecondary: cleanStr(input.finalCtaSecondary, DEFAULT_PUBLIC_CONTENT.finalCtaSecondary, 50),
    footerTagline: cleanStr(input.footerTagline, DEFAULT_PUBLIC_CONTENT.footerTagline, 260),
  };
}
