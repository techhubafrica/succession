"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, Clock, Loader2 } from "lucide-react";
import { PublicShell } from "@/components/marketing/chrome";
import { formatMoney, type PaymentTransactionRecord } from "@/lib/payment-types";

function BillingCallbackContent() {
  const params = useSearchParams();
  const ref =
    params.get("ref") ||
    params.get("reference") ||
    params.get("trxref") ||
    params.get("tx_ref") ||
    params.get("payment_reference") ||
    "";
  const [loading, setLoading] = useState(true);
  const [paid, setPaid] = useState(false);
  const [tx, setTx] = useState<PaymentTransactionRecord | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ref) {
      setError("No payment reference was provided in the callback URL.");
      setLoading(false);
      return;
    }
    let active = true;
    fetch(`/api/payments/verify?ref=${encodeURIComponent(ref)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (!data?.ok) {
          setError(data?.error || "Could not verify payment status.");
        } else {
          setPaid(Boolean(data.paid));
          setTx(data.transaction ?? null);
        }
      })
      .catch(() => {
        if (active) setError("Could not reach the payment verification service.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ref]);

  return (
    <main className="pub-wrap py-16 sm:py-24">
      <div className="mx-auto max-w-lg rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-7 text-center shadow-xl sm:p-10">
        {loading ? (
          <div className="space-y-3 py-8">
            <Loader2 size={32} className="mx-auto animate-spin text-[var(--primary)]" />
            <h1 className="display text-2xl">Verifying your payment...</h1>
            <p className="text-sm text-[var(--muted)]">Confirming transaction status directly with the payment gateway.</p>
          </div>
        ) : error ? (
          <div className="space-y-4">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--danger)]/15 text-[var(--danger)]">
              <AlertCircle size={28} />
            </div>
            <h1 className="display text-3xl">Verification Issue</h1>
            <p className="text-sm text-[var(--muted)]">{error}</p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              <Link href="/pricing" className="btn">Back to Plans</Link>
              <Link href="/contact" className="btn ghost">Contact Support</Link>
            </div>
          </div>
        ) : paid && tx ? (
          <div className="space-y-4">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)]">
              <CheckCircle2 size={28} />
            </div>
            <h1 className="display text-3xl">Payment Confirmed</h1>
            <p className="text-sm text-[var(--muted)]">
              Your <strong className="text-[var(--ink)]">{tx.planName}</strong> subscription ({tx.billingCycle}) has been verified and activated.
            </p>
            <dl className="grid gap-2 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4 text-left text-xs">
              <div className="flex justify-between gap-2"><dt className="text-[var(--muted)]">Gateway</dt><dd className="font-bold uppercase">{tx.provider}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[var(--muted)]">Amount</dt><dd className="font-bold">{formatMoney(tx.amount, tx.currency)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[var(--muted)]">Reference</dt><dd className="font-mono">{tx.reference}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[var(--muted)]">Email</dt><dd>{tx.customerEmail}</dd></div>
            </dl>
            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              <Link href="/app" className="btn">Enter Your Dashboard <ArrowRight size={15} /></Link>
              <Link href="/login" className="btn ghost">Sign In</Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-500/15 text-amber-600">
              <Clock size={28} />
            </div>
            <h1 className="display text-3xl">Payment Still Processing</h1>
            <p className="text-sm text-[var(--muted)]">
              Status reported by gateway: <strong className="uppercase">{tx?.rawStatus || "pending"}</strong>. If you completed Mobile Money or card approval, refresh in a moment.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              <button type="button" className="btn" onClick={() => window.location.reload()}>Check Again</button>
              <Link href="/pricing" className="btn ghost">Return to Plans</Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function BillingCallbackPage() {
  return (
    <PublicShell>
      <Suspense fallback={<div className="pub-wrap py-20 text-center text-sm text-[var(--muted)]">Loading...</div>}>
        <BillingCallbackContent />
      </Suspense>
    </PublicShell>
  );
}
