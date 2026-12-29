"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnnualHistoryView } from "@/components/workspace/annual-history-view";
import { LineTabs } from "@/components/workspace/console";
import { ReportsScreen } from "@/components/workspace/modules";
import { WorkspaceReportsView } from "@/components/workspace/reports-hub";
import { Stage } from "@/components/workspace/stage";
import { SuccessionReports } from "@/components/workspace/suite-screens";

const VALID_TABS = new Set(["overview", "history", "succession", "workforce"]);

function ReportsTabsInner() {
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab") ?? "overview";
  const [tab, setTab] = useState(VALID_TABS.has(requestedTab) ? requestedTab : "overview");

  useEffect(() => {
    if (VALID_TABS.has(requestedTab)) {
      setTab(requestedTab);
    }
  }, [requestedTab]);

  return (
    <div className="console-page">
      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "history", label: "Annual History" },
          { id: "succession", label: "Succession" },
          { id: "workforce", label: "Workforce" },
        ]}
      />
      <Stage tab={tab}>
        {tab === "overview" ? (
          <WorkspaceReportsView />
        ) : tab === "history" ? (
          <AnnualHistoryView />
        ) : tab === "succession" ? (
          <SuccessionReports />
        ) : (
          <ReportsScreen />
        )}
      </Stage>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="console-page" />}>
      <ReportsTabsInner />
    </Suspense>
  );
}
