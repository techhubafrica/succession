import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JoinView } from "@/components/auth/join-view";
import { isDatabaseConfigured } from "@/lib/db";
import { lookupInviteOrgIdInPg } from "@/lib/pg-store";
import { techHubMetadata } from "@/lib/seo";
import { readStore } from "@/lib/store";

export const metadata: Metadata = techHubMetadata({
  title: "Join your institution",
  ogTitle: "TechHubAfrica — Workspace Invitation",
  description: "Accept your invitation and create your account on TechHubAfrica.",
});
export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inviteOrgId = isDatabaseConfigured() ? await lookupInviteOrgIdInPg(token) : undefined;
  const snapshot = await readStore(inviteOrgId);
  const invite = snapshot.invites?.find((item) => item.token === token);
  if (!invite) notFound();
  const orgName = snapshot.tenant.brand.brandName || snapshot.tenant.name;
  const fallbackLogo = snapshot.tenant.id === "ten-meridian" ? "/brand/meridian-mark.jpg" : undefined;
  const matchedPerson = snapshot.people.find(
    (person) => person.status !== "separated" && person.email.trim().toLowerCase() === invite.email.trim().toLowerCase(),
  );
  return (
    <JoinView
      company={orgName}
      orgLogoUrl={snapshot.tenant.brand.logoDataUrl || fallbackLogo}
      orgPrimary={snapshot.tenant.brand.primary}
      orgAccent={snapshot.tenant.brand.accent}
      email={invite.email}
      token={invite.token}
      status={invite.status}
      title={invite.title || matchedPerson?.title}
      role={invite.role}
      suggestedFirstName={matchedPerson?.firstName}
      suggestedLastName={matchedPerson?.lastName}
      suggestedUnitId={invite.unitId || matchedPerson?.unitId}
      suggestedSupervisorId={invite.supervisorId || matchedPerson?.supervisorId}
      units={invite.status === "pending" ? snapshot.units.filter((unit) => !unit.archived).map((unit) => ({ id: unit.id, parentId: unit.parentId, name: unit.name, kind: unit.kind })) : []}
      people={invite.status === "pending" ? snapshot.people.filter((person) => person.status !== "separated").map((person) => ({ id: person.id, name: `${person.firstName} ${person.lastName}`, title: person.title, unitId: person.unitId, role: person.role })) : []}
    />
  );
}
