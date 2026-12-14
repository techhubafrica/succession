"use client";

import { useState } from "react";
import { LineTabs } from "@/components/workspace/console";
import { ReportsScreen } from "@/components/workspace/modules";
import { Stage } from "@/components/workspace/stage";
import { SuccessionReports } from "@/components/workspace/suite-screens";

export default function Page() {
  const [tab, setTab] = useState("succession");
  return (
    <div className="console-page">
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "succession", label: "Succession" }, { id: "workforce", label: "Workforce" }]} />
      <Stage tab={tab}>
        {tab === "succession" ? <SuccessionReports /> : <ReportsScreen />}
      </Stage>
    </div>
  );
}
