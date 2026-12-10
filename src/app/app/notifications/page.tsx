"use client";

import { useState } from "react";
import { LineTabs } from "@/components/workspace/console";
import { NoticesScreen } from "@/components/workspace/modules";
import { NoticePrefs } from "@/components/workspace/suite-screens";

export default function Page() {
  const [tab, setTab] = useState("inbox");
  return (
    <div className="studio-page space-y-4">
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "inbox", label: "Inbox" }, { id: "preferences", label: "Preferences" }]} />
      {tab === "inbox" ? <NoticesScreen /> : <NoticePrefs />}
    </div>
  );
}
