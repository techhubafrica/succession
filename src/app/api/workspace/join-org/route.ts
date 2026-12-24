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
      // Never trust client-supplied elevated roles on self-join; admins/HR elevate roles in People/Invites.
      const effectiveRole: Role = "employee";
      const titleClean = jobTitleInput || user.pendingJobTitle || "Employee";

      const stamp = Date.now();
      const today = new Date().toISOString().slice(0, 10);
      const emailClean = user.email.trim().toLowerCase();
      const parts = user.displayName.trim().split(/\s+/).filter(Boolean);
      const firstName = parts[0] || user.displayName;
      const lastName = parts.slice(1).join(" ") || "Member";

      let activeUnits = draft.units.filter((u) => !u.archived);
      if (activeUnits.length === 0) {
        const rootUnit = {
          id: `u-root-${stamp}`,
          name: targetOrg.name,
          kind: "organisation" as const,
          parentId: null,
        };
        draft.units.push(rootUnit);
        activeUnits = [rootUnit];
      }
      const defaultUnit =
        activeUnits.find((u) => u.kind === "department" || u.kind === "branch") ??
        activeUnits.find((u) => !u.parentId) ??
        activeUnits[0];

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
      const personId = existingPerson?.id ?? `p-${stamp}`;
      if (!existingPerson) {
        if (targetOrg.usedSeats >= targetOrg.seats) {
          throw new Error("This organisation has reached its current seat capacity. Ask your administrator to invite you or upgrade the plan.");
        }
        let seq = 1001 + draft.people.length;
        let staffId = `EMP-${seq}`;
        while (draft.people.some((p) => p.staffId.toLowerCase() === staffId.toLowerCase())) {
          seq += 1;
          staffId = `EMP-${seq}`;
        }
        draft.people.push({
          id: personId,
          staffId,
          firstName,
          lastName,
          email: emailClean,
          title: titleClean,
          unitId: defaultUnit.id,
          role: effectiveRole,
          hiredOn: today,
          status: "active",
          potential: 2,
          skills: [],
          credentials: [],
        });
      } else {
        existingPerson.title = titleClean || existingPerson.title;
        existingPerson.role = effectiveRole;
      }

      user.personId = personId;
      user.role = effectiveRole;
      user.linkedOrgId = targetOrg.id;
      user.pendingOrgName = undefined;
      user.pendingJobTitle = undefined;
      user.portalCode = portalCodeFor(user.username, {
        orgName: targetOrg.name,
        displayName: user.displayName,
      });
      updatedUserRef = { ...user };

      // Keep platform org member list & seat counts aligned
      if (targetOrg.id !== primaryOrgId) {
        const targetUnitId = targetOrg.units?.[0]?.id ?? `${targetOrg.id}-root`;
        const alreadyMember = (targetOrg.members ?? []).some((m) => m.id === personId);
        if (!alreadyMember) {
          targetOrg.members = [
            ...(targetOrg.members ?? []),
            { id: personId, name: user.displayName, title: titleClean, unitId: targetUnitId },
          ];
        }
        targetOrg.usedSeats = Math.max(targetOrg.usedSeats, targetOrg.members?.length ?? 1);
      } else {
        const activeHeadcount = draft.people.filter((p) => p.status !== "separated").length;
        targetOrg.usedSeats = Math.max(targetOrg.usedSeats, activeHeadcount);
      }

      // Notify company admins & HR
      const companyAdmins = draft.users.filter(
        (u) => !u.platformRole && !u.blocked && u.id !== user.id && (u.role === "institution_admin" || u.role === "hr"),
      );
      const nowIso = new Date().toISOString();
      for (const admin of companyAdmins) {
        draft.notices.unshift({
          id: `n-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
          userId: admin.id,
          title: `Employee connected · ${user.displayName}`,
          body: `${user.displayName} (${user.email}, ${titleClean}) searched and joined ${targetOrg.name} from their personal dashboard.`,
          at: nowIso,
          read: false,
          href: "/app/people",
        });
      }
      draft.notices.unshift({
        id: `n-${stamp}-welcome`,
        userId: user.id,
        title: `Connected to ${targetOrg.name}`,
        body: `Your account is now connected to ${targetOrg.name} as ${titleClean}.`,
        at: nowIso,
        read: false,
        href: "/app",
      });

      appendAudit(draft, {
        actor: user.displayName,
        action: "EMPLOYEE_JOINED_ORG",
        entity: user.id,
        after: `${user.displayName} joined ${targetOrg.name} (${effectiveRole}) from dashboard`,
      });
    });

    if (updatedUserRef) {
      await setSession({
        id: updatedUserRef.id,
        username: updatedUserRef.username,
        displayName: updatedUserRef.displayName,
        role: updatedUserRef.role,
        personId: updatedUserRef.personId,
        ...(session.loginOrigin ? { loginOrigin: session.loginOrigin } : {}),
      });
    }

    return NextResponse.json(
      {
        ok: true,
        orgName: joinedOrgName,
        message: `You are now connected to ${joinedOrgName}!`,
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
