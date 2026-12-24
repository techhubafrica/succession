import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { getPublicMailConfig, institutionMailScopeKey } from "@/lib/mail-store";
import { isValidEmail } from "@/lib/mail-types";
import { buildInviteEmail, sendBatchMailForScope } from "@/lib/mailer";
import { getPack } from "@/lib/packs";
import { can, canAssignRole } from "@/lib/permissions";
import { canonicalAppOrigin } from "@/lib/seo";
import { managedUnitIds, matchesInviteAudience, peopleInScope } from "@/lib/scope";
import { getSession } from "@/lib/session";
import { readStore, updateStore } from "@/lib/store";
import { isAccountExpired } from "@/lib/suite";
import type { Invite, Role, Snapshot } from "@/lib/types";

export const dynamic = "force-dynamic";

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

function primaryOrgIdFor(snapshot: Snapshot): string {
  return snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id;
}

async function upsertInvitesFast(snapshot: Snapshot, rows: Invite[]): Promise<void> {
  if (!rows.length) return;
  if (isDatabaseConfigured()) {
    const pool = getPool();
    const orgId = primaryOrgIdFor(snapshot);
    await Promise.all(
      rows.map((inv) =>
        pool.query(
          `INSERT INTO invites (id, organization_id, token, email, role, unit_id, supervisor_id, title, status, created_at, sent_at, registered_user_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (id) DO UPDATE SET
             role=EXCLUDED.role,
             unit_id=EXCLUDED.unit_id,
             supervisor_id=EXCLUDED.supervisor_id,
             title=EXCLUDED.title,
             status=EXCLUDED.status,
             sent_at=COALESCE(EXCLUDED.sent_at, invites.sent_at)`,
          [
            inv.id,
            orgId,
            inv.token,
            inv.email,
            inv.role,
            inv.unitId ?? null,
            inv.supervisorId ?? null,
            inv.title ?? null,
            inv.status,
            inv.createdAt,
            inv.sentAt ?? null,
            inv.registeredUserId ?? null,
          ],
        ),
      ),
    );
    return;
  }

  // JSON-store fallback
  await updateStore((draft) => {
    draft.invites ??= [];
    for (const inv of rows) {
      const idx = draft.invites.findIndex((existing) => existing.id === inv.id);
      if (idx >= 0) draft.invites[idx] = inv;
      else draft.invites.unshift(inv);
    }
  });
}

async function markInvitesSentFast(inviteIds: string[], sentAtIso: string): Promise<void> {
  if (!inviteIds.length) return;
  if (isDatabaseConfigured()) {
    const pool = getPool();
    await pool.query(
      `UPDATE invites SET sent_at = $1 WHERE id = ANY($2::text[]) AND status = 'pending'`,
      [sentAtIso, inviteIds],
    );
    return;
  }
  await updateStore((draft) => {
    const idSet = new Set(inviteIds);
    for (const inv of draft.invites ?? []) {
      if (idSet.has(inv.id) && inv.status === "pending") inv.sentAt = sentAtIso;
    }
  });
}

async function loadLatestInvites(snapshot: Snapshot): Promise<Invite[]> {
  if (isDatabaseConfigured()) {
    const pool = getPool();
    const orgId = primaryOrgIdFor(snapshot);
    const res = await pool.query(`SELECT * FROM invites WHERE organization_id = $1 ORDER BY created_at DESC`, [orgId]);
    return res.rows.map((r) => ({
      id: r.id,
      token: r.token,
      email: r.email,
      role: r.role,
      unitId: r.unit_id ?? undefined,
      supervisorId: r.supervisor_id ?? undefined,
      title: r.title ?? undefined,
      status: r.status,
      createdAt: r.created_at,
      sentAt: r.sent_at ?? undefined,
      registeredUserId: r.registered_user_id ?? undefined,
    }));
  }
  const fresh = await readStore();
  return fresh.invites ?? [];
}

/**
 * Ultra-fast direct JSON endpoint for sending & resending employee invitations.
 * Bypasses Next.js's serialized Server Action queue and RSC layout re-renders,
 * uses surgical single-table PostgreSQL queries, and dispatches via warm SMTP pools.
 */
