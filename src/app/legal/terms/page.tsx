import type { Metadata } from "next";
import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Terms" };

export default function Page() {
  return (
    <Article
      kicker="Legal · Terms"
      title="Terms of Service"
      summary="Usage scope, human-in-the-loop governance responsibilities, and statutory compliance notices."
    >
      <h2 className="display text-2xl">1. Platform Governance</h2>
      <p>
        Workforce Development &amp; Continuity provides succession planning, performance appraisals, leave approval routing, organisational structure management, live Brand Studio theming, and human-gated AutoPilot recommendations. Institutions retain full authority over all staffing, leave, and promotion decisions.
      </p>

      <h2 className="display text-2xl">2. Human Responsibility & Statutory Leave</h2>
      <p>
        While Workforce Development &amp; Continuity models configurable statutory leave entitlements, weekend exclusions, and approval hierarchies, organisations should verify statutory minimums and employment policies with qualified legal counsel for their jurisdiction before relying on automated calculations.
      </p>

      <h2 className="display text-2xl">3. Account Security</h2>
      <p>
        Administrators are responsible for safeguarding personal portal URLs, enforcing strong passwords, and revoking access promptly when a member separates from the institution.
      </p>
    </Article>
  );
}
