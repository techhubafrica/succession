"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Moon, Sun } from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { ShieldMark, useColorMode, useLocale } from "@/components/marketing/chrome";
import { LanguageSwitch } from "@/components/language-switch";
import { PasswordField } from "@/components/auth/password-field";
import { loginAction } from "@/lib/actions";
import { translate } from "@/lib/i18n";

const DEMO_PASSWORD = "Admin123!";

const WORKSPACE_DEMOS = [
  ["admin", "Executive"],
  ["hr.officer", "HR officer"],
  ["branch.manager", "Branch manager"],
  ["supervisor", "Supervisor"],
  ["employee", "Teller"],
  ["auditor", "Auditor"],
];

export function LoginView({ initialUsername = "", nextPath = "/app", closed = false }: { initialUsername?: string; nextPath?: string; closed?: boolean }) {
  const router = useRouter();
  const copy = useLocale();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [needsOtp, setNeedsOtp] = useState(false);
  const { mode, toggle } = useColorMode();
  const destination = nextPath.startsWith("/app") && !nextPath.startsWith("/app/platform") ? nextPath : "/app";

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError("");
    const result = await loginAction(formData);
    setPending(false);
    if (!result.ok) {
      if ("mfa" in result && result.mfa) setNeedsOtp(true);
      setError(result.error ?? "Try again.");
      return;
    }
    router.push(destination);
    router.refresh();
  }

  return (
    <ThemeScope slug="generic" mode={mode} brand={{ primary: "#D76909", accent: "#1F8A4C" }} className="auth-stage">
      <div className="auth-card hero-in">
        <aside className="auth-aside">
          <ShieldMark className="mb-auto h-12 w-12" />
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/80">{copy.t("auth.asideKicker")}</p>
          <p className="display mt-3 text-5xl">{copy.t("auth.asideTitle")}</p>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/85">{copy.t("auth.asideBody")}</p>
        </aside>
        <form action={onSubmit} className="auth-form flex flex-col justify-center">
          <input type="hidden" name="door" value="workspace" />
          <div className="auth-tools mb-8 flex items-center justify-between gap-2">
            <Link href="/" className="flex items-center gap-2">
              <ShieldMark className="h-8 w-8" />
              <span className="display text-2xl">Aegis</span>
            </Link>
            <LanguageSwitch locale={copy.locale} label={copy.t("lang.label")} onChange={copy.setLocale} />
            <button type="button" className="icon-btn grid" aria-label="Colour mode" onClick={toggle}>{mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
          </div>
          <h1 className="display text-4xl">{copy.t("auth.loginTitle")}</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {initialUsername ? `This link is for ${initialUsername}. ` : ""}
            {`${copy.t("auth.loginLead")}: ${DEMO_PASSWORD}`}
          </p>
          <label className="field-label mt-8" htmlFor="username">{copy.t("auth.username")}
            <input id="username" name="username" className="field" autoComplete="username" required value={username} onChange={(event) => setUsername(event.target.value)} />
          </label>
          <PasswordField id="password" name="password" label={copy.t("auth.password")} autoComplete="current-password" required value={password} onChange={setPassword} />
          {needsOtp && (
            <label className="field-label mt-4" htmlFor="otp">Authenticator code
              <input id="otp" name="otp" className="field" inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(event) => setOtp(event.target.value)} placeholder="Enter 6-digit code" />
            </label>
          )}
          {(closed || error) && <p className="mt-3 text-sm text-[var(--danger)]" role="alert">{error || translate(copy.locale, "ui.closedBanner")}</p>}
          <button className="btn mt-6" disabled={pending}>{pending ? copy.t("auth.checking") : copy.t("auth.enter")} <ArrowRight size={16} /></button>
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
                }}
              >{label}</button>
            ))}
          </div>
          <p className="mt-6 text-sm text-[var(--muted)]">{copy.t("auth.new")} <Link href="/register" className="font-semibold text-[var(--primary)]">{copy.t("auth.start")}</Link></p>
        </form>
      </div>
    </ThemeScope>
  );
}
