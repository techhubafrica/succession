"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  UserCog,
} from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { ShieldMark, useColorMode } from "@/components/marketing/chrome";
import { PasswordField } from "@/components/auth/password-field";
import { loginAction } from "@/lib/actions";

const SYSTEM_BRAND = {
  primary: "#D76909",
  accent: "#1F8A4C",
  secondary: "#172620",
};

const CONTROL_PLANE_PILLARS = [
  {
    icon: Building2,
    title: "Isolated Tenant Governance",
    body: "Manage organisations, seat plans, and renewals without accessing employee records.",
  },
  {
    icon: ShieldCheck,
    title: "Tamper-Evident Audit Chain",
    body: "Every console sign-in and platform configuration change is cryptographically logged.",
  },
  {
    icon: KeyRound,
    title: "Opt-in Authenticator Verification",
    body: "Enable two-factor verification from your Configuration dashboard whenever ready.",
  },
];

export function PlatformLoginView({
  nextPath = "/app/platform",
  welcomeName,
  welcomeRole,
  portalCode,
  timedOut = false,
}: {
  nextPath?: string;
  welcomeName?: string;
  welcomeRole?: string;
  portalCode?: string;
  timedOut?: boolean;
}) {
  const { mode, toggle } = useColorMode();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [needsOtp, setNeedsOtp] = useState(false);
  const destination = nextPath.startsWith("/app/platform") ? nextPath : "/app/platform";

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");

    const formData = new FormData();
    formData.set("door", "platform");
    formData.set("loginOrigin", portalCode ? `/portal/${portalCode}` : "/admin");
    if (portalCode) {
      formData.set("portalCode", portalCode);
    }
    formData.set("username", username);
    formData.set("password", password);
    if (needsOtp) {
      formData.set("otp", otp);
    }

    try {
      const result = await loginAction(formData);
      if (!result.ok) {
        setPending(false);
        if ("mfa" in result && result.mfa) {
          setNeedsOtp(true);
          if ("mfaPrompt" in result && result.mfaPrompt) {
            setError("");
            return;
          }
        }
        setError(result.error ?? "Authentication failed.");
        return;
      }
      const welcomeBase =
        "redirectTo" in result && typeof result.redirectTo === "string" && result.redirectTo.startsWith("/app/platform")
          ? result.redirectTo
          : "/app/platform/welcome";
      const target =
        welcomeBase === "/app/platform/welcome" &&
        destination !== "/app/platform" &&
        destination !== "/app/platform/welcome"
          ? `/app/platform/welcome?next=${encodeURIComponent(destination)}`
          : welcomeBase;
      window.location.assign(target);
    } catch {
      setPending(false);
      setError("Could not complete sign-in. Please refresh the page and try again.");
    }
  }

  return (
    <ThemeScope slug="generic" mode={mode} brand={SYSTEM_BRAND} className="auth-stage">
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="auth-card platform-auth-card"
      >
        <aside className="platform-auth-aside">
          <div className="platform-auth-grid" aria-hidden />

          <div className="relative z-10 flex items-center justify-between gap-3">
            <Link href="/" className="inline-flex items-center gap-3 text-white">
              <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white/10 ring-1 ring-white/20 shadow-lg">
                <ShieldMark className="h-11 w-11 rounded-2xl" />
              </div>
              <div className="leading-none">
                <span className="display block text-lg leading-tight text-white">Workforce Development &amp; Continuity</span>
                <span className="mt-1 block text-[0.62rem] font-bold uppercase tracking-[0.2em] text-[#C4F2DE]">
                  Control Plane
                </span>
              </div>
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-white/90">
              <Lock size={11} /> Restricted
            </span>
          </div>

          <div className="relative z-10 my-auto py-8">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F4A657]">
              {welcomeRole ?? "System Administration"}
            </p>
            <h2 className="display mt-3 text-4xl leading-[1.02] text-white sm:text-[2.65rem]">
              {welcomeName
                ? `Welcome back, ${welcomeName}.`
                : "Govern every tenant with clarity."}
            </h2>
            <p className="mt-3.5 max-w-sm text-sm leading-relaxed text-white/80">
              {welcomeName
                ? "Your dedicated platform console portal. Authenticate to monitor and manage Workforce Development & Continuity within your granted access controls."
                : "Dedicated sign-in portal for Workforce Development & Continuity platform administrators, support officers, and system monitors."}
            </p>

            <ul className="mt-7 space-y-3.5">
              {CONTROL_PLANE_PILLARS.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.title}
                    className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur-sm"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#D76909]/25 text-[#F7B977] ring-1 ring-[#D76909]/35">
                      <Icon size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">{item.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-white/70">{item.body}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-4 text-xs text-white/65">
            <Link href="/" className="transition hover:text-white">
              ← Return to Home
            </Link>
            <Link href="/login" className="font-semibold text-[#C4F2DE] transition hover:text-white">
              Organisation sign-in →
            </Link>
          </div>
        </aside>

        <div className="auth-form flex flex-col justify-between">
          <div>
            <div className="mb-7 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Link href="/" className="flex items-center gap-2 lg:hidden">
                  <ShieldMark className="h-8 w-8" />
                  <span className="display text-sm font-bold leading-tight">Workforce Development &amp; Continuity</span>
                </Link>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] px-3 py-1 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                  {needsOtp ? (
                    <>
                      <KeyRound size={12} /> Step 2 · Verification
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={12} /> Platform Console
                    </>
                  )}
                </span>
              </div>
              <button
                type="button"
                className="icon-btn grid"
                aria-label="Toggle colour mode"
                onClick={toggle}
              >
                {mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>

            {welcomeName && (
              <div className="mb-5 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))] px-4 py-3">
                <span
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xs font-bold text-white"
                  style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                >
                  SA
                </span>
                <div className="min-w-0">
                  <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                    {welcomeRole ?? "System Administrator"}
                  </p>
                  <p className="truncate text-sm font-semibold">{welcomeName}</p>
                  {portalCode && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[0.68rem] text-[var(--muted)]">
                      <Lock size={10} /> Unique link bound exclusively to this account
                    </p>
                  )}
                </div>
              </div>
            )}

            {timedOut && (
              <div
                className="mb-5 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-300"
                role="status"
              >
                Your session expired after a period of inactivity. Please sign in again to continue.
              </div>
            )}

            <h1 className="display text-3xl sm:text-4xl">
              {needsOtp ? "Authenticator verification" : "Control Plane Sign-in"}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              {needsOtp
                ? "Enter your verification code."
                : "Sign in to open the Workforce Development & Continuity control plane."}
            </p>

            <form onSubmit={onSubmit} autoComplete="off" className="mt-6 space-y-4">
              <AnimatePresence mode="wait" initial={false}>
                {!needsOtp ? (
                  <motion.div
                    key="credentials"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4"
                  >
                    <label className="field-label" htmlFor="platform-username">
                      Administrator Email
                      <span className="leading-icon-wrap">
                        <span className="leading-icon" aria-hidden>
                          <UserCog size={16} />
                        </span>
                        <input
                          id="platform-username"
                          name="username"
                          type="email"
                          className="field leading-icon-input"
                          autoComplete="off"
                          autoFocus
                          required
                          value={username}
                          onChange={(event) => {
                            setUsername(event.target.value);
                            setError("");
                          }}
                        />
                      </span>
                    </label>

                    <PasswordField
                      id="platform-password"
                      name="password"
                      label="Password"
                      autoComplete="off"
                      required
                      value={password}
                      onChange={(value) => {
                        setPassword(value);
                        setError("");
                      }}
                    />

                    <div className="flex justify-end">
                      <Link
                        href="/forgot-password?from=%2Fadmin"
                        className="text-xs font-semibold text-[var(--primary)] hover:underline"
                      >
                        Forgot password?
                      </Link>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="mfa"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4"
                  >
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--accent)]/30 bg-[color-mix(in_oklab,var(--accent)_10%,var(--surface))] px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CheckCircle2 size={17} className="shrink-0 text-[var(--accent)]" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--accent)]">Password verified</p>
                          <p className="truncate text-xs text-[var(--muted)]">
                            Signed in as <strong className="text-[var(--ink)]">{username}</strong>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                        onClick={() => {
                          setNeedsOtp(false);
                          setOtp("");
                          setError("");
                        }}
                      >
                        <ArrowLeft size={13} /> Back
                      </button>
                    </div>

                    <label className="field-label" htmlFor="platform-otp">
                      <span className="inline-flex items-center gap-1.5">
                        <KeyRound size={14} className="text-[var(--primary)]" />
                        Authenticator Code
                      </span>
                      <input
                        id="platform-otp"
                        name="otp"
                        className="field font-mono text-base tracking-[0.28em]"
                        inputMode="numeric"
                        autoComplete="off"
                        autoFocus
                        maxLength={8}
                        required
                        value={otp}
                        onChange={(event) => {
                          setOtp(event.target.value);
                          setError("");
                        }}
                      />
                    </label>
                  </motion.div>
                )}
              </AnimatePresence>

              {error && (
                <p
                  className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-sm text-[var(--danger)]"
                  role="alert"
                >
                  {error}
                </p>
              )}

              <button type="submit" disabled={pending} className="btn mt-2 w-full">
                <Lock size={15} />
                {pending
                  ? needsOtp
                    ? "Verifying code…"
                    : "Authenticating…"
                  : needsOtp
                    ? "Verify & Open Console"
                    : "Sign in to Control Plane"}
                <ArrowRight size={15} />
              </button>
            </form>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="live-dot" />
              Control Plane Active
            </span>
            <span>
              Looking for an organisation?{" "}
              <Link href="/login" className="font-semibold text-[var(--primary)] hover:underline">
                Workspace sign-in
              </Link>
            </span>
          </div>
        </div>
      </motion.div>
    </ThemeScope>
  );
}
