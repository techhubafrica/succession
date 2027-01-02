import { randomBytes } from "crypto";
import { z } from "zod";
import { isDatabaseConfigured } from "./db";
import { resolveAutoPlanningPeriod } from "./fiscal-year";
import { readUserMfaContextFromPg, updateUserMfaInPg } from "./pg-store";
import { appendAudit, readStore, resetStore, updateStore } from "./store";
import { archiveToTrashBin } from "./trash-store";
import { clearSession, getSession, setSession } from "./session";
import { hashPassword, verifyPassword } from "./password";
import { inferSexFromName } from "./gender-avatar";
import { autoLinkPersonalAccountsOnImport, superiorUserIdsForUnit, syncOrgRelationships } from "./org-sync";
import { compareEmployeeAgainstDirectory } from "./sheets";
import { readPaymentConfig } from "./payment-store";
import { resolvePlanForTenant } from "./payment-types";
import { can, canAssignRole } from "./permissions";
import { validateImageDataUrl } from "./media";
import { canonicalAppOrigin } from "./seo";
import { checkRateLimit } from "./rate-limit";
import { getPack } from "./packs";
import { sectorBySlug } from "./sectors";
import {
  buildSteps,
  currentStep,
  normalizeApprovalSteps,
  requestStatusAfter,
  resolveWorkflowRulesForPerson,
  suggestCoverage,
  validateLeave,
} from "./leave-engine";
import { gradeFromScore, nextStage, weightedScore } from "./performance-engine";
import { assessSuccessor } from "./succession-engine";
import { generateAutopilotDrafts } from "./ai-engine";
import type { AssignedTask, CompetencyLevel, DevelopmentPlan, EmployeeExitRecord, Person, TaskCategory, TaskPriority, TaskStatus } from "./types";
import { portalCodeFor, validatePortalLoginBinding } from "./portal";
import { managedUnitIds, matchesInviteAudience, messageRecipients, peopleInScope, type MessageAudience } from "./scope";
import { formatAccountExpiry, hatsFor, isAccountExpired, redactForPlatform, resolvePlatformConfig, sanitizeSnapshotForClient } from "./suite";
import { getPublicMailConfig, institutionMailScopeKey } from "./mail-store";
import { buildInviteEmail, buildPasswordResetEmail, sendBatchMailForScope, sendMailForScope } from "./mailer";
import { isValidEmail } from "./mail-types";
import {
  consumePasswordReset,
  createPasswordResetToken,
  findValidPasswordReset,
} from "./password-reset-store";
import { qrToSvgDataUrl } from "./qr";
import {
  buildOtpAuthUri,
  formatTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  normalizeOtpInput,
  verifyTotpCode,
} from "./totp";
import type { DirectMessage, MessageAttachment, PersonSex, Role, SessionUser, Snapshot, User, WorkflowRule } from "./types";

const MAX_ATTEMPT_BUCKETS = 4000;
const attempts = new Map<string, { count: number; until?: number; updatedAt?: number }>();

function setAttempt(key: string, entry: { count: number; until?: number }) {
  const now = Date.now();
  if (attempts.size >= MAX_ATTEMPT_BUCKETS) {
    for (const [k, v] of attempts.entries()) {
      if ((v.until && v.until <= now) || (v.updatedAt && now - v.updatedAt > 60 * 60_000)) {
        attempts.delete(k);
      }
      if (attempts.size < MAX_ATTEMPT_BUCKETS * 0.75) break;
    }
    if (attempts.size >= MAX_ATTEMPT_BUCKETS) {
      const firstKey = attempts.keys().next().value;
      if (firstKey) attempts.delete(firstKey);
    }
  }
  attempts.set(key, { ...entry, updatedAt: now });
}

function sanitizeLoginOrigin(raw: unknown): string | undefined {
  const value = String(raw ?? "").trim();
  if (value === "/admin" || value === "/login") return value;
  if (/^\/portal\/[a-zA-Z0-9_-]+$/.test(value)) return value;
  return undefined;
}

function sessionUser(user: User, loginOrigin?: string): SessionUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    personId: user.personId,
    ...(user.linkedOrgId && !user.platformRole ? { orgId: user.linkedOrgId } : {}),
    sv: user.sessionVersion ?? 0,
    ...(loginOrigin ? { loginOrigin } : {}),
  };
}

function accountClosed(snapshot: Snapshot, user: { id: string; personId?: string; sv?: number }) {
  const account = snapshot.users.find((row) => row.id === user.id);
  const linked = account?.personId ? snapshot.people.find((row) => row.id === account.personId) : undefined;
  const revoked = typeof account?.sessionVersion === "number" && (user.sv ?? 0) < account.sessionVersion;
  return Boolean(!account || account.blocked || isAccountExpired(account) || linked?.status === "separated" || revoked);
}

function isOrgSuspendedForUser(snapshot: Snapshot, account?: User): boolean {
  if (!account || account.platformRole || account.role === "super_admin") return false;
  const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const targetOrgId = account.linkedOrgId === "ten-meridian" ? "org-meridian" : account.linkedOrgId;
  const org =
    (targetOrgId ? (snapshot.platformOrgs ?? []).find((o) => o.id === targetOrgId) : undefined) ??
    (snapshot.platformOrgs ?? []).find((o) => o.id === primaryOrgId || o.id === snapshot.tenant.id);
  return org?.status === "suspended";
}

async function actor() {
  const session = await getSession();
  if (!session) throw new Error("Sign in required.");
  const snapshot = await readStore();
  const account = snapshot.users.find((row) => row.id === session.id);
  if (accountClosed(snapshot, session)) {
    await clearSession();
    if (isAccountExpired(account)) {
      throw new Error(
        `This testing account expired on ${formatAccountExpiry(account?.expiresAt)} and has been automatically disabled.`,
      );
    }
    throw new Error("This account has been removed or closed. Please sign in again.");
  }
  if (account?.joinApprovalStatus === "pending") {
    throw new Error("Your account is awaiting approval from your organisation administrator.");
  }
  if (account?.joinApprovalStatus === "rejected") {
    await clearSession();
    throw new Error("Your request to join this organisation was declined by the organisation administrator.");
  }
  if (isOrgSuspendedForUser(snapshot, account)) {
    await clearSession();
    throw new Error("This organisation's workspace has been suspended. Contact platform support.");
  }
  // Always synchronize session role & personId from authoritative live DB record
  return {
    ...session,
    role: account!.role,
    personId: account!.personId,
    displayName: account!.displayName,
  };
}

function person(snapshot: Snapshot, id?: string) {
  return snapshot.people.find((p) => p.id === id);
}

