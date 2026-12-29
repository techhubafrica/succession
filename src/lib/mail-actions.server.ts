import { appendAudit, readStore, updateStore } from "./store";
import { getSession } from "./session";
import { can } from "./permissions";
import { hasPlatformPermission, isAccountExpired, resolvePlatformConfig } from "./suite";
import { fetchRecentInboxMessages, verifyImapConnection } from "./imap-client";
import { assertSafeExternalHost } from "./net-guard";
import {
  deleteMailMessage,
  getMailCounts,
  listMailMessages,
  markMailMessageRead,
  recordMailMessage,
} from "./mail-messages";
import { getPublicMailConfig, institutionMailScopeKey, readMailConfig, writeMailConfig } from "./mail-store";
import {
  buildComposedEmailHtml,
  buildTestEmail,
  checkDomainDns,
  sendMailForScope,
  verifySmtpConnection,
} from "./mailer";
import {
  detectSmtpProvider,
  emailDomainOf,
  inferImapHost,
  isPublicMailboxDomain,
  isValidEmail,
  normalizeGmailAppPassword,
  normalizeMailHost,
  type DomainDnsCheckResult,
  type MailCounts,
  type MailDeliveryMode,
  type MailDirection,
  type MailEncryption,
  type MailMessageRecord,
  type MailProviderId,
  type MailScope,
  type PublicMailConfig,
} from "./mail-types";

async function authorizeMailScope(scope: MailScope, requireWrite = false) {
  const session = await getSession(scope === "platform" ? "platform" : "workspace");
  if (!session) throw new Error("Sign in required.");
  const snapshot = await readStore(scope === "platform" ? undefined : session.orgId);
  const user = snapshot.users.find((row) => row.id === session.id);
  const linked = user?.personId ? snapshot.people.find((p) => p.id === user.personId) : undefined;
  const sessionRevoked = typeof user?.sessionVersion === "number" && (session.sv ?? 0) < user.sessionVersion;
  if (!user || user.blocked || isAccountExpired(user) || linked?.status === "separated" || sessionRevoked) {
    throw new Error("Account is unavailable.");
  }

  if (scope === "platform") {
    if (user.role !== "super_admin" || !user.platformRole) {
      throw new Error("Platform administrator access is required.");
    }
    if (requireWrite && !hasPlatformPermission(user, "platform.config")) {
      throw new Error("Your platform access level does not allow changing mail configuration.");
    }
    const platformCfg = resolvePlatformConfig(snapshot.platformConfig);
    return {
      session,
      user,
      snapshot,
      scopeKey: "platform",
      canEdit: hasPlatformPermission(user, "platform.config"),
      defaults: {
        senderName: "Aegis Platform",
        contactEmail: platformCfg.supportEmail || user.email,
      },
    };
  }

  // Institution scope — strictly isolated to Institution Admin and HR (not branch/regional managers)
  const isAllowed = can(user.role, "mail.manage") || user.role === "institution_admin";
  if (!isAllowed) {
    throw new Error("Institution email settings are reserved for institution administrators and HR.");
  }
  return {
    session,
    user,
    snapshot,
    scopeKey: institutionMailScopeKey(snapshot.tenant.id),
    canEdit: true,
    defaults: {
      senderName: snapshot.tenant.brand.brandName || snapshot.tenant.name,
      contactEmail: snapshot.tenant.settings?.contactEmail || user.email,
    },
  };
}

export async function getMailConfigAction(scope: MailScope): Promise<
  | {
      ok: true;
      config: PublicMailConfig;
      counts: MailCounts;
      canEdit: boolean;
      orgName: string;
      orgLogo?: string;
      brandColor?: string;
      userEmail: string;
    }
  | { ok: false; error: string }
