import type { Metadata } from "next";
import { LoginView } from "@/components/auth/login-view";
import { readStore } from "@/lib/store";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ portal?: string; next?: string; user?: string; closed?: string }> }) {
  const params = await searchParams;
  let username = params.user ?? "";
  if (params.portal) {
    const snapshot = await readStore();
    username = snapshot.users.find((account) => account.portalCode === params.portal)?.username ?? username;
  }
  const next = params.next?.startsWith("/app") ? params.next : "/app";
  return <LoginView initialUsername={username} nextPath={next} closed={params.closed === "1"} />;
}
