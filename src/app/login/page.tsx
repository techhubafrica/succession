import type { Metadata } from "next";
import { LoginView } from "@/components/auth/login-view";
import { findPortalProfile, type PortalProfile } from "@/lib/portal";
import { techHubMetadata } from "@/lib/seo";
import { readStore } from "@/lib/store";

export const metadata: Metadata = techHubMetadata({
  title: "Sign in",
  ogTitle: "TechHubAfrica — Workspace Dashboard Sign-in",
  description: "Sign in to your TechHubAfrica succession planning, performance, and leave management dashboard.",
});
export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ portal?: string; next?: string; closed?: string; expired?: string; timeout?: string; joined?: string; username?: string }>;
}) {
  const params = await searchParams;
  let portal: PortalProfile | undefined;
  let closed = params.closed === "1";
  let expired = params.expired === "1";
  const timedOut = params.timeout === "1";
  const joined = params.joined === "1";
  const prefillUsername = params.username?.trim() || "";
  if (params.portal) {
    const snapshot = await readStore();
    const matched = findPortalProfile(snapshot, params.portal);
    if (matched) {
      portal = matched;
      if (portal.expired) expired = true;
      if (portal.blocked) closed = true;
    }
  }
  const next = params.next?.startsWith("/app") ? params.next : "/app";
  return (
    <LoginView
      nextPath={next}
      closed={closed}
      expired={expired}
      timedOut={timedOut}
      joined={joined}
      prefillUsername={prefillUsername}
      portal={portal}
    />
  );
}
