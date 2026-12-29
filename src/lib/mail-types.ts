export type MailScope = "platform" | "institution";
export type MailDeliveryMode = "shared" | "own" | "platform";
export type MailEncryption = "tls" | "ssl" | "none";
export type MailProviderId = "webmail" | "google" | "microsoft" | "brevo" | "mailgun" | "zoho";
export type MailDirection = "sent" | "received";

export type SmtpProviderPreset = {
  id: MailProviderId;
  label: string;
  tagline: string;
  host: string;
  port: number;
  encryption: MailEncryption;
  imapHost: string;
  imapPort: number;
  imapEncryption: MailEncryption;
  primary: boolean;
  hint: string;
  userPlaceholder: string;
  passLabel: string;
};

export const SMTP_PROVIDERS: SmtpProviderPreset[] = [
  {
    id: "webmail",
    label: "SMTP Webmail",
    tagline: "cPanel, Roundcube, ISP",
    host: "",
    port: 587,
    encryption: "tls",
    imapHost: "",
    imapPort: 993,
    imapEncryption: "ssl",
    primary: true,
    hint: "Enter the SMTP host from your webmail or hosting panel (often mail.yourdomain.com or smtp.yourdomain.com), then your full email and password. IMAP receiving uses the same mailbox automatically.",
    userPlaceholder: "name@yourdomain.com",
    passLabel: "Mailbox password",
  },
  {
    id: "google",
    label: "Gmail / Google",
    tagline: "smtp.gmail.com · 587",
    host: "smtp.gmail.com",
    port: 587,
    encryption: "tls",
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapEncryption: "ssl",
    primary: true,
    hint: "Use your Gmail or Google Workspace address. Create an App Password under Google Account → Security if 2-Step Verification is enabled. Sending (SMTP) and receiving replies (IMAP) both work with the same App Password.",
    userPlaceholder: "you@gmail.com",
    passLabel: "Google App Password",
  },
  {
    id: "microsoft",
    label: "Microsoft 365",
    tagline: "smtp.office365.com · 587",
    host: "smtp.office365.com",
    port: 587,
    encryption: "tls",
    imapHost: "outlook.office365.com",
    imapPort: 993,
    imapEncryption: "ssl",
    primary: true,
    hint: "Use your Outlook.com or Microsoft 365 work email and password (or an App Password if your tenant enforces MFA).",
    userPlaceholder: "you@yourcompany.com",
    passLabel: "Password or App Password",
  },
  {
    id: "brevo",
    label: "Brevo",
    tagline: "smtp-relay.brevo.com · 587",
    host: "smtp-relay.brevo.com",
    port: 587,
    encryption: "tls",
    imapHost: "",
    imapPort: 993,
    imapEncryption: "ssl",
    primary: false,
    hint: "Use your Brevo SMTP login (looks like an email) and SMTP key from Brevo → SMTP & API. To sync replies into Received Emails, also set your domain's IMAP host below.",
    userPlaceholder: "login@smtp-brevo.com",
    passLabel: "Brevo SMTP key",
  },
  {
    id: "mailgun",
    label: "Mailgun",
    tagline: "smtp.mailgun.org · 587",
    host: "smtp.mailgun.org",
    port: 587,
    encryption: "tls",
    imapHost: "",
    imapPort: 993,
    imapEncryption: "ssl",
    primary: false,
    hint: "Use your Mailgun SMTP credentials from Sending → Domain settings → SMTP. To sync replies into Received Emails, also set your domain's IMAP host below.",
    userPlaceholder: "postmaster@mg.yourdomain.com",
    passLabel: "Mailgun SMTP password",
  },
  {
    id: "zoho",
    label: "Zoho Mail",
    tagline: "smtp.zoho.com · 465",
    host: "smtp.zoho.com",
    port: 465,
    encryption: "ssl",
    imapHost: "imap.zoho.com",
    imapPort: 993,
    imapEncryption: "ssl",
    primary: false,
    hint: "Use smtp.zoho.com (port 465 SSL/TLS) with your Zoho Mail address and password or App-Specific Password. IMAP receiving connects to imap.zoho.com:993 automatically.",
    userPlaceholder: "you@yourdomain.com",
    passLabel: "Zoho password or App Password",
  },
];

