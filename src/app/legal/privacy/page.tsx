import type { Metadata } from "next";
import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return (
    <Article
      kicker="Legal · Privacy"
      title="Privacy Policy"
      summary="How Workforce Development & Continuity handles workspace records, personal portal preferences, and institutional data residency."
    >
      <h2 className="display text-2xl">1. Institutional Data Ownership</h2>
      <p>
        Workspace records belong exclusively to the organisation operating the tenant. In PostgreSQL deployments, data is persisted strictly inside the institution&apos;s configured database with TLS encryption in transit. Employee records are never shared across organisations or sent to external advertising trackers.
      </p>

      <h2 className="display text-2xl">2. Essential Device Preferences</h2>
      <p>
        Workforce Development &amp; Continuity stores lightweight local preferences on your device solely for your selected interface language, colour mode (light or dark), and acknowledgement of the privacy notice. Authentication sessions use HTTP-only HMAC-SHA256 signed cookies.
      </p>

      <h2 className="display text-2xl">3. Regulatory Alignment</h2>
      <p>
        Controls are structured to support consent tracking, data export (CSV, Excel, JSON), audit traceability, and account erasure aligned with GDPR and the Ghana Data Protection Act (Act 843).
      </p>
    </Article>
  );
}
