"use client";

import { Building2, Clock, LogOut, RefreshCw, ShieldAlert } from "lucide-react";

export function PendingApprovalGate({
  displayName,
  email,
  username,
  orgName,
  orgLogoUrl,
  jobTitle,
  requestedAt,
}: {
  displayName: string;
  email: string;
  username: string;
  orgName: string;
  orgLogoUrl?: string;
  jobTitle?: string;
  requestedAt?: string;
}) {
  const formattedDate = requestedAt
    ? new Date(requestedAt).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Just now";

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg,#F5F7FB)] px-4 py-10 text-[var(--ink,#0F172A)]">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-[var(--line,#E2E8F0)] bg-[var(--surface,#FFFFFF)] shadow-xl">
        <div className="bg-[#0D1B3E] px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            {orgLogoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={orgLogoUrl}
                alt={orgName}
                className="h-11 w-11 shrink-0 rounded-2xl border border-white/20 object-cover"
              />
            ) : (
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/20">
                <Building2 size={22} className="text-white" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-amber-300">
                Verification Pending
              </p>
              <h1 className="truncate text-xl font-bold text-white">
                Awaiting Approval from {orgName}
              </h1>
            </div>
          </div>
        </div>

        <div className="space-y-5 p-6">
          <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
            <ShieldAlert size={20} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-semibold">Your dashboard is locked until approved</p>
              <p className="text-xs leading-relaxed opacity-90">
                Because you registered directly without an invitation link, the administrator of{" "}
                <strong>{orgName}</strong> has been notified to verify that you belong to their
                organisation. Once approved, your dashboard will unlock automatically.
              </p>
            </div>
          </div>

          <dl className="grid gap-3 rounded-2xl border border-[var(--line,#E2E8F0)] bg-[var(--bg,#F8FAFC)] p-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-semibold uppercase tracking-[0.08em] text-[var(--muted,#64748B)]">
                Applicant
              </dt>
              <dd className="mt-0.5 font-bold text-[var(--ink,#0F172A)]">{displayName}</dd>
            </div>
            <div>
              <dt className="font-semibold uppercase tracking-[0.08em] text-[var(--muted,#64748B)]">
                Status
              </dt>
              <dd className="mt-0.5 inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                <Clock size={12} /> Pending Admin Review
              </dd>
            </div>
            <div>
              <dt className="font-semibold uppercase tracking-[0.08em] text-[var(--muted,#64748B)]">
                Email
              </dt>
              <dd className="mt-0.5 truncate font-medium text-[var(--ink,#0F172A)]">{email}</dd>
            </div>
            <div>
              <dt className="font-semibold uppercase tracking-[0.08em] text-[var(--muted,#64748B)]">
                Username
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-[var(--ink,#0F172A)]">@{username}</dd>
            </div>
            {jobTitle && (
              <div>
                <dt className="font-semibold uppercase tracking-[0.08em] text-[var(--muted,#64748B)]">
                  Submitted Title
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--ink,#0F172A)]">{jobTitle}</dd>
              </div>
            )}
            <div>
              <dt className="font-semibold uppercase tracking-[0.08em] text-[var(--muted,#64748B)]">
                Submitted
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--ink,#0F172A)]">{formattedDate}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn flex-1 justify-center"
            >
              <RefreshCw size={15} /> Check Approval Status
            </button>
            <a
              href="/api/auth/logout?next=/login"
              className="btn ghost justify-center"
            >
              <LogOut size={15} /> Sign Out
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
