import type { Metadata } from "next";
import { RegisterView } from "@/components/auth/register-view";
import type { PublicOrgSummary } from "@/lib/actions";
import { readStore } from "@/lib/store";

export const metadata: Metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const snapshot = await readStore();
  const seen = new Set<string>();
  const existingOrgs: PublicOrgSummary[] = [];

  for (const org of snapshot.platformOrgs ?? []) {
    if (org.status === "suspended") continue;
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
  if (activeName && !seen.has(activeName.trim().toLowerCase())) {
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
