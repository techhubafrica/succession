import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import { hasPlatformPermission } from "@/lib/suite";
import { listPaymentTransactions, readPaymentConfig, writePaymentConfig } from "@/lib/payment-store";
import { testPaystackConnection, testRushPayConnection } from "@/lib/payment-gateways";
import { sanitizeSubscriptionPlans, toPublicPaymentConfig } from "@/lib/payment-types";

export const dynamic = "force-dynamic";

async function authorizePlatformBilling(requireWrite = false) {
  const session = await getSession();
  if (!session) throw new Error("Sign in required.");
  const snapshot = await readStore();
  const user = snapshot.users.find((u) => u.id === session.id);
  if (!user || user.role !== "super_admin" || !user.platformRole || user.blocked) {
    throw new Error("Platform administrator access is required.");
  }
  const canEdit =
    hasPlatformPermission(user, "platform.subscriptions") ||
    hasPlatformPermission(user, "platform.config");
  if (requireWrite && !canEdit) {
    throw new Error("Your platform access level does not allow changing payment settings.");
  }
  return { session, user, canEdit };
}

export async function GET() {
  try {
    const auth = await authorizePlatformBilling(false);
    const [cfg, transactions] = await Promise.all([readPaymentConfig(), listPaymentTransactions(50)]);
    return NextResponse.json(
      {
        ok: true,
        config: toPublicPaymentConfig(cfg),
        transactions,
        canEdit: auth.canEdit,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not load payment settings." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authorizePlatformBilling(true);
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "");
    const payload = body?.payload ?? {};
    const current = await readPaymentConfig();

    if (action === "testRushpay") {
      const apiBase = String(payload?.rushpayApiBase ?? current.rushpayApiBase).trim() || "https://core.rushpay.cash";
      const apiKey =
        typeof payload?.rushpayApiKey === "string" && payload.rushpayApiKey.trim().length > 0
          ? payload.rushpayApiKey.trim()
          : current.rushpayApiKey;
      const check = await testRushPayConnection({ apiBase, apiKey });
      return NextResponse.json(check, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    if (action === "testPaystack") {
      const secretKey =
        typeof payload?.paystackSecretKey === "string" && payload.paystackSecretKey.trim().length > 0
          ? payload.paystackSecretKey.trim()
          : current.paystackSecretKey;
      const check = await testPaystackConnection({ secretKey });
      return NextResponse.json(check, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    if (action === "saveGateways") {
      const next = await writePaymentConfig({
        ...current,
        rushpayEnabled: payload?.rushpayEnabled !== undefined ? Boolean(payload.rushpayEnabled) : current.rushpayEnabled,
        rushpayMode: payload?.rushpayMode === "live" ? "live" : "sandbox",
        rushpayApiBase: String(payload?.rushpayApiBase ?? current.rushpayApiBase).trim() || "https://core.rushpay.cash",
        rushpayApiKey:
          typeof payload?.rushpayApiKey === "string" && payload.rushpayApiKey.trim().length > 0
            ? payload.rushpayApiKey.trim()
            : current.rushpayApiKey,
        rushpayWebhookSecret:
          typeof payload?.rushpayWebhookSecret === "string" && payload.rushpayWebhookSecret.trim().length > 0
            ? payload.rushpayWebhookSecret.trim()
            : current.rushpayWebhookSecret,
        rushpayCurrency: String(payload?.rushpayCurrency ?? current.rushpayCurrency).trim().toUpperCase() || "GHS",
        paystackEnabled: payload?.paystackEnabled !== undefined ? Boolean(payload.paystackEnabled) : current.paystackEnabled,
        paystackMode: payload?.paystackMode === "live" ? "live" : "test",
        paystackPublicKey:
          payload?.paystackPublicKey !== undefined ? String(payload.paystackPublicKey).trim() : current.paystackPublicKey,
        paystackSecretKey:
          typeof payload?.paystackSecretKey === "string" && payload.paystackSecretKey.trim().length > 0
            ? payload.paystackSecretKey.trim()
            : current.paystackSecretKey,
        paystackWebhookSecret:
          typeof payload?.paystackWebhookSecret === "string" && payload.paystackWebhookSecret.trim().length > 0
            ? payload.paystackWebhookSecret.trim()
            : current.paystackWebhookSecret,
        paystackCurrency: String(payload?.paystackCurrency ?? current.paystackCurrency).trim().toUpperCase() || "GHS",
        updatedBy: auth.session.displayName,
      });

      await updateStore((draft) => {
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PAYMENT_GATEWAYS_SAVED",
          entity: "billing",
          after: `RushPay ${next.rushpayEnabled ? next.rushpayMode : "off"} · Paystack ${next.paystackEnabled ? next.paystackMode : "off"}`,
        });
      });

      return NextResponse.json(
        { ok: true, config: toPublicPaymentConfig(next) },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    if (action === "savePlans") {
      const plans = sanitizeSubscriptionPlans(payload?.plans);
      const next = await writePaymentConfig({
        ...current,
        plans,
        updatedBy: auth.session.displayName,
      });
      await updateStore((draft) => {
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "SUBSCRIPTION_PLANS_SAVED",
          entity: "billing",
          after: plans.map((p) => `${p.name} (${p.currency} ${p.monthlyPrice}/mo)`).join(" · "),
        });
      });
      return NextResponse.json(
        { ok: true, config: toPublicPaymentConfig(next) },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    return NextResponse.json({ ok: false, error: "Unsupported billing action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not update payment settings." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