export async function POST(request: Request) {
  const startedAll = Date.now();
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
    }
    if (!can(session.role, "invites.manage") && !can(session.role, "people.edit")) {
      return NextResponse.json({ ok: false, error: "You cannot send invitations from this role." }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: "singlePerson" | "resend" | "directory" | "direct";
      personId?: string;
      inviteIds?: string[];
      sendAll?: boolean;
      unitId?: string;
      audience?: "workforce" | Role;
      emails?: string[];
      role?: Role;
      supervisorId?: string;
      title?: string;
      origin?: string;
    };

    const action = body.action;
    const origin = canonicalAppOrigin();

    const snapshot = await readStore();
    const account = snapshot.users.find((u) => u.id === session.id);
    const linked = account?.personId ? snapshot.people.find((p) => p.id === account.personId) : undefined;
    const revoked = typeof account?.sessionVersion === "number" && (session.sv ?? 0) < account.sessionVersion;
    if (!account || account.blocked || isAccountExpired(account) || linked?.status === "separated" || revoked) {
      return NextResponse.json({ ok: false, error: "Your account is closed or expired." }, { status: 403 });
    }
    const effectiveSession = { ...session, role: account.role, personId: account.personId, displayName: account.displayName };
    if (!can(effectiveSession.role, "invites.manage") && !can(effectiveSession.role, "people.edit")) {
      return NextResponse.json({ ok: false, error: "You cannot send invitations from this role." }, { status: 403 });
    }

    const managed = managedUnitIds(snapshot, session);
    const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name;
    const defaults = { senderName: orgName, contactEmail: snapshot.tenant.settings?.contactEmail || "" };
    const instScopeKey = institutionMailScopeKey(snapshot.tenant.id);
    const pack = getPack(snapshot.tenant.packSlug);

    type PreparedTarget = { invite: Invite; personName?: string };
    const targets: PreparedTarget[] = [];
    const invitesToUpsert: Invite[] = [];
    let skipped = 0;

    if (action === "singlePerson") {
      const personId = String(body.personId ?? "").trim();
      const scoped = peopleInScope(snapshot, session).filter((p) => p.status !== "separated");
      const target = scoped.find((p) => p.id === personId);
      if (!target) {
        return NextResponse.json({ ok: false, error: "Employee is not active in your scope." }, { status: 404 });
      }
      const email = target.email.trim().toLowerCase();
      if (!isValidEmail(email)) {
        return NextResponse.json({ ok: false, error: `"${target.email}" is not a valid email address.` }, { status: 400 });
      }
      const existingUser = snapshot.users.find((u) => !u.blocked && (u.personId === target.id || u.email.toLowerCase() === email));
      if (existingUser) {
        return NextResponse.json({ ok: false, error: `${target.firstName} ${target.lastName} already has an active account.` }, { status: 400 });
      }

      const role: Role = STAFF_ROLES.includes(target.role) ? target.role : "employee";
      const existingPending = (snapshot.invites ?? []).find(
        (inv) => inv.email.toLowerCase() === email && inv.status === "pending",
      );
      const invite: Invite = existingPending
        ? {
            ...existingPending,
            role,
            unitId: target.unitId,
            supervisorId: target.supervisorId,
            title: target.title,
          }
        : {
            id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            token: randomBytes(9).toString("hex"),
            email,
            role,
            unitId: target.unitId,
            supervisorId: target.supervisorId,
            title: target.title,
            status: "pending",
            createdAt: new Date().toISOString(),
          };
      invitesToUpsert.push(invite);
      targets.push({ invite, personName: `${target.firstName} ${target.lastName}`.trim() });
    } else if (action === "resend") {
      const explicitIds = Array.isArray(body.inviteIds) ? body.inviteIds.map((id) => String(id).trim()).filter(Boolean) : [];
      if (!body.sendAll && explicitIds.length === 0) {
        return NextResponse.json({ ok: false, error: "No specific invitation was selected to resend." }, { status: 400 });
      }
      const idFilter = body.sendAll ? null : new Set(explicitIds);
      const matching = (snapshot.invites ?? []).filter((inv) => {
        if (inv.status !== "pending") return false;
        if (idFilter && !idFilter.has(inv.id)) return false;
        if (managed && inv.unitId && !managed.has(inv.unitId)) return false;
        return isValidEmail(inv.email);
      });
      if (!matching.length) {
        return NextResponse.json({ ok: false, error: "No pending invitations matched your selection." }, { status: 404 });
      }
      for (const inv of matching) {
        const matchedPerson = snapshot.people.find((p) => p.email.toLowerCase() === inv.email.toLowerCase());
        targets.push({
          invite: inv,
          personName: matchedPerson ? `${matchedPerson.firstName} ${matchedPerson.lastName}`.trim() : undefined,
        });
      }
    } else if (action === "directory") {
      const audience = body.audience ?? "workforce";
      if (audience !== "workforce" && !STAFF_ROLES.includes(audience)) {
        return NextResponse.json({ ok: false, error: "Choose the whole workforce or one role." }, { status: 400 });
      }
      let unitIds: Set<string> | null = managed;
      if (body.unitId) {
        if (managed && !managed.has(body.unitId)) {
          return NextResponse.json({ ok: false, error: "That part of the institution is outside your view." }, { status: 403 });
        }
        unitIds = unitTreeIds(snapshot, body.unitId);
        if (managed) unitIds = new Set([...unitIds].filter((id) => managed.has(id)));
      }
      const people = snapshot.people.filter((row) => {
        if (row.status === "separated") return false;
        if (unitIds && !unitIds.has(row.unitId)) return false;
        return matchesInviteAudience(row, audience);
      });
      if (!people.length) {
        return NextResponse.json({ ok: false, error: "Nobody in that selection is waiting in the directory." }, { status: 400 });
      }
      const now = new Date().toISOString();
      const seenEmails = new Set<string>();
      for (const row of people) {
        const email = row.email.trim().toLowerCase();
        if (!isValidEmail(email) || seenEmails.has(email)) {
          skipped += 1;
          continue;
        }
        seenEmails.add(email);
        const existingUser = snapshot.users.find((u) => !u.blocked && (u.email.toLowerCase() === email || u.personId === row.id));
        if (existingUser) {
          skipped += 1;
          continue;
        }
        const role: Role = STAFF_ROLES.includes(row.role) ? row.role : "employee";
        const existingPending = (snapshot.invites ?? []).find(
          (inv) => inv.email.toLowerCase() === email && inv.status === "pending",
        );
        const invite: Invite = existingPending
          ? {
              ...existingPending,
              role,
              unitId: row.unitId,
              supervisorId: row.supervisorId,
              title: row.title,
            }
          : {
              id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              token: randomBytes(9).toString("hex"),
              email,
              role,
              unitId: row.unitId,
              supervisorId: row.supervisorId,
              title: row.title,
              status: "pending",
              createdAt: now,
            };
        invitesToUpsert.push(invite);
        targets.push({ invite, personName: `${row.firstName} ${row.lastName}`.trim() });
      }
      if (!targets.length) {
        return NextResponse.json({ ok: false, error: "Everyone in that selection already has an active account." }, { status: 400 });
      }
    } else if (action === "direct") {
      const role: Role = body.role && STAFF_ROLES.includes(body.role) ? body.role : "employee";
      if (!canAssignRole(account.role, role)) {
        return NextResponse.json(
          { ok: false, error: `Your role cannot invite users with the "${role.replaceAll("_", " ")}" role.` },
          { status: 403 },
        );
      }
      const emails = [...new Set((body.emails ?? []).map((e) => String(e).trim().toLowerCase()).filter((e) => isValidEmail(e)))];
      if (!emails.length) {
        return NextResponse.json({ ok: false, error: "Add at least one valid email address." }, { status: 400 });
      }
      const inviterPerson = session.personId ? snapshot.people.find((p) => p.id === session.personId) : undefined;
      let resolvedUnitId = body.unitId || inviterPerson?.unitId || snapshot.units.find((u) => !u.archived)?.id;
      if (managed && resolvedUnitId && !managed.has(resolvedUnitId)) {
        resolvedUnitId = inviterPerson?.unitId ?? [...managed][0];
      }
      const targetUnit = resolvedUnitId ? snapshot.units.find((u) => u.id === resolvedUnitId && !u.archived) : undefined;
      const resolvedSupervisorId = body.supervisorId || targetUnit?.headId || inviterPerson?.id;
      const now = new Date().toISOString();

      for (const email of emails) {
        if (snapshot.users.some((u) => u.email.toLowerCase() === email && !u.blocked)) {
          skipped += 1;
          continue;
        }
        const matchedPerson = snapshot.people.find((p) => p.email.toLowerCase() === email);
        const existingPending = (snapshot.invites ?? []).find(
          (inv) => inv.email.toLowerCase() === email && inv.status === "pending",
        );
        const invite: Invite = existingPending
          ? {
              ...existingPending,
              role,
              unitId: resolvedUnitId,
              supervisorId: resolvedSupervisorId,
              title: body.title?.trim() || existingPending.title || matchedPerson?.title,
            }
          : {
              id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              token: randomBytes(9).toString("hex"),
              email,
              role,
              unitId: resolvedUnitId,
              supervisorId: resolvedSupervisorId,
              title: body.title?.trim() || matchedPerson?.title || "Team member",
              status: "pending",
              createdAt: now,
            };
        invitesToUpsert.push(invite);
        targets.push({
          invite,
          personName: matchedPerson ? `${matchedPerson.firstName} ${matchedPerson.lastName}`.trim() : undefined,
        });
      }
      if (!targets.length) {
        return NextResponse.json({ ok: false, error: "All provided email addresses already have active accounts." }, { status: 400 });
      }
    } else {
      return NextResponse.json({ ok: false, error: "Unsupported dispatch action." }, { status: 400 });
    }

    // 1. Save new/updated invite rows with a surgical single-table upsert
    if (invitesToUpsert.length > 0) {
      await upsertInvitesFast(snapshot, invitesToUpsert);
    }

    // 2. Check configured institution mail readiness and dispatch immediately via warm SMTP pool
    const mailCfg = await getPublicMailConfig(instScopeKey, "institution", defaults);
    if (!mailCfg.ready) {
      const latestInvites = await loadLatestInvites(snapshot);
      if (action === "resend") {
        return NextResponse.json(
          {
            ok: false,
            error: "Connect your Institution Email (SMTP / Quick Gmail) under Settings → Email & SMTP first so invitation emails can be dispatched directly.",
          },
          { status: 400 },
        );
      }
      return NextResponse.json({
        ok: true,
        total: targets.length,
        prepared: targets.length,
        skipped,
        emailed: 0,
        failed: 0,
        sentEmails: [],
        failedEmails: [],
        failures: [],
        fromEmail: mailCfg.effectiveFrom,
        durationMs: Date.now() - startedAll,
        mailReady: false,
        invites: latestInvites,
      });
    }

    const batch = await sendBatchMailForScope({
      scopeKey: instScopeKey,
      scope: "institution",
      sentBy: session.displayName,
      defaults,
      items: targets.map(({ invite, personName }) => {
        const content = buildInviteEmail({
          orgName,
          inviteUrl: `${origin}/join/${invite.token}`,
          roleLabel: pack.roleTitles[invite.role] ?? invite.role,
          title: invite.title,
          personName,
        });
        return { to: invite.email, subject: content.subject, html: content.html, text: content.text };
      }),
    });

    // 3. Mark sent_at ONLY for delivered emails with a single SQL UPDATE (~5ms)
    if (batch.sent > 0) {
      const sentEmailSet = new Set(batch.sentEmails.map((e) => e.toLowerCase()));
      const deliveredIds = targets
        .filter((t) => sentEmailSet.has(t.invite.email.toLowerCase()))
        .map((t) => t.invite.id);
      await markInvitesSentFast(deliveredIds, new Date().toISOString());
    }

    const latestInvites = await loadLatestInvites(snapshot);
    return NextResponse.json(
      {
        ok: true,
        total: targets.length,
        prepared: targets.length,
        skipped,
        emailed: batch.sent,
        failed: batch.failed,
        sentEmails: batch.sentEmails,
        failedEmails: batch.failedEmails,
        failures: batch.failures,
        fromEmail: batch.fromEmail || mailCfg.effectiveFrom,
        durationMs: Date.now() - startedAll,
        mailReady: true,
        invites: latestInvites,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not dispatch invitation email(s)." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
