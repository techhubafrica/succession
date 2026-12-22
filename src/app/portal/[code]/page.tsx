import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginView } from "@/components/auth/login-view";
import { PlatformLoginView } from "@/components/auth/platform-login-view";
import { findPortalProfile } from "@/lib/portal";
import { readStore } from "@/lib/store";
import { resolvePlatformConfig } from "@/lib/suite";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const snapshot = await readStore();
  const profile = findPortalProfile(snapshot, code);
  if (!profile) return { title: "Sign in" };
  const pageTitle = profile.isPlatform
    ? `System Admin · ${profile.displayName}`
    : profile.isOrgPortal
      ? `${profile.orgName} · Sign in`
      : `${profile.orgName}'s ${profile.roleLabel} · ${profile.displayName}`;
  const description = profile.isPlatform
    ? `TechHubAfrica Control Plane sign-in portal for ${profile.displayName}.`
    : `Secure sign-in portal for ${profile.orgName}, powered by TechHubAfrica.`;
  return {
    title: pageTitle,
    description,
    openGraph: {
      type: "website",
      siteName: "TechHubAfrica",
      title: `${pageTitle} · TechHubAfrica`,
      description,
      images: [
        {
          url: "/brand/og-techhubafrica.jpg",
          width: 1200,
          height: 630,
          alt: "TechHubAfrica — Aegis Succession, Performance & Leave Platform",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${pageTitle} · TechHubAfrica`,
      description,
      images: ["/brand/og-techhubafrica.jpg"],
    },
  };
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
  const snapshot = await readStore();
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
