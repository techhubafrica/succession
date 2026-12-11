import type { Metadata } from "next";
import { PlatformLoginView } from "@/components/auth/platform-login-view";

export const metadata: Metadata = { title: "Control Plane Sign-in" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const next = params.next?.startsWith("/app/platform") ? params.next : "/app/platform";
  return <PlatformLoginView nextPath={next} />;
}
