"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  Inbox,
  KeyRound,
  Loader2,
  Mail,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unplug,
  X,
} from "lucide-react";
import {
  MAIL_SETUP_GUIDES,
  type MailGuideCategory,
  type MailSetupGuide,
} from "@/lib/config-guides";
import { useBackgroundJobs } from "@/components/workspace/background-jobs";
import {
  SMTP_PROVIDERS,
  detectSmtpProvider,
  emailDomainOf,
  getProviderPreset,
  inferImapHost,
  isGmailAddress,
  isPublicMailboxDomain,
  type DomainDnsCheckResult,
  type MailCounts,
  type MailDeliveryMode,
  type MailEncryption,
  type MailMessageRecord,
  type MailProviderId,
  type MailScope,
  type PublicMailConfig,
} from "@/lib/mail-types";

type MailConfigPanelProps = {
  scope: MailScope;
  subtitle?: string;
};

type MailPanelTab = "config" | "sent" | "received";
type SetupMode = "cpanel" | "gmail" | "advanced";

const CPANEL_GUIDE_IDS = new Set(["cpanel-general", "namecheap-cpanel", "godaddy-cpanel"]);

function isRelayHostName(host: string): boolean {
  return /sendgrid|brevo|sendinblue|mailgun|postmark|amazonaws\.com|sparkpost|mailjet|resend\.com/i.test(host);
}

function initialsOf(name: string): string {
  const parts = String(name || "A").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "A";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function callMailApi<T>(scope: MailScope, action: string, payload?: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/mail/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    body: JSON.stringify({ scope, action, payload: payload ?? {} }),
  });
  const data = await response.json().catch(() => null);
  if (!data) {
    throw new Error(`Server returned an invalid response (HTTP ${response.status}).`);
  }
  return data as T;
}

