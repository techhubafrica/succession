"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Mail, Moon, ShieldCheck, Sun } from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { ShieldMark, useColorMode } from "@/components/marketing/chrome";

export function ForgotPasswordView({ returnTo = "/login" }: { returnTo?: string }) {
  const { mode, toggle } = useColorMode();
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [sentTo, setSentTo] = useState("");

  const safeBack =
    returnTo === "/admin" || returnTo === "/login" || /^\/portal\/[a-zA-Z0-9_-]+$/.test(returnTo)
      ? returnTo
      : "/login";

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    setNotFound(false);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          email,
          origin,
          returnTo: safeBack,
        }),
      });
      const res = await response.json().catch(() => null);
      if (!res) {
        setError("Could not reach the password reset service. Please try again.");
      } else if (!res.ok) {
        setError(res.error || "Could not send password reset link.");
        setNotFound(Boolean(res.notFound));
      } else {
        setSentTo(res.email);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process password reset request.");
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
                Account Recovery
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

        {sentTo ? (
          <div className="space-y-4">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)]">
              <CheckCircle2 size={24} />
            </div>
            <h1 className="display text-3xl">Check your email</h1>
            <p className="text-sm leading-relaxed text-[var(--muted)]">
              We have sent a password reset link to <strong className="text-[var(--ink)]">{sentTo}</strong>. Open the link within{" "}
              <strong className="text-[var(--ink)]">30 minutes</strong> to set a new password.
            </p>
            <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3.5 text-xs text-[var(--muted)]">
              Didn&apos;t see it? Check your spam or junk folder, or try sending the reset link again.
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Link href={safeBack} className="btn">
                <ArrowLeft size={15} /> Back to Sign in
              </Link>
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setSentTo("");
                  setError("");
                }}
              >
                Use another email
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] px-3 py-1 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                <KeyRound size={12} /> Forgot Password
              </span>
              <h1 className="display mt-3 text-3xl sm:text-4xl">Reset your password</h1>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                Enter the email address registered on your account. We will verify your account and send a secure link to reset your password.
              </p>
            </div>

            <form onSubmit={onSubmit} autoComplete="off" className="space-y-4">
              <label className="field-label" htmlFor="reset-email">
                Account Email Address
                <span className="leading-icon-wrap">
                  <span className="leading-icon" aria-hidden>
                    <Mail size={16} />
                  </span>
                  <input
                    id="reset-email"
                    name="email"
                    type="email"
                    className="field leading-icon-input"
                    autoComplete="off"
                    autoFocus
                    required
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setError("");
                      setNotFound(false);
                    }}
                  />
                </span>
              </label>

              {error && (
                <div
                  className="flex items-start gap-2.5 rounded-2xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-3 text-sm text-[var(--danger)]"
                  role="alert"
                >
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <p>{error}</p>
                    {notFound && (
                      <p className="text-xs text-[var(--muted)]">
                        Need a new workspace?{" "}
                        <Link href="/register" className="font-semibold text-[var(--primary)] hover:underline">
                          Create an account
                        </Link>
                      </p>
                    )}
                  </div>
                </div>
              )}

              <button type="submit" disabled={pending} className="btn w-full">
                <ShieldCheck size={15} />
                {pending ? "Sending reset link..." : "Send Reset Link"}
                <ArrowRight size={15} />
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
              <Link href={safeBack} className="inline-flex items-center gap-1.5 font-semibold text-[var(--primary)] hover:underline">
                <ArrowLeft size={13} /> Back to Sign in
              </Link>
              <span>Reset links expire after 30 minutes</span>
            </div>
          </div>
        )}
      </motion.div>
    </ThemeScope>
  );
}
