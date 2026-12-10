"use client";

import { useState } from "react";
import { LineTabs } from "@/components/workspace/console";
import { PerformanceScreen } from "@/components/workspace/performance-screen";
import { AssessmentDesk } from "@/components/workspace/suite-screens";

export default function Page() {
  const [tab, setTab] = useState("desk");
  return (
    <div className="studio-page space-y-4">
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "desk", label: "Assessment desk" }, { id: "score", label: "Scorecard" }]} />
      {tab === "desk" ? <AssessmentDesk /> : <PerformanceScreen />}
    </div>
  );
}