export function MailConfigPanel({ scope, subtitle }: MailConfigPanelProps) {
  const isPlatform = scope === "platform";
  const { runJob } = useBackgroundJobs();
  const mailHref = isPlatform ? "/app/platform/configuration?tab=email" : "/app/settings?tab=email";

  const [activeTab, setActiveTab] = useState<MailPanelTab>("config");
  const [setupMode, setSetupMode] = useState<SetupMode>("cpanel");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mt = new URLSearchParams(window.location.search).get("mailTab");
    if (mt === "config" || mt === "sent" || mt === "received") {
      setActiveTab(mt);
    }
  }, []);

  function switchMailTab(next: MailPanelTab) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("mailTab", next);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }
  const [gmailAppPassword, setGmailAppPassword] = useState("");
  const [showGmailPass, setShowGmailPass] = useState(false);
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [gmailMsg, setGmailMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Quick cPanel Setup state
  const [cpanelUsername, setCpanelUsername] = useState("");
  const [cpanelServer, setCpanelServer] = useState("");
  const [cpanelPassword, setCpanelPassword] = useState("");
  const [showCpanelPass, setShowCpanelPass] = useState(false);
  const [cpanelCustomPorts, setCpanelCustomPorts] = useState(false);
  const [showCpanelCredsEdit, setShowCpanelCredsEdit] = useState(false);
  const [connectingCpanel, setConnectingCpanel] = useState(false);
  const [cpanelMsg, setCpanelMsg] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);
  const [savingCpanelIdentity, setSavingCpanelIdentity] = useState(false);
  const [cpanelIdentityMsg, setCpanelIdentityMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [config, setConfig] = useState<PublicMailConfig | null>(null);
  const [counts, setCounts] = useState<MailCounts>({ sent: 0, received: 0, unread: 0 });
  const [canEdit, setCanEdit] = useState(true);
  const [orgName, setOrgName] = useState(isPlatform ? "Aegis Platform" : "Your Organization");
  const [orgLogo, setOrgLogo] = useState<string | undefined>(undefined);
  const [brandColor, setBrandColor] = useState<string | undefined>(undefined);

  // Identity & receiving form state
  const [senderName, setSenderName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [sameReplyEmail, setSameReplyEmail] = useState(true);
  const [replyToEmail, setReplyToEmail] = useState("");
  const [receiveEmail, setReceiveEmail] = useState("");
  const [noreplyEmail, setNoreplyEmail] = useState("");
  const [allowSharedRelay, setAllowSharedRelay] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [autoSendInvites, setAutoSendInvites] = useState(true);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identityMsg, setIdentityMsg] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);

  // SMTP + IMAP form state
  const [provider, setProvider] = useState<MailProviderId>("webmail");
  const [showOtherProviders, setShowOtherProviders] = useState(false);
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpEncryption, setSmtpEncryption] = useState<MailEncryption>("tls");
  const [smtpUsername, setSmtpUsername] = useState("");
  const [smtpPassword, setSmtpPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [showImapOverride, setShowImapOverride] = useState(false);
  const [imapHost, setImapHost] = useState("");
  const [imapPort, setImapPort] = useState("993");
  const [imapEncryption, setImapEncryption] = useState<MailEncryption>("ssl");
  const [imapUsername, setImapUsername] = useState("");
  const [imapPassword, setImapPassword] = useState("");

  const [verifyingSmtp, setVerifyingSmtp] = useState(false);
  const [testingImap, setTestingImap] = useState(false);
  const [imapTestMsg, setImapTestMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [smtpMsg, setSmtpMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Interactive Provider Setup Instructions state (automatically follows Gmail vs Own Domain mode!)
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideCategory, setGuideCategory] = useState<MailGuideCategory>("free");
  const [selectedGuideId, setSelectedGuideId] = useState<string>("free-gmail");

  useEffect(() => {
    if (setupMode === "gmail") {
      setGuideCategory("free");
      setSelectedGuideId("free-gmail");
    } else if (setupMode === "cpanel") {
      setGuideCategory("domain");
      setSelectedGuideId("cpanel-general");
    } else if (guideCategory === "free" && selectedGuideId === "free-gmail") {
      setGuideCategory("domain");
      setSelectedGuideId("godaddy-m365");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupMode]);

  // Test email state
  const [testTo, setTestTo] = useState("");
  const [sendingTest, setSendingTest] = useState(false);
  const [testMsg, setTestMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Domain DNS check state
  const [dnsDomain, setDnsDomain] = useState("");
  const [checkingDns, setCheckingDns] = useState(false);
  const [dnsResult, setDnsResult] = useState<DomainDnsCheckResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Sent & Received mailbox state
  const [messages, setMessages] = useState<MailMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [syncingInbox, setSyncingInbox] = useState(false);
  const [mailboxNotice, setMailboxNotice] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);

  // Compose modal/drawer state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [sendingCompose, setSendingCompose] = useState(false);

  // Inline Reply state (in Received tab)
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyBody, setReplyBody] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const hydrateFromConfig = useCallback(
    (cfg: PublicMailConfig, fallbackUserEmail?: string) => {
      setConfig(cfg);
      setSenderName(cfg.senderName || "");
      setFromEmail(cfg.fromEmail || "");
      const aligned =
        !cfg.fromEmail ||
        ((!cfg.replyToEmail || cfg.replyToEmail === cfg.fromEmail) &&
          (!cfg.receiveEmail || cfg.receiveEmail === cfg.fromEmail));
      setSameReplyEmail(aligned);
      setReplyToEmail(cfg.replyToEmail || cfg.fromEmail || "");
      setReceiveEmail(cfg.receiveEmail || cfg.replyToEmail || cfg.fromEmail || "");
      setNoreplyEmail(cfg.noreplyEmail || "");
      setAllowSharedRelay(cfg.allowSharedRelay);
      setEnabled(cfg.enabled);
      setAutoSendInvites(cfg.autoSendInvites);

      const detected = cfg.provider || detectSmtpProvider(cfg.smtpHost);
      setProvider(detected);
      if (!SMTP_PROVIDERS.find((p) => p.id === detected)?.primary) {
        setShowOtherProviders(true);
      }
      // Choose the matching quick-setup view based on the saved provider/domain
      if (detected === "google" || (!cfg.smtpHost && isGmailAddress(cfg.fromEmail))) {
        setSetupMode("gmail");
      } else if (detected === "webmail" && cfg.smtpHost && !isRelayHostName(cfg.smtpHost)) {
        setSetupMode("cpanel");
      } else if (cfg.ownReady) {
        setSetupMode("advanced");
      } else if (cfg.fromEmail && !isPublicMailboxDomain(emailDomainOf(cfg.fromEmail))) {
        setSetupMode("cpanel");
      } else {
        setSetupMode("gmail");
      }
      setGmailAppPassword("");
      setCpanelPassword("");
      setCpanelUsername(cfg.smtpUsername || cfg.fromEmail || "");
      setCpanelServer(cfg.imapHost || cfg.smtpHost || "");
      setSmtpHost(cfg.smtpHost || "");
      setSmtpPort(String(cfg.smtpPort || 587));
      setSmtpEncryption(cfg.smtpEncryption || "tls");
      setSmtpUsername(cfg.smtpUsername || "");
      setSmtpPassword("");

      setImapHost(cfg.imapHost || "");
      setImapPort(String(cfg.imapPort || 993));
      setImapEncryption(cfg.imapEncryption || "ssl");
      setImapUsername(cfg.imapUsername || "");
      setImapPassword("");
      if (cfg.imapHost || cfg.imapUsername) {
        setShowImapOverride(true);
      }

      if (fallbackUserEmail) {
        setTestTo((prev) => prev || cfg.receiveEmail || cfg.replyToEmail || fallbackUserEmail);
      }
      const candidateDomain = emailDomainOf(cfg.fromEmail) || emailDomainOf(cfg.replyToEmail);
      if (candidateDomain && !isPublicMailboxDomain(candidateDomain)) {
        setDnsDomain((prev) => prev || candidateDomain);
      }
    },
    [],
  );

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(`/api/mail/config?scope=${encodeURIComponent(scope)}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });
      const res = await response.json().catch(() => null);
      if (!res || !res.ok) {
        setLoadError(res?.error || `Could not load email configuration (HTTP ${response.status}).`);
        return;
      }
      setCanEdit(Boolean(res.canEdit));
      setOrgName(res.orgName || (isPlatform ? "Aegis Platform" : "Your Organization"));
      setOrgLogo(res.orgLogo);
      setBrandColor(res.brandColor);
      if (res.counts) setCounts(res.counts);
      hydrateFromConfig(res.config, res.userEmail);
    } catch (err) {
      setLoadError(
        err instanceof Error && err.name === "AbortError"
          ? "Loading email configuration timed out. Click Retry to try again."
          : err instanceof Error
            ? err.message
            : "Could not load email configuration. Please refresh and try again.",
      );
    } finally {
      window.clearTimeout(timer);
      setLoading(false);
    }
  }, [hydrateFromConfig, isPlatform, scope]);

  const loadMessages = useCallback(
    async (dir: "sent" | "received", query = "") => {
      setLoadingMessages(true);
      try {
        const params = new URLSearchParams({ scope, direction: dir });
        if (query.trim()) params.set("search", query.trim());
        const response = await fetch(`/api/mail/messages?${params.toString()}`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });
        const res = await response.json().catch(() => null);
        if (!res || !res.ok) {
          setMailboxNotice({ tone: "err", text: res?.error || "Could not load emails." });
          return;
        }
        setMessages(res.messages ?? []);
        if (res.counts) setCounts(res.counts);
        setSelectedMsgId((prev) => {
          if (prev && (res.messages ?? []).some((m: MailMessageRecord) => m.id === prev)) return prev;
          return res.messages?.[0]?.id ?? null;
        });
      } catch (err) {
        setMailboxNotice({
          tone: "err",
          text: err instanceof Error ? err.message : "Could not load emails.",
        });
      } finally {
        setLoadingMessages(false);
      }
    },
    [scope],
  );

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (activeTab === "sent" || activeTab === "received") {
      setMailboxNotice(null);
      setReplyOpen(false);
      setReplyBody("");
      void loadMessages(activeTab, searchQuery);
    }
  }, [activeTab, loadMessages, searchQuery]);

  const fromDomain = useMemo(() => emailDomainOf(fromEmail), [fromEmail]);
  const fromIsPublic = useMemo(() => Boolean(fromDomain) && isPublicMailboxDomain(fromDomain), [fromDomain]);

  const effectiveUiMode: MailDeliveryMode = isPlatform ? "platform" : "own";

  const showSmtpCard = isPlatform || effectiveUiMode === "own" || Boolean(config?.ownReady);
  const showNoreplyField = isPlatform || (effectiveUiMode === "own" && Boolean(fromEmail.trim()) && !fromIsPublic);
  const showDomainAuth = isPlatform || (effectiveUiMode === "own" && !fromIsPublic);

  const activePreset = useMemo(() => getProviderPreset(provider), [provider]);
  const primaryPresets = useMemo(() => SMTP_PROVIDERS.filter((p) => p.primary), []);
  const secondaryPresets = useMemo(() => SMTP_PROVIDERS.filter((p) => !p.primary), []);
  const previewImapHost = useMemo(() => inferImapHost(provider, smtpHost, imapHost), [provider, smtpHost, imapHost]);
  const guidesInCategory = useMemo(
    () => MAIL_SETUP_GUIDES.filter((g) => g.category === guideCategory),
    [guideCategory],
  );
  const activeGuide: MailSetupGuide = useMemo(
    () =>
      guidesInCategory.find((g) => g.id === selectedGuideId) ??
      guidesInCategory[0] ??
      MAIL_SETUP_GUIDES[0],
    [guidesInCategory, selectedGuideId],
  );

  function applySetupGuide(guide: MailSetupGuide) {
    setSmtpMsg(null);
    setImapTestMsg(null);
    setCpanelMsg(null);
    if (guide.id === "free-gmail") {
      setSetupMode("gmail");
      setProvider("google");
      setSmtpHost(guide.smtpHost);
      setSmtpPort(String(guide.smtpPort));
      setSmtpEncryption(guide.smtpEncryption);
      setImapHost(guide.imapHost);
      setImapPort(String(guide.imapPort));
      setImapEncryption(guide.imapEncryption);
      return;
    }
    const domainGuess = fromDomain && !isPublicMailboxDomain(fromDomain) ? `mail.${fromDomain}` : "";
    if (CPANEL_GUIDE_IDS.has(guide.id)) {
      setSetupMode("cpanel");
      setProvider("webmail");
      const suggestedHost = guide.imapHost || guide.smtpHost || domainGuess;
      if (suggestedHost) {
        setCpanelServer(suggestedHost);
        setSmtpHost(suggestedHost);
        setImapHost(suggestedHost);
      }
      setSmtpPort(String(guide.smtpPort || 465));
      setSmtpEncryption(guide.smtpEncryption || "ssl");
      setImapPort(String(guide.imapPort || 993));
      setImapEncryption(guide.imapEncryption || "ssl");
      setCpanelMsg({
        tone: "info",
        text: `Switched to Quick cPanel Setup (${guide.name}). Paste your cPanel Username, Incoming Server, and Password below, then click Verify & Connect cPanel Email.`,
      });
      return;
    }
    setSetupMode("advanced");
    setProvider(guide.providerId);
    if (!SMTP_PROVIDERS.find((p) => p.id === guide.providerId)?.primary) {
      setShowOtherProviders(true);
    }
    setSmtpHost(guide.smtpHost || domainGuess);
    setSmtpPort(String(guide.smtpPort));
    setSmtpEncryption(guide.smtpEncryption);
    if (guide.imapHost) {
      setImapHost(guide.imapHost);
      setImapPort(String(guide.imapPort));
      setImapEncryption(guide.imapEncryption);
      setShowImapOverride(true);
    } else if (domainGuess) {
      setImapHost(domainGuess);
      setImapPort(String(guide.imapPort));
      setImapEncryption(guide.imapEncryption);
    }
    if (!smtpUsername.trim() && fromEmail.trim()) {
      setSmtpUsername(fromEmail.trim());
    }
    setSmtpMsg({
      tone: "ok",
      text: `Applied ${guide.name} server defaults${guide.smtpHost ? ` (${guide.smtpHost}:${guide.smtpPort})` : ""}. Enter your mailbox login and password below, then click Check and Connect.`,
    });
  }

  async function handleTestImap(override?: {
    host?: string;
    port?: number;
    encryption?: MailEncryption;
    username?: string;
    password?: string;
  }) {
    if (!canEdit || testingImap) return;
    setTestingImap(true);
    setImapTestMsg(null);
    try {
      const res = await callMailApi<{ ok: true; totalInMailbox: number; message: string } | { ok: false; error: string }>(
        scope,
        "testImap",
        override
          ? {
              provider: "webmail",
              smtpHost: override.host ?? cpanelServer,
              smtpUsername: override.username ?? fromEmail,
              smtpPassword: override.password ?? cpanelPassword,
              imapHost: override.host ?? cpanelServer,
              imapPort: override.port ?? (Number(imapPort) || 993),
              imapEncryption: override.encryption ?? imapEncryption,
              imapUsername: override.username ?? fromEmail,
              imapPassword: override.password ?? cpanelPassword,
            }
          : {
              provider,
              smtpHost,
              smtpUsername,
              smtpPassword,
              imapHost: showImapOverride ? imapHost : "",
              imapPort: Number(imapPort) || 993,
              imapEncryption,
              imapUsername: showImapOverride ? imapUsername : "",
              imapPassword: showImapOverride ? imapPassword : "",
            },
      );
      if (!res.ok) {
        setImapTestMsg({ tone: "err", text: res.error });
      } else {
        setImapTestMsg({ tone: "ok", text: res.message });
      }
    } catch (err) {
      setImapTestMsg({ tone: "err", text: err instanceof Error ? err.message : "IMAP check failed." });
    } finally {
      setTestingImap(false);
    }
  }

  const previewName = senderName.trim() || orgName;
  const previewFrom = fromEmail.trim() || smtpUsername.trim() || "you@yourdomain.com";
  const previewReply = sameReplyEmail
    ? fromEmail.trim() || replyToEmail.trim() || previewFrom
    : replyToEmail.trim() || receiveEmail.trim() || previewFrom;

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMsgId) ?? null,
    [messages, selectedMsgId],
  );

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
      if (!imapHost && preset.imapHost) {
        setImapPort(String(preset.imapPort));
        setImapEncryption(preset.imapEncryption);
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
    const effectiveReply = sameReplyEmail && fromEmail.trim() ? fromEmail.trim() : replyToEmail;
    const effectiveReceive = sameReplyEmail && fromEmail.trim() ? fromEmail.trim() : receiveEmail || effectiveReply;
    try {
      const res = await callMailApi<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }>(
        scope,
        "saveIdentity",
        {
          senderName,
          fromEmail,
          replyToEmail: effectiveReply,
          receiveEmail: effectiveReceive,
          sameReplyEmail,
          noreplyEmail: showNoreplyField ? noreplyEmail : "",
          deliveryMode: effectiveUiMode,
          allowSharedRelay: isPlatform ? allowSharedRelay : undefined,
          enabled,
          autoSendInvites: !isPlatform ? autoSendInvites : undefined,
        },
      );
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
            : "Identity saved. Connect your mail server (SMTP) below to send and receive replies directly from this email.",
        });
      } else {
        setIdentityMsg({
          tone: "ok",
          text: isPlatform
            ? "Platform sender and receiving addresses saved."
            : res.config.effectiveMode === "own"
              ? `Saved. Outgoing emails send from ${res.config.effectiveFrom} and replies return to ${res.config.effectiveReplyTo}.`
              : `Saved. Replies return to ${res.config.effectiveReplyTo}.`,
        });
      }
    } catch (err) {
      setIdentityMsg({ tone: "err", text: err instanceof Error ? err.message : "Could not save settings." });
    } finally {
      setSavingIdentity(false);
    }
  }

  async function handleConnectSmtp(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || verifyingSmtp) return;
    setVerifyingSmtp(true);
    setSmtpMsg(null);
    try {
      const res = await callMailApi<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }>(
        scope,
        "connectSmtp",
        {
          provider,
          host: smtpHost,
          port: Number(smtpPort) || 587,
          encryption: smtpEncryption,
          username: smtpUsername,
          password: smtpPassword,
          imapHost: showImapOverride ? imapHost : "",
          imapPort: Number(imapPort) || 993,
          imapEncryption,
          imapUsername: showImapOverride ? imapUsername : "",
          imapPassword: showImapOverride ? imapPassword : "",
          activateOwnMode: !isPlatform,
        },
      );
      if (!res.ok) {
        setSmtpMsg({ tone: "err", text: res.error });
        return;
      }
      hydrateFromConfig(res.config);
      setSmtpMsg({
        tone: "ok",
        text: isPlatform
          ? `Platform mail server verified (${res.config.effectiveFrom}).`
          : `Connected! Outgoing emails now send from ${res.config.effectiveFrom} and replies return to ${res.config.effectiveReplyTo}.`,
      });
    } catch (err) {
      setSmtpMsg({ tone: "err", text: err instanceof Error ? err.message : "SMTP verification failed." });
    } finally {
      setVerifyingSmtp(false);
    }
  }

  async function handleQuickConnectGmail(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || connectingGmail) return;
    setConnectingGmail(true);
    setGmailMsg(null);
    try {
      const res = await callMailApi<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }>(
        scope,
        "quickConnectGmail",
        {
          senderName: senderName || orgName,
          gmailEmail: fromEmail,
          appPassword: gmailAppPassword,
          autoSendInvites: !isPlatform ? autoSendInvites : undefined,
          allowSharedRelay: isPlatform ? allowSharedRelay : undefined,
        },
      );
      if (!res.ok) {
        setGmailMsg({ tone: "err", text: res.error });
        return;
      }
      hydrateFromConfig(res.config);
      setTestTo((prev) => prev || res.config.effectiveFrom);
      setGmailMsg({
        tone: "ok",
        text: `Gmail connected! Outgoing emails now send from ${res.config.effectiveFrom} and replies automatically sync into your Received Emails tab.`,
      });
    } catch (err) {
      setGmailMsg({ tone: "err", text: err instanceof Error ? err.message : "Could not connect Gmail." });
    } finally {
      setConnectingGmail(false);
    }
  }

  async function handleQuickConnectCpanel(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || connectingCpanel) return;
    setConnectingCpanel(true);
    setCpanelMsg(null);
    setImapTestMsg(null);
    try {
      const res = await callMailApi<
        | {
            ok: true;
            config: PublicMailConfig;
            smtpPort: number;
            smtpEncryption: MailEncryption;
            imapVerified: boolean;
            imapNote: string;
          }
        | { ok: false; error: string }
      >(scope, "quickConnectCpanel", {
        senderName: senderName || orgName,
        username: cpanelUsername || fromEmail,
        incomingServer: cpanelServer,
        password: cpanelPassword,
        useCustomPorts: cpanelCustomPorts,
        smtpPort: cpanelCustomPorts ? Number(smtpPort) || 465 : undefined,
        smtpEncryption: cpanelCustomPorts ? smtpEncryption : undefined,
        imapPort: cpanelCustomPorts ? Number(imapPort) || 993 : undefined,
        imapEncryption: cpanelCustomPorts ? imapEncryption : undefined,
        autoSendInvites: !isPlatform ? autoSendInvites : undefined,
        allowSharedRelay: isPlatform ? allowSharedRelay : undefined,
      });
      if (!res.ok) {
        setCpanelMsg({ tone: "err", text: res.error });
        return;
      }
      hydrateFromConfig(res.config);
      setSetupMode("cpanel");
      setShowCpanelCredsEdit(false);
      setTestTo((prev) => prev || res.config.effectiveFrom);
      const encLabel = res.smtpEncryption === "ssl" ? "SSL/TLS" : res.smtpEncryption === "tls" ? "STARTTLS" : "Plain";
      setCpanelMsg({
        tone: res.imapVerified ? "ok" : "info",
        text: res.imapVerified
          ? `cPanel email connected! Outgoing SMTP (${res.config.smtpHost}:${res.smtpPort} ${encLabel}) and Incoming IMAP (${res.config.resolvedImapHost}:${res.config.imapPort}) are both verified for ${res.config.effectiveFrom}.`
          : `cPanel outgoing SMTP connected (${res.config.smtpHost}:${res.smtpPort} ${encLabel}) for ${res.config.effectiveFrom}. ${res.imapNote}`,
      });
    } catch (err) {
      setCpanelMsg({ tone: "err", text: err instanceof Error ? err.message : "Could not connect cPanel email." });
    } finally {
      setConnectingCpanel(false);
    }
  }

  async function handleSaveCpanelSenderIdentity(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || savingCpanelIdentity) return;
    setSavingCpanelIdentity(true);
    setCpanelIdentityMsg(null);
    const effectiveReply = sameReplyEmail && fromEmail.trim() ? fromEmail.trim() : (replyToEmail.trim() || cpanelUsername.trim() || fromEmail.trim());
    const effectiveReceive = sameReplyEmail && fromEmail.trim() ? fromEmail.trim() : (receiveEmail.trim() || effectiveReply);
    try {
      const res = await callMailApi<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }>(
        scope,
        "saveIdentity",
        {
          senderName: senderName.trim() || orgName,
          fromEmail: fromEmail.trim(),
          replyToEmail: effectiveReply,
          receiveEmail: effectiveReceive,
          sameReplyEmail,
          deliveryMode: isPlatform ? "platform" : "own",
          allowSharedRelay: isPlatform ? allowSharedRelay : undefined,
          enabled: true,
          autoSendInvites: !isPlatform ? autoSendInvites : undefined,
        },
      );
      if (!res.ok) {
        setCpanelIdentityMsg({ tone: "err", text: res.error });
        return;
      }
      hydrateFromConfig(res.config);
      setSetupMode("cpanel");
      setCpanelIdentityMsg({
        tone: "ok",
        text: `Updated! Outgoing emails now send from ${res.config.effectiveFrom} while keeping your connected cPanel server (${res.config.smtpHost}) and credentials intact.`,
      });
    } catch (err) {
      setCpanelIdentityMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Could not update Sent-from email.",
      });
    } finally {
      setSavingCpanelIdentity(false);
    }
  }

  async function handleDisconnectSmtp() {
    if (!canEdit || disconnecting) return;
    setDisconnecting(true);
    setSmtpMsg(null);
    setGmailMsg(null);
    setCpanelMsg(null);
    try {
      const res = await callMailApi<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }>(
        scope,
        "disconnectSmtp",
      );
      if (!res.ok) {
        setSmtpMsg({ tone: "err", text: res.error });
        setGmailMsg({ tone: "err", text: res.error });
        setCpanelMsg({ tone: "err", text: res.error });
        return;
      }
      hydrateFromConfig(res.config);
      const okText = isPlatform
        ? "Platform SMTP relay credentials cleared."
        : "Institution mail server disconnected and credentials cleared.";
      setSmtpMsg({ tone: "ok", text: okText });
      setGmailMsg({ tone: "ok", text: okText });
      setCpanelMsg({ tone: "ok", text: okText });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not disconnect.";
      setSmtpMsg({ tone: "err", text: msg });
      setGmailMsg({ tone: "err", text: msg });
      setCpanelMsg({ tone: "err", text: msg });
    } finally {
      setDisconnecting(false);
    }
  }

  async function handleSendTest(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || sendingTest) return;
    setSendingTest(true);
    setTestMsg(null);
    const targetEmail = testTo;
    try {
      const res = await runJob({
        title: `Sending test email to ${targetEmail || "recipient"}`,
        detail: "Running in background — you can switch tabs freely.",
        href: mailHref,
        hrefLabel: "Open Email & SMTP",
        work: () =>
          callMailApi<
            | { ok: true; messageId: string; effectiveFrom: string; effectiveMode: MailDeliveryMode; to: string; counts: MailCounts }
            | { ok: false; error: string }
          >(scope, "sendTest", { toEmail: targetEmail }),
        onSuccess: (r) =>
          r.ok
            ? { title: "Test email sent", detail: `Delivered to ${r.to} from ${r.effectiveFrom}`, tone: "ok" }
            : { title: "Test email failed", detail: r.error, tone: "err" },
      });
      if (!res.ok) {
        setTestMsg({ tone: "err", text: res.error });
        return;
      }
      setCounts(res.counts);
      setTestMsg({
        tone: "ok",
        text: `Test email sent to ${res.to} from ${res.effectiveFrom} (logged under Sent Emails). Reply to it and click Sync Inbox in Received Emails to test replies.`,
      });
    } catch (err) {
      setTestMsg({ tone: "err", text: err instanceof Error ? err.message : "Could not send test email." });
    } finally {
      setSendingTest(false);
    }
  }

  async function handleCheckDns(event: React.FormEvent) {
    event.preventDefault();
    if (checkingDns) return;
    setCheckingDns(true);
    try {
      const res = await callMailApi<DomainDnsCheckResult>(scope, "checkDns", { domain: dnsDomain, provider });
      setDnsResult(res);
    } catch (err) {
      setDnsResult({
        ok: false,
        domain: dnsDomain,
        spfOk: false,
        dmarcOk: false,
        mxOk: false,
        mxHosts: [],
        records: [],
        checkedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : "Could not check DNS records.",
      });
    } finally {
      setCheckingDns(false);
    }
  }

  async function handleComposeSend(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || sendingCompose) return;
    setSendingCompose(true);
    setMailboxNotice(null);
    const toVal = composeTo;
    const subjectVal = composeSubject;
    const bodyVal = composeBody;
    try {
      const res = await runJob({
        title: `Sending email to ${toVal}`,
        detail: subjectVal ? `Subject: ${subjectVal}` : "Dispatching in background…",
        href: `${mailHref}&mailTab=sent`,
        hrefLabel: "Open Sent Emails",
        work: () =>
          callMailApi<
            | { ok: true; effectiveFrom: string; effectiveReplyTo: string; messages: MailMessageRecord[]; counts: MailCounts }
            | { ok: false; error: string }
          >(scope, "compose", {
            to: toVal,
            subject: subjectVal,
            body: bodyVal,
          }),
        onSuccess: (r) =>
          r.ok
            ? { title: "Email sent", detail: `Sent to ${toVal} from ${r.effectiveFrom}`, tone: "ok" }
            : { title: "Email failed to send", detail: r.error, tone: "err" },
      });
      if (!res.ok) {
        setMailboxNotice({ tone: "err", text: res.error });
        return;
      }
      setCounts(res.counts);
      if (activeTab === "sent") {
        setMessages(res.messages);
        setSelectedMsgId(res.messages[0]?.id ?? null);
      }
      setComposeTo("");
      setComposeSubject("");
      setComposeBody("");
      setComposeOpen(false);
      setMailboxNotice({
        tone: "ok",
        text: `Email sent from ${res.effectiveFrom}. Replies will arrive at ${res.effectiveReplyTo}.`,
      });
    } catch (err) {
      setMailboxNotice({ tone: "err", text: err instanceof Error ? err.message : "Could not send email." });
    } finally {
      setSendingCompose(false);
    }
  }

  async function handleSyncInbox() {
    if (syncingInbox) return;
    setSyncingInbox(true);
    setMailboxNotice(null);
    try {
      const res = await runJob({
        title: "Syncing mailbox inbox",
        detail: "Checking for new replies in background…",
        href: `${mailHref}&mailTab=received`,
        hrefLabel: "Open Received Emails",
        work: () =>
          callMailApi<
            | { ok: true; synced: number; totalInMailbox: number; messages: MailMessageRecord[]; counts: MailCounts; config: PublicMailConfig }
            | { ok: false; error: string }
          >(scope, "syncInbox"),
        onSuccess: (r) =>
          r.ok
            ? {
                title: "Inbox sync complete",
                detail:
                  r.synced > 0
                    ? `${r.synced} new email${r.synced === 1 ? "" : "s"} fetched (${r.totalInMailbox} total).`
                    : `Inbox is up to date (${r.totalInMailbox} messages).`,
                tone: "ok",
              }
            : { title: "Inbox sync failed", detail: r.error, tone: "err" },
      });
      if (!res.ok) {
        setMailboxNotice({ tone: "err", text: res.error });
        return;
      }
      setMessages(res.messages);
      setCounts(res.counts);
      setConfig(res.config);
      setSelectedMsgId((prev) => (prev && res.messages.some((m) => m.id === prev) ? prev : res.messages[0]?.id ?? null));
      setMailboxNotice({
        tone: "ok",
        text:
          res.synced > 0
            ? `Synced ${res.synced} new email${res.synced === 1 ? "" : "s"} from ${res.config.receiveEmail || res.config.effectiveReplyTo} (${res.totalInMailbox} total in inbox).`
            : `Inbox is up to date (${res.totalInMailbox} total messages in ${res.config.receiveEmail || res.config.effectiveReplyTo}).`,
      });
    } catch (err) {
      setMailboxNotice({ tone: "err", text: err instanceof Error ? err.message : "Could not sync inbox." });
    } finally {
      setSyncingInbox(false);
    }
  }

  async function handleSelectMessage(msg: MailMessageRecord) {
    setSelectedMsgId(msg.id);
    setReplyOpen(false);
    setReplyBody("");
    if (msg.direction === "received" && msg.status === "unread") {
      try {
        const res = await callMailApi<{ ok: true; counts: MailCounts } | { ok: false; error: string }>(
          scope,
          "markRead",
          { id: msg.id },
        );
        if (res.ok) {
          setCounts(res.counts);
          setMessages((prev) =>
            prev.map((row) => (row.id === msg.id ? { ...row, status: "read", readAt: new Date().toISOString() } : row)),
          );
        }
      } catch {
        // non-blocking
      }
    }
  }

  async function handleReplySend(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedMessage || !canEdit || sendingReply) return;
    const recipient = selectedMessage.replyTo || selectedMessage.fromEmail;
    if (!recipient) {
      setMailboxNotice({ tone: "err", text: "This email does not have a valid sender email address to reply to." });
      return;
    }
    setSendingReply(true);
    setMailboxNotice(null);
    const subject = /^re:/i.test(selectedMessage.subject)
      ? selectedMessage.subject
      : `Re: ${selectedMessage.subject}`;
    try {
      const bodyVal = replyBody;
      const inReplyToVal = selectedMessage.messageId || undefined;
      const res = await runJob({
        title: `Sending reply to ${recipient}`,
        detail: `Subject: ${subject}`,
        href: `${mailHref}&mailTab=sent`,
        hrefLabel: "Open Sent Emails",
        work: () =>
          callMailApi<
            | { ok: true; effectiveFrom: string; counts: MailCounts }
            | { ok: false; error: string }
          >(scope, "compose", {
            to: recipient,
            subject,
            body: bodyVal,
            inReplyTo: inReplyToVal,
          }),
        onSuccess: (r) =>
          r.ok
            ? { title: "Reply sent", detail: `Sent to ${recipient} from ${r.effectiveFrom}`, tone: "ok" }
            : { title: "Reply failed", detail: r.error, tone: "err" },
      });
      if (!res.ok) {
        setMailboxNotice({ tone: "err", text: res.error });
        return;
      }
      setCounts(res.counts);
      setReplyBody("");
      setReplyOpen(false);
      setMailboxNotice({
        tone: "ok",
        text: `Reply sent to ${recipient} from ${res.effectiveFrom} (saved in Sent Emails).`,
      });
    } catch (err) {
      setMailboxNotice({ tone: "err", text: err instanceof Error ? err.message : "Could not send reply." });
    } finally {
      setSendingReply(false);
    }
  }

  async function handleDeleteMessage(id: string) {
    if (!canEdit) return;
    try {
      const res = await callMailApi<{ ok: true; counts: MailCounts } | { ok: false; error: string }>(
        scope,
        "deleteMessage",
        { id },
      );
      if (!res.ok) {
        setMailboxNotice({ tone: "err", text: res.error });
        return;
      }
      setCounts(res.counts);
      setMessages((prev) => {
        const remaining = prev.filter((row) => row.id !== id);
        if (selectedMsgId === id) {
          setSelectedMsgId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
    } catch (err) {
      setMailboxNotice({ tone: "err", text: err instanceof Error ? err.message : "Could not delete email." });
    }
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
        Loading email &amp; SMTP workspace...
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
      {/* Header status banner + 3-Tab Switcher (Configuration / Sent Emails / Received Emails) */}
      <section className="panel space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--primary)]/12 text-[var(--primary)]">
                <Mail size={16} />
              </span>
              <h2 className="text-base font-bold text-[var(--ink)] sm:text-lg">
                {isPlatform ? "Platform Mail Relay, Sent & Received Emails" : "Institution Email (SMTP), Sent & Received"}
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
              {subtitle ??
                (isPlatform
                  ? "Configure the Platform Admin email for the public pages (Contact & Walkthrough forms) and platform communications. This does not affect institution workspaces."
                  : "Configure your institution's own sending & receiving email. This configuration applies strictly to your institution and does not affect any other organisation.")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`pill ${config?.ready ? "ok" : "wait"}`}>
              {config?.ready ? "Ready to send" : "Needs setup"}
            </span>
            {config?.effectiveFrom && (
              <span className="pill muted max-w-[220px] truncate" title={config.effectiveFrom}>
                {config.effectiveFrom}
              </span>
            )}
          </div>
        </div>

        {/* Sub-navigation tabs: Configuration | Sent Emails | Received Emails */}
        <div
          className="flex flex-nowrap items-center gap-2 overflow-x-auto border-t border-[var(--line)] pt-3 sm:flex-wrap"
          role="tablist"
          aria-label="Email sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "config"}
            onClick={() => switchMailTab("config")}
            className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              activeTab === "config"
                ? "bg-[var(--primary)] text-white shadow-sm"
                : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            <Settings2 size={14} />
            <span>Configuration</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "sent"}
            onClick={() => switchMailTab("sent")}
            className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              activeTab === "sent"
                ? "bg-[var(--primary)] text-white shadow-sm"
                : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            <Send size={14} />
            <span>Sent Emails</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[0.66rem] ${
                activeTab === "sent" ? "bg-white/20 text-white" : "bg-[var(--primary)]/10 text-[var(--primary)]"
              }`}
            >
              {counts.sent}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "received"}
            onClick={() => switchMailTab("received")}
            className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              activeTab === "received"
                ? "bg-[var(--primary)] text-white shadow-sm"
                : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            <Inbox size={14} />
            <span>Received Emails</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[0.66rem] ${
                activeTab === "received" ? "bg-white/20 text-white" : "bg-[var(--primary)]/10 text-[var(--primary)]"
              }`}
            >
              {counts.received}
            </span>
            {counts.unread > 0 && (
              <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[0.64rem] font-bold text-white">
                {counts.unread} new
              </span>
            )}
          </button>

          {canEdit && (
            <button
              type="button"
              className="btn slim ml-auto shrink-0"
              disabled={!config?.ready}
              onClick={() => {
                setActiveTab("sent");
                setComposeOpen(true);
              }}
            >
              <PenSquare size={14} />
              <span>Compose Email</span>
            </button>
          )}
        </div>

        {config?.problem && activeTab === "config" && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-[var(--ink)] sm:text-sm">
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-amber-600" />
            <span>{config.problem}</span>
          </div>
        )}

        {!canEdit && (
          <p className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3 py-2 text-xs text-[var(--muted)]">
            You have read-only access to email &amp; SMTP settings.
          </p>
        )}
      </section>

      {/* ==================== TAB 1: CONFIGURATION ==================== */}
      {activeTab === "config" && (
        <div className="space-y-5">
          {/* Setup Method Switcher: Quick cPanel Setup vs Quick Gmail Setup vs Other SMTP */}
          <section className="panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">Choose How You Want to Set Up Email</h3>
                <p className="text-xs text-[var(--muted)]">
                  Use <strong>Quick cPanel Setup</strong> to paste just your cPanel Username, Incoming Server, and Password — or choose <strong>Quick Gmail Setup</strong> or <strong>Other SMTP</strong>.
                </p>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-3">
              <button
                type="button"
                onClick={() => setSetupMode("cpanel")}
                className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                  setupMode === "cpanel"
                    ? "border-[var(--primary)] bg-[var(--primary)]/8 ring-1 ring-[var(--primary)]/25"
                    : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                }`}
              >
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--primary)]/14 text-[var(--primary)]">
                  <Server size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-1.5">
                    <strong className="text-sm font-bold text-[var(--ink)]">Quick cPanel Setup</strong>
                    <span className="pill ok">3 Fields Only</span>
                  </span>
                  <span className="mt-1 block text-xs text-[var(--muted)]">
                    Copy your cPanel <strong>Username</strong>, <strong>Incoming Server</strong>, and <strong>Password</strong> from Connect Devices. Outgoing SMTP &amp; Incoming IMAP connect automatically.
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSetupMode("gmail")}
                className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                  setupMode === "gmail"
                    ? "border-[var(--primary)] bg-[var(--primary)]/8 ring-1 ring-[var(--primary)]/25"
                    : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                }`}
              >
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--primary)]/14 text-[var(--primary)]">
                  <Sparkles size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-1.5">
                    <strong className="text-sm font-bold text-[var(--ink)]">Quick Gmail Setup</strong>
                    <span className="pill muted">No cPanel needed</span>
                  </span>
                  <span className="mt-1 block text-xs text-[var(--muted)]">
                    Connect any Gmail or Google Workspace email with a 16-character Google App Password. Sending (SMTP) and receiving replies (IMAP) are auto-configured.
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSetupMode("advanced")}
                className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                  setupMode === "advanced"
                    ? "border-[var(--primary)] bg-[var(--primary)]/8 ring-1 ring-[var(--primary)]/25"
                    : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                }`}
              >
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--ink)]/10 text-[var(--ink)]">
                  <Globe size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-1.5">
                    <strong className="text-sm font-bold text-[var(--ink)]">Other Domain / Custom SMTP</strong>
                    <span className="pill muted">M365, Zoho, Relays</span>
                  </span>
                  <span className="mt-1 block text-xs text-[var(--muted)]">
                    Use Microsoft 365, GoDaddy, Zoho, Yahoo, iCloud, Brevo, Mailgun, or Amazon SES with separate sender, reply-to, and relay settings.
                  </span>
                </span>
              </button>
            </div>
          </section>

          {/* ========== STEP-BY-STEP PROVIDER SETUP INSTRUCTIONS (OWN DOMAIN vs FREE EMAIL) ========== */}
          <section className="panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--primary)]/12 text-[var(--primary)]">
                  <BookOpen size={15} />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                    Step-by-Step Instructions: How to Get Your SMTP &amp; IMAP Requirements
                  </h3>
                  <p className="text-xs text-[var(--muted)]">
                    Select whether you have your own domain (GoDaddy, Namecheap, cPanel, Workspace, Microsoft 365, Zoho) or use a free email (Gmail, Outlook, Yahoo, iCloud) for exact instructions and one-click auto-fill.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn ghost slim shrink-0"
                onClick={() => {
                  const nextOpen = !guideOpen;
                  if (nextOpen && setupMode === "gmail") {
                    setGuideCategory("free");
                    setSelectedGuideId("free-gmail");
                  } else if (nextOpen && setupMode === "cpanel") {
                    setGuideCategory("domain");
                    setSelectedGuideId("cpanel-general");
                  } else if (nextOpen && setupMode === "advanced" && guideCategory === "free") {
                    setGuideCategory("domain");
                    setSelectedGuideId("godaddy-m365");
                  }
                  setGuideOpen(nextOpen);
                }}
              >
                <HelpCircle size={14} />
                <span>
                  {guideOpen
                    ? "Hide Setup Guide"
                    : setupMode === "cpanel"
                      ? "Open cPanel Setup Guide"
                      : setupMode === "gmail"
                        ? "Open Gmail Setup Guide"
                        : "Open Domain Setup Guide"}
                </span>
                {guideOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>

            {guideOpen && (
              <div className="space-y-4 border-t border-[var(--line)] pt-4">
                {/* Track switcher: Own Domain vs Free Email */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setGuideCategory("domain");
                      setSelectedGuideId("godaddy-m365");
                    }}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      guideCategory === "domain"
                        ? "bg-[var(--primary)] text-white shadow-sm"
                        : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Globe size={14} />
                    <span>I Have My Own Domain ({MAIL_SETUP_GUIDES.filter((g) => g.category === "domain").length} providers)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGuideCategory("free");
                      setSelectedGuideId("free-gmail");
                    }}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      guideCategory === "free"
                        ? "bg-[var(--primary)] text-white shadow-sm"
                        : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Mail size={14} />
                    <span>No Domain — Free Email ({MAIL_SETUP_GUIDES.filter((g) => g.category === "free").length} providers)</span>
                  </button>
                </div>

                {/* Clean Provider Selector Dropdown */}
                <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
                  <label className="field-label sm:col-span-8">
                    {guideCategory === "domain"
                      ? "Choose Your Domain Registrar / Email Host"
                      : "Choose Your Free Email Provider"}
                    <select
                      className="field text-sm font-semibold"
                      value={activeGuide.id}
                      onChange={(e) => setSelectedGuideId(e.target.value)}
                    >
                      {guidesInCategory.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} — {g.smtpHost ? `${g.smtpHost}:${g.smtpPort}` : "Custom host (mail.yourdomain.com)"}
                        </option>
                      ))}
                    </select>
                  </label>
                  {canEdit && (
                    <div className="sm:col-span-4">
                      <button
                        type="button"
                        className="btn w-full justify-center"
                        onClick={() => applySetupGuide(activeGuide)}
                      >
                        <Sparkles size={14} /> Apply Selected Provider
                      </button>
                    </div>
                  )}
                </div>

                {/* Selected Provider Instructions Card — Spacious & Easy to Read */}
                <div className="space-y-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-bold text-[var(--ink)]">{activeGuide.name}</h4>
                        <span className="pill ok">{activeGuide.badge}</span>
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">{activeGuide.subtitle}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={activeGuide.portalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn ghost slim"
                      >
                        {activeGuide.portalLabel} <ExternalLink size={13} />
                      </a>
                      {canEdit && (
                        <button
                          type="button"
                          className="btn slim"
                          onClick={() => applySetupGuide(activeGuide)}
                        >
                          <Sparkles size={13} /> Auto-Fill {activeGuide.name.split(" ")[0]} Settings
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Required Server Values Quick Reference with Copy Buttons */}
                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                      Server Settings to Enter
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[0.7rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                            SMTP Host
                          </span>
                          {activeGuide.smtpHost && (
                            <button
                              type="button"
                              className="text-[0.7rem] font-semibold text-[var(--primary)] hover:underline"
                              onClick={() => void copyText("guide-smtp", activeGuide.smtpHost)}
                            >
                              {copiedKey === "guide-smtp" ? "Copied" : "Copy"}
                            </button>
                          )}
                        </div>
                        <code className="mt-1.5 block break-all font-mono text-sm font-bold text-[var(--ink)]">
                          {activeGuide.smtpHost || "mail.yourdomain.com"}
                        </code>
                      </div>
                      <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3">
                        <span className="block text-[0.7rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                          SMTP Port &amp; Security
                        </span>
                        <code className="mt-1.5 block font-mono text-sm font-bold text-[var(--ink)]">
                          {activeGuide.smtpPort} · {activeGuide.smtpEncryption === "ssl" ? "SSL/TLS" : "STARTTLS"}
                        </code>
                      </div>
                      <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[0.7rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                            IMAP Host
                          </span>
                          {activeGuide.imapHost && (
                            <button
                              type="button"
                              className="text-[0.7rem] font-semibold text-[var(--primary)] hover:underline"
                              onClick={() => void copyText("guide-imap", activeGuide.imapHost)}
                            >
                              {copiedKey === "guide-imap" ? "Copied" : "Copy"}
                            </button>
                          )}
                        </div>
                        <code className="mt-1.5 block break-all font-mono text-sm font-bold text-[var(--ink)]">
                          {activeGuide.imapHost || "mail.yourdomain.com"}
                        </code>
                      </div>
                      <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3">
                        <span className="block text-[0.7rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                          IMAP Port &amp; Security
                        </span>
                        <code className="mt-1.5 block font-mono text-sm font-bold text-[var(--ink)]">
                          {activeGuide.imapPort} · {activeGuide.imapEncryption.toUpperCase()}
                        </code>
                      </div>
                    </div>
                  </div>

                  {/* Step-by-Step Instructions — High-Contrast Numbered Cards */}
                  <div className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                      Follow These Steps in Order
                    </p>
                    <ol className="space-y-2.5">
                      {activeGuide.steps.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 rounded-xl border border-[var(--line)]/80 bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] px-4 py-3 text-sm leading-relaxed text-[var(--ink)]"
                        >
                          <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-white shadow-xs">
                            {idx + 1}
                          </span>
                          <span className="min-w-0 flex-1">{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {/* Credentials + DNS + Troubleshooting Hints */}
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-4 text-sm leading-relaxed">
                      <strong className="block font-bold text-[var(--ink)]">What to Enter for Login &amp; Password</strong>
                      <p className="mt-2 text-[var(--ink)]">
                        <span className="font-semibold text-[var(--primary)]">Username:</span> {activeGuide.usernameHint}
                      </p>
                      <p className="mt-1.5 text-[var(--ink)]">
                        <span className="font-semibold text-[var(--primary)]">Password:</span> {activeGuide.passwordHint}
                      </p>
                    </div>
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-4 text-sm leading-relaxed">
                      <strong className="block font-bold text-[var(--ink)]">
                        {activeGuide.dnsTip ? "DNS Records & Quick Fix" : "Important Tip / Quick Fix"}
                      </strong>
                      {activeGuide.dnsTip && <p className="mt-2 text-[var(--ink)]">{activeGuide.dnsTip}</p>}
                      <p className="mt-1.5 text-[var(--muted)]">{activeGuide.troubleshooting}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* ========== QUICK CPANEL SETUP WIZARD (USERNAME, INCOMING SERVER & PASSWORD) ========== */}
          {setupMode === "cpanel" && (
            <section className="panel space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Server size={16} className="text-[var(--primary)]" />
                    <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                      Quick cPanel Email Setup (Sending &amp; Receiving)
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Copy your <strong>Username</strong>, <strong>Incoming Server</strong>, and <strong>Password</strong> from cPanel → Email Accounts → Connect Devices. cPanel uses the same server for both incoming and outgoing mail.
                  </p>
                </div>
                <span className={`pill ${config?.ownReady && config.provider === "webmail" ? "ok" : "wait"}`}>
                  {config?.ownReady && config.provider === "webmail" ? "cPanel Connected" : "Not Connected"}
                </span>
              </div>

              {/* 3-Step Visual Guide matching cPanel Connect Devices */}
              <div className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4 md:grid-cols-3">
                <div className="space-y-1.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-white">
                    1
                  </span>
                  <p className="text-xs font-bold text-[var(--ink)]">Open cPanel → Email Accounts</p>
                  <p className="text-[0.72rem] text-[var(--muted)]">
                    Sign in to your hosting cPanel and open <strong>Email Accounts</strong>, then find the mailbox you want to connect.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-white">
                    2
                  </span>
                  <p className="text-xs font-bold text-[var(--ink)]">Click Connect Devices</p>
                  <p className="text-[0.72rem] text-[var(--muted)]">
                    Under <strong>Mail Client Manual Settings (Secure SSL/TLS)</strong>, copy the <strong>Username</strong> and <strong>Incoming Server</strong>.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-white">
                    3
                  </span>
                  <p className="text-xs font-bold text-[var(--ink)]">Paste &amp; Connect Below</p>
                  <p className="text-[0.72rem] text-[var(--muted)]">
                    Enter those 3 details below. We verify Outgoing SMTP (465 SSL / 587 STARTTLS) and Incoming IMAP (993 SSL) automatically.
                  </p>
                </div>
              </div>

              {/* Live Inbox Preview */}
              <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] p-3.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                  <span>How Your Emails Will Appear</span>
                  <span className="inline-flex items-center gap-1 font-semibold normal-case tracking-normal">
                    <Inbox size={12} /> Replies arrive at: {previewReply || cpanelUsername || "info@yourdomain.com"}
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
                    <p className="truncate text-sm font-bold text-[var(--ink)]">
                      {previewName}{" "}
                      <span className="font-normal text-[var(--muted)]">
                        &lt;{fromEmail.trim() || cpanelUsername.trim() || "info@yourdomain.com"}&gt;
                      </span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                      cPanel server: <code className="font-mono">{cpanelServer.trim() || "mail.yourdomain.com"}</code> · Login: <code className="font-mono">{cpanelUsername.trim() || fromEmail.trim() || "info@yourdomain.com"}</code>
                    </p>
                  </div>
                </div>
              </div>

              {/* Connected cPanel: Dedicated Sent-from Email & Sender Identity Editor (maintains cPanel configuration!) */}
              {config?.ownReady && config.provider === "webmail" && (
                <form
                  onSubmit={handleSaveCpanelSenderIdentity}
                  className="space-y-4 rounded-2xl border border-[var(--primary)]/30 bg-[color-mix(in_oklab,var(--primary)_5%,var(--surface))] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[var(--ink)]">
                        Change Sent-from Email (Keeps cPanel Configuration)
                      </h4>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        Update your display name, Sent-from email address, or Reply-To address anytime without disconnecting or re-entering your cPanel server or password.
                      </p>
                    </div>
                    <span className="pill ok">Server Connected</span>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <label className="field-label">
                      {isPlatform ? "Platform Sender Name" : "Institution / Sender Name"}
                      <input
                        className="field"
                        required
                        minLength={2}
                        disabled={!canEdit}
                        placeholder={orgName}
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                      />
                    </label>

                    <label className="field-label">
                      Sent-from Email Address
                      <input
                        className="field"
                        type="email"
                        required
                        disabled={!canEdit}
                        placeholder={cpanelUsername || "hr@yourdomain.org"}
                        value={fromEmail}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFromEmail(val);
                          if (sameReplyEmail) {
                            setReplyToEmail(val);
                            setReceiveEmail(val);
                          }
                          const dom = emailDomainOf(val);
                          if (dom && !isPublicMailboxDomain(dom)) {
                            setDnsDomain(dom);
                          }
                        }}
                      />
                      <span className="mt-1 block text-[0.7rem] font-normal text-[var(--muted)]">
                        e.g. <code className="font-mono">hr@{emailDomainOf(cpanelUsername || fromEmail) || "yourdomain.org"}</code> or <code className="font-mono">no-reply@{emailDomainOf(cpanelUsername || fromEmail) || "yourdomain.org"}</code> — authenticated via <code className="font-mono">{config.smtpUsername}</code>.
                      </span>
                    </label>
                  </div>

                  <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded accent-[var(--primary)]"
                        checked={sameReplyEmail}
                        disabled={!canEdit}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSameReplyEmail(checked);
                          if (checked) {
                            setReplyToEmail(fromEmail);
                            setReceiveEmail(fromEmail);
                          } else if (!replyToEmail.trim()) {
                            setReplyToEmail(cpanelUsername || fromEmail);
                            setReceiveEmail(cpanelUsername || fromEmail);
                          }
                        }}
                      />
                      <span className="font-semibold text-[var(--ink)]">
                        Receive replies at the same Sent-from email address
                      </span>
                    </label>

                    {!sameReplyEmail && (
                      <label className="field-label">
                        Reply-To / Receiving Inbox Email
                        <input
                          className="field"
                          type="email"
                          required
                          disabled={!canEdit}
                          placeholder={cpanelUsername || "inbox@yourdomain.org"}
                          value={replyToEmail}
                          onChange={(e) => {
                            setReplyToEmail(e.target.value);
                            setReceiveEmail(e.target.value);
                          }}
                        />
                        <span className="mt-1 block text-[0.7rem] font-normal text-[var(--muted)]">
                          Helpful if you send from a <code className="font-mono">no-reply@</code> address and want replies routed back to <code className="font-mono">{cpanelUsername}</code>.
                        </span>
                      </label>
                    )}
                  </div>

                  {cpanelIdentityMsg && (
                    <div
                      className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                        cpanelIdentityMsg.tone === "ok"
                          ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                          : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                      }`}
                    >
                      {cpanelIdentityMsg.tone === "ok" ? (
                        <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                      ) : (
                        <AlertCircle size={15} className="mt-0.5 shrink-0" />
                      )}
                      <span>{cpanelIdentityMsg.text}</span>
                    </div>
                  )}

                  {canEdit && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button type="submit" className="btn" disabled={savingCpanelIdentity}>
                        {savingCpanelIdentity ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                        {savingCpanelIdentity ? "Saving..." : "Save Sent-from Email"}
                      </button>
                      <button
                        type="button"
                        className="btn ghost slim"
                        onClick={() => setShowCpanelCredsEdit((v) => !v)}
                      >
                        {showCpanelCredsEdit ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        {showCpanelCredsEdit ? "Hide cPanel Server Settings" : "Edit cPanel Server / Password"}
                      </button>
                    </div>
                  )}
                </form>
              )}

              {/* Connected compact server summary bar when credentials form is collapsed */}
              {config?.ownReady && config.provider === "webmail" && !showCpanelCredsEdit && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] px-4 py-3 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[var(--ink)]">
                      cPanel Server: <code className="font-mono">{config.smtpHost}</code> (SMTP {config.smtpPort} {config.smtpEncryption.toUpperCase()} · IMAP {config.imapPort} {config.imapEncryption.toUpperCase()})
                    </p>
                    <p className="text-[var(--muted)]">
                      Authenticated cPanel Username: <code className="font-mono">{config.smtpUsername}</code> · Password saved securely
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="btn ghost slim"
                        disabled={testingImap}
                        onClick={() =>
                          void handleTestImap({
                            host: cpanelServer,
                            port: cpanelCustomPorts ? Number(imapPort) || 993 : config.imapPort || 993,
                            encryption: cpanelCustomPorts ? imapEncryption : config.imapEncryption || "ssl",
                            username: cpanelUsername,
                            password: cpanelPassword,
                          })
                        }
                      >
                        {testingImap ? <Loader2 size={14} className="animate-spin" /> : <Inbox size={14} />}
                        {testingImap ? "Testing IMAP..." : "Test Receiving (IMAP)"}
                      </button>
                      <button
                        type="button"
                        className="btn ghost slim"
                        disabled={disconnecting}
                        onClick={() => void handleDisconnectSmtp()}
                      >
                        {disconnecting ? <Loader2 size={14} className="animate-spin" /> : <Unplug size={14} />}
                        Disconnect cPanel
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Streamlined cPanel Connection Form (shown initially or when "Edit cPanel Server / Password" is toggled) */}
              {(!(config?.ownReady && config.provider === "webmail") || showCpanelCredsEdit) && (
              <form onSubmit={handleQuickConnectCpanel} className="space-y-4">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="field-label">
                    {isPlatform ? "Platform Sender Name" : "Institution / Sender Name"}
                    <input
                      className="field"
                      required
                      minLength={2}
                      disabled={!canEdit}
                      placeholder={orgName}
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                    />
                  </label>

                  <label className="field-label">
                    cPanel Username (Email Address)
                    <input
                      className="field"
                      type="email"
                      required
                      disabled={!canEdit}
                      placeholder="succession@yourdomain.org"
                      value={cpanelUsername}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCpanelUsername(val);
                        setSmtpUsername(val);
                        if (!(config?.ownReady && config.provider === "webmail")) {
                          setFromEmail(val);
                          setReplyToEmail(val);
                          setReceiveEmail(val);
                        }
                        const dom = emailDomainOf(val);
                        if (dom && !isPublicMailboxDomain(dom)) {
                          setDnsDomain((prev) => prev || dom);
                        }
                      }}
                    />
                  </label>

                  <label className="field-label">
                    cPanel Incoming Server
                    <input
                      className="field font-mono"
                      required
                      disabled={!canEdit}
                      placeholder="mail.yourdomain.org or server.yourhost.com"
                      value={cpanelServer}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCpanelServer(val);
                        setSmtpHost(val);
                        setImapHost(val);
                      }}
                    />
                    <span className="mt-1 block text-[0.7rem] font-normal text-[var(--muted)]">
                      Paste the exact <strong>Incoming Server</strong> shown in cPanel (used for both Incoming IMAP and Outgoing SMTP).
                    </span>
                  </label>

                  <label className="field-label">
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound size={13} className="text-[var(--primary)]" />
                      cPanel Email Password
                    </span>
                    <div className="relative">
                      <input
                        className="field pr-10"
                        type={showCpanelPass ? "text" : "password"}
                        required={!(config?.hasPassword && config.provider === "webmail")}
                        disabled={!canEdit}
                        autoComplete="new-password"
                        placeholder={
                          config?.hasPassword && config.provider === "webmail"
                            ? "Saved securely — leave blank to keep current password"
                            : "Enter your cPanel email account password"
                        }
                        value={cpanelPassword}
                        onChange={(e) => setCpanelPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        aria-label={showCpanelPass ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[var(--muted)] hover:text-[var(--ink)]"
                        onClick={() => setShowCpanelPass((v) => !v)}
                      >
                        {showCpanelPass ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    <span className="mt-1 block text-[0.7rem] font-normal text-[var(--muted)]">
                      Encrypted on the server. Use the password created for this email account in cPanel.
                    </span>
                  </label>
                </div>

                {/* Optional Port Override (Collapsed by Default) */}
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <strong className="text-[var(--ink)]">Ports &amp; Security:</strong>{" "}
                      <span className="text-[var(--muted)]">
                        {cpanelCustomPorts
                          ? `Custom — SMTP ${smtpPort} (${smtpEncryption.toUpperCase()}) · IMAP ${imapPort} (${imapEncryption.toUpperCase()})`
                          : "Auto cPanel SSL/TLS — Outgoing SMTP 465 (auto-fallback 587 STARTTLS) · Incoming IMAP 993"}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                      onClick={() => {
                        setCpanelCustomPorts((v) => {
                          const next = !v;
                          if (next && (!smtpPort || smtpPort === "587") && smtpEncryption === "tls") {
                            setSmtpPort("465");
                            setSmtpEncryption("ssl");
                          }
                          return next;
                        });
                      }}
                    >
                      {cpanelCustomPorts ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      {cpanelCustomPorts ? "Use Auto cPanel Ports" : "Customize Ports (Optional)"}
                    </button>
                  </div>

                  {cpanelCustomPorts && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-4">
                      <label className="field-label">
                        Outgoing SMTP Port
                        <input
                          className="field"
                          type="number"
                          min={1}
                          max={65535}
                          disabled={!canEdit}
                          value={smtpPort}
                          onChange={(e) => setSmtpPort(e.target.value)}
                        />
                      </label>
                      <label className="field-label">
                        SMTP Security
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
                          <option value="ssl">SSL/TLS (465)</option>
                          <option value="tls">STARTTLS (587)</option>
                          <option value="none">None (25)</option>
                        </select>
                      </label>
                      <label className="field-label">
                        Incoming IMAP Port
                        <input
                          className="field"
                          type="number"
                          min={1}
                          max={65535}
                          disabled={!canEdit}
                          value={imapPort}
                          onChange={(e) => setImapPort(e.target.value)}
                        />
                      </label>
                      <label className="field-label">
                        IMAP Security
                        <select
                          className="field"
                          disabled={!canEdit}
                          value={imapEncryption}
                          onChange={(e) => {
                            const next = e.target.value as MailEncryption;
                            setImapEncryption(next);
                            if (next === "ssl" && imapPort === "143") setImapPort("993");
                            if ((next === "tls" || next === "none") && imapPort === "993") setImapPort("143");
                          }}
                        >
                          <option value="ssl">SSL/TLS (993)</option>
                          <option value="tls">STARTTLS (143)</option>
                          <option value="none">None (143)</option>
                        </select>
                      </label>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-xs">
                  {isPlatform ? (
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                        checked={allowSharedRelay}
                        disabled={!canEdit}
                        onChange={(e) => setAllowSharedRelay(e.target.checked)}
                      />
                      <span>
                        <strong className="block font-semibold text-[var(--ink)]">
                          Allow institutions to use this platform cPanel relay as a shared fallback
                        </strong>
                        <span className="text-[var(--muted)]">
                          Institutions can still connect their own cPanel, Gmail, or domain mail server anytime.
                        </span>
                      </span>
                    </label>
                  ) : (
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                        checked={autoSendInvites}
                        disabled={!canEdit}
                        onChange={(e) => setAutoSendInvites(e.target.checked)}
                      />
                      <span>
                        <strong className="block font-semibold text-[var(--ink)]">
                          Automatically email staff invitations from this cPanel email address
                        </strong>
                        <span className="text-[var(--muted)]">
                          All sent invites and incoming replies appear in your Sent Emails &amp; Received Emails tabs.
                        </span>
                      </span>
                    </label>
                  )}
                </div>

                {cpanelMsg && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                      cpanelMsg.tone === "ok"
                        ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                        : cpanelMsg.tone === "info"
                          ? "border-amber-500/35 bg-amber-500/10 text-[var(--ink)]"
                          : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                    }`}
                  >
                    {cpanelMsg.tone === "ok" ? (
                      <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                    ) : (
                      <AlertCircle size={15} className="mt-0.5 shrink-0" />
                    )}
                    <span>{cpanelMsg.text}</span>
                  </div>
                )}

                {imapTestMsg && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                      imapTestMsg.tone === "ok"
                        ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                        : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                    }`}
                  >
                    {imapTestMsg.tone === "ok" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}
                    <span>{imapTestMsg.text}</span>
                  </div>
                )}

                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button type="submit" className="btn" disabled={connectingCpanel}>
                      {connectingCpanel ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
                      {connectingCpanel ? "Verifying cPanel SMTP & IMAP..." : "Verify & Connect cPanel Email"}
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={testingImap}
                      onClick={() =>
                        void handleTestImap({
                          host: cpanelServer,
                          port: cpanelCustomPorts ? Number(imapPort) || 993 : 993,
                          encryption: cpanelCustomPorts ? imapEncryption : "ssl",
                          username: cpanelUsername || fromEmail,
                          password: cpanelPassword,
                        })
                      }
                    >
                      {testingImap ? <Loader2 size={15} className="animate-spin" /> : <Inbox size={15} />}
                      {testingImap ? "Testing IMAP..." : "Test Receiving (IMAP)"}
                    </button>
                    {config?.ownReady && config.provider === "webmail" && (
                      <button
                        type="button"
                        className="btn ghost"
                        disabled={disconnecting}
                        onClick={() => void handleDisconnectSmtp()}
                      >
                        {disconnecting ? <Loader2 size={15} className="animate-spin" /> : <Unplug size={15} />}
                        Disconnect cPanel
                      </button>
                    )}
                  </div>
                )}
              </form>
              )}
              {imapTestMsg && config?.ownReady && config.provider === "webmail" && !showCpanelCredsEdit && (
                <div
                  className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                    imapTestMsg.tone === "ok"
                      ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                      : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                  }`}
                >
                  {imapTestMsg.tone === "ok" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}
                  <span>{imapTestMsg.text}</span>
                </div>
              )}
            </section>
          )}

          {/* ========== QUICK GMAIL SETUP WIZARD (NO CPANEL NEEDED) ========== */}
          {setupMode === "gmail" && (
            <section className="panel space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Mail size={16} className="text-[var(--primary)]" />
                    <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                      Quick Gmail Setup (Sending &amp; Receiving Replies)
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    No SMTP host, port, cPanel, or DNS records needed. Everything is auto-configured for your Gmail account.
                  </p>
                </div>
                <span className={`pill ${config?.ownReady && config.provider === "google" ? "ok" : "wait"}`}>
                  {config?.ownReady && config.provider === "google" ? "Gmail Connected" : "Not Connected"}
                </span>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--primary)]/25 bg-[color-mix(in_oklab,var(--primary)_6%,var(--surface))] px-3.5 py-2.5 text-xs text-[var(--muted)]">
                <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[var(--primary)]" />
                <p className="leading-relaxed">
                  <strong className="text-[var(--ink)]">Best Inbox Placement Tip:</strong> Personal <code className="font-mono">@gmail.com</code> addresses work great for quick testing, but corporate spam filters trust emails highest when sent from your own domain (e.g., <code className="font-mono">hr@yourdomain.org</code>) via <strong>Own Domain / SMTP</strong> with verified SPF, DKIM, and DMARC.
                </p>
              </div>

              {/* 3-Step Visual Guide with direct Google links */}
              <div className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4 md:grid-cols-3">
                <div className="space-y-1.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-white">
                    1
                  </span>
                  <p className="text-xs font-bold text-[var(--ink)]">Turn on 2-Step Verification</p>
                  <p className="text-[0.72rem] text-[var(--muted)]">
                    Google requires 2-Step Verification before creating an App Password.
                  </p>
                  <a
                    href="https://myaccount.google.com/security"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                  >
                    Open Google Security <ExternalLink size={12} />
                  </a>
                </div>

                <div className="space-y-1.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-white">
                    2
                  </span>
                  <p className="text-xs font-bold text-[var(--ink)]">Create a Google App Password</p>
                  <p className="text-[0.72rem] text-[var(--muted)]">
                    Type <strong>Aegis Mail</strong> as the app name, click <strong>Create</strong>, and copy the 16-letter code shown.
                  </p>
                  <a
                    href="https://myaccount.google.com/apppasswords"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                  >
                    Get Google App Password <ExternalLink size={12} />
                  </a>
                </div>

                <div className="space-y-1.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-white">
                    3
                  </span>
                  <p className="text-xs font-bold text-[var(--ink)]">Paste &amp; Connect Below</p>
                  <p className="text-[0.72rem] text-[var(--muted)]">
                    Enter your Gmail and paste the 16-letter code (spaces are okay). We verify and set up sending &amp; receiving automatically.
                  </p>
                </div>
              </div>

              {/* Live Inbox Preview */}
              <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] p-3.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                  <span>How Your Emails Will Appear</span>
                  <span className="inline-flex items-center gap-1 font-semibold normal-case tracking-normal">
                    <Inbox size={12} /> Replies arrive at: {fromEmail.trim() || "yourname@gmail.com"}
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
                    <p className="truncate text-sm font-bold text-[var(--ink)]">
                      {previewName}{" "}
                      <span className="font-normal text-[var(--muted)]">
                        &lt;{fromEmail.trim() || "yourinstitution@gmail.com"}&gt;
                      </span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                      Sent directly from Gmail · Replies return to this same Gmail inbox
                    </p>
                  </div>
                </div>
              </div>

              {/* Simple 3-Field Form */}
              <form onSubmit={handleQuickConnectGmail} className="space-y-4">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="field-label">
                    {isPlatform ? "Platform Sender Name" : "Institution / Sender Name"}
                    <input
                      className="field"
                      required
                      minLength={2}
                      disabled={!canEdit}
                      placeholder={orgName}
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                    />
                  </label>

                  <label className="field-label">
                    Gmail Address (Sending &amp; Receiving)
                    <input
                      className="field"
                      type="email"
                      required
                      disabled={!canEdit}
                      placeholder="yourinstitution@gmail.com"
                      value={fromEmail}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFromEmail(val);
                        setReplyToEmail(val);
                        setReceiveEmail(val);
                      }}
                    />
                  </label>

                  <label className="field-label sm:col-span-2">
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound size={13} className="text-[var(--primary)]" />
                      16-Character Google App Password
                    </span>
                    <div className="relative">
                      <input
                        className="field pr-10 font-mono"
                        type={showGmailPass ? "text" : "password"}
                        required={!(config?.hasPassword && config.provider === "google")}
                        disabled={!canEdit}
                        autoComplete="new-password"
                        placeholder={
                          config?.hasPassword && config.provider === "google"
                            ? "Saved securely — leave blank to keep current App Password"
                            : "xxxx xxxx xxxx xxxx"
                        }
                        value={gmailAppPassword}
                        onChange={(e) => setGmailAppPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        aria-label={showGmailPass ? "Hide App Password" : "Show App Password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[var(--muted)] hover:text-[var(--ink)]"
                        onClick={() => setShowGmailPass((v) => !v)}
                      >
                        {showGmailPass ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    <span className="mt-1 block text-[0.7rem] font-normal text-[var(--muted)]">
                      Use the 16-character App Password from Google (not your normal Gmail login password). Spaces are removed automatically and it is encrypted on the server.
                    </span>
                  </label>
                </div>

                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5 text-xs">
                  {isPlatform ? (
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                        checked={allowSharedRelay}
                        disabled={!canEdit}
                        onChange={(e) => setAllowSharedRelay(e.target.checked)}
                      />
                      <span>
                        <strong className="block font-semibold text-[var(--ink)]">
                          Allow institutions to use this platform Gmail relay as a shared fallback
                        </strong>
                        <span className="text-[var(--muted)]">
                          Institutions can still connect their own Gmail or domain mail server anytime.
                        </span>
                      </span>
                    </label>
                  ) : (
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                        checked={autoSendInvites}
                        disabled={!canEdit}
                        onChange={(e) => setAutoSendInvites(e.target.checked)}
                      />
                      <span>
                        <strong className="block font-semibold text-[var(--ink)]">
                          Automatically email staff invitations from this Gmail address
                        </strong>
                        <span className="text-[var(--muted)]">
                          All sent invites and replies appear in your Sent Emails &amp; Received Emails tabs.
                        </span>
                      </span>
                    </label>
                  )}
                </div>

                <p className="text-[0.72rem] text-[var(--muted)]">
                  Auto-configured behind the scenes: Outgoing <code className="font-mono">smtp.gmail.com:587 (STARTTLS)</code> · Incoming replies <code className="font-mono">imap.gmail.com:993 (SSL/TLS)</code>.
                </p>

                {gmailMsg && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                      gmailMsg.tone === "ok"
                        ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                        : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                    }`}
                  >
                    {gmailMsg.tone === "ok" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}
                    <span>{gmailMsg.text}</span>
                  </div>
                )}

                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button type="submit" className="btn" disabled={connectingGmail}>
                      {connectingGmail ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
                      {connectingGmail ? "Connecting to Gmail..." : "Verify & Connect Gmail"}
                    </button>
                    {config?.ownReady && config.provider === "google" && (
                      <button
                        type="button"
                        className="btn ghost"
                        disabled={disconnecting}
                        onClick={() => void handleDisconnectSmtp()}
                      >
                        {disconnecting ? <Loader2 size={15} className="animate-spin" /> : <Unplug size={15} />}
                        Disconnect Gmail
                      </button>
                    )}
                  </div>
                )}
              </form>
            </section>
          )}

          {/* ========== ADVANCED: CPANEL / DOMAIN / OTHER SMTP ========== */}
          {setupMode === "advanced" && (<>
          {/* Card 1: Sender & Receiving Identity + Live Inbox Preview */}
          <section className="panel space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                  Sender Identity &amp; Receiving Email
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  All outgoing emails are sent from your configured email, and recipient replies come back to the same email inbox.
                </p>
              </div>
              {config?.updatedAt && config.updatedBy && (
                <span className="text-[0.72rem] text-[var(--muted)]">
                  Last updated by {config.updatedBy}
                </span>
              )}
            </div>

            {/* Live Inbox Preview Card */}
            <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] p-3.5 sm:p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                <span>Live Inbox Preview</span>
                <span className="inline-flex items-center gap-1 font-semibold normal-case tracking-normal">
                  <Inbox size={12} /> Replies return to: {previewReply || "Not set"}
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
                  ? "Platform email identity"
                  : fromIsPublic
                    ? "Sending & receiving with your Gmail / public mailbox"
                    : effectiveUiMode === "own"
                      ? "Sending & receiving directly from your institution's configured email"
                      : "Shared platform sender or your own mail server"}
              </p>
              <p className="mt-0.5 text-[var(--muted)]">
                {isPlatform
                  ? "All platform notices and replies send from this email and sync incoming replies into the Received Emails tab."
                  : fromIsPublic
                    ? `Connect ${fromEmail.trim() || "that mailbox"} under Your own mail server below so outgoing mail leaves from that exact address and replies sync back into Received Emails.`
                    : effectiveUiMode === "own"
                      ? "Connect your institution SMTP/IMAP server below so every outgoing message sends from your configured email and replies arrive directly in your Received Emails tab."
                      : "To send strictly from your own institution email address and sync replies here, choose Your own mail server below."}
              </p>
            </div>

            <form onSubmit={handleSaveIdentity} className="space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="field-label">
                  Sender name (shown in recipient&apos;s inbox)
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
                  {isPlatform ? "Platform sending & receiving email" : "Institution email (Sending & Replies)"}
                  <input
                    className="field"
                    type="email"
                    required={isPlatform || effectiveUiMode === "own"}
                    disabled={!canEdit}
                    placeholder={isPlatform ? "support@yourplatform.org" : "info@yourorganization.org or you@gmail.com"}
                    value={fromEmail}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFromEmail(val);
                      if (sameReplyEmail) {
                        setReplyToEmail(val);
                        setReceiveEmail(val);
                      }
                      const dom = emailDomainOf(val);
                      if (dom && !isPublicMailboxDomain(dom) && !dnsDomain) {
                        setDnsDomain(dom);
                      }
                    }}
                  />
                  <span className="mt-1 block text-[0.7rem] font-normal text-[var(--muted)]">
                    Emails sent from your workspace will use this address as the sender.
                  </span>
                </label>

                <div className="sm:col-span-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded accent-[var(--primary)]"
                      checked={sameReplyEmail}
                      disabled={!canEdit}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSameReplyEmail(checked);
                        if (checked && fromEmail.trim()) {
                          setReplyToEmail(fromEmail.trim());
                          setReceiveEmail(fromEmail.trim());
                        }
                      }}
                    />
                    Receive replies at this exact same email address ({fromEmail.trim() || "enter email above"})
                  </label>
                </div>

                {!sameReplyEmail && (
                  <>
                    <label className="field-label">
                      Reply-To email (where replies go)
                      <input
                        className="field"
                        type="email"
                        required
                        disabled={!canEdit}
                        placeholder={isPlatform ? "support@yourplatform.org" : "hr@yourorganization.org"}
                        value={replyToEmail}
                        onChange={(e) => setReplyToEmail(e.target.value)}
                      />
                    </label>

                    <label className="field-label">
                      Receiving / Inbound inbox email
                      <input
                        className="field"
                        type="email"
                        disabled={!canEdit}
                        placeholder={isPlatform ? "inbox@yourplatform.org" : "inbox@yourorganization.org"}
                        value={receiveEmail}
                        onChange={(e) => setReceiveEmail(e.target.value)}
                      />
                    </label>
                  </>
                )}

                {showNoreplyField && (
                  <label className="field-label sm:col-span-2">
                    Optional No-reply address (only for automated alerts where replies are not needed)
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

              {/* Dedicated Institution Isolation Banner */}
              {!isPlatform && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--primary)]/25 bg-[var(--primary)]/8 px-3.5 py-2.5 text-xs">
                  <span className="min-w-0">
                    <strong className="block text-sm font-bold text-[var(--ink)]">
                      Dedicated Institution Mail Server (Strictly Isolated)
                    </strong>
                    <span className="text-[var(--muted)]">
                      Your SMTP &amp; IMAP credentials are encrypted with AES-256-GCM and used strictly by your organisation — never shared with other tenants or platform staff.
                    </span>
                  </span>
                  <span className={`pill shrink-0 ${config?.ownReady ? "ok" : "wait"}`}>
                    {config?.ownReady ? "Connected & Verified" : "Connect SMTP Below"}
                  </span>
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
                      Pause outbound emails at any time without removing your saved SMTP/IMAP credentials.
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
                        Permits institutions without their own mail server to send through this platform relay.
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
                        Sends workspace invite links directly from your configured email and logs them under Sent Emails.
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

          {/* Card 2: Connect Your Mail Server (SMTP + Receiving IMAP) */}
          {showSmtpCard && (
            <section className="panel space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Server size={16} className="text-[var(--primary)]" />
                    <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                      {isPlatform
                        ? "Platform Mail Server (SMTP & IMAP)"
                        : config?.ownReady
                          ? "Your Connected Mail Server (SMTP & IMAP)"
                          : "Connect Your Mail Server (SMTP & IMAP)"}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Connect once to send emails via SMTP and receive replies into the Received Emails tab via IMAP.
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
                    SMTP Host (Outgoing)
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
                    SMTP Username / Email Login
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

                {/* Optional Receiving IMAP Override */}
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <strong className="text-[var(--ink)]">Receiving Server (IMAP Inbox Sync):</strong>{" "}
                      <span className="text-[var(--muted)]">
                        {previewImapHost
                          ? `${previewImapHost}:${imapPort} (${imapEncryption.toUpperCase()}) — uses your mailbox login automatically`
                          : "Optional — add your domain's IMAP host if using a send-only relay (Brevo/Mailgun)"}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                      onClick={() => setShowImapOverride((v) => !v)}
                    >
                      {showImapOverride ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      {showImapOverride ? "Hide custom IMAP" : "Customize IMAP"}
                    </button>
                  </div>

                  {showImapOverride && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-12">
                      <label className="field-label sm:col-span-6">
                        IMAP Host (Incoming)
                        <input
                          className="field"
                          disabled={!canEdit}
                          placeholder={previewImapHost || "imap.yourdomain.com"}
                          value={imapHost}
                          onChange={(e) => setImapHost(e.target.value)}
                        />
                      </label>
                      <label className="field-label sm:col-span-3">
                        IMAP Port
                        <input
                          className="field"
                          type="number"
                          min={1}
                          max={65535}
                          disabled={!canEdit}
                          value={imapPort}
                          onChange={(e) => setImapPort(e.target.value)}
                        />
                      </label>
                      <label className="field-label sm:col-span-3">
                        Security
                        <select
                          className="field"
                          disabled={!canEdit}
                          value={imapEncryption}
                          onChange={(e) => {
                            const next = e.target.value as MailEncryption;
                            setImapEncryption(next);
                            if (next === "ssl" && (!imapPort || imapPort === "143")) setImapPort("993");
                            if ((next === "tls" || next === "none") && (!imapPort || imapPort === "993")) setImapPort("143");
                          }}
                        >
                          <option value="ssl">SSL/TLS (993)</option>
                          <option value="tls">STARTTLS (143)</option>
                          <option value="none">None (143)</option>
                        </select>
                      </label>
                      <label className="field-label sm:col-span-6">
                        IMAP Username (leave blank to reuse SMTP login)
                        <input
                          className="field"
                          disabled={!canEdit}
                          placeholder={smtpUsername || "same as SMTP username"}
                          value={imapUsername}
                          onChange={(e) => setImapUsername(e.target.value)}
                        />
                      </label>
                      <label className="field-label sm:col-span-6">
                        IMAP Password (leave blank to reuse SMTP password)
                        <input
                          className="field"
                          type="password"
                          disabled={!canEdit}
                          autoComplete="new-password"
                          placeholder={config?.hasImapPassword ? "Saved securely — leave blank to keep" : "same as SMTP password"}
                          value={imapPassword}
                          onChange={(e) => setImapPassword(e.target.value)}
                        />
                      </label>
                    </div>
                  )}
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

                {imapTestMsg && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                      imapTestMsg.tone === "ok"
                        ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                        : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                    }`}
                  >
                    {imapTestMsg.tone === "ok" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}
                    <span>{imapTestMsg.text}</span>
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
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={testingImap}
                      onClick={() => void handleTestImap()}
                    >
                      {testingImap ? <Loader2 size={15} className="animate-spin" /> : <Inbox size={15} />}
                      {testingImap ? "Testing IMAP..." : "Test Receiving (IMAP)"}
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
          </>)}

          {/* Card 3: Send Test Email Strip */}
          <section className="panel space-y-3">
            <div className="flex items-center gap-2">
              <Send size={15} className="text-[var(--primary)]" />
              <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">Send Yourself a Test Email</h3>
            </div>
            <p className="text-xs text-[var(--muted)]">
              Send a live test message from <strong>{config?.effectiveFrom || "your configured email"}</strong>, then reply to it and open the <strong>Received Emails</strong> tab to confirm replies arrive.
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
          {(setupMode === "cpanel" || setupMode === "advanced") && (
          <section className="panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe size={16} className="text-[var(--primary)]" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">Domain &amp; Deliverability (SPF, DKIM, DMARC, MX)</h3>
                  <p className="text-xs text-[var(--muted)]">
                    Verify DNS records on your domain so emails stay out of spam and replies arrive reliably.
                  </p>
                </div>
              </div>
            </div>

            {!showDomainAuth ? (
              <p className="rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3.5 py-3 text-xs text-[var(--muted)]">
                {fromIsPublic
                  ? "Domain DNS setup is not needed for Gmail or Outlook — your provider manages SPF, DKIM, and MX automatically."
                  : "Domain DNS authentication is handled automatically while using the Shared Platform Mailer. Switch to Your own mail server with a custom domain to check your own DNS records."}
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
                      <span className={`pill ${dnsResult.dkimOk ? "ok" : "wait"}`}>
                        DKIM: {dnsResult.dkimOk ? `Verified (${dnsResult.dkimSelector})` : "Not detected"}
                      </span>
                      <span className={`pill ${dnsResult.dmarcOk ? "ok" : "wait"}`}>
                        DMARC: {dnsResult.dmarcOk ? "Found" : "Missing"}
                      </span>
                      <span className={`pill ${dnsResult.mxOk ? "ok" : "wait"}`}>
                        MX (Receiving): {dnsResult.mxOk ? `${dnsResult.mxHosts.length} record${dnsResult.mxHosts.length === 1 ? "" : "s"}` : "Missing"}
                      </span>
                      {dnsResult.inboxScore && (
                        <span className={`pill ${dnsResult.inboxScore === "high" ? "ok" : dnsResult.inboxScore === "medium" ? "muted" : "wait"}`}>
                          Inbox trust: {dnsResult.inboxScore === "high" ? "High" : dnsResult.inboxScore === "medium" ? "Moderate" : "Needs setup"}
                        </span>
                      )}
                    </div>

                    {dnsResult.warnings && dnsResult.warnings.length > 0 && (
                      <div className="rounded-xl border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-3.5 py-2.5 text-xs text-[var(--ink)] space-y-1">
                        <p className="font-bold text-[var(--warning)]">Deliverability Recommendations</p>
                        {dnsResult.warnings.map((warn, idx) => (
                          <p key={idx} className="leading-relaxed text-[var(--muted)]">• {warn}</p>
                        ))}
                      </div>
                    )}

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
          )}
        </div>
      )}

      {/* ==================== TAB 2 & 3: SENT EMAILS / RECEIVED EMAILS ==================== */}
      {(activeTab === "sent" || activeTab === "received") && (
        <div className="space-y-4">
          {/* Compose Email Drawer */}
          {composeOpen && canEdit && (
            <section className="panel space-y-3 border-[var(--primary)]/35">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--ink)]">Compose New Email</h3>
                  <p className="text-xs text-[var(--muted)]">
                    Sending from <strong>{config?.senderName || orgName} &lt;{config?.effectiveFrom}&gt;</strong> · Replies return to{" "}
                    <strong>{config?.effectiveReplyTo}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  className="btn ghost slim"
                  onClick={() => setComposeOpen(false)}
                >
                  <X size={14} /> Close
                </button>
              </div>
              <form onSubmit={handleComposeSend} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="field-label">
                    To (comma-separated for multiple)
                    <input
                      className="field"
                      required
                      placeholder="person@example.com"
                      value={composeTo}
                      onChange={(e) => setComposeTo(e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    Subject
                    <input
                      className="field"
                      required
                      placeholder="Enter email subject"
                      value={composeSubject}
                      onChange={(e) => setComposeSubject(e.target.value)}
                    />
                  </label>
                </div>
                <label className="field-label">
                  Message
                  <textarea
                    className="field min-h-28"
                    required
                    placeholder="Write your message..."
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="submit" className="btn" disabled={sendingCompose || !config?.ready}>
                    {sendingCompose ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                    {sendingCompose ? "Sending..." : "Send Email"}
                  </button>
                  <button type="button" className="btn ghost" onClick={() => setComposeOpen(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Mailbox Toolbar */}
          <section className="panel space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  className="field pl-9"
                  placeholder={
                    activeTab === "sent"
                      ? "Search sent emails by recipient, subject, or content..."
                      : "Search received emails & replies by sender, subject, or content..."
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeTab === "received" ? (
                  <button
                    type="button"
                    className="btn slim"
                    disabled={syncingInbox}
                    onClick={() => void handleSyncInbox()}
                  >
                    {syncingInbox ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                    {syncingInbox ? "Syncing mailbox..." : "Sync Inbox"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn ghost slim"
                    disabled={loadingMessages}
                    onClick={() => void loadMessages("sent", searchQuery)}
                  >
                    <RefreshCw size={14} className={loadingMessages ? "animate-spin" : ""} />
                    Refresh
                  </button>
                )}
              </div>
            </div>

            {activeTab === "received" && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
                <span>
                  Mailbox: <strong className="text-[var(--ink)]">{config?.receiveEmail || config?.effectiveReplyTo || "Not configured"}</strong>
                  {config?.resolvedImapHost ? ` · IMAP: ${config.resolvedImapHost}:${config.imapPort}` : " · Configure IMAP under Configuration to sync replies"}
                </span>
                {config?.lastSyncAt && <span>Last synced {formatWhen(config.lastSyncAt)}</span>}
              </div>
            )}

            {mailboxNotice && (
              <div
                className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                  mailboxNotice.tone === "ok"
                    ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
                    : mailboxNotice.tone === "info"
                      ? "border-[var(--primary)]/30 bg-[var(--primary)]/10 text-[var(--ink)]"
                      : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                }`}
              >
                {mailboxNotice.tone === "err" ? <AlertCircle size={15} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={15} className="mt-0.5 shrink-0" />}
                <span>{mailboxNotice.text}</span>
              </div>
            )}
          </section>

          {/* Master-Detail Mail Viewer */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Message List */}
            <section
              className={`panel space-y-2 lg:col-span-5 ${selectedMessage ? "hidden lg:block" : "block"}`}
            >
              {loadingMessages ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-[var(--muted)]">
                  <Loader2 size={16} className="animate-spin text-[var(--primary)]" />
                  Loading {activeTab} emails...
                </div>
              ) : messages.length === 0 ? (
                <div className="space-y-2 py-10 text-center">
                  <div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
                    {activeTab === "sent" ? <Send size={18} /> : <Inbox size={18} />}
                  </div>
                  <p className="text-sm font-bold text-[var(--ink)]">
                    {activeTab === "sent" ? "No sent emails yet" : "No received emails yet"}
                  </p>
                  <p className="mx-auto max-w-xs text-xs text-[var(--muted)]">
                    {activeTab === "sent"
                      ? "Every email sent from your configured address (test emails, composed emails, replies, invitations, and support notices) will appear here."
                      : "Click Sync Inbox above to pull incoming emails and replies from your configured email mailbox."}
                  </p>
                  {activeTab === "received" && (
                    <button
                      type="button"
                      className="btn slim mt-2"
                      disabled={syncingInbox}
                      onClick={() => void handleSyncInbox()}
                    >
                      {syncingInbox ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                      Sync Inbox Now
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-[var(--line)]">
                  {messages.map((msg) => {
                    const isSelected = msg.id === selectedMsgId;
                    const isUnread = msg.direction === "received" && msg.status === "unread";
                    const counterpart =
                      msg.direction === "sent"
                        ? msg.toEmails
                        : msg.fromName
                          ? `${msg.fromName} <${msg.fromEmail}>`
                          : msg.fromEmail;
                    return (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => void handleSelectMessage(msg)}
                        className={`block w-full rounded-xl px-3 py-3 text-left transition ${
                          isSelected
                            ? "bg-[var(--primary)]/10 ring-1 ring-[var(--primary)]/25"
                            : "hover:bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {isUnread && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]" />}
                            <span className={`truncate text-xs ${isUnread ? "font-bold text-[var(--ink)]" : "font-semibold text-[var(--ink)]"}`}>
                              {msg.direction === "sent" ? `To: ${counterpart}` : counterpart || "Unknown sender"}
                            </span>
                          </span>
                          <span className="shrink-0 text-[0.68rem] text-[var(--muted)]">
                            {formatWhen(msg.createdAt)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <p className={`truncate text-xs ${isUnread ? "font-bold text-[var(--ink)]" : "font-medium text-[var(--ink)]"}`}>
                            {msg.subject || "(No subject)"}
                          </p>
                          <div className="flex shrink-0 items-center gap-1">
                            {msg.inReplyTo && (
                              <span className="rounded-full bg-[var(--primary)]/12 px-1.5 py-0.5 text-[0.62rem] font-semibold text-[var(--primary)]">
                                Reply
                              </span>
                            )}
                            {msg.direction === "sent" && (
                              <span className={`pill ${msg.status === "failed" ? "warn" : "ok"}`}>
                                {msg.status === "failed" ? "Failed" : "Sent"}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[0.72rem] text-[var(--muted)]">
                          {msg.bodyText || "(Empty message)"}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Message Reader + Reply Composer */}
            <section
              className={`panel lg:col-span-7 ${selectedMessage ? "block" : "hidden lg:block"}`}
            >
              {!selectedMessage ? (
                <div className="flex h-full min-h-56 flex-col items-center justify-center gap-2 text-center text-xs text-[var(--muted)]">
                  <Mail size={24} className="opacity-40" />
                  <p>Select an email from the list to view its full details.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
                    <button
                      type="button"
                      className="btn ghost slim lg:hidden"
                      onClick={() => setSelectedMsgId(null)}
                    >
                      <ArrowLeft size={14} /> Back to list
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedMessage.direction === "received" && canEdit && (
                        <button
                          type="button"
                          className="btn slim"
                          disabled={!config?.ready}
                          onClick={() => setReplyOpen((v) => !v)}
                        >
                          <Reply size={14} /> {replyOpen ? "Cancel Reply" : "Reply"}
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          className="btn ghost slim text-[var(--danger)]"
                          onClick={() => void handleDeleteMessage(selectedMessage.id)}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[var(--ink)]">
                        {selectedMessage.subject || "(No subject)"}
                      </h3>
                      {selectedMessage.direction === "sent" && (
                        <span className={`pill ${selectedMessage.status === "failed" ? "warn" : "ok"}`}>
                          {selectedMessage.status === "failed" ? "Delivery failed" : "Delivered"}
                        </span>
                      )}
                      {selectedMessage.inReplyTo && (
                        <span className="pill muted">Threaded Reply</span>
                      )}
                    </div>

                    <dl className="mt-3 grid gap-1.5 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3 text-xs">
                      <div className="flex flex-wrap gap-2">
                        <dt className="w-16 shrink-0 font-semibold text-[var(--muted)]">From:</dt>
                        <dd className="min-w-0 flex-1 break-all text-[var(--ink)]">
                          {selectedMessage.fromName ? `${selectedMessage.fromName} <${selectedMessage.fromEmail}>` : selectedMessage.fromEmail}
                        </dd>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <dt className="w-16 shrink-0 font-semibold text-[var(--muted)]">To:</dt>
                        <dd className="min-w-0 flex-1 break-all text-[var(--ink)]">{selectedMessage.toEmails}</dd>
                      </div>
                      {selectedMessage.replyTo && (
                        <div className="flex flex-wrap gap-2">
                          <dt className="w-16 shrink-0 font-semibold text-[var(--muted)]">Reply-To:</dt>
                          <dd className="min-w-0 flex-1 break-all text-[var(--ink)]">{selectedMessage.replyTo}</dd>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <dt className="w-16 shrink-0 font-semibold text-[var(--muted)]">Date:</dt>
                        <dd className="min-w-0 flex-1 text-[var(--ink)]">
                          {new Date(selectedMessage.createdAt).toLocaleString()}
                          {selectedMessage.sentBy ? ` · Sent by ${selectedMessage.sentBy}` : ""}
                        </dd>
                      </div>
                    </dl>

                    {selectedMessage.errorMessage && (
                      <div className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
                        <AlertCircle size={14} className="mt-0.5 shrink-0" />
                        <span>{selectedMessage.errorMessage}</span>
                      </div>
                    )}
                  </div>

                  {/* Readable Email Body */}
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--ink)] whitespace-pre-wrap break-words">
                    {selectedMessage.bodyText || "(No text content)"}
                  </div>

                  {/* Inline Reply Box for Received Emails */}
                  {selectedMessage.direction === "received" && replyOpen && canEdit && (
                    <form
                      onSubmit={handleReplySend}
                      className="space-y-3 rounded-2xl border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-4"
                    >
                      <p className="text-xs text-[var(--muted)]">
                        Replying to <strong className="text-[var(--ink)]">{selectedMessage.replyTo || selectedMessage.fromEmail}</strong>{" "}
                        from <strong className="text-[var(--ink)]">{config?.effectiveFrom}</strong>
                      </p>
                      <textarea
                        className="field min-h-28"
                        required
                        placeholder="Write your reply..."
                        value={replyBody}
                        onChange={(e) => setReplyBody(e.target.value)}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="submit" className="btn slim" disabled={sendingReply || !config?.ready}>
                          {sendingReply ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                          {sendingReply ? "Sending reply..." : "Send Reply"}
                        </button>
                        <button type="button" className="btn ghost slim" onClick={() => setReplyOpen(false)}>
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
