import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PlatformLoginView } from "@/components/auth/platform-login-view";
import { techHubMetadata } from "@/lib/seo";
import { getSession } from "@/lib/session";
import { readStore } from "@/lib/store";

export const metadata: Metadata = techHubMetadata({
  title: "Control Plane Sign-in",
  ogTitle: "TechHubAfrica — Control Plane Sign-in",
  description: "Sign in to the TechHubAfrica Control Plane.",
});
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; timeout?: string }> }) {
  const session = await getSession("platform");
  const params = await searchParams;
  const next = params.next?.startsWith("/app/platform") ? params.next : "/app/platform";
  if (session?.role === "super_admin") {
    const stored = await readStore();
    const user = stored.users.find((u) => u.id === session.id);
    if (user?.platformRole && !user.blocked) {
      redirect(next);
    }
  }
  return <PlatformLoginView nextPath={next} timedOut={params.timeout === "1"} />;
}
