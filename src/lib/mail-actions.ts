"use server";

import { appendAudit, readStore, updateStore } from "./store";
import { getSession } from "./session";
import { can } from "./permissions";
import { hasPlatformPermission, resolvePlatformConfig } from "./suite";
import { getPublicMailConfig, readMailConfig, writeMailConfig } from "./mail-store";
import { buildTestEmail, checkDomainDns, sendMailForScope, verifySmtpConnection } from "./mailer";
import {
  detectSmtpProvider,
  emailDomainOf,
  isPublicMailboxDomain,
  isValidEmail,
  type DomainDnsCheckResult,
  type MailDeliveryMode,
  type MailEncryption,
  type MailProviderId,
  type MailScope,
  type PublicMailConfig,
} from "./mail-types";

async function authorizeMailScope(scope: MailScope, requireWrite = false) {
  const session = await getSession();
  if (!session) throw new Error("Sign in required.");
  const snapshot = await readStore();
  const user = snapshot.users.find((row) => row.id === session.id);
  if (!user || user.blocked) throw new Error("Account is unavailable.");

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

  // Institution scope
  const isAllowed = can(session.role, "org.manage") || session.role === "institution_admin";
  if (!isAllowed) {
    throw new Error("Institution email settings are reserved for institution administrators and HR.");
  }
  return {
    session,
    user,
    snapshot,
    scopeKey: snapshot.tenant.id,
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
    const config = await getPublicMailConfig(auth.scopeKey, scope, auth.defaults);
    return {
      ok: true,
      config,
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
    replyToEmail: string;
    noreplyEmail?: string;
    receiveEmail?: string;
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
    const replyToEmail = input.replyToEmail.trim().toLowerCase();
    const noreplyEmail = (input.noreplyEmail ?? "").trim().toLowerCase();
    const receiveEmail = (input.receiveEmail ?? "").trim().toLowerCase() || replyToEmail;

    if (senderName.length < 2) {
      return { ok: false, error: "Enter the sender name recipients will see." };
    }
    if (!replyToEmail || !isValidEmail(replyToEmail)) {
      return { ok: false, error: "Enter a valid Reply-To / receiving email address." };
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
    let deliveryMode: MailDeliveryMode = scope === "platform" ? "platform" : input.deliveryMode === "own" ? "own" : "shared";
    if (scope === "institution" && fromIsPublic) {
      deliveryMode = "own";
    }
    if ((scope === "platform" || deliveryMode === "own") && !fromEmail) {
      return { ok: false, error: "Add the Sent-from email address (for example a Gmail address or your domain address)." };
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
        draft.platformConfig = { ...resolvePlatformConfig(draft.platformConfig), supportEmail: receiveEmail };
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
    activateOwnMode?: boolean;
  },
): Promise<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const current = await readMailConfig(auth.scopeKey, scope, auth.defaults);

    const host = input.host.trim();
    const port = Number(input.port) || 587;
    const encryption: MailEncryption = input.encryption === "ssl" || input.encryption === "none" ? input.encryption : "tls";
    const username = input.username.trim();
    const password = input.password && input.password.length > 0 ? input.password : current.smtpPassword;
    const provider: MailProviderId = input.provider || detectSmtpProvider(host);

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
    const nextFrom = current.fromEmail.trim() || (isValidEmail(username) ? username.toLowerCase() : "");
    const nextReply = current.replyToEmail.trim() || nextFrom || auth.defaults.contactEmail;
    const nextDeliveryMode: MailDeliveryMode =
      scope === "platform" ? "platform" : input.activateOwnMode !== false ? "own" : current.deliveryMode;

    await writeMailConfig({
      ...current,
      deliveryMode: nextDeliveryMode,
      fromEmail: nextFrom,
      replyToEmail: nextReply,
      receiveEmail: current.receiveEmail.trim() || nextReply,
      provider,
      smtpHost: host,
      smtpPort: port,
      smtpEncryption: encryption,
      smtpUsername: username,
      smtpPassword: password,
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

export async function disconnectSmtpAction(
  scope: MailScope,
): Promise<{ ok: true; config: PublicMailConfig } | { ok: false; error: string }> {
  try {
    const auth = await authorizeMailScope(scope, true);
    const current = await readMailConfig(auth.scopeKey, scope, auth.defaults);

    await writeMailConfig({
      ...current,
      deliveryMode: scope === "platform" ? "platform" : "shared",
      smtpHost: "",
      smtpPort: 587,
      smtpEncryption: "tls",
      smtpUsername: "",
      smtpPassword: "",
      verifiedAt: undefined,
      lastError: undefined,
      updatedBy: auth.session.displayName,
    });

    await updateStore((draft) => {
      appendAudit(draft, {
        actor: auth.session.displayName,
        action: scope === "platform" ? "PLATFORM_SMTP_DISCONNECTED" : "INSTITUTION_SMTP_DISCONNECTED",
        entity: "mail_config",
        after: scope === "platform" ? "Platform relay cleared" : "Reverted to shared platform relay",
      });
    });

    const config = await getPublicMailConfig(auth.scopeKey, scope, auth.defaults);
    return { ok: true, config };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not disconnect SMTP server." };
  }
}

export async function sendTestEmailAction(
  scope: MailScope,
  toEmail: string,
): Promise<
  | { ok: true; messageId: string; effectiveFrom: string; effectiveMode: MailDeliveryMode; to: string }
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

    return {
      ok: true,
      messageId: sent.messageId,
      effectiveFrom: sent.effectiveFrom,
      effectiveMode: sent.effectiveMode,
      to: recipient,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not send test email." };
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
