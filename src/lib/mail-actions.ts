// Client-safe JSON RPC proxies routed through POST /api/rpc (application/json).
// Avoids text/plain Next.js Server Action requests blocked by reverse-proxy WAFs.
import type * as ServerMod from "./mail-actions.server";
import { callRpc } from "./rpc-client";

export function getMailConfigAction(...args: Parameters<typeof ServerMod.getMailConfigAction>): ReturnType<typeof ServerMod.getMailConfigAction> {
  return callRpc("mail", "getMailConfigAction", args) as ReturnType<typeof ServerMod.getMailConfigAction>;
}

export function saveMailIdentityAction(...args: Parameters<typeof ServerMod.saveMailIdentityAction>): ReturnType<typeof ServerMod.saveMailIdentityAction> {
  return callRpc("mail", "saveMailIdentityAction", args) as ReturnType<typeof ServerMod.saveMailIdentityAction>;
}

export function saveAndVerifySmtpAction(...args: Parameters<typeof ServerMod.saveAndVerifySmtpAction>): ReturnType<typeof ServerMod.saveAndVerifySmtpAction> {
  return callRpc("mail", "saveAndVerifySmtpAction", args) as ReturnType<typeof ServerMod.saveAndVerifySmtpAction>;
}

export function quickConnectGmailAction(...args: Parameters<typeof ServerMod.quickConnectGmailAction>): ReturnType<typeof ServerMod.quickConnectGmailAction> {
  return callRpc("mail", "quickConnectGmailAction", args) as ReturnType<typeof ServerMod.quickConnectGmailAction>;
}

export function disconnectSmtpAction(...args: Parameters<typeof ServerMod.disconnectSmtpAction>): ReturnType<typeof ServerMod.disconnectSmtpAction> {
  return callRpc("mail", "disconnectSmtpAction", args) as ReturnType<typeof ServerMod.disconnectSmtpAction>;
}

export function testImapConnectionAction(...args: Parameters<typeof ServerMod.testImapConnectionAction>): ReturnType<typeof ServerMod.testImapConnectionAction> {
  return callRpc("mail", "testImapConnectionAction", args) as ReturnType<typeof ServerMod.testImapConnectionAction>;
}

export function sendTestEmailAction(...args: Parameters<typeof ServerMod.sendTestEmailAction>): ReturnType<typeof ServerMod.sendTestEmailAction> {
  return callRpc("mail", "sendTestEmailAction", args) as ReturnType<typeof ServerMod.sendTestEmailAction>;
}

export function listMailMessagesAction(...args: Parameters<typeof ServerMod.listMailMessagesAction>): ReturnType<typeof ServerMod.listMailMessagesAction> {
  return callRpc("mail", "listMailMessagesAction", args) as ReturnType<typeof ServerMod.listMailMessagesAction>;
}

export function composeAndSendEmailAction(...args: Parameters<typeof ServerMod.composeAndSendEmailAction>): ReturnType<typeof ServerMod.composeAndSendEmailAction> {
  return callRpc("mail", "composeAndSendEmailAction", args) as ReturnType<typeof ServerMod.composeAndSendEmailAction>;
}

export function syncInboxAction(...args: Parameters<typeof ServerMod.syncInboxAction>): ReturnType<typeof ServerMod.syncInboxAction> {
  return callRpc("mail", "syncInboxAction", args) as ReturnType<typeof ServerMod.syncInboxAction>;
}

export function markMailReadAction(...args: Parameters<typeof ServerMod.markMailReadAction>): ReturnType<typeof ServerMod.markMailReadAction> {
  return callRpc("mail", "markMailReadAction", args) as ReturnType<typeof ServerMod.markMailReadAction>;
}

export function deleteMailMessageAction(...args: Parameters<typeof ServerMod.deleteMailMessageAction>): ReturnType<typeof ServerMod.deleteMailMessageAction> {
  return callRpc("mail", "deleteMailMessageAction", args) as ReturnType<typeof ServerMod.deleteMailMessageAction>;
}

export function checkDomainDnsAction(...args: Parameters<typeof ServerMod.checkDomainDnsAction>): ReturnType<typeof ServerMod.checkDomainDnsAction> {
  return callRpc("mail", "checkDomainDnsAction", args) as ReturnType<typeof ServerMod.checkDomainDnsAction>;
}