> {
  try {
    const auth = await authorizeMailScope(scope, false);
    const [config, counts] = await Promise.all([
      getPublicMailConfig(auth.scopeKey, scope, auth.defaults),
      getMailCounts(auth.scopeKey),
    ]);
    return {
      ok: true,
      config,
      counts,
      canEdit: auth.canEdit,
      orgName: auth.defaults.senderName,
      orgLogo: scope === "institution" ? auth.snapshot.tenant.brand.logoDataUrl : undefined,
      brandColor: scope === "institution" ? auth.snapshot.tenant.brand.primary : undefined,
      userEmail: auth.user.email,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not load email configuration." };
  }
}

export async function saveMailIdentityAction(
  scope: MailScope,
  input: {
    senderName: string;
    fromEmail: string;
    replyToEmail?: string;
    noreplyEmail?: string;
    receiveEmail?: string;
    sameReplyEmail?: boolean;
    deliveryMode?: MailDeliveryMode;
    allowSharedRelay?: boolean;
    enabled?: boolean;
    autoSendInvites?: boolean;
  },
): Promise<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const senderName = input.senderName.trim();
    const fromEmail = input.fromEmail.trim().toLowerCase();
    const useSame = input.sameReplyEmail !== false && Boolean(fromEmail);
    const replyToEmail = (useSame ? fromEmail : (input.replyToEmail ?? "").trim().toLowerCase()) || fromEmail;
    const receiveEmail = (useSame ? fromEmail : (input.receiveEmail ?? "").trim().toLowerCase()) || replyToEmail;
    const noreplyEmail = (input.noreplyEmail ?? "").trim().toLowerCase();

    if (senderName.length < 2) {
      return { ok: false, error: "Enter the sender name recipients will see." };
    }
    if (!replyToEmail || !isValidEmail(replyToEmail)) {
      return { ok: false, error: "Enter a valid email address for sending and receiving replies." };
    }
    if (fromEmail && !isValidEmail(fromEmail)) {
      return { ok: false, error: "Enter a valid Sent-from email address." };
    }
    if (noreplyEmail && !isValidEmail(noreplyEmail)) {
      return { ok: false, error: "Enter a valid No-reply email address (or leave it blank)." };
    }
    if (receiveEmail && !isValidEmail(receiveEmail)) {
      return { ok: false, error: "Enter a valid inbound receiving email address." };
    }

    const current = await readMailConfig(auth.scopeKey, scope, auth.defaults);
    const fromIsPublic = Boolean(fromEmail) && isPublicMailboxDomain(emailDomainOf(fromEmail));
    if (current.verifiedAt && current.provider === "webmail" && fromIsPublic) {
      return {
        ok: false,
        error: "Use a custom domain email (for example info@yourdomain.org) as the Sent-from email on cPanel. To send from Gmail or Outlook, switch to Quick Gmail Setup.",
      };
    }
    let deliveryMode: MailDeliveryMode = scope === "platform" ? "platform" : input.deliveryMode === "own" ? "own" : "shared";
    if (scope === "institution" && fromIsPublic) {
      deliveryMode = "own";
    }
    if ((scope === "platform" || deliveryMode === "own") && !fromEmail) {
      return { ok: false, error: "Add the institution's email address (for example Gmail or your domain email)." };
    }

    await writeMailConfig({
      ...current,
      deliveryMode,
      senderName,
      fromEmail,
      replyToEmail,
      noreplyEmail: scope === "institution" && (deliveryMode === "shared" || fromIsPublic) ? "" : noreplyEmail,
      receiveEmail,
      allowSharedRelay: scope === "platform" ? input.allowSharedRelay !== false : current.allowSharedRelay,
      enabled: input.enabled !== undefined ? Boolean(input.enabled) : current.enabled,
      autoSendInvites: input.autoSendInvites !== undefined ? Boolean(input.autoSendInvites) : current.autoSendInvites,
      updatedBy: auth.session.displayName,
    });

    await updateStore((draft) => {
      if (scope === "platform" && receiveEmail) {
        const currentCfg = resolvePlatformConfig(draft.platformConfig);
        draft.platformConfig = {
          ...currentCfg,
          supportEmail: receiveEmail,
        };
      }
      if (scope === "institution" && receiveEmail && draft.tenant.settings) {
        draft.tenant.settings.contactEmail = receiveEmail;
      }
      appendAudit(draft, {
        actor: auth.session.displayName,
        action: scope === "platform" ? "PLATFORM_MAIL_IDENTITY_SAVED" : "INSTITUTION_MAIL_IDENTITY_SAVED",
        entity: "mail_config",
        after: `${senderName} <${fromEmail || "shared-relay"}> · reply-to ${replyToEmail} (${deliveryMode})`,
      });
    });

    const config = await getPublicMailConfig(auth.scopeKey, scope, auth.defaults);
    return { ok: true, config };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not save email identity." };
  }
}