function notice(snapshot: Snapshot, userId: string, title: string, body: string, href?: string) {
  snapshot.notices.unshift({ id: `nt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, userId, title, body, at: new Date().toISOString(), read: false, href });
}

export async function loginAction(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const snapshot = await readStore();
  const cfg = resolvePlatformConfig(snapshot.platformConfig);
  const maxAttempts = Math.max(3, cfg.maxFailedLoginAttempts || 5);
  const lockMinutes = Math.max(1, cfg.lockoutMinutes || 10);
  const user = snapshot.users.find(
    (u) => u.username.toLowerCase() === username || u.email.toLowerCase() === username,
  );
  const door = String(formData.get("door") ?? "workspace");

  // Enforce lockout from both persistent DB record and in-memory attempt tracker
  const gate = attempts.get(username);
  const dbUntil = user?.lockedUntil ? new Date(user.lockedUntil).getTime() : 0;
  const memUntil = gate?.until ?? 0;
  const activeLockUntil = Math.max(dbUntil, memUntil);
  if (activeLockUntil > Date.now()) {
    const minsLeft = Math.max(1, Math.ceil((activeLockUntil - Date.now()) / 60_000));
    return {
      ok: false,
      error: `Too many wrong password attempts. Please wait ${minsLeft} minute${minsLeft === 1 ? "" : "s"} before trying again, or reset your password.`,
    };
  }
  // If a previous lockout has expired, reset the attempt counter cleanly
  if (activeLockUntil > 0 && activeLockUntil <= Date.now()) {
    attempts.delete(username);
  }

  if (!user || !verifyPassword(password, user.passwordHash)) {
    const priorDbAttempts = dbUntil && dbUntil <= Date.now() ? 0 : user?.failedAttempts ?? 0;
    const priorMemAttempts = memUntil && memUntil <= Date.now() ? 0 : gate?.count ?? 0;
    const count = Math.max(priorDbAttempts, priorMemAttempts) + 1;
    const lockedNow = count >= maxAttempts;
    const lockUntilMs = lockedNow ? Date.now() + lockMinutes * 60_000 : undefined;
    setAttempt(username, { count, until: lockUntilMs });
    if (user) {
      await updateStore((draft) => {
        const target = draft.users.find((row) => row.id === user.id);
        if (target) {
          target.failedAttempts = count;
          target.lockedUntil = lockUntilMs ? new Date(lockUntilMs).toISOString() : undefined;
        }
        draft.sessions = draft.sessions ?? [];
        draft.sessions.unshift({
          id: `ses-${Date.now()}`,
          userId: user.id,
          at: new Date().toISOString(),
          result: lockedNow ? "locked" : "failed",
          note: lockedNow ? `Locked for ${lockMinutes} minutes after ${count} wrong passwords.` : "Password refused.",
        });
        draft.sessions = draft.sessions.slice(0, 40);
      });
    }
    if (lockedNow) {
      return {
        ok: false,
        error: `You entered a wrong password ${maxAttempts} times. Your sign-in is locked for ${lockMinutes} minutes before you can try again.`,
      };
    }
    const remaining = Math.max(1, maxAttempts - count);
    const baseMsg = door === "platform" ? "Invalid administrator email or password." : "Incorrect email/username or password.";
    return {
      ok: false,
      error: `${baseMsg} ${remaining} attempt${remaining === 1 ? "" : "s"} left.`,
    };
  }
  const linked = snapshot.people.find((row) => row.id === user.personId);
  if (isAccountExpired(user)) {
    const expiryLabel = formatAccountExpiry(user.expiresAt);
    await updateStore((draft) => {
      const target = draft.users.find((row) => row.id === user.id);
      if (target) {
        target.blocked = true;
        target.blockedReason = `Testing account expired on ${expiryLabel}`;
      }
      draft.sessions = draft.sessions ?? [];
      draft.sessions.unshift({
        id: `ses-${Date.now()}`,
        userId: user.id,
        at: new Date().toISOString(),
        result: "locked",
        note: `Sign-in refused: testing account expired on ${expiryLabel}.`,
      });
      draft.sessions = draft.sessions.slice(0, 40);
    });
    return {
      ok: false,
      error: `This testing account expired on ${expiryLabel} and has been automatically disabled. Contact your administrator to extend access or upgrade.`,
    };
  }
  if (user.joinApprovalStatus === "rejected") {
    return {
      ok: false,
      error: user.joinRejectionReason
        ? `Your request to join this organisation was declined: ${user.joinRejectionReason}`
        : "Your request to join this organisation was not approved by the organisation administrator.",
    };
  }
  if (user.blocked || linked?.status === "separated") {
    return {
      ok: false,
      error: "Your access has been removed from this institution. Contact your organisation administrator if you believe this is a mistake.",
    };
  }
  if (isOrgSuspendedForUser(snapshot, user)) {
    return { ok: false, error: "This organisation's workspace is currently suspended. Contact platform support." };
  }
  const isPlatformStaff = Boolean(user.platformRole);
  // Strictly isolate Platform Admin sign-in (/admin, /login/platform) from Organisation workspace accounts
  if (door === "platform" && !isPlatformStaff) {
    await updateStore((draft) => {
      draft.sessions = draft.sessions ?? [];
      draft.sessions.unshift({
        id: `ses-${Date.now()}`,
        userId: user.id,
        at: new Date().toISOString(),
        result: "failed",
        note: "Sign-in refused: organisation account attempted login via Platform Admin portal.",
      });
      draft.sessions = draft.sessions.slice(0, 40);
    });
    return {
      ok: false,
      error: "Access denied. Organisations cannot sign in through the Platform Admin login. Please use your organisation workspace sign-in page.",
    };
  }
  if (door !== "platform" && isPlatformStaff) {
    return {
      ok: false,
      error: "Platform administrator accounts must sign in through the Platform Admin portal.",
    };
  }

  // Enforce strict unique portal link isolation: a user cannot sign into their dashboard via another user's or company's unique link
  const rawLoginOrigin = sanitizeLoginOrigin(formData.get("loginOrigin"));
  const portalCodeFromOrigin = rawLoginOrigin?.startsWith("/portal/") ? rawLoginOrigin.slice("/portal/".length) : "";
  const effectivePortalCode = String(formData.get("portalCode") ?? "").trim() || portalCodeFromOrigin;
  if (effectivePortalCode) {
    const binding = validatePortalLoginBinding(snapshot, effectivePortalCode, user);
    if (!binding.ok) {
      await updateStore((draft) => {
        draft.sessions = draft.sessions ?? [];
        draft.sessions.unshift({
          id: `ses-${Date.now()}`,
          userId: user.id,
          at: new Date().toISOString(),
          result: "failed",
          note: `Sign-in refused: attempted login via non-matching portal link (/portal/${effectivePortalCode}).`,
        });
        draft.sessions = draft.sessions.slice(0, 40);
      });
      return { ok: false, error: binding.error };
    }
  }
  const otp = normalizeOtpInput(String(formData.get("otp") ?? ""));
  let usedBackupCode: string | undefined;
  const mfaActive = Boolean(user.mfaEnabled && user.mfaSecret);
  if (mfaActive) {
    if (!otp) {
      return { ok: false, mfa: true, mfaPrompt: true };
    }
    const validTotp = verifyTotpCode(user.mfaSecret!, otp);
    const backupMatch = !validTotp ? (user.mfaBackupCodes ?? []).find((code) => code === otp) : undefined;
    if (!validTotp && !backupMatch) {
      const priorMfaAttempts = dbUntil && dbUntil <= Date.now() ? 0 : user.failedAttempts ?? 0;
      const mfaCount = priorMfaAttempts + 1;
      const lockedNow = mfaCount >= maxAttempts;
      const lockUntilMs = lockedNow ? Date.now() + lockMinutes * 60_000 : undefined;
      setAttempt(username, { count: mfaCount, until: lockUntilMs });
      await updateStore((draft) => {
        const target = draft.users.find((row) => row.id === user.id);
        if (target) {
          target.failedAttempts = mfaCount;
          target.lockedUntil = lockUntilMs ? new Date(lockUntilMs).toISOString() : undefined;
        }
        draft.sessions = draft.sessions ?? [];
        draft.sessions.unshift({
          id: `ses-${Date.now()}`,
          userId: user.id,
          at: new Date().toISOString(),
          result: lockedNow ? "locked" : "failed",
          note: lockedNow ? `Locked for ${lockMinutes} minutes after ${mfaCount} refused authenticator codes.` : "Authenticator code refused.",
        });
        draft.sessions = draft.sessions.slice(0, 40);
      });
      if (lockedNow) {
        return {
          ok: false,
          mfa: false,
          error: `Too many invalid verification codes. Your sign-in is locked for ${lockMinutes} minutes.`,
        };
      }
      return { ok: false, mfa: true, error: "Invalid or expired verification code. Check your authenticator app and try again." };
    }
    usedBackupCode = backupMatch;
  }
  attempts.delete(username);
  attempts.delete(user.email.toLowerCase());
  attempts.delete(user.username.toLowerCase());
  await updateStore((draft) => {
    const target = draft.users.find((row) => row.id === user.id);
    if (target) {
      target.failedAttempts = 0;
      target.lockedUntil = undefined;
      if (usedBackupCode && target.mfaBackupCodes) {
        target.mfaBackupCodes = target.mfaBackupCodes.filter((code) => code !== usedBackupCode);
      }
    }
    draft.sessions = draft.sessions ?? [];
    draft.sessions.unshift({ id: `ses-${Date.now()}`, userId: user.id, at: new Date().toISOString(), result: "success", note: user.platformRole ? "Platform console. Employee records were not opened." : "Organisation workspace." });
    draft.sessions = draft.sessions.slice(0, 40);
  });
  const loginOrigin =
    effectivePortalCode
      ? rawLoginOrigin
      : isPlatformStaff
        ? "/admin"
        : "/login";
  await setSession(sessionUser(user, loginOrigin), cfg.sessionMinutes);
  const redirectTo = isPlatformStaff ? "/app/platform/welcome" : "/app/welcome";
  return { ok: true, role: user.role, redirectTo };
}

export async function logoutAction() {
  const session = await getSession();
  const surface = session?.role === "super_admin" ? "platform" : "workspace";
  const redirectTo =
    sanitizeLoginOrigin(session?.loginOrigin) ??
    (session?.role === "super_admin" ? "/admin" : "/login");
  if (session?.id) {
    await updateStore((draft) => {
      const u = draft.users.find((row) => row.id === session.id);
      if (u) u.sessionVersion = (u.sessionVersion ?? 0) + 1;
    }).catch(() => undefined);
  }
  await clearSession(surface);
  return { redirectTo };
}

export async function requestPasswordResetAction(input: {
  email: string;
  origin?: string;
  returnTo?: string;
}): Promise<{ ok: true; email: string } | { ok: false; notFound?: boolean; error: string }> {
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  const rl = checkRateLimit(`reset-req:${email}`, { limit: 5, windowMs: 15 * 60_000 });
  if (!rl.allowed) {
    return { ok: false, error: `Too many reset requests. Try again in ${rl.retryAfterSec}s.` };
  }
  const snapshot = await readStore();
  let user = snapshot.users.find(
    (u) => u.email.toLowerCase() === email || u.username.toLowerCase() === email,
  );
  // Also allow looking up by the institution's setup/contact email directly
  if (!user) {
    const matchedOrg = (snapshot.platformOrgs ?? []).find(
      (org) => org.contact && org.contact.trim().toLowerCase() === email,
    );
    if (matchedOrg) {
      const primaryOrgAnchor = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
      user = snapshot.users.find(
        (u) =>
          !u.platformRole &&
          u.role === "institution_admin" &&
          (u.linkedOrgId === matchedOrg.id || (matchedOrg.id === primaryOrgAnchor && !u.linkedOrgId)),
      );
    }
  }
  if (!user) {
    // Uniform anti-enumeration response so attackers cannot discover valid emails
    return { ok: true, email };
  }
  const linked = snapshot.people.find((row) => row.id === user.personId);
  if (user.blocked || isAccountExpired(user) || linked?.status === "separated") {
    return { ok: true, email };
  }

  const returnTo =
    sanitizeLoginOrigin(input.returnTo) ?? (user.platformRole ? "/admin" : "/login");
  const { rawToken } = await createPasswordResetToken({
    userId: user.id,
    email: user.email,
    returnTo,
    ttlMinutes: 30,
  });

  // Always derive reset URL from server-controlled origin (never untrusted client input)
  const baseOrigin = canonicalAppOrigin();
  const resetUrl = `${baseOrigin}/reset-password/${rawToken}`;

  const isPlatformStaff = Boolean(user.platformRole);
  const primaryOrgId = snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
  const userOrgId = !isPlatformStaff ? (user.linkedOrgId || primaryOrgId) : "";
  const userOrg = !isPlatformStaff
    ? (snapshot.platformOrgs ?? []).find((o) => o.id === userOrgId)
    : undefined;
  const orgName = isPlatformStaff
    ? "Workforce Development & Continuity"
    : userOrg?.name || snapshot.tenant.brand.brandName || snapshot.tenant.name;
  const emailBody = buildPasswordResetEmail({
    orgName,
    recipientName: user.displayName,
    resetUrl,
    ttlMinutes: 30,
  });

  // Resolve the institution's setup email (used when registering/configuring the organisation)
  const setupEmailRaw = !isPlatformStaff
    ? (userOrg?.contact || (userOrgId === primaryOrgId ? snapshot.tenant.settings?.contactEmail : "") || "").trim().toLowerCase()
    : "";
  const institutionSetupEmail = isValidEmail(setupEmailRaw) ? setupEmailRaw : "";

  const pCfg = resolvePlatformConfig(snapshot.platformConfig);
  const platformDefaults = { senderName: "Workforce Development & Continuity", contactEmail: pCfg.supportEmail };
  const instDefaults = {
    senderName: orgName,
    contactEmail: institutionSetupEmail || snapshot.tenant.settings?.contactEmail || "",
  };

  // Deliver to the institution's setup email (and user email if different)
  const recipients: string[] = [];
  if (isPlatformStaff) {
    recipients.push(user.email);
  } else {
    if (institutionSetupEmail) recipients.push(institutionSetupEmail);
    if (isValidEmail(user.email) && !recipients.includes(user.email.toLowerCase())) {
      recipients.push(user.email.toLowerCase());
    }
  }
  if (!recipients.length) recipients.push(user.email);

  let sentResult: { ok: boolean; error?: string } = { ok: false, error: "Email delivery is not configured yet." };
  if (isPlatformStaff) {
    sentResult = await sendMailForScope({
      scopeKey: "platform",
      scope: "platform",
      to: recipients[0],
      subject: emailBody.subject,
      html: emailBody.html,
      text: emailBody.text,
      sentBy: "Password Reset",
      defaults: platformDefaults,
    });
  } else {
    const instScopeKey = institutionMailScopeKey(userOrgId || snapshot.tenant.id);
    const instCfg = await getPublicMailConfig(instScopeKey, "institution", instDefaults);
    const useInstitutionSmtp = instCfg.ready;
    const scopeKey = useInstitutionSmtp ? instScopeKey : "platform";
    const scope = useInstitutionSmtp ? ("institution" as const) : ("platform" as const);
    const defaults = useInstitutionSmtp ? instDefaults : platformDefaults;

    for (const recipient of recipients) {
      const attempt = await sendMailForScope({
        scopeKey,
        scope,
        to: recipient,
        subject: emailBody.subject,
        html: emailBody.html,
        text: emailBody.text,
        sentBy: "Password Reset",
        defaults,
      });
      if (attempt.ok) {
        sentResult = attempt;
      } else if (!sentResult.ok) {
        sentResult = attempt;
      }
    }
  }

  if (!sentResult.ok) {
    return {
      ok: false,
      error: `We found your account, but could not send the reset email: ${sentResult.error || "Outgoing email (SMTP/Gmail) is not configured yet. Ask your administrator to connect Email & SMTP in Settings."}`,
    };
  }

  await updateStore((draft) => {
    appendAudit(draft, {
      actor: user.displayName,
      action: "PASSWORD_RESET_REQUESTED",
      entity: user.id,
      after: `Reset link emailed to ${recipients.join(", ")}`,
    });
  });

  return { ok: true, email: recipients[0] };
}

export async function verifyResetTokenAction(token: string): Promise<
  | { ok: true; email: string; returnTo: string }
  | { ok: false; error: string }
> {
  const res = await findValidPasswordReset(token);
  if (!res.valid) return { ok: false, error: res.reason };
  return { ok: true, email: res.record.email, returnTo: res.record.returnTo };
}

export async function completePasswordResetAction(input: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: true; returnTo: string } | { ok: false; error: string }> {
  const checked = await findValidPasswordReset(input.token);
  if (!checked.valid) {
    return { ok: false, error: checked.reason };
  }

  const snapshot = await readStore();
  const cfg = resolvePlatformConfig(snapshot.platformConfig);
  const minLen = Math.max(6, cfg.passwordMinLength || 8);
  const nextPass = String(input.newPassword ?? "");
  const confirmPass = String(input.confirmPassword ?? "");

  if (nextPass.length < minLen) {
    return { ok: false, error: `Your new password must be at least ${minLen} characters long.` };
  }
  if (nextPass !== confirmPass) {
    return { ok: false, error: "Passwords do not match. Please enter the same password in both fields." };
  }

  let updatedEmail = "";
  let updatedUsername = "";
  await updateStore((draft) => {
    const target = draft.users.find((u) => u.id === checked.record.userId);
    if (!target) throw new Error("Account could not be found.");
    const linked = draft.people.find((p) => p.id === target.personId);
    if (target.blocked || isAccountExpired(target) || linked?.status === "separated") {
      throw new Error("This account has been suspended, expired, or closed.");
    }
    target.passwordHash = hashPassword(nextPass);
    target.sessionVersion = (target.sessionVersion ?? 0) + 1;
    target.failedAttempts = 0;
    target.lockedUntil = undefined;
    updatedEmail = target.email.toLowerCase();
    updatedUsername = target.username.toLowerCase();
    draft.sessions = draft.sessions ?? [];
    draft.sessions.unshift({
      id: `ses-${Date.now()}`,
      userId: target.id,
      at: new Date().toISOString(),
      result: "success",
      note: "Password reset via email link.",
    });
    draft.sessions = draft.sessions.slice(0, 40);
    appendAudit(draft, {
      actor: target.displayName,
      action: "PASSWORD_RESET_COMPLETED",
      entity: target.id,
      after: `Password reset for ${target.email}`,
    });
  });

  if (updatedEmail) attempts.delete(updatedEmail);
  if (updatedUsername) attempts.delete(updatedUsername);
  await consumePasswordReset(input.token, checked.record.userId);

  return { ok: true, returnTo: checked.record.returnTo };
}

export async function resetDemoAction() {
  const session = await actor();
  if (process.env.NODE_ENV === "production") {
    return { ok: false, error: "Demo reset is disabled in production." };
  }
  if (!can(session.role, "tenant.manage") && session.role !== "institution_admin") {
    return { ok: false, error: "Only an administrator can reset the demo." };
  }
  const snapshot = await resetStore();
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

const leaveSchema = z.object({
  typeKey: z.string().min(1),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  halfDay: z.boolean(),
  reason: z.string().min(3).max(500),
  handoff: z.string().max(500).optional(),
  relieverId: z.string().optional(),
  attachmentName: z.string().max(120).optional(),
});

export async function submitLeaveAction(input: z.infer<typeof leaveSchema>) {
  const session = await actor();
  if (!can(session.role, "leave.request") || !session.personId) return { ok: false, error: "You cannot request leave from this role." };
  const parsed = leaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the dates and the reason." };
  const asOf = new Date().toISOString().slice(0, 10);
  let createdId = "";
  const snapshot = await updateStore((draft) => {
    const self = person(draft, session.personId);
    const type = draft.leaveTypes.find((t) => t.key === parsed.data.typeKey);
    if (!self || !type) throw new Error("Leave type is not available.");
    const check = validateLeave({
      snapshot: draft,
      person: self,
      type,
      start: parsed.data.start,
      end: parsed.data.end,
      halfDay: parsed.data.halfDay,
      relieverId: parsed.data.relieverId,
      attachmentName: parsed.data.attachmentName,
      asOf,
    });
    if (!check.ok) throw new Error(check.errors[0]);
    const pack = getPack(draft.tenant.packSlug);
    const resolvedWorkflow = resolveWorkflowRulesForPerson(draft, pack, self);
    const steps = buildSteps({ ...pack, workflow: resolvedWorkflow.rules }, self, draft.people, type.key, check.days, draft.units);
    createdId = `lv-${Date.now()}`;
    const prompt = pack.handoff[type.key] ?? pack.handoff.default;
    const autoApproved = steps.length === 0;
    draft.requests.unshift({
      id: createdId,
      personId: self.id,
      typeKey: type.key,
      start: parsed.data.start,
      end: parsed.data.end,
      days: check.days,
      halfDay: parsed.data.halfDay,
      reason: parsed.data.reason,
      handoff: { [type.key]: parsed.data.handoff || prompt },
      relieverId: parsed.data.relieverId,
      attachmentName: parsed.data.attachmentName,
      status: autoApproved ? "approved" : "in_review",
      balancePosted: autoApproved,
      steps,
      submittedAt: new Date().toISOString(),
      pauseKpi: type.protected || pack.protectedLeaveKeys.includes(type.key),
    });
    if (autoApproved) {
      const year = Number(parsed.data.start.slice(0, 4));
      let bal = draft.balances.find((b) => b.personId === self.id && b.typeKey === type.key && b.year === year);
      if (!bal) {
        bal = { personId: self.id, typeKey: type.key, year, opening: type.entitlement, carried: 0, used: 0, encashed: 0 };
        draft.balances.push(bal);
      }
      bal.used = Math.round((bal.used + check.days) * 100) / 100;
    }
    const cover = suggestCoverage(draft, self, parsed.data.start, parsed.data.end)[0];
    if (cover) {
      draft.ai.unshift({
        id: `ai-${Date.now()}`,
        kind: "coverage",
        title: `Cover for ${self.firstName} ${self.lastName}`,
        summary: `${cover.name} is the strongest cover at ${cover.confidence}% confidence.`,
        reasoning: cover.reasons,
        confidence: cover.confidence,
        sources: ["Roster", "Skills", "Credentials", "Approved leave"],
        status: "pending",
        relatedId: createdId,
        suggestion: { relieverId: cover.personId },
        createdAt: new Date().toISOString(),
      });
    }
    const holder = steps[0]?.assigneeId;
    const holderUser = draft.users.find((u) => u.personId === holder);
    if (holderUser) notice(draft, holderUser.id, "Leave is with you", `${self.firstName} requested ${type.name.toLowerCase()} leave.`, "/app/leave");
    notice(draft, session.id, "Leave submitted", "You can follow every step from the tracker.", "/app/leave");
    appendAudit(draft, { actor: session.displayName, action: "LEAVE_SUBMITTED", entity: `leave:${createdId}`, after: `${type.name} ${parsed.data.start}` });
  }).catch((error: Error) => ({ error: error.message }) as const);

  if ("error" in snapshot && snapshot.error) return { ok: false, error: snapshot.error };
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot as Snapshot, session) };
}

export async function decideLeaveAction(requestId: string, decision: "approved" | "declined", comment: string) {
  const session = await actor();
  if (session.role === "institution_admin") {
    return { ok: false, error: "Institution Administrators monitor operations and do not approve leave requests. HR is the final approver." };
  }
  if (!can(session.role, "leave.approve")) return { ok: false, error: "You cannot decide leave." };
  if (decision === "declined" && comment.trim().length < 3) return { ok: false, error: "A decline needs a reason the person can act on." };
  try {
    const snapshot = await updateStore((draft) => {
      const request = draft.requests.find((r) => r.id === requestId);
      if (!request) throw new Error("Request not found.");
      const step = currentStep(request);
      if (!step) throw new Error("This request has already finished its route.");
      const me = person(draft, session.personId);
      const allowed =
        step.assigneeId === session.personId ||
        (session.role === "hr" && (step.role === "hr" || step.role === "regional_hr" || step.role === "executive"));
      if (!allowed) throw new Error("This step is not yours.");
      step.decision = decision;
      step.decidedAt = new Date().toISOString();
      step.comment = comment;
      if (decision === "declined") request.status = "declined";
      else request.status = requestStatusAfter(request.steps, request.start, request.end, new Date().toISOString().slice(0, 10));
      if (!request.balancePosted && (request.status === "approved" || request.status === "in_progress" || request.status === "completed")) {
        const year = Number(request.start.slice(0, 4));
        let balance = draft.balances.find((b) => b.personId === request.personId && b.typeKey === request.typeKey && b.year === year);
        if (!balance) {
          balance = { personId: request.personId, typeKey: request.typeKey, year, opening: 0, carried: 0, used: 0, encashed: 0 };
          draft.balances.push(balance);
        }
        balance.used = Math.round((balance.used + request.days) * 100) / 100;
        request.balancePosted = true;
      }
      const owner = draft.users.find((u) => u.personId === request.personId);
      if (owner) notice(draft, owner.id, decision === "approved" ? "Leave moved forward" : "Leave was declined", comment || "Open the tracker for the reason.", "/app/leave");
      const nxt = currentStep(request);
      const nextUser = draft.users.find((u) => u.personId === nxt?.assigneeId);
      if (nextUser) notice(draft, nextUser.id, "Leave reached your step", "A request is waiting in your queue.", "/app/leave");
      appendAudit(draft, { actor: me ? `${me.firstName} ${me.lastName}` : session.displayName, action: decision === "approved" ? "LEAVE_APPROVED" : "LEAVE_DECLINED", entity: `leave:${request.id}`, after: request.status });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not decide." };
  }
}

export async function nudgeLeaveAction(requestId: string) {
  const session = await actor();
  try {
    const snapshot = await updateStore((draft) => {
      const request = draft.requests.find((r) => r.id === requestId);
      if (!request || request.personId !== session.personId) throw new Error("You can nudge only your own request.");
      const step = currentStep(request);
      if (!step) throw new Error("Nobody is holding this request.");
      step.nudgedAt = new Date().toISOString();
      const holder = draft.users.find((u) => u.personId === step.assigneeId);
      if (holder) notice(draft, holder.id, "A gentle nudge", `${session.displayName} asked for a look at their leave.`, "/app/leave");
      appendAudit(draft, { actor: session.displayName, action: "LEAVE_NUDGED", entity: `leave:${request.id}` });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not nudge." };
  }
}

export async function confirmReturnAction(requestId: string) {
  const session = await actor();
  try {
    const snapshot = await updateStore((draft) => {
      const request = draft.requests.find((r) => r.id === requestId);
      if (!request) throw new Error("Request not found.");
      const manager = request.personId === session.personId || person(draft, request.personId)?.supervisorId === session.personId;
      if (!manager && !can(session.role, "leave.admin")) throw new Error("Only the person or their manager can confirm the return.");
      request.returnConfirmedAt = new Date().toISOString();
      request.status = "completed";
      draft.checkins.unshift({
        id: `c-${Date.now()}`,
        personId: request.personId,
        managerId: person(draft, request.personId)?.supervisorId ?? request.personId,
        date: new Date().toISOString().slice(0, 10),
        kind: "return",
        notes: "Welcome back. What you missed is on the team board. Protected-leave clock, if any, has resumed.",
      });
      appendAudit(draft, { actor: session.displayName, action: "LEAVE_RETURN_CONFIRMED", entity: `leave:${request.id}` });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not confirm." };
  }
}

export async function updateKpiAction(kpiId: string, actual: number) {
  const session = await actor();
  if (!can(session.role, "kpi.edit") && !can(session.role, "kpi.view")) return { ok: false, error: "You cannot update this KPI." };
  try {
    const snapshot = await updateStore((draft) => {
      const kpi = draft.kpis.find((k) => k.id === kpiId);
      if (!kpi) throw new Error("KPI not found.");
      const self = kpi.personId === session.personId;
      const manages = person(draft, kpi.personId)?.supervisorId === session.personId;
      if (!self && !manages && !can(session.role, "kpi.edit")) throw new Error("Outside your scope.");
      kpi.actual = actual;
      appendAudit(draft, { actor: session.displayName, action: "KPI_ACTUAL_UPDATED", entity: `kpi:${kpi.id}`, after: String(actual) });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not update." };
  }
}

export async function advanceAppraisalAction(appraisalId: string, score: number | null, comments: string) {
  const session = await actor();
  if (session.role === "institution_admin") {
    return { ok: false, error: "Institution Administrators monitor appraisals and do not approve them. HR is the final approver." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      const appraisal = draft.appraisals.find((a) => a.id === appraisalId);
      if (!appraisal) throw new Error("Appraisal not found.");
      const subject = person(draft, appraisal.personId);
      if (appraisal.stage === "self") {
        if (session.personId !== appraisal.personId) throw new Error("Self review belongs to the associate.");
        appraisal.selfScore = score ?? appraisal.selfScore;
        appraisal.selfComments = comments;
      } else if (appraisal.stage === "supervisor") {
        if (subject?.supervisorId !== session.personId && !can(session.role, "appraisal.review")) throw new Error("Supervisor stage.");
        appraisal.managerScore = score ?? appraisal.managerScore;
        appraisal.managerComments = comments;
      } else if (appraisal.stage === "reviewer") {
        if (subject?.reviewerId !== session.personId && !can(session.role, "appraisal.review")) throw new Error("Reviewer stage.");
        appraisal.reviewerScore = score ?? appraisal.reviewerScore;
        appraisal.reviewerComments = comments;
      } else if (appraisal.stage === "hr" || appraisal.stage === "executive") {
        if (!can(session.role, "appraisal.hr") && !can(session.role, "appraisal.finalize")) throw new Error("Only HR can perform final appraisal approval.");
        appraisal.hrComments = comments;
      } else throw new Error("This appraisal is already final.");
      const upcoming = nextStage(appraisal.stage);
      if (!upcoming) throw new Error("Nothing further to do.");
      appraisal.stage = upcoming;
      if (upcoming === "finalized") {
        const kpis = draft.kpis.filter((k) => k.personId === appraisal.personId);
        const fromKpis = kpis.length ? weightedScore(kpis) : appraisal.reviewerScore ?? appraisal.managerScore ?? appraisal.selfScore ?? 0;
        appraisal.finalScore = Math.round((((appraisal.reviewerScore ?? appraisal.managerScore ?? fromKpis) + fromKpis) / 2) * 100) / 100;
        appraisal.grade = gradeFromScore(appraisal.finalScore);
        appraisal.employeeAcceptance = "pending";
        const empUser = draft.users.find((u) => u.personId === appraisal.personId && !u.blocked);
        if (empUser) {
          notice(
            draft,
            empUser.id,
            "Appraisal Ready for Your Acceptance",
            `Your ${appraisal.cycle} appraisal has been finalized (${appraisal.grade} · ${appraisal.finalScore}). Please review and accept it.`,
            "/app/performance",
          );
        }
      }
      appendAudit(draft, { actor: session.displayName, action: "APPRAISAL_ADVANCED", entity: `appraisal:${appraisal.id}`, after: appraisal.stage });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not advance." };
  }
}

export async function respondToAppraisalAction(input: {
  appraisalId: string;
  decision: "accepted" | "review_requested";
  note?: string;
}) {
  const session = await actor();
  try {
    const snapshot = await updateStore((draft) => {
      const appraisal = draft.appraisals.find((a) => a.id === input.appraisalId);
      if (!appraisal) throw new Error("Appraisal not found.");
      if (appraisal.personId !== session.personId) {
        throw new Error("Only the appraised employee can accept or request a review on their appraisal.");
      }
      const decision = input.decision === "review_requested" ? "review_requested" : "accepted";
      const note = String(input.note ?? "").trim().slice(0, 1000);
      const nowIso = new Date().toISOString();
      appraisal.employeeAcceptance = decision;
      appraisal.employeeAcceptedAt = nowIso;
      appraisal.employeeAcceptanceNote = note || undefined;

      const subject = draft.people.find((p) => p.id === appraisal.personId);
      const notifyIds = new Set<string>();
      if (subject?.supervisorId) {
        const supUser = draft.users.find((u) => u.personId === subject.supervisorId && !u.blocked);
        if (supUser) notifyIds.add(supUser.id);
      }
      for (const u of draft.users) {
        if (!u.platformRole && !u.blocked && (u.role === "hr" || u.role === "institution_admin")) {
          notifyIds.add(u.id);
        }
      }
      notifyIds.delete(session.id);
      for (const uid of notifyIds) {
        notice(
          draft,
          uid,
          decision === "accepted" ? "Appraisal Accepted by Employee" : "Appraisal Review Requested",
          `${session.displayName} ${decision === "accepted" ? "accepted" : "requested a review on"} their ${appraisal.cycle} appraisal${note ? `: ${note}` : "."}`,
          "/app/performance",
        );
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: decision === "accepted" ? "APPRAISAL_EMPLOYEE_ACCEPTED" : "APPRAISAL_REVIEW_REQUESTED",
        entity: `appraisal:${appraisal.id}`,
        after: note ? `${decision} — ${note}` : decision,
      });
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

function canRunAutopilot(snapshot: Snapshot, session: SessionUser): boolean {
  if (
    can(session.role, "ai.review") ||
    session.role === "institution_admin" ||
    session.role === "hr" ||
    session.role === "super_admin"
  ) {
    return true;
  }
  const hats = hatsFor(snapshot, session.id);
  return hats.some((h) =>
    ["org_admin", "hr_director", "hr_manager", "hr_officer", "executive"].includes(h),
  );
}

export async function runAutopilotScanAction() {
  const session = await actor();
  let createdCount = 0;
  try {
    const precheck = await readStore();
    if (!canRunAutopilot(precheck, session)) {
      return { ok: false as const, error: "AutoPilot scans are available for HR and administrators." };
    }
    const snapshot = await updateStore((draft) => {
      const fresh = generateAutopilotDrafts(draft, session);
      createdCount = fresh.length;
      if (fresh.length > 0) {
        draft.ai.unshift(...fresh);
        appendAudit(draft, {
          actor: session.displayName,
          action: "AUTOPILOT_SCAN_COMPLETED",
          entity: "ai:inbox",
          after: `${fresh.length} new draft${fresh.length === 1 ? "" : "s"} generated for human review`,
        });
      }
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session), createdCount };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Could not run AutoPilot scan." };
  }
}

export async function decideAiAction(id: string, status: "approved" | "rejected") {
  const session = await actor();
  if (session.role === "institution_admin") {
    return { ok: false, error: "Institution Administrators monitor operations and do not approve AutoPilot drafts. HR approves drafts." };
  }
  try {
    const precheck = await readStore();
    if (!canRunAutopilot(precheck, session)) return { ok: false, error: "AI suggestions wait for HR approval." };
    const snapshot = await updateStore((draft) => {
      const item = draft.ai.find((entry) => entry.id === id);
      if (!item || item.status !== "pending") throw new Error("That suggestion is no longer waiting.");
      if (item.kind === "coverage" && status === "approved" && item.relatedId && item.suggestion?.relieverId) {
        const request = draft.requests.find((r) => r.id === item.relatedId);
        if (request && ["declined", "cancelled", "completed"].includes(request.status)) throw new Error("The leave is no longer open.");
        if (request) {
          request.relieverId = item.suggestion.relieverId;
          const relieverUser = draft.users.find((u) => u.personId === item.suggestion?.relieverId);
          if (relieverUser) {
            notice(draft, relieverUser.id, "Leave cover assigned", `You were assigned as reliever on ${request.start}–${request.end} (${request.typeKey}).`, "/app/leave");
          }
        }
      }
      if (item.kind === "successor" && status === "approved" && item.relatedId && item.suggestion?.personId) {
        const role = draft.roles.find((r) => r.id === item.relatedId);
        if (role && !role.successors.some((s) => s.personId === item.suggestion?.personId)) {
          role.successors.push({ personId: item.suggestion.personId, readiness: "ready_3_5", note: "Added from an approved AutoPilot suggestion." });
        }
      }
      if (item.kind === "review_draft" && status === "approved" && item.suggestion?.personId) {
        const targetUser = draft.users.find((u) => u.personId === item.suggestion?.personId);
        if (targetUser) {
          if (item.suggestion.kind === "compliance") {
            notice(
              draft,
              targetUser.id,
              `Credential renewal reminder · ${item.suggestion.credential ?? "Compliance"}`,
              `${session.displayName} approved a compliance reminder: ${item.summary}`,
              "/app/people",
            );
          } else {
            notice(
              draft,
              targetUser.id,
              item.suggestion.kind === "coaching" ? "Performance check-in scheduled" : "Performance recognition note",
              `${session.displayName} shared an approved review note: ${item.summary}`,
              "/app/performance",
            );
          }
        }
      }
      item.status = status;
      appendAudit(draft, {
        actor: session.displayName,
        action: status === "approved" ? "AI_APPROVED" : "AI_REJECTED",
        entity: `ai:${item.id}`,
        after: item.summary,
      });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not decide." };
  }
}

const brandSchema = z.object({
  brandName: z.string().max(80).optional(),
  primary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  sidebarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  radius: z.string().max(12).optional(),
  fontDisplay: z.string().max(60).optional(),
  fontBody: z.string().max(60).optional(),
  density: z.enum(["compact", "comfortable", "spacious"]).optional(),
  defaultMode: z.enum(["light", "dark"]).optional(),
  welcome: z.string().max(240).optional(),
  logoDataUrl: z.string().max(3_500_000).optional(),
  coverDataUrl: z.string().max(3_500_000).optional(),
});

function validBrandImage(value: string | undefined, label: string) {
  if (!value) return null;
  if (value.startsWith("/brand/")) return null;
  const check = validateImageDataUrl(value, label, 1_800_000);
  return check.ok ? null : check.error;
}

export async function saveBrandAction(input: z.infer<typeof brandSchema>) {
  const session = await actor();
  if (!can(session.role, "brand.edit")) return { ok: false, error: "Brand studio is for the institution admin." };
  const parsed = brandSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the colours and fields. Use valid hex colours and PNG/JPEG/WebP images." };
  const logoErr = validBrandImage(parsed.data.logoDataUrl, "Logo");
  if (logoErr) return { ok: false, error: logoErr };
  const coverErr = validBrandImage(parsed.data.coverDataUrl, "Cover image");
  if (coverErr) return { ok: false, error: coverErr };
  const snapshot = await updateStore((draft) => {
    const cleanName = parsed.data.brandName?.trim();
    if (cleanName) {
      draft.tenant.name = cleanName;
      const rootUnit = draft.units.find((u) => !u.parentId && u.kind === "organisation");
      if (rootUnit) rootUnit.name = cleanName;
    }
    if (parsed.data.welcome !== undefined) draft.tenant.welcome = parsed.data.welcome.trim();
    draft.tenant.brand = {
      ...draft.tenant.brand,
      brandName: cleanName || draft.tenant.brand.brandName || draft.tenant.name,
      primary: parsed.data.primary ?? draft.tenant.brand.primary,
      secondary: parsed.data.secondary ?? draft.tenant.brand.secondary,
      accent: parsed.data.accent ?? draft.tenant.brand.accent,
      sidebarColor: parsed.data.sidebarColor ?? draft.tenant.brand.sidebarColor,
      radius: parsed.data.radius ?? draft.tenant.brand.radius,
      fontDisplay: parsed.data.fontDisplay ?? draft.tenant.brand.fontDisplay,
      fontBody: parsed.data.fontBody ?? draft.tenant.brand.fontBody,
      density: parsed.data.density ?? draft.tenant.brand.density,
      defaultMode: parsed.data.defaultMode ?? draft.tenant.brand.defaultMode,
      welcome: parsed.data.welcome !== undefined ? parsed.data.welcome.trim() : draft.tenant.brand.welcome,
      logoDataUrl: parsed.data.logoDataUrl !== undefined ? (parsed.data.logoDataUrl || undefined) : draft.tenant.brand.logoDataUrl,
      coverDataUrl: parsed.data.coverDataUrl !== undefined ? (parsed.data.coverDataUrl || undefined) : draft.tenant.brand.coverDataUrl,
    };
    const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
    const platOrg = draft.platformOrgs?.find(
      (org) => org.id === session.orgId || org.id === primaryOrgId || org.id === draft.tenant.id,
    );
    if (platOrg) {
      if (cleanName) platOrg.name = cleanName;
      if (parsed.data.logoDataUrl !== undefined) platOrg.logoUrl = parsed.data.logoDataUrl || undefined;
      if (parsed.data.coverDataUrl !== undefined) platOrg.coverUrl = parsed.data.coverDataUrl || undefined;
    }
    appendAudit(draft, { actor: session.displayName, action: "BRAND_PUBLISHED", entity: "tenant", after: draft.tenant.name });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function saveTermsAction(terms: Record<string, string>) {
  const session = await actor();
  if (!can(session.role, "brand.edit")) return { ok: false, error: "Only an admin can rename the workspace." };
  const snapshot = await updateStore((draft) => {
    draft.tenant.terms = terms;
    appendAudit(draft, { actor: session.displayName, action: "TERMS_UPDATED", entity: "tenant" });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function savePrefsAction(prefs: { mode?: "light" | "dark"; locale?: "en" | "fr" | "es" | "pt" | "de" | "ar" | "sw" | "ha" | "yo" | "zh"; density?: "compact" | "comfortable" | "spacious" }) {
  const session = await actor();
  const snapshot = await updateStore((draft) => {
    draft.prefs[session.id] = { ...draft.prefs[session.id], ...prefs };
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

const STAFF_ROLES: Role[] = ["employee", "supervisor", "branch_manager", "regional_director", "hr"];

function unitTreeIds(snapshot: Snapshot, rootId: string) {
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const unit of snapshot.units) {
      if (unit.parentId && ids.has(unit.parentId) && !ids.has(unit.id)) {
        ids.add(unit.id);
        grew = true;
      }
    }
  }
  return ids;
}

export async function assignHeadAction(unitId: string, personId: string) {
  const session = await actor();
  if (!can(session.role, "org.manage")) return { ok: false, error: "You cannot change who leads a unit." };
  try {
    const snapshot = await updateStore((draft) => {
      const managed = managedUnitIds(draft, session);
      const unit = draft.units.find((item) => item.id === unitId && !item.archived);
      if (!unit) throw new Error("That part of the organisation was not found.");
      if (managed && !managed.has(unit.id)) throw new Error("That unit is outside your authorized scope.");
      const next = personId ? draft.people.find((item) => item.id === personId && item.status !== "separated") : undefined;
      if (personId && !next) throw new Error("Choose an active person who is in the institution.");
      if (next && !peopleInScope(draft, session).some((p) => p.id === next.id)) {
        throw new Error("Choose a lead inside your authorized scope.");
      }
      const before = draft.people.find((item) => item.id === unit.headId);
      unit.headId = next?.id;
      const tree = unitTreeIds(draft, unit.id);
      const note = next ? `${next.firstName} ${next.lastName} now leads ${unit.name}.` : `${unit.name} has no lead assigned.`;
      for (const personRow of draft.people.filter((item) => tree.has(item.unitId))) {
        const account = draft.users.find((item) => item.personId === personRow.id);
        if (account) notice(draft, account.id, `${unit.kind} lead updated`, note, "/app/org");
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: "UNIT_HEAD_CHANGED",
        entity: `unit:${unit.id}`,
        before: before ? `${before.firstName} ${before.lastName}` : "vacant",
        after: next ? `${next.firstName} ${next.lastName}` : "vacant",
      });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function createInvitesAction(input: {
  emails: string[];
  role: Role;
  unitId?: string;
  supervisorId?: string;
  title?: string;
  origin?: string;
  sendEmails?: boolean;
}) {
  const session = await actor();
  if (!can(session.role, "invites.manage") && !can(session.role, "people.edit")) return { ok: false, error: "You cannot invite people from this role." };
  if (!STAFF_ROLES.includes(input.role)) return { ok: false, error: "Choose a staff role that exists in this institution." };
  if (!canAssignRole(session.role, input.role)) {
    return { ok: false, error: `Your role cannot invite users with the "${input.role.replaceAll("_", " ")}" role.` };
  }
  const emails = [...new Set(input.emails.map((email) => email.trim().toLowerCase()).filter((email) => isValidEmail(email)))];
  if (!emails.length) return { ok: false, error: "Add at least one valid work email." };

  const preparedRows: { email: string; token: string; role: Role; title?: string }[] = [];
  const snapshot = await updateStore((draft) => {
    const managed = managedUnitIds(draft, session);
    const inviterPerson = session.personId ? draft.people.find((p) => p.id === session.personId) : undefined;
    let resolvedUnitId = input.unitId || inviterPerson?.unitId || draft.units.find((u) => !u.archived)?.id;
    if (managed && resolvedUnitId && !managed.has(resolvedUnitId)) {
      resolvedUnitId = inviterPerson?.unitId ?? [...managed][0];
    }
    const targetUnit = resolvedUnitId ? draft.units.find((u) => u.id === resolvedUnitId && !u.archived) : undefined;
    const resolvedSupervisorId = input.supervisorId || targetUnit?.headId || inviterPerson?.id;

    draft.invites ??= [];
    const now = new Date().toISOString();
    for (const email of emails) {
      if (draft.users.some((user) => user.email.toLowerCase() === email && !user.blocked)) continue;
      const pending = draft.invites.find((invite) => invite.email === email && invite.status === "pending");
      if (pending) {
        pending.role = input.role;
        pending.unitId = resolvedUnitId;
        pending.supervisorId = resolvedSupervisorId;
        pending.title = input.title?.trim() || pending.title;
        pending.sentAt = now;
        preparedRows.push({ email, token: pending.token, role: pending.role, title: pending.title });
        continue;
      }
      const token = randomBytes(9).toString("hex");
      const title = input.title?.trim() || "Team member";
      draft.invites.unshift({
        id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        token,
        email,
        role: input.role,
        unitId: resolvedUnitId,
        supervisorId: resolvedSupervisorId,
        title,
        status: "pending",
        createdAt: now,
        sentAt: now,
      });
      preparedRows.push({ email, token, role: input.role, title });
    }
    appendAudit(draft, { actor: session.displayName, action: "INVITES_CREATED", entity: "people", after: emails.join(", ") });
  });

  // High-speed SMTP dispatch when requested & mail server is ready
  let emailed = 0;
  let failed = 0;
  let sentEmails: string[] = [];
  let failedEmails: string[] = [];
  let failures: { email: string; reason: string }[] = [];
  let fromEmail = "";
  let durationMs = 0;
  let mailReady = false;
  const origin = canonicalAppOrigin();
  if (input.sendEmails !== false && preparedRows.length > 0) {
    try {
      const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name;
      const defaults = { senderName: orgName, contactEmail: snapshot.tenant.settings?.contactEmail || "" };
      const instScopeKey = institutionMailScopeKey(snapshot.tenant.id);
      const mailCfg = await getPublicMailConfig(instScopeKey, "institution", defaults);
      mailReady = mailCfg.ready;
      fromEmail = mailCfg.effectiveFrom;
      if (mailCfg.ready) {
        const pack = getPack(snapshot.tenant.packSlug);
        const batch = await sendBatchMailForScope({
          scopeKey: instScopeKey,
          scope: "institution",
          sentBy: session.displayName,
          defaults,
          items: preparedRows.map((row) => {
            const matchedPerson = snapshot.people.find((p) => p.email.toLowerCase() === row.email.toLowerCase());
            const content = buildInviteEmail({
              orgName,
              inviteUrl: `${origin}/join/${row.token}`,
              roleLabel: pack.roleTitles[row.role] ?? row.role,
              title: row.title || matchedPerson?.title,
              personName: matchedPerson ? `${matchedPerson.firstName} ${matchedPerson.lastName}`.trim() : undefined,
            });
            return { to: row.email, subject: content.subject, html: content.html, text: content.text };
          }),
        });
        emailed = batch.sent;
        failed = batch.failed;
        sentEmails = batch.sentEmails;
        failedEmails = batch.failedEmails;
        failures = batch.failures;
        fromEmail = batch.fromEmail || fromEmail;
        durationMs = batch.durationMs;
      }
    } catch {
      // Non-blocking: invite links are already created and saved.
    }
  }

  return {
    ok: true,
    snapshot: sanitizeSnapshotForClient(snapshot, session),
    total: preparedRows.length,
    prepared: preparedRows.length,
    emailed,
    failed,
    sentEmails,
    failedEmails,
    failures,
    fromEmail,
    durationMs,
    mailReady,
  };
}

export async function sendSinglePersonInviteAction(input: { personId: string; origin: string }) {
  const session = await actor();
  if (!can(session.role, "invites.manage") && !can(session.role, "people.edit")) {
    return { ok: false, error: "You cannot send invitations from this role." };
  }
  const personId = String(input.personId ?? "").trim();
  if (!personId) return { ok: false, error: "Select an employee to invite." };

  try {
    let targetEmail = "";
    let targetToken = "";
    let targetRole: Role = "employee";
    let targetTitle = "";
    let targetName = "";
    let targetInviteId = "";

    const snapshot = await updateStore((draft) => {
      const scoped = peopleInScope(draft, session).filter((p) => p.status !== "separated");
      const target = scoped.find((p) => p.id === personId);
      if (!target) throw new Error("Employee is not active in your scope.");
      const email = target.email.trim().toLowerCase();
      if (!isValidEmail(email)) throw new Error(`"${target.email}" is not a valid email address.`);
      const existingUser = draft.users.find((u) => !u.blocked && (u.personId === target.id || u.email.toLowerCase() === email));
      if (existingUser) throw new Error(`${target.firstName} ${target.lastName} already has an active account.`);

      draft.invites ??= [];
      const now = new Date().toISOString();
      const role: Role = STAFF_ROLES.includes(target.role) ? target.role : "employee";
      const existingPending = draft.invites.find((inv) => inv.email.toLowerCase() === email && inv.status === "pending");
      if (existingPending) {
        existingPending.role = role;
        existingPending.unitId = target.unitId;
        existingPending.supervisorId = target.supervisorId;
        existingPending.title = target.title;
        targetInviteId = existingPending.id;
        targetToken = existingPending.token;
      } else {
        targetInviteId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        targetToken = randomBytes(9).toString("hex");
        draft.invites.unshift({
          id: targetInviteId,
          token: targetToken,
          email,
          role,
          unitId: target.unitId,
          supervisorId: target.supervisorId,
          title: target.title,
          status: "pending",
          createdAt: now,
        });
      }
      targetEmail = email;
      targetRole = role;
      targetTitle = target.title;
      targetName = `${target.firstName} ${target.lastName}`.trim();
    });

    const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name;
    const defaults = { senderName: orgName, contactEmail: snapshot.tenant.settings?.contactEmail || "" };
    const instScopeKey = institutionMailScopeKey(snapshot.tenant.id);
    const mailCfg = await getPublicMailConfig(instScopeKey, "institution", defaults);
    if (!mailCfg.ready) {
      return {
        ok: true,
        snapshot: sanitizeSnapshotForClient(snapshot, session),
        total: 1,
        emailed: 0,
        failed: 0,
        sentEmails: [] as string[],
        failedEmails: [] as string[],
        failures: [] as { email: string; reason: string }[],
        fromEmail: mailCfg.effectiveFrom,
        durationMs: 0,
        mailReady: false,
      };
    }

    const pack = getPack(snapshot.tenant.packSlug);
    const safeOrigin = canonicalAppOrigin();
    const content = buildInviteEmail({
      orgName,
      inviteUrl: `${safeOrigin}/join/${targetToken}`,
      roleLabel: pack.roleTitles[targetRole] ?? targetRole,
      title: targetTitle,
      personName: targetName,
    });
    const batch = await sendBatchMailForScope({
      scopeKey: instScopeKey,
      scope: "institution",
      sentBy: session.displayName,
      defaults,
      items: [{ to: targetEmail, subject: content.subject, html: content.html, text: content.text }],
    });

    const finalSnap =
      batch.sent > 0
        ? await updateStore((draft) => {
            const inv = (draft.invites ?? []).find((i) => i.id === targetInviteId && i.status === "pending");
            if (inv) inv.sentAt = new Date().toISOString();
            appendAudit(draft, {
              actor: session.displayName,
              action: "INVITE_SINGLE_EMAILED",
              entity: `person:${personId}`,
              after: `Sent to ${targetEmail} from ${batch.fromEmail} in ${batch.durationMs}ms`,
            });
          })
        : snapshot;

    return {
      ok: true,
      snapshot: sanitizeSnapshotForClient(finalSnap, session),
      total: 1,
      emailed: batch.sent,
      failed: batch.failed,
      sentEmails: batch.sentEmails,
      failedEmails: batch.failedEmails,
      failures: batch.failures,
      fromEmail: batch.fromEmail || mailCfg.effectiveFrom,
      durationMs: batch.durationMs,
      mailReady: true,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function resendPendingInvitesAction(input: { inviteIds?: string[]; sendAll?: boolean; origin?: string }) {
  const session = await actor();
  if (!can(session.role, "invites.manage") && !can(session.role, "people.edit")) {
    return { ok: false, error: "You cannot send invitations from this role." };
  }
  const origin = canonicalAppOrigin();

  const snapshot = await readStore();
  const managed = managedUnitIds(snapshot, session);

  // STRICT target guard: if sendAll is NOT explicitly true, NEVER fall back to sending everyone!
  const explicitIds = Array.isArray(input.inviteIds) ? input.inviteIds.map((id) => String(id).trim()).filter(Boolean) : [];
  if (!input.sendAll && explicitIds.length === 0) {
    return { ok: false, error: "No specific invitation was selected to resend." };
  }
  const idFilter = input.sendAll ? null : new Set(explicitIds);

  const pending = (snapshot.invites ?? []).filter((inv) => {
    if (inv.status !== "pending") return false;
    if (idFilter && !idFilter.has(inv.id)) return false;
    if (managed && inv.unitId && !managed.has(inv.unitId)) return false;
    return isValidEmail(inv.email);
  });

  if (!pending.length) {
    return { ok: false, error: "No pending invitations matched your selection." };
  }

  const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name;
  const defaults = { senderName: orgName, contactEmail: snapshot.tenant.settings?.contactEmail || "" };
  const instScopeKey = institutionMailScopeKey(snapshot.tenant.id);
  const mailCfg = await getPublicMailConfig(instScopeKey, "institution", defaults);
  if (!mailCfg.ready) {
    return {
      ok: false,
      error: "Connect your Institution Email (SMTP / Quick Gmail) under Settings → Email & SMTP first so invitation emails can be dispatched directly.",
    };
  }

  const pack = getPack(snapshot.tenant.packSlug);
  const batch = await sendBatchMailForScope({
    scopeKey: instScopeKey,
    scope: "institution",
    sentBy: session.displayName,
    defaults,
    items: pending.map((inv) => {
      const matchedPerson = snapshot.people.find((p) => p.email.toLowerCase() === inv.email.toLowerCase());
      const content = buildInviteEmail({
        orgName,
        inviteUrl: `${origin}/join/${inv.token}`,
        roleLabel: pack.roleTitles[inv.role] ?? inv.role,
        title: inv.title || matchedPerson?.title,
        personName: matchedPerson ? `${matchedPerson.firstName} ${matchedPerson.lastName}`.trim() : undefined,
      });
      return { to: inv.email, subject: content.subject, html: content.html, text: content.text };
    }),
  });

  const sentEmailSet = new Set(batch.sentEmails.map((e) => e.toLowerCase()));
  const targetIdSet = new Set(pending.map((p) => p.id));
  const updated =
    batch.sent > 0
      ? await updateStore((draft) => {
          const now = new Date().toISOString();
          for (const inv of draft.invites ?? []) {
            if (targetIdSet.has(inv.id) && inv.status === "pending" && sentEmailSet.has(inv.email.toLowerCase())) {
              inv.sentAt = now;
            }
          }
          appendAudit(draft, {
            actor: session.displayName,
            action: pending.length === 1 ? "INVITE_SINGLE_RESENT" : "INVITES_BATCH_EMAILED",
            entity: "people",
            after: `${batch.sent}/${pending.length} sent from ${batch.fromEmail}, ${batch.failed} failed in ${batch.durationMs}ms`,
          });
        })
      : snapshot;

  return {
    ok: true,
    snapshot: sanitizeSnapshotForClient(updated, session),
    total: pending.length,
    emailed: batch.sent,
    failed: batch.failed,
    sentEmails: batch.sentEmails,
    failedEmails: batch.failedEmails,
    failures: batch.failures,
    fromEmail: batch.fromEmail || mailCfg.effectiveFrom,
    durationMs: batch.durationMs,
  };
}

export async function markInvitesSentAction(ids: string[]) {
  const session = await actor();
  if (!can(session.role, "invites.manage") && !can(session.role, "people.edit")) return { ok: false, error: "You cannot send invitations from this role." };
  const snapshot = await updateStore((draft) => {
    const now = new Date().toISOString();
    for (const invite of draft.invites ?? []) {
      if (ids.includes(invite.id) && invite.status === "pending") invite.sentAt = now;
    }
    appendAudit(draft, { actor: session.displayName, action: "INVITES_SENT", entity: "people", after: `${ids.length} links` });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

const joinSchema = z.object({
  token: z.string().min(6),
  firstName: z.string().min(1).max(60),
  lastName: z.string().min(1).max(60),
  sex: z.enum(["male", "female"]).optional(),
  role: z.enum(["employee", "supervisor", "branch_manager", "regional_director", "hr"]).optional(),
  title: z.string().trim().max(80).optional(),
  username: z.string().min(3).max(40),
  password: z.string().min(8).max(80),
  unitId: z.string().min(1),
  supervisorId: z.string().optional(),
});

export async function acceptInviteAction(input: z.infer<typeof joinSchema>) {
  const parsed = joinSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Fill every required field. The password needs 8 characters." };
  const { hashPassword } = await import("./password");
  try {
    const snapshot = await updateStore((draft) => {
      const invite = (draft.invites ?? []).find((item) => item.token === parsed.data.token);
      if (!invite || invite.status !== "pending") throw new Error("This invitation is no longer open.");
      const username = parsed.data.username.trim().toLowerCase();
      if (draft.users.some((user) => user.username === username)) throw new Error("That username is already in use.");
      if (draft.users.some((user) => user.email.toLowerCase() === invite.email)) throw new Error("This email already has an account.");
      if (draft.people.some((row) => row.email.toLowerCase() === invite.email && row.status === "separated")) {
        throw new Error("This person has been removed from the institution.");
      }
      const unit = draft.units.find((item) => item.id === parsed.data.unitId && !item.archived);
      if (!unit) throw new Error("Choose a branch or department that belongs to this institution.");
      const explicitSupervisor = parsed.data.supervisorId
        ? draft.people.find((item) => item.id === parsed.data.supervisorId && item.status !== "separated")
        : undefined;
      if (parsed.data.supervisorId && !explicitSupervisor) throw new Error("Choose a supervisor from this institution.");

      const inviteEmailLower = invite.email.toLowerCase();
      const firstName = parsed.data.firstName.trim();
      const lastName = parsed.data.lastName.trim();
      const inviteFullName = `${firstName} ${lastName}`.trim();
      const effectiveRole: Role =
        parsed.data.role ??
        (invite.role === "institution_admin" || invite.role === "super_admin" ? invite.role : invite.role || "employee");
      const effectiveTitle = parsed.data.title?.trim() || invite.title || (effectiveRole === "employee" ? "Employee" : effectiveRole.replaceAll("_", " "));

      // Reuse an already-imported Person record if one exists with the same email (prevents duplicate employees!)
      let existingPerson = draft.people.find(
        (p) => p.status !== "separated" && p.email.trim().toLowerCase() === inviteEmailLower,
      );
      const fallbackSupId =
        explicitSupervisor?.id ??
        (invite.supervisorId && draft.people.some((p) => p.id === invite.supervisorId && p.status !== "separated")
          ? invite.supervisorId
          : undefined) ??
        (unit.headId && draft.people.some((p) => p.id === unit.headId && p.status !== "separated")
          ? unit.headId
          : undefined);

      let personId: string;
      const resolvedSex = parsed.data.sex ?? existingPerson?.sex ?? inferSexFromName(inviteFullName);
      if (existingPerson) {
        personId = existingPerson.id;
        existingPerson.firstName = firstName;
        existingPerson.lastName = lastName;
        if (resolvedSex) existingPerson.sex = resolvedSex;
        existingPerson.unitId = unit.id;
        existingPerson.role = effectiveRole;
        if (parsed.data.title?.trim()) {
          existingPerson.title = parsed.data.title.trim();
        } else if (effectiveTitle && (!existingPerson.title || existingPerson.title === "Team Member")) {
          existingPerson.title = effectiveTitle;
        }
        if (fallbackSupId && fallbackSupId !== existingPerson.id) {
          existingPerson.supervisorId = fallbackSupId;
          existingPerson.reviewerId = fallbackSupId;
        }
      } else {
        personId = `p-${Date.now()}`;
        existingPerson = {
          id: personId,
          staffId: `ST-${Date.now().toString().slice(-6)}`,
          firstName,
          lastName,
          ...(resolvedSex ? { sex: resolvedSex } : {}),
          email: invite.email,
          title: effectiveTitle,
          unitId: unit.id,
          role: effectiveRole,
          supervisorId: fallbackSupId,
          reviewerId: fallbackSupId,
          hiredOn: new Date().toISOString().slice(0, 10),
          status: "active",
          potential: 2,
          skills: [],
          credentials: [],
          history: [{ title: effectiveTitle, unit: unit.name, from: new Date().toISOString().slice(0, 10) }],
        };
        draft.people.push(existingPerson);
      }

      const userId = `user-${personId}`;
      const tenantOrgName = draft.tenant.brand?.brandName || draft.tenant.name;
      const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
      draft.users.push({
        id: userId,
        username,
        email: invite.email,
        passwordHash: hashPassword(parsed.data.password),
        role: effectiveRole,
        personId,
        linkedOrgId: primaryOrgId,
        displayName: inviteFullName,
        ...(resolvedSex ? { sex: resolvedSex } : {}),
        failedAttempts: 0,
        portalCode: portalCodeFor(username, { orgName: tenantOrgName, displayName: inviteFullName }),
      });

      // Migrate any direct messages that were sent to this imported employee before they activated their login!
      const preActivationId = `person:${personId}`;
      for (const msg of draft.messages ?? []) {
        if (msg.toUserId === preActivationId) msg.toUserId = userId;
        if (msg.fromUserId === preActivationId) msg.fromUserId = userId;
      }

      invite.status = "registered";
      invite.registeredUserId = userId;
      invite.unitId = unit.id;
      invite.supervisorId = existingPerson.supervisorId;

      // Sync all org relationships, supervisor chains, leave balances, and Platform Admin org directory!
      syncOrgRelationships(draft);

      // Immediately feed ALL superior dashboards in the hierarchy (Branch Manager, Regional Director, Supervisor, HR, Institution Admin, Platform Admin)
      const superiors = superiorUserIdsForUnit(draft, unit.id, {
        supervisorPersonId: existingPerson.supervisorId,
        excludeUserIds: [userId],
      });
      for (const supUserId of superiors) {
        const supUser = draft.users.find((u) => u.id === supUserId);
        const targetHref = supUser?.role === "super_admin" ? "/app/platform/organisations" : "/app/people";
        notice(
          draft,
          supUserId,
          `New member joined ${unit.name}`,
          `${inviteFullName} (${existingPerson.title}) completed their invitation and joined ${unit.name} at ${tenantOrgName}.`,
          targetHref,
        );
      }
      appendAudit(draft, {
        actor: inviteFullName,
        action: "INVITE_ACCEPTED",
        entity: `person:${personId}`,
        after: `${invite.email} → ${unit.name} (${invite.role})`,
      });
    });
    const user = snapshot.users.find((item) => item.username === parsed.data.username.trim().toLowerCase());
    await clearSession();
    const redirectTo = user?.portalCode
      ? `/portal/${user.portalCode}?joined=1&username=${encodeURIComponent(user.username)}`
      : `/login?joined=1&username=${encodeURIComponent(parsed.data.username.trim().toLowerCase())}`;
    return { ok: true, redirectTo };
  } catch (error) {
    return fail(error);
  }
}

export async function createUnitAction(name: string, parentId: string, kind: string) {
  const session = await actor();
  if (!can(session.role, "org.manage")) return { ok: false, error: "You cannot change the organisation." };
  try {
    const snapshot = await updateStore((draft) => {
      const managed = managedUnitIds(draft, session);
      if (managed && (!parentId || !managed.has(parentId))) {
        throw new Error("You can only add units under your own authorized branch or region.");
      }
      draft.units.push({ id: `u-${Date.now()}`, parentId, name: name.trim(), kind: kind.trim() || "department" });
      appendAudit(draft, { actor: session.displayName, action: "UNIT_CREATED", entity: "org", after: name });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function renameUnitAction(id: string, name: string) {
  const session = await actor();
  if (!can(session.role, "org.manage")) return { ok: false, error: "You cannot change the organisation." };
  try {
    const snapshot = await updateStore((draft) => {
      const managed = managedUnitIds(draft, session);
      const unit = draft.units.find((u) => u.id === id);
      if (!unit) throw new Error("Unit not found.");
      if (managed && !managed.has(unit.id)) throw new Error("That unit is outside your authorized scope.");
      const before = unit.name;
      unit.name = name.trim();
      appendAudit(draft, { actor: session.displayName, action: "UNIT_RENAMED", entity: `unit:${id}`, before, after: name });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function mergeUnitsAction(sourceId: string, targetId: string) {
  const session = await actor();
  if (!can(session.role, "org.manage")) return { ok: false, error: "You cannot merge units." };
  try {
    const snapshot = await updateStore((draft) => {
      const managed = managedUnitIds(draft, session);
      const source = draft.units.find((u) => u.id === sourceId);
      const target = draft.units.find((u) => u.id === targetId);
      if (!source || !target || source.id === target.id) throw new Error("Choose two different units.");
      if (managed && (!managed.has(source.id) || !managed.has(target.id))) {
        throw new Error("Both units must be within your authorized scope to merge.");
      }
      const moved = draft.people.filter((p) => p.unitId === source.id);
      moved.forEach((p) => (p.unitId = target.id));
      draft.units.forEach((u) => {
        if (u.parentId === source.id) u.parentId = target.id;
      });
      draft.roles.forEach((r) => {
        if (r.unitId === source.id) r.unitId = target.id;
      });
      draft.blackouts.forEach((b) => {
        if (b.unitId === source.id) b.unitId = target.id;
      });
      (draft.invites ?? []).forEach((inv) => {
        if (inv.unitId === source.id) inv.unitId = target.id;
      });
      source.archived = true;
      appendAudit(draft, { actor: session.displayName, action: "UNIT_MERGED", entity: `unit:${source.id}`, after: `${moved.length} people moved to ${target.name}` });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not merge." };
  }
}

const GHANA_CARD_REGEX = /^GHA-\d{9}-\d$/;

function normalizeGhanaCard(raw: unknown): string | undefined {
  const clean = String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
  return clean || undefined;
}

const importRow = z.object({
  staffId: z.string().optional(),
  staffIdAuto: z.boolean().optional(),
  ghanaCardNumber: z.string().optional(),
  dateOfBirth: z.string().optional(),
  firstName: z.string().min(1),
  lastName: z.string().optional().default(""),
  sex: z.enum(["male", "female"]).optional(),
  email: z.string().email(),
  emailAuto: z.boolean().optional(),
  title: z.string().optional().default("Team Member"),
  unitId: z.string().optional().default(""),
  role: z.string().optional(),
  supervisorId: z.string().optional(),
  supervisorName: z.string().optional(),
  phone: z.string().optional(),
  hiredOn: z.string().optional(),
  status: z.enum(["active", "probation", "leave"]).optional(),
  skills: z.array(z.string()).optional(),
  customFields: z.record(z.string(), z.string()).optional(),
});

const IMPORT_ROLES = new Set<Role>(["employee", "supervisor", "branch_manager", "regional_director", "hr"]);

function normalizeUnitQuery(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(department|dept|branch|unit|team|division|office|section)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function defaultImportUnit(snapshot: Snapshot, allowed: Set<string> | null, preferredId?: string) {
  const active = snapshot.units.filter((u) => !u.archived && (!allowed || allowed.has(u.id)));
  if (preferredId) {
    const exact = active.find((u) => u.id === preferredId);
    if (exact) return exact;
  }
  return (
    active.find((u) => u.kind === "department") ??
    active.find((u) => u.kind === "branch") ??
    active.find((u) => !u.parentId) ??
    active[0]
  );
}

function resolveUnitDynamic(
  snapshot: Snapshot,
  token: string,
  allowed: Set<string> | null,
  options: { createMissingUnits?: boolean; defaultUnitId?: string; createdUnits: string[] },
) {
  const active = snapshot.units.filter((item) => !item.archived);
  const raw = token.trim();
  const query = raw.toLowerCase();

  // Blank or generic placeholder -> assign default unit
  if (!query || query === "general" || query === "unassigned" || query === "default") {
    const fallback = defaultImportUnit(snapshot, allowed, options.defaultUnitId);
    if (fallback) return { unit: fallback };
    return { error: "No active department or branch exists in this workspace yet." };
  }

  // 1. Exact ID or exact name match (prefer units inside the importer's managed branch/region scope first!)
  const scopedPool = allowed ? active.filter((item) => allowed.has(item.id)) : active;
  let unit =
    scopedPool.find((item) => item.id.toLowerCase() === query || item.name.toLowerCase() === query) ??
    (!allowed ? active.find((item) => item.id.toLowerCase() === query || item.name.toLowerCase() === query) : undefined);

  // 2. Normalized fuzzy match (e.g. "Airport City" -> "Airport City Branch", "Retail" -> "Retail Banking")
  if (!unit) {
    const normQ = normalizeUnitQuery(raw);
    if (normQ.length >= 2) {
      unit =
        scopedPool.find((item) => normalizeUnitQuery(item.name) === normQ) ??
        scopedPool.find((item) => {
          const normName = normalizeUnitQuery(item.name);
          return normName.length >= 3 && (normName.includes(normQ) || normQ.includes(normName));
        });
    }
  }

  if (unit) {
    if (allowed && !allowed.has(unit.id)) return { error: `${unit.name} is outside your branch.` };
    return { unit };
  }

  // 3. Dynamically create missing department/team inside the importer's authorized branch/region so superiors ALWAYS see it!
  const canCreate = options.createMissingUnits !== false && (!allowed || allowed.size > 0);
  if (canCreate) {
    const parent =
      (options.defaultUnitId && (!allowed || allowed.has(options.defaultUnitId))
        ? active.find((u) => u.id === options.defaultUnitId)
        : undefined) ??
      scopedPool.find((u) => u.kind === "branch") ??
      scopedPool.find((u) => u.kind === "region") ??
      scopedPool.find((u) => !u.parentId) ??
      scopedPool[0];
    if (parent) {
      const lower = raw.toLowerCase();
      const kind = lower.includes("branch") || lower.includes("office") || lower.includes("store") || lower.includes("clinic")
        ? "branch"
        : lower.includes("region") || lower.includes("zone")
          ? "region"
          : lower.includes("team") || lower.includes("desk")
            ? "team"
            : "department";
      const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "unit";
      const createdId = `u-imp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}-${slug}`;
      const created = { id: createdId, parentId: parent.id, name: raw, kind };
      snapshot.units.push(created);
      if (allowed) allowed.add(createdId);
      options.createdUnits.push(raw);
      return { unit: created };
    }
  }

  // 4. Fallback to default unit if user chose not to auto-create
  const fallback = defaultImportUnit(snapshot, allowed, options.defaultUnitId);
  if (fallback) return { unit: fallback };
  return { error: `No unit named “${raw}”. Use a branch, department, or team that already exists.` };
}

function makeUniqueStaffId(draft: Snapshot, preferred: string, fallbackPrefix: string): string {
  const taken = new Set(
    draft.people.filter((p) => p.status !== "separated").map((p) => p.staffId.trim().toLowerCase()),
  );
  const base = preferred.trim() || `${fallbackPrefix}-${draft.people.length + 1}`;
  if (!taken.has(base.toLowerCase())) return base;
  let seq = 2;
  while (taken.has(`${base}-${seq}`.toLowerCase())) seq += 1;
  return `${base}-${seq}`;
}

function makeUniqueAutoEmail(draft: Snapshot, email: string): string {
  const taken = new Set(
    draft.people.filter((p) => p.status !== "separated").map((p) => p.email.trim().toLowerCase()),
  );
  const lower = email.trim().toLowerCase();
  if (!taken.has(lower)) return lower;
  const [local, domain = "directory.local"] = lower.split("@");
  let seq = 2;
  while (taken.has(`${local}.${seq}@${domain}`)) seq += 1;
  return `${local}.${seq}@${domain}`;
}

function recordEmployeeExit(draft: Snapshot, target: Person, removedBy: string, reason?: string) {
  const nowIso = new Date().toISOString();
  const unitName = draft.units.find((u) => u.id === target.unitId)?.name ?? "Organisation";
  const cleanReason = typeof reason === "string" ? reason.trim().slice(0, 240) : "";
  const entry: EmployeeExitRecord = {
    id: `exit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    personId: target.id,
    staffId: target.staffId,
    name: `${target.firstName} ${target.lastName}`.trim() || target.email,
    email: target.email,
    title: target.title,
    unitName,
    role: target.role,
    hiredOn: target.hiredOn,
    removedAt: nowIso,
    year: new Date(nowIso).getUTCFullYear(),
    removedBy,
    reason: cleanReason || "Removed from organisation",
  };
  if (!draft.tenant.settings) {
    draft.tenant.settings = {
      type: "Organisation",
      industry: draft.tenant.sectorLabel || "Enterprise",
      contactEmail: "",
      contactPhone: "",
      locations: [draft.tenant.country || "Headquarters"],
      financialYearStart: "01-01",
      planningPeriod: `FY${entry.year}`,
      approvalOwner: "executive",
      retentionYears: 7,
      assessmentMethod: "Evidence-based position readiness assessment.",
      exitRecords: [entry],
    };
  } else {
    const existing = Array.isArray(draft.tenant.settings.exitRecords) ? draft.tenant.settings.exitRecords : [];
    draft.tenant.settings.exitRecords = [entry, ...existing].slice(0, 2000);
  }
  return entry;
}

