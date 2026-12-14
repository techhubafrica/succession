"use client";

import { useState } from "react";
import { LineTabs } from "@/components/workspace/console";
import { AuditScreen } from "@/components/workspace/audit-screen";
import { Stage } from "@/components/workspace/stage";
import { SecurityScreen } from "@/components/workspace/suite-screens";

export default function Page() {
  const [tab, setTab] = useState("audit");
  return (
    <div className="console-page">
      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "audit", label: "Audit Logs" },
          { id: "access", label: "Access & Security" },
        ]}
      />
      <Stage tab={tab}>
        {tab === "audit" ? <AuditScreen scope="workspace" /> : <SecurityScreen />}
      </Stage>
    </div>
  );
}
