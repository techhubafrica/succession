import type { Metadata } from "next";
import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "AutoPilot" };

export default function Page() {
  return (
    <Article kicker="AutoPilot" title="A draft with its working shown.">
      <p>Coverage suggestions rank people in the same unit by skills, current credentials and whether they are already off. Successor notes point at empty chairs. Review drafts stay evidence-based and refuse trait language.</p>
      <p>Each item carries confidence, the reasons, and the sources. Approve, and the reliever or the slate updates. Reject, and the audit records the human. There is no path where the model declines leave, or recommends discipline, promotion or termination.</p>
    </Article>
  );
}
