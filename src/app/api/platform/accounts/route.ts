import { NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { getSession } from "@/lib/session";
import { hashPassword } from "@/lib/password";
import { portalCodeFor } from "@/lib/portal";
import { canonicalAppOrigin } from "@/lib/seo";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import {
  formatAccountExpiry,
  hasPlatformPermission,
  isAccountExpired,
  normalizeExpiryInput,
  parseAccountExpiryMs,
  PLATFORM_LABEL,
  redactForPlatform,
  resolvePlatformConfig,
} from "@/lib/suite";
import { getPublicMailConfig } from "@/lib/mail-store";
import { buildComposedEmailHtml, sendMailForScope } from "@/lib/mailer";
import { isValidEmail } from "@/lib/mail-types";
import type { Role, SessionLog, Snapshot, User } from "@/lib/types";

export const dynamic = "force-dynamic";

const WORKSPACE_ROLES: Role[] = [
  "institution_admin",
  "hr",
  "regional_director",
  "branch_manager",
  "supervisor",
  "employee",
  "auditor",
];

export type PlatformAccountRow = {
  id: string;
  displayName: string;
  username: string;
  email: string;
  role: Role;
  platformRole?: string;
  platformRoleLabel?: string;
  organizationName: string;
  status: "active" | "suspended" | "locked" | "expired";
  blocked: boolean;
  blockedReason?: string;
  failedAttempts: number;
  lockedUntil?: string;
  mfaEnabled: boolean;
  portalCode?: string;
  avatarDataUrl?: string;
  lastSessionAt?: string;
  lastSessionResult?: SessionLog["result"];
  recentSessions: SessionLog[];
  isSelf: boolean;
  isTestAccount: boolean;
  testInstitutionName?: string;
  expiresAt?: string;
  expired: boolean;
  testNotes?: string;
};

async function authorizeAccounts(requireWrite = false) {
  const session = await getSession("platform");
  if (!session) throw new Error("Sign in required.");
  const snapshot = await readStore();
  const actor = snapshot.users.find((u) => u.id === session.id);
  if (!actor || actor.role !== "super_admin" || !actor.platformRole || actor.blocked) {
    throw new Error("Platform administrator access is required.");
  }
  const canView =
    hasPlatformPermission(actor, "platform.orgs.view") ||
    hasPlatformPermission(actor, "platform.staff.manage") ||
    hasPlatformPermission(actor, "platform.support.assist");
  if (!canView) {
    throw new Error("Your platform access level does not allow reviewing accounts.");
  }
  const canManage =
    actor.platformRole === "super_admin" ||
    hasPlatformPermission(actor, "platform.orgs.manage") ||
    hasPlatformPermission(actor, "platform.staff.manage") ||
    hasPlatformPermission(actor, "platform.support.assist");
  if (requireWrite && !canManage) {
    throw new Error("Your platform access level is read-only for account management.");
  }
  return { session, actor, snapshot, canManage };
}

function buildAccountRows(snapshot: Snapshot, currentUserId: string): PlatformAccountRow[] {
  const now = Date.now();
  const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name || "Workspace";
  const sessions = snapshot.sessions ?? [];

  return snapshot.users.map((u: User) => {
    const userSessions = sessions.filter((s) => s.userId === u.id).slice(0, 6);
    const latest = userSessions[0];
    const locked = Boolean(u.lockedUntil && new Date(u.lockedUntil).getTime() > now);
    const expired = isAccountExpired(u, now);
    const status: PlatformAccountRow["status"] = expired
      ? "expired"
      : u.blocked
        ? "suspended"
        : locked
          ? "locked"
          : "active";
    return {
      id: u.id,
      displayName: u.displayName,
      username: u.username,
      email: u.email,
      role: u.role,
      platformRole: u.platformRole,
      platformRoleLabel: u.platformRole ? PLATFORM_LABEL[u.platformRole] : undefined,
      organizationName: u.platformRole
        ? "Platform Control Plane"
        : u.testInstitutionName || orgName,
      status,
      blocked: Boolean(u.blocked || expired),
      blockedReason:
        expired && !u.blockedReason
          ? `Testing account auto-disabled on ${formatAccountExpiry(u.expiresAt)}`
          : u.blockedReason,
      failedAttempts: u.failedAttempts ?? 0,
      lockedUntil: locked ? u.lockedUntil : undefined,
      mfaEnabled: Boolean(u.mfaEnabled && u.mfaSecret),
      portalCode: u.portalCode,
      avatarDataUrl: u.avatarDataUrl,
      lastSessionAt: latest?.at,
      lastSessionResult: latest?.result,
      recentSessions: userSessions,
      isSelf: u.id === currentUserId,
      isTestAccount: Boolean(u.isTestAccount),
      testInstitutionName: u.testInstitutionName,
      expiresAt: u.expiresAt,
      expired,
      testNotes: u.testNotes,
    };
  });
}

function summarize(rows: PlatformAccountRow[]) {
  return {
    total: rows.length,
    active: rows.filter((r) => r.status === "active").length,
    suspended: rows.filter((r) => r.status === "suspended").length,
    locked: rows.filter((r) => r.status === "locked").length,
    expired: rows.filter((r) => r.status === "expired").length,
    testingCount: rows.filter((r) => r.isTestAccount).length,
    mfaEnabled: rows.filter((r) => r.mfaEnabled).length,
    platformCount: rows.filter((r) => Boolean(r.platformRole)).length,
    workspaceCount: rows.filter((r) => !r.platformRole).length,
  };
}

export async function GET() {
  try {
    const auth = await authorizeAccounts(false);
    const accounts = buildAccountRows(auth.snapshot, auth.session.id);
    return NextResponse.json(
      {
        ok: true,
        accounts,
        summary: summarize(accounts),
        canManage: auth.canManage,
        primaryOrgName: auth.snapshot.tenant.brand.brandName || auth.snapshot.tenant.name,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Could not load accounts.";
    const status = /sign in required/i.test(msg) ? 401 : /access|required|allow|read-only/i.test(msg) ? 403 : 400;
    return NextResponse.json(
      { ok: false, error: msg },
      { status, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authorizeAccounts(true);
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "");
    const payload = body?.payload ?? {};

    if (action === "createAccount") {
      if (
        auth.actor.platformRole !== "super_admin" &&
        !hasPlatformPermission(auth.actor, "platform.orgs.manage") &&
        !hasPlatformPermission(auth.actor, "platform.staff.manage")
      ) {
        return NextResponse.json(
          { ok: false, error: "Your platform role does not have permission to create accounts." },
          { status: 403 },
        );
      }
      const displayName = String(payload?.displayName ?? "").trim();
      const email = String(payload?.email ?? "").trim().toLowerCase();
      const username = String(payload?.username ?? email).trim().toLowerCase();
      const password = String(payload?.password ?? "");
      const role = String(payload?.role ?? "institution_admin") as Role;
      const isTestAccount = Boolean(payload?.isTestAccount);
      const testInstitutionName = String(payload?.testInstitutionName ?? "").trim().slice(0, 120);
      const testNotes = String(payload?.testNotes ?? "").trim().slice(0, 300);
      const expiresAtIso = normalizeExpiryInput(payload?.expiresAt ? String(payload.expiresAt) : undefined);
      const sendEmail = Boolean(payload?.sendEmail);
      const origin = canonicalAppOrigin();

      if (displayName.length < 2) {
        return NextResponse.json({ ok: false, error: "Enter the user's full name." }, { status: 400 });
      }
      if (!isValidEmail(email)) {
        return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
      }
      if (!WORKSPACE_ROLES.includes(role)) {
        return NextResponse.json({ ok: false, error: "Choose a valid workspace role." }, { status: 400 });
      }
      if (isTestAccount) {
        if (testInstitutionName.length < 2) {
          return NextResponse.json(
            { ok: false, error: "Enter the institution name for this testing account." },
            { status: 400 },
          );
        }
        const expiryMs = parseAccountExpiryMs(expiresAtIso);
        if (!expiryMs) {
          return NextResponse.json(
            { ok: false, error: "Choose a valid auto-disable expiry date for this testing account." },
            { status: 400 },
          );
        }
        if (expiryMs <= Date.now()) {
          return NextResponse.json(
            { ok: false, error: "The auto-disable expiry date must be in the future." },
            { status: 400 },
          );
        }
      }
      const cfg = resolvePlatformConfig(auth.snapshot.platformConfig);
      const minLen = Math.max(6, cfg.passwordMinLength || 8);
      if (password.length < minLen) {
        return NextResponse.json({ ok: false, error: `Password must be at least ${minLen} characters.` }, { status: 400 });
      }

      let createdPortalCode = "";
      let resolvedOrgName = "";
      const nextSnap = await updateStore((draft) => {
        if (draft.users.some((u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username)) {
          throw new Error("An account with that email or username already exists.");
        }
        const id = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        resolvedOrgName =
          (isTestAccount && testInstitutionName) ||
          draft.tenant.brand.brandName ||
          draft.tenant.name ||
          "Workspace";
        createdPortalCode = portalCodeFor(username, { orgName: resolvedOrgName, displayName });
        draft.users.push({
          id,
          username,
          email,
          passwordHash: hashPassword(password),
          role,
          displayName,
          failedAttempts: 0,
          portalCode: createdPortalCode,
          blocked: false,
          ...(isTestAccount
            ? {
                isTestAccount: true,
                testInstitutionName: resolvedOrgName,
                expiresAt: expiresAtIso,
                ...(testNotes ? { testNotes } : {}),
              }
            : expiresAtIso
              ? { expiresAt: expiresAtIso }
              : {}),
        });
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: isTestAccount ? "PLATFORM_TEST_ACCOUNT_CREATED" : "PLATFORM_ACCOUNT_CREATED",
          entity: id,
          after: isTestAccount
            ? `${displayName} <${email}> for ${resolvedOrgName} (${role}) · auto-disables ${formatAccountExpiry(expiresAtIso)}`
            : `${displayName} <${email}> (${role})`,
        });
      });

      // Optionally email login credentials via Platform Admin's SMTP
      let emailSent = false;
      if (sendEmail) {
        try {
          const defaults = {
            senderName: "Aegis Platform",
            contactEmail: cfg.publicContact.email || cfg.supportEmail,
          };
          const platformMail = await getPublicMailConfig("platform", "platform", defaults);
          if (platformMail.ready) {
            const baseUrl = origin || "https://succession.techhubafrica.org";
            const portalUrl = `${baseUrl}/portal/${createdPortalCode}`;
            const loginUrl = `${baseUrl}/login`;
            const subject = isTestAccount
              ? `Your Aegis Testing Account Credentials — ${resolvedOrgName}`
              : `Your Aegis Workspace Login — ${resolvedOrgName}`;
            const bodyLines = [
              `Hello ${displayName},`,
              "",
              isTestAccount
                ? `A testing account has been prepared for ${resolvedOrgName} so your team can explore Aegis.`
                : `An Aegis workspace account has been created for you under ${resolvedOrgName}.`,
              "",
              `Personal Sign-In Portal: ${portalUrl}`,
              `Standard Login Page: ${loginUrl}`,
              `Email / Login: ${email}`,
              username !== email ? `Username: ${username}` : null,
              `Password: ${password}`,
              expiresAtIso ? `Testing Access Expires: ${formatAccountExpiry(expiresAtIso)} (account automatically disables on due date)` : null,
              testNotes ? `Notes: ${testNotes}` : null,
              "",
              "Please keep these credentials secure and let us know if you need any assistance during your evaluation.",
            ].filter((line): line is string => line !== null);

            const sent = await sendMailForScope({
              scopeKey: "platform",
              scope: "platform",
              to: email,
              subject,
              text: bodyLines.join("\n"),
              html: buildComposedEmailHtml({
                senderName: platformMail.senderName || "Aegis Platform",
                subject,
                bodyText: bodyLines.join("\n"),
              }),
              sentBy: auth.session.displayName,
              defaults,
            });
            emailSent = sent.ok;
          }
        } catch {
          // Non-blocking: credentials are still displayed to admin to copy.
        }
      }

      const accounts = buildAccountRows(nextSnap, auth.session.id);
      return NextResponse.json(
        {
          ok: true,
          message: isTestAccount
            ? `Testing account created for ${resolvedOrgName} (${displayName}) — auto-disables on ${formatAccountExpiry(expiresAtIso)}.${emailSent ? " Credentials emailed." : ""}`
            : `Account created for ${displayName}.${emailSent ? " Credentials emailed." : ""}`,
          created: {
            displayName,
            email,
            username,
            password,
            portalCode: createdPortalCode,
            role,
            isTestAccount,
            testInstitutionName: resolvedOrgName,
            expiresAt: expiresAtIso,
            emailSent,
          },
          accounts,
          summary: summarize(accounts),
          snapshot: redactForPlatform(nextSnap),
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    const userIds: string[] = Array.isArray(payload?.userIds)
      ? payload.userIds.map((id: unknown) => String(id)).filter(Boolean)
      : payload?.userId
        ? [String(payload.userId)]
        : [];

    if (!userIds.length) {
      return NextResponse.json({ ok: false, error: "Select at least one account." }, { status: 400 });
    }

    let summaryMessage = "";
    const deletedIds: string[] = [];

    const nextSnap = await updateStore((draft) => {
      const targets = draft.users.filter((u) => userIds.includes(u.id));
      if (!targets.length) throw new Error("Account could not be found.");

      const activeSuperAdmins = draft.users.filter((u) => u.platformRole === "super_admin" && !u.blocked);

      // Protect platform staff accounts from lower-privilege support officers
      for (const t of targets) {
        if (t.platformRole) {
          if (t.platformRole === "super_admin" && auth.actor.platformRole !== "super_admin") {
            throw new Error("Only a Super Administrator can modify or remove another Super Administrator.");
          }
          if (
            auth.actor.platformRole !== "super_admin" &&
            !hasPlatformPermission(auth.actor, "platform.staff.manage")
          ) {
            throw new Error("Platform staff management permission is required to modify platform accounts.");
          }
        }
      }

      if (action === "delete") {
        for (const t of targets) {
          if (t.id === auth.session.id) {
            throw new Error("You cannot delete your own signed-in administrator account.");
          }
          if (t.platformRole === "super_admin") {
            const remainingSupers = activeSuperAdmins.filter((s) => !userIds.includes(s.id));
            if (remainingSupers.length === 0) {
              throw new Error("Cannot delete the last remaining active Super Administrator.");
            }
          }
        }
        const removeSet = new Set(targets.map((t) => t.id));
        const removedPersonIds = new Set(targets.map((t) => t.personId).filter((id): id is string => Boolean(id)));
        const deletedLinkedOrgCounts = new Map<string, number>();
        for (const t of targets) {
          if (t.linkedOrgId) {
            deletedLinkedOrgCounts.set(t.linkedOrgId, (deletedLinkedOrgCounts.get(t.linkedOrgId) ?? 0) + 1);
          }
        }
        deletedIds.push(...removeSet);
        const labels = targets.map((t) => `${t.displayName} <${t.email}>`);
        draft.users = draft.users.filter((u) => !removeSet.has(u.id));
        if (draft.hats) draft.hats = draft.hats.filter((h) => !removeSet.has(h.userId));
        if (draft.noticePrefs) draft.noticePrefs = draft.noticePrefs.filter((n) => !removeSet.has(n.userId));
        if (draft.notices) draft.notices = draft.notices.filter((n) => !removeSet.has(n.userId));
        if (draft.messages) draft.messages = draft.messages.filter((m) => !removeSet.has(m.fromUserId) && !removeSet.has(m.toUserId));
        if (draft.sessions) draft.sessions = draft.sessions.filter((s) => !removeSet.has(s.userId));
        if (draft.invites) {
          for (const inv of draft.invites) {
            if (inv.registeredUserId && removeSet.has(inv.registeredUserId)) {
              inv.registeredUserId = undefined;
            }
          }
        }
        for (const id of removeSet) {
          delete draft.prefs[id];
        }

        // Remove linked employee profiles & dependent workspace records so active seat/org counts drop immediately
        if (removedPersonIds.size > 0) {
          draft.people = draft.people.filter((p) => !removedPersonIds.has(p.id));
          draft.balances = draft.balances.filter((b) => !removedPersonIds.has(b.personId));
          draft.requests = draft.requests.filter((r) => !removedPersonIds.has(r.personId));
          draft.goals = draft.goals.filter((g) => !removedPersonIds.has(g.personId));
          draft.kpis = draft.kpis.filter((k) => !removedPersonIds.has(k.personId));
          draft.appraisals = draft.appraisals.filter((a) => !removedPersonIds.has(a.personId));
          draft.checkins = draft.checkins.filter((c) => !removedPersonIds.has(c.personId));
          draft.nineBox = draft.nineBox.filter((n) => !removedPersonIds.has(n.personId));
          draft.kudos = draft.kudos.filter((k) => !removedPersonIds.has(k.toId) && !removedPersonIds.has(k.fromId));
          draft.transfers = draft.transfers.filter((tr) => !removedPersonIds.has(tr.personId));
          draft.delegations = draft.delegations.filter((d) => !removedPersonIds.has(d.fromId) && !removedPersonIds.has(d.toId));
          draft.pips = draft.pips.filter((p) => !removedPersonIds.has(p.personId));
          draft.assessments = draft.assessments.filter((a) => !removedPersonIds.has(a.personId));
          draft.feedback360 = draft.feedback360.filter((f) => !removedPersonIds.has(f.subjectId));
          draft.promotions = draft.promotions.filter((p) => !removedPersonIds.has(p.personId));
          draft.talentPool = draft.talentPool.filter((t) => !removedPersonIds.has(t.personId));
          if (draft.competencyRatings) draft.competencyRatings = draft.competencyRatings.filter((r) => !removedPersonIds.has(r.personId));
          if (draft.developmentPlans) draft.developmentPlans = draft.developmentPlans.filter((d) => !removedPersonIds.has(d.personId));
          if (draft.readinessLog) draft.readinessLog = draft.readinessLog.filter((r) => !removedPersonIds.has(r.personId));
        }

        // Clean up seat counts ONLY on affected organisations (never clobber unrelated orgs)
        const remainingWorkspaceUsers = draft.users.filter((u) => !u.platformRole);
        const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
        draft.platformOrgs = (draft.platformOrgs ?? []).filter((org) => {
          const isPrimary = org.id === primaryOrgId || org.id === draft.tenant.id;
          if (isPrimary && remainingWorkspaceUsers.length === 0) {
            return false;
          }
          if (removedPersonIds.size > 0 && Array.isArray(org.members) && org.members.length > 0) {
            const beforeLen = org.members.length;
            org.members = org.members.filter((m) => !removedPersonIds.has(m.id));
            const removedFromOrg = beforeLen - org.members.length;
            if (removedFromOrg > 0) {
              org.usedSeats = Math.max(0, org.usedSeats - removedFromOrg);
            }
          } else if (deletedLinkedOrgCounts.has(org.id)) {
            org.usedSeats = Math.max(0, org.usedSeats - (deletedLinkedOrgCounts.get(org.id) ?? 0));
          }
          return true;
        });

        // If all non-platform workspace accounts have been deleted, reset primary tenant to clean empty anchor
        if (remainingWorkspaceUsers.length === 0) {
          draft.tenant.id = "ten-aegis";
          draft.tenant.name = "Aegis Workspace";
          draft.tenant.brand = {};
          draft.tenant.terms = {};
          if (draft.tenant.settings) {
            draft.tenant.settings = { ...draft.tenant.settings, contactEmail: "", contactPhone: "" };
          }
          draft.people = [];
          draft.units = [];
          draft.roles = [];
          draft.platformOrgs = draft.platformOrgs.filter((o) => o.id !== "ten-aegis");
        }

        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PLATFORM_ACCOUNT_DELETED",
          entity: targets.length === 1 ? targets[0].id : "accounts",
          after: labels.join(", "),
        });
        summaryMessage =
          targets.length === 1
            ? `Deleted account ${targets[0].displayName} (${targets[0].email}).`
            : `Deleted ${targets.length} accounts permanently.`;
        return;
      }

      if (action === "suspend") {
        const reason = String(payload?.reason ?? "").trim() || "Suspended by Platform Administrator";
        for (const t of targets) {
          if (t.id === auth.session.id) {
            throw new Error("You cannot suspend your own signed-in account.");
          }
          if (t.platformRole === "super_admin") {
            const remainingSupers = activeSuperAdmins.filter((s) => !userIds.includes(s.id));
            if (remainingSupers.length === 0) {
              throw new Error("Cannot suspend the last active Super Administrator.");
            }
          }
          t.blocked = true;
          t.blockedReason = reason;
        }
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PLATFORM_ACCOUNT_SUSPENDED",
          entity: targets.length === 1 ? targets[0].id : "accounts",
          after: `${targets.map((t) => t.email).join(", ")} · ${reason}`,
        });
        summaryMessage =
          targets.length === 1
            ? `Suspended ${targets[0].displayName}.`
            : `Suspended ${targets.length} accounts.`;
        return;
      }

      if (action === "activate") {
        for (const t of targets) {
          if (isAccountExpired(t)) {
            throw new Error(
              `${t.displayName}'s testing account expired on ${formatAccountExpiry(t.expiresAt)}. Extend its expiry date (or convert to permanent) in Review to re-enable access.`,
            );
          }
          t.blocked = false;
          t.blockedReason = undefined;
          t.failedAttempts = 0;
          t.lockedUntil = undefined;
        }
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PLATFORM_ACCOUNT_ACTIVATED",
          entity: targets.length === 1 ? targets[0].id : "accounts",
          after: targets.map((t) => t.email).join(", "),
        });
        summaryMessage =
          targets.length === 1
            ? `Activated ${targets[0].displayName}.`
            : `Activated ${targets.length} accounts.`;
        return;
      }

      if (action === "updateExpiry") {
        const t = targets[0];
        if (t.platformRole) {
          throw new Error("Platform staff accounts do not use testing expiry dates.");
        }
        const removeExpiry = Boolean(payload?.removeExpiry);
        if (removeExpiry) {
          t.expiresAt = undefined;
          t.isTestAccount = false;
          t.blocked = false;
          t.blockedReason = undefined;
          t.failedAttempts = 0;
          t.lockedUntil = undefined;
          appendAudit(draft, {
            actor: auth.session.displayName,
            action: "PLATFORM_TEST_ACCOUNT_CONVERTED",
            entity: t.id,
            after: `${t.email} converted to permanent account`,
          });
          summaryMessage = `Converted ${t.displayName} to a permanent account with no expiry date.`;
          return;
        }
        const nextIso = normalizeExpiryInput(payload?.expiresAt ? String(payload.expiresAt) : undefined);
        const nextMs = parseAccountExpiryMs(nextIso);
        if (!nextIso || !nextMs) {
          throw new Error("Choose a valid expiry date.");
        }
        const expiredNow = nextMs <= Date.now();
        t.expiresAt = nextIso;
        t.isTestAccount = true;
        if (typeof payload?.testInstitutionName === "string" && payload.testInstitutionName.trim()) {
          t.testInstitutionName = payload.testInstitutionName.trim().slice(0, 120);
        }
        if (typeof payload?.testNotes === "string") {
          t.testNotes = payload.testNotes.trim().slice(0, 300) || undefined;
        }
        if (expiredNow) {
          t.blocked = true;
          t.blockedReason = `Testing account expired on ${formatAccountExpiry(nextIso)}`;
        } else {
          t.blocked = false;
          t.blockedReason = undefined;
          t.failedAttempts = 0;
          t.lockedUntil = undefined;
        }
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PLATFORM_TEST_ACCOUNT_EXPIRY_UPDATED",
          entity: t.id,
          after: `${t.email} · expires ${formatAccountExpiry(nextIso)}`,
        });
        summaryMessage = expiredNow
          ? `Disabled ${t.displayName} (expiry set to ${formatAccountExpiry(nextIso)}).`
          : `Updated ${t.displayName}'s auto-disable date to ${formatAccountExpiry(nextIso)} and enabled access.`;
        return;
      }

      if (action === "unlock") {
        for (const t of targets) {
          t.failedAttempts = 0;
          t.lockedUntil = undefined;
        }
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PLATFORM_ACCOUNT_UNLOCKED",
          entity: targets.length === 1 ? targets[0].id : "accounts",
          after: targets.map((t) => t.email).join(", "),
        });
        summaryMessage = `Unlocked ${targets.length === 1 ? targets[0].displayName : `${targets.length} accounts`}.`;
        return;
      }

      if (action === "resetMfa") {
        for (const t of targets) {
          t.mfaEnabled = false;
          t.mfaSecret = undefined;
          t.mfaBackupCodes = undefined;
        }
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PLATFORM_ACCOUNT_MFA_RESET",
          entity: targets.length === 1 ? targets[0].id : "accounts",
          after: targets.map((t) => t.email).join(", "),
        });
        summaryMessage = `Reset 2FA for ${targets[0].displayName}.`;
        return;
      }

      if (action === "resetPassword") {
        const nextPassword = String(payload?.newPassword ?? "");
        const cfg = resolvePlatformConfig(draft.platformConfig);
        const minLen = Math.max(6, cfg.passwordMinLength || 8);
        if (nextPassword.length < minLen) {
          throw new Error(`Password must be at least ${minLen} characters.`);
        }
        const t = targets[0];
        t.passwordHash = hashPassword(nextPassword);
        t.failedAttempts = 0;
        t.lockedUntil = undefined;
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PLATFORM_ACCOUNT_PASSWORD_RESET",
          entity: t.id,
          after: `Temporary password set for ${t.email}`,
        });
        summaryMessage = `Updated password for ${t.displayName}.`;
        return;
      }

      if (action === "changeRole") {
        const nextRole = String(payload?.role ?? "") as Role;
        if (!WORKSPACE_ROLES.includes(nextRole)) {
          throw new Error("Choose a valid workspace role.");
        }
        const t = targets[0];
        if (t.platformRole) {
          throw new Error("Change platform staff roles under Platform Staff or Settings → Team & Access Control.");
        }
        const before = t.role;
        t.role = nextRole;
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PLATFORM_ACCOUNT_ROLE_CHANGED",
          entity: t.id,
          before,
          after: `${t.email} → ${nextRole}`,
        });
        summaryMessage = `Updated ${t.displayName}'s role to ${nextRole.replaceAll("_", " ")}.`;
        return;
      }

      throw new Error("Unsupported account action.");
    });

    // Clean up any pending password reset tokens in PG for permanently deleted accounts
    if (deletedIds.length > 0 && isDatabaseConfigured()) {
      try {
        await getPool().query(`DELETE FROM password_resets WHERE user_id = ANY($1::text[])`, [deletedIds]);
      } catch {
        // non-blocking
      }
    }

    const accounts = buildAccountRows(nextSnap, auth.session.id);
    return NextResponse.json(
      {
        ok: true,
        message: summaryMessage,
        accounts,
        summary: summarize(accounts),
        snapshot: redactForPlatform(nextSnap),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Account action failed.";
    const status = /sign in required/i.test(msg) ? 401 : /access|required|allow|read-only/i.test(msg) ? 403 : 400;
    return NextResponse.json(
      { ok: false, error: msg },
      { status, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
