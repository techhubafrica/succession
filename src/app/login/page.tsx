import type { Metadata } from "next";
import { LoginView } from "@/components/auth/login-view";
import { buildPortalProfile, type PortalProfile } from "@/lib/portal";
import { readStore } from "@/lib/store";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ portal?: string; next?: string; user?: string; closed?: string }> }) {
  const params = await searchParams;
  let username = params.user ?? "";
  let portal: PortalProfile | undefined;
  let closed = params.closed === "1";
  if (params.portal) {
    const snapshot = await readStore();
    const account = snapshot.users.find((item) => item.portalCode === params.portal);
    if (account) {
      username = account.username;
      portal = buildPortalProfile(snapshot, account);
      if (portal.blocked) closed = true;
    }
  }
  const next = params.next?.startsWith("/app") ? params.next : "/app";
  return <LoginView initialUsername={username} nextPath={next} closed={closed} portal={portal} />;
}
