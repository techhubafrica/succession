import type { Metadata } from "next";
import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Features" };

export default function Page() {
  return (
    <Article kicker="Product" title="The operating picture, not another portal.">
      <p>Succession shows the chair, the holder, the readiness and the gap. Performance cascades a company objective into a weighted score with a red, amber or green reading. Leave shows the exact person holding the request, and lets the employee nudge them without sending a chase message by hand.</p>
      <p>Organisation zooms from the group to the team. Sections can be renamed or merged, and the people who move are listed before you confirm. The brand studio republishes colours, radius and the words on the screen without a deployment.</p>
      <p>Every one of those rooms reads the industry pack. A bank says associate, branch and KPI. A school says educator, campus and growth plan. The components never ask which sector they are in.</p>
    </Article>
  );
}
