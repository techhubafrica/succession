import { redirect } from "next/navigation";
import { Shell } from "@/components/workspace/shell";
import { WorkspaceProvider } from "@/components/workspace/state";
import { isAccountExpired, redactForPlatform } from "@/lib/suite";
import { clearSession, getSession, setSession } from "@/lib/session";
import { readStore } from "@/lib/store";
import { readPaymentConfig } from "@/lib/payment-store";
import { resolvePlanForTenant } from "@/lib/payment-types";

export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [stored, paymentCfg] = await Promise.all([readStore(), readPaymentConfig()]);
  const signedIn = stored.users.find((user) => user.id === session.id);

  // Validate active consent-gated assisted support impersonation
  if (session.impersonation) {
    const ticket = stored.tickets.find((t) => t.id === session.impersonation?.ticketId);
    const req = ticket?.accessRequest;
    const expired = !req || !req.expiresAt || new Date(req.expiresAt).getTime() <= Date.now();
    const stillValid = Boolean(req && req.id === session.impersonation.accessRequestId && req.status === "active" && !expired);
    if (!stillValid) {
      const admin = stored.users.find((u) => u.id === session.impersonation?.adminId && Boolean(u.platformRole) && !u.blocked);
      if (admin) {
        await setSession({
          id: admin.id,
          username: admin.username,
          displayName: admin.displayName,
          role: "super_admin",
          ...(session.impersonation.adminLoginOrigin ? { loginOrigin: session.impersonation.adminLoginOrigin } : {}),
        });
        redirect(`/app/platform/support?ticket=${session.impersonation.ticketId}`);
      }
      await clearSession();
      redirect("/admin");
    }
  }

  if (session.role === "super_admin" && (!signedIn?.platformRole || signedIn.blocked)) {
    await clearSession();
    redirect("/admin");
  }
  const snapshot = session.role === "super_admin" ? redactForPlatform(stored) : stored;
  const account = snapshot.users.find((user) => user.id === session.id);
  const linked = snapshot.people.find((person) => person.id === session.personId);
  const accountExpired = isAccountExpired(account);
  if (!account || account.blocked || accountExpired || linked?.status === "separated") {
    await clearSession();
    redirect(accountExpired ? "/login?expired=1" : "/login?closed=1");
  }
  if (session.role === "institution_admin" && !session.impersonation && !account.isTestAccount) {
    const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
    const primaryOrg = snapshot.platformOrgs?.find((o) => o.id === primaryOrgId || o.id === snapshot.tenant.id);
    if (primaryOrg?.status === "pending") {
      redirect("/subscribe");
    }
  }
  const activePlan = resolvePlanForTenant(paymentCfg.plans, stored.tenant.plan);
  return (
    <WorkspaceProvider snapshot={snapshot} user={session} activePlan={activePlan}>
      <Shell>{children}</Shell>
    </WorkspaceProvider>
  );
}