export async function saveAndVerifySmtpAction(
  scope: MailScope,
  input: {
    provider?: MailProviderId;
    host: string;
    port: number;
    encryption: MailEncryption;
    username: string;
    password?: string;
    imapHost?: string;
    imapPort?: number;
    imapEncryption?: MailEncryption;
    imapUsername?: string;
    imapPassword?: string;
    activateOwnMode?: boolean;
  },
): Promise<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const current = await readMailConfig(auth.scopeKey, scope, auth.defaults);

    const host = normalizeMailHost(input.host);
    const port = Number(input.port) || 587;
    const encryption: MailEncryption = input.encryption === "ssl" || input.encryption === "none" ? input.encryption : "tls";
    const username = input.username.trim();
    const provider: MailProviderId = input.provider || detectSmtpProvider(host);
    const rawPass = input.password && input.password.length > 0 ? input.password : current.smtpPassword;
    const password = provider === "google" ? normalizeGmailAppPassword(rawPass) : rawPass;

    if (!host) return { ok: false, error: "Enter the SMTP server host." };
    if (!username) return { ok: false, error: "Enter your SMTP login or email address." };
    if (!password) return { ok: false, error: "Enter your SMTP password or key." };

    const check = await verifySmtpConnection({ host, port, encryption, username, password });
    if (!check.ok) {
      await writeMailConfig({
        ...current,
        lastError: check.error,
        updatedBy: auth.session.displayName,
      });
      return { ok: false, error: check.error };
    }

    const now = new Date().toISOString();
    // Always align From, Reply-To, and Receiving email to the configured mailbox email when connecting
    // directly with a mailbox address (Gmail, Outlook, Zoho, Yahoo, cPanel, GoDaddy, Namecheap, etc.)
    const mailboxEmail = isValidEmail(username) ? username.toLowerCase() : "";
    const isRelayHost = /sendgrid|brevo|sendinblue|mailgun|postmark|amazonaws\.com|sparkpost|mailjet|resend\.com/i.test(host);
    const currentFrom = current.fromEmail.trim().toLowerCase();
    const shouldAlignToMailbox = Boolean(
      mailboxEmail &&
        (!currentFrom ||
          (!isRelayHost &&
            (isPublicMailboxDomain(emailDomainOf(mailboxEmail)) ||
              emailDomainOf(currentFrom) !== emailDomainOf(mailboxEmail)))),
    );
    const nextFrom = shouldAlignToMailbox ? mailboxEmail : currentFrom || mailboxEmail;
    const nextReply = shouldAlignToMailbox
      ? mailboxEmail
      : current.replyToEmail.trim() || nextFrom || auth.defaults.contactEmail;
    const nextReceive = shouldAlignToMailbox
      ? mailboxEmail
      : current.receiveEmail.trim() || nextReply;
    const nextNoreply = shouldAlignToMailbox ? "" : current.noreplyEmail;
    const nextDeliveryMode: MailDeliveryMode =
      scope === "platform" ? "platform" : input.activateOwnMode !== false ? "own" : current.deliveryMode;

    const imapHost = input.imapHost !== undefined ? normalizeMailHost(input.imapHost) : current.imapHost;
    if (imapHost) {
      const imapHostCheck = await assertSafeExternalHost(imapHost, "IMAP host");
      if (!imapHostCheck.ok) {
        return { ok: false, error: imapHostCheck.error };
      }
    }
    const imapPort = input.imapPort ? Number(input.imapPort) : current.imapPort || 993;
    const imapEncryption: MailEncryption =
      input.imapEncryption === "tls" || input.imapEncryption === "none" || input.imapEncryption === "ssl"
        ? input.imapEncryption
        : current.imapEncryption || "ssl";
    const imapUsername = input.imapUsername !== undefined ? input.imapUsername.trim() : current.imapUsername;
    const imapPassword =
      input.imapPassword && input.imapPassword.length > 0 ? input.imapPassword : current.imapPassword;

    await writeMailConfig({
      ...current,
      deliveryMode: nextDeliveryMode,
      fromEmail: nextFrom,
      replyToEmail: nextReply,
      receiveEmail: nextReceive,
      noreplyEmail: nextNoreply,
      provider,
      smtpHost: host,
      smtpPort: port,
      smtpEncryption: encryption,
      smtpUsername: username,
      smtpPassword: password,
      imapHost,
      imapPort,
      imapEncryption,
      imapUsername,
      imapPassword,
      verifiedAt: now,
      lastError: undefined,
      updatedBy: auth.session.displayName,
    });

    await updateStore((draft) => {
      appendAudit(draft, {
        actor: auth.session.displayName,
        action: scope === "platform" ? "PLATFORM_SMTP_CONNECTED" : "INSTITUTION_SMTP_CONNECTED",
        entity: "mail_config",
        after: `${provider} (${host}:${port}/${encryption}) verified`,
      });
    });

    const config = await getPublicMailConfig(auth.scopeKey, scope, auth.defaults);
    return { ok: true, config };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "SMTP connection check failed." };
  }
}

