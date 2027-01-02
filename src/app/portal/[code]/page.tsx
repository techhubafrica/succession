import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginView } from "@/components/auth/login-view";
import { PlatformLoginView } from "@/components/auth/platform-login-view";
import { findPortalProfile } from "@/lib/portal";
import { techHubMetadata } from "@/lib/seo";
import { readStoreCached } from "@/lib/store";
import { resolvePlatformConfig } from "@/lib/suite";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const snapshot = await readStoreCached();
  const profile = findPortalProfile(snapshot, code);
  if (!profile) {
    return techHubMetadata({
      title: "TechHubAfrica · Sign in",
      ogTitle: "TechHubAfrica — Dashboard Sign-in",
    });
  }
  const wl = profile.whiteLabel;
  if (!profile.isPlatform && wl?.hidePlatformBranding) {
    const title = wl.portalTitle || `${profile.orgName} · Sign in`;
    return {
      title: { absolute: title },
      description: wl.loginHeadline || `Secure dashboard sign-in for ${profile.orgName}.`,
    };
  }
  const pageTitle = profile.isPlatform
    ? `System Admin · ${profile.displayName}`
    : profile.isOrgPortal
      ? wl?.portalTitle || `${profile.orgName} · Sign in`
      : `${profile.orgName}'s ${profile.roleLabel} · ${profile.displayName}`;
  const description = profile.isPlatform
    ? `TechHubAfrica Control Plane sign-in portal for ${profile.displayName}.`
    : `Secure dashboard sign-in for ${profile.displayName} (${profile.orgName}).`;
  return techHubMetadata({
    title: pageTitle,
    ogTitle: wl?.portalTitle || `TechHubAfrica · ${pageTitle}`,
    description,
  });
}

export default async function PortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ timeout?: string; joined?: string; username?: string }>;
}) {
  const [{ code }, qp] = await Promise.all([params, searchParams]);
  const timedOut = qp.timeout === "1";
  const joined = qp.joined === "1";
  const prefillUsername = qp.username?.trim() || "";
  const snapshot = await readStoreCached();
  const profile = findPortalProfile(snapshot, code);
  if (!profile) redirect("/login");
  const cfg = resolvePlatformConfig(snapshot.platformConfig);
  if (!profile.isPlatform && !cfg.features.publicPortalLinks) {
    redirect("/login");
  }
  if (profile.isPlatform) {
    return (
      <PlatformLoginView
        nextPath="/app/platform"
        welcomeName={profile.displayName}
        welcomeRole={profile.roleLabel}
        portalCode={profile.code}
        timedOut={timedOut}
      />
    );
  }
  return (
    <LoginView
      nextPath="/app"
      closed={Boolean(profile.blocked)}
      expired={Boolean(profile.expired)}
      timedOut={timedOut}
      joined={joined}
      prefillUsername={prefillUsername}
      portal={profile}
    />
  );
}