export const PUBLIC_MAILBOX_DOMAINS = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "yahoo.fr",
  "ymail.com",
  "outlook.com",
  "hotmail.com",
  "hotmail.co.uk",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "mail.com",
  "gmx.com",
  "gmx.net",
  "zoho.com",
  "yandex.com",
  "yandex.ru",
  "qq.com",
  "163.com",
  "126.com",
];

export function emailDomainOf(value: string): string {
  const email = String(value || "").trim().toLowerCase();
  const at = email.lastIndexOf("@");
  return at > 0 ? email.slice(at + 1) : "";
}

export function isValidEmail(value: string): boolean {
  const trimmed = String(value || "").trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

/**
 * Google displays 16-character App Passwords grouped with spaces ("abcd efgh ijkl mnop").
 * Stripping whitespace avoids accidental 535 auth failures when users copy-paste from Google.
 */
export function normalizeGmailAppPassword(raw: string): string {
  return String(raw || "").replace(/\s+/g, "");
}

/**
 * Cleans a copied mail server hostname from cPanel / hosting panels (strips accidental
 * protocol prefixes like https:// or mail://, paths, trailing ports, and whitespace).
 */
export function normalizeMailHost(raw: string): string {
  const trimmed = String(raw || "").trim().toLowerCase();
  if (!trimmed) return "";
  return trimmed
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .trim();
}

export function isGmailAddress(email: string): boolean {
  const dom = emailDomainOf(email);
  return dom === "gmail.com" || dom === "googlemail.com";
}

export function isPublicMailboxDomain(domain: string): boolean {
  const host = String(domain || "")
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
  if (!host) return false;
  return PUBLIC_MAILBOX_DOMAINS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
}

export function detectSmtpProvider(host: string): MailProviderId {
  const value = String(host || "").toLowerCase();
  if (!value) return "webmail";
  if (value.includes("gmail.com") || value.includes("google.com")) return "google";
  if (value.includes("office365.com") || value.includes("outlook.com") || value.includes("microsoft")) return "microsoft";
  if (value.includes("brevo.com") || value.includes("sendinblue")) return "brevo";
  if (value.includes("mailgun")) return "mailgun";
  if (value.includes("zoho")) return "zoho";
  return "webmail";
}

export function getProviderPreset(id: MailProviderId): SmtpProviderPreset {
  return SMTP_PROVIDERS.find((p) => p.id === id) ?? SMTP_PROVIDERS[0];
}

export function inferImapHost(provider: MailProviderId, smtpHost: string, explicitImapHost?: string): string {
  if (explicitImapHost && explicitImapHost.trim()) return explicitImapHost.trim();
  const preset = getProviderPreset(provider);
  if (preset.imapHost) return preset.imapHost;
  const host = String(smtpHost || "").trim().toLowerCase();
  if (!host) return "";
  if (host.includes("brevo") || host.includes("mailgun") || host.includes("sendgrid") || host.includes("postmark")) {
    return "";
  }
  if (host.startsWith("smtp.")) return `imap.${host.slice(5)}`;
  return host;
}

export type StoredMailConfig = {
  scopeKey: string;
  deliveryMode: MailDeliveryMode;
  senderName: string;
  fromEmail: string;
  replyToEmail: string;
  noreplyEmail: string;
  receiveEmail: string;
  provider: MailProviderId;
  smtpHost: string;
  smtpPort: number;
  smtpEncryption: MailEncryption;
  smtpUsername: string;
  smtpPassword: string;
  imapHost: string;
  imapPort: number;
  imapEncryption: MailEncryption;
  imapUsername: string;
  imapPassword: string;
  lastSyncAt?: string;
  lastSyncError?: string;
  allowSharedRelay: boolean;
  enabled: boolean;
  autoSendInvites: boolean;
  verifiedAt?: string;
  lastError?: string;
  updatedAt: string;
  updatedBy: string;
};

export type PublicMailConfig = Omit<StoredMailConfig, "smtpPassword" | "imapPassword"> & {
  hasPassword: boolean;
  hasImapPassword: boolean;
  resolvedImapHost: string;
  imapReady: boolean;
  ownReady: boolean;
  ready: boolean;
  problem?: string;
  effectiveMode: MailDeliveryMode;
  effectiveFrom: string;
  effectiveReplyTo: string;
  platformRelayReady: boolean;
  platformRelayAllowed: boolean;
  platformRelayFrom?: string;
  platformRelaySenderName?: string;
};

export type MailMessageRecord = {
  id: string;
  scopeKey: string;
  direction: MailDirection;
  status: "sent" | "failed" | "received" | "unread" | "read";
  fromName: string;
  fromEmail: string;
  toEmails: string;
  replyTo: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  messageId: string;
  inReplyTo: string;
  providerUid: string;
  deliveryMode: string;
  errorMessage?: string;
  readAt?: string;
  sentBy: string;
  createdAt: string;
};

export type MailCounts = {
  sent: number;
  received: number;
  unread: number;
};

export type DnsRecordGuide = {
  type: "TXT" | "MX" | "CNAME";
  label: string;
  host: string;
  value: string;
  status: "found" | "missing" | "manual";
  observed?: string;
};

export type DomainDnsCheckResult = {
  ok: boolean;
  domain: string;
  spfOk: boolean;
  dkimOk?: boolean;
  dkimSelector?: string;
  dmarcOk: boolean;
  mxOk: boolean;
  mxHosts: string[];
  records: DnsRecordGuide[];
  warnings?: string[];
  inboxScore?: "high" | "medium" | "low";
  checkedAt: string;
  error?: string;
};

function isRelayOnlySmtpHost(host: string): boolean {
  const h = String(host || "").trim().toLowerCase();
  return (
    h.includes("sendgrid") ||
    h.includes("brevo") ||
    h.includes("sendinblue") ||
    h.includes("mailgun") ||
    h.includes("postmark") ||
    h.includes("amazonaws.com") ||
    h.includes("sparkpost") ||
    h.includes("mailjet") ||
    h.includes("resend.com")
  );
}

/**
 * Resolves the authoritative From address for a configured SMTP scope.
 * When authenticating directly to a mailbox provider (Gmail, Outlook, Yahoo, Zoho, iCloud, cPanel, etc.)
 * with an email username, always prefer that configured mailbox address so mail is sent strictly
 * under the email used to configure SMTP (preventing old default addresses or provider mismatch rejections).
 */
export function resolveConfiguredFromEmail(
  config: Pick<StoredMailConfig, "fromEmail" | "smtpUsername" | "smtpHost" | "provider"> & { verifiedAt?: string },
): string {
  const from = config.fromEmail.trim().toLowerCase();
  const user = config.smtpUsername.trim().toLowerCase();
  const userIsEmail = isValidEmail(user);
  if (!from) return userIsEmail ? user : "";
  if (!userIsEmail) return from;
  if (isRelayOnlySmtpHost(config.smtpHost)) return from;
  if (isPublicMailboxDomain(emailDomainOf(user))) {
    return user;
  }
  // On verified cPanel / custom webmail servers, honor an explicitly configured custom-domain Sent-from address
  // (same domain or addon domain hosted on the same cPanel server) while keeping the SMTP login intact.
  if (config.provider === "webmail" && config.verifiedAt && !isPublicMailboxDomain(emailDomainOf(from))) {
    return from;
  }
  if (emailDomainOf(from) !== emailDomainOf(user)) {
    return user;
  }
  return from;
}

export function evaluateMailReadiness(
  config: StoredMailConfig,
  scope: MailScope,
  platformRelay?: StoredMailConfig | null,
): {
  ownReady: boolean;
  platformRelayReady: boolean;
  platformRelayAllowed: boolean;
  effectiveMode: MailDeliveryMode;
  effectiveFrom: string;
  effectiveReplyTo: string;
  ready: boolean;
  problem?: string;
} {
  const hasOwnSmtp = Boolean(
    config.smtpHost.trim() &&
      config.smtpPort > 0 &&
      config.smtpUsername.trim() &&
      config.smtpPassword.trim(),
  );
  const ownReady = hasOwnSmtp && Boolean(config.verifiedAt);

  const platformHasSmtp = Boolean(
    platformRelay &&
      platformRelay.enabled &&
      platformRelay.smtpHost.trim() &&
      platformRelay.smtpPort > 0 &&
      platformRelay.smtpUsername.trim() &&
      platformRelay.smtpPassword.trim() &&
      platformRelay.fromEmail.trim(),
  );
  const platformRelayReady = Boolean(platformHasSmtp && platformRelay?.verifiedAt);
  const platformRelayAllowed = platformRelay ? platformRelay.allowSharedRelay !== false : true;

  if (scope === "platform") {
    const effectiveFrom = resolveConfiguredFromEmail(config);
    const effectiveReplyTo = config.replyToEmail.trim() || config.receiveEmail.trim() || effectiveFrom;
    if (!config.enabled) {
      return {
        ownReady,
        platformRelayReady: ownReady,
        platformRelayAllowed: config.allowSharedRelay,
        effectiveMode: "platform",
        effectiveFrom,
        effectiveReplyTo,
        ready: false,
        problem: "Platform email delivery is paused.",
      };
    }
    if (!hasOwnSmtp) {
      return {
        ownReady,
        platformRelayReady: false,
        platformRelayAllowed: config.allowSharedRelay,
        effectiveMode: "platform",
        effectiveFrom,
        effectiveReplyTo,
        ready: false,
        problem: "Connect your platform SMTP relay server below to start sending mail.",
      };
    }
    if (!config.verifiedAt) {
      return {
        ownReady,
        platformRelayReady: false,
        platformRelayAllowed: config.allowSharedRelay,
        effectiveMode: "platform",
        effectiveFrom,
        effectiveReplyTo,
        ready: false,
        problem: "SMTP credentials are saved but not verified yet. Run Check and connect.",
      };
    }
    if (!effectiveFrom) {
      return {
        ownReady,
        platformRelayReady: false,
        platformRelayAllowed: config.allowSharedRelay,
        effectiveMode: "platform",
        effectiveFrom,
        effectiveReplyTo,
        ready: false,
        problem: "Add a platform Sent-from email address.",
      };
    }
    return {
      ownReady,
      platformRelayReady: true,
      platformRelayAllowed: config.allowSharedRelay,
      effectiveMode: "platform",
      effectiveFrom,
      effectiveReplyTo,
      ready: true,
    };
  }

  // Institution scope: strictly isolated per institution — always uses the institution's own configured email & SMTP server, never affected by platform admin or other institutions.
  const fromIsPublic = Boolean(config.fromEmail.trim()) && isPublicMailboxDomain(emailDomainOf(config.fromEmail));
  const requestedMode: MailDeliveryMode =
    fromIsPublic || !platformRelayAllowed || config.deliveryMode === "own"
      ? "own"
      : platformRelay && platformRelay.allowSharedRelay
        ? "shared"
        : "own";

  if (!config.enabled) {
    return {
      ownReady,
      platformRelayReady,
      platformRelayAllowed,
      effectiveMode: requestedMode,
      effectiveFrom: config.fromEmail.trim(),
      effectiveReplyTo: config.replyToEmail.trim() || config.receiveEmail.trim() || config.fromEmail.trim(),
      ready: false,
      problem: "Institution email delivery is paused.",
    };
  }

  if (requestedMode === "own") {
    const effectiveFrom = resolveConfiguredFromEmail(config);
    const effectiveReplyTo = config.replyToEmail.trim() || config.receiveEmail.trim() || effectiveFrom;
    if (!hasOwnSmtp) {
      return {
        ownReady,
        platformRelayReady,
        platformRelayAllowed,
        effectiveMode: "own",
        effectiveFrom,
        effectiveReplyTo,
        ready: false,
        problem: fromIsPublic
          ? "Sending as a public mailbox (Gmail/Outlook/Yahoo) requires connecting your own SMTP server."
          : "Connect your institution mail server (SMTP) below to send directly from your configured email.",
      };
    }
    if (!config.verifiedAt) {
      return {
        ownReady,
        platformRelayReady,
        platformRelayAllowed,
        effectiveMode: "own",
        effectiveFrom,
        effectiveReplyTo,
        ready: false,
        problem: "SMTP settings need verification. Click Check and connect.",
      };
    }
    if (!effectiveFrom) {
      return {
        ownReady,
        platformRelayReady,
        platformRelayAllowed,
        effectiveMode: "own",
        effectiveFrom,
        effectiveReplyTo,
        ready: false,
        problem: "Add the Sent-from email address for your institution.",
      };
    }
    return {
      ownReady,
      platformRelayReady,
      platformRelayAllowed,
      effectiveMode: "own",
      effectiveFrom,
      effectiveReplyTo,
      ready: true,
    };
  }

  // Shared platform relay mode
  const effectiveFrom = platformRelay?.fromEmail.trim() || config.fromEmail.trim();
  const effectiveReplyTo = config.replyToEmail.trim() || config.receiveEmail.trim() || config.fromEmail.trim();
  if (!platformRelayReady) {
    return {
      ownReady,
      platformRelayReady,
      platformRelayAllowed,
      effectiveMode: "shared",
      effectiveFrom,
      effectiveReplyTo,
      ready: false,
      problem: "The Platform Admin has not connected the shared mail relay yet. Connect your own mail server instead or contact platform support.",
    };
  }
  if (!effectiveReplyTo) {
    return {
      ownReady,
      platformRelayReady,
      platformRelayAllowed,
      effectiveMode: "shared",
      effectiveFrom,
      effectiveReplyTo,
      ready: false,
      problem: "Add your institution's email address so replies reach your inbox.",
    };
  }
  return {
    ownReady,
    platformRelayReady,
    platformRelayAllowed,
    effectiveMode: "shared",
    effectiveFrom,
    effectiveReplyTo,
    ready: true,
  };
}

export function toPublicMailConfig(
  config: StoredMailConfig,
  scope: MailScope,
  platformRelay?: StoredMailConfig | null,
): PublicMailConfig {
  const { smtpPassword, imapPassword, ...rest } = config;
  const status = evaluateMailReadiness(config, scope, platformRelay);
  const resolvedImapHost = inferImapHost(config.provider, config.smtpHost, config.imapHost);
  const effectiveImapUser = config.imapUsername.trim() || config.smtpUsername.trim();
  const effectiveImapPass = imapPassword.trim() || smtpPassword.trim();
  const imapReady = Boolean(resolvedImapHost && effectiveImapUser && effectiveImapPass);

  return {
    ...rest,
    hasPassword: Boolean(smtpPassword && smtpPassword.trim().length > 0),
    hasImapPassword: Boolean(imapPassword && imapPassword.trim().length > 0),
    resolvedImapHost,
    imapReady,
    ...status,
    platformRelayFrom: platformRelay?.fromEmail.trim() || undefined,
    platformRelaySenderName: platformRelay?.senderName.trim() || undefined,
  };
}
