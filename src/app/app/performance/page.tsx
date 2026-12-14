"use client";

import { useState } from "react";
import { LineTabs } from "@/components/workspace/console";
import { PerformanceScreen } from "@/components/workspace/performance-screen";
import { Stage } from "@/components/workspace/stage";
import { AssessmentDesk } from "@/components/workspace/suite-screens";

export default function Page() {
  const [tab, setTab] = useState("desk");
  return (
    <div className="console-page">
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "desk", label: "Assessment desk" }, { id: "score", label: "Scorecard" }]} />
      <Stage tab={tab}>
        {tab === "desk" ? <AssessmentDesk /> : <PerformanceScreen />}
      </Stage>
    </div>
  );
}
