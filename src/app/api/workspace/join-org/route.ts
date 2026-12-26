import { NextResponse } from "next/server";
import { clearSession, getSession, setSession } from "@/lib/session";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import { isAccountExpired, sanitizeSnapshotForClient } from "@/lib/suite";
import { portalCodeFor } from "@/lib/portal";
import type { Role, User } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
    }
    const checkSnap = await readStore();
    const checkUser = checkSnap.users.find((u) => u.id === session.id);
    if (!checkUser || checkUser.blocked || isAccountExpired(checkUser)) {
      await clearSession();
      return NextResponse.json({ ok: false, error: "This account is disabled or has expired." }, { status: 403 });
    }
    if (session.role === "super_admin") {
      return NextResponse.json({ ok: false, error: "Platform administrators do not join tenant organisations." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const orgId = String(body?.orgId ?? "").trim();
    const jobTitleInput = String(body?.jobTitle ?? "").trim();

    if (!orgId) {
      return NextResponse.json({ ok: false, error: "Select a registered institution to join." }, { status: 400 });
    }

    let joinedOrgName = "";
    let updatedUserRef: User | undefined;

    const snapshot = await updateStore((draft) => {
      const user = draft.users.find((u) => u.id === session.id && !u.blocked);
      if (!user) throw new Error("Your account could not be found.");
      if (user.linkedOrgId && !user.pendingOrgName) {
        throw new Error("Your account is already connected to an organisation.");
      }

      const primaryOrgId = draft.tenant.id === "ten-meridian" ? "org-meridian" : draft.tenant.id;
      const targetOrg = (draft.platformOrgs ?? []).find(
        (o) => o.id === orgId || (o.id === primaryOrgId && orgId === draft.tenant.id),
      );
      if (!targetOrg) {
        throw new Error("That institution does not exist on Aegis yet.");
      }
      if (targetOrg.status === "suspended") {
        throw new Error("That institution's workspace is currently suspended.");
      }

      joinedOrgName = targetOrg.name;
      // Never trust client-supplied elevated roles on self-join; admins/HR elevate roles upon approval.
      const effectiveRole: Role = "employee";
      const titleClean = jobTitleInput || user.pendingJobTitle || "Employee";
      const stamp = Date.now();
      const nowIso = new Date().toISOString();
      const emailClean = user.email.trim().toLowerCase();

      const existingPerson = draft.people.find(
        (p) =>
          (user.personId && p.id === user.personId && p.status !== "separated") ||
          (emailClean && p.email.toLowerCase() === emailClean && p.status !== "separated"),
      );
      if (existingPerson && existingPerson.id !== user.personId) {
        throw new Error(
          "Your work email is already in this organisation's directory. Ask HR or your administrator for your signed invitation link to link your account.",
        );
      }
      if (targetOrg.usedSeats >= targetOrg.seats) {
        throw new Error("This organisation has reached its current seat capacity. Ask your administrator to invite you or upgrade the plan.");
      }

      // Direct join requests require Organisation Admin review & approval before granting dashboard access
      user.role = effectiveRole;
      user.linkedOrgId = targetOrg.id;
      user.pendingOrgName = targetOrg.name;
      user.pendingJobTitle = titleClean;
      user.joinApprovalStatus = "pending";
      user.joinRequestedAt = nowIso;
      user.portalCode = portalCodeFor(user.username, {
        orgName: targetOrg.name,
        displayName: user.displayName,
      });
      updatedUserRef = { ...user };

      const detailLines = [
        `${user.displayName} (${user.email}, ${titleClean}) requested to join ${targetOrg.name} directly without an invitation link.`,
        "",
        "Their dashboard is locked until you verify they belong to your organisation and approve their request under Employees → Pending Join Requests.",
      ].join("\n");

      // Notify company admins, HR, and platform admins
      const companyAdmins = draft.users.filter(
        (u) => !u.platformRole && !u.blocked && u.id !== user.id && (u.role === "institution_admin" || u.role === "hr"),
      );
      for (const admin of companyAdmins) {
        draft.notices.unshift({
          id: `n-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
          userId: admin.id,
          title: `Approval required · ${user.displayName} requested to join ${targetOrg.name}`,
          body: detailLines,
          at: nowIso,
          read: false,
          href: "/app/people?tab=requests",
        });
      }
      const platformAdmins = draft.users.filter(
        (u) => !u.blocked && u.id !== user.id && (u.role === "super_admin" || Boolean(u.platformRole)),
      );
      for (const pAdmin of platformAdmins) {
        draft.notices.unshift({
          id: `n-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
          userId: pAdmin.id,
          title: `Direct signup pending org approval · ${user.displayName} (${targetOrg.name})`,
          body: detailLines,
          at: nowIso,
          read: false,
          href: `/app/platform/organisations?org=${targetOrg.id}`,
        });
      }
      draft.notices.unshift({
        id: `n-${stamp}-pending`,
        userId: user.id,
        title: `Awaiting approval from ${targetOrg.name}`,
        body: `Your request to join ${targetOrg.name} has been sent to the organisation administrator for review. Your dashboard will unlock once approved.`,
        at: nowIso,
        read: false,
        href: "/app",
      });

      appendAudit(draft, {
        actor: user.displayName,
        action: "JOIN_REQUEST_SUBMITTED",
        entity: user.id,
        after: `${user.displayName} requested to join ${targetOrg.name} from dashboard — awaiting admin approval`,
      });
    });

    if (updatedUserRef) {
      await setSession({
        id: updatedUserRef.id,
        username: updatedUserRef.username,
        displayName: updatedUserRef.displayName,
        role: updatedUserRef.role,
        personId: updatedUserRef.personId,
        sv: updatedUserRef.sessionVersion ?? 0,
        ...(session.loginOrigin ? { loginOrigin: session.loginOrigin } : {}),
      });
    }

    return NextResponse.json(
      {
        ok: true,
        pendingApproval: true,
        orgName: joinedOrgName,
        message: `Your request to join ${joinedOrgName} has been sent to the organisation administrator. Your dashboard will unlock once approved.`,
        snapshot: sanitizeSnapshotForClient(snapshot, session),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not join the institution." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
