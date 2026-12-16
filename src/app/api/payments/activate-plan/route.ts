import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { appendAudit, updateStore } from "@/lib/store";
import { readPaymentConfig } from "@/lib/payment-store";
import { toPublicPaymentConfig, type BillingCycle, type PlanTierId } from "@/lib/payment-types";

export const dynamic = "force-dynamic";

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
    }
    if (session.role === "super_admin") {
      return NextResponse.json({ ok: true, redirectTo: "/app/platform" });
    }

    const body = await request.json().catch(() => ({}));
    const planId: PlanTierId = String(body?.planId ?? "trial").trim().toLowerCase() || "trial";
    const billingCycle: BillingCycle = body?.billingCycle === "monthly" ? "monthly" : "annual";

    const cfg = await readPaymentConfig();
    const pub = toPublicPaymentConfig(cfg);
    const plan = cfg.plans.find((p) => p.id.toLowerCase() === planId) ?? cfg.plans[0];
    if (!plan) {
      return NextResponse.json({ ok: false, error: "Selected subscription plan was not found." }, { status: 400 });
    }

    const amount = billingCycle === "annual" ? plan.annualPrice : plan.monthlyPrice;
    const hasLiveGateway =
      pub.rushpayReady || pub.paystackReady || pub.stripeReady || pub.paypalReady || pub.flutterwaveReady;
    if (amount > 0 && hasLiveGateway) {
      return NextResponse.json(
        {
          ok: false,
          requiresPayment: true,
          error: "Complete payment via an active payment gateway to activate this paid plan.",
        },
        { status: 400 },
      );
    }

    const renewalDate = amount > 0 ? addDaysIso(14) : addDaysIso(30);

    await updateStore((draft) => {
      const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
      const targetOrg =
        draft.platformOrgs.find((o) => o.id === primaryOrgId || o.id === draft.tenant.id) ??
        draft.platformOrgs[0];

      draft.tenant.plan = plan.id;
      if (targetOrg) {
        targetOrg.plan = plan.id;
        targetOrg.status = "active";
        targetOrg.seats = Math.max(targetOrg.seats, plan.seats);
        targetOrg.renewsOn = renewalDate;
      }

      appendAudit(draft, {
        actor: session.displayName,
        action: "SUBSCRIPTION_PLAN_ACTIVATED",
        entity: targetOrg?.id ?? draft.tenant.id,
        after:
          amount > 0
            ? `${plan.name} (14-day trial · awaiting payment gateway setup)`
            : `${plan.name} (${billingCycle}) activated`,
      });
    });

    return NextResponse.json(
      { ok: true, planId: plan.id, planName: plan.name },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not activate subscription plan." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
