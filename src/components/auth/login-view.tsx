"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Moon, ShieldCheck, Sun } from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { ShieldMark, useColorMode, useLocale } from "@/components/marketing/chrome";
import { LanguageSwitch } from "@/components/language-switch";
import { PasswordField } from "@/components/auth/password-field";
import { loginAction } from "@/lib/actions";
import { translate } from "@/lib/i18n";
import type { PortalProfile } from "@/lib/portal";

const DEMO_PASSWORD = "Admin123!";

const WORKSPACE_DEMOS = [
  ["admin", "Executive"],
  ["hr.officer", "HR officer"],
  ["branch.manager", "Branch manager"],
  ["supervisor", "Supervisor"],
  ["employee", "Teller"],
  ["auditor", "Auditor"],
];

function orgInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase() || "OR";
}

export function LoginView({
  initialUsername = "",
  nextPath = "/app",
  closed = false,
  portal,
}: {
  initialUsername?: string;
  nextPath?: string;
  closed?: boolean;
  portal?: PortalProfile;
}) {
  const router = useRouter();
  const copy = useLocale();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [username, setUsername] = useState(portal?.username ?? initialUsername);
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [needsOtp, setNeedsOtp] = useState(false);
  const { mode, toggle } = useColorMode();
  const destination = nextPath.startsWith("/app") && !nextPath.startsWith("/app/platform") ? nextPath : "/app";

  const brand = portal
    ? {
        primary: portal.orgPrimary || "#D76909",
        accent: portal.orgAccent || "#1F8A4C",
        secondary: portal.orgSecondary || "#172620",
      }
    : { primary: "#D76909", accent: "#1F8A4C" };

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const formData = new FormData();
    formData.set("door", "workspace");
    formData.set("loginOrigin", portal ? `/portal/${portal.code}` : "/login");
    formData.set("username", username);
    formData.set("password", password);
    if (needsOtp) {
      formData.set("otp", otp);
    }
    const result = await loginAction(formData);
    setPending(false);
    if (!result.ok) {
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
    router.push(destination);
    router.refresh();
  }

  return (
    <ThemeScope slug="generic" mode={mode} brand={brand} className="auth-stage">
      <div className="auth-card hero-in">
        <aside className="auth-aside">
          {portal ? (
            <>
              <div className="mb-auto flex items-center gap-3">
                {portal.orgLogoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={portal.orgLogoUrl}
                    alt={portal.orgName}
                    className="h-14 w-14 rounded-2xl border border-white/25 bg-white/10 object-cover shadow-lg"
                  />
                ) : (
                  <span className="grid h-14 w-14 place-items-center rounded-2xl border border-white/25 bg-white/15 text-lg font-bold tracking-wide text-white shadow-lg">
                    {orgInitials(portal.orgName)}
                  </span>
                )}
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-white/90">
                    <ShieldCheck size={12} /> Verified Personal Portal
                  </span>
                  <p className="mt-1 text-lg font-semibold text-white">{portal.orgName}</p>
                </div>
              </div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/80">
                {portal.orgName}&apos;s {portal.roleLabel}
                {portal.title && portal.title.toLowerCase() !== portal.roleLabel.toLowerCase() ? ` · ${portal.title}` : ""}
              </p>
              <p className="display mt-3 text-4xl leading-tight sm:text-5xl">
                Welcome, {portal.displayName}.
              </p>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/85">
                This private sign-in link belongs exclusively to {portal.displayName} at {portal.orgName}. Sign in to open your {portal.roleLabel.toLowerCase()} dashboard directly.
              </p>
            </>
          ) : (
            <>
              <ShieldMark className="mb-auto h-12 w-12" />
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/80">{copy.t("auth.asideKicker")}</p>
              <p className="display mt-3 text-5xl">{copy.t("auth.asideTitle")}</p>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/85">{copy.t("auth.asideBody")}</p>
            </>
          )}
        </aside>
        <form onSubmit={onSubmit} className="auth-form flex flex-col justify-center">
          <div className="auth-tools mb-6 flex items-center justify-between gap-2">
            {portal ? (
              <div className="flex items-center gap-2.5 min-w-0">
                {portal.orgLogoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={portal.orgLogoUrl} alt={portal.orgName} className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-black/10" />
                ) : (
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-bold text-white" style={{ background: brand.primary }}>
                    {orgInitials(portal.orgName)}
                  </span>
                )}
                <span className="display truncate text-xl">{portal.orgName}</span>
              </div>
            ) : (
              <Link href="/" className="flex items-center gap-2">
                <ShieldMark className="h-8 w-8" />
                <span className="display text-2xl">Aegis</span>
              </Link>
            )}
            <div className="flex items-center gap-1.5">
              <LanguageSwitch locale={copy.locale} label={copy.t("lang.label")} onChange={copy.setLocale} />
              <button type="button" className="icon-btn grid" aria-label="Colour mode" onClick={toggle}>{mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
            </div>
          </div>

          {portal ? (
            <>
              <div className="mb-5 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))] p-3.5">
                {portal.avatarDataUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={portal.avatarDataUrl} alt={portal.displayName} className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-[var(--primary)]" />
                ) : (
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: brand.primary }}>
                    {orgInitials(portal.displayName)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--primary)]">
                    {portal.orgName}&apos;s {portal.roleLabel}
                  </p>
                  <p className="truncate text-lg font-semibold leading-tight">{portal.displayName}</p>
                  {portal.title && <p className="truncate text-xs text-[var(--muted)]">{portal.title}</p>}
                </div>
              </div>
              <h1 className="display text-3xl sm:text-4xl">Welcome back, {portal.displayName.split(" ")[0]}</h1>
              <p className="mt-1.5 text-sm text-[var(--muted)]">
                Enter your password to access your {portal.orgName} {portal.roleLabel.toLowerCase()} dashboard.
              </p>
            </>
          ) : (
            <>
              <h1 className="display text-4xl">{copy.t("auth.loginTitle")}</h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                {initialUsername ? `This link is for ${initialUsername}. ` : ""}
                {`${copy.t("auth.loginLead")}: ${DEMO_PASSWORD}`}
              </p>
            </>
          )}

          {!needsOtp ? (
            <>
              <label className="field-label mt-6" htmlFor="username">{copy.t("auth.username")}
                <input
                  id="username"
                  name="username"
                  className="field"
                  autoComplete="username"
                  required
                  readOnly={Boolean(portal)}
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    setError("");
                  }}
                />
              </label>
              <div className="mt-4">
                <PasswordField
                  id="password"
                  name="password"
                  label={copy.t("auth.password")}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(value) => {
                    setPassword(value);
                    setError("");
                  }}
                />
              </div>
            </>
          ) : (
            <div className="mt-6 space-y-4">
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
                  Authenticator code
                </span>
                <input
                  id="otp"
                  name="otp"
                  className="field font-mono text-base tracking-[0.26em]"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={8}
                  required
                  value={otp}
                  onChange={(event) => {
                    setOtp(event.target.value);
                    setError("");
                  }}
                  placeholder="000 000"
                />
                <span className="text-xs font-normal text-[var(--muted)]">
                  Enter the 6-digit code from your authenticator app or a recovery code.
                </span>
              </label>
            </div>
          )}
          {(closed || error) && <p className="mt-3 text-sm text-[var(--danger)]" role="alert">{error || translate(copy.locale, "ui.closedBanner")}</p>}
          <button className="btn mt-6" disabled={pending || closed}>
            {pending
              ? copy.t("auth.checking")
              : needsOtp
                ? "Verify & Sign in"
                : portal
                  ? `Sign in to ${portal.orgName}`
                  : copy.t("auth.enter")} <ArrowRight size={16} />
          </button>

          {!portal && !needsOtp && (
            <div className="mt-6 flex flex-wrap gap-2">
              {WORKSPACE_DEMOS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="chip cursor-pointer text-xs"
                  onClick={() => {
                    setUsername(value);
                    setPassword(DEMO_PASSWORD);
                    setOtp("");
                    setNeedsOtp(false);
                    setError("");
                  }}
                >{label}</button>
              ))}
            </div>
          )}

          {portal ? (
            <p className="mt-6 text-sm text-[var(--muted)]">
              Not {portal.displayName}? <Link href="/login" className="font-semibold text-[var(--primary)]">Use standard sign-in</Link>
            </p>
          ) : (
            <p className="mt-6 text-sm text-[var(--muted)]">{copy.t("auth.new")} <Link href="/register" className="font-semibold text-[var(--primary)]">{copy.t("auth.start")}</Link></p>
          )}
        </form>
      </div>
    </ThemeScope>
  );
}
