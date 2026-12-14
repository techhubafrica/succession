"use client";

import { useState } from "react";
import { LineTabs } from "@/components/workspace/console";
import { AuditScreen } from "@/components/workspace/audit-screen";
import { Stage } from "@/components/workspace/stage";
import { SecurityScreen } from "@/components/workspace/suite-screens";

export default function Page() {
  const [tab, setTab] = useState("access");
  return (
    <div className="console-page">
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "access", label: "Access" }, { id: "audit", label: "Audit chain" }]} />
      <Stage tab={tab}>
        {tab === "access" ? <SecurityScreen /> : <AuditScreen />}
      </Stage>
    </div>
  );
}
