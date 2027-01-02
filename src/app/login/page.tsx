import type { Metadata } from "next";
import { headers } from "next/headers";
import { LoginView } from "@/components/auth/login-view";
import { buildOrgPortalProfile, findPortalProfile, type PortalProfile } from "@/lib/portal";
import { techHubMetadata } from "@/lib/seo";
import { readStoreCached } from "@/lib/store";
import { matchWhiteLabelHost } from "@/lib/white-label";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  const snapshot = await readStoreCached();
  const matched = matchWhiteLabelHost(snapshot, host);
  if (matched.matched) {
    const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name || "Organisation";
    const title = matched.config.customPortalTitle?.trim() || `${orgName} · Sign in`;
    return {
      title: matched.config.hidePlatformBranding ? { absolute: title } : title,
      description: matched.config.customLoginHeadline?.trim() || `Sign in to ${orgName}.`,
    };
  }
  return techHubMetadata({
    title: "Sign in",
    ogTitle: "TechHubAfrica — Workspace Dashboard Sign-in",
    description: "Sign in to your TechHubAfrica succession planning, performance, and leave management dashboard.",
  });
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ portal?: string; next?: string; closed?: string; expired?: string; rejected?: string; timeout?: string; joined?: string; username?: string }>;
}) {
  const [params, hdrs, snapshot] = await Promise.all([searchParams, headers(), readStoreCached()]);
  let portal: PortalProfile | undefined;
  let closed = params.closed === "1";
  let expired = params.expired === "1";
  const rejected = params.rejected === "1";
  const timedOut = params.timeout === "1";
  const joined = params.joined === "1";
  const prefillUsername = params.username?.trim() || "";
  if (params.portal) {
    const matched = findPortalProfile(snapshot, params.portal);
    if (matched) {
      portal = matched;
      if (portal.expired) expired = true;
      if (portal.blocked) closed = true;
    }
  } else {
    const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
    const wlMatch = matchWhiteLabelHost(snapshot, host);
    if (wlMatch.matched) {
      portal = buildOrgPortalProfile(snapshot, undefined, {
        codeOverride: wlMatch.config.subdomainSlug || undefined,
        hostOverride: wlMatch.host,
      });
    }
  }
  const next = params.next?.startsWith("/app") ? params.next : "/app";
  return (
    <LoginView
      nextPath={next}
      closed={closed}
      expired={expired}
      rejected={rejected}
      timedOut={timedOut}
      joined={joined}
      prefillUsername={prefillUsername}
      portal={portal}
    />
  );
}