/**
 * Permanently removes an employee record and cleans up all associated directory,
 * operational, invite, and login references so their email and staff ID are
 * immediately freed for clean re-addition without suffix mangling or DB unique collisions.
 */
function purgePersonFromDraft(draft: Snapshot, targetId: string, actorUserId?: string) {
  const target = draft.people.find((row) => row.id === targetId);
  if (!target) return;
  const targetEmail = target.email.trim().toLowerCase();
  const activeOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;

  draft.people = draft.people.filter((row) => row.id !== targetId);
  for (const personRow of draft.people) {
    if (personRow.supervisorId === targetId) personRow.supervisorId = undefined;
    if (personRow.reviewerId === targetId) personRow.reviewerId = undefined;
  }
  for (const unit of draft.units) {
    if (unit.headId === targetId) unit.headId = undefined;
  }
  for (const role of draft.roles) {
    if (role.holderId === targetId) role.holderId = undefined;
    role.successors = role.successors.filter((s) => s.personId !== targetId);
  }
  for (const course of draft.courses) {
    course.enrolments = course.enrolments.filter((e) => e.personId !== targetId);
  }
  draft.talentPool = (draft.talentPool ?? []).filter((t) => t.personId !== targetId);
  draft.nineBox = (draft.nineBox ?? []).filter((b) => b.personId !== targetId);
  draft.balances = (draft.balances ?? []).filter((b) => b.personId !== targetId);
  draft.requests = (draft.requests ?? []).filter((r) => r.personId !== targetId);
  for (const req of draft.requests ?? []) {
    if (req.relieverId === targetId) req.relieverId = undefined;
  }
  draft.goals = (draft.goals ?? []).filter((g) => g.personId !== targetId);
  draft.kpis = (draft.kpis ?? []).filter((k) => k.personId !== targetId);
  draft.appraisals = (draft.appraisals ?? []).filter((a) => a.personId !== targetId);
  draft.checkins = (draft.checkins ?? []).filter((c) => c.personId !== targetId && c.managerId !== targetId);
  draft.competencyRatings = (draft.competencyRatings ?? []).filter((r) => r.personId !== targetId);
  draft.developmentPlans = (draft.developmentPlans ?? []).filter((d) => d.personId !== targetId);
  draft.appointments = (draft.appointments ?? []).map((a) => ({
    ...a,
    candidateIds: (a.candidateIds ?? []).filter((cid) => cid !== targetId),
    appointedId: a.appointedId === targetId ? undefined : a.appointedId,
  }));
  draft.transfers = (draft.transfers ?? []).filter((t) => t.personId !== targetId);
  draft.tasks = (draft.tasks ?? []).filter((t) => t.assigneePersonId !== targetId);
  draft.delegations = (draft.delegations ?? []).filter((d) => d.fromId !== targetId && d.toId !== targetId);
  draft.pips = (draft.pips ?? []).filter((p) => p.personId !== targetId && p.managerId !== targetId);
  draft.assessments = (draft.assessments ?? []).filter((a) => a.personId !== targetId);
  draft.feedback360 = (draft.feedback360 ?? []).filter((f) => f.subjectId !== targetId && f.raterId !== targetId);
  draft.promotions = (draft.promotions ?? []).filter((p) => p.personId !== targetId);
  draft.wellbeing = (draft.wellbeing ?? []).filter((w) => w.personId !== targetId);
  draft.kudos = (draft.kudos ?? []).filter((k) => k.toId !== targetId && k.fromId !== targetId);
  draft.readinessLog = (draft.readinessLog ?? []).filter((r) => r.personId !== targetId);
  if (draft.tenant.settings?.decisionMakers) {
    draft.tenant.settings.decisionMakers = draft.tenant.settings.decisionMakers.filter((dm) => dm.personId !== targetId);
  }

  // Unlink if the acting admin was accidentally linked to this non-admin employee record
  if (actorUserId) {
    const selfAdmin = draft.users.find((u) => u.id === actorUserId);
    if (selfAdmin && selfAdmin.personId === targetId) {
      selfAdmin.personId = undefined;
    }
  }

  // Remove the employee's non-platform, non-self workspace login account(s) so their email & username are freed
  const removedUserIds = new Set<string>();
  draft.users = draft.users.filter((user) => {
    if (user.id === actorUserId || user.platformRole || user.role === "super_admin") return true;
    const uOrg = user.linkedOrgId === "ten-meridian" ? "org-meridian" : user.linkedOrgId;
    const sameOrg = !uOrg || uOrg === activeOrgId;
    const matchesPerson = user.personId === targetId;
    const matchesEmail =
      sameOrg &&
      Boolean(targetEmail) &&
      user.email.trim().toLowerCase() === targetEmail &&
      user.role !== "institution_admin";
    if (matchesPerson || matchesEmail) {
      removedUserIds.add(user.id);
      return false;
    }
    return true;
  });

  if (removedUserIds.size > 0) {
    draft.hats = (draft.hats ?? []).filter((h) => !removedUserIds.has(h.userId));
    draft.noticePrefs = (draft.noticePrefs ?? []).filter((n) => !removedUserIds.has(n.userId));
    draft.notices = (draft.notices ?? []).filter((n) => !removedUserIds.has(n.userId));
    draft.sessions = (draft.sessions ?? []).filter((s) => !removedUserIds.has(s.userId));
    draft.messages = (draft.messages ?? []).filter(
      (m) =>
        !removedUserIds.has(m.fromUserId) &&
        !removedUserIds.has(m.toUserId) &&
        m.toUserId !== `person:${targetId}`,
    );
  }
  draft.invites = (draft.invites ?? []).filter(
    (invite) => invite.email.trim().toLowerCase() !== targetEmail,
  );
}