export async function quickConnectGmailAction(
  scope: MailScope,
  input: {
    senderName: string;
    gmailEmail: string;
    appPassword?: string;
    autoSendInvites?: boolean;
    allowSharedRelay?: boolean;
  },
): Promise<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const current = await readMailConfig(auth.scopeKey, scope, auth.defaults);

    const senderName = input.senderName.trim() || auth.defaults.senderName;
    const gmailEmail = input.gmailEmail.trim().toLowerCase();
    const rawPass = input.appPassword && input.appPassword.trim().length > 0 ? input.appPassword : current.smtpPassword;
    const appPassword = normalizeGmailAppPassword(rawPass);

    if (senderName.length < 2) {
      return { ok: false, error: "Enter the sender name recipients will see in their inbox." };
    }
    if (!isValidEmail(gmailEmail)) {
      return { ok: false, error: "Enter a valid Gmail or Google Workspace email address." };
    }
    if (!appPassword) {
      return {
        ok: false,
        error: "Paste your 16-character Google App Password (from Google Account → Security → App Passwords).",
      };
    }

    const check = await verifySmtpConnection({
      host: "smtp.gmail.com",
      port: 587,
      encryption: "tls",
      username: gmailEmail,
      password: appPassword,
    });

    if (!check.ok) {
      await writeMailConfig({
        ...current,
        lastError: check.error,
        updatedBy: auth.session.displayName,
      });
      return { ok: false, error: check.error };
    }

    const now = new Date().toISOString();
    await writeMailConfig({
      ...current,
      deliveryMode: scope === "platform" ? "platform" : "own",
      senderName,
      fromEmail: gmailEmail,
      replyToEmail: gmailEmail,
      receiveEmail: gmailEmail,
      noreplyEmail: "",
      provider: "google",
      smtpHost: "smtp.gmail.com",
      smtpPort: 587,
      smtpEncryption: "tls",
      smtpUsername: gmailEmail,
      smtpPassword: appPassword,
      imapHost: "imap.gmail.com",
      imapPort: 993,
      imapEncryption: "ssl",
      imapUsername: gmailEmail,
      imapPassword: "",
      enabled: true,
      allowSharedRelay: scope === "platform" ? input.allowSharedRelay !== false : current.allowSharedRelay,
      autoSendInvites: scope === "institution" ? input.autoSendInvites !== false : current.autoSendInvites,
      verifiedAt: now,
      lastError: undefined,
      updatedBy: auth.session.displayName,
    });

    await updateStore((draft) => {
      if (scope === "platform") {
        const currentCfg = resolvePlatformConfig(draft.platformConfig);
        draft.platformConfig = {
          ...currentCfg,
          supportEmail: gmailEmail,
        };
      } else if (draft.tenant.settings) {
        draft.tenant.settings.contactEmail = gmailEmail;
      }
      appendAudit(draft, {
        actor: auth.session.displayName,
        action: scope === "platform" ? "PLATFORM_GMAIL_CONNECTED" : "INSTITUTION_GMAIL_CONNECTED",
        entity: "mail_config",
        after: `Quick Gmail setup verified for ${senderName} <${gmailEmail}> (SMTP + IMAP)`,
      });
    });

    const config = await getPublicMailConfig(auth.scopeKey, scope, auth.defaults);
    return { ok: true, config };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not connect Gmail account." };
  }
}

export async function quickConnectCpanelAction(
  scope: MailScope,
  input: {
    senderName: string;
    username: string;
    incomingServer: string;
    password?: string;
    useCustomPorts?: boolean;
    smtpPort?: number;
    smtpEncryption?: MailEncryption;
    imapPort?: number;
    imapEncryption?: MailEncryption;
    autoSendInvites?: boolean;
    allowSharedRelay?: boolean;
  },
): Promise<
  | {
      ok: true;
      config: PublicMailConfig;
      smtpPort: number;
      smtpEncryption: MailEncryption;
      imapVerified: boolean;
      imapNote: string;
    }
  | { ok: false; error: string }
> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const current = await readMailConfig(auth.scopeKey, scope, auth.defaults);

    const senderName = input.senderName.trim() || auth.defaults.senderName;
    const username = input.username.trim().toLowerCase();
    const incomingServer = normalizeMailHost(input.incomingServer);
    const password =
      input.password && input.password.length > 0 ? input.password : current.smtpPassword;

    if (senderName.length < 2) {
      return { ok: false, error: "Enter the sender name recipients will see in their inbox." };
    }
    if (!isValidEmail(username)) {
      return {
        ok: false,
        error: "Enter your full cPanel email address / username (for example info@yourdomain.com).",
      };
    }
    if (!incomingServer) {
      return {
        ok: false,
        error: "Enter the cPanel Incoming Server (for example mail.yourdomain.com or server.yourhost.com).",
      };
    }
    if (!password) {
      return {
        ok: false,
        error: "Enter the password for this cPanel email account.",
      };
    }

    const hostCheck = await assertSafeExternalHost(incomingServer, "cPanel Incoming Server");
    if (!hostCheck.ok) {
      return { ok: false, error: hostCheck.error };
    }

    let chosenSmtpPort = input.useCustomPorts ? Number(input.smtpPort) || 465 : 465;
    let chosenSmtpEncryption: MailEncryption =
      input.useCustomPorts && (input.smtpEncryption === "tls" || input.smtpEncryption === "none" || input.smtpEncryption === "ssl")
        ? input.smtpEncryption
        : "ssl";

    let smtpCheck = await verifySmtpConnection({
      host: incomingServer,
      port: chosenSmtpPort,
      encryption: chosenSmtpEncryption,
      username,
      password,
    });

    // When using cPanel defaults (465 SSL/TLS), automatically fall back to 587 STARTTLS
    // if 465 fails for a non-authentication reason (e.g. firewall/TLS mismatch).
    if (!smtpCheck.ok && !input.useCustomPorts) {
      const lowerErr = smtpCheck.error.toLowerCase();
      const isAuthFailure = lowerErr.includes("535") || lowerErr.includes("authentication") || lowerErr.includes("rejected the username");
      if (!isAuthFailure) {
        const fallbackCheck = await verifySmtpConnection({
          host: incomingServer,
          port: 587,
          encryption: "tls",
          username,
          password,
        });
        if (fallbackCheck.ok) {
          smtpCheck = fallbackCheck;
          chosenSmtpPort = 587;
          chosenSmtpEncryption = "tls";
        }
      }
    }

    if (!smtpCheck.ok) {
      await writeMailConfig({
        ...current,
        lastError: smtpCheck.error,
        updatedBy: auth.session.displayName,
      });
      return { ok: false, error: smtpCheck.error };
    }

    const chosenImapPort = input.useCustomPorts ? Number(input.imapPort) || 993 : 993;
    const chosenImapEncryption: MailEncryption =
      input.useCustomPorts && (input.imapEncryption === "tls" || input.imapEncryption === "none" || input.imapEncryption === "ssl")
        ? input.imapEncryption
        : "ssl";

    const imapCheck = await verifyImapConnection({
      host: incomingServer,
      port: chosenImapPort,
      encryption: chosenImapEncryption,
      username,
      password,
    });

    const now = new Date().toISOString();
    // Preserve an existing custom Sent-from email when re-saving or rotating the password for the same cPanel username
    const keepingSameLogin =
      current.provider === "webmail" &&
      current.smtpUsername.trim().toLowerCase() === username &&
      Boolean(current.fromEmail.trim()) &&
      !isPublicMailboxDomain(emailDomainOf(current.fromEmail));
    const effectiveFromEmail = keepingSameLogin ? current.fromEmail.trim().toLowerCase() : username;
    const effectiveReplyTo = keepingSameLogin && current.replyToEmail.trim() ? current.replyToEmail.trim().toLowerCase() : username;
    const effectiveReceive = keepingSameLogin && current.receiveEmail.trim() ? current.receiveEmail.trim().toLowerCase() : username;
    await writeMailConfig({
      ...current,
      deliveryMode: scope === "platform" ? "platform" : "own",
      senderName,
      fromEmail: effectiveFromEmail,
      replyToEmail: effectiveReplyTo,
      receiveEmail: effectiveReceive,
      noreplyEmail: "",
      provider: "webmail",
      smtpHost: incomingServer,
      smtpPort: chosenSmtpPort,
      smtpEncryption: chosenSmtpEncryption,
      smtpUsername: username,
      smtpPassword: password,
      imapHost: incomingServer,
      imapPort: chosenImapPort,
      imapEncryption: chosenImapEncryption,
      imapUsername: username,
      imapPassword: "",
      enabled: true,
      allowSharedRelay: scope === "platform" ? input.allowSharedRelay !== false : current.allowSharedRelay,
      autoSendInvites: scope === "institution" ? input.autoSendInvites !== false : current.autoSendInvites,
      verifiedAt: now,
      lastError: undefined,
      lastSyncError: imapCheck.ok ? undefined : imapCheck.error,
      updatedBy: auth.session.displayName,
    });

    await updateStore((draft) => {
      if (scope === "platform") {
        const currentCfg = resolvePlatformConfig(draft.platformConfig);
        draft.platformConfig = {
          ...currentCfg,
          supportEmail: username,
        };
      } else if (draft.tenant.settings) {
        draft.tenant.settings.contactEmail = username;
      }
      appendAudit(draft, {
        actor: auth.session.displayName,
        action: scope === "platform" ? "PLATFORM_CPANEL_CONNECTED" : "INSTITUTION_CPANEL_CONNECTED",
        entity: "mail_config",
        after: `Quick cPanel setup verified for ${senderName} <${username}> on ${incomingServer} (SMTP ${chosenSmtpPort}/${chosenSmtpEncryption}${imapCheck.ok ? `, IMAP ${chosenImapPort}/${chosenImapEncryption} verified` : ""})`,
      });
    });

    const config = await getPublicMailConfig(auth.scopeKey, scope, auth.defaults);
    return {
      ok: true,
      config,
      smtpPort: chosenSmtpPort,
      smtpEncryption: chosenSmtpEncryption,
      imapVerified: imapCheck.ok,
      imapNote: imapCheck.ok
        ? imapCheck.message
        : `Outgoing SMTP verified, but IMAP check returned: ${imapCheck.error}`,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not connect cPanel email account." };
  }
}

