import { NextResponse } from "next/server";
import { clearSession, getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import { isAccountExpired, sanitizeSnapshotForClient } from "@/lib/suite";
import { assessSuccessor, buildDefaultRequirementsForPosition } from "@/lib/succession-engine";
import { fullName } from "@/lib/scope";
import type { CriticalRole } from "@/lib/types";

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
      return NextResponse.json({ ok: false, error: "Succession planning is scoped to organisation workspaces." }, { status: 403 });
    }
    if (!can(session.role, "succession.edit") || session.role === "auditor") {
      return NextResponse.json({ ok: false, error: "Your role does not have permission to edit succession plans." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "");

    if (action === "createPositionsBatch") {
      const items = Array.isArray(body?.positions) ? body.positions : [];
      if (items.length === 0) {
        return NextResponse.json({ ok: false, error: "Select or enter at least one strategic position." }, { status: 400 });
      }
      const band = (val: unknown, fallback: 1 | 2 | 3 | 4 | 5) => {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(5, Math.max(1, Math.round(n))) as 1 | 2 | 3 | 4 | 5;
      };
      const createdRoleIds: string[] = [];
      let addedCount = 0;
      let existingCount = 0;

      const snapshot = await updateStore((draft) => {
        const activeUnits = draft.units.filter((u) => !u.archived);
        const fallbackUnit = activeUnits.find((u) => !u.parentId) ?? activeUnits[0];
        if (!fallbackUnit) throw new Error("Create at least one organisational unit before designating positions.");
        const today = new Date().toISOString().slice(0, 10);

        items.slice(0, 30).forEach((raw: Record<string, unknown>, idx: number) => {
          const title = String(raw?.title ?? "").trim();
          if (title.length < 2) return;
          const unitIdInput = String(raw?.unitId ?? "").trim();
          const unit = activeUnits.find((u) => u.id === unitIdInput) ?? fallbackUnit;
          const holderIdInput = String(raw?.holderId ?? "").trim();
          const holder = holderIdInput
            ? draft.people.find((p) => p.id === holderIdInput && p.status !== "separated")
            : undefined;
          const criticalityRaw = String(raw?.criticality ?? "strategic");
          const criticality: CriticalRole["criticality"] =
            criticalityRaw === "operational" || criticalityRaw === "specialist" ? criticalityRaw : "strategic";
          const impact = band(raw?.impact, 4);
          const vacancy = band(raw?.vacancy, 3);
          const retirementRisk = band(raw?.retirementRisk, 2);
          const description = String(raw?.description ?? "").trim();

          const existing = draft.roles.find(
            (r) => r.title.trim().toLowerCase() === title.toLowerCase() && r.unitId === unit.id,
          );
          if (existing) {
            createdRoleIds.push(existing.id);
            existingCount += 1;
            if (!existing.requirements?.length) {
              existing.requirements = buildDefaultRequirementsForPosition(title);
            }
            if (holder && !existing.holderId) existing.holderId = holder.id;
            return;
          }

          const roleId = `cr-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
          createdRoleIds.push(roleId);
          addedCount += 1;
          draft.roles.push({
            id: roleId,
            title,
            unitId: unit.id,
            holderId: holder?.id,
            impact,
            vacancy,
            retirementRisk,
            criticality,
            description: description || `Designated for AI-assisted succession planning within ${unit.name}.`,
            requirements: buildDefaultRequirementsForPosition(title),
            successors: [],
            successionHistory: [
              { at: today, event: `Strategic role designated for succession planning by ${session.displayName}.` },
            ],
          });
        });

        if (createdRoleIds.length === 0) {
          throw new Error("Enter at least one valid position title (2+ characters).");
        }

        appendAudit(draft, {
          actor: session.displayName,
          action: "SUCCESSION_POSITIONS_BATCH_DESIGNATED",
          entity: createdRoleIds[0],
          after: `${addedCount} new strategic role(s) added${existingCount ? `, ${existingCount} already present` : ""}`,
        });
      });

      return NextResponse.json(
        {
          ok: true,
          roleId: createdRoleIds[0],
          roleIds: createdRoleIds,
          addedCount,
          message:
            addedCount > 0
              ? `Added ${addedCount} strategic position${addedCount === 1 ? "" : "s"} for succession planning with competency profiles.`
              : `Opened ${existingCount} existing strategic position${existingCount === 1 ? "" : "s"}.`,
          snapshot: sanitizeSnapshotForClient(snapshot, session),
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    if (action === "createPosition") {
      const title = String(body?.title ?? "").trim();
      const unitIdInput = String(body?.unitId ?? "").trim();
      const holderIdInput = String(body?.holderId ?? "").trim();
      const criticalityRaw = String(body?.criticality ?? "strategic");
      const criticality: CriticalRole["criticality"] =
        criticalityRaw === "operational" || criticalityRaw === "specialist" ? criticalityRaw : "strategic";
      const band = (val: unknown, fallback: 1 | 2 | 3 | 4 | 5) => {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(5, Math.max(1, Math.round(n))) as 1 | 2 | 3 | 4 | 5;
      };
      const impact = band(body?.impact, 4);
      const vacancy = band(body?.vacancy, 3);
      const retirementRisk = band(body?.retirementRisk, 2);
      const description = String(body?.description ?? "").trim();

      if (title.length < 2) {
        return NextResponse.json({ ok: false, error: "Enter a position title (at least 2 characters)." }, { status: 400 });
      }

      let resolvedRoleId = "";
      let alreadyExisted = false;

      const snapshot = await updateStore((draft) => {
        const activeUnits = draft.units.filter((u) => !u.archived);
        const unit =
          activeUnits.find((u) => u.id === unitIdInput) ??
          activeUnits.find((u) => !u.parentId) ??
          activeUnits[0];
        if (!unit) throw new Error("Create at least one organisational unit before designating a position.");

        const holder = holderIdInput
          ? draft.people.find((p) => p.id === holderIdInput && p.status !== "separated")
          : undefined;

        const existing = draft.roles.find(
          (r) => r.title.trim().toLowerCase() === title.toLowerCase() && r.unitId === unit.id,
        );
        if (existing) {
          resolvedRoleId = existing.id;
          alreadyExisted = true;
          if (!existing.requirements?.length) {
            existing.requirements = buildDefaultRequirementsForPosition(title);
          }
          if (holder && !existing.holderId) {
            existing.holderId = holder.id;
          }
          return;
        }

        const roleId = `cr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        resolvedRoleId = roleId;
        const today = new Date().toISOString().slice(0, 10);

        draft.roles.push({
          id: roleId,
          title,
          unitId: unit.id,
          holderId: holder?.id,
          impact,
          vacancy,
          retirementRisk,
          criticality,
          description:
            description ||
            `Designated for AI-assisted succession planning within ${unit.name}.`,
          requirements: buildDefaultRequirementsForPosition(title),
          successors: [],
          successionHistory: [
            {
              at: today,
              event: `Position designated for succession planning by ${session.displayName}.`,
            },
          ],
        });

        appendAudit(draft, {
          actor: session.displayName,
          action: "SUCCESSION_POSITION_DESIGNATED",
          entity: roleId,
          after: `${title} (${unit.name}) · ${criticality}`,
        });
      });

      return NextResponse.json(
        {
          ok: true,
          roleId: resolvedRoleId,
          alreadyExisted,
          message: alreadyExisted
            ? `${title} is already on your succession roster — opened it for AI analysis.`
            : `${title} added for succession planning with a default competency profile.`,
          snapshot: sanitizeSnapshotForClient(snapshot, session),
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    if (action === "commitSelectorPick") {
      const roleId = String(body?.roleId ?? "").trim();
      const personId = String(body?.personId ?? "").trim();
      const mode =
        body?.mode === "fair_random"
          ? "fair_random"
          : body?.mode === "top_consensus"
            ? "top_consensus"
            : "ai_weighted";
      const compositeScore = Number(body?.compositeScore ?? 0);
      const rationale = String(body?.rationale ?? "").trim();
      const modeLabel =
        mode === "fair_random"
          ? "Board Fair Tie-Breaker random draw"
          : mode === "top_consensus"
            ? "AI analysis top pick"
            : "AI-weighted random draw";

      if (!roleId || !personId) {
        return NextResponse.json({ ok: false, error: "Position and selected candidate are required." }, { status: 400 });
      }

      let winnerName = "";
      let positionTitle = "";

      const snapshot = await updateStore((draft) => {
        const role = draft.roles.find((r) => r.id === roleId);
        if (!role) throw new Error("Selected position could not be found.");
        const person = draft.people.find((p) => p.id === personId && p.status !== "separated");
        if (!person) throw new Error("Selected employee could not be found.");
        if (role.holderId === person.id) {
          throw new Error("The current holder of this position cannot be nominated as their own successor.");
        }

        winnerName = fullName(person);
        positionTitle = role.title;

        const assessment = assessSuccessor(role, person, draft.competencyRatings ?? []);
        const existing = role.successors.find((s) => s.personId === person.id);
        const noteText =
          rationale ||
          `Chosen by Succession Selector Engine (${modeLabel}, score ${compositeScore}/100).`;

        if (existing) {
          existing.note = noteText;
          existing.rank = 1;
          if (assessment.complete && assessment.readiness !== "not_assessed") {
            existing.readiness = assessment.readiness;
            existing.provisional = false;
          }
        } else {
          role.successors.unshift({
            personId: person.id,
            readiness: assessment.complete && assessment.readiness !== "not_assessed" ? assessment.readiness : "not_ready",
            provisional: !(assessment.complete && assessment.readiness !== "not_assessed"),
            note: noteText,
            rank: 1,
          });
        }

        // Keep #1 on top and re-index ranks cleanly
        const picked = role.successors.find((s) => s.personId === person.id)!;
        const others = role.successors.filter((s) => s.personId !== person.id);
        role.successors = [picked, ...others].map((row, idx) => ({ ...row, rank: idx + 1 }));

        const today = new Date().toISOString().slice(0, 10);
        role.successionHistory = [
          ...(role.successionHistory ?? []),
          {
            at: today,
            event: `${winnerName} selected as #1 recommended successor via AI Selector Engine (${compositeScore}/100) by ${session.displayName}.`,
          },
        ];

        appendAudit(draft, {
          actor: session.displayName,
          action: "SUCCESSION_AI_SELECTOR_PICK",
          entity: `${role.id}:${person.id}`,
          after: `${winnerName} → ${role.title} (${mode}, score ${compositeScore}/100)`,
        });
      });

      return NextResponse.json(
        {
          ok: true,
          message: `${winnerName} has been recorded as the #1 successor for ${positionTitle}.`,
          snapshot: sanitizeSnapshotForClient(snapshot, session),
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    return NextResponse.json({ ok: false, error: "Unsupported succession action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Succession action failed." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
