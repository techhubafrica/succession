"use client";

import { useState } from "react";
import { LineTabs } from "@/components/workspace/console";
import { ReportsScreen } from "@/components/workspace/modules";
import { SuccessionReports } from "@/components/workspace/suite-screens";

export default function Page() {
  const [tab, setTab] = useState("succession");
  return (
    <div className="studio-page space-y-4">
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "succession", label: "Succession" }, { id: "workforce", label: "Workforce" }]} />
      {tab === "succession" ? <SuccessionReports /> : <ReportsScreen />}
    </div>
  );
}