export async function disconnectSmtpAction(
  scope: MailScope,
): Promise<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const current = await readMailConfig(auth.scopeKey, scope, auth.defaults);

    await writeMailConfig({
      ...current,
      deliveryMode: scope === "platform" ? "platform" : "own",
      smtpHost: "",
      smtpPort: 587,
      smtpEncryption: "tls",
      smtpUsername: "",
      smtpPassword: "",
      imapHost: "",
      imapPort: 993,
      imapEncryption: "ssl",
      imapUsername: "",
      imapPassword: "",
      verifiedAt: undefined,
      lastError: undefined,
      lastSyncError: undefined,
      updatedBy: auth.session.displayName,
    });

    await updateStore((draft) => {
      appendAudit(draft, {
        actor: auth.session.displayName,
        action: scope === "platform" ? "PLATFORM_SMTP_DISCONNECTED" : "INSTITUTION_SMTP_DISCONNECTED",
        entity: "mail_config",
        after: scope === "platform" ? "Platform relay cleared" : "Institution mail credentials cleared",
      });
    });

    const config = await getPublicMailConfig(auth.scopeKey, scope, auth.defaults);
    return { ok: true, config };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not disconnect SMTP server." };
  }
}

export async function testImapConnectionAction(
  scope: MailScope,
  input?: {
    provider?: MailProviderId;
    smtpHost?: string;
    smtpUsername?: string;
    smtpPassword?: string;
    imapHost?: string;
    imapPort?: number;
    imapEncryption?: MailEncryption;
    imapUsername?: string;
    imapPassword?: string;
  },
): Promise<{ ok: true; totalInMailbox: number; message: string } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const stored = await readMailConfig(auth.scopeKey, scope, auth.defaults);
    const provider = input?.provider || stored.provider;
    const smtpHost = normalizeMailHost(input?.smtpHost || stored.smtpHost);
    const explicitImap = input?.imapHost !== undefined ? normalizeMailHost(input.imapHost) : stored.imapHost;
    const imapHost = inferImapHost(provider, smtpHost, explicitImap);
    const imapPort = Number(input?.imapPort || stored.imapPort || 993);
    const imapEncryption: MailEncryption =
      input?.imapEncryption === "tls" || input?.imapEncryption === "none" || input?.imapEncryption === "ssl"
        ? input.imapEncryption
        : stored.imapEncryption || "ssl";
    const imapUsername =
      input?.imapUsername?.trim() ||
      input?.smtpUsername?.trim() ||
      stored.imapUsername.trim() ||
      stored.smtpUsername.trim();
    const rawPass =
      (input?.imapPassword && input.imapPassword.length > 0 ? input.imapPassword : "") ||
      (input?.smtpPassword && input.smtpPassword.length > 0 ? input.smtpPassword : "") ||
      stored.imapPassword ||
      stored.smtpPassword;
    const imapPassword = provider === "google" ? normalizeGmailAppPassword(rawPass) : rawPass;

    if (!imapHost) {
      return {
        ok: false,
        error: "Enter an IMAP host (for example imap.gmail.com, mail.privateemail.com, or mail.yourdomain.com) to test inbox receiving.",
      };
    }

    return await verifyImapConnection({
      host: imapHost,
      port: imapPort,
      encryption: imapEncryption,
      username: imapUsername,
      password: imapPassword,
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "IMAP connection test failed." };
  }
}

