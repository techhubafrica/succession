"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Loader2, Lock, Moon, Sun } from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { ShieldMark, useColorMode } from "@/components/marketing/chrome";
import { PasswordField } from "@/components/auth/password-field";

export function ResetPasswordView({ token }: { token: string }) {
  const { mode, toggle } = useColorMode();
  const [checking, setChecking] = useState(true);
  const [invalidReason, setInvalidReason] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [returnTo, setReturnTo] = useState("/login");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((response) => response.json())
      .then((res) => {
        if (!active) return;
        if (!res?.ok) {
          setInvalidReason(res?.error || "This password reset link is invalid.");
        } else {
          setAccountEmail(res.email);
          setReturnTo(res.returnTo || "/login");
        }
      })
      .catch(() => {
        if (active) setInvalidReason("Could not verify this password reset link.");
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          token,
          newPassword,
          confirmPassword,
        }),
      });
      const res = await response.json().catch(() => null);
      if (!res?.ok) {
        setError(res?.error || "Could not reset your password.");
      } else {
        setReturnTo(res.returnTo || returnTo);
        setDone(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset your password.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ThemeScope
      slug="generic"
      mode={mode}
      brand={{ primary: "#D76909", accent: "#1F8A4C", secondary: "#172620" }}
      className="auth-stage"
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-lg rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-xl sm:p-9"
      >
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <ShieldMark className="h-9 w-9" />
            <div>
              <span className="display block text-base font-bold leading-tight">Workforce Development &amp; Continuity</span>
              <span className="mt-0.5 block text-[0.62rem] font-bold uppercase tracking-[0.18em] text-[var(--primary)]">
                Password Reset
              </span>
            </div>
          </Link>
          <button
            type="button"
            className="icon-btn grid"
            aria-label="Toggle colour mode"
            onClick={toggle}
          >
            {mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>

        {checking ? (
          <div className="flex items-center justify-center gap-2.5 py-10 text-sm text-[var(--muted)]">
            <Loader2 size={18} className="animate-spin text-[var(--primary)]" />
            Verifying your password reset link...
          </div>
        ) : invalidReason ? (
          <div className="space-y-4">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--danger)]/15 text-[var(--danger)]">
              <AlertCircle size={24} />
            </div>
            <h1 className="display text-3xl">Reset link unavailable</h1>
            <p className="text-sm leading-relaxed text-[var(--muted)]">{invalidReason}</p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Link href="/forgot-password" className="btn">
                Request New Reset Link <ArrowRight size={15} />
              </Link>
              <Link href="/login" className="btn ghost">
                <ArrowLeft size={15} /> Back to Sign in
              </Link>
            </div>
          </div>
        ) : done ? (
          <div className="space-y-4">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)]">
              <CheckCircle2 size={24} />
            </div>
            <h1 className="display text-3xl">Password updated</h1>
            <p className="text-sm leading-relaxed text-[var(--muted)]">
              Your old password has been replaced immediately for <strong className="text-[var(--ink)]">{accountEmail}</strong>. You can now sign in with your new password.
            </p>
            <div className="pt-2">
              <Link href={returnTo} className="btn w-full">
                Sign in with New Password <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] px-3 py-1 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                <KeyRound size={12} /> Set New Password
              </span>
              <h1 className="display mt-3 text-3xl sm:text-4xl">Choose a new password</h1>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                Setting a new password for <strong className="text-[var(--ink)]">{accountEmail}</strong>. Your previous password will be replaced immediately.
              </p>
            </div>

            <form onSubmit={onSubmit} autoComplete="off" className="space-y-4">
              <PasswordField
                id="new-password"
                name="newPassword"
                label="New Password"
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(val) => {
                  setNewPassword(val);
                  setError("");
                }}
              />
              <PasswordField
                id="confirm-password"
                name="confirmPassword"
                label="Confirm New Password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(val) => {
                  setConfirmPassword(val);
                  setError("");
                }}
              />

              {error && (
                <p
                  className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2.5 text-sm text-[var(--danger)]"
                  role="alert"
                >
                  {error}
                </p>
              )}

              <button type="submit" disabled={pending} className="btn w-full">
                <Lock size={15} />
                {pending ? "Updating password..." : "Reset Password"}
                <ArrowRight size={15} />
              </button>
            </form>
          </div>
        )}
      </motion.div>
    </ThemeScope>
  );
}
