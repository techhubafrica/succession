import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginView } from "@/components/auth/login-view";
import { PlatformLoginView } from "@/components/auth/platform-login-view";
import { findPortalProfile } from "@/lib/portal";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const snapshot = await readStore();
  const profile = findPortalProfile(snapshot, code);
  if (!profile) return { title: "Sign in" };
  return {
    title: profile.isPlatform
      ? `System Admin · ${profile.displayName}`
      : profile.isOrgPortal
        ? `${profile.orgName} · Sign in`
        : `${profile.orgName}'s ${profile.roleLabel} · ${profile.displayName}`,
  };
}

export default async function PortalPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const snapshot = await readStore();
  const profile = findPortalProfile(snapshot, code);
  if (!profile) redirect("/login");
  if (profile.isPlatform) {
    return (
      <PlatformLoginView
        nextPath="/app/platform"
        welcomeName={profile.displayName}
        welcomeRole={profile.roleLabel}
        portalCode={profile.code}
      />
    );
  }
  return (
    <LoginView
      nextPath="/app"
      closed={Boolean(profile.blocked)}
      expired={Boolean(profile.expired)}
      portal={profile}
    />
  );
}
