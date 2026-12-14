"use client";

import { useState } from "react";
import { LineTabs } from "@/components/workspace/console";
import { NoticesScreen } from "@/components/workspace/modules";
import { Stage } from "@/components/workspace/stage";
import { NoticePrefs } from "@/components/workspace/suite-screens";

export default function Page() {
  const [tab, setTab] = useState("inbox");
  return (
    <div className="console-page">
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "inbox", label: "Inbox" }, { id: "preferences", label: "Preferences" }]} />
      <Stage tab={tab}>
        {tab === "inbox" ? <NoticesScreen /> : <NoticePrefs />}
      </Stage>
    </div>
  );
}
