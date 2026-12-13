import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PlatformLoginView } from "@/components/auth/platform-login-view";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "System Admin Sign-in" };
export const dynamic = "force-dynamic";

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const session = await getSession();
  const params = await searchParams;
  const next = params.next?.startsWith("/app/platform") ? params.next : "/app/platform";
  if (session?.role === "super_admin") {
    redirect(next);
  }
  return <PlatformLoginView nextPath={next} />;
}