export async function importPeopleAction(
  rows: z.input<typeof importRow>[],
  options?: { invite?: boolean; createMissingUnits?: boolean; defaultUnitId?: string; requireGhanaCard?: boolean },
) {
  const session = await actor();
  if (!can(session.role, "people.import") && !can(session.role, "people.edit")) {
    return { ok: false, error: "Import is for a platform admin, HR, or a branch manager." };
  }
  if (!rows.length) return { ok: false, error: "The file has no employee rows." };
  if (rows.length > 1000) return { ok: false, error: "Import batches are limited to 1,000 rows at a time. Split larger files into smaller uploads." };
  const errors: string[] = [];
  const parsedRows: z.infer<typeof importRow>[] = [];
  rows.forEach((row, index) => {
    const cleanRole = row.role?.trim().toLowerCase().replace(/\s+/g, "_") || undefined;
    const candidateRole = cleanRole && IMPORT_ROLES.has(cleanRole as Role) ? (cleanRole as Role) : undefined;
    // Prevent vertical privilege escalation via employee import: downgrade disallowed roles to employee
    const normalizedRole = candidateRole && canAssignRole(session.role, candidateRole) ? candidateRole : undefined;
    const rawSexVal = typeof row.sex === "string" ? row.sex.trim().toLowerCase() : "";
    const normalizedSex: PersonSex | undefined =
      rawSexVal === "male" || rawSexVal === "m"
        ? "male"
        : rawSexVal === "female" || rawSexVal === "f"
          ? "female"
          : undefined;
    const normalizedGhanaCard = normalizeGhanaCard(row.ghanaCardNumber);
    let finalGhanaCard: string | undefined = normalizedGhanaCard;
    const extraFields: Record<string, string> = {};
    if (row.customFields && typeof row.customFields === "object") {
      for (const [k, v] of Object.entries(row.customFields).slice(0, 100)) {
        const key = String(k).trim().slice(0, 100);
        const val = String(v ?? "").trim().slice(0, 500);
        if (key && val) extraFields[key] = val;
      }
    }
    if (options?.requireGhanaCard) {
      if (!normalizedGhanaCard) {
        errors.push(`Row ${index + 2}: Ghana Card number is required (e.g. GHA-123456789-0).`);
        return;
      }
      if (!GHANA_CARD_REGEX.test(normalizedGhanaCard)) {
        errors.push(`Row ${index + 2}: Enter a valid Ghana Card number in the format GHA-123456789-0.`);
        return;
      }
    } else if (normalizedGhanaCard && !GHANA_CARD_REGEX.test(normalizedGhanaCard)) {
      // Non-rigid bulk import: preserve any custom ID format without rejecting the row
      extraFields["ID / National Card"] = String(row.ghanaCardNumber ?? "").trim();
      finalGhanaCard = undefined;
    }
    const parsed = importRow.safeParse({
      ...row,
      sex: normalizedSex,
      ghanaCardNumber: finalGhanaCard,
      dateOfBirth: row.dateOfBirth?.trim() || undefined,
      email: row.email?.trim().toLowerCase(),
      staffId: row.staffId?.trim() || undefined,
      firstName: row.firstName?.trim(),
      lastName: row.lastName?.trim() ?? "",
      title: row.title?.trim() || "Team Member",
      unitId: row.unitId?.trim() ?? "",
      role: normalizedRole,
      phone: row.phone?.trim() || undefined,
      hiredOn: row.hiredOn?.trim() || undefined,
      supervisorName: row.supervisorName?.trim() || undefined,
      customFields: Object.keys(extraFields).length ? extraFields : undefined,
    });
    if (!parsed.success) {
      errors.push(`Row ${index + 2} is incomplete. It needs at least a name and valid email.`);
    } else {
      parsedRows.push(parsed.data);
    }
  });
  if (!parsedRows.length) return { ok: false, error: errors[0] ?? "Nothing in that file could be read." };
  let imported = 0;
  let skipped = 0;
  let invited = 0;
  let linked = 0;
  const createdUnits: string[] = [];
  const skippedDetails: { name: string; email: string; reason: string }[] = [];
  const paymentCfg = await readPaymentConfig();
  try {
    const snapshot = await updateStore((draft) => {
      const allowed = managedUnitIds(draft, session);
      const activePlan = resolvePlanForTenant(paymentCfg.plans, draft.tenant.plan);
      const primaryOrgIdCheck = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
      const primaryOrgCheck = draft.platformOrgs?.find((o) => o.id === primaryOrgIdCheck || o.id === draft.tenant.id);
      const seatLimit = Math.max(activePlan.seats, primaryOrgCheck?.seats ?? activePlan.seats);
      const currentActiveCount = draft.people.filter((p) => p.status !== "separated").length;

      // Pre-count net new unique people using the same smart person-info comparison
      const simulatedPeople = [...draft.people];
      let netNewRows = 0;
      for (const r of parsedRows) {
        const cmp = compareEmployeeAgainstDirectory(r, simulatedPeople, draft.units);
        if (!cmp.matched) {
          netNewRows += 1;
          simulatedPeople.push({
            id: `sim-${netNewRows}`,
            staffId: r.staffId || `SIM-${netNewRows}`,
            firstName: r.firstName,
            lastName: r.lastName,
            email: r.email,
            title: r.title,
            unitId: r.unitId,
            role: "employee",
            hiredOn: new Date().toISOString().slice(0, 10),
            status: "active",
            potential: 2,
            skills: [],
            credentials: [],
            phone: r.phone,
          });
        }
      }
      if (currentActiveCount + netNewRows > seatLimit) {
        const remaining = Math.max(0, seatLimit - currentActiveCount);
        throw new Error(
          `Your ${activePlan.name} plan allows up to ${seatLimit.toLocaleString()} seats (${remaining} remaining). Upgrade your subscription plan to import ${netNewRows} more employees.`,
        );
      }

      const newlyAddedPeople: Snapshot["people"] = [];
      const pendingSupervisors: { person: Snapshot["people"][number]; supervisorName: string }[] = [];
      const today = new Date().toISOString().slice(0, 10);
      const actorPerson = session.personId ? draft.people.find((p) => p.id === session.personId) : undefined;
      const effectiveDefaultUnitId = options?.defaultUnitId || (allowed ? actorPerson?.unitId : undefined);

      parsedRows.forEach((row, index) => {
        // Smart comparison against existing directory + rows already added in this batch
        const match = compareEmployeeAgainstDirectory(row, draft.people, draft.units);
        if (match.matched) {
          skipped += 1;
          skippedDetails.push({
            name: `${row.firstName} ${row.lastName}`.trim(),
            email: row.email,
            reason: match.reason,
          });
          return;
        }

        const found = resolveUnitDynamic(draft, row.unitId, allowed, {
          createMissingUnits: options?.createMissingUnits ?? true,
          defaultUnitId: effectiveDefaultUnitId,
          createdUnits,
        });
        if (!found.unit) {
          errors.push(`Row ${index + 2}: ${found.error}`);
          return;
        }

        let email = row.email.toLowerCase();
        // Clear any legacy separated employee rows still holding this email or staffId so we keep the exact email cleanly
        const preferredStaffId =
          row.staffId?.trim() ||
          `EMP-${String(draft.people.length + 1001).padStart(4, "0")}`;
        const staleSeparatedIds = draft.people
          .filter(
            (p) =>
              p.status === "separated" &&
              (p.email.trim().toLowerCase() === email ||
                (Boolean(row.staffId?.trim()) && p.staffId.trim().toLowerCase() === preferredStaffId.toLowerCase())),
          )
          .map((p) => p.id);
        for (const staleId of staleSeparatedIds) {
          purgePersonFromDraft(draft, staleId, session.id);
        }
        if (match.emailConflict) {
          email = makeUniqueAutoEmail(draft, email);
        }
        const staffId = match.staffIdConflict || !row.staffId?.trim()
          ? makeUniqueStaffId(draft, preferredStaffId, "EMP")
          : preferredStaffId;

        const role = (row.role && IMPORT_ROLES.has(row.role as Role) ? row.role : "employee") as Role;
        const id = `p-${Date.now()}-${index}-${staffId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
        const unitHeadId = "headId" in found.unit ? found.unit.headId : undefined;
        const supervisor =
          row.supervisorId && draft.people.some((person) => person.id === row.supervisorId && person.status !== "separated")
            ? row.supervisorId
            : (unitHeadId && draft.people.some((p) => p.id === unitHeadId && p.status !== "separated")
                ? unitHeadId
                : allowed && actorPerson && actorPerson.status !== "separated"
                  ? actorPerson.id
                  : undefined);
        const hiredOn = row.hiredOn && /^\d{4}-\d{2}-\d{2}$/.test(row.hiredOn) ? row.hiredOn : today;
        const status = row.status ?? "active";
        const resolvedImportSex = row.sex ?? inferSexFromName(`${row.firstName} ${row.lastName}`);
        if (row.ghanaCardNumber) {
          const cardConflict = draft.people.find(
            (p) =>
              p.status !== "separated" &&
              p.ghanaCardNumber &&
              p.ghanaCardNumber.trim().toUpperCase() === row.ghanaCardNumber!.toUpperCase(),
          );
          if (cardConflict) {
            skipped += 1;
            skippedDetails.push({
              name: `${row.firstName} ${row.lastName}`.trim(),
              email: row.email,
              reason: `Ghana Card number ${row.ghanaCardNumber} is already registered to ${cardConflict.firstName} ${cardConflict.lastName}.`,
            });
            return;
          }
        }
        const createdPerson: Snapshot["people"][number] = {
          id,
          staffId,
          ...(row.ghanaCardNumber ? { ghanaCardNumber: row.ghanaCardNumber } : {}),
          ...(row.dateOfBirth && /^\d{4}-\d{2}-\d{2}$/.test(row.dateOfBirth) ? { dateOfBirth: row.dateOfBirth } : {}),
          firstName: row.firstName,
          lastName: row.lastName,
          ...(resolvedImportSex ? { sex: resolvedImportSex } : {}),
          email,
          title: row.title || "Team Member",
          unitId: found.unit.id,
          role,
          supervisorId: supervisor,
          reviewerId: supervisor,
          hiredOn,
          status,
          potential: 2,
          skills: row.skills ?? [],
          credentials: [],
          ...(row.phone ? { phone: row.phone } : {}),
          ...(row.customFields && Object.keys(row.customFields).length ? { customFields: row.customFields } : {}),
          history: [{ title: row.title || "Team Member", unit: found.unit.name, from: hiredOn }],
        };
        draft.people.push(createdPerson);
        newlyAddedPeople.push(createdPerson);
        if (!supervisor && row.supervisorName) {
          pendingSupervisors.push({ person: createdPerson, supervisorName: row.supervisorName });
        }
        imported += 1;

        const isPlaceholder = Boolean(row.emailAuto) || email.endsWith(".local");
        if (options?.invite && !isPlaceholder && !draft.users.some((user) => user.email.toLowerCase() === email)) {
          draft.invites ??= [];
          if (!draft.invites.some((invite) => invite.email === email && invite.status === "pending")) {
            draft.invites.unshift({
              id: `inv-${id}`,
              token: randomBytes(9).toString("hex"),
              email,
              role,
              unitId: found.unit.id,
              title: row.title || "Team Member",
              status: "pending",
              createdAt: new Date().toISOString(),
              sentAt: new Date().toISOString(),
            });
            invited += 1;
          }
        }
      });

      // Second pass: wire up supervisor names/emails if the file included a "Reports To / Supervisor" column
      for (const item of pendingSupervisors) {
        const needle = item.supervisorName.trim().toLowerCase();
        const sup = draft.people.find(
          (p) =>
            p.id !== item.person.id &&
            p.status !== "separated" &&
            (p.email.toLowerCase() === needle ||
              `${p.firstName} ${p.lastName}`.trim().toLowerCase() === needle ||
              p.staffId.toLowerCase() === needle),
        );
        if (sup) {
          item.person.supervisorId = sup.id;
          item.person.reviewerId = sup.id;
        }
      }

      if (!imported && !skipped && errors.length) throw new Error(errors[0]);

      // Automatically link any pre-registered personal accounts whose details match the imported employees
      const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
      const orgName = draft.tenant.brand?.brandName || draft.tenant.name || "Your Organisation";
      const matchedLinks = autoLinkPersonalAccountsOnImport(draft, newlyAddedPeople, primaryOrgId, orgName);
      linked = matchedLinks.length;
      if (matchedLinks.length > 0) {
        const companyAdmins = draft.users.filter(
          (u) => !u.platformRole && !u.blocked && (u.role === "institution_admin" || u.role === "hr"),
        );
        for (const match of matchedLinks) {
          notice(
            draft,
            match.user.id,
            `Connected to ${orgName}`,
            `${orgName} imported their workforce list matching your details (${match.person.title}). Your personal account is now linked to ${orgName}'s dashboard.`,
            "/app",
          );
          for (const admin of companyAdmins) {
            notice(
              draft,
              admin.id,
              `Personal account auto-linked · ${match.user.displayName}`,
              `${match.user.displayName} (${match.user.email}) already had a personal Aegis account and was automatically connected during your employee import.`,
              "/app/people",
            );
          }
          appendAudit(draft, {
            actor: session.displayName,
            action: "EMPLOYEE_AUTO_LINKED_ON_IMPORT",
            entity: match.user.id,
            after: `${match.user.displayName} (${match.user.email}) → ${orgName}`,
          });
        }
      }

      // Sync supervisor chains, leave balances, and Platform Admin org directory immediately after import!
      syncOrgRelationships(draft);

      // Notify superiors across the imported units (Branch Manager, Regional Director, HR, Institution Admin, Platform Admin)
      if (imported > 0) {
        const touchedUnits = new Set(newlyAddedPeople.map((p) => p.unitId));
        const notifiedSuperiors = new Set<string>();
        for (const uId of touchedUnits) {
          for (const supId of superiorUserIdsForUnit(draft, uId, { excludeUserIds: [session.id] })) {
            notifiedSuperiors.add(supId);
          }
        }
        for (const supId of notifiedSuperiors) {
          const supUser = draft.users.find((u) => u.id === supId);
          notice(
            draft,
            supId,
            `${imported} employee${imported === 1 ? "" : "s"} imported`,
            `${session.displayName} imported ${imported} new employee${imported === 1 ? "" : "s"} into ${orgName}. They are now live across Directory, Messages, Leave, and Succession.`,
            supUser?.role === "super_admin" ? "/app/platform/organisations" : "/app/people",
          );
        }
      }

      appendAudit(draft, {
        actor: session.displayName,
        action: "PEOPLE_IMPORTED",
        entity: "people",
        after: `${imported} added, ${skipped} already present${createdUnits.length ? `, ${createdUnits.length} unit${createdUnits.length === 1 ? "" : "s"} created` : ""}${linked ? `, ${linked} auto-linked` : ""}`,
      });
    });
    const note = errors[0];
    return {
      ok: true,
      snapshot: sanitizeSnapshotForClient(snapshot, session),
      imported,
      skipped,
      invited,
      linked,
      createdUnits,
      skippedDetails,
      error: note,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Import failed." };
  }
}

export type PublicOrgSummary = {
  id: string;
  name: string;
  industry: string;
  country: string;
  logoUrl?: string;
};

export async function searchRegisteredOrgsAction(query: string): Promise<PublicOrgSummary[]> {
  const snapshot = await readStore();
  const q = query.trim().toLowerCase();
  const seen = new Set<string>();
  const list: PublicOrgSummary[] = [];

  const hasWorkspaceUsers = snapshot.users.some((u) => !u.platformRole && !u.blocked);
  for (const org of snapshot.platformOrgs ?? []) {
    if (org.status === "suspended") continue;
    if (org.id === "ten-aegis" && !hasWorkspaceUsers) continue;
    const key = org.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push({
      id: org.id,
      name: org.name,
      industry: org.industry,
      country: org.country,
      logoUrl: org.logoUrl,
    });
  }
  const activeName = snapshot.tenant.brand?.brandName || snapshot.tenant.name;
  const isEmptyPlaceholder = snapshot.tenant.id === "ten-aegis" && !hasWorkspaceUsers;
  if (activeName && !isEmptyPlaceholder && !seen.has(activeName.trim().toLowerCase())) {
    list.unshift({
      id: snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id,
      name: activeName,
      industry: snapshot.tenant.settings?.industry || snapshot.tenant.sectorLabel,
      country: snapshot.tenant.country,
      logoUrl: snapshot.tenant.brand?.logoDataUrl,
    });
  }
  if (!q) return list.slice(0, 8);
  return list
    .filter((o) => `${o.name} ${o.industry} ${o.country}`.toLowerCase().includes(q))
    .slice(0, 8);
}

