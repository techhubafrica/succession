"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { ShieldMark } from "@/components/marketing/chrome";
import { PasswordField } from "@/components/auth/password-field";
import { loginAction } from "@/lib/actions";

export function PlatformLoginView({
  nextPath = "/app/platform",
  initialUsername = "",
  welcomeName,
  welcomeRole,
  portalCode,
}: {
  nextPath?: string;
  initialUsername?: string;
  welcomeName?: string;
  welcomeRole?: string;
  portalCode?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const destination = nextPath.startsWith("/app/platform") ? nextPath : "/app/platform";

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError("");
    const result = await loginAction(formData);
    setPending(false);
    if (!result.ok) {
      setError(result.error ?? "Authentication failed.");
      return;
    }
    router.push(destination);
    router.refresh();
  }

  return (
    <div
      className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12 text-slate-100"
      style={{
        background: "radial-gradient(circle at 20% 20%, rgba(37, 99, 235, 0.22), transparent 45%), radial-gradient(circle at 80% 80%, rgba(15, 118, 110, 0.20), transparent 45%), #090e1a",
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage: "linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <motion.main
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-slate-700/70 bg-slate-900/90 p-8 shadow-2xl backdrop-blur-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-6">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white/10 ring-1 ring-blue-500/40">
              <ShieldMark className="h-12 w-12 rounded-2xl" />
            </div>
            <div>
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-blue-400">System Administration</p>
              <h1 className="text-xl font-semibold tracking-tight text-white">Control Plane Sign-in</h1>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[0.7rem] font-semibold text-emerald-300">
            <ShieldCheck size={13} /> MFA
          </span>
        </div>

        {welcomeName ? (
          <div className="mt-5 rounded-2xl border border-blue-500/30 bg-blue-500/10 px-4 py-3">
            <p className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-blue-300">
              {welcomeRole ?? "System Administrator"}
            </p>
            <p className="mt-0.5 text-base font-semibold text-white">Welcome back, {welcomeName}</p>
            <p className="mt-1 text-xs text-slate-300">Authenticate below to manage all organisations and system controls.</p>
          </div>
        ) : (
          <p className="mt-5 text-sm leading-relaxed text-slate-400">
            Dedicated authentication portal for the system super administrator. Sessions are logged and protected by two-factor verification.
          </p>
        )}

        <form action={onSubmit} className="mt-6 space-y-4">
          <input type="hidden" name="door" value="platform" />
          <input type="hidden" name="loginOrigin" value={portalCode ? `/portal/${portalCode}` : "/admin"} />

          <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-slate-300" htmlFor="platform-username">
            Administrator ID
            <input
              id="platform-username"
              name="username"
              autoComplete="username"
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="platform"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm font-normal text-white placeholder-slate-500 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
            />
          </label>

          <div className="[&_label]:text-xs [&_label]:font-semibold [&_label]:uppercase [&_label]:tracking-[0.12em] [&_label]:text-slate-300 [&_input]:mt-1.5 [&_input]:rounded-xl [&_input]:border-slate-700 [&_input]:bg-slate-950/80 [&_input]:text-white [&_input]:placeholder-slate-500">
            <PasswordField
              id="platform-password"
              name="password"
              label="Password"
              autoComplete="current-password"
              required
              value={password}
              onChange={setPassword}
            />
          </div>

          <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-slate-300" htmlFor="platform-otp">
            <span className="inline-flex items-center gap-1.5"><KeyRound size={13} className="text-blue-400" /> Authenticator Code</span>
            <input
              id="platform-otp"
              name="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={otp}
              onChange={(event) => setOtp(event.target.value)}
              placeholder="6-digit verification code"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm font-normal tracking-[0.2em] text-white placeholder-slate-500 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
            />
          </label>

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-500 disabled:opacity-60"
          >
            <Lock size={15} />
            {pending ? "Verifying credentials…" : "Authenticate to Console"}
            <ArrowRight size={15} />
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-500">
          <span>Platform Security</span>
          <span>Isolated Tenant Governance</span>
        </div>
      </motion.main>
    </div>
  );
}
