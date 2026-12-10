import type { Metadata } from "next";
import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Terms" };

export default function Page() {
  return (
    <Article kicker="Legal" title="Terms">
      <p>Aegis in this build is a demonstration of the R0 product: packs, brand, organisation, performance, leave and a human-gated AutoPilot. It is not a certified HR system of record and it does not give legal advice on statutory leave. Confirm entitlements with your counsel before you rely on a number.</p>
    </Article>
  );
}
