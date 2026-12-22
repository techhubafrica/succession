import type { Metadata } from "next";
import { RegisterView } from "@/components/auth/register-view";
import type { PublicOrgSummary } from "@/lib/actions";
import { techHubMetadata } from "@/lib/seo";
import { readStore } from "@/lib/store";

export const metadata: Metadata = techHubMetadata({
  title: "Create account",
  ogTitle: "TechHubAfrica — Create Your Workspace Account",
  description: "Start your institution workspace on TechHubAfrica for succession planning, performance, and leave governance.",
});
export const dynamic = "force-dynamic";

export default async function Page() {
  const snapshot = await readStore();
  const seen = new Set<string>();
  const existingOrgs: PublicOrgSummary[] = [];

  const hasWorkspaceUsers = snapshot.users.some((u) => !u.platformRole && !u.blocked);
  for (const org of snapshot.platformOrgs ?? []) {
    if (org.status === "suspended") continue;
    if (org.id === "ten-aegis" && !hasWorkspaceUsers) continue;
    const key = org.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    existingOrgs.push({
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
    existingOrgs.unshift({
      id: snapshot.tenant.id === "ten-meridian" ? "org-meridian" : snapshot.tenant.id,
      name: activeName,
      industry: snapshot.tenant.settings?.industry || snapshot.tenant.sectorLabel,
      country: snapshot.tenant.country,
      logoUrl: snapshot.tenant.brand?.logoDataUrl,
    });
  }

  return <RegisterView existingOrgs={existingOrgs} />;
}
