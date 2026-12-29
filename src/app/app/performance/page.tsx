"use client";

import { useState } from "react";
import { PerformanceScreen } from "@/components/workspace/performance-screen";
import { Stage } from "@/components/workspace/stage";
import { AssessmentDesk } from "@/components/workspace/suite-screens";

export default function Page() {
  const [view, setView] = useState<"assessments" | "scorecard">("assessments");
  return (
    <div className="console-page">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          className={view === "assessments" ? "btn slim" : "btn ghost slim"}
          onClick={() => setView("assessments")}
        >
          Assessments &amp; Evaluations
        </button>
        <button
          type="button"
          className={view === "scorecard" ? "btn slim" : "btn ghost slim"}
          onClick={() => setView("scorecard")}
        >
          KPI &amp; Appraisal Scorecard
        </button>
      </div>
      <Stage tab={view}>
        {view === "assessments" ? <AssessmentDesk /> : <PerformanceScreen />}
      </Stage>
    </div>
  );
}
