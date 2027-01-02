"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
} from "lucide-react";
import {
  beginMfaSetupAction,
  disableMfaAction,
  enableMfaAction,
  regenerateBackupCodesAction,
} from "@/lib/actions";
import { useWorkspace } from "@/components/workspace/state";

type SetupPayload = {
  secret: string;
  formattedSecret: string;
  otpauthUri: string;
  qrDataUrl: string;
  issuer: string;
  accountName: string;
};

export function AuthenticatorCard({ id = "authenticator" }: { id?: string }) {
  const { data, setData, user } = useWorkspace();
  const account = data.users.find((row) => row.id === user.id);
  const enabled = Boolean(account?.mfaEnabled && (account?.hasMfaSecret || account?.mfaSecret));
  const remainingCodes = account?.mfaBackupCodeCount ?? account?.mfaBackupCodes?.length ?? 0;
  const isPlatform = user.role === "super_admin";

  const [setup, setSetup] = useState<SetupPayload | null>(null);
  const [confirmMode, setConfirmMode] = useState<"totp" | "password">("totp");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [actionMode, setActionMode] = useState<"idle" | "disable" | "rotate">("idle");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  async function startSetup() {
    setBusy(true);
    setError("");
    setStatusMsg("");
    setBackupCodes(null);
    const result = await beginMfaSetupAction();
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Could not start authenticator setup.");
      return;
    }
    setSetup({
      secret: result.secret,
      formattedSecret: result.formattedSecret,
      otpauthUri: result.otpauthUri,
      qrDataUrl: result.qrDataUrl,
      issuer: result.issuer,
      accountName: result.accountName,
    });
    setConfirmMode("totp");
    setCode("");
    setPassword("");
  }

  function applyMfaPatch(result: {
    snapshot?: typeof data;
    mfaState?: { userId: string; mfaEnabled: boolean; hasMfaSecret: boolean; mfaBackupCodeCount: number };
  }) {
    if (result.snapshot) {
      setData(result.snapshot);
      return;
    }
    if (result.mfaState) {
      const patch = result.mfaState;
      setData({
        ...data,
        users: data.users.map((row) =>
          row.id === patch.userId
            ? {
                ...row,
                mfaEnabled: patch.mfaEnabled,
                hasMfaSecret: patch.hasMfaSecret,
                mfaBackupCodeCount: patch.mfaBackupCodeCount,
              }
            : row,
        ),
      });
    }
  }

  async function handleEnable(event: React.FormEvent) {
    event.preventDefault();
    if (!setup) return;
    setBusy(true);
    setError("");
    const result = await enableMfaAction({
      secret: setup.secret,
      code: confirmMode === "totp" ? code : undefined,
      password: confirmMode === "password" ? password : undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Could not enable authenticator verification.");
      return;
    }
    applyMfaPatch(result);
    setBackupCodes(result.backupCodes);
    setSetup(null);
    setCode("");
    setPassword("");
    setStatusMsg("Authenticator verification is now enabled on your account.");
  }

  async function handleDisable(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await disableMfaAction({ password });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Could not disable authenticator verification.");
      return;
    }
    applyMfaPatch(result);
    setActionMode("idle");
    setPassword("");
    setBackupCodes(null);
    setStatusMsg("Authenticator verification has been turned off. Your sign-in form will no longer prompt for a code.");
  }

  async function handleRotate(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await regenerateBackupCodesAction({ password });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Could not generate new recovery codes.");
      return;
    }
    applyMfaPatch(result);
    setBackupCodes(result.backupCodes);
    setActionMode("idle");
    setPassword("");
    setStatusMsg("New recovery codes generated. Previous recovery codes are no longer valid.");
  }

  return (
    <section id={id} className="suite-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
            style={{
              background: enabled
                ? "color-mix(in oklab, var(--accent) 16%, var(--surface))"
                : "color-mix(in oklab, var(--primary) 14%, var(--surface))",
              color: enabled ? "var(--accent)" : "var(--primary)",
            }}
          >
            {enabled ? <ShieldCheck size={21} /> : <KeyRound size={20} />}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold">Authenticator Verification (2FA)</h2>
              <span className={`pill ${enabled ? "ok" : "wait"}`}>
                {enabled ? "Enabled" : "Disabled"}
              </span>
            </div>
            <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
              {enabled
                ? isPlatform
                  ? "Two-factor verification is active for your platform administrator account. The Control Plane login form will prompt for a 6-digit code after your password."
                  : "Two-factor verification is active for your account. Your login form will prompt for a 6-digit verification code after your password."
                : isPlatform
                  ? "Authenticator verification is currently off. Enable it here before the verification code step appears on the Control Plane login form."
                  : "Authenticator verification is currently off. Enable it here before the verification code step appears on your login form."}
            </p>
          </div>
        </div>

        {!enabled && !setup && (
          <button type="button" className="btn slim" disabled={busy} onClick={() => void startSetup()}>
            <Smartphone size={15} /> {busy ? "Preparing…" : "Enable Authenticator"}
          </button>
        )}

        {enabled && actionMode === "idle" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn ghost slim"
              onClick={() => {
                setActionMode("rotate");
                setPassword("");
                setError("");
                setStatusMsg("");
              }}
            >
              <RefreshCw size={14} /> Recovery codes ({remainingCodes})
            </button>
            <button
              type="button"
              className="btn ghost slim"
              style={{ color: "var(--danger)" }}
              onClick={() => {
                setActionMode("disable");
                setPassword("");
                setError("");
                setStatusMsg("");
              }}
            >
              <ShieldOff size={14} /> Disable 2FA
            </button>
          </div>
        )}
      </div>

      {statusMsg && (
        <p
          className="rounded-xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-3.5 py-2.5 text-sm font-medium text-[var(--success)]"
          role="status"
        >
          {statusMsg}
        </p>
      )}

      {error && (
        <p
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-sm text-[var(--danger)]"
          role="alert"
        >
          {error}
        </p>
      )}

      {backupCodes && backupCodes.length > 0 && (
        <div className="rounded-2xl border border-[var(--accent)]/35 bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-[var(--ink)]">Save your one-time recovery codes</p>
              <p className="text-xs text-[var(--muted)]">
                Store these 6-digit backup codes securely. Each code works once on the sign-in verification step if your authenticator app is unavailable.
              </p>
            </div>
            <button
              type="button"
              className="btn ghost slim"
              onClick={async () => {
                await navigator.clipboard.writeText(backupCodes.join("\n"));
                setCopiedCodes(true);
                window.setTimeout(() => setCopiedCodes(false), 1800);
              }}
            >
              {copiedCodes ? <Check size={14} /> : <Copy size={14} />}
              {copiedCodes ? "Copied codes" : "Copy all codes"}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {backupCodes.map((entry) => (
              <code
                key={entry}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-center font-mono text-sm font-bold tracking-[0.22em]"
              >
                {entry}
              </code>
            ))}
          </div>
        </div>
      )}

      {setup && !enabled && (
        <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4 space-y-4">
          <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                Step 1 · Scan QR Code with Authenticator App
              </p>
              <p className="text-sm text-[var(--muted)]">
                Open Google Authenticator, Microsoft Authenticator, Authy, or 1Password and scan this QR code—or enter the setup key manually.
              </p>
              <div className="flex flex-col items-start gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center">
                <div className="shrink-0 rounded-2xl border border-black/10 bg-white p-2.5 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={setup.qrDataUrl}
                    alt={`Authenticator QR code for ${setup.accountName}`}
                    width={168}
                    height={168}
                    className="block h-42 w-42"
                    style={{ imageRendering: "pixelated" }}
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="text-xs text-[var(--muted)]">
                    <p>Issuer: <strong className="text-[var(--ink)]">{setup.issuer}</strong></p>
                    <p className="mt-0.5 truncate">Account: <strong className="text-[var(--ink)]">{setup.accountName}</strong></p>
                  </div>
                  <div>
                    <p className="mb-1 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                      Manual setup key
                    </p>
                    <code className="block break-all rounded-lg bg-[color-mix(in_oklab,var(--primary)_7%,var(--bg))] px-3 py-2 font-mono text-xs font-bold tracking-[0.12em] text-[var(--ink)]">
                      {setup.formattedSecret}
                    </code>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <button
                      type="button"
                      className="btn ghost slim"
                      onClick={async () => {
                        await navigator.clipboard.writeText(setup.secret);
                        setCopiedSecret(true);
                        window.setTimeout(() => setCopiedSecret(false), 1800);
                      }}
                    >
                      {copiedSecret ? <Check size={13} /> : <Copy size={13} />}
                      {copiedSecret ? "Key copied" : "Copy key"}
                    </button>
                    <a href={setup.otpauthUri} className="btn ghost slim">
                      <ExternalLink size={13} /> Open app
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <form onSubmit={handleEnable} className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                Step 2 · Verify &amp; Activate
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={confirmMode === "totp" ? "chip font-semibold text-[var(--primary)]" : "chip text-[var(--muted)]"}
                  onClick={() => {
                    setConfirmMode("totp");
                    setError("");
                  }}
                >
                  6-digit app code
                </button>
                <button
                  type="button"
                  className={confirmMode === "password" ? "chip font-semibold text-[var(--primary)]" : "chip text-[var(--muted)]"}
                  onClick={() => {
                    setConfirmMode("password");
                    setError("");
                  }}
                >
                  Confirm with password
                </button>
              </div>

              {confirmMode === "totp" ? (
                <label className="field-label" htmlFor={`${id}-verify-code`}>
                  6-digit code from your authenticator app
                  <input
                    id={`${id}-verify-code`}
                    className="field font-mono tracking-[0.22em]"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    required
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    placeholder="000 000"
                  />
                </label>
              ) : (
                <label className="field-label" htmlFor={`${id}-confirm-pw`}>
                  Current account password
                  <input
                    id={`${id}-confirm-pw`}
                    className="field"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password to activate 2FA"
                  />
                  <span className="text-xs font-normal text-[var(--muted)]">
                    Activating also issues 6 one-time recovery codes you can use immediately on sign-in.
                  </span>
                </label>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button type="submit" className="btn slim" disabled={busy}>
                  <ShieldCheck size={14} /> {busy ? "Activating…" : "Verify & Enable 2FA"}
                </button>
                <button
                  type="button"
                  className="btn ghost slim"
                  onClick={() => {
                    setSetup(null);
                    setError("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {enabled && actionMode === "disable" && (
        <form
          onSubmit={handleDisable}
          className="rounded-2xl border border-[var(--danger)]/30 bg-[color-mix(in_oklab,var(--danger)_6%,var(--surface))] p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
            <div>
              <p className="text-sm font-bold">Turn off authenticator verification?</p>
              <p className="text-xs text-[var(--muted)]">
                Once disabled, your login form will only ask for your username and password. Confirm with your current password below.
              </p>
            </div>
          </div>
          <label className="field-label max-w-sm" htmlFor={`${id}-disable-pw`}>
            Current password
            <input
              id={`${id}-disable-pw`}
              className="field"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter current password"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="btn slim"
              style={{ background: "var(--danger)" }}
              disabled={busy}
            >
              <Lock size={14} /> {busy ? "Disabling…" : "Confirm Disable 2FA"}
            </button>
            <button
              type="button"
              className="btn ghost slim"
              onClick={() => {
                setActionMode("idle");
                setPassword("");
                setError("");
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {enabled && actionMode === "rotate" && (
        <form
          onSubmit={handleRotate}
          className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4 space-y-3"
        >
          <p className="text-sm font-bold">Generate fresh recovery codes</p>
          <p className="text-xs text-[var(--muted)]">
            You currently have {remainingCodes} unused recovery {remainingCodes === 1 ? "code" : "codes"}. Generating a new set replaces any unused codes.
          </p>
          <label className="field-label max-w-sm" htmlFor={`${id}-rotate-pw`}>
            Current password
            <input
              id={`${id}-rotate-pw`}
              className="field"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter current password"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn slim" disabled={busy}>
              <RefreshCw size={14} /> {busy ? "Generating…" : "Generate 6 new codes"}
            </button>
            <button
              type="button"
              className="btn ghost slim"
              onClick={() => {
                setActionMode("idle");
                setPassword("");
                setError("");
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