export async function sendTestEmailAction(
  scope: MailScope,
  toEmail: string,
): Promise<
  | { ok: true; messageId: string; effectiveFrom: string; effectiveMode: MailDeliveryMode; to: string; counts: MailCounts }
  | { ok: false; error: string }
> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const recipient = toEmail.trim().toLowerCase();
    if (!isValidEmail(recipient)) {
      return { ok: false, error: "Enter a valid destination email address for the test message." };
    }
    const pub = await getPublicMailConfig(auth.scopeKey, scope, auth.defaults);
    if (!pub.ready) {
      return { ok: false, error: pub.problem || "Complete your email configuration before sending a test email." };
    }
    const content = buildTestEmail({
      orgName: auth.defaults.senderName,
      scope,
      effectiveMode: pub.effectiveMode,
      effectiveFrom: pub.effectiveFrom,
      effectiveReplyTo: pub.effectiveReplyTo,
      receiveEmail: pub.receiveEmail,
    });
    const sent = await sendMailForScope({
      scopeKey: auth.scopeKey,
      scope,
      to: recipient,
      subject: content.subject,
      html: content.html,
      text: content.text,
      sentBy: auth.session.displayName,
      defaults: auth.defaults,
    });
    if (!sent.ok) {
      return { ok: false, error: sent.error };
    }

    await updateStore((draft) => {
      appendAudit(draft, {
        actor: auth.session.displayName,
        action: scope === "platform" ? "PLATFORM_MAIL_TEST_SENT" : "INSTITUTION_MAIL_TEST_SENT",
        entity: "mail_config",
        after: `Test sent to ${recipient} via ${sent.effectiveMode} (${sent.effectiveFrom})`,
      });
    });

    const counts = await getMailCounts(auth.scopeKey);
    return {
      ok: true,
      messageId: sent.messageId,
      effectiveFrom: sent.effectiveFrom,
      effectiveMode: sent.effectiveMode,
      to: recipient,
      counts,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not send test email." };
  }
}

export async function listMailMessagesAction(
  scope: MailScope,
  direction: MailDirection | "all" = "all",
  search = "",
): Promise<{ ok: true; messages: MailMessageRecord[]; counts: MailCounts } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, false);
    const [messages, counts] = await Promise.all([
      listMailMessages(auth.scopeKey, { direction, search, limit: 100 }),
      getMailCounts(auth.scopeKey),
    ]);
    return { ok: true, messages, counts };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not load emails." };
  }
}

export async function composeAndSendEmailAction(
  scope: MailScope,
  input: {
    to: string;
    subject: string;
    body: string;
    inReplyTo?: string;
  },
): Promise<
  | {
      ok: true;
      messageId: string;
      effectiveFrom: string;
      effectiveReplyTo: string;
      messages: MailMessageRecord[];
      counts: MailCounts;
    }
  | { ok: false; error: string }
> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const recipients = input.to
      .split(/[,;\n]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    if (!recipients.length || recipients.some((r) => !isValidEmail(r))) {
      return { ok: false, error: "Enter one or more valid recipient email addresses (comma-separated)." };
    }
    const subject = input.subject.trim();
    const body = input.body.trim();
    if (!subject) return { ok: false, error: "Enter a subject for the email." };
    if (!body) return { ok: false, error: "Enter the message body before sending." };

    const cfg = await getPublicMailConfig(auth.scopeKey, scope, auth.defaults);
    if (!cfg.ready) {
      return { ok: false, error: cfg.problem || "Complete your email configuration first." };
    }

    const html = buildComposedEmailHtml({
      senderName: cfg.senderName || auth.defaults.senderName,
      subject,
      bodyText: body,
    });

    const sent = await sendMailForScope({
      scopeKey: auth.scopeKey,
      scope,
      to: recipients,
      subject,
      html,
      text: body,
      inReplyTo: input.inReplyTo,
      references: input.inReplyTo,
      sentBy: auth.session.displayName,
      defaults: auth.defaults,
    });

    if (!sent.ok) {
      return { ok: false, error: sent.error };
    }

    await updateStore((draft) => {
      appendAudit(draft, {
        actor: auth.session.displayName,
        action: input.inReplyTo ? "MAIL_REPLY_SENT" : "MAIL_COMPOSED_SENT",
        entity: "mail_message",
        after: `From ${sent.effectiveFrom} to ${recipients.join(", ")} — ${subject.slice(0, 60)}`,
      });
    });

    const [messages, counts] = await Promise.all([
      listMailMessages(auth.scopeKey, { direction: "sent", limit: 100 }),
      getMailCounts(auth.scopeKey),
    ]);

    return {
      ok: true,
      messageId: sent.messageId,
      effectiveFrom: sent.effectiveFrom,
      effectiveReplyTo: sent.effectiveReplyTo,
      messages,
      counts,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not send email." };
  }
}

