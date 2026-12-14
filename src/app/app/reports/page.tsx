"use client";

import { useState } from "react";
import { LineTabs } from "@/components/workspace/console";
import { ReportsScreen } from "@/components/workspace/modules";
import { WorkspaceReportsView } from "@/components/workspace/reports-hub";
import { Stage } from "@/components/workspace/stage";
import { SuccessionReports } from "@/components/workspace/suite-screens";

export default function Page() {
  const [tab, setTab] = useState("overview");
  return (
    <div className="console-page">
      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "succession", label: "Succession" },
          { id: "workforce", label: "Workforce" },
        ]}
      />
      <Stage tab={tab}>
        {tab === "overview" ? (
          <WorkspaceReportsView />
        ) : tab === "succession" ? (
          <SuccessionReports />
        ) : (
          <ReportsScreen />
        )}
      </Stage>
    </div>
  );
}
