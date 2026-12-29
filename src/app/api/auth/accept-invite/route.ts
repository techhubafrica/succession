import { NextResponse } from "next/server";
import { z } from "zod";
import { superiorUserIdsForUnit, syncOrgRelationships } from "@/lib/org-sync";
import { isDatabaseConfigured } from "@/lib/db";
import { inferSexFromName } from "@/lib/gender-avatar";
import { hashPassword } from "@/lib/password";
import { lookupInviteOrgIdInPg } from "@/lib/pg-store";
import { portalCodeFor } from "@/lib/portal";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";
import { clearSession } from "@/lib/session";
import { appendAudit, updateStore } from "@/lib/store";
import type { Snapshot } from "@/lib/types";

export const dynamic = "force-dynamic";

const joinSchema = z.object({
  token: z.string().min(6),
  firstName: z.string().trim().min(1, "Enter your first name.").max(60),
  lastName: z.string().trim().min(1, "Enter your last name.").max(60),
  sex: z.enum(["male", "female"]).optional(),
  role: z.enum(["employee", "supervisor", "branch_manager", "regional_director", "hr"]).optional(),
  title: z.string().trim().max(80).optional(),
  username: z.string().trim().min(3, "Username must be at least 3 characters.").max(40),
  password: z.string().min(8, "Password must be at least 8 characters.").max(80),
  unitId: z.string().trim().min(1, "Select your branch or department."),
  supervisorId: z.string().optional(),
});

function addNotice(snapshot: Snapshot, userId: string, title: string, body: string, href?: string) {
  snapshot.notices.unshift({
    id: `nt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    title,
    body,
    at: new Date().toISOString(),
    read: false,
    href,
  });
}

/**
 * Direct JSON Route Handler for accepting an employee invitation (/join/[token]).
 * Avoids Next.js Server Action serialization/stale-deploy hangs and sets the
 * authenticated session cookie directly on the HTTP response.
 */
export async function POST(request: Request) {
  try {
    const ip = clientIpFromRequest(request);
    const rl = checkRateLimit(`auth-accept-invite:${ip}`, { limit: 15, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many invite attempts. Please wait ${rl.retryAfterSec}s.` },
        { status: 429, headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": String(rl.retryAfterSec) } },
      );
    }
    const raw = await request.json().catch(() => null);
    const parsed = joinSchema.safeParse(raw);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || "Fill every required field. Password must be at least 8 characters.";
      return NextResponse.json({ ok: false, error: firstIssue }, { status: 400 });
    }

    const cleanUsername = parsed.data.username.trim().toLowerCase().replace(/\s+/g, "");
    if (cleanUsername.length < 3) {
      return NextResponse.json({ ok: false, error: "Username must be at least 3 characters (no spaces)." }, { status: 400 });
    }

    let portalCode = "";
    const inviteOrgId = isDatabaseConfigured() ? await lookupInviteOrgIdInPg(parsed.data.token) : undefined;

    await updateStore((draft) => {
      const invite = (draft.invites ?? []).find((item) => item.token === parsed.data.token);
      if (!invite || invite.status !== "pending") {
        throw new Error("This invitation link has already been used or is no longer open.");
      }
      if (draft.users.some((user) => user.username.toLowerCase() === cleanUsername)) {
        throw new Error("That username is already taken. Please choose another username.");
      }
      if (draft.users.some((user) => user.email.toLowerCase() === invite.email.toLowerCase() && !user.blocked)) {
        throw new Error("This email already has an active account. Please sign in instead.");
      }
      // Clean up any legacy separated directory row holding this email so a re-invited employee joins cleanly
      draft.people = draft.people.filter(
        (row) => !(row.status === "separated" && row.email.trim().toLowerCase() === invite.email.trim().toLowerCase()),
      );

      const activeUnits = draft.units.filter((u) => !u.archived);
      const unit =
        activeUnits.find((item) => item.id === parsed.data.unitId) ??
        (invite.unitId ? activeUnits.find((item) => item.id === invite.unitId) : undefined) ??
        activeUnits[0];
      if (!unit) {
        throw new Error("No active branch or department found for this organisation.");
      }

      const explicitSupervisor = parsed.data.supervisorId
        ? draft.people.find((item) => item.id === parsed.data.supervisorId && item.status !== "separated")
        : undefined;

      const inviteEmailLower = invite.email.toLowerCase();
      const firstName = parsed.data.firstName.trim();
      const lastName = parsed.data.lastName.trim();
      const inviteFullName = `${firstName} ${lastName}`.trim();
      // Honor explicit position selected on the join form (never allowing self-escalation to admin), defaulting to invite.role or employee
      const effectiveRole =
        parsed.data.role ??
        (invite.role === "institution_admin" || invite.role === "super_admin" ? invite.role : invite.role || "employee");
      const defaultTitleForRole: Record<string, string> = {
        employee: "Employee",
        supervisor: "Supervisor",
        branch_manager: "Branch Manager",
        regional_director: "Regional Director",
        hr: "HR Officer",
      };
      const effectiveTitle = parsed.data.title?.trim() || invite.title || defaultTitleForRole[effectiveRole] || "Employee";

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
        } else if (effectiveTitle && (!existingPerson.title || existingPerson.title === "Team Member" || existingPerson.title === "Team member")) {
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
      portalCode = portalCodeFor(cleanUsername, { orgName: tenantOrgName, displayName: inviteFullName });

      // Remove any previously blocked stub with same ID before inserting active user
      draft.users = draft.users.filter((u) => u.id !== userId);
      draft.users.push({
        id: userId,
        username: cleanUsername,
        email: invite.email,
        passwordHash: hashPassword(parsed.data.password),
        role: effectiveRole,
        personId,
        linkedOrgId: primaryOrgId,
        displayName: inviteFullName,
        ...(resolvedSex ? { sex: resolvedSex } : {}),
        failedAttempts: 0,
        portalCode,
      });

      // Migrate any direct messages sent before login activation
      const preActivationId = `person:${personId}`;
      for (const msg of draft.messages ?? []) {
        if (msg.toUserId === preActivationId) msg.toUserId = userId;
        if (msg.fromUserId === preActivationId) msg.fromUserId = userId;
      }

      invite.status = "registered";
      invite.registeredUserId = userId;
      invite.unitId = unit.id;
      invite.supervisorId = existingPerson.supervisorId;

      syncOrgRelationships(draft);

      const superiors = superiorUserIdsForUnit(draft, unit.id, {
        supervisorPersonId: existingPerson.supervisorId,
        excludeUserIds: [userId],
      });
      for (const supUserId of superiors) {
        const supUser = draft.users.find((u) => u.id === supUserId);
        const targetHref = supUser?.role === "super_admin" ? "/app/platform/organisations" : "/app/people";
        addNotice(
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
    }, inviteOrgId);

    // Clear any existing workspace session so the newly created user signs in freshly on their login page
    await clearSession("workspace");
    const redirectTo = portalCode
      ? `/portal/${portalCode}?joined=1&username=${encodeURIComponent(cleanUsername)}`
      : `/login?joined=1&username=${encodeURIComponent(cleanUsername)}`;

    return NextResponse.json(
      { ok: true, redirectTo, portalCode, username: cleanUsername },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create your account. Please try again.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
