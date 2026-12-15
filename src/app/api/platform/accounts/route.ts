import { NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { getSession } from "@/lib/session";
import { hashPassword } from "@/lib/password";
import { portalCodeFor } from "@/lib/portal";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import { hasPlatformPermission, PLATFORM_LABEL, resolvePlatformConfig } from "@/lib/suite";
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
  status: "active" | "suspended" | "locked";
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
};

async function authorizeAccounts(requireWrite = false) {
  const session = await getSession();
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
    const status: PlatformAccountRow["status"] = u.blocked ? "suspended" : locked ? "locked" : "active";
    return {
      id: u.id,
      displayName: u.displayName,
      username: u.username,
      email: u.email,
      role: u.role,
      platformRole: u.platformRole,
      platformRoleLabel: u.platformRole ? PLATFORM_LABEL[u.platformRole] : undefined,
      organizationName: u.platformRole ? "Platform Control Plane" : orgName,
      status,
      blocked: Boolean(u.blocked),
      blockedReason: u.blockedReason,
      failedAttempts: u.failedAttempts ?? 0,
      lockedUntil: locked ? u.lockedUntil : undefined,
      mfaEnabled: Boolean(u.mfaEnabled && u.mfaSecret),
      portalCode: u.portalCode,
      avatarDataUrl: u.avatarDataUrl,
      lastSessionAt: latest?.at,
      lastSessionResult: latest?.result,
      recentSessions: userSessions,
      isSelf: u.id === currentUserId,
    };
  });
}

function summarize(rows: PlatformAccountRow[]) {
  return {
    total: rows.length,
    active: rows.filter((r) => r.status === "active").length,
    suspended: rows.filter((r) => r.status === "suspended").length,
    locked: rows.filter((r) => r.status === "locked").length,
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
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not load accounts." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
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
      const displayName = String(payload?.displayName ?? "").trim();
      const email = String(payload?.email ?? "").trim().toLowerCase();
      const username = String(payload?.username ?? email).trim().toLowerCase();
      const password = String(payload?.password ?? "");
      const role = String(payload?.role ?? "institution_admin") as Role;

      if (displayName.length < 2) {
        return NextResponse.json({ ok: false, error: "Enter the user's full name." }, { status: 400 });
      }
      if (!isValidEmail(email)) {
        return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
      }
      if (!WORKSPACE_ROLES.includes(role)) {
        return NextResponse.json({ ok: false, error: "Choose a valid workspace role." }, { status: 400 });
      }
      const cfg = resolvePlatformConfig(auth.snapshot.platformConfig);
      const minLen = Math.max(6, cfg.passwordMinLength || 8);
      if (password.length < minLen) {
        return NextResponse.json({ ok: false, error: `Password must be at least ${minLen} characters.` }, { status: 400 });
      }

      let createdPortalCode = "";
      const nextSnap = await updateStore((draft) => {
        if (draft.users.some((u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username)) {
          throw new Error("An account with that email or username already exists.");
        }
        const id = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const orgName = draft.tenant.brand.brandName || draft.tenant.name || "Workspace";
        createdPortalCode = portalCodeFor(username, { orgName, displayName });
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
        });
        appendAudit(draft, {
          actor: auth.session.displayName,
          action: "PLATFORM_ACCOUNT_CREATED",
          entity: id,
          after: `${displayName} <${email}> (${role})`,
        });
      });

      const accounts = buildAccountRows(nextSnap, auth.session.id);
      return NextResponse.json(
        {
          ok: true,
          message: `Account created for ${displayName}.`,
          created: { displayName, email, username, password, portalCode: createdPortalCode, role },
          accounts,
          summary: summarize(accounts),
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
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Account action failed." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
