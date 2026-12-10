import type { Metadata } from "next";
import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Pricing" };

export default function Page() {
  return (
    <Article kicker="Pricing" title="Start on the sample. Grow into the institution.">
      <p>Trial is free and opens on Meridian Bank so you can feel the chain before you import anyone. Growth is $18 per person per month billed annually, $22 monthly, and includes the brand studio, leave workflows and succession. Enterprise adds SSO, a custom domain and a conversation about residency.</p>
      <p>Removing the Aegis mark and binding a custom domain are enterprise gates, matching the plan rules in the blueprint. Payments are not collected in this build.</p>
    </Article>
  );
}
