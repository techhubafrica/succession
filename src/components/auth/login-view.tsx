"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  UserRound,
} from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { ShieldMark, useColorMode, useLocale } from "@/components/marketing/chrome";
import { LanguageSwitch } from "@/components/language-switch";
import { PasswordField } from "@/components/auth/password-field";
import { loginAction } from "@/lib/actions";
import type { PortalProfile } from "@/lib/portal";

const DEFAULT_AUTH_BRAND = {
  primary: "#D76909",
  accent: "#1F8A4C",
  secondary: "#172620",
};

const WORKSPACE_PILLARS = [
  {
    icon: GitBranch,
    title: "Succession & Readiness",
    body: "Track critical positions, bench strength, and readiness plans across every department.",
  },
  {
    icon: CalendarCheck,
    title: "Performance & Leave Workflows",
    body: "Run KPIs, structured appraisals, and policy-backed leave approvals in one workspace.",
  },
  {
    icon: ShieldCheck,
    title: "Role-Scoped Access & 2FA",
    body: "Permissions match your exact role with opt-in authenticator verification and audit logs.",
  },
];

function orgInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase() || "OR";
}

export function LoginView({
  nextPath = "/app",
  closed = false,
  expired = false,
  rejected = false,
  timedOut = false,
  joined = false,
  prefillUsername = "",
  portal,
}: {
  nextPath?: string;
  closed?: boolean;
  expired?: boolean;
  rejected?: boolean;
  timedOut?: boolean;
  joined?: boolean;
  prefillUsername?: string;
  portal?: PortalProfile;
}) {
  const copy = useLocale();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [username, setUsername] = useState(prefillUsername);
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [needsOtp, setNeedsOtp] = useState(false);
  const { mode, toggle } = useColorMode();
  const destination = nextPath.startsWith("/app") && !nextPath.startsWith("/app/platform") ? nextPath : "/app";

  const wl = portal?.whiteLabel;
  const hidePlatform = Boolean(wl?.hidePlatformBranding);
  const brand = portal
    ? {
        primary: portal.orgPrimary || DEFAULT_AUTH_BRAND.primary,
        accent: portal.orgAccent || DEFAULT_AUTH_BRAND.accent,
        secondary: portal.orgSecondary || DEFAULT_AUTH_BRAND.secondary,
      }
    : DEFAULT_AUTH_BRAND;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const formData = new FormData();
    formData.set("door", "workspace");
    formData.set("loginOrigin", portal ? `/portal/${portal.code}` : "/login");
    if (portal?.code) {
      formData.set("portalCode", portal.code);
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
        setError(result.error ?? "Try again.");
        return;
      }
      const welcomeBase =
        "redirectTo" in result && typeof result.redirectTo === "string" && result.redirectTo
          ? result.redirectTo
          : "/app/welcome";
      const target =
        welcomeBase === "/app/welcome" && destination !== "/app" && destination !== "/app/welcome"
          ? `/app/welcome?next=${encodeURIComponent(destination)}`
          : welcomeBase;
      window.location.assign(target);
    } catch {
      setPending(false);
      setError("Could not complete sign-in. Please refresh the page and try again.");
    }
  }

  return (
    <ThemeScope slug="generic" mode={mode} brand={brand} className="auth-stage">
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="auth-card platform-auth-card"
      >
        <aside className="platform-auth-aside">
          <div className="platform-auth-grid" aria-hidden />

          <div className="relative z-10 flex items-center justify-between gap-3">
            {portal ? (
              <div className="inline-flex items-center gap-3 text-white">
                {portal.orgLogoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={portal.orgLogoUrl}
                    alt={portal.orgName}
                    className="h-11 w-11 shrink-0 rounded-2xl border border-white/20 bg-white/10 object-cover shadow-lg"
                  />
                ) : (
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/15 text-sm font-bold text-white ring-1 ring-white/20 shadow-lg">
                    {orgInitials(portal.orgName)}
                  </span>
                )}
                <div className="leading-none">
                  <span className="display block text-2xl text-white">{portal.orgName}</span>
                  <span className="mt-1 block text-[0.62rem] font-bold uppercase tracking-[0.2em] text-[#C4F2DE]">
                    {wl?.portalTitle || "Verified Portal"}
                  </span>
                </div>
              </div>
            ) : (
              <Link href="/" className="inline-flex items-center gap-3 text-white">
                <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white/10 ring-1 ring-white/20 shadow-lg">
                  <ShieldMark className="h-11 w-11 rounded-2xl" />
                </div>
                <div className="leading-none">
                  <span className="display block text-lg leading-tight text-white">Workforce Development &amp; Continuity</span>
                  <span className="mt-1 block text-[0.62rem] font-bold uppercase tracking-[0.2em] text-[#C4F2DE]">
                    TechHubAfrica · Workspace Portal
                  </span>
                </div>
              </Link>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-white/90">
              <Lock size={11} /> {portal ? (portal.isOrgPortal ? "Institution" : "Personal") : "Secure"}
            </span>
          </div>

          <div className="relative z-10 my-auto py-8">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F4A657]">
              {portal
                ? portal.isOrgPortal
                  ? portal.orgName
                  : `${portal.orgName} · ${portal.roleLabel}`
                : "Organisation Workspace"}
            </p>
            <h2 className="display mt-3 text-4xl leading-[1.02] text-white sm:text-[2.65rem]">
              {portal
                ? portal.isOrgPortal
                  ? wl?.loginHeadline || `Welcome to ${portal.orgName}.`
                  : `Welcome back, ${portal.displayName}.`
                : "Lead every team with clarity."}
            </h2>
            <p className="mt-3.5 max-w-sm text-sm leading-relaxed text-white/80">
              {portal
                ? portal.isOrgPortal
                  ? `Dedicated workspace sign-in portal for ${portal.orgName}. Authenticate with your credentials to open your dashboard.`
                  : `This private sign-in link belongs exclusively to ${portal.displayName} at ${portal.orgName}. Authenticate to open your ${portal.roleLabel.toLowerCase()} workspace.`
                : "Sign in to your institution workspace to manage employees, succession pipelines, performance reviews, and leave workflows."}
            </p>

            <ul className="mt-7 space-y-3.5">
              {WORKSPACE_PILLARS.map((item) => {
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
            {hidePlatform && portal ? (
              <>
                <span>{wl?.footerText || `© ${new Date().getFullYear()} ${portal.orgName}. All rights reserved.`}</span>
                {wl?.supportEmail && (
                  <a href={`mailto:${wl.supportEmail}`} className="font-semibold text-[#C4F2DE] transition hover:text-white">
                    {wl.supportEmail}
                  </a>
                )}
              </>
            ) : (
              <>
                <Link href="/" className="transition hover:text-white">
                  ← Return to Home
                </Link>
                <Link href="/register" className="font-semibold text-[#C4F2DE] transition hover:text-white">
                  Create institution account →
                </Link>
              </>
            )}
          </div>
        </aside>

        <div className="auth-form flex flex-col justify-between">
          <div>
            <div className="mb-7 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {hidePlatform && portal ? (
                  <span className="display text-lg font-bold lg:hidden">{portal.orgName}</span>
                ) : (
                  <Link href="/" className="flex items-center gap-2 lg:hidden">
                    <ShieldMark className="h-8 w-8" />
                    <span className="display text-sm font-bold leading-tight">Workforce Development &amp; Continuity</span>
                  </Link>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] px-3 py-1 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                  {needsOtp ? (
                    <>
                      <KeyRound size={12} /> Step 2 · Verification
                    </>
                  ) : portal ? (
                    <>
                      <ShieldCheck size={12} /> {portal.isOrgPortal ? "Institution Portal" : "Verified Personal Portal"}
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={12} /> Workspace Sign-in
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <LanguageSwitch locale={copy.locale} label={copy.t("lang.label")} onChange={copy.setLocale} />
                <button
                  type="button"
                  className="icon-btn grid"
                  aria-label="Toggle colour mode"
                  onClick={toggle}
                >
                  {mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
                </button>
              </div>
            </div>

            {portal && !portal.isOrgPortal && (
              <div className="mb-5 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))] px-4 py-3">
                {portal.avatarDataUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={portal.avatarDataUrl}
                    alt={portal.displayName}
                    className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-[var(--primary)]"
                  />
                ) : (
                  <span
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-xs font-bold text-white"
                    style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                  >
                    {orgInitials(portal.displayName)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                    {portal.orgName}&apos;s {portal.roleLabel}
                  </p>
                  <p className="truncate text-sm font-semibold">{portal.displayName}</p>
                  {portal.title && <p className="truncate text-xs text-[var(--muted)]">{portal.title}</p>}
                  <p className="mt-1 inline-flex items-center gap-1 text-[0.68rem] text-[var(--muted)]">
                    <Lock size={10} /> Unique link bound exclusively to this account
                  </p>
                </div>
              </div>
            )}

            {joined && !closed && !expired && (
              <div
                className="mb-5 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-300"
                role="status"
              >
                <strong>Account created successfully!</strong> Sign in below with the username and password you just created to open your dashboard.
              </div>
            )}

            {timedOut && !closed && !expired && (
              <div
                className="mb-5 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-300"
                role="status"
              >
                Your session expired after a period of inactivity. Please sign in again to continue.
              </div>
            )}

            <h1 className="display text-3xl sm:text-4xl">
              {needsOtp
                ? "Authenticator verification"
                : portal
                  ? portal.isOrgPortal
                    ? portal.orgName
                    : `Welcome back, ${portal.displayName.split(" ")[0]}`
                  : copy.t("auth.loginTitle")}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              {needsOtp
                ? "Enter your verification code."
                : portal
                  ? portal.isOrgPortal
                    ? `Sign in to your ${portal.orgName} workspace.`
                    : `Sign in to open your ${portal.orgName} ${portal.roleLabel.toLowerCase()} dashboard.`
                  : "Sign in to your workspace."}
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
                    <label className="field-label" htmlFor="username">
                      {copy.t("auth.username")}
                      <span className="leading-icon-wrap">
                        <span className="leading-icon" aria-hidden>
                          <UserRound size={16} />
                        </span>
                        <input
                          id="username"
                          name="username"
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
                      id="password"
                      name="password"
                      label={copy.t("auth.password")}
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
                        href={`/forgot-password?from=${encodeURIComponent(portal ? `/portal/${portal.code}` : "/login")}`}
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
                            Authenticator check for <strong className="text-[var(--ink)]">{username}</strong>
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

                    <label className="field-label" htmlFor="otp">
                      <span className="inline-flex items-center gap-1.5">
                        <KeyRound size={14} className="text-[var(--primary)]" />
                        Authenticator Code
                      </span>
                      <input
                        id="otp"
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

              {(closed || expired || rejected || error) && (
                <p
                  className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-sm text-[var(--danger)]"
                  role="alert"
                >
                  {error ||
                    (rejected
                      ? "Your request to join this organisation was not approved by the organisation administrator."
                      : expired
                        ? "This testing account has expired and has been automatically disabled. Contact your administrator to extend access or upgrade to a live plan."
                        : "Your access has been removed from this institution or suspended by an administrator.")}
                </p>
              )}

              <button type="submit" disabled={pending || Boolean(portal?.blocked) || expired} className="btn mt-2 w-full">
                <Lock size={15} />
                {pending
                  ? needsOtp
                    ? "Verifying code…"
                    : copy.t("auth.checking")
                  : needsOtp
                    ? "Verify & Sign in"
                    : portal
                      ? `Sign in to ${portal.orgName}`
                      : copy.t("auth.enter")}
                <ArrowRight size={15} />
              </button>
            </form>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="live-dot" />
              Workspace Portal Active
            </span>
            {portal ? (
              <span>
                Not {portal.displayName}?{" "}
                <Link href="/login" className="font-semibold text-[var(--primary)] hover:underline">
                  Standard sign-in
                </Link>
              </span>
            ) : (
              <span>
                {copy.t("auth.new")}{" "}
                <Link href="/register" className="font-semibold text-[var(--primary)] hover:underline">
                  Create account
                </Link>
              </span>
            )}
          </div>
        </div>
      </motion.div>
    </ThemeScope>
  );
}