export async function syncInboxAction(scope: MailScope): Promise<
  | {
      ok: true;
      synced: number;
      totalInMailbox: number;
      messages: MailMessageRecord[];
      counts: MailCounts;
      config: PublicMailConfig;
    }
  | { ok: false; error: string }
> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const stored = await readMailConfig(auth.scopeKey, scope, auth.defaults);

    const imapHost = inferImapHost(stored.provider, stored.smtpHost, stored.imapHost);
    const imapPort = stored.imapPort || 993;
    const imapEncryption = stored.imapEncryption || "ssl";
    const imapUsername = stored.imapUsername.trim() || stored.smtpUsername.trim();
    const imapPassword = stored.imapPassword || stored.smtpPassword;

    if (!imapHost || !imapUsername || !imapPassword) {
      return {
        ok: false,
        error:
          "Connect your own mailbox (SMTP/IMAP) under the Configuration tab to sync received replies automatically. If you use a send-only SMTP relay (Brevo/Mailgun), add your domain's IMAP host and mailbox login under Receiving Server (IMAP).",
      };
    }

    const res = await fetchRecentInboxMessages(
      {
        host: imapHost,
        port: imapPort,
        encryption: imapEncryption,
        username: imapUsername,
        password: imapPassword,
      },
      25,
    );

    const now = new Date().toISOString();
    if (!res.ok) {
      await writeMailConfig({
        ...stored,
        lastSyncError: res.error,
        updatedBy: auth.session.displayName,
      });
      return { ok: false, error: res.error };
    }

    let synced = 0;
    for (const msg of res.messages) {
      const saved = await recordMailMessage({
        id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        scopeKey: auth.scopeKey,
        direction: "received",
        status: msg.seen ? "read" : "unread",
        fromName: msg.fromName,
        fromEmail: msg.fromEmail,
        toEmails: msg.toEmails || stored.receiveEmail || stored.fromEmail,
        replyTo: msg.replyTo || msg.fromEmail,
        subject: msg.subject,
        bodyText: msg.bodyText,
        bodyHtml: msg.bodyHtml,
        messageId: msg.messageId,
        inReplyTo: msg.inReplyTo,
        providerUid: msg.uid,
        deliveryMode: "imap",
        readAt: msg.seen ? now : undefined,
        sentBy: "",
        createdAt: msg.dateIso,
      });
      if (saved.inserted) synced += 1;
    }

    await writeMailConfig({
      ...stored,
      lastSyncAt: now,
      lastSyncError: undefined,
      updatedBy: auth.session.displayName,
    });

    const [messages, counts, config] = await Promise.all([
      listMailMessages(auth.scopeKey, { direction: "received", limit: 100 }),
      getMailCounts(auth.scopeKey),
      getPublicMailConfig(auth.scopeKey, scope, auth.defaults),
    ]);

    return {
      ok: true,
      synced,
      totalInMailbox: res.totalInMailbox,
      messages,
      counts,
      config,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not sync received emails." };
  }
}

export async function markMailReadAction(
  scope: MailScope,
  id: string,
): Promise<{ ok: true; counts: MailCounts } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, false);
    await markMailMessageRead(auth.scopeKey, id);
    const counts = await getMailCounts(auth.scopeKey);
    return { ok: true, counts };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not mark email as read." };
  }
}

export async function deleteMailMessageAction(
  scope: MailScope,
  id: string,
): Promise<{ ok: true; counts: MailCounts } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, true);
    await deleteMailMessage(auth.scopeKey, id);
    const counts = await getMailCounts(auth.scopeKey);
    return { ok: true, counts };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not delete email." };
  }
}

export async function checkDomainDnsAction(
  scope: MailScope,
  domain: string,
  provider?: MailProviderId,
): Promise<DomainDnsCheckResult> {
  try {
    await authorizeMailScope(scope, false);
    return await checkDomainDns(domain, provider);
  } catch (error) {
    return {
      ok: false,
      domain,
      spfOk: false,
      dmarcOk: false,
      mxOk: false,
      mxHosts: [],
      records: [],
      checkedAt: new Date().toISOString(),
      error: error instanceof Error ? error.message : "Could not check DNS records.",
    };
  }
}
