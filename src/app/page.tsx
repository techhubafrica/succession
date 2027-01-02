import type { Metadata } from "next";
import { headers } from "next/headers";
import { Home } from "@/components/marketing/home";
import { PublicShell } from "@/components/marketing/chrome";
import { LoginView } from "@/components/auth/login-view";
import { buildOrgPortalProfile } from "@/lib/portal";
import { readStoreCached } from "@/lib/store";
import { matchWhiteLabelHost } from "@/lib/white-label";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  const snapshot = await readStoreCached();
  const matched = matchWhiteLabelHost(snapshot, host);
  if (!matched.matched) return {};

  const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name || "Organisation";
  const title = matched.config.customPortalTitle?.trim() || `${orgName} Succession Portal`;
  return {
    title: matched.config.hidePlatformBranding ? { absolute: title } : title,
    description: matched.config.customLoginHeadline?.trim() || `Sign in to ${orgName}.`,
  };
}

export default async function Page() {
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  const snapshot = await readStoreCached();
  const matched = matchWhiteLabelHost(snapshot, host);

  if (matched.matched) {
    const portal = buildOrgPortalProfile(snapshot, undefined, {
      codeOverride: matched.config.subdomainSlug || undefined,
      hostOverride: matched.host,
    });
    return <LoginView nextPath="/app" portal={portal} />;
  }

  return (
    <PublicShell>
      <Home />
    </PublicShell>
  );
}
