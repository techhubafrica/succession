import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Shell } from "@/components/workspace/shell";
import { WorkspaceProvider } from "@/components/workspace/state";
import { isAccountExpired, redactForPlatform, resolvePlatformConfig, sanitizeSnapshotForClient } from "@/lib/suite";
import { techHubMetadata } from "@/lib/seo";
import { getSession } from "@/lib/session";
import { readStore } from "@/lib/store";
import { readPaymentConfig } from "@/lib/payment-store";
import { resolvePlanForTenant } from "@/lib/payment-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = techHubMetadata({
  title: "Dashboard",
  ogTitle: "TechHubAfrica — Workspace Dashboard",
  description: "TechHubAfrica workspace dashboard for succession planning, performance management, task tracking, and leave governance.",
});

export default async function Layout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [stored, paymentCfg] = await Promise.all([readStore(), readPaymentConfig()]);
  const signedIn = stored.users.find((user) => user.id === session.id);

  // Validate active consent-gated assisted support impersonation
  // (Never mutate cookies inside an RSC layout — redirect to a Route Handler instead.)
  if (session.impersonation) {
    const ticket = stored.tickets.find((t) => t.id === session.impersonation?.ticketId);
    const req = ticket?.accessRequest;
    const expired = !req || !req.expiresAt || new Date(req.expiresAt).getTime() <= Date.now();
    const stillValid = Boolean(req && req.id === session.impersonation.accessRequestId && req.status === "active" && !expired);
    if (!stillValid) {
      redirect("/api/auth/end-impersonation");
    }
  }

  if (session.role === "super_admin" && (!signedIn?.platformRole || signedIn.blocked)) {
    redirect("/api/auth/logout?next=/admin");
  }

  // Server-side inactivity timeout guard (handles closed/suspended browser tabs returning later)
  const platCfg = resolvePlatformConfig(stored.platformConfig);
  const idleLimitMs = platCfg.idleTimeoutMinutes * 60 * 1000;
  if (typeof session.lastActive === "number" && Date.now() - session.lastActive > idleLimitMs + 30_000) {
    redirect("/api/auth/logout?timeout=1");
  }
  const snapshot = session.role === "super_admin" ? redactForPlatform(stored) : stored;
  const account = snapshot.users.find((user) => user.id === session.id);
  const linked = snapshot.people.find((person) => person.id === session.personId);
  const accountExpired = isAccountExpired(account);
  if (!account || account.blocked || accountExpired || linked?.status === "separated") {
    redirect(accountExpired ? "/api/auth/logout?next=/login?expired=1" : "/api/auth/logout?next=/login?closed=1");
  }
  if (session.role === "institution_admin" && !session.impersonation && !account.isTestAccount) {
    const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
    const primaryOrg = snapshot.platformOrgs?.find((o) => o.id === primaryOrgId || o.id === snapshot.tenant.id);
    if (primaryOrg?.status === "pending") {
      redirect("/subscribe");
    }
  }
  const activePlan = resolvePlanForTenant(paymentCfg.plans, stored.tenant.plan);
  const safeSnapshot = sanitizeSnapshotForClient(snapshot, session);
  return (
    <WorkspaceProvider snapshot={safeSnapshot} user={session} activePlan={activePlan}>
      <Shell>{children}</Shell>
    </WorkspaceProvider>
  );
}
