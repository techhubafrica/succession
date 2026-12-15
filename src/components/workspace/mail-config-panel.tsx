"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Globe,
  Inbox,
  Loader2,
  Mail,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Unplug,
} from "lucide-react";
import {
  checkDomainDnsAction,
  disconnectSmtpAction,
  getMailConfigAction,
  saveAndVerifySmtpAction,
  saveMailIdentityAction,
  sendTestEmailAction,
} from "@/lib/mail-actions";
import {
  SMTP_PROVIDERS,
  detectSmtpProvider,
  emailDomainOf,
  getProviderPreset,
  isPublicMailboxDomain,
  type DomainDnsCheckResult,
  type MailDeliveryMode,
  type MailEncryption,
  type MailProviderId,
  type MailScope,
  type PublicMailConfig,
} from "@/lib/mail-types";

type MailConfigPanelProps = {
  scope: MailScope;
  /** Optional subtitle override */
  subtitle?: string;
};

function initialsOf(name: string): string {
  const parts = String(name || "A").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "A";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MailConfigPanel({ scope, subtitle }: MailConfigPanelProps) {
  const isPlatform = scope === "platform";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [config, setConfig] = useState<PublicMailConfig | null>(null);
  const [canEdit, setCanEdit] = useState(true);
  const [orgName, setOrgName] = useState(isPlatform ? "Aegis Platform" : "Your Organization");
  const [orgLogo, setOrgLogo] = useState<string | undefined>(undefined);
  const [brandColor, setBrandColor] = useState<string | undefined>(undefined);

  // Identity & receiving form state
  const [senderName, setSenderName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [replyToEmail, setReplyToEmail] = useState("");
  const [receiveEmail, setReceiveEmail] = useState("");
  const [noreplyEmail, setNoreplyEmail] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<MailDeliveryMode>(isPlatform ? "platform" : "shared");
  const [allowSharedRelay, setAllowSharedRelay] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [autoSendInvites, setAutoSendInvites] = useState(true);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identityMsg, setIdentityMsg] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);

  // SMTP form state
  const [provider, setProvider] = useState<MailProviderId>("webmail");
  const [showOtherProviders, setShowOtherProviders] = useState(false);
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpEncryption, setSmtpEncryption] = useState<MailEncryption>("tls");
  const [smtpUsername, setSmtpUsername] = useState("");
  const [smtpPassword, setSmtpPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [verifyingSmtp, setVerifyingSmtp] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [smtpMsg, setSmtpMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Test email state
  const [testTo, setTestTo] = useState("");
  const [sendingTest, setSendingTest] = useState(false);
  const [testMsg, setTestMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Domain DNS check state
  const [dnsDomain, setDnsDomain] = useState("");
  const [checkingDns, setCheckingDns] = useState(false);
  const [dnsResult, setDnsResult] = useState<DomainDnsCheckResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const hydrateFromConfig = useCallback(
    (cfg: PublicMailConfig, fallbackUserEmail?: string) => {
      setConfig(cfg);
      setSenderName(cfg.senderName || "");
      setFromEmail(cfg.fromEmail || "");
      setReplyToEmail(cfg.replyToEmail || "");
      setReceiveEmail(cfg.receiveEmail || cfg.replyToEmail || "");
      setNoreplyEmail(cfg.noreplyEmail || "");
      setDeliveryMode(isPlatform ? "platform" : cfg.deliveryMode === "own" ? "own" : "shared");
      setAllowSharedRelay(cfg.allowSharedRelay);
      setEnabled(cfg.enabled);
      setAutoSendInvites(cfg.autoSendInvites);

      const detected = cfg.provider || detectSmtpProvider(cfg.smtpHost);
      setProvider(detected);
      if (!SMTP_PROVIDERS.find((p) => p.id === detected)?.primary) {
        setShowOtherProviders(true);
      }
      setSmtpHost(cfg.smtpHost || "");
      setSmtpPort(String(cfg.smtpPort || 587));
      setSmtpEncryption(cfg.smtpEncryption || "tls");
      setSmtpUsername(cfg.smtpUsername || "");
      setSmtpPassword("");

      if (fallbackUserEmail) {
        setTestTo((prev) => prev || cfg.receiveEmail || cfg.replyToEmail || fallbackUserEmail);
      }
      const candidateDomain = emailDomainOf(cfg.fromEmail) || emailDomainOf(cfg.replyToEmail);
      if (candidateDomain && !isPublicMailboxDomain(candidateDomain)) {
        setDnsDomain((prev) => prev || candidateDomain);
      }
    },
    [isPlatform],
  );

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const res = await getMailConfigAction(scope);
    setLoading(false);
    if (!res.ok) {
      setLoadError(res.error);
      return;
    }
    setCanEdit(res.canEdit);
    setOrgName(res.orgName);
    setOrgLogo(res.orgLogo);
    setBrandColor(res.brandColor);
    hydrateFromConfig(res.config, res.userEmail);
  }, [hydrateFromConfig, scope]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const fromDomain = useMemo(() => emailDomainOf(fromEmail), [fromEmail]);
  const fromIsPublic = useMemo(() => Boolean(fromDomain) && isPublicMailboxDomain(fromDomain), [fromDomain]);

  // Auto-switch institution mode to "own" when a public mailbox (e.g. Gmail) is entered
  const effectiveUiMode: MailDeliveryMode = isPlatform
    ? "platform"
    : fromIsPublic || (config && !config.platformRelayAllowed)
      ? "own"
      : deliveryMode;

  const showSmtpCard = isPlatform || effectiveUiMode === "own" || Boolean(config?.ownReady);
  const showNoreplyField = isPlatform || (effectiveUiMode === "own" && Boolean(fromEmail.trim()) && !fromIsPublic);
  const showDomainAuth = isPlatform || (effectiveUiMode === "own" && !fromIsPublic);

  const activePreset = useMemo(() => getProviderPreset(provider), [provider]);
  const primaryPresets = useMemo(() => SMTP_PROVIDERS.filter((p) => p.primary), []);
  const secondaryPresets = useMemo(() => SMTP_PROVIDERS.filter((p) => !p.primary), []);

  // Preview values
  const previewName = senderName.trim() || orgName;
  const previewFrom =
    effectiveUiMode === "shared"
      ? config?.platformRelayFrom || fromEmail.trim() || "mailer@platform-domain"
      : fromEmail.trim() || smtpUsername.trim() || "you@yourdomain.com";
  const previewReply = replyToEmail.trim() || receiveEmail.trim() || previewFrom;

  function applyProviderPreset(nextId: MailProviderId, applyHost = true) {
    setProvider(nextId);
    const preset = getProviderPreset(nextId);
    if (applyHost) {
      if (preset.host) {
        setSmtpHost(preset.host);
        setSmtpPort(String(preset.port));
        setSmtpEncryption(preset.encryption);
      } else if (nextId === "webmail" && /gmail\.com|office365\.com|brevo|mailgun|zoho/i.test(smtpHost)) {
        setSmtpHost("");
        setSmtpPort("587");
        setSmtpEncryption("tls");
      }
    }
  }

  function prefillSmtpFromAddress(address: string) {
    const clean = address.trim().toLowerCase();
    const dom = emailDomainOf(clean);
    if (!clean) return;
    if (!smtpUsername.trim()) setSmtpUsername(clean);
    if (dom === "gmail.com" || dom === "googlemail.com") {
      applyProviderPreset("google", true);
    } else if (dom.includes("outlook.") || dom.includes("hotmail.") || dom.includes("live.")) {
      applyProviderPreset("microsoft", true);
    } else if (dom.includes("zoho.")) {
      applyProviderPreset("zoho", true);
    }
  }

  async function handleSaveIdentity(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || savingIdentity) return;
    setSavingIdentity(true);
    setIdentityMsg(null);
    const res = await saveMailIdentityAction(scope, {
      senderName,
      fromEmail,
      replyToEmail,
      receiveEmail: receiveEmail || replyToEmail,
      noreplyEmail: showNoreplyField ? noreplyEmail : "",
      deliveryMode: effectiveUiMode,
      allowSharedRelay: isPlatform ? allowSharedRelay : undefined,
      enabled,
      autoSendInvites: !isPlatform ? autoSendInvites : undefined,
    });
    setSavingIdentity(false);
    if (!res.ok) {
      setIdentityMsg({ tone: "err", text: res.error });
      return;
    }
    hydrateFromConfig(res.config);
    if (!isPlatform && res.config.effectiveMode === "own" && !res.config.ownReady) {
      prefillSmtpFromAddress(fromEmail);
      setIdentityMsg({
        tone: "info",
        text: fromIsPublic
          ? "Identity saved. Now connect your mailbox SMTP credentials below (for Gmail use smtp.gmail.com and an App Password)."
          : "Identity saved. Connect your mail server (SMTP) below to finish activating direct sending.",
      });
    } else {
      setIdentityMsg({
        tone: "ok",
        text: isPlatform
          ? "Platform sender and receiving addresses saved."
          : res.config.effectiveMode === "own"
            ? "Sender & receiving settings saved. Mail routes through your own server."
            : "Sender & receiving settings saved.",
      });
    }
  }

  async function handleConnectSmtp(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || verifyingSmtp) return;
    setVerifyingSmtp(true);
    setSmtpMsg(null);
    const res = await saveAndVerifySmtpAction(scope, {
      provider,
      host: smtpHost,
      port: Number(smtpPort) || 587,
      encryption: smtpEncryption,
      username: smtpUsername,
      password: smtpPassword,
      activateOwnMode: !isPlatform,
    });
    setVerifyingSmtp(false);
    if (!res.ok) {
      setSmtpMsg({ tone: "err", text: res.error });
      return;
    }
    hydrateFromConfig(res.config);
    setSmtpMsg({
      tone: "ok",
      text: isPlatform
        ? "Platform SMTP relay verified and connected."
        : "Your mail server passed live verification and is now connected.",
    });
  }

  async function handleDisconnectSmtp() {
    if (!canEdit || disconnecting) return;
    setDisconnecting(true);
    setSmtpMsg(null);
    const res = await disconnectSmtpAction(scope);
    setDisconnecting(false);
    if (!res.ok) {
      setSmtpMsg({ tone: "err", text: res.error });
      return;
    }
    hydrateFromConfig(res.config);
    setSmtpMsg({
      tone: "ok",
      text: isPlatform
        ? "Platform SMTP relay credentials cleared."
        : "Custom mail server disconnected. Switched back to shared platform relay.",
    });
  }

  async function handleSendTest(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || sendingTest) return;
    setSendingTest(true);
    setTestMsg(null);
    const res = await sendTestEmailAction(scope, testTo);
    setSendingTest(false);
    if (!res.ok) {
      setTestMsg({ tone: "err", text: res.error });
      return;
    }
    setTestMsg({
      tone: "ok",
      text: `Test email sent to ${res.to} from ${res.effectiveFrom}. Check your inbox (and try replying to verify receiving).`,
    });
  }

  async function handleCheckDns(event: React.FormEvent) {
    event.preventDefault();
    if (checkingDns) return;
    setCheckingDns(true);
    const res = await checkDomainDnsAction(scope, dnsDomain, provider);
    setCheckingDns(false);
    setDnsResult(res);
  }

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // clipboard blocked
    }
  }

  if (loading) {
    return (
      <div className="panel flex items-center justify-center gap-2.5 py-12 text-sm text-[var(--muted)]">
        <Loader2 size={18} className="animate-spin text-[var(--primary)]" />
        Loading email &amp; SMTP configuration...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="panel space-y-3">
        <div className="flex items-start gap-2.5 text-sm text-[var(--danger)]">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <p>{loadError}</p>
        </div>
        <button type="button" className="btn ghost slim" onClick={() => void loadConfig()}>
          <RefreshCw size={14} /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header status banner */}
      <section className="panel space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--primary)]/12 text-[var(--primary)]">
                <Mail size={16} />
              </span>
              <h2 className="text-base font-bold text-[var(--ink)] sm:text-lg">
                {isPlatform ? "Platform Mail Relay & Email Settings" : "Email Sending & Receiving (SMTP)"}
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
              {subtitle ??
                (isPlatform
                  ? "Configure the shared platform SMTP mail relay, sender identity, and receiving inbox for system notifications, support, and institutions using the shared relay."
                  : "Configure your institution's sending and receiving email addresses, choose between the shared platform mailer or your own SMTP server, and verify domain deliverability.")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`pill ${config?.ready ? "ok" : "wait"}`}>
              {config?.ready ? "Ready to send" : "Needs setup"}
            </span>
            <span className="pill muted">
              {isPlatform
                ? "Platform Relay"
                : config?.effectiveMode === "own"
                  ? "Own Mail Server"
                  : "Shared Relay"}
            </span>
          </div>
        </div>

        {config?.problem && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-[var(--ink)] sm:text-sm">
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-amber-600" />
            <span>{config.problem}</span>
          </div>
        )}

        {!canEdit && (
          <p className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3 py-2 text-xs text-[var(--muted)]">
            You have read-only access to email &amp; SMTP configuration.
          </p>
        )}
      </section>

      {/* Card 1: Sender & Receiving Identity + Live Inbox Preview */}
      <section className="panel space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">
              Sender Identity &amp; Receiving Addresses
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Control how your emails appear in recipients&apos; inboxes and where incoming replies land.
            </p>
          </div>
          {config?.updatedAt && config.updatedBy && (
            <span className="text-[0.72rem] text-[var(--muted)]">
              Last updated by {config.updatedBy}
            </span>
          )}
        </div>

        {/* Live Inbox Preview Card (modeled on Campaign Studio) */}
        <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] p-3.5 sm:p-4">
          <div className="mb-2 flex items-center justify-between gap-2 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
            <span>Live Inbox Preview</span>
            <span className="inline-flex items-center gap-1 font-semibold normal-case tracking-normal">
              <Inbox size={12} /> Receiving: {receiveEmail.trim() || previewReply || "Not set"}
            </span>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
            <div
              className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full text-sm font-bold text-white"
              style={{ background: brandColor || "var(--primary)" }}
            >
              {orgLogo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={orgLogo} alt={previewName} className="h-full w-full object-cover" />
              ) : (
                initialsOf(previewName)
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-1">
                <p className="truncate text-sm font-bold text-[var(--ink)]">
                  {previewName}{" "}
                  <span className="font-normal text-[var(--muted)]">&lt;{previewFrom}&gt;</span>
                </p>
                <span className="text-[0.7rem] text-[var(--muted)]">just now</span>
              </div>
              <p className="mt-0.5 truncate text-xs font-medium text-[var(--ink)]">
                {isPlatform
                  ? "Aegis Platform Notification — Account & Workspace Update"
                  : `You're invited to join ${previewName} on Aegis`}
              </p>
              {!isPlatform && effectiveUiMode === "shared" && (
                <p className="mt-1 text-[0.72rem] text-[var(--muted)]">
                  Sent through the platform mailer on behalf of {previewName}
                  {previewReply ? ` · replies go to ${previewReply}` : ""}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Dynamic Send-Path Guidance Note */}
        <div
          className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
            isPlatform
              ? "border-[var(--primary)]/25 bg-[var(--primary)]/6"
              : effectiveUiMode === "own"
                ? "border-emerald-500/25 bg-emerald-500/8"
                : "border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))]"
          }`}
        >
          <p className="font-bold text-[var(--ink)]">
            {isPlatform
              ? "Platform relay Sent-from"
              : fromIsPublic
                ? "Sending as Gmail or personal/public mailbox"
                : effectiveUiMode === "own"
                  ? "Sending from your organization's own domain"
                  : "Shared platform sender or your own mail server"}
          </p>
          <p className="mt-0.5 text-[var(--muted)]">
            {isPlatform
              ? "Use a verified address on your platform domain (for example mailer@yourdomain.org) and authenticate SPF, DKIM, and DMARC below for high inbox placement."
              : fromIsPublic
                ? `Connect ${fromEmail.trim() || "that mailbox"} under Your own mail server below — for Gmail use smtp.gmail.com (port 587) and a Google App Password.`
                : effectiveUiMode === "own"
                  ? "Connect your organization's SMTP server below (cPanel Webmail, Google Workspace, Microsoft 365, Brevo, Mailgun, or Zoho) and verify your domain DNS records."
                  : "Send immediately through the platform's shared relay under your institution's name with replies routed to your Reply-To inbox, or switch to Your own mail server to send directly."}
          </p>
        </div>

        <form onSubmit={handleSaveIdentity} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="field-label">
              Sender name (shown in inbox)
              <input
                className="field"
                required
                minLength={2}
                disabled={!canEdit}
                placeholder={isPlatform ? "Aegis Platform" : orgName}
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
              />
            </label>

            <label className="field-label">
              Reply-To email (recipient replies go here)
              <input
                className="field"
                type="email"
                required
                disabled={!canEdit}
                placeholder={isPlatform ? "support@yourplatform.org" : "hr@yourorganization.org"}
                value={replyToEmail}
                onChange={(e) => {
                  const val = e.target.value;
                  setReplyToEmail(val);
                  if (!receiveEmail || receiveEmail === replyToEmail) {
                    setReceiveEmail(val);
                  }
                }}
              />
            </label>

            <label className="field-label">
              Sent-from email
              <input
                className="field"
                type="email"
                required={isPlatform || effectiveUiMode === "own"}
                disabled={!canEdit}
                placeholder={isPlatform ? "mailer@yourplatform.org" : "notifications@yourorganization.org or you@gmail.com"}
                value={fromEmail}
                onChange={(e) => {
                  const val = e.target.value;
                  setFromEmail(val);
                  const dom = emailDomainOf(val);
                  if (dom && !isPublicMailboxDomain(dom) && !dnsDomain) {
                    setDnsDomain(dom);
                  }
                }}
              />
              <span className="mt-1 block text-[0.7rem] font-normal text-[var(--muted)]">
                {isPlatform
                  ? "The verified address outgoing platform and shared-relay mail sends from."
                  : fromIsPublic
                    ? "Public mailboxes (Gmail/Outlook/Yahoo) automatically use Your own mail server below."
                    : "Optional on Shared Relay; required when using your own mail server."}
              </span>
            </label>

            <label className="field-label">
              Receiving / Inbound inbox email
              <input
                className="field"
                type="email"
                disabled={!canEdit}
                placeholder={isPlatform ? "support@yourplatform.org" : "inbox@yourorganization.org"}
                value={receiveEmail}
                onChange={(e) => setReceiveEmail(e.target.value)}
              />
              <span className="mt-1 block text-[0.7rem] font-normal text-[var(--muted)]">
                {isPlatform
                  ? "Receives platform support alerts, inbound replies, and administrative notifications."
                  : "Receives institution contact inquiries, workspace alerts, and incoming replies."}
              </span>
            </label>

            {showNoreplyField && (
              <label className="field-label sm:col-span-2">
                No-reply address (optional, for automated system notices)
                <input
                  className="field"
                  type="email"
                  disabled={!canEdit}
                  placeholder={fromDomain ? `noreply@${fromDomain}` : "noreply@yourdomain.org"}
                  value={noreplyEmail}
                  onChange={(e) => setNoreplyEmail(e.target.value)}
                />
              </label>
            )}
          </div>

          {/* Delivery Mode Radio Cards (Institution Admin only) */}
          {!isPlatform && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                Mail Delivery Mode
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
                    effectiveUiMode === "shared"
                      ? "border-[var(--primary)] bg-[var(--primary)]/8 ring-1 ring-[var(--primary)]/25"
                      : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                  } ${fromIsPublic || !config?.platformRelayAllowed ? "opacity-60" : ""}`}
                >
                  <input
                    type="radio"
                    name="deliveryMode"
                    className="mt-1 h-4 w-4 accent-[var(--primary)]"
                    checked={effectiveUiMode === "shared"}
                    disabled={!canEdit || fromIsPublic || !config?.platformRelayAllowed}
                    onChange={() => setDeliveryMode("shared")}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-1.5">
                      <strong className="text-sm font-bold text-[var(--ink)]">Shared platform mailer</strong>
                      <span className={`pill ${config?.platformRelayReady ? "ok" : "muted"}`}>
                        {!config?.platformRelayAllowed
                          ? "Disabled"
                          : config?.platformRelayReady
                            ? "Relay ready"
                            : "Relay not set"}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-[var(--muted)]">
                      No SMTP server needed. Sends via the platform relay under your institution&apos;s name with replies routed to your Reply-To email.
                    </span>
                  </span>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
                    effectiveUiMode === "own"
                      ? "border-[var(--primary)] bg-[var(--primary)]/8 ring-1 ring-[var(--primary)]/25"
                      : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="deliveryMode"
                    className="mt-1 h-4 w-4 accent-[var(--primary)]"
                    checked={effectiveUiMode === "own"}
                    disabled={!canEdit}
                    onChange={() => {
                      setDeliveryMode("own");
                      prefillSmtpFromAddress(fromEmail || replyToEmail);
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-1.5">
                      <strong className="text-sm font-bold text-[var(--ink)]">Your own mail server</strong>
                      <span className={`pill ${config?.ownReady ? "ok" : "wait"}`}>
                        {config?.ownReady ? "Connected" : "Not connected"}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-[var(--muted)]">
                      Send directly from Gmail, Google Workspace, Microsoft 365, cPanel webmail, Brevo, Mailgun, or Zoho.
                    </span>
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* Policy Toggles */}
          <div className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                checked={enabled}
                disabled={!canEdit}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              <span>
                <strong className="block font-semibold text-[var(--ink)]">
                  {isPlatform ? "Enable platform email delivery" : "Enable institution email delivery"}
                </strong>
                <span className="text-[var(--muted)]">
                  Turn off temporarily to pause outbound emails without losing your SMTP credentials.
                </span>
              </span>
            </label>

            {isPlatform ? (
              <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                  checked={allowSharedRelay}
                  disabled={!canEdit}
                  onChange={(e) => setAllowSharedRelay(e.target.checked)}
                />
                <span>
                  <strong className="block font-semibold text-[var(--ink)]">
                    Allow institutions to use shared platform relay
                  </strong>
                  <span className="text-[var(--muted)]">
                    Lets institution admins send mail through this platform SMTP relay without configuring their own server.
                  </span>
                </span>
              </label>
            ) : (
              <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                  checked={autoSendInvites}
                  disabled={!canEdit}
                  onChange={(e) => setAutoSendInvites(e.target.checked)}
                />
                <span>
                  <strong className="block font-semibold text-[var(--ink)]">
                    Email staff invitations automatically
                  </strong>
                  <span className="text-[var(--muted)]">
                    When preparing workspace invites, also email each invite link automatically using this configuration.
                  </span>
                </span>
              </label>
            )}
          </div>

          {identityMsg && (
            <div
              className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                identityMsg.tone === "ok"
                  ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                  : identityMsg.tone === "info"
                    ? "border-[var(--primary)]/30 bg-[var(--primary)]/10 text-[var(--ink)]"
                    : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
              }`}
            >
              {identityMsg.tone === "err" ? <AlertCircle size={15} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={15} className="mt-0.5 shrink-0" />}
              <span>{identityMsg.text}</span>
            </div>
          )}

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" className="btn" disabled={savingIdentity}>
                {savingIdentity ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                {savingIdentity ? "Saving..." : "Save Sender & Receiving Settings"}
              </button>
            </div>
          )}
        </form>
      </section>

      {/* Card 2: Connect Your Mail Server (SMTP) */}
      {showSmtpCard && (
        <section className="panel space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Server size={16} className="text-[var(--primary)]" />
                <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                  {isPlatform
                    ? "Platform Mail Relay Server (SMTP)"
                    : config?.ownReady
                      ? "Your Connected Mail Server (SMTP)"
                      : "Connect Your Mail Server (SMTP)"}
                </h3>
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Choose your email provider or enter custom SMTP credentials. We run a live connection test before saving.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`pill ${config?.ownReady ? "ok" : "wait"}`}>
                {config?.ownReady ? "Connected" : "Not connected"}
              </span>
              {config?.verifiedAt && (
                <span className="text-[0.7rem] text-[var(--muted)]">
                  Verified {new Date(config.verifiedAt).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>

          {/* Provider Preset Cards */}
          <div className="space-y-2.5">
            <p className="text-[0.7rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
              Email Provider Presets
            </p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {primaryPresets.map((preset) => {
                const active = provider === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!canEdit}
                    aria-pressed={active}
                    onClick={() => applyProviderPreset(preset.id, true)}
                    className={`rounded-2xl border p-3 text-left transition ${
                      active
                        ? "border-[var(--primary)] bg-[var(--primary)]/10 ring-1 ring-[var(--primary)]/25"
                        : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                    }`}
                  >
                    <span className="block text-sm font-bold text-[var(--ink)]">{preset.label}</span>
                    <span className="mt-0.5 block text-[0.72rem] text-[var(--muted)]">{preset.tagline}</span>
                  </button>
                );
              })}
            </div>

            <div>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)] hover:underline"
                onClick={() => setShowOtherProviders((v) => !v)}
              >
                {showOtherProviders ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                Other SMTP relays (Brevo, Mailgun, Zoho Mail)
              </button>
              {showOtherProviders && (
                <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
                  {secondaryPresets.map((preset) => {
                    const active = provider === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={!canEdit}
                        aria-pressed={active}
                        onClick={() => applyProviderPreset(preset.id, true)}
                        className={`rounded-2xl border p-3 text-left transition ${
                          active
                            ? "border-[var(--primary)] bg-[var(--primary)]/10 ring-1 ring-[var(--primary)]/25"
                            : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                        }`}
                      >
                        <span className="block text-sm font-bold text-[var(--ink)]">{preset.label}</span>
                        <span className="mt-0.5 block text-[0.72rem] text-[var(--muted)]">{preset.tagline}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <p className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3 py-2 text-xs text-[var(--muted)]">
              <strong className="text-[var(--ink)]">{activePreset.label}:</strong> {activePreset.hint}
            </p>
          </div>

          {/* SMTP Credentials Form */}
          <form onSubmit={handleConnectSmtp} className="space-y-4">
            <div className="grid gap-3.5 sm:grid-cols-12">
              <label className="field-label sm:col-span-6">
                SMTP Host
                <input
                  className="field"
                  required
                  disabled={!canEdit}
                  placeholder={activePreset.host || "smtp.yourdomain.com"}
                  value={smtpHost}
                  onChange={(e) => {
                    setSmtpHost(e.target.value);
                    setProvider(detectSmtpProvider(e.target.value));
                  }}
                />
              </label>

              <label className="field-label sm:col-span-3">
                Port
                <input
                  className="field"
                  type="number"
                  min={1}
                  max={65535}
                  required
                  disabled={!canEdit}
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(e.target.value)}
                />
              </label>

              <label className="field-label sm:col-span-3">
                Security
                <select
                  className="field"
                  disabled={!canEdit}
                  value={smtpEncryption}
                  onChange={(e) => {
                    const next = e.target.value as MailEncryption;
                    setSmtpEncryption(next);
                    if (next === "ssl" && smtpPort === "587") setSmtpPort("465");
                    if (next === "tls" && smtpPort === "465") setSmtpPort("587");
                  }}
                >
                  <option value="tls">STARTTLS (587)</option>
                  <option value="ssl">SSL/TLS (465)</option>
                  <option value="none">None (25)</option>
                </select>
              </label>

              <label className="field-label sm:col-span-6">
                SMTP Username / Login
                <input
                  className="field"
                  required
                  disabled={!canEdit}
                  autoComplete="off"
                  placeholder={activePreset.userPlaceholder}
                  value={smtpUsername}
                  onChange={(e) => setSmtpUsername(e.target.value)}
                />
              </label>

              <label className="field-label sm:col-span-6">
                {activePreset.passLabel}
                <div className="relative">
                  <input
                    className="field pr-10"
                    type={showPassword ? "text" : "password"}
                    required={!config?.hasPassword}
                    disabled={!canEdit}
                    autoComplete="new-password"
                    placeholder={config?.hasPassword ? "Saved securely — leave blank to keep" : "Enter password or SMTP key"}
                    value={smtpPassword}
                    onChange={(e) => setSmtpPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[var(--muted)] hover:text-[var(--ink)]"
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                {config?.hasPassword && (
                  <span className="mt-1 block text-[0.7rem] font-normal text-[var(--muted)]">
                    Encrypted on server. Leave blank to keep your saved password, or enter a new one to replace it.
                  </span>
                )}
              </label>
            </div>

            {smtpMsg && (
              <div
                className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                  smtpMsg.tone === "ok"
                    ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                    : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                }`}
              >
                {smtpMsg.tone === "ok" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}
                <span>{smtpMsg.text}</span>
              </div>
            )}

            {canEdit && (
              <div className="flex flex-wrap items-center gap-2.5">
                <button type="submit" className="btn" disabled={verifyingSmtp}>
                  {verifyingSmtp ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
                  {verifyingSmtp
                    ? "Testing SMTP handshake..."
                    : isPlatform
                      ? "Check and Save Relay"
                      : "Check and Connect"}
                </button>
                {(config?.ownReady || config?.hasPassword || config?.smtpHost) && (
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={disconnecting}
                    onClick={() => void handleDisconnectSmtp()}
                  >
                    {disconnecting ? <Loader2 size={15} className="animate-spin" /> : <Unplug size={15} />}
                    {isPlatform ? "Clear Relay" : "Disconnect"}
                  </button>
                )}
              </div>
            )}
          </form>
        </section>
      )}

      {/* Card 3: Send Test Email Strip */}
      <section className="panel space-y-3">
        <div className="flex items-center gap-2">
          <Send size={15} className="text-[var(--primary)]" />
          <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">Send Yourself a Test Email</h3>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Send a live test message through your active delivery route and reply to it to confirm both sending and receiving work end-to-end.
        </p>
        <form onSubmit={handleSendTest} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <input
            className="field flex-1"
            type="email"
            required
            disabled={!canEdit || sendingTest}
            placeholder="recipient@example.com"
            value={testTo}
            onChange={(e) => setTestTo(e.target.value)}
          />
          <button type="submit" className="btn shrink-0" disabled={!canEdit || sendingTest || !config?.ready}>
            {sendingTest ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            {sendingTest ? "Sending..." : "Send Test Email"}
          </button>
        </form>
        {testMsg && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
              testMsg.tone === "ok"
                ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
            }`}
          >
            {testMsg.tone === "ok" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}
            <span>{testMsg.text}</span>
          </div>
        )}
      </section>

      {/* Card 4: Domain & Deliverability (SPF / DKIM / DMARC / MX) */}
      <section className="panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe size={16} className="text-[var(--primary)]" />
            <div>
              <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">Domain &amp; Deliverability (SPF, DKIM, DMARC, MX)</h3>
              <p className="text-xs text-[var(--muted)]">
                Verify DNS records on your sending &amp; receiving domain so emails stay out of spam and replies arrive reliably.
              </p>
            </div>
          </div>
        </div>

        {!showDomainAuth ? (
          <p className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3.5 py-3 text-xs text-[var(--muted)]">
            {fromIsPublic
              ? "Domain DNS setup is not needed for public mailboxes like Gmail or Outlook — your email provider already manages SPF, DKIM, and MX."
              : "Domain DNS authentication is handled automatically while using the Shared Platform Mailer. Switch to Your own mail server with a custom domain to verify your own DNS records."}
          </p>
        ) : (
          <div className="space-y-4">
            <form onSubmit={handleCheckDns} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <input
                className="field flex-1"
                required
                placeholder="yourorganization.org"
                value={dnsDomain}
                onChange={(e) => setDnsDomain(e.target.value)}
              />
              <button type="submit" className="btn ghost shrink-0" disabled={checkingDns}>
                {checkingDns ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                {checkingDns ? "Checking DNS..." : "Check DNS Records"}
              </button>
            </form>

            {dnsResult && !dnsResult.ok && dnsResult.error && (
              <p className="text-xs text-[var(--danger)]">{dnsResult.error}</p>
            )}

            {dnsResult && dnsResult.ok && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`pill ${dnsResult.spfOk ? "ok" : "wait"}`}>
                    SPF: {dnsResult.spfOk ? "Found" : "Missing"}
                  </span>
                  <span className={`pill ${dnsResult.dmarcOk ? "ok" : "wait"}`}>
                    DMARC: {dnsResult.dmarcOk ? "Found" : "Missing"}
                  </span>
                  <span className={`pill ${dnsResult.mxOk ? "ok" : "wait"}`}>
                    MX (Receiving): {dnsResult.mxOk ? `${dnsResult.mxHosts.length} record${dnsResult.mxHosts.length === 1 ? "" : "s"}` : "Missing"}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {dnsResult.records.map((rec) => {
                    const hostKey = `${rec.label}-host`;
                    const valKey = `${rec.label}-val`;
                    return (
                      <div
                        key={rec.label}
                        className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-[var(--primary)]/12 px-1.5 py-0.5 font-mono text-[0.68rem] font-bold text-[var(--primary)]">
                              {rec.type}
                            </span>
                            <strong className="text-[var(--ink)]">{rec.label}</strong>
                          </div>
                          <span
                            className={`pill ${
                              rec.status === "found" ? "ok" : rec.status === "manual" ? "muted" : "wait"
                            }`}
                          >
                            {rec.status === "found" ? "Detected" : rec.status === "manual" ? "Provider-specific" : "Add to DNS"}
                          </span>
                        </div>

                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2">
                            <div className="flex items-center justify-between gap-1 text-[0.68rem] text-[var(--muted)]">
                              <span>Host / Name</span>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                                onClick={() => void copyText(hostKey, rec.host)}
                              >
                                {copiedKey === hostKey ? <Check size={11} /> : <Copy size={11} />}
                                {copiedKey === hostKey ? "Copied" : "Copy"}
                              </button>
                            </div>
                            <code className="mt-1 block break-all font-mono text-[0.72rem] text-[var(--ink)]">
                              {rec.host}
                            </code>
                          </div>

                          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2">
                            <div className="flex items-center justify-between gap-1 text-[0.68rem] text-[var(--muted)]">
                              <span>{rec.observed ? "Detected Value" : "Recommended Value"}</span>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                                onClick={() => void copyText(valKey, rec.observed || rec.value)}
                              >
                                {copiedKey === valKey ? <Check size={11} /> : <Copy size={11} />}
                                {copiedKey === valKey ? "Copied" : "Copy"}
                              </button>
                            </div>
                            <code className="mt-1 block break-all font-mono text-[0.72rem] text-[var(--ink)]">
                              {rec.observed || rec.value}
                            </code>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
