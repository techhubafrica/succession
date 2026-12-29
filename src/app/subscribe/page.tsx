import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SubscribeView } from "@/components/billing/subscribe-view";
import { getSession } from "@/lib/session";
import { readStore } from "@/lib/store";
import { readPaymentConfig } from "@/lib/payment-store";
import { toPublicBillingSummary } from "@/lib/payment-types";

export const metadata: Metadata = { title: "Choose Subscription Plan" };
export const dynamic = "force-dynamic";

export default async function SubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/register");
  if (session.role === "super_admin") redirect("/app/platform");

  const [snapshot, paymentCfg, params] = await Promise.all([
    readStore(),
    readPaymentConfig(),
    searchParams,
  ]);

  const user = snapshot.users.find((u) => u.id === session.id);
  const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const org = snapshot.platformOrgs?.find((o) => o.id === primaryOrgId || o.id === snapshot.tenant.id);
  const orgName = org?.name || snapshot.tenant.brand?.brandName || snapshot.tenant.name || "Your Organisation";
  const nextPath = typeof params?.next === "string" && params.next.startsWith("/app") ? params.next : "/app";

  return (
    <SubscribeView
      billing={toPublicBillingSummary(paymentCfg, { includeHidden: true })}
      userName={user?.displayName || session.displayName}
      userEmail={user?.email || snapshot.tenant.settings?.contactEmail || ""}
      orgName={orgName}
      orgId={org?.id || snapshot.tenant.id}
      nextPath={nextPath}
    />
  );
}
