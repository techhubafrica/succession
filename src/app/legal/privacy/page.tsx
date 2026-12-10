import type { Metadata } from "next";
import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return (
    <Article kicker="Legal" title="Privacy">
      <p>The demo keeps workspace data in a local JSON file on the machine running Aegis. It is not sent to a model. Product-guide answers are written in the app. A preference flag remembers that you accepted the cookie notice and which language you chose.</p>
      <p>Production is designed for consent records, export and erasure under GDPR and the Ghana Data Protection Act. Those workflows are specified, not shipped, in this release.</p>
    </Article>
  );
}
