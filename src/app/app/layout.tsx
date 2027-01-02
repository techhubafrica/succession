import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Shell } from "@/components/workspace/shell";
import { PendingApprovalGate } from "@/components/workspace/pending-approval-gate";
import { WorkspaceProvider } from "@/components/workspace/state";
import { isAccountExpired, redactForPlatform, resolvePlatformConfig, sanitizeSnapshotForClient } from "@/lib/suite";
import { techHubMetadata } from "@/lib/seo";
import { getSession } from "@/lib/session";
import { readStoreCached } from "@/lib/store";
import { readPaymentConfig } from "@/lib/payment-store";
import { resolvePlanForTenant } from "@/lib/payment-types";

export const dynamic = "force-dynamic";

async function currentRequestSurface(): Promise<"platform" | "workspace"> {
  const hdrs = await headers();
  const pathname = hdrs.get("x-aegis-pathname") ?? "";
  return pathname.startsWith("/app/platform") ? "platform" : "workspace";
}

export async function generateMetadata(): Promise<Metadata> {
  const surface = await currentRequestSurface();
  const [session, stored] = await Promise.all([getSession(surface), readStoreCached()]);
  const wl = stored.tenant.settings?.whiteLabel;
  const orgName = stored.tenant.brand.brandName || stored.tenant.name || "Workspace";
  if (session?.role !== "super_admin" && wl && (wl.hidePlatformBranding || wl.customPortalTitle?.trim())) {
    const title = wl.customPortalTitle?.trim() || `${orgName} · Dashboard`;
    return {
      title: wl.hidePlatformBranding ? { absolute: title } : title,
      description: `${orgName} succession planning, performance, and talent governance dashboard.`,
    };
  }
  return techHubMetadata({
    title: surface === "platform" ? "Platform Control" : `${orgName} · Dashboard`,
    ogTitle: "TechHubAfrica — Workspace Dashboard",
    description: "TechHubAfrica workspace dashboard for succession planning, performance management, task tracking, and leave governance.",
  });
}

export default async function Layout({ children }: { children: React.ReactNode }) {
  const surface = await currentRequestSurface();
  const session = await getSession(surface);
  if (!session) redirect(surface === "platform" ? "/admin" : "/login");
  if (surface === "platform" && session.role !== "super_admin") {
    redirect("/admin");
  }
  if (surface === "workspace" && session.role === "super_admin") {
    redirect("/app/platform");
  }

  const [stored, paymentCfg] = await Promise.all([readStoreCached(), readPaymentConfig()]);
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
    redirect("/api/auth/logout?surface=platform&next=/admin");
  }

  // Server-side inactivity timeout guard (handles closed/suspended browser tabs returning later)
  const platCfg = resolvePlatformConfig(stored.platformConfig);
  const idleLimitMs = platCfg.idleTimeoutMinutes * 60 * 1000;
  if (typeof session.lastActive === "number" && Date.now() - session.lastActive > idleLimitMs + 30_000) {
    redirect(`/api/auth/logout?surface=${surface}&timeout=1`);
  }
  const snapshot = session.role === "super_admin" ? redactForPlatform(stored, session.id) : stored;
  const account = snapshot.users.find((user) => user.id === session.id);
  const linked = account?.personId ? snapshot.people.find((person) => person.id === account.personId) : undefined;
  const accountExpired = isAccountExpired(account);
  const sessionRevoked = typeof account?.sessionVersion === "number" && (session.sv ?? 0) < account.sessionVersion;
  if (!account || account.blocked || accountExpired || linked?.status === "separated" || sessionRevoked) {
    redirect(
      accountExpired
        ? `/api/auth/logout?surface=${surface}&next=/login?expired=1`
        : `/api/auth/logout?surface=${surface}&next=/login?closed=1`,
    );
  }
  if (account.joinApprovalStatus === "rejected") {
    redirect(`/api/auth/logout?surface=${surface}&next=/login?rejected=1`);
  }
  const effectiveSession = {
    ...session,
    role: account.role,
    personId: account.personId,
    displayName: account.displayName,
    ...(account.linkedOrgId && !account.platformRole ? { orgId: account.linkedOrgId } : {}),
  };
  if (
    account.joinApprovalStatus === "pending" &&
    effectiveSession.role !== "super_admin" &&
    !effectiveSession.impersonation
  ) {
    const requestedOrg =
      snapshot.platformOrgs?.find((o) => o.id === account.linkedOrgId) ??
      snapshot.platformOrgs?.[0];
    const requestedOrgName =
      account.pendingOrgName ||
      requestedOrg?.name ||
      snapshot.tenant.brand.brandName ||
      snapshot.tenant.name ||
      "your organisation";
    return (
      <PendingApprovalGate
        displayName={account.displayName}
        email={account.email}
        username={account.username}
        orgName={requestedOrgName}
        orgLogoUrl={requestedOrg?.logoUrl || snapshot.tenant.brand.logoDataUrl}
        jobTitle={account.pendingJobTitle}
        requestedAt={account.joinRequestedAt}
      />
    );
  }
  const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const targetOrgId = account.linkedOrgId === "ten-meridian" ? "org-meridian" : account.linkedOrgId;
  const matchedOrg =
    (targetOrgId ? snapshot.platformOrgs?.find((o) => o.id === targetOrgId) : undefined) ??
    snapshot.platformOrgs?.find((o) => o.id === primaryOrgId || o.id === snapshot.tenant.id);
  if (effectiveSession.role !== "super_admin" && !effectiveSession.impersonation && !account.isTestAccount) {
    if (matchedOrg?.status === "suspended") {
      redirect(`/api/auth/logout?surface=workspace&next=/login?closed=1`);
    }
    if (matchedOrg?.status === "pending" && effectiveSession.role === "institution_admin") {
      redirect("/subscribe");
    }
  }
  const activePlan = resolvePlanForTenant(paymentCfg.plans, matchedOrg?.plan || stored.tenant.plan);
  const safeSnapshot = sanitizeSnapshotForClient(snapshot, effectiveSession);
  return (
    <WorkspaceProvider snapshot={safeSnapshot} user={effectiveSession} activePlan={activePlan}>
      <Shell>{children}</Shell>
    </WorkspaceProvider>
  );
}