export async function registerAction(input: {
  accountType?: "institution" | "personal";
  personalCategory?: "employee" | "consultant" | "job_seeker" | "individual";
  personalRole?: Role;
  importLater?: boolean;
  joinOrgId?: string;
  org: string;
  sectorSlug: string;
  customSector?: string;
  adminName?: string;
  sex?: PersonSex;
  jobTitle?: string;
  email: string;
  phone?: string;
  username: string;
  password: string;
  primary: string;
  accent?: string;
  country?: string;
  size?: string;
  logoDataUrl?: string;
}) {
  const currentStore = await readStore();
  const platCfg = resolvePlatformConfig(currentStore.platformConfig);
  if (!platCfg.allowSelfRegistration || !platCfg.features.selfRegistration) {
    return { ok: false, error: "Self-registration is currently disabled by the platform administrator." };
  }
  const minPasswordLen = Math.max(6, platCfg.passwordMinLength || 8);
  if (input.password.length < minPasswordLen) {
    return { ok: false, error: `Use at least ${minPasswordLen} characters.` };
  }
  if (input.logoDataUrl) {
    const logoCheck = validateImageDataUrl(input.logoDataUrl, "Logo", 1_800_000);
    if (!logoCheck.ok) return { ok: false, error: logoCheck.error };
  }
  const accountType = input.accountType === "personal" ? "personal" : "institution";
  const personalCategory =
    input.personalCategory === "consultant" ||
    input.personalCategory === "job_seeker" ||
    input.personalCategory === "individual"
      ? input.personalCategory
      : "employee";
  // Public self-registration for personal accounts always starts as employee; admins/HR elevate roles via directory/invites.
  const chosenPersonalRole: Role = "employee";
  const importLater = input.importLater ?? (accountType === "institution");
  const normalizedUser = input.username.trim().toLowerCase();
  if (normalizedUser.length < 3) {
    return { ok: false, error: "Username must be at least 3 characters." };
  }

  const { hashPassword } = await import("./password");
  const explicitSex: PersonSex | undefined = input.sex === "male" || input.sex === "female" ? input.sex : undefined;

  // Branch A: Personal account joining an existing registered company / institution
  if (accountType === "personal" && input.joinOrgId) {
    const personFullName = (input.adminName?.trim() || normalizedUser).slice(0, 80);
    if (personFullName.length < 2) {
      return { ok: false, error: "Enter your full name." };
    }
    const emailClean = input.email.trim().toLowerCase();
    if (!emailClean.includes("@")) {
      return { ok: false, error: "Enter a valid work email address." };
    }
    const titleClean = input.jobTitle?.trim() || "Employee";
    const phoneClean = input.phone?.trim() || "";
    try {
      const snapshot = await updateStore((draft) => {
        if (draft.users.some((u) => u.username.toLowerCase() === normalizedUser)) {
          throw new Error("That username is already taken. Please choose another.");
        }
        if (draft.users.some((u) => !u.blocked && u.email.toLowerCase() === emailClean)) {
          throw new Error("An account with that email already exists. Try signing in instead.");
        }
        const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
        const matchedOrg = draft.platformOrgs.find(
          (o) => o.id === input.joinOrgId || (o.id === primaryOrgId && input.joinOrgId === draft.tenant.id),
        );
        const targetOrgName =
          matchedOrg?.name ||
          (input.joinOrgId === primaryOrgId || input.joinOrgId === draft.tenant.id
            ? draft.tenant.brand?.brandName || draft.tenant.name
            : "");
        if (!targetOrgName) {
          throw new Error("That company or institution could not be found. Please select one from the list.");
        }
        if (matchedOrg?.status === "suspended") {
          throw new Error("That organisation's workspace is currently suspended.");
        }

        const stamp = Date.now();
        const nowIso = new Date().toISOString();

        const existingPerson = draft.people.find(
          (p) => p.email.toLowerCase() === emailClean && p.status !== "separated",
        );

        // Security: never allow unauthenticated self-registration to hijack an existing unactivated employee record by email.
        // Existing employees in the directory must activate via their signed invitation link.
        if (existingPerson) {
          throw new Error(
            "Your work email is already in this organisation's employee directory. Ask your administrator or HR for your personal invitation link to activate your account.",
          );
        }

        if (matchedOrg && matchedOrg.usedSeats >= matchedOrg.seats) {
          throw new Error("This organisation has reached its current seat capacity. Ask your administrator to invite you or upgrade the plan.");
        }
        const resolvedJoinSex = explicitSex ?? inferSexFromName(personFullName);

        // Direct self-registration into an existing organisation MUST be reviewed and approved by the
        // organisation's administrator before granting dashboard access or creating an active employee record.
        const newUser: User = {
          id: `user-${stamp}`,
          username: normalizedUser,
          email: emailClean,
          passwordHash: hashPassword(input.password),
          role: chosenPersonalRole,
          displayName: personFullName,
          ...(resolvedJoinSex ? { sex: resolvedJoinSex } : {}),
          failedAttempts: 0,
          portalCode: portalCodeFor(normalizedUser, { orgName: matchedOrg?.name || draft.tenant.name, displayName: personFullName }),
          personalCategory,
          linkedOrgId: matchedOrg?.id ?? primaryOrgId,
          pendingOrgName: targetOrgName,
          pendingJobTitle: titleClean,
          joinApprovalStatus: "pending",
          joinRequestedAt: nowIso,
        };
        draft.users.push(newUser);
        draft.hats.push({ userId: newUser.id, hats: ["employee"] });

        const detailLines = [
          `${personFullName} registered directly and requested to join ${targetOrgName} without an invitation link.`,
          "",
          `Full Name: ${personFullName}`,
          `Job Title: ${titleClean}`,
          `Email: ${emailClean}`,
          `Username: @${normalizedUser}`,
          ...(phoneClean ? [`Phone: ${phoneClean}`] : []),
          `Requested: ${nowIso.slice(0, 10)}`,
          "",
          "Their dashboard is locked until you verify they belong to your organisation and approve their request under Employees → Pending Join Requests.",
        ].join("\n");

        const companyAdmins = draft.users.filter(
          (u) => !u.platformRole && !u.blocked && (u.role === "institution_admin" || u.role === "hr"),
        );
        for (const admin of companyAdmins) {
          notice(
            draft,
            admin.id,
            `Approval required · ${personFullName} requested to join ${targetOrgName}`,
            detailLines,
            "/app/people?tab=requests",
          );
        }
        const platformAdmins = draft.users.filter(
          (u) => !u.blocked && (u.role === "super_admin" || Boolean(u.platformRole)),
        );
        for (const pAdmin of platformAdmins) {
          notice(
            draft,
            pAdmin.id,
            `Direct signup pending org approval · ${personFullName} (${targetOrgName})`,
            detailLines,
            `/app/platform/organisations?org=${matchedOrg?.id ?? primaryOrgId}`,
          );
        }
        // Status notice for the applicant
        notice(
          draft,
          newUser.id,
          `Awaiting approval from ${targetOrgName}`,
          `Your registration request for ${targetOrgName} has been sent to the organisation administrator. Your dashboard will unlock as soon as your membership is approved.`,
          "/app",
        );

        appendAudit(draft, {
          actor: personFullName,
          action: "JOIN_REQUEST_SUBMITTED",
          entity: newUser.id,
          after: `${personFullName} (${titleClean}) requested direct join to ${targetOrgName} — awaiting admin approval`,
        });
      });

      const joinedUser = snapshot.users.find((u) => u.username === normalizedUser);
      if (joinedUser) await setSession(sessionUser(joinedUser));
      return { ok: true, requiresSubscription: false, pendingApproval: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Could not join the organisation." };
    }
  }

  // Branch A2: Personal account where the employer is NOT yet registered (or standalone individual/consultant/job seeker)
  // Never overwrites existing institution workspaces or grants institution_admin privileges.
  if (accountType === "personal") {
    const personFullName = (input.adminName?.trim() || normalizedUser).slice(0, 80);
    if (personFullName.length < 2) {
      return { ok: false, error: "Enter your full name." };
    }
    const emailClean = input.email.trim().toLowerCase();
    if (!emailClean.includes("@")) {
      return { ok: false, error: "Enter a valid work email address." };
    }
    const pendingOrgClean = input.org.trim().slice(0, 100);
    const titleClean = input.jobTitle?.trim() || "Employee";

    try {
      const snapshot = await updateStore((draft) => {
        const cfg = resolvePlatformConfig(draft.platformConfig);
        if (!cfg.allowSelfRegistration || !cfg.features.selfRegistration) {
          throw new Error("Self-registration is currently disabled by the platform administrator.");
        }
        if (draft.users.some((u) => u.username.toLowerCase() === normalizedUser)) {
          throw new Error("That username is already taken. Please choose another.");
        }
        if (draft.users.some((u) => !u.blocked && u.email.toLowerCase() === emailClean)) {
          throw new Error("An account with that email already exists. Try signing in instead.");
        }

        // If the typed company actually matches an existing registered organisation by exact name, auto-link right away!
        const exactMatchOrg = pendingOrgClean
          ? (draft.platformOrgs ?? []).find(
              (o) => o.status !== "suspended" && o.name.trim().toLowerCase() === pendingOrgClean.toLowerCase(),
            )
          : undefined;

        const stamp = Date.now();
        const nowIso = new Date().toISOString();

        let linkedOrgId: string | undefined;
        let requiresApproval = false;
        const resolvedPersonalSex = explicitSex ?? inferSexFromName(personFullName);

        if (exactMatchOrg) {
          const existingPerson = draft.people.find(
            (p) => p.email.toLowerCase() === emailClean && p.status !== "separated",
          );
          if (existingPerson) {
            throw new Error(
              "Your work email is already in this organisation's employee directory. Ask your administrator or HR for your personal invitation link to activate your account.",
            );
          }
          linkedOrgId = exactMatchOrg.id;
          requiresApproval = true;
        }

        const newUser: User = {
          id: `user-${stamp}`,
          username: normalizedUser,
          email: emailClean,
          passwordHash: hashPassword(input.password),
          role: chosenPersonalRole,
          displayName: personFullName,
          ...(resolvedPersonalSex ? { sex: resolvedPersonalSex } : {}),
          failedAttempts: 0,
          portalCode: portalCodeFor(normalizedUser, {
            orgName: exactMatchOrg?.name || pendingOrgClean || "Personal",
            displayName: personFullName,
          }),
          personalCategory,
          ...(linkedOrgId ? { linkedOrgId } : {}),
          ...(exactMatchOrg ? { pendingOrgName: exactMatchOrg.name } : pendingOrgClean ? { pendingOrgName: pendingOrgClean } : {}),
          ...(titleClean ? { pendingJobTitle: titleClean } : {}),
          ...(requiresApproval ? { joinApprovalStatus: "pending" as const, joinRequestedAt: nowIso } : {}),
        };
        draft.users.push(newUser);
        draft.hats.push({ userId: newUser.id, hats: ["employee"] });

        if (requiresApproval && exactMatchOrg) {
          const detailLines = [
            `${personFullName} registered directly and requested to join ${exactMatchOrg.name} without an invitation link.`,
            "",
            `Full Name: ${personFullName}`,
            `Job Title: ${titleClean}`,
            `Email: ${emailClean}`,
            `Username: @${normalizedUser}`,
            "",
            "Their dashboard is locked until you verify they belong to your organisation and approve their request under Employees → Pending Join Requests.",
          ].join("\n");
          for (const admin of draft.users.filter((u) => !u.platformRole && !u.blocked && (u.role === "institution_admin" || u.role === "hr"))) {
            notice(draft, admin.id, `Approval required · ${personFullName} requested to join ${exactMatchOrg.name}`, detailLines, "/app/people?tab=requests");
          }
          for (const pAdmin of draft.users.filter((u) => !u.blocked && (u.role === "super_admin" || Boolean(u.platformRole)))) {
            notice(draft, pAdmin.id, `Direct signup pending org approval · ${personFullName} (${exactMatchOrg.name})`, detailLines, `/app/platform/organisations?org=${exactMatchOrg.id}`);
          }
        }

        notice(
          draft,
          newUser.id,
          requiresApproval && exactMatchOrg
            ? `Awaiting approval from ${exactMatchOrg.name}`
            : pendingOrgClean
              ? `Account ready · Waiting for ${pendingOrgClean}`
              : "Welcome to your Aegis personal dashboard",
          requiresApproval && exactMatchOrg
            ? `Your registration request for ${exactMatchOrg.name} has been sent to the organisation administrator. Your dashboard will unlock once approved.`
            : pendingOrgClean
              ? `We saved "${pendingOrgClean}" on your profile. As soon as they register on Aegis and import their employee list matching your email or name, you will be automatically added to their dashboard — or search & join them anytime from your dashboard.`
              : "You can search for and join your company or institution directly from your dashboard whenever they are registered on Aegis.",
          "/app",
        );

        appendAudit(draft, {
          actor: personFullName,
          action: requiresApproval ? "JOIN_REQUEST_SUBMITTED" : "PERSONAL_ACCOUNT_REGISTERED",
          entity: newUser.id,
          after: `${personFullName} (${personalCategory}, ${chosenPersonalRole})${requiresApproval && exactMatchOrg ? ` → requested ${exactMatchOrg.name} (pending approval)` : pendingOrgClean ? ` · awaiting ${pendingOrgClean}` : ""}`,
        });
      });

      const createdUser = snapshot.users.find((u) => u.username === normalizedUser);
      if (createdUser) await setSession(sessionUser(createdUser));
      return { ok: true, requiresSubscription: false };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Could not create your personal account." };
    }
  }

  // Branch B: Creating a new company / institution workspace
  const rawAdminName = input.adminName?.trim() || "";
  const orgName = input.org.trim();
  if (orgName.length < 2) return { ok: false, error: "Enter your company or institution name." };
  const adminLabel = (rawAdminName || `${orgName} Admin`).slice(0, 80);

  const isCustomSector = input.sectorSlug === "__custom__" || input.sectorSlug === "other";
  const customSectorClean = input.customSector?.trim().slice(0, 80) || "";
  if (isCustomSector && input.sectorSlug === "__custom__" && customSectorClean.length < 2) {
    return { ok: false, error: "Type your industry or sector name." };
  }
  const sector = sectorBySlug(isCustomSector ? "other" : input.sectorSlug) ?? sectorBySlug("other")!;
  const resolvedSectorName = customSectorClean || (isCustomSector ? "General" : sector.name);
  const resolvedSectorGroup = customSectorClean ? "Custom" : sector.group;
  const pack = getPack(sector.packSlug);

  const sizeLabel = input.size?.trim() || "1–50";
  const seatMap: Record<string, number> = {
    "1–50": 50,
    "51–200": 200,
    "201–500": 500,
    "500+": 1000,
  };
  const seats = seatMap[sizeLabel] ?? 50;
  try {
    const snapshot = await updateStore((draft) => {
      const cfg = resolvePlatformConfig(draft.platformConfig);
      if (!cfg.allowSelfRegistration || !cfg.features.selfRegistration) {
        throw new Error("Self-registration is currently disabled by the platform administrator.");
      }
      const platformConflict = draft.users.some(
        (u) => u.username.toLowerCase() === normalizedUser || (!u.blocked && u.email.toLowerCase() === input.email.trim().toLowerCase()),
      );
      if (platformConflict) {
        throw new Error("That username or email is already registered. Please sign in or choose another.");
      }
      const stamp = Date.now();
      const tenantId = `ten-${stamp}`;
      const countryName = input.country?.trim() || "Headquarters";
      const platformStaff = draft.users.filter((u) => Boolean(u.platformRole) || u.role === "super_admin");
      const existingWorkspaceUsers = draft.users.filter(
        (u) => !u.platformRole && u.role !== "super_admin" && !u.blocked && (!u.personalCategory || Boolean(u.linkedOrgId)),
      );
      const hasActivePrimaryWorkspace = existingWorkspaceUsers.length > 0 || draft.people.some((p) => p.status !== "separated");

      // Safe annual renewal date (avoids invalid Feb 29 on non-leap years)
      const renewDate = new Date();
      const targetYear = renewDate.getUTCFullYear() + 1;
      const targetMonth = renewDate.getUTCMonth();
      const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
      const safeDay = Math.min(renewDate.getUTCDate(), maxDay);
      const renewsOn = new Date(Date.UTC(targetYear, targetMonth, safeDay)).toISOString().slice(0, 10);

      const resolvedAdminSex = explicitSex ?? inferSexFromName(adminLabel);
      if (hasActivePrimaryWorkspace) {
        // CRITICAL DATA PROTECTION: Never wipe an existing live organisation's users or data!
        // Register the new organisation cleanly in platformOrgs without disturbing existing workspace records.
        const newAdmin: User = {
          id: `user-${stamp}`,
          username: normalizedUser,
          email: input.email.trim(),
          passwordHash: hashPassword(input.password),
          role: "institution_admin",
          displayName: adminLabel,
          ...(resolvedAdminSex ? { sex: resolvedAdminSex } : {}),
          failedAttempts: 0,
          portalCode: portalCodeFor(normalizedUser, { orgName, displayName: adminLabel }),
          linkedOrgId: tenantId,
        };
        draft.users.push(newAdmin);
        draft.platformOrgs = draft.platformOrgs ?? [];
        draft.platformOrgs.unshift({
          id: tenantId,
          name: orgName,
          industry: resolvedSectorName,
          type: resolvedSectorGroup,
          country: countryName,
          plan: "standard",
          status: "pending",
          seats,
          usedSeats: 0,
          renewsOn,
          contact: input.email.trim(),
          locations: [countryName],
          logoUrl: input.logoDataUrl || undefined,
          units: [{ id: `${tenantId}-root`, parentId: null, name: orgName, kind: "organisation", headcount: 0, lead: adminLabel }],
          members: [],
        });
        draft.hats.push({ userId: newAdmin.id, hats: ["org_admin", "executive"] });
        for (const admin of platformStaff) {
          notice(
            draft,
            admin.id,
            `New organisation registered · ${orgName}`,
            `${orgName} (${resolvedSectorName}, ${countryName}) created a new ${accountType} organisation pending subscription.`,
            `/app/platform/organisations?org=${tenantId}`,
          );
        }
        appendAudit(draft, {
          actor: adminLabel,
          action: "PLATFORM_ORG_REGISTERED",
          entity: tenantId,
          after: `${orgName} · ${resolvedSectorName} (${accountType})`,
        });
        return;
      }

      // First/blank workspace initialization
      draft.tenant.id = tenantId;
      draft.tenant.name = orgName;
      draft.tenant.plan = "standard";
      draft.tenant.country = countryName;
      draft.tenant.sectorLabel = resolvedSectorName;
      draft.tenant.sectorTags = [customSectorClean ? customSectorClean.toLowerCase().replace(/[^a-z0-9]+/g, "-") : sector.slug];
      draft.tenant.packSlug = pack.slug;
      draft.tenant.packVersion = pack.version;
      draft.tenant.size = sizeLabel;
      draft.tenant.brand = {
        brandName: orgName,
        primary: input.primary || "#D76909",
        accent: input.accent || "#11924D",
        secondary: "#0E7A40",
        sidebarColor: "#0E7A40",
        radius: "16px",
        logoDataUrl: input.logoDataUrl || undefined,
      };
      draft.tenant.terms = {};
      draft.tenant.welcome = importLater
        ? `${orgName} is ready. Import your employee directory or send invitation links to onboard your workforce.`
        : `${orgName} is open. Invite your people, then the chairs and the leave chain belong to them.`;
      draft.tenant.settings = {
        type: resolvedSectorGroup,
        industry: resolvedSectorName,
        contactEmail: input.email.trim(),
        contactPhone: input.phone?.trim() || "",
        locations: [countryName],
        financialYearStart: "01-01",
        planningPeriod: `FY${new Date().getUTCFullYear()}`,
        approvalOwner: "executive",
        retentionYears: 7,
        assessmentMethod: "Each position keeps its own evidence. The workspace does not impose one scoring formula.",
      };
      const orgId = `u-org-${stamp}`;
      const countryId = `u-country-${stamp}`;
      const regionId = `u-region-${stamp}`;
      const branchId = `u-branch-${stamp}`;
      const deskId = `u-desk-${stamp}`;
      const personId = importLater ? undefined : `p-${stamp}`;

      draft.units = [
        { id: orgId, parentId: null, name: orgName, kind: "organisation", ...(personId ? { headId: personId } : {}) },
        { id: countryId, parentId: orgId, name: countryName, kind: "country", ...(personId ? { headId: personId } : {}) },
        { id: regionId, parentId: countryId, name: "Head region", kind: "region" },
        { id: branchId, parentId: regionId, name: "Head office", kind: "branch" },
        { id: deskId, parentId: branchId, name: "Human Resources", kind: "department", ...(personId ? { headId: personId } : {}) },
      ];

      if (personId) {
        const names = adminLabel.split(/\s+/);
        draft.people = [{
          id: personId,
          staffId: "AD-0001",
          firstName: names[0] || "Admin",
          lastName: names.slice(1).join(" ") || "Account",
          ...(resolvedAdminSex ? { sex: resolvedAdminSex } : {}),
          email: input.email.trim(),
          title: input.jobTitle?.trim() || "Institution Administrator",
          unitId: orgId,
          role: "institution_admin",
          hiredOn: new Date().toISOString().slice(0, 10),
          status: "active",
          potential: 3,
          skills: [],
          credentials: [],
        }];
      } else {
        draft.people = [];
      }

      // Preserve pending personal accounts awaiting their employer to join Aegis
      const pendingPersonalUsers = draft.users.filter(
        (u) => !u.platformRole && u.role !== "super_admin" && !u.blocked && Boolean(u.personalCategory) && !u.linkedOrgId,
      );
      const newAdmin: User = {
        id: `user-${stamp}`,
        username: normalizedUser,
        email: input.email.trim(),
        passwordHash: hashPassword(input.password),
        role: "institution_admin",
        ...(personId ? { personId } : {}),
        displayName: adminLabel,
        ...(resolvedAdminSex ? { sex: resolvedAdminSex } : {}),
        failedAttempts: 0,
        portalCode: portalCodeFor(normalizedUser, { orgName, displayName: adminLabel }),
        linkedOrgId: tenantId,
      };
      draft.users = [...platformStaff, ...pendingPersonalUsers, newAdmin];
      draft.platformOrgs = draft.platformOrgs ?? [];
      draft.platformOrgs.unshift({
        id: tenantId,
        name: orgName,
        industry: resolvedSectorName,
        type: resolvedSectorGroup,
        country: countryName,
        plan: "standard",
        status: "pending",
        seats,
        usedSeats: personId ? 1 : 0,
        renewsOn,
        contact: input.email.trim(),
        locations: [countryName],
        logoUrl: input.logoDataUrl || undefined,
        units: [{ id: `${tenantId}-root`, parentId: null, name: orgName, kind: "organisation", headcount: personId ? 1 : 0, lead: personId ? adminLabel : "" }],
        members: personId ? [{ id: personId, name: adminLabel, title: input.jobTitle?.trim() || "Institution Administrator", unitId: `${tenantId}-root` }] : [],
      });
      draft.tasks = [];
      draft.balances = [];
      draft.requests = [];
      draft.objectives = [];
      draft.goals = [];
      draft.kpis = [];
      draft.appraisals = [];
      draft.checkins = [];
      draft.roles = [];
      draft.competencyRatings = [];
      draft.developmentPlans = [];
      draft.appointments = [];
      draft.nineBox = [];
      draft.kudos = [];
      draft.transfers = [];
      draft.delegations = [];
      draft.pips = [];
      draft.assessments = [];
      draft.feedback360 = [];
      draft.surveys = [];
      draft.promotions = [];
      draft.talentPool = [];
      draft.wellbeing = [];
      draft.ai = [];
      draft.invites = [];
      draft.messages = [];
      draft.families = [];
      draft.grades = [];
      draft.competencies = [];
      draft.cycles = [];
      draft.courses = [];
      draft.paths = [];
      draft.readinessLog = [];
      draft.notices = draft.notices.filter((n) => platformStaff.some((u) => u.id === n.userId));
      for (const admin of platformStaff) {
        notice(
          draft,
          admin.id,
          `New organisation registered · ${orgName}`,
          `${orgName} (${resolvedSectorName}, ${countryName}) created a ${accountType} workspace.`,
          `/app/platform/organisations?org=${tenantId}`,
        );
      }
      draft.hats = [{ userId: newAdmin.id, hats: ["org_admin", "executive"] }];
      appendAudit(draft, {
        actor: adminLabel,
        action: "PLATFORM_ORG_REGISTERED",
        entity: tenantId,
        after: `${orgName} · ${resolvedSectorName} (${accountType})`,
      });
    });
    const user = snapshot.users.find((u) => u.username === normalizedUser);
    if (user) await setSession(sessionUser(user));
    return { ok: true, requiresSubscription: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not open the workspace." };
  }
}

export async function bookDemoAction(input: { name: string; email: string; organisation: string; sector: string; size: string; note: string }) {
  if (!input.email.includes("@") || input.name.length < 2) return { ok: false, error: "Name and a real email, please." };
  await updateStore((draft) => {
    draft.leads.unshift({ id: `lead-${Date.now()}`, ...input, at: new Date().toISOString() });
  });
  return { ok: true };
}

export async function markNoticesReadAction() {
  const session = await actor();
  const snapshot = await updateStore((draft) => {
    draft.notices.forEach((n) => {
      if (n.userId === session.id) n.read = true;
    });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function markNoticeReadAction(id: string, read = true) {
  const session = await actor();
  const snapshot = await updateStore((draft) => {
    const item = draft.notices.find((n) => n.id === id && n.userId === session.id);
    if (item) item.read = read;
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function saveWorkflowAction(rules: WorkflowRule[]) {
  const session = await actor();
  if (!can(session.role, "workflow.edit")) return { ok: false, error: "Workflows are edited by HR or the Institution Administrator." };
  if (!rules.length || rules.some((rule) => rule.steps.length === 0)) return { ok: false, error: "Every rule needs at least one approver." };
  const cleanedRules: WorkflowRule[] = rules.map((rule, idx) => ({
    ...rule,
    id: rule.id || `wf-${Date.now()}-${idx}`,
    label: String(rule.label ?? "").trim() || `Approval Chain ${idx + 1}`,
    steps: normalizeApprovalSteps(rule.steps, true),
    unitId: undefined,
    unitName: undefined,
  }));
  const snapshot = await updateStore((draft) => {
    draft.tenant.workflow = cleanedRules;
    appendAudit(draft, { actor: session.displayName, action: "WORKFLOW_PUBLISHED", entity: "leave", after: `${cleanedRules.length} institution rules (HR final approver)` });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

function fail(error: unknown) {
  return { ok: false as const, error: error instanceof Error ? error.message : "That did not save." };
}

function canApproveSuccession(role: Role) {
  return role === "hr";
}

export async function nominateSuccessorAction(roleId: string, personId: string, note: string) {
  const session = await actor();
  if (!can(session.role, "succession.edit")) return { ok: false, error: "Only HR and managers edit the slate." };
  try {
    const snapshot = await updateStore((draft) => {
      const role = draft.roles.find((r) => r.id === roleId);
      const nominee = draft.people.find((p) => p.id === personId);
      if (!role || !nominee) throw new Error("Choose a chair and a person.");
      if (nominee.id === role.holderId) throw new Error("The person in the chair cannot be their own successor.");
      if (nominee.credentials.some((c) => c.status === "expired" || c.status === "missing")) {
        throw new Error(`${nominee.firstName} is blocked. An expired or missing credential cannot sit on a promotion slate.`);
      }
      const existing = role.successors.find((s) => s.personId === personId);
      if (existing) existing.note = note || existing.note;
      else role.successors.push({ personId, readiness: "ready_3_5", provisional: true, note: note || "Nominated. Readiness waits on an approved assessment." });
      appendAudit(draft, { actor: session.displayName, action: "SUCCESSOR_NOMINATED", entity: `role:${roleId}`, after: nominee.firstName });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) { return fail(error); }
}

export async function addRequirementAction(roleId: string, label: string, kind: "competency" | "qualification", required: string, weight: number) {
  const session = await actor();
  if (!canApproveSuccession(session.role)) return { ok: false, error: "HR sets the competency profile for a position." };
  const name = label.trim();
  if (name.length < 3) return { ok: false, error: "Name the requirement." };
  try {
    const snapshot = await updateStore((draft) => {
      const role = draft.roles.find((item) => item.id === roleId);
      if (!role) throw new Error("Choose a position.");
      const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40);
      role.requirements = role.requirements ?? [];
      if (role.requirements.some((item) => item.key === key)) throw new Error("That requirement is already on this position.");
      const levels: CompetencyLevel[] = ["basic", "intermediate", "advanced", "expert"];
      role.requirements.push({
        key,
        label: name,
        kind,
        required: kind === "qualification" ? "required" : (levels.includes(required as CompetencyLevel) ? required as CompetencyLevel : "intermediate"),
        weight: Math.min(80, Math.max(5, Math.round(weight || 15))),
      });
      appendAudit(draft, { actor: session.displayName, action: "REQUIREMENT_ADDED", entity: `role:${roleId}`, after: name });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) { return fail(error); }
}

export async function rateCompetencyAction(roleId: string, personId: string, key: string, level: CompetencyLevel) {
  const session = await actor();
  if (!can(session.role, "succession.edit")) return { ok: false, error: "Managers and HR record assessments." };
  const levels: CompetencyLevel[] = ["basic", "intermediate", "advanced", "expert"];
  if (!levels.includes(level)) return { ok: false, error: "Choose a level." };
  try {
    const snapshot = await updateStore((draft) => {
      const role = draft.roles.find((item) => item.id === roleId);
      const requirement = role?.requirements?.find((item) => item.key === key && item.kind === "competency");
      if (!role || !requirement) throw new Error("That competency is not on this position.");
      draft.competencyRatings = draft.competencyRatings ?? [];
      const existing = draft.competencyRatings.find((item) => item.personId === personId && item.roleId === roleId && item.key === key);
      const nextStatus: "draft" | "approved" = canApproveSuccession(session.role) ? "approved" : "draft";
      if (existing) {
        existing.level = level;
        existing.assessedOn = new Date().toISOString().slice(0, 10);
        existing.assessor = session.displayName;
        existing.status = nextStatus;
      } else {
        draft.competencyRatings.push({
          id: `rate-${Date.now()}-${key}`,
          personId,
          roleId,
          key,
          level,
          assessedOn: new Date().toISOString().slice(0, 10),
          assessor: session.displayName,
          status: nextStatus,
        });
      }
      appendAudit(draft, { actor: session.displayName, action: "COMPETENCY_RATED", entity: `role:${roleId}`, after: `${key} ${level}` });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) { return fail(error); }
}

export async function approveAssessmentAction(roleId: string, personId: string) {
  const session = await actor();
  if (!canApproveSuccession(session.role)) return { ok: false, error: "HR approves assessments. A manager can draft them." };
  try {
    const snapshot = await updateStore((draft) => {
      const role = draft.roles.find((item) => item.id === roleId);
      const person = draft.people.find((item) => item.id === personId);
      if (!role || !person) throw new Error("Choose a position and a person.");
      const needed = (role.requirements ?? []).filter((item) => item.kind === "competency");
      const ratings = (draft.competencyRatings ?? []).filter((item) => item.personId === personId && item.roleId === roleId);
      if (!needed.length || needed.some((item) => !ratings.some((rating) => rating.key === item.key))) {
        throw new Error("Rate every competency before approval.");
      }
      for (const rating of ratings) if (needed.some((item) => item.key === rating.key)) rating.status = "approved";
      const owner = draft.users.find((user) => user.personId === personId);
      if (owner) notice(draft, owner.id, "Assessment approved", `${role.title} competencies were approved.`, "/app/succession");
      appendAudit(draft, { actor: session.displayName, action: "ASSESSMENT_APPROVED", entity: `role:${roleId}`, after: person.firstName });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) { return fail(error); }
}

export async function applyReadinessAction(roleId: string, personId: string) {
  const session = await actor();
  if (!canApproveSuccession(session.role)) return { ok: false, error: "HR records readiness after the assessment is approved." };
  try {
    const snapshot = await updateStore((draft) => {
      const role = draft.roles.find((item) => item.id === roleId);
      const person = draft.people.find((item) => item.id === personId);
      if (!role || !person) throw new Error("Choose a position and a person.");
      const result = assessSuccessor(role, person, draft.competencyRatings ?? []);
      if (result.readiness === "not_assessed") throw new Error(result.reason);
      let row = role.successors.find((item) => item.personId === personId);
      if (!row) {
        row = { personId, readiness: "ready_3_5", note: "", provisional: true };
        role.successors.push(row);
      }
      row.readiness = result.readiness;
      row.provisional = false;
      row.note = result.reason;
      row.developmentPlan = result.gaps.map((gap) => `${gap.label}: ${gap.actual} → ${gap.required}`).join(". ");
      appendAudit(draft, { actor: session.displayName, action: "READINESS_RECORDED", entity: `role:${roleId}`, after: `${person.firstName} ${result.readiness}` });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) { return fail(error); }
}

export async function addDevelopmentPlanAction(roleId: string, personId: string, kind: DevelopmentPlan["kind"], title: string) {
  const session = await actor();
  if (!can(session.role, "succession.edit")) return { ok: false, error: "Managers and HR write development plans." };
  if (title.trim().length < 3) return { ok: false, error: "Name the development activity." };
  const snapshot = await updateStore((draft) => {
    draft.developmentPlans = draft.developmentPlans ?? [];
    draft.developmentPlans.unshift({
      id: `dp-${Date.now()}`,
      personId,
      roleId,
      kind,
      title: title.trim(),
      status: "planned",
      progress: 0,
    });
    const owner = draft.users.find((user) => user.personId === personId);
    if (owner) notice(draft, owner.id, "Development plan", title.trim(), "/app/succession");
    appendAudit(draft, { actor: session.displayName, action: "DEVELOPMENT_PLANNED", entity: `role:${roleId}`, after: title.trim() });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function advanceDevelopmentAction(id: string) {
  const session = await actor();
  if (!can(session.role, "succession.edit")) return { ok: false, error: "Managers and HR update development progress." };
  try {
    const snapshot = await updateStore((draft) => {
      const plan = (draft.developmentPlans ?? []).find((item) => item.id === id);
      if (!plan) throw new Error("That plan is gone.");
      plan.progress = Math.min(100, plan.progress + 25);
      plan.status = plan.progress >= 100 ? "completed" : "in_progress";
      appendAudit(draft, { actor: session.displayName, action: "DEVELOPMENT_UPDATED", entity: `plan:${id}`, after: `${plan.progress}%` });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) { return fail(error); }
}

export async function appointPersonAction(roleId: string, personId: string) {
  const session = await actor();
  if (!canApproveSuccession(session.role)) return { ok: false, error: "HR approves appointments. Readiness alone does not appoint anyone." };
  try {
    const snapshot = await updateStore((draft) => {
      const role = draft.roles.find((item) => item.id === roleId);
      const person = draft.people.find((item) => item.id === personId);
      if (!role || !person) throw new Error("Choose a position and a person.");
      const slate = role.successors.find((item) => item.personId === personId && !item.provisional);
      const result = assessSuccessor(role, person, draft.competencyRatings ?? []);
      if (!slate || slate.readiness !== "ready_now" || result.readiness !== "ready_now") {
        throw new Error("Only someone whose approved assessment is Ready now can be appointed.");
      }
      draft.appointments = draft.appointments ?? [];
      let appointment = draft.appointments.find((item) => item.roleId === roleId && item.status !== "appointed" && item.status !== "closed");
      if (!appointment) {
        appointment = { id: `apt-${Date.now()}`, roleId, status: "in_review", candidateIds: [], note: "Appointment review." };
        draft.appointments.unshift(appointment);
      }
      appointment.status = "appointed";
      appointment.appointedId = personId;
      appointment.candidateIds = Array.from(new Set([...appointment.candidateIds, personId]));
      appointment.note = `${person.firstName} ${person.lastName} appointed to ${role.title} after a Ready now assessment.`;
      role.holderId = personId;
      const owner = draft.users.find((user) => user.personId === personId);
      if (owner) notice(draft, owner.id, "Appointment", appointment.note, "/app/succession");
      appendAudit(draft, { actor: session.displayName, action: "APPOINTMENT_APPROVED", entity: `role:${roleId}`, after: person.firstName });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) { return fail(error); }
}

export async function addTransferAction(roleId: string, personId: string, task: string) {
  const session = await actor();
  if (!can(session.role, "succession.edit")) return { ok: false, error: "Knowledge transfer is edited by managers." };
  if (task.trim().length < 3) return { ok: false, error: "Name the task." };
  const snapshot = await updateStore((draft) => {
    draft.transfers.unshift({ id: `tt-${Date.now()}`, roleId, personId, task: task.trim(), done: false });
    appendAudit(draft, { actor: session.displayName, action: "TRANSFER_ADDED", entity: `role:${roleId}`, after: task });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function toggleTransferAction(id: string) {
  const session = await actor();
  if (!can(session.role, "succession.edit")) {
    return { ok: false, error: "Knowledge transfer tasks are updated by managers and HR." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      const task = draft.transfers.find((t) => t.id === id);
      if (!task) throw new Error("Task missing.");
      task.done = !task.done;
      appendAudit(draft, { actor: session.displayName, action: "TRANSFER_UPDATED", entity: `task:${id}`, after: task.done ? "done" : "open" });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function giveKudoAction(toId: string, badge: string, message: string, points: number) {
  const session = await actor();
  if (!session.personId) return { ok: false, error: "Recognition is given by a person, not a system account." };
  if (message.trim().length < 3) return { ok: false, error: "Say what they did." };
  const snapshot = await updateStore((draft) => {
    draft.kudos.unshift({ id: `ku-${Date.now()}`, toId, fromId: session.personId!, badge, message, points, at: new Date().toISOString() });
    const owner = draft.users.find((u) => u.personId === toId);
    if (owner) notice(draft, owner.id, "You were recognised", message, "/app/talent");
    appendAudit(draft, { actor: session.displayName, action: "RECOGNITION_GIVEN", entity: `person:${toId}`, after: badge });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function addDelegationAction(toId: string, start: string, end: string, scope: string) {
  const session = await actor();
  if (!can(session.role, "leave.approve") || !session.personId) return { ok: false, error: "Only an approver can delegate." };
  const snapshot = await updateStore((draft) => {
    draft.delegations.unshift({ id: `dg-${Date.now()}`, fromId: session.personId!, toId, start, end, scope });
    appendAudit(draft, { actor: session.displayName, action: "LEAVE_DELEGATED", entity: "delegation", after: scope });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function respondSurveyAction(surveyId: string, score: number, comment: string) {
  const session = await actor();
  if (!session.personId) return { ok: false, error: "Sign in as a person to answer." };
  const snapshot = await updateStore((draft) => {
    const survey = draft.surveys.find((s) => s.id === surveyId);
    if (!survey) throw new Error("Survey closed.");
    const mine = survey.responses.find((r) => r.personId === session.personId);
    if (mine) { mine.score = score; mine.comment = comment; }
    else survey.responses.push({ personId: session.personId!, score, comment });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function addWellbeingAction(kind: "pulse" | "indicator" | "anonymous", body: string) {
  const session = await actor();
  if (body.trim().length < 3) return { ok: false, error: "Write a little more." };
  const snapshot = await updateStore((draft) => {
    draft.wellbeing.unshift({ id: `w-${Date.now()}`, personId: kind === "anonymous" ? undefined : session.personId, kind, body, at: new Date().toISOString() });
    appendAudit(draft, { actor: kind === "anonymous" ? "Anonymous" : session.displayName, action: "WELLBEING_NOTED", entity: "wellbeing" });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

const PROMOTION_LETTER_MIME_RE = /^data:(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|image\/png|image\/jpeg|image\/webp|text\/plain);base64,[A-Za-z0-9+/=]+$/i;

export async function submitPromotionLetterAction(input: {
  personId?: string;
  toTitle: string;
  notes?: string;
  letterBody?: string;
  letterName?: string;
  letterDataUrl?: string;
  sendToEmployee?: boolean;
}) {
  const session = await actor();
  if (session.role === "institution_admin" || (!can(session.role, "appraisal.hr") && !can(session.role, "appraisal.finalize"))) {
    return { ok: false, error: "Only HR can issue and decide on promotion letters. Institution Administrators monitor operations." };
  }
  const toTitle = String(input.toTitle ?? "").trim();
  const notes = String(input.notes ?? "").trim().slice(0, 1000);
  const letterBody = String(input.letterBody ?? "").trim().slice(0, 12000);
  const letterName = input.letterName ? String(input.letterName).trim().slice(0, 160) : undefined;
  const letterDataUrl = input.letterDataUrl ? String(input.letterDataUrl).trim() : undefined;

  if (toTitle.length < 2 || toTitle.length > 140) {
    return { ok: false, error: "Enter the proposed promotion role or title (2–140 characters)." };
  }
  if (!letterBody && !letterDataUrl) {
    return { ok: false, error: "Attach a promotion letter file or write the promotion letter before submitting." };
  }
  if (letterBody && !letterDataUrl && letterBody.length < 10) {
    return { ok: false, error: "Please write at least 10 characters in the promotion letter or attach a document." };
  }
  if (letterDataUrl) {
    if (!letterName) {
      return { ok: false, error: "Attached promotion letter must have a file name." };
    }
    if (letterDataUrl.length > 4_800_000) {
      return { ok: false, error: "Promotion letter file is too large (max ~3.5 MB)." };
    }
    if (!PROMOTION_LETTER_MIME_RE.test(letterDataUrl)) {
      return { ok: false, error: "Unsupported file format. Upload PDF, DOC, DOCX, PNG, JPG, WEBP, or TXT." };
    }
  }

  try {
    const snapshot = await updateStore((draft) => {
      const targetPersonId = input.personId ? String(input.personId).trim() : "";
      if (!targetPersonId) {
        throw new Error("Select an employee for this promotion letter.");
      }
      const scoped = peopleInScope(draft, session);
      const target = scoped.find((p) => p.id === targetPersonId && p.status !== "separated");
      if (!target) {
        throw new Error("Employee record not found in your scope.");
      }

      const personKpis = draft.kpis.filter((k) => k.personId === target.id);
      const kpiScore = personKpis.length ? weightedScore(personKpis) : 0;
      const personAppraisal = draft.appraisals.find(
        (a) => a.personId === target.id && (a.finalScore ?? a.managerScore ?? a.selfScore) !== undefined,
      );
      const appraisalRaw = personAppraisal
        ? (personAppraisal.finalScore ?? personAppraisal.managerScore ?? personAppraisal.selfScore ?? 0)
        : 0;
      const readyNowBonus = draft.roles.some((r) =>
        r.successors.some((s) => s.personId === target.id && s.readiness === "ready_now" && !s.provisional),
      ) ? 8 : 0;
      let baseScore = target.potential === 3 ? 85 : target.potential === 2 ? 74 : 62;
      if (kpiScore > 0) baseScore = Math.round(kpiScore * 20);
      else if (appraisalRaw > 0) baseScore = Math.round(appraisalRaw > 5 ? appraisalRaw : appraisalRaw * 20);
      const eligibility = Math.max(40, Math.min(99, baseScore + readyNowBonus));

      const id = `pr-${Date.now()}-${randomBytes(2).toString("hex")}`;
      const submittedAt = new Date().toISOString();
      const summaryNote =
        notes ||
        (letterBody ? letterBody.slice(0, 220) : `Promotion letter attached: ${letterName}`);

      draft.promotions.unshift({
        id,
        personId: target.id,
        fromTitle: target.title || "Current Role",
        toTitle,
        eligibility,
        status: "pending",
        notes: summaryNote,
        letterName,
        letterDataUrl,
        letterBody: letterBody || undefined,
        submittedAt,
        submittedByUserId: session.id,
        sentToEmployeeAt: input.sendToEmployee !== false ? submittedAt : undefined,
      });

      if (input.sendToEmployee !== false) {
        const targetUser = draft.users.find((u) => u.personId === target.id && !u.blocked);
        if (targetUser && targetUser.id !== session.id) {
          notice(
            draft,
            targetUser.id,
            "Promotion Letter Received from HR",
            `${session.displayName} sent you an official promotion letter (${target.title || "Current Role"} → ${toTitle}). Open Career Progression to view and acknowledge.`,
            "/app/career?tab=promotions",
          );
        }
      }

      const approverIds = new Set<string>();
      for (const uid of superiorUserIdsForUnit(draft, target.unitId, {
        supervisorPersonId: target.supervisorId,
        excludeUserIds: [session.id],
      })) {
        approverIds.add(uid);
      }
      for (const u of draft.users) {
        if (!u.platformRole && !u.blocked && (u.role === "hr" || u.role === "institution_admin")) {
          approverIds.add(u.id);
        }
      }
      approverIds.delete(session.id);

      const personLabel = `${target.firstName} ${target.lastName}`.trim();
      for (const uid of approverIds) {
        notice(
          draft,
          uid,
          "Promotion Letter Submitted for Approval",
          `${personLabel} submitted a promotion letter (${target.title} → ${toTitle}) for review.`,
          "/app/talent?tab=promotions",
        );
      }

      appendAudit(draft, {
        actor: session.displayName,
        action: "PROMOTION_LETTER_SUBMITTED",
        entity: `promotion:${id}`,
        after: `${personLabel}: ${target.title} → ${toTitle}${letterName ? ` (${letterName})` : ""}`,
      });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function decidePromotionAction(id: string, status: "approved" | "declined") {
  const session = await actor();
  if (session.role === "institution_admin" || (!can(session.role, "appraisal.hr") && !can(session.role, "appraisal.finalize"))) {
    return { ok: false, error: "Promotions are approved exclusively by HR. Institution Administrators monitor operations." };
  }
  const snapshot = await updateStore((draft) => {
    const row = draft.promotions.find((p) => p.id === id);
    if (!row) throw new Error("Recommendation missing.");
    row.status = status;
    row.reviewedBy = session.displayName;
    row.reviewedAt = new Date().toISOString();
    const person = draft.people.find((p) => p.id === row.personId);
    if (status === "approved" && person && row.toTitle) {
      const today = new Date().toISOString().slice(0, 10);
      const unitName = draft.units.find((u) => u.id === person.unitId)?.name ?? draft.tenant.name;
      const history = Array.isArray(person.history) ? [...person.history] : [];
      if (history.length > 0 && !history[history.length - 1].to) {
        history[history.length - 1] = { ...history[history.length - 1], to: today };
      }
      history.push({ title: row.toTitle, unit: unitName, from: today });
      person.title = row.toTitle;
      person.history = history;
    }
    const notifyIds = new Set<string>();
    const owner = draft.users.find((u) => u.personId === row.personId && !u.blocked);
    if (owner) notifyIds.add(owner.id);
    if (row.submittedByUserId) notifyIds.add(row.submittedByUserId);
    notifyIds.delete(session.id);
    for (const uid of notifyIds) {
      notice(
        draft,
        uid,
        status === "approved" ? "Promotion Approved" : "Promotion Declined",
        `Your promotion request (${row.fromTitle} → ${row.toTitle}) was ${status} by ${session.displayName}.`,
        "/app/career?tab=promotions",
      );
    }
    appendAudit(draft, { actor: session.displayName, action: status === "approved" ? "PROMOTION_APPROVED" : "PROMOTION_DECLINED", entity: `promotion:${id}`, after: `${row.fromTitle} → ${row.toTitle}` });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function sendPromotionLetterToEmployeeAction(promotionId: string) {
  const session = await actor();
  if (session.role === "institution_admin" || (!can(session.role, "appraisal.hr") && !can(session.role, "appraisal.finalize"))) {
    return { ok: false as const, error: "Only HR can send promotion letters to employees." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      const row = draft.promotions.find((p) => p.id === promotionId);
      if (!row) throw new Error("Promotion letter not found.");
      const target = draft.people.find((p) => p.id === row.personId);
      if (!target) throw new Error("Employee record not found.");
      row.sentToEmployeeAt = new Date().toISOString();
      const targetUser = draft.users.find((u) => u.personId === target.id && !u.blocked);
      if (targetUser) {
        notice(
          draft,
          targetUser.id,
          "Official Promotion Letter from HR",
          `${session.displayName} sent your promotion letter (${row.fromTitle} → ${row.toTitle}). Open Career Progression to review and acknowledge.`,
          "/app/career?tab=promotions",
        );
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: "PROMOTION_LETTER_SENT",
        entity: `promotion:${row.id}`,
        after: `Sent promotion letter to ${target.firstName} ${target.lastName} (${row.fromTitle} → ${row.toTitle})`,
      });
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function acknowledgePromotionLetterAction(promotionId: string) {
  const session = await actor();
  try {
    const snapshot = await updateStore((draft) => {
      const row = draft.promotions.find((p) => p.id === promotionId);
      if (!row) throw new Error("Promotion letter not found.");
      if (row.personId !== session.personId) {
        throw new Error("You can only acknowledge your own promotion letter.");
      }
      row.employeeAcknowledgedAt = new Date().toISOString();
      for (const u of draft.users) {
        if (!u.platformRole && !u.blocked && (u.role === "hr" || u.role === "institution_admin")) {
          notice(
            draft,
            u.id,
            "Promotion Letter Acknowledged",
            `${session.displayName} acknowledged receipt of their promotion letter (${row.fromTitle} → ${row.toTitle}).`,
            "/app/career?tab=promotions",
          );
        }
      }
      appendAudit(draft, {
        actor: session.displayName,
        action: "PROMOTION_LETTER_ACKNOWLEDGED",
        entity: `promotion:${row.id}`,
        after: `Employee acknowledged promotion (${row.fromTitle} → ${row.toTitle})`,
      });
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function importHistoricalReportAction(input: {
  title: string;
  fileName: string;
  fileFormat: string;
  sheetName?: string;
  reportYear?: number;
  detectedYears: number[];
  rowCount: number;
  headers: string[];
  columnsMeta: Snapshot["importedReports"] extends (infer T)[] | undefined
    ? T extends { columnsMeta: infer C }
      ? C
      : never
    : never;
  rows: Record<string, string>[];
  insights: string[];
  notes?: string;
}) {
  const session = await actor();
  if (
    !can(session.role, "insights.view") &&
    !can(session.role, "people.import") &&
    session.role !== "institution_admin" &&
    session.role !== "hr"
  ) {
    return { ok: false as const, error: "Only administrators, HR, or managers can import historical reports." };
  }
  const title = String(input.title ?? "").trim().slice(0, 160);
  const fileName = String(input.fileName ?? "").trim().slice(0, 180);
  if (!title || !fileName) {
    return { ok: false as const, error: "Provide a report title and file name." };
  }
  if (!Array.isArray(input.headers) || input.headers.length === 0) {
    return { ok: false as const, error: "No columns could be detected in that file." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      const list = draft.importedReports ?? [];
      const id = `rep-${Date.now()}-${randomBytes(3).toString("hex")}`;
      const safeHeaders = input.headers.slice(0, 120).map((h) => String(h).slice(0, 120));
      const safeRows = (input.rows ?? []).slice(0, 1500).map((r) => {
        const clean: Record<string, string> = {};
        for (const h of safeHeaders) {
          clean[h] = String(r?.[h] ?? "").slice(0, 500);
        }
        return clean;
      });
      const safeYear =
        typeof input.reportYear === "number" && input.reportYear >= 1980 && input.reportYear <= 2040
          ? Math.round(input.reportYear)
          : undefined;
      list.unshift({
        id,
        title,
        fileName,
        fileFormat: String(input.fileFormat || "csv").slice(0, 32),
        sheetName: input.sheetName ? String(input.sheetName).slice(0, 80) : undefined,
        reportYear: safeYear,
        detectedYears: Array.isArray(input.detectedYears)
          ? input.detectedYears.filter((y) => Number.isInteger(y) && y >= 1980 && y <= 2040).slice(0, 10)
          : [],
        rowCount: safeRows.length,
        headers: safeHeaders,
        columnsMeta: Array.isArray(input.columnsMeta) ? input.columnsMeta.slice(0, 120) : [],
        rows: safeRows,
        insights: Array.isArray(input.insights) ? input.insights.map((s) => String(s).slice(0, 300)).slice(0, 12) : [],
        uploadedBy: session.displayName,
        uploadedAt: new Date().toISOString(),
        notes: input.notes ? String(input.notes).trim().slice(0, 600) : undefined,
      });
      draft.importedReports = list;
      appendAudit(draft, {
        actor: session.displayName,
        action: "HISTORICAL_REPORT_IMPORTED",
        entity: `report:${id}`,
        after: `${title} (${fileName}, ${safeRows.length} rows, ${safeHeaders.length} columns${safeYear ? `, year ${safeYear}` : ""})`,
      });
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteImportedReportAction(reportId: string) {
  const session = await actor();
  if (session.role !== "institution_admin" && session.role !== "hr" && !can(session.role, "org.settings")) {
    return { ok: false as const, error: "Only administrators or HR can delete imported reports." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      const existing = (draft.importedReports ?? []).find((r) => r.id === reportId);
      if (!existing) throw new Error("Imported report not found.");
      draft.importedReports = (draft.importedReports ?? []).filter((r) => r.id !== reportId);
      appendAudit(draft, {
        actor: session.displayName,
        action: "HISTORICAL_REPORT_DELETED",
        entity: `report:${reportId}`,
        after: `${existing.title} (${existing.fileName})`,
      });
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function updateAuditAccessAction(userIds: string[]) {
  const session = await actor();
  if (session.role !== "institution_admin" && session.role !== "hr") {
    return { ok: false as const, error: "Only Institution Administrators or HR can manage audit access." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      const validIds = new Set(
        draft.users.filter((u) => !u.platformRole && !u.blocked).map((u) => u.id),
      );
      const nextIds = [...new Set(userIds.filter((id) => validIds.has(id)))];
      if (!draft.tenant.settings) {
        draft.tenant.settings = {
          type: "Organisation",
          industry: draft.tenant.sectorLabel || "Enterprise",
          contactEmail: "",
          contactPhone: "",
          locations: ["Headquarters"],
          financialYearStart: "01-01",
          planningPeriod: resolveAutoPlanningPeriod(undefined),
          approvalOwner: "executive",
          retentionYears: 7,
          assessmentMethod: "Evidence-based position readiness assessment.",
        };
      }
      draft.tenant.settings.auditAccessUserIds = nextIds;
      const names = nextIds
        .map((id) => draft.users.find((u) => u.id === id)?.displayName || id)
        .join(", ");
      appendAudit(draft, {
        actor: session.displayName,
        action: "AUDIT_ACCESS_UPDATED",
        entity: `org:${draft.tenant.id}`,
        after: nextIds.length ? `Granted audit access to: ${names}` : "Cleared delegated audit access list",
      });
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function moveNineBoxAction(personId: string, performance: "low" | "medium" | "high", potential: "low" | "medium" | "high") {
  const session = await actor();
  if (!can(session.role, "succession.edit")) return { ok: false, error: "The 9-box is moved by HR and managers." };
  const snapshot = await updateStore((draft) => {
    const box = draft.nineBox.find((b) => b.personId === personId);
    if (!box) draft.nineBox.push({ personId, performance, potential, note: "Placed in a live review." });
    else { box.performance = performance; box.potential = potential; }
    appendAudit(draft, { actor: session.displayName, action: "NINE_BOX_MOVED", entity: `person:${personId}`, after: `${performance}/${potential}` });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

export async function addGoalAction(title: string, pillar: string) {
  const session = await actor();
  if (!session.personId) return { ok: false, error: "Goals belong to a person." };
  const snapshot = await updateStore((draft) => {
    draft.goals.unshift({ id: `g-${Date.now()}`, personId: session.personId!, title, pillar, category: "LEARNING_GROWTH", year: 2026, status: "active" });
    appendAudit(draft, { actor: session.displayName, action: "GOAL_CREATED", entity: "goal", after: title });
  });
  return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
}

function canInvite(role: Role) {
  return can(role, "invites.manage") || can(role, "people.edit");
}

export async function inviteDirectoryAction(input: { unitId?: string; audience: "workforce" | Role; origin?: string }) {
  const session = await actor();
  if (!canInvite(session.role)) return { ok: false, error: "You cannot send invitations from this role." };
  const audience = input.audience;
  if (audience !== "workforce" && !STAFF_ROLES.includes(audience)) return { ok: false, error: "Choose the whole workforce or one role." };
  let prepared = 0;
  let skipped = 0;
  const preparedRows: { id: string; email: string; token: string; role: Role; title?: string; personName: string }[] = [];
  try {
    const snapshot = await updateStore((draft) => {
      const managed = managedUnitIds(draft, session);
      let unitIds: Set<string> | null = managed;
      if (input.unitId) {
        if (managed && !managed.has(input.unitId)) throw new Error("That part of the institution is outside your view.");
        unitIds = unitTreeIds(draft, input.unitId);
        if (managed) unitIds = new Set([...unitIds].filter((id) => managed.has(id)));
      }
      const people = draft.people.filter((row) => {
        if (row.status === "separated") return false;
        if (unitIds && !unitIds.has(row.unitId)) return false;
        return matchesInviteAudience(row, audience);
      });
      if (!people.length) throw new Error("Nobody in that selection is waiting in the directory.");
      draft.invites ??= [];
      const now = new Date().toISOString();
      const seenEmails = new Set<string>();
      for (const row of people) {
        const email = row.email.trim().toLowerCase();
        if (!isValidEmail(email) || seenEmails.has(email)) {
          skipped += 1;
          continue;
        }
        seenEmails.add(email);
        const existingUser = draft.users.find((user) => user.email.toLowerCase() === email || user.personId === row.id);
        if (existingUser && !existingUser.blocked) {
          skipped += 1;
          continue;
        }
        const personName = `${row.firstName} ${row.lastName}`.trim();
        const pending = draft.invites.find((invite) => invite.email.toLowerCase() === email && invite.status === "pending");
        if (pending) {
          pending.role = row.role === "institution_admin" || row.role === "auditor" || row.role === "super_admin" ? "employee" : row.role;
          pending.unitId = row.unitId;
          pending.supervisorId = row.supervisorId;
          pending.title = row.title;
          prepared += 1;
          preparedRows.push({ id: pending.id, email, token: pending.token, role: pending.role, title: pending.title, personName });
          continue;
        }
        const role = STAFF_ROLES.includes(row.role) ? row.role : "employee";
        const token = randomBytes(9).toString("hex");
        const id = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        draft.invites.unshift({
          id,
          token,
          email,
          role,
          unitId: row.unitId,
          supervisorId: row.supervisorId,
          title: row.title,
          status: "pending",
          createdAt: now,
        });
        prepared += 1;
        preparedRows.push({ id, email, token, role, title: row.title, personName });
      }
      if (!prepared) throw new Error("Everyone in that selection already has an open account.");
      appendAudit(draft, { actor: session.displayName, action: "INVITES_FROM_DIRECTORY", entity: "people", after: `${prepared} from ${audience}` });
    });

    // Automatically dispatch personalized emails to every employee immediately whenever institution email is configured
    let emailed = 0;
    let failed = 0;
    let sentEmails: string[] = [];
    let failedEmails: string[] = [];
    let failures: { email: string; reason: string }[] = [];
    let fromEmail = "";
    let durationMs = 0;
    let mailReady = false;
    let finalSnapshot = snapshot;
    const origin = canonicalAppOrigin();
    if (origin && preparedRows.length > 0) {
      try {
        const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name;
        const defaults = { senderName: orgName, contactEmail: snapshot.tenant.settings?.contactEmail || "" };
        const instScopeKey = institutionMailScopeKey(snapshot.tenant.id);
        const mailCfg = await getPublicMailConfig(instScopeKey, "institution", defaults);
        mailReady = mailCfg.ready;
        fromEmail = mailCfg.effectiveFrom;
        if (mailCfg.ready) {
          const pack = getPack(snapshot.tenant.packSlug);
          const batch = await sendBatchMailForScope({
            scopeKey: instScopeKey,
            scope: "institution",
            sentBy: session.displayName,
            defaults,
            items: preparedRows.map((row) => {
              const content = buildInviteEmail({
                orgName,
                inviteUrl: `${origin}/join/${row.token}`,
                roleLabel: pack.roleTitles[row.role] ?? row.role,
                title: row.title,
                personName: row.personName,
              });
              return { to: row.email, subject: content.subject, html: content.html, text: content.text };
            }),
          });
          emailed = batch.sent;
          failed = batch.failed;
          sentEmails = batch.sentEmails;
          failedEmails = batch.failedEmails;
          failures = batch.failures;
          fromEmail = batch.fromEmail || fromEmail;
          durationMs = batch.durationMs;

          if (batch.sent > 0) {
            const sentSet = new Set(batch.sentEmails.map((e) => e.toLowerCase()));
            const preparedIdSet = new Set(preparedRows.map((r) => r.id));
            finalSnapshot = await updateStore((draft) => {
              const sentNow = new Date().toISOString();
              for (const inv of draft.invites ?? []) {
                if (preparedIdSet.has(inv.id) && inv.status === "pending" && sentSet.has(inv.email.toLowerCase())) {
                  inv.sentAt = sentNow;
                }
              }
            });
          }
        }
      } catch {
        // Non-blocking: invite links are already prepared and saved.
      }
    }

    return {
      ok: true,
      snapshot: sanitizeSnapshotForClient(finalSnapshot, session),
      total: preparedRows.length,
      prepared,
      skipped,
      emailed,
      failed,
      sentEmails,
      failedEmails,
      failures,
      fromEmail,
      durationMs,
      mailReady,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function updatePersonAction(input: {
  personId: string;
  firstName?: string;
  lastName?: string;
  ghanaCardNumber?: string;
  dateOfBirth?: string;
  sex?: PersonSex | "";
  title?: string;
  email?: string;
  phone?: string;
  role?: Role;
  status?: "active" | "probation" | "leave" | "separated";
  potential?: 1 | 2 | 3;
  skills?: string[];
  supervisorId?: string;
}) {
  const session = await actor();
  if (!can(session.role, "people.edit") && !can(session.role, "people.import") && !can(session.role, "org.manage")) {
    return { ok: false, error: "You cannot edit employee profiles from this role." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      const target = draft.people.find((p) => p.id === input.personId);
      if (!target) throw new Error("Employee not found in the directory.");
      const visible = peopleInScope(draft, session).some((row) => row.id === target.id);
      if (!visible) throw new Error("That employee is outside your authorized scope.");

      if (input.firstName?.trim()) target.firstName = input.firstName.trim();
      if (input.lastName !== undefined) target.lastName = input.lastName.trim();
      if (input.ghanaCardNumber !== undefined) {
        const cleanCard = normalizeGhanaCard(input.ghanaCardNumber);
        if (cleanCard) {
          if (!GHANA_CARD_REGEX.test(cleanCard)) {
            throw new Error("Enter a valid Ghana Card number in the format GHA-123456789-0.");
          }
          const cardConflict = draft.people.find(
            (p) => p.id !== target.id && p.status !== "separated" && p.ghanaCardNumber?.toUpperCase() === cleanCard,
          );
          if (cardConflict) {
            throw new Error(`Another active employee (${cardConflict.firstName} ${cardConflict.lastName}) already uses Ghana Card ${cleanCard}.`);
          }
          target.ghanaCardNumber = cleanCard;
        } else {
          target.ghanaCardNumber = undefined;
        }
      }
      if (input.sex !== undefined) {
        target.sex = input.sex === "male" || input.sex === "female" ? input.sex : undefined;
      }
      if (input.dateOfBirth !== undefined) {
        const cleanDob = input.dateOfBirth.trim().slice(0, 10);
        if (!cleanDob) {
          target.dateOfBirth = undefined;
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDob)) {
          target.dateOfBirth = cleanDob;
        } else {
          throw new Error("Enter a valid Date of Birth (YYYY-MM-DD).");
        }
      }
      if (input.title?.trim()) target.title = input.title.trim();
      if (input.phone !== undefined) target.phone = input.phone.trim() || undefined;
      if (input.email?.trim()) {
        const nextEmail = input.email.trim().toLowerCase();
        if (!isValidEmail(nextEmail)) throw new Error("Enter a valid email address.");
        const conflict = draft.people.find((p) => p.id !== target.id && p.status !== "separated" && p.email.toLowerCase() === nextEmail);
        if (conflict) throw new Error("Another active employee already uses that email address.");
        // Purge any legacy separated employee row holding this email so the DB unique constraint never collides
        const staleSeparatedIds = draft.people
          .filter((p) => p.id !== target.id && p.status === "separated" && p.email.trim().toLowerCase() === nextEmail)
          .map((p) => p.id);
        for (const staleId of staleSeparatedIds) {
          purgePersonFromDraft(draft, staleId, session.id);
        }
        target.email = nextEmail;
      }
      if (input.role && STAFF_ROLES.includes(input.role)) {
        if (input.role !== target.role) {
          if (target.id === session.personId && session.role !== "institution_admin") {
            throw new Error("You cannot change your own role.");
          }
          if (!canAssignRole(session.role, input.role)) {
            throw new Error(`Your role cannot assign the "${input.role.replaceAll("_", " ")}" role.`);
          }
          if ((target.role === "institution_admin" || target.role === "hr") && session.role !== "institution_admin") {
            throw new Error("Only an Institution Admin can change executive or HR roles.");
          }
          target.role = input.role;
        }
      }
      if (input.status && ["active", "probation", "leave", "separated"].includes(input.status)) {
        target.status = input.status;
      }
      if (input.potential && [1, 2, 3].includes(input.potential)) {
        target.potential = input.potential;
        target.leadershipPotential = input.potential === 3 ? "high" : input.potential === 2 ? "medium" : "low";
      }
      if (input.skills) {
        target.skills = input.skills.map((s) => s.trim()).filter(Boolean);
      }
      if (input.supervisorId !== undefined) {
        if (!input.supervisorId) {
          target.supervisorId = undefined;
          target.reviewerId = undefined;
        } else if (input.supervisorId !== target.id && draft.people.some((p) => p.id === input.supervisorId && p.status !== "separated")) {
          target.supervisorId = input.supervisorId;
          target.reviewerId = input.supervisorId;
        }
      }

      // Keep linked User account synchronized
      const linkedUser = draft.users.find((u) => u.personId === target.id);
      if (linkedUser) {
        linkedUser.displayName = `${target.firstName} ${target.lastName}`.trim();
        linkedUser.email = target.email;
        if (input.sex !== undefined) {
          linkedUser.sex = target.sex;
        }
        if (target.role !== "super_admin" && linkedUser.role !== target.role) {
          linkedUser.role = target.role;
          linkedUser.sessionVersion = (linkedUser.sessionVersion ?? 0) + 1;
        }
        if (target.status === "separated") {
          linkedUser.blocked = true;
          linkedUser.blockedReason = "Separated from institution";
          linkedUser.sessionVersion = (linkedUser.sessionVersion ?? 0) + 1;
        } else if (linkedUser.blocked && linkedUser.blockedReason?.toLowerCase().includes("removed")) {
          linkedUser.blocked = false;
          linkedUser.blockedReason = undefined;
        }
      }

      syncOrgRelationships(draft);
      appendAudit(draft, {
        actor: session.displayName,
        action: "PERSON_PROFILE_UPDATED",
        entity: `person:${target.id}`,
        after: `${target.firstName} ${target.lastName} · ${target.title} (${target.role}, ${target.status})`,
      });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function updateProfileAction(input: {
  displayName?: string;
  sex?: PersonSex | "";
  phone?: string;
  skills?: string[];
  avatarDataUrl?: string;
  currentPassword?: string;
  nextPassword?: string;
}) {
  const session = await actor();
  const name = input.displayName?.trim();
  if (name && name.length < 2) return { ok: false, error: "Use the name people should see." };
  if (input.avatarDataUrl) {
    const imgCheck = validateImageDataUrl(input.avatarDataUrl, "Profile photo", 380_000);
    if (!imgCheck.ok) return { ok: false, error: imgCheck.error };
  }
  const currentStore = await readStore();
  const minPass = Math.max(6, resolvePlatformConfig(currentStore.platformConfig).passwordMinLength || 8);
  if (input.nextPassword && input.nextPassword.length < minPass) {
    return { ok: false, error: `The new password needs at least ${minPass} characters.` };
  }
  try {
    const snapshot = await updateStore((draft) => {
      const account = draft.users.find((user) => user.id === session.id);
      if (!account) throw new Error("Account missing.");
      if (input.nextPassword) {
        if (!input.currentPassword || !verifyPassword(input.currentPassword, account.passwordHash)) throw new Error("The current password does not match.");
        account.passwordHash = hashPassword(input.nextPassword);
        account.sessionVersion = (account.sessionVersion ?? 0) + 1;
      }
      const linked = draft.people.find((row) => row.id === account.personId);
      if (name) {
        account.displayName = name;
        if (linked) {
          const parts = name.split(/\s+/);
          linked.firstName = parts[0] ?? linked.firstName;
          linked.lastName = parts.slice(1).join(" ") || linked.lastName;
        }
      }
      if (input.sex !== undefined) {
        const nextSex = input.sex === "male" || input.sex === "female" ? input.sex : undefined;
        account.sex = nextSex;
        if (linked) linked.sex = nextSex;
      }
      if (linked && input.phone !== undefined) {
        linked.phone = input.phone.trim() || undefined;
      }
      if (linked && input.skills !== undefined) {
        linked.skills = input.skills.map((s) => s.trim()).filter(Boolean);
      }
      if (input.avatarDataUrl) {
        account.avatarDataUrl = input.avatarDataUrl;
        if (linked) linked.avatarDataUrl = input.avatarDataUrl;
      }
      syncOrgRelationships(draft);
      appendAudit(draft, { actor: account.displayName, action: "PROFILE_UPDATED", entity: `user:${account.id}` });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export type MfaStatePatch = {
  userId: string;
  mfaEnabled: boolean;
  hasMfaSecret: boolean;
  mfaBackupCodeCount: number;
};

export async function beginMfaSetupAction() {
  try {
    const session = await actor();
    let email = "";
    let username = "";
    let isPlatform = false;
    let orgName = "";

    if (isDatabaseConfigured()) {
      const ctx = await readUserMfaContextFromPg(session.id);
      if (!ctx) return { ok: false as const, error: "Account not found." };
      email = ctx.email;
      username = ctx.username;
      isPlatform = Boolean(ctx.platformRole);
      orgName = ctx.orgName || "";
    } else {
      const snapshot = await readStore();
      const account = snapshot.users.find((user) => user.id === session.id);
      if (!account) return { ok: false as const, error: "Account not found." };
      email = account.email;
      username = account.username;
      isPlatform = Boolean(account.platformRole);
      orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name || "";
    }

    const secret = generateTotpSecret();
    const issuer = isPlatform
      ? "Workforce Development & Continuity"
      : (orgName || "Workforce Development & Continuity");
    const otpauthUri = buildOtpAuthUri({
      secret,
      accountName: email || username,
      issuer,
    });
    const qrDataUrl = qrToSvgDataUrl(otpauthUri);
    return {
      ok: true as const,
      secret,
      formattedSecret: formatTotpSecret(secret),
      otpauthUri,
      qrDataUrl,
      issuer,
      accountName: email || username,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function enableMfaAction(input: { secret: string; code?: string; password?: string }) {
  try {
    const session = await actor();
    const cleanSecret = input.secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
    if (cleanSecret.length < 16) {
      return { ok: false as const, error: "Start authenticator setup again to generate a valid setup key." };
    }
    const cleanCode = normalizeOtpInput(input.code ?? "");
    const backupCodes = generateBackupCodes(6);

    if (isDatabaseConfigured()) {
      const ctx = await readUserMfaContextFromPg(session.id);
      if (!ctx) return { ok: false as const, error: "Account not found." };
      const verifiedByCode = cleanCode.length === 6 && verifyTotpCode(cleanSecret, cleanCode);
      const verifiedByPassword = Boolean(input.password && verifyPassword(input.password, ctx.passwordHash));
      if (!verifiedByCode && !verifiedByPassword) {
        if (cleanCode) {
          return {
            ok: false as const,
            error: "That 6-digit authenticator code did not match. Check your app clock or enter your account password.",
          };
        }
        return {
          ok: false as const,
          error: "Enter the 6-digit code from your authenticator app, or confirm with your account password.",
        };
      }
      await updateUserMfaInPg({
        userId: ctx.id,
        mfaEnabled: true,
        mfaSecret: cleanSecret,
        mfaBackupCodes: backupCodes,
        actorName: ctx.displayName,
        isPlatform: Boolean(ctx.platformRole),
        organizationId: ctx.organizationId,
        auditAction: ctx.platformRole ? "PLATFORM_MFA_ENABLED" : "MFA_ENABLED",
        auditAfter: "Authenticator verification enabled",
      });
      const mfaState: MfaStatePatch = {
        userId: ctx.id,
        mfaEnabled: true,
        hasMfaSecret: true,
        mfaBackupCodeCount: backupCodes.length,
      };
      return { ok: true as const, backupCodes, mfaState };
    }

    const snapshot = await updateStore((draft) => {
      const account = draft.users.find((user) => user.id === session.id);
      if (!account) throw new Error("Account not found.");
      const verifiedByCode = cleanCode.length === 6 && verifyTotpCode(cleanSecret, cleanCode);
      const verifiedByPassword = Boolean(input.password && verifyPassword(input.password, account.passwordHash));
      if (!verifiedByCode && !verifiedByPassword) {
        if (cleanCode) {
          throw new Error("That 6-digit authenticator code did not match. Check your app clock or enter your account password.");
        }
        throw new Error("Enter the 6-digit code from your authenticator app, or confirm with your account password.");
      }
      account.mfaEnabled = true;
      account.mfaSecret = cleanSecret;
      account.mfaBackupCodes = backupCodes;
      appendAudit(draft, {
        actor: account.displayName,
        action: account.platformRole ? "PLATFORM_MFA_ENABLED" : "MFA_ENABLED",
        entity: `user:${account.id}`,
        after: "Authenticator verification enabled",
      });
    });
    const mfaState: MfaStatePatch = {
      userId: session.id,
      mfaEnabled: true,
      hasMfaSecret: true,
      mfaBackupCodeCount: backupCodes.length,
    };
    return {
      ok: true as const,
      backupCodes,
      mfaState,
      snapshot: sanitizeSnapshotForClient(
        session.role === "super_admin" ? redactForPlatform(snapshot, session.id) : snapshot,
        session,
      ),
    };
  } catch (error) {
    return fail(error);
  }
}

export async function disableMfaAction(input: { password: string }) {
  try {
    const session = await actor();

    if (isDatabaseConfigured()) {
      const ctx = await readUserMfaContextFromPg(session.id);
      if (!ctx) return { ok: false as const, error: "Account not found." };
      if (!input.password || !verifyPassword(input.password, ctx.passwordHash)) {
        return { ok: false as const, error: "Enter your current password to disable authenticator verification." };
      }
      await updateUserMfaInPg({
        userId: ctx.id,
        mfaEnabled: false,
        mfaSecret: undefined,
        mfaBackupCodes: undefined,
        actorName: ctx.displayName,
        isPlatform: Boolean(ctx.platformRole),
        organizationId: ctx.organizationId,
        auditAction: ctx.platformRole ? "PLATFORM_MFA_DISABLED" : "MFA_DISABLED",
        auditAfter: "Authenticator verification disabled",
      });
      const mfaState: MfaStatePatch = {
        userId: ctx.id,
        mfaEnabled: false,
        hasMfaSecret: false,
        mfaBackupCodeCount: 0,
      };
      return { ok: true as const, mfaState };
    }

    const snapshot = await updateStore((draft) => {
      const account = draft.users.find((user) => user.id === session.id);
      if (!account) throw new Error("Account not found.");
      if (!input.password || !verifyPassword(input.password, account.passwordHash)) {
        throw new Error("Enter your current password to disable authenticator verification.");
      }
      account.mfaEnabled = false;
      account.mfaSecret = undefined;
      account.mfaBackupCodes = undefined;
      appendAudit(draft, {
        actor: account.displayName,
        action: account.platformRole ? "PLATFORM_MFA_DISABLED" : "MFA_DISABLED",
        entity: `user:${account.id}`,
        after: "Authenticator verification disabled",
      });
    });
    const mfaState: MfaStatePatch = {
      userId: session.id,
      mfaEnabled: false,
      hasMfaSecret: false,
      mfaBackupCodeCount: 0,
    };
    return {
      ok: true as const,
      mfaState,
      snapshot: sanitizeSnapshotForClient(
        session.role === "super_admin" ? redactForPlatform(snapshot, session.id) : snapshot,
        session,
      ),
    };
  } catch (error) {
    return fail(error);
  }
}

export async function regenerateBackupCodesAction(input: { password: string }) {
  try {
    const session = await actor();
    const backupCodes = generateBackupCodes(6);

    if (isDatabaseConfigured()) {
      const ctx = await readUserMfaContextFromPg(session.id);
      if (!ctx || !ctx.mfaEnabled) return { ok: false as const, error: "Enable authenticator verification first." };
      if (!input.password || !verifyPassword(input.password, ctx.passwordHash)) {
        return { ok: false as const, error: "Enter your current password to generate new recovery codes." };
      }
      const existingSecret = typeof ctx.prefs.__mfaSecret === "string" ? ctx.prefs.__mfaSecret : undefined;
      if (!existingSecret) return { ok: false as const, error: "Enable authenticator verification first." };
      await updateUserMfaInPg({
        userId: ctx.id,
        mfaEnabled: true,
        mfaSecret: existingSecret,
        mfaBackupCodes: backupCodes,
        actorName: ctx.displayName,
        isPlatform: Boolean(ctx.platformRole),
        organizationId: ctx.organizationId,
        auditAction: ctx.platformRole ? "PLATFORM_MFA_CODES_ROTATED" : "MFA_CODES_ROTATED",
      });
      const mfaState: MfaStatePatch = {
        userId: ctx.id,
        mfaEnabled: true,
        hasMfaSecret: true,
        mfaBackupCodeCount: backupCodes.length,
      };
      return { ok: true as const, backupCodes, mfaState };
    }

    const snapshot = await updateStore((draft) => {
      const account = draft.users.find((user) => user.id === session.id);
      if (!account || !account.mfaEnabled) throw new Error("Enable authenticator verification first.");
      if (!input.password || !verifyPassword(input.password, account.passwordHash)) {
        throw new Error("Enter your current password to generate new recovery codes.");
      }
      account.mfaBackupCodes = backupCodes;
      appendAudit(draft, {
        actor: account.displayName,
        action: account.platformRole ? "PLATFORM_MFA_CODES_ROTATED" : "MFA_CODES_ROTATED",
        entity: `user:${account.id}`,
      });
    });
    const mfaState: MfaStatePatch = {
      userId: session.id,
      mfaEnabled: true,
      hasMfaSecret: true,
      mfaBackupCodeCount: backupCodes.length,
    };
    return {
      ok: true as const,
      backupCodes,
      mfaState,
      snapshot: sanitizeSnapshotForClient(
        session.role === "super_admin" ? redactForPlatform(snapshot, session.id) : snapshot,
        session,
      ),
    };
  } catch (error) {
    return fail(error);
  }
}

const EMPLOYEE_CV_MIME_RE =
  /^data:(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|image\/png|image\/jpeg|image\/webp|text\/plain);base64,[A-Za-z0-9+/=]+$/i;

export async function uploadEmployeeCvAction(input: {
  personId?: string;
  fileName: string;
  dataUrl: string;
  mimeType?: string;
  remove?: boolean;
}) {
  const session = await actor();
  try {
    const snapshot = await updateStore((draft) => {
      const targetId = input.personId?.trim() || session.personId || "";
      if (!targetId) throw new Error("Employee record not found.");
      const isSelf = Boolean(session.personId && session.personId === targetId);
      const canManageOthers =
        can(session.role, "people.edit") ||
        can(session.role, "people.import") ||
        session.role === "institution_admin" ||
        session.role === "hr";
      if (!isSelf && !canManageOthers) {
        throw new Error("You can only upload or update your own CV.");
      }
      const target = draft.people.find((p) => p.id === targetId);
      if (!target) throw new Error("Employee not found in the directory.");

      if (input.remove) {
        const oldName = target.cvFileName || "CV";
        target.cvFileName = undefined;
        target.cvDataUrl = undefined;
        target.cvMimeType = undefined;
        target.cvUploadedAt = undefined;
        appendAudit(draft, {
          actor: session.displayName,
          action: "EMPLOYEE_CV_REMOVED",
          entity: `person:${target.id}`,
          after: `Removed CV (${oldName}) for ${target.firstName} ${target.lastName}`,
        });
        return;
      }

      const fileName = String(input.fileName ?? "").trim().slice(0, 180);
      const dataUrl = String(input.dataUrl ?? "").trim();
      if (!fileName || !dataUrl) throw new Error("Choose a CV file to upload.");
      if (dataUrl.length > 5_600_000) {
        throw new Error("CV file is too large (maximum ~4 MB).");
      }
      if (!EMPLOYEE_CV_MIME_RE.test(dataUrl)) {
        throw new Error("Unsupported CV format. Please upload PDF, DOC, DOCX, PNG, JPG, or TXT.");
      }
      const mimeMatch = /^data:([^;]+);base64,/i.exec(dataUrl);
      target.cvFileName = fileName;
      target.cvDataUrl = dataUrl;
      target.cvMimeType = input.mimeType?.trim() || mimeMatch?.[1] || "application/pdf";
      target.cvUploadedAt = new Date().toISOString();

      appendAudit(draft, {
        actor: session.displayName,
        action: "EMPLOYEE_CV_UPLOADED",
        entity: `person:${target.id}`,
        after: `Uploaded CV "${fileName}" for ${target.firstName} ${target.lastName}`,
      });
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function separatePersonAction(personId: string, reason?: string) {
  const session = await actor();
  if (!can(session.role, "people.remove")) return { ok: false, error: "You cannot remove people from this role." };
  try {
    const snapshot = await updateStore((draft) => {
      const target = draft.people.find((row) => row.id === personId);
      if (!target) throw new Error("That person is not in the directory.");
      const isAccidentalAdminEmployeeLink =
        target.id === session.personId && session.role === "institution_admin" && target.role !== "institution_admin";
      if (target.id === session.personId && !isAccidentalAdminEmployeeLink) {
        throw new Error("You cannot remove your own access.");
      }
      const visible = peopleInScope(draft, session).some((row) => row.id === target.id);
      if (!visible) throw new Error("That person is outside the people you monitor.");
      if ((target.role === "institution_admin" || target.role === "super_admin") && !["institution_admin", "super_admin", "hr"].includes(session.role)) {
        throw new Error("Only HR or an institution admin can remove an executive.");
      }
      const heldCriticalRoles = draft.roles.filter((r) => r.holderId === target.id);
      const nowIso = new Date().toISOString();
      target.separatedAt = nowIso;
      const personSnapshotForTrash = structuredClone(target);
      const linkedUsersForTrash = draft.users
        .filter((u) => !u.platformRole && (u.personId === target.id || u.email.toLowerCase() === target.email.toLowerCase()))
        .map((u) => structuredClone(u));
      const trashOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
      const trashOrgName = draft.tenant.brand?.brandName || draft.tenant.name || "Organisation";
      void archiveToTrashBin({
        itemType: "person",
        itemId: target.id,
        orgId: trashOrgId,
        orgName: trashOrgName,
        title: `${target.firstName} ${target.lastName} (${target.title})`,
        summary: `Deleted employee from ${trashOrgName} · ${target.email}${reason ? ` · Reason: ${reason}` : ""}`,
        deletedBy: session.displayName,
        payload: {
          person: personSnapshotForTrash,
          users: linkedUsersForTrash,
          orgId: trashOrgId,
        },
      }).catch(() => null);
      const exitRec = recordEmployeeExit(draft, target, session.displayName, reason);
      purgePersonFromDraft(draft, target.id, session.id);
      syncOrgRelationships(draft);
      if (heldCriticalRoles.length > 0) {
        const monthYear = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date(nowIso));
        const roleNames = heldCriticalRoles.map((r) => r.title).join(", ");
        for (const u of draft.users) {
          if (!u.platformRole && !u.blocked && (u.role === "hr" || u.role === "institution_admin")) {
            draft.notices.unshift({
              id: `nt-${Date.now()}-${randomBytes(2).toString("hex")}`,
              userId: u.id,
              title: `Legacy Holder Departed (${monthYear})`,
              body: `${exitRec.name} left the company in ${monthYear} and held strategic role(s): ${roleNames}. Review succession readiness immediately.`,
              at: nowIso,
              read: false,
              href: "/app/succession",
            });
          }
        }
      }
      const summary = `${exitRec.name} (${exitRec.email}) · ${exitRec.title} · ${exitRec.unitName}${exitRec.reason ? ` — ${exitRec.reason}` : ""}`;
      appendAudit(draft, { actor: session.displayName, action: "PERSON_REMOVED", entity: `person:${target.id}`, after: summary });
    });
    const refreshedAdmin = snapshot.users.find((u) => u.id === session.id);
    if (refreshedAdmin && refreshedAdmin.personId !== session.personId) {
      await setSession(sessionUser(refreshedAdmin, session.loginOrigin));
    }
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, { ...session, personId: refreshedAdmin?.personId }) };
  } catch (error) {
    return fail(error);
  }
}

export async function reviewJoinRequestAction(input: {
  userId: string;
  decision: "approve" | "reject";
  unitId?: string;
  role?: Role;
  supervisorId?: string;
  reason?: string;
}) {
  const session = await actor();
  if (session.role === "institution_admin") {
    return { ok: false, error: "Institution Administrators monitor operations; HR approves or declines member join requests." };
  }
  if (!["hr", "super_admin"].includes(session.role)) {
    return { ok: false, error: "Only HR can approve or decline member join requests." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      const applicant = draft.users.find((u) => u.id === input.userId);
      if (!applicant || applicant.platformRole) {
        throw new Error("That join request could not be found.");
      }
      if (applicant.joinApprovalStatus !== "pending") {
        throw new Error("That request has already been reviewed.");
      }

      const nowIso = new Date().toISOString();
      const today = nowIso.slice(0, 10);
      const orgName = draft.tenant.brand?.brandName || draft.tenant.name || "the organisation";

      if (input.decision === "reject") {
        const cleanReason = input.reason?.trim() || "Join request declined by organisation administrator.";
        applicant.joinApprovalStatus = "rejected";
        applicant.joinReviewedBy = session.displayName;
        applicant.joinReviewedAt = nowIso;
        applicant.joinRejectionReason = cleanReason;
        applicant.blocked = true;
        applicant.blockedReason = cleanReason;
        applicant.portalCode = undefined;
        applicant.sessionVersion = (applicant.sessionVersion ?? 0) + 1;

        appendAudit(draft, {
          actor: session.displayName,
          action: "JOIN_REQUEST_REJECTED",
          entity: `user:${applicant.id}`,
          after: `${applicant.displayName} (${applicant.email}) declined: ${cleanReason}`,
        });
        return;
      }

      // Approve direct-registration join request
      const activeUnits = draft.units.filter((u) => !u.archived);
      const chosenUnit =
        (input.unitId ? activeUnits.find((u) => u.id === input.unitId) : undefined) ??
        activeUnits.find((u) => u.kind === "department" || u.kind === "branch") ??
        activeUnits.find((u) => !u.parentId) ??
        activeUnits[0];
      if (!chosenUnit) {
        throw new Error("Create at least one organisational unit before approving members.");
      }

      const requestedRole = input.role && STAFF_ROLES.includes(input.role) ? input.role : "employee";
      const effectiveRole: Role = canAssignRole(session.role, requestedRole) ? requestedRole : "employee";

      const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
      const primaryOrg = draft.platformOrgs?.find((o) => o.id === primaryOrgId || o.id === draft.tenant.id);
      const activeHeadcount = draft.people.filter((p) => p.status !== "separated").length;
      if (primaryOrg && activeHeadcount >= primaryOrg.seats) {
        throw new Error(
          `Your organisation has reached its ${primaryOrg.seats}-seat limit. Upgrade your plan before approving additional members.`,
        );
      }

      const parts = applicant.displayName.trim().split(/\s+/).filter(Boolean);
      const firstName = parts[0] || applicant.displayName;
      const lastName = parts.slice(1).join(" ") || "Member";
      const titleClean = applicant.pendingJobTitle?.trim() || (effectiveRole === "employee" ? "Employee" : effectiveRole.replaceAll("_", " "));
      const resolvedSex = applicant.sex ?? inferSexFromName(applicant.displayName);

      const validSup =
        input.supervisorId && draft.people.some((p) => p.id === input.supervisorId && p.status !== "separated")
          ? input.supervisorId
          : chosenUnit.headId && draft.people.some((p) => p.id === chosenUnit.headId && p.status !== "separated")
            ? chosenUnit.headId
            : undefined;

      const emailLower = applicant.email.trim().toLowerCase();
      let targetPerson = draft.people.find((p) => p.status !== "separated" && p.email.trim().toLowerCase() === emailLower);
      if (targetPerson) {
        targetPerson.unitId = chosenUnit.id;
        targetPerson.role = effectiveRole;
        if (resolvedSex && !targetPerson.sex) targetPerson.sex = resolvedSex;
        if (validSup && validSup !== targetPerson.id) {
          targetPerson.supervisorId = validSup;
          targetPerson.reviewerId = validSup;
        }
      } else {
        let seq = 1001 + draft.people.length;
        let staffId = `EMP-${seq}`;
        while (draft.people.some((p) => p.staffId.toLowerCase() === staffId.toLowerCase())) {
          seq += 1;
          staffId = `EMP-${seq}`;
        }
        const personId = `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        targetPerson = {
          id: personId,
          staffId,
          firstName,
          lastName,
          ...(resolvedSex ? { sex: resolvedSex } : {}),
          email: emailLower,
          title: titleClean,
          unitId: chosenUnit.id,
          role: effectiveRole,
          ...(validSup ? { supervisorId: validSup, reviewerId: validSup } : {}),
          hiredOn: today,
          status: "active",
          potential: 2,
          skills: [],
          credentials: [],
          history: [{ title: titleClean, unit: chosenUnit.name, from: today }],
        };
        draft.people.push(targetPerson);
      }

      applicant.personId = targetPerson.id;
      applicant.role = effectiveRole;
      applicant.linkedOrgId = primaryOrgId;
      applicant.joinApprovalStatus = "approved";
      applicant.joinReviewedBy = session.displayName;
      applicant.joinReviewedAt = nowIso;
      applicant.joinRejectionReason = undefined;
      applicant.pendingOrgName = undefined;
      applicant.pendingJobTitle = undefined;
      applicant.blocked = false;
      applicant.blockedReason = undefined;
      if (resolvedSex) applicant.sex = resolvedSex;
      applicant.portalCode = portalCodeFor(applicant.username, {
        orgName,
        displayName: applicant.displayName,
      });

      syncOrgRelationships(draft);

      notice(
        draft,
        applicant.id,
        `Approved · Welcome to ${orgName}`,
        `${session.displayName} approved your membership at ${orgName} (${chosenUnit.name}). Your dashboard is now unlocked.`,
        "/app",
      );

      appendAudit(draft, {
        actor: session.displayName,
        action: "JOIN_REQUEST_APPROVED",
        entity: `user:${applicant.id}`,
        after: `${applicant.displayName} approved into ${chosenUnit.name} as ${effectiveRole}`,
      });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

const ALLOWED_ATTACHMENT_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

function sanitizeMessageAttachments(raw?: MessageAttachment[]): MessageAttachment[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const clean: MessageAttachment[] = [];
  for (const item of raw.slice(0, 5)) {
    const name = String(item?.name ?? "").trim().slice(0, 160);
    const mimeType = String(item?.mimeType ?? "").trim().toLowerCase();
    const dataUrl = String(item?.dataUrl ?? "");
    const size = Number(item?.size ?? 0);
    if (!name || !ALLOWED_ATTACHMENT_MIME.has(mimeType)) continue;
    if (!dataUrl.startsWith(`data:${mimeType};base64,`) || dataUrl.length > 4_000_000) {
      throw new Error(`Attachment "${name}" is too large or unsupported (max ~2.8 MB per file).`);
    }
    clean.push({
      id: item.id || `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      mimeType,
      size: Number.isFinite(size) && size > 0 ? Math.round(size) : Math.round((dataUrl.length * 3) / 4),
      kind: mimeType.startsWith("image/") ? "image" : "document",
      dataUrl,
    });
  }
  return clean;
}

export async function sendMessageAction(input: {
  audience: MessageAudience;
  body: string;
  toUserId?: string;
  toUserIds?: string[];
  attachments?: MessageAttachment[];
}) {
  const session = await actor();
  if (!can(session.role, "messages.use")) return { ok: false, error: "Messaging is not open for this role." };
  const body = (input.body ?? "").trim();
  let attachments: MessageAttachment[] = [];
  try {
    attachments = sanitizeMessageAttachments(input.attachments);
  } catch (err) {
    return fail(err);
  }
  if (body.length < 1 && attachments.length === 0) {
    return { ok: false, error: "Write a message or attach a file first." };
  }
  let sentCount = 0;
  try {
    const snapshot = await updateStore((draft) => {
      const requestedIds = [...new Set([...(input.toUserIds ?? []), ...(input.toUserId ? [input.toUserId] : [])].filter(Boolean))];
      const allowedPool = requestedIds.length > 0
        ? messageRecipients(draft, session, "team")
        : messageRecipients(draft, session, input.audience);
      const targets = requestedIds.length > 0
        ? allowedPool.filter((user) => requestedIds.includes(user.id))
        : allowedPool;
      if (!targets.length) throw new Error("Nobody in that selection can receive a message from you.");
      draft.messages ??= [];
      const at = new Date().toISOString();
      const preview = body || (attachments.length === 1 ? `Sent ${attachments[0].kind === "image" ? "an image" : "a file"}: ${attachments[0].name}` : `Sent ${attachments.length} attachments`);
      for (const target of targets) {
        const message: DirectMessage = {
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fromUserId: session.id,
          toUserId: target.id,
          body,
          at,
          read: false,
          ...(attachments.length ? { attachments } : {}),
        };
        draft.messages.unshift(message);
        if (!target.pendingInvite) {
          notice(draft, target.id, `Message from ${session.displayName}`, preview.slice(0, 140), "/app/messages");
        }
      }
      sentCount = targets.length;
      appendAudit(draft, { actor: session.displayName, action: "MESSAGE_SENT", entity: "messages", after: `${targets.length} recipient${targets.length === 1 ? "" : "s"}${attachments.length ? ` · ${attachments.length} attachment(s)` : ""}` });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session), sentCount };
  } catch (error) {
    return fail(error);
  }
}

export async function markMessagesReadAction(peerId: string) {
  try {
    const session = await actor();
    const snapshot = await updateStore((draft) => {
      for (const message of draft.messages ?? []) {
        if (message.toUserId === session.id && message.fromUserId === peerId) message.read = true;
      }
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function markAllMessagesReadAction() {
  try {
    const session = await actor();
    const snapshot = await updateStore((draft) => {
      for (const message of draft.messages ?? []) {
        if (message.toUserId === session.id) message.read = true;
      }
      for (const item of draft.notices ?? []) {
        if (item.userId === session.id && item.href === "/app/messages") item.read = true;
      }
    });
    return { ok: true as const, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export type DeletableKind =
  | "unit"
  | "goal"
  | "kudo"
  | "delegation"
  | "wellbeing"
  | "invite"
  | "message"
  | "transfer"
  | "leave"
  | "feedback"
  | "notice"
  | "person"
  | "position"
  | "competency"
  | "cycle"
  | "developmentPlan"
  | "course"
  | "careerPath"
  | "assessment"
  | "family"
  | "grade"
  | "ai";

function applyDeleteOne(draft: Snapshot, session: SessionUser, kind: DeletableKind, id: string, reason?: string) {
  if (kind === "unit") {
    if (!can(session.role, "org.manage")) throw new Error("You cannot delete a unit.");
    const unit = draft.units.find((row) => row.id === id);
    if (!unit) throw new Error("That unit is already gone.");
    if (!unit.parentId) throw new Error("The institution itself stays. Delete a section inside it.");
    const managed = managedUnitIds(draft, session);
    if (managed && !managed.has(unit.id)) throw new Error("That unit is outside your area.");
    draft.units.forEach((row) => {
      if (row.parentId === unit.id) row.parentId = unit.parentId;
    });
    draft.people.forEach((row) => {
      if (row.unitId === unit.id && unit.parentId) row.unitId = unit.parentId;
    });
    draft.roles.forEach((row) => {
      if (row.unitId === unit.id && unit.parentId) row.unitId = unit.parentId;
    });
    draft.blackouts.forEach((row) => {
      if (row.unitId === unit.id && unit.parentId) row.unitId = unit.parentId;
    });
    (draft.invites ?? []).forEach((row) => {
      if (row.unitId === unit.id && unit.parentId) row.unitId = unit.parentId;
    });
    draft.units = draft.units.filter((row) => row.id !== unit.id);
  } else if (kind === "goal") {
    const goal = draft.goals.find((row) => row.id === id);
    if (!goal) throw new Error("That goal is already gone.");
    if (goal.personId !== session.personId && !can(session.role, "people.edit")) throw new Error("You can delete your own goals.");
    draft.goals = draft.goals.filter((row) => row.id !== id);
    draft.kpis = draft.kpis.filter((row) => row.goalId !== id);
  } else if (kind === "kudo") {
    const kudo = draft.kudos.find((row) => row.id === id);
    if (!kudo) throw new Error("That note is already gone.");
    if (kudo.fromId !== session.personId && !can(session.role, "people.edit")) throw new Error("You can delete recognition you gave.");
    draft.kudos = draft.kudos.filter((row) => row.id !== id);
  } else if (kind === "delegation") {
    const row = draft.delegations.find((item) => item.id === id);
    if (!row) throw new Error("That delegation is already gone.");
    if (row.fromId !== session.personId && !can(session.role, "leave.admin")) throw new Error("You can delete a delegation you created.");
    draft.delegations = draft.delegations.filter((item) => item.id !== id);
  } else if (kind === "wellbeing") {
    const row = draft.wellbeing.find((item) => item.id === id);
    if (!row) throw new Error("That note is already gone.");
    const mine = row.personId && row.personId === session.personId;
    const canDeleteOthers = session.role !== "auditor" && (can(session.role, "people.edit") || session.role === "institution_admin");
    if (!mine && !canDeleteOthers) throw new Error("You can delete your own note.");
    draft.wellbeing = draft.wellbeing.filter((item) => item.id !== id);
  } else if (kind === "invite") {
    if (!canInvite(session.role)) throw new Error("You cannot delete invitations.");
    draft.invites = (draft.invites ?? []).filter((invite) => invite.id !== id);
  } else if (kind === "message") {
    const row = (draft.messages ?? []).find((item) => item.id === id);
    if (!row) throw new Error("That message is already gone.");
    const isAdmin = session.role === "institution_admin" || session.role === "hr" || session.role === "super_admin";
    if (!isAdmin && row.fromUserId !== session.id && row.toUserId !== session.id) throw new Error("That message is not yours.");
    draft.messages = (draft.messages ?? []).filter((item) => item.id !== id);
  } else if (kind === "notice") {
    const row = draft.notices.find((item) => item.id === id);
    if (!row) throw new Error("That notification is already gone.");
    const isAdmin = session.role === "institution_admin" || session.role === "super_admin";
    if (!isAdmin && row.userId !== session.id) throw new Error("That notification is not yours.");
    draft.notices = draft.notices.filter((item) => item.id !== id);
  } else if (kind === "transfer") {
    if (!can(session.role, "succession.edit")) throw new Error("You cannot delete a transfer task.");
    draft.transfers = draft.transfers.filter((row) => row.id !== id);
  } else if (kind === "leave") {
    const row = draft.requests.find((item) => item.id === id);
    if (!row) throw new Error("That request is already gone.");
    const owner = row.personId === session.personId;
    if (!owner && !can(session.role, "leave.admin")) throw new Error("You can withdraw your own request.");
    if (["completed", "in_progress"].includes(row.status) && !can(session.role, "leave.admin")) throw new Error("Leave that has started stays on the record.");
    if (row.balancePosted) {
      const year = Number(row.start.slice(0, 4));
      const balance = draft.balances.find((b) => b.personId === row.personId && b.typeKey === row.typeKey && b.year === year);
      if (balance) {
        balance.used = Math.max(0, Math.round((balance.used - row.days) * 100) / 100);
      }
      row.balancePosted = false;
    }
    row.status = "cancelled";
  } else if (kind === "feedback") {
    const row = draft.feedback360.find((item) => item.id === id);
    if (!row) throw new Error("That feedback is already gone.");
    if (row.raterId !== session.personId && !can(session.role, "appraisal.hr")) throw new Error("You can delete feedback you wrote.");
    draft.feedback360 = draft.feedback360.filter((item) => item.id !== id);
  } else if (kind === "person") {
    if (!can(session.role, "people.remove")) throw new Error("You cannot remove people from this role.");
    const target = draft.people.find((row) => row.id === id);
    if (!target) throw new Error("That person is not in the directory.");
    const isAccidentalAdminEmployeeLink =
      target.id === session.personId && session.role === "institution_admin" && target.role !== "institution_admin";
    if (target.id === session.personId && !isAccidentalAdminEmployeeLink) {
      throw new Error("You cannot remove your own access.");
    }
    const visible = peopleInScope(draft, session).some((row) => row.id === target.id);
    if (!visible) throw new Error("That person is outside the people you monitor.");
    if ((target.role === "institution_admin" || target.role === "super_admin") && !["institution_admin", "super_admin", "hr"].includes(session.role)) {
      throw new Error("Only HR or an institution admin can remove an executive.");
    }
    const exitRec = recordEmployeeExit(draft, target, session.displayName, reason);
    purgePersonFromDraft(draft, target.id, session.id);
    syncOrgRelationships(draft);
    const summary = `${exitRec.name} (${exitRec.email}) · ${exitRec.title} · ${exitRec.unitName}${exitRec.reason ? ` — ${exitRec.reason}` : ""}`;
    appendAudit(draft, { actor: session.displayName, action: "PERSON_REMOVED", entity: `person:${target.id}`, after: summary });
  } else if (kind === "position") {
    if (!can(session.role, "succession.edit")) throw new Error("You cannot delete positions.");
    const managed = managedUnitIds(draft, session);
    const roleRow = draft.roles.find((r) => r.id === id);
    if (managed && roleRow && !managed.has(roleRow.unitId)) throw new Error("That position is outside your authorized scope.");
    draft.roles = draft.roles.filter((r) => r.id !== id);
    draft.competencyRatings = (draft.competencyRatings ?? []).filter((r) => r.roleId !== id);
    draft.developmentPlans = (draft.developmentPlans ?? []).filter((p) => p.roleId !== id);
    draft.appointments = (draft.appointments ?? []).filter((a) => a.roleId !== id);
    draft.transfers = (draft.transfers ?? []).filter((t) => t.roleId !== id);
    draft.readinessLog = (draft.readinessLog ?? []).filter((l) => l.roleId !== id);
    draft.cycles = (draft.cycles ?? []).map((c) => ({ ...c, positionIds: c.positionIds.filter((pid) => pid !== id) }));
  } else if (kind === "competency") {
    if (session.role !== "institution_admin" && session.role !== "hr") throw new Error("Only HR and administrators can delete competencies.");
    draft.competencies = (draft.competencies ?? []).filter((c) => c.id !== id);
  } else if (kind === "cycle") {
    if (session.role !== "institution_admin" && session.role !== "hr") throw new Error("Only HR and administrators can delete planning cycles.");
    draft.cycles = (draft.cycles ?? []).filter((c) => c.id !== id);
  } else if (kind === "developmentPlan") {
    if (!can(session.role, "succession.edit") && session.role !== "supervisor") throw new Error("You cannot delete development plans.");
    const planRow = (draft.developmentPlans ?? []).find((p) => p.id === id);
    if (planRow && !peopleInScope(draft, session).some((p) => p.id === planRow.personId)) {
      throw new Error("That development plan is outside your authorized scope.");
    }
    draft.developmentPlans = (draft.developmentPlans ?? []).filter((p) => p.id !== id);
  } else if (kind === "course") {
    if (session.role !== "institution_admin" && session.role !== "hr") throw new Error("Only HR and administrators can delete training programmes.");
    draft.courses = (draft.courses ?? []).filter((c) => c.id !== id);
  } else if (kind === "careerPath") {
    if (session.role !== "institution_admin" && session.role !== "hr") throw new Error("Only HR and administrators can delete career paths.");
    draft.paths = (draft.paths ?? []).filter((p) => p.id !== id);
  } else if (kind === "assessment") {
    if (session.role === "auditor" || session.role === "employee" || session.role === "super_admin") throw new Error("You cannot delete assessments.");
    const aRow = (draft.assessments ?? []).find((a) => a.id === id);
    if (aRow && !peopleInScope(draft, session).some((p) => p.id === aRow.personId)) {
      throw new Error("That assessment is outside your authorized scope.");
    }
    draft.assessments = (draft.assessments ?? []).filter((a) => a.id !== id);
  } else if (kind === "family") {
    if (session.role !== "institution_admin" && session.role !== "hr") throw new Error("Only HR and administrators can delete job families.");
    draft.families = (draft.families ?? []).filter((f) => f.id !== id);
  } else if (kind === "grade") {
    if (session.role !== "institution_admin" && session.role !== "hr") throw new Error("Only HR and administrators can delete job grades.");
    draft.grades = (draft.grades ?? []).filter((g) => g.id !== id);
  } else if (kind === "ai") {
    if (!can(session.role, "ai.review")) throw new Error("You cannot delete AI drafts.");
    draft.ai = (draft.ai ?? []).filter((item) => item.id !== id);
  }
}

export async function deleteEntryAction(kind: DeletableKind, id: string, reason?: string) {
  return deleteEntriesAction(kind, [id], reason);
}

export async function deleteEntriesAction(kind: DeletableKind, ids: string[], reason?: string) {
  const session = await actor();
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return { ok: false, error: "Select at least one item to delete." };
  try {
    const snapshot = await updateStore((draft) => {
      for (const id of uniqueIds) {
        applyDeleteOne(draft, session, kind, id, reason);
      }
      if (kind !== "person") {
        appendAudit(draft, {
          actor: session.displayName,
          action: uniqueIds.length === 1 ? "ENTRY_DELETED" : "ENTRIES_BULK_DELETED",
          entity: `${kind}:${uniqueIds.length === 1 ? uniqueIds[0] : `${uniqueIds.length} items`}`,
        });
      }
    });
    const refreshedUser = snapshot.users.find((u) => u.id === session.id);
    if (refreshedUser && refreshedUser.personId !== session.personId) {
      await setSession(sessionUser(refreshedUser, session.loginOrigin));
    }
    return {
      ok: true,
      snapshot: sanitizeSnapshotForClient(snapshot, { ...session, personId: refreshedUser?.personId }),
      deleted: uniqueIds.length,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function addFeedbackAction(subjectId: string, score: number, comments: string, relationship: string) {
  const session = await actor();
  if (!session.personId) return { ok: false, error: "Feedback comes from a person." };
  const cleanSubject = subjectId.trim();
  const cleanComments = comments.trim();
  if (!cleanSubject) return { ok: false, error: "Choose a colleague before sending feedback." };
  if (cleanSubject === session.personId) return { ok: false, error: "Choose a colleague other than yourself." };
  if (cleanComments.length < 3) return { ok: false, error: "Write a short feedback note." };
  try {
    const snapshot = await updateStore((draft) => {
      const target = draft.people.find((p) => p.id === cleanSubject && p.status !== "separated");
      if (!target) throw new Error("Choose an active colleague in your organisation.");
      const safeScore = Math.min(5, Math.max(1, Number(score) || 3));
      draft.feedback360.unshift({
        id: `f-${Date.now()}`,
        subjectId: target.id,
        raterId: session.personId!,
        relationship,
        score: safeScore,
        comments: cleanComments,
      });
      appendAudit(draft, { actor: session.displayName, action: "FEEDBACK_360", entity: `person:${target.id}` });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

const SUPERIOR_TASK_ROLES: Role[] = [
  "institution_admin",
  "hr",
  "regional_director",
  "branch_manager",
  "supervisor",
];

const VALID_TASK_CATEGORIES: TaskCategory[] = [
  "operations",
  "leadership",
  "project",
  "compliance",
  "client",
  "development",
];

const VALID_TASK_PRIORITIES: TaskPriority[] = ["low", "normal", "high", "critical"];

export async function assignTaskAction(input: {
  title: string;
  description?: string;
  assigneePersonIds: string[];
  category?: TaskCategory;
  priority?: TaskPriority;
  dueDate?: string;
}) {
  const session = await actor();
  if (!SUPERIOR_TASK_ROLES.includes(session.role)) {
    return { ok: false, error: "Only superiors and managers can assign tasks to staff." };
  }
  const title = String(input.title ?? "").trim();
  const description = String(input.description ?? "").trim();
  const dueDate = String(input.dueDate ?? "").trim() || undefined;
  const category: TaskCategory = VALID_TASK_CATEGORIES.includes(input.category as TaskCategory)
    ? (input.category as TaskCategory)
    : "operations";
  const priority: TaskPriority = VALID_TASK_PRIORITIES.includes(input.priority as TaskPriority)
    ? (input.priority as TaskPriority)
    : "normal";
  const requestedIds = [...new Set((input.assigneePersonIds ?? []).map((id) => String(id).trim()).filter(Boolean))];

  if (title.length < 3) return { ok: false, error: "Enter a clear task title (at least 3 characters)." };
  if (requestedIds.length === 0) return { ok: false, error: "Select at least one employee to assign this task to." };

  try {
    let createdCount = 0;
    const snapshot = await updateStore((draft) => {
      // Allow superiors/managers/admins to assign tasks across all active staff & leadership positions
      const activePool = draft.people.filter((p) => p.status !== "separated");
      const activeMap = new Map(activePool.map((p) => [p.id, p]));
      const targets = requestedIds
        .map((id) => activeMap.get(id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p));

      if (targets.length === 0) {
        throw new Error("Selected employee(s) are not active in the organisation.");
      }

      if (!Array.isArray(draft.tasks)) draft.tasks = [];
      const now = new Date().toISOString();

      for (const target of targets) {
        const task: AssignedTask = {
          id: `tsk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          description,
          assigneePersonId: target.id,
          assignedByUserId: session.id,
          assignedByName: session.displayName,
          unitId: target.unitId,
          category,
          priority,
          status: "pending",
          dueDate,
          createdAt: now,
        };
        draft.tasks.unshift(task);
        createdCount += 1;

        const targetUser = draft.users.find(
          (u) => !u.blocked && (u.personId === target.id || u.email.toLowerCase() === target.email.toLowerCase()),
        );
        if (targetUser && targetUser.id !== session.id) {
          notice(
            draft,
            targetUser.id,
            `New task assigned: ${title}`,
            `${session.displayName} assigned you a ${priority} priority ${category} task${dueDate ? ` (due ${dueDate})` : ""}. Mark it done once completed.`,
            "/app/tasks",
          );
        }
      }

      appendAudit(draft, {
        actor: session.displayName,
        action: "TASK_ASSIGNED",
        entity: targets.length === 1 ? `person:${targets[0].id}` : `tasks:${targets.length}`,
        after: `${title} (${priority}, ${category})`,
      });
    });
    return {
      ok: true,
      created: createdCount,
      snapshot: sanitizeSnapshotForClient(snapshot, session),
    };
  } catch (error) {
    return fail(error);
  }
}

export async function updateTaskStatusAction(taskId: string, nextStatus: TaskStatus, completionNote?: string) {
  const session = await actor();
  if (!["pending", "in_progress", "completed"].includes(nextStatus)) {
    return { ok: false, error: "Invalid task status." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      if (!Array.isArray(draft.tasks)) draft.tasks = [];
      const task = draft.tasks.find((t) => t.id === taskId);
      if (!task) throw new Error("Task not found.");

      const scopedIds = new Set(peopleInScope(draft, session).map((p) => p.id));
      const isAssignee = Boolean(session.personId && session.personId === task.assigneePersonId);
      const isAssigner = session.id === task.assignedByUserId;
      const isSuperiorInScope =
        SUPERIOR_TASK_ROLES.includes(session.role) && scopedIds.has(task.assigneePersonId);

      if (!isAssignee && !isAssigner && !isSuperiorInScope) {
        throw new Error("You do not have permission to update this task.");
      }

      const prevStatus = task.status;
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      task.status = nextStatus;

      if (nextStatus === "in_progress") {
        if (!task.startedAt) task.startedAt = nowIso;
        task.completedAt = undefined;
        task.onTime = undefined;
      } else if (nextStatus === "completed") {
        if (!task.startedAt) task.startedAt = nowIso;
        task.completedAt = nowIso;
        if (typeof completionNote === "string" && completionNote.trim()) {
          task.completionNote = completionNote.trim();
        }
        task.onTime = task.dueDate ? todayIso <= task.dueDate : true;
      } else {
        task.completedAt = undefined;
        task.onTime = undefined;
      }

      const assignee = draft.people.find((p) => p.id === task.assigneePersonId);
      const assigneeName = assignee ? `${assignee.firstName} ${assignee.lastName}` : session.displayName;

      // Notify the superior who assigned the task when the employee marks it done or starts it
      if (nextStatus === "completed" && prevStatus !== "completed") {
        const timingLabel = task.dueDate ? (task.onTime ? "on time" : `after due date (${task.dueDate})`) : "recorded";
        const noteText = task.completionNote ? ` Note: "${task.completionNote}"` : "";
        const notifyUserIds = new Set<string>();
        if (task.assignedByUserId && task.assignedByUserId !== session.id) {
          notifyUserIds.add(task.assignedByUserId);
        }
        if (assignee?.supervisorId) {
          const supUser = draft.users.find((u) => !u.blocked && u.personId === assignee.supervisorId);
          if (supUser && supUser.id !== session.id) notifyUserIds.add(supUser.id);
        }
        for (const uid of notifyUserIds) {
          notice(
            draft,
            uid,
            `Task completed: ${task.title}`,
            `${assigneeName} marked "${task.title}" as done (${timingLabel}).${noteText} Activity data has been updated automatically.`,
            "/app/tasks",
          );
        }
      } else if (nextStatus === "in_progress" && prevStatus === "pending") {
        if (task.assignedByUserId && task.assignedByUserId !== session.id) {
          notice(
            draft,
            task.assignedByUserId,
            `Task started: ${task.title}`,
            `${assigneeName} started working on "${task.title}".`,
            "/app/tasks",
          );
        }
      }

      appendAudit(draft, {
        actor: session.displayName,
        action: nextStatus === "completed" ? "TASK_COMPLETED" : "TASK_STATUS_UPDATED",
        entity: `task:${task.id}`,
        before: prevStatus,
        after: `${nextStatus}${task.completionNote ? ` (${task.completionNote.slice(0, 80)})` : ""}`,
      });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteTaskAction(taskId: string) {
  const session = await actor();
  if (!SUPERIOR_TASK_ROLES.includes(session.role)) {
    return { ok: false, error: "Only managers or administrators can delete tasks." };
  }
  try {
    const snapshot = await updateStore((draft) => {
      if (!Array.isArray(draft.tasks)) draft.tasks = [];
      const task = draft.tasks.find((t) => t.id === taskId);
      if (!task) throw new Error("Task not found.");
      const scopedIds = new Set(peopleInScope(draft, session).map((p) => p.id));
      if (task.assignedByUserId !== session.id && !scopedIds.has(task.assigneePersonId) && session.role !== "institution_admin") {
        throw new Error("That task is outside your scope.");
      }
      draft.tasks = draft.tasks.filter((t) => t.id !== taskId);
      appendAudit(draft, {
        actor: session.displayName,
        action: "TASK_DELETED",
        entity: `task:${task.id}`,
        before: task.title,
      });
    });
    return { ok: true, snapshot: sanitizeSnapshotForClient(snapshot, session) };
  } catch (error) {
    return fail(error);
  }
}
