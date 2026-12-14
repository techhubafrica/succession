import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginView } from "@/components/auth/login-view";
import { PlatformLoginView } from "@/components/auth/platform-login-view";
import { buildPortalProfile } from "@/lib/portal";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const snapshot = await readStore();
  const account = snapshot.users.find((user) => user.portalCode === code);
  if (!account) return { title: "Sign in" };
  const profile = buildPortalProfile(snapshot, account);
  return {
    title: profile.isPlatform
      ? `System Admin · ${profile.displayName}`
      : `${profile.orgName}'s ${profile.roleLabel} · ${profile.displayName}`,
  };
}

export default async function PortalPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const snapshot = await readStore();
  const account = snapshot.users.find((user) => user.portalCode === code);
  if (!account) redirect("/login");
  const profile = buildPortalProfile(snapshot, account);
  if (profile.isPlatform) {
    return (
      <PlatformLoginView
        nextPath="/app/platform"
        initialUsername={profile.username}
        welcomeName={profile.displayName}
        welcomeRole={profile.roleLabel}
        portalCode={profile.code}
      />
    );
  }
  return (
    <LoginView
      initialUsername={profile.username}
      nextPath="/app"
      closed={Boolean(profile.blocked)}
      portal={profile}
    />
  );
}
