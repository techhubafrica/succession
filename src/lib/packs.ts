import type { IndustryPack, PackTheme, Palette, BrandOverride, ColorMode } from "./types";

const ink = {
  light: { ink: "#142033", muted: "#526074" },
  dark: { ink: "#F4F1EA", muted: "#B7C0CE" },
};

function palette(mode: "light" | "dark", partial: Partial<Palette> & Pick<Palette, "bg" | "bg2" | "primary" | "secondary" | "accent">): Palette {
  const base = mode === "light" ? ink.light : ink.dark;
  return {
    ink: base.ink,
    muted: base.muted,
    surface: mode === "light" ? "rgba(255,255,255,0.72)" : "rgba(12,16,28,0.62)",
    line: mode === "light" ? "rgba(20,32,51,0.12)" : "rgba(255,255,255,0.14)",
    success: "#1F9D62",
    warning: "#D4880F",
    danger: "#D14343",
    ...partial,
  };
}

function theme(input: Omit<PackTheme, "light" | "dark"> & { light: Palette; dark: Palette }): PackTheme {
  return input;
}

const sharedWidgets = [
  "balances",
  "pizza",
  "pulse",
  "career",
  "kudos",
  "approvals",
  "coverage",
  "nine-box",
  "credentials-radar",
  "handover",
  "org-health",
  "copilot",
];

function pack(p: IndustryPack): IndustryPack {
  return p;
}

export const PACKS: IndustryPack[] = [
  pack({
    slug: "generic",
    name: "Generic",
    codename: "The Clearing",
    family: "Generic",
    version: "1.0.0",
    status: "published",
    theme: theme({
      light: palette("light", { bg: "#FFFFFF", bg2: "#FFF6EE", primary: "#D76909", secondary: "#172620", accent: "#1F8A4C", ink: "#172620", muted: "#5C6B64", surface: "rgba(255,255,255,0.92)", success: "#14804A" }),
      dark: palette("dark", { bg: "#101814", bg2: "#1A2420", primary: "#E8882A", secondary: "#C4F2DE", accent: "#3DDC97", ink: "#F7FBF8", muted: "#B7C9BE", surface: "rgba(16,24,20,0.78)", line: "rgba(255,255,255,0.12)", success: "#3DDC97" }),
      radius: "22px",
      fontDisplay: "var(--font-urbanist)",
      fontBody: "var(--font-epilogue)",
      density: "comfortable",
      glass: "18px",
      shadow: "0 24px 60px rgba(4,8,20,0.28)",
      motion: "expressive",
      defaultMode: "light",
      background: "mesh",
    }),
    terminology: { employee: "Team member", employees: "Team members", manager: "Manager", unit: "Unit", units: "Units", kpi: "Goal", kpis: "Goals", leave: "Leave", successor: "Successor", team: "Team", workspace: "My Workspace", goal: "Objective" },
    hierarchy: [
      { key: "organisation", label: "Organisation" },
      { key: "region", label: "Region" },
      { key: "site", label: "Site" },
      { key: "team", label: "Team" },
    ],
    roleTitles: { employee: "Team member", supervisor: "Supervisor", branch_manager: "Site lead", hr: "People partner", institution_admin: "Organisation admin" },
    handoff: { default: "Who will cover your responsibilities while you are away?" },
    protectedLeaveKeys: ["maternity", "study"],
    workflow: [
      { id: "short", label: "Short absence", typeKeys: ["sick", "emergency"], maxDays: 2, steps: ["supervisor"] },
      { id: "long-protected", label: "Extended protected leave", typeKeys: ["maternity"], minDays: 30, steps: ["supervisor", "branch_manager", "hr"] },
      { id: "default", label: "Standard leave", steps: ["supervisor", "hr"] },
    ],
    credentials: [{ key: "induction", label: "Induction" }, { key: "policy", label: "Policy acknowledgement" }],
    widgets: sharedWidgets,
    careerLadder: ["Team member", "Senior", "Lead", "Head of unit"],
    aiContext: "You are an HR assistant for a multi-sector organisation. Draft only. A human approves every decision. Never decline leave or recommend discipline.",
    onboarding: ["Confirm terminology", "Sketch the org tree", "Import people", "Open the first review cycle"],
    pillars: [
      { value: "DELIVERY", label: "Delivery" },
      { value: "PEOPLE", label: "People" },
      { value: "TRUST", label: "Trust" },
    ],
  }),
  pack({
    slug: "banking",
    name: "Banking & Finance",
    codename: "The Vault",
    family: "Finance",
    version: "1.0.0",
    status: "published",
    parentSlug: "generic",
    theme: theme({
      light: palette("light", { bg: "#F4F1E8", bg2: "#E7EEF6", primary: "#8A6A2F", secondary: "#0E2744", accent: "#1F6F78", ink: "#0E2744", muted: "#4E6074", surface: "rgba(255,252,245,0.78)" }),
      dark: palette("dark", { bg: "#07111C", bg2: "#102033", primary: "#E4C27A", secondary: "#9FB4CC", accent: "#7ED0D6", ink: "#F6F1E6", muted: "#B7C3D4", surface: "rgba(10,22,38,0.72)", line: "rgba(228,194,122,0.22)" }),
      radius: "2px",
      fontDisplay: "var(--font-plex)",
      fontBody: "var(--font-plex)",
      density: "compact",
      glass: "10px",
      shadow: "0 18px 40px rgba(2,8,18,0.45)",
      motion: "subtle",
      defaultMode: "dark",
      background: "mesh",
    }),
    terminology: { employee: "Associate", employees: "Associates", manager: "Branch manager", unit: "Branch", units: "Branches", kpi: "KPI", kpis: "KPIs", leave: "Leave", successor: "Successor", team: "Unit", workspace: "Career Navigator", goal: "Performance goal" },
    hierarchy: [
      { key: "organisation", label: "Group" },
      { key: "country", label: "Country" },
      { key: "region", label: "Region" },
      { key: "branch", label: "Branch" },
      { key: "department", label: "Department" },
      { key: "team", label: "Team" },
    ],
    roleTitles: { employee: "Associate", supervisor: "Supervisor", branch_manager: "Branch manager", hr: "HR officer", institution_admin: "Executive" },
    handoff: {
      default: "Name the associate who will cover your queue.",
      annual: "Who will reconcile your drawer and cover the counter?",
      sick: "Who has your keys and pending teller transactions?",
      maternity: "Who is the acting owner of your portfolio, and where are the handover notes?",
      study: "Who covers your desk, and which certifications are in progress?",
    },
    protectedLeaveKeys: ["maternity", "study"],
    workflow: [
      { id: "sick-short", label: "Sick under 3 days", typeKeys: ["sick", "emergency"], maxDays: 2, steps: ["supervisor"] },
      { id: "maternity-long", label: "Maternity over 30 days", typeKeys: ["maternity"], minDays: 30, steps: ["supervisor", "branch_manager", "regional_hr", "hr"] },
      { id: "standard", label: "Branch leave", steps: ["supervisor", "branch_manager", "hr"] },
    ],
    credentials: [
      { key: "aml", label: "AML certification" },
      { key: "kyc", label: "KYC certification" },
      { key: "cash", label: "Cash handling" },
    ],
    widgets: sharedWidgets,
    careerLadder: ["Teller", "Head teller", "Personal banker", "Branch manager"],
    aiContext: "You assist a banking institution. Missing AML or KYC blocks promotion suggestions. Cash-drawer handoff matters. Never auto-decline leave or decide promotions.",
    onboarding: ["Importing banking compliance workflows", "Building the branch hierarchy", "Calibrating KPIs for deposits, risk and service", "Seeding the teller career ladder"],
    pillars: [
      { value: "FINANCIAL_GROWTH", label: "Financial growth" },
      { value: "CUSTOMER_EXPERIENCE", label: "Customer experience" },
      { value: "OPERATIONAL_EXCELLENCE", label: "Operational excellence" },
      { value: "DIGITAL_TRANSFORMATION", label: "Digital transformation" },
      { value: "RISK_COMPLIANCE", label: "Risk & compliance" },
      { value: "PEOPLE_CULTURE", label: "People & culture" },
    ],
  }),
  pack({
    slug: "schools",
    name: "K-12 Schools",
    codename: "The Campus",
    family: "Education",
    version: "1.0.0",
    status: "published",
    parentSlug: "generic",
    theme: theme({
      light: palette("light", { bg: "#FFF8EC", bg2: "#E7F6EE", primary: "#2F6FED", secondary: "#F2B544", accent: "#3EAA6D", ink: "#2A2418", muted: "#6A5B45", surface: "rgba(255,252,246,0.8)" }),
      dark: palette("dark", { bg: "#1B2430", bg2: "#243044", primary: "#8EBCFF", secondary: "#F2C572", accent: "#7DDE9F", ink: "#FFF8EC", muted: "#D5CBB8" }),
      radius: "28px",
      fontDisplay: "var(--font-nunito)",
      fontBody: "var(--font-nunito)",
      density: "spacious",
      glass: "22px",
      shadow: "0 20px 40px rgba(80,60,20,0.12)",
      motion: "expressive",
      defaultMode: "light",
      background: "mesh",
    }),
    terminology: { employee: "Educator", employees: "Educators", manager: "Principal", unit: "Campus", units: "Campuses", kpi: "Growth plan", kpis: "Growth plans", leave: "Absence", successor: "Next lead", team: "Department", workspace: "Educator's Hub", goal: "Growth goal" },
    hierarchy: [
      { key: "district", label: "District" },
      { key: "school", label: "School" },
      { key: "grade", label: "Grade" },
      { key: "department", label: "Department" },
    ],
    roleTitles: { employee: "Educator", supervisor: "Head of department", branch_manager: "Principal", hr: "People lead" },
    handoff: { default: "Upload lesson plans and name a substitute buddy.", annual: "Who covers your classes, and where are the lesson plans?", sick: "Name a substitute buddy for tomorrow's classes." },
    protectedLeaveKeys: ["maternity", "study"],
    workflow: [
      { id: "short", label: "Short absence", typeKeys: ["sick"], maxDays: 2, steps: ["supervisor"] },
      { id: "default", label: "Campus absence", steps: ["supervisor", "branch_manager", "hr"] },
    ],
    credentials: [{ key: "license", label: "Teaching licence" }, { key: "safeguard", label: "Safeguarding" }],
    widgets: sharedWidgets,
    careerLadder: ["Educator", "Head of department", "Assistant principal", "Principal"],
    aiContext: "You assist a school. Continuity of classrooms matters more than corporate throughput. Suggest substitute coverage. Never decide promotions.",
    onboarding: ["Setting the academic calendar", "Building campus departments", "Loading growth-plan templates"],
    pillars: [
      { value: "LEARNING", label: "Learning" },
      { value: "WELLBEING", label: "Wellbeing" },
      { value: "COMMUNITY", label: "Community" },
    ],
  }),
  pack({
    slug: "universities",
    name: "Universities",
    codename: "The Scholar's Quadrangle",
    family: "Education",
    version: "1.0.0",
    status: "published",
    parentSlug: "schools",
    theme: theme({
      light: palette("light", { bg: "#F7F1E6", bg2: "#E9E2D4", primary: "#8C2F2F", secondary: "#1C2740", accent: "#A68534", ink: "#1C2740", muted: "#5C5346", surface: "rgba(255,250,242,0.82)" }),
      dark: palette("dark", { bg: "#16130F", bg2: "#241C16", primary: "#E7C98A", secondary: "#D7C3A4", accent: "#C46A6A", ink: "#F6EFE2", muted: "#CDBFA8" }),
      radius: "4px",
      fontDisplay: "var(--font-fraunces)",
      fontBody: "var(--font-outfit)",
      density: "comfortable",
      glass: "8px",
      shadow: "0 16px 36px rgba(40,24,12,0.18)",
      motion: "subtle",
      defaultMode: "light",
      background: "texture",
    }),
    terminology: { employee: "Faculty", employees: "Faculty & staff", manager: "Dean", unit: "College", units: "Colleges", kpi: "Pillar", kpis: "Three pillars", leave: "Leave", successor: "Successor chair", team: "Department", workspace: "Academic Portfolio", goal: "Academic goal" },
    hierarchy: [
      { key: "university", label: "University" },
      { key: "college", label: "College" },
      { key: "department", label: "Department" },
    ],
    roleTitles: { employee: "Faculty", supervisor: "Department chair", branch_manager: "Dean", hr: "Academic HR" },
    handoff: { default: "Who covers your teaching load and open grants?", study: "Confirm sabbatical cover and grant handover." },
    protectedLeaveKeys: ["maternity", "study"],
    workflow: [
      { id: "default", label: "Academic leave", steps: ["supervisor", "branch_manager", "hr"] },
    ],
    credentials: [{ key: "tenure", label: "Tenure dossier" }, { key: "ethics", label: "Research ethics" }],
    widgets: sharedWidgets,
    careerLadder: ["Lecturer", "Senior lecturer", "Associate professor", "Professor", "Chair"],
    aiContext: "You assist a university. Teaching, research and service are the three pillars. Sabbatical and grant handover are first-class.",
    onboarding: ["Opening the college ledger", "Mapping chairs and committees", "Loading the three-pillar review"],
    pillars: [
      { value: "TEACHING", label: "Teaching" },
      { value: "RESEARCH", label: "Research" },
      { value: "SERVICE", label: "Service" },
    ],
  }),
  pack({
    slug: "healthcare",
    name: "Healthcare",
    codename: "The Ward",
    family: "Health",
    version: "1.0.0",
    status: "published",
    parentSlug: "generic",
    theme: theme({
      light: palette("light", { bg: "#F3FBFA", bg2: "#E5F4F2", primary: "#0F766E", secondary: "#0F172A", accent: "#EA580C", ink: "#0F172A", muted: "#3F534F", surface: "rgba(255,255,255,0.88)", line: "rgba(15,118,110,0.18)" }),
      dark: palette("dark", { bg: "#06211F", bg2: "#0B3330", primary: "#5EEAD4", secondary: "#E2E8F0", accent: "#FB923C", ink: "#F8FFFE", muted: "#B7D5D1" }),
      radius: "12px",
      fontDisplay: "var(--font-jakarta)",
      fontBody: "var(--font-jakarta)",
      density: "comfortable",
      glass: "12px",
      shadow: "0 12px 28px rgba(8,40,38,0.12)",
      motion: "subtle",
      defaultMode: "light",
      background: "solid",
    }),
    terminology: { employee: "Clinician", employees: "Clinicians", manager: "Charge nurse", unit: "Ward", units: "Wards", kpi: "Clinical metric", kpis: "Clinical metrics", leave: "Leave", successor: "Covering clinician", team: "Roster", workspace: "Clinical Roster", goal: "Care goal" },
    hierarchy: [
      { key: "network", label: "Network" },
      { key: "hospital", label: "Hospital" },
      { key: "ward", label: "Ward" },
    ],
    roleTitles: { employee: "Clinician", supervisor: "Charge nurse", branch_manager: "Attending", hr: "Medical staffing" },
    handoff: { default: "Complete patient handoff notes and notify the charge nurse.", sick: "Who is covering your patients on the next shift?" },
    protectedLeaveKeys: ["maternity", "sick"],
    workflow: [
      { id: "short", label: "Short clinical absence", typeKeys: ["sick", "emergency"], maxDays: 2, steps: ["supervisor"] },
      { id: "default", label: "Ward leave", steps: ["supervisor", "branch_manager", "hr"] },
    ],
    credentials: [{ key: "bls", label: "BLS" }, { key: "acls", label: "ACLS" }, { key: "license", label: "Licence" }],
    widgets: sharedWidgets,
    careerLadder: ["Clinician", "Charge", "Attending", "Head of service"],
    aiContext: "You assist a hospital. Lapsed credentials block clinical suggestions. Coverage is a patient-safety issue. Never auto-decline leave.",
    onboarding: ["Loading credential clocks", "Building ward rosters", "Setting minimum staffing"],
    pillars: [
      { value: "SAFETY", label: "Patient safety" },
      { value: "OUTCOMES", label: "Outcomes" },
      { value: "ACCESS", label: "Access" },
    ],
  }),
  pack({
    slug: "corporate",
    name: "Corporate & Technology",
    codename: "The Hub",
    family: "Tech",
    version: "1.0.0",
    status: "published",
    parentSlug: "generic",
    theme: theme({
      light: palette("light", { bg: "#F4F7FB", bg2: "#E9EEF8", primary: "#0891B2", secondary: "#4C1D95", accent: "#A855F7" }),
      dark: palette("dark", { bg: "#07060E", bg2: "#140E24", primary: "#22D3EE", secondary: "#E9D5FF", accent: "#C084FC", ink: "#F5F3FF", muted: "#C4B5D4", surface: "rgba(18,14,36,0.66)", line: "rgba(192,132,252,0.28)" }),
      radius: "16px",
      fontDisplay: "var(--font-grotesk)",
      fontBody: "var(--font-outfit)",
      density: "comfortable",
      glass: "20px",
      shadow: "0 24px 70px rgba(8,4,24,0.45)",
      motion: "expressive",
      defaultMode: "dark",
      background: "mesh",
    }),
    terminology: { employee: "Team member", employees: "Team", manager: "Team lead", unit: "Office", units: "Offices", kpi: "OKR", kpis: "OKRs", leave: "Time off", successor: "Successor", team: "Squad", workspace: "The Hub", goal: "Objective" },
    hierarchy: [
      { key: "group", label: "Group" },
      { key: "country", label: "Country" },
      { key: "office", label: "Office" },
      { key: "team", label: "Team" },
    ],
    roleTitles: { employee: "Team member", supervisor: "Team lead", branch_manager: "Director", hr: "People partner" },
    handoff: { default: "Reassign open work and set an out-of-office.", annual: "Who owns your reviews and on-call rotation?" },
    protectedLeaveKeys: ["maternity", "study"],
    workflow: [
      { id: "short", label: "Short time off", typeKeys: ["sick", "emergency"], maxDays: 2, steps: ["supervisor"] },
      { id: "default", label: "Time off", steps: ["supervisor", "hr"] },
    ],
    credentials: [{ key: "security", label: "Security training" }, { key: "oncall", label: "On-call certification" }],
    widgets: sharedWidgets,
    careerLadder: ["Associate", "Senior", "Staff", "Engineering manager"],
    aiContext: "You assist a technology company. Suggest coverage from squad skills. Never decide promotions or decline leave.",
    onboarding: ["Mapping squads", "Loading competency ladder", "Connecting the review cycle"],
    pillars: [
      { value: "PRODUCT", label: "Product" },
      { value: "RELIABILITY", label: "Reliability" },
      { value: "PEOPLE", label: "People" },
    ],
  }),
  pack({
    slug: "agriculture",
    name: "Agriculture",
    codename: "The Steward's Log",
    family: "Field",
    version: "1.0.0",
    status: "published",
    parentSlug: "generic",
    theme: theme({
      light: palette("light", { bg: "#F6E7CF", bg2: "#E7F0D4", primary: "#3F6B2A", secondary: "#7C4A1E", accent: "#E3A008", ink: "#2A2116", muted: "#6B5438", surface: "rgba(255,248,236,0.78)" }),
      dark: palette("dark", { bg: "#1A140C", bg2: "#2A2114", primary: "#C6E08A", secondary: "#E7C39A", accent: "#F0C14A", ink: "#FBF3E4", muted: "#D9C7A6" }),
      radius: "22px",
      fontDisplay: "var(--font-literata)",
      fontBody: "var(--font-nunito)",
      density: "spacious",
      glass: "14px",
      shadow: "0 16px 32px rgba(60,40,10,0.16)",
      motion: "subtle",
      defaultMode: "light",
      background: "texture",
    }),
    terminology: { employee: "Steward", employees: "Stewards", manager: "Farm manager", unit: "Farm", units: "Farms", kpi: "Seasonal goal", kpis: "Seasonal goals", leave: "Leave", successor: "Next generation", team: "Crew", workspace: "Steward's Log", goal: "Season goal" },
    hierarchy: [
      { key: "farm", label: "Farm" },
      { key: "field", label: "Field" },
      { key: "crew", label: "Crew" },
    ],
    roleTitles: { employee: "Steward", supervisor: "Crew lead", branch_manager: "Farm manager", hr: "People steward" },
    handoff: { default: "Assign field tasks and equipment checks before you leave.", annual: "Who walks the fields and signs the equipment log?" },
    protectedLeaveKeys: ["maternity", "study"],
    workflow: [
      { id: "short", label: "Short field absence", typeKeys: ["sick", "emergency"], maxDays: 2, steps: ["supervisor"] },
      { id: "default", label: "Farm leave", steps: ["supervisor", "branch_manager"] },
    ],
    credentials: [{ key: "safety", label: "Equipment safety" }, { key: "chemical", label: "Chemical handling" }],
    widgets: sharedWidgets,
    careerLadder: ["Farm hand", "Crew lead", "Farm manager", "Estate steward"],
    aiContext: "You assist a farm. Seasonal work, equipment and generational handover matter. Suggest coverage. Never decline leave.",
    onboarding: ["Laying out fields and crews", "Loading seasonal goals", "Opening the equipment log"],
    pillars: [
      { value: "YIELD", label: "Yield" },
      { value: "SOIL", label: "Soil & care" },
      { value: "PEOPLE", label: "People" },
    ],
  }),
  pack({
    slug: "public",
    name: "Public Service",
    codename: "The Service",
    family: "Public Service",
    version: "1.0.0",
    status: "published",
    parentSlug: "generic",
    theme: theme({
      light: palette("light", { bg: "#F4F6F8", bg2: "#E6EEF5", primary: "#1D4E89", secondary: "#0F172A", accent: "#B45309" }),
      dark: palette("dark", { bg: "#0C1218", bg2: "#15202B", primary: "#93C5FD", secondary: "#E2E8F0", accent: "#FBBF24" }),
      radius: "8px",
      fontDisplay: "var(--font-plex)",
      fontBody: "var(--font-outfit)",
      density: "comfortable",
      glass: "12px",
      shadow: "0 16px 36px rgba(10,20,30,0.2)",
      motion: "subtle",
      defaultMode: "light",
      background: "solid",
    }),
    terminology: { employee: "Officer", employees: "Officers", manager: "Director", unit: "Directorate", units: "Directorates", kpi: "Mandate metric", kpis: "Mandate metrics", leave: "Leave", successor: "Successor", team: "Unit", workspace: "Service Desk", goal: "Mandate goal" },
    hierarchy: [
      { key: "ministry", label: "Ministry" },
      { key: "directorate", label: "Directorate" },
      { key: "unit", label: "Unit" },
    ],
    roleTitles: { employee: "Officer", supervisor: "Unit head", branch_manager: "Director", hr: "HR directorate" },
    handoff: { default: "Who holds your files and statutory deadlines?" },
    protectedLeaveKeys: ["maternity", "study"],
    workflow: [{ id: "default", label: "Service leave", steps: ["supervisor", "branch_manager", "hr"] }],
    credentials: [{ key: "oath", label: "Oath of office" }, { key: "clearance", label: "Security clearance" }],
    widgets: sharedWidgets,
    careerLadder: ["Officer", "Senior officer", "Deputy director", "Director"],
    aiContext: "You assist a public institution. Continuity of statutory duties matters. Humans approve every action.",
    onboarding: ["Mapping directorates", "Loading public-service leave rules"],
    pillars: [
      { value: "SERVICE", label: "Service delivery" },
      { value: "INTEGRITY", label: "Integrity" },
      { value: "STEWARDSHIP", label: "Stewardship" },
    ],
  }),
  pack({
    slug: "community",
    name: "Community & Faith",
    codename: "The Gathering",
    family: "Community",
    version: "1.0.0",
    status: "published",
    parentSlug: "generic",
    theme: theme({
      light: palette("light", { bg: "#FBF6EF", bg2: "#F3E6F2", primary: "#7C3A62", secondary: "#3F6212", accent: "#C2410C" }),
      dark: palette("dark", { bg: "#160F14", bg2: "#261820", primary: "#F0ABCE", secondary: "#D9F99D", accent: "#FDBA74" }),
      radius: "20px",
      fontDisplay: "var(--font-fraunces)",
      fontBody: "var(--font-outfit)",
      density: "comfortable",
      glass: "16px",
      shadow: "0 18px 40px rgba(60,20,40,0.16)",
      motion: "expressive",
      defaultMode: "light",
      background: "mesh",
    }),
    terminology: { employee: "Member", employees: "Members", manager: "Lead", unit: "Congregation", units: "Communities", kpi: "Mission goal", kpis: "Mission goals", leave: "Leave", successor: "Next steward", team: "Team", workspace: "Mission Home", goal: "Mission goal" },
    hierarchy: [
      { key: "body", label: "Body" },
      { key: "community", label: "Community" },
      { key: "team", label: "Team" },
    ],
    roleTitles: { employee: "Member", supervisor: "Team lead", branch_manager: "Lead", hr: "People steward" },
    handoff: { default: "Who continues the programmes you hold this week?" },
    protectedLeaveKeys: ["maternity", "study"],
    workflow: [{ id: "default", label: "Community leave", steps: ["supervisor", "hr"] }],
    credentials: [{ key: "safeguard", label: "Safeguarding" }, { key: "training", label: "Volunteer training" }],
    widgets: sharedWidgets,
    careerLadder: ["Member", "Team lead", "Ministry lead", "Senior steward"],
    aiContext: "You assist a community or faith organisation. Volunteers and staff share one directory. Suggest cover. Never decide leadership appointments.",
    onboarding: ["Naming communities", "Inviting stewards", "Setting mission goals"],
    pillars: [
      { value: "CARE", label: "Care" },
      { value: "MISSION", label: "Mission" },
      { value: "STEWARDSHIP", label: "Stewardship" },
    ],
  }),
  pack({
    slug: "commerce",
    name: "Commerce & Service",
    codename: "The Floor",
    family: "Commerce",
    version: "1.0.0",
    status: "published",
    parentSlug: "generic",
    theme: theme({
      light: palette("light", { bg: "#FFF7F2", bg2: "#FDE8DC", primary: "#C2410C", secondary: "#1F2937", accent: "#0F766E" }),
      dark: palette("dark", { bg: "#140E0C", bg2: "#261610", primary: "#FB923C", secondary: "#FED7AA", accent: "#5EEAD4" }),
      radius: "14px",
      fontDisplay: "var(--font-outfit)",
      fontBody: "var(--font-outfit)",
      density: "comfortable",
      glass: "16px",
      shadow: "0 18px 40px rgba(40,16,8,0.18)",
      motion: "expressive",
      defaultMode: "light",
      background: "mesh",
    }),
    terminology: { employee: "Associate", employees: "Associates", manager: "Store lead", unit: "Store", units: "Stores", kpi: "Target", kpis: "Targets", leave: "Time off", successor: "Cover lead", team: "Shift", workspace: "Floor", goal: "Target" },
    hierarchy: [
      { key: "brand", label: "Brand" },
      { key: "region", label: "Region" },
      { key: "store", label: "Store" },
    ],
    roleTitles: { employee: "Associate", supervisor: "Shift lead", branch_manager: "Store manager", hr: "People team" },
    handoff: { default: "Who covers your shift and open customer cases?" },
    protectedLeaveKeys: ["maternity"],
    workflow: [
      { id: "short", label: "Short shift absence", maxDays: 2, typeKeys: ["sick", "emergency"], steps: ["supervisor"] },
      { id: "default", label: "Store leave", steps: ["supervisor", "branch_manager"] },
    ],
    credentials: [{ key: "till", label: "Till training" }, { key: "safety", label: "Floor safety" }],
    widgets: sharedWidgets,
    careerLadder: ["Associate", "Shift lead", "Store manager", "Regional manager"],
    aiContext: "You assist a retail or service organisation. Shift coverage and customer continuity matter.",
    onboarding: ["Opening stores", "Setting shift cover rules"],
    pillars: [
      { value: "SALES", label: "Sales" },
      { value: "SERVICE", label: "Service" },
      { value: "PEOPLE", label: "People" },
    ],
  }),
  pack({
    slug: "industrial",
    name: "Industrial & Field",
    codename: "The Works",
    family: "Industrial",
    version: "1.0.0",
    status: "published",
    parentSlug: "agriculture",
    theme: theme({
      light: palette("light", { bg: "#F3F4F1", bg2: "#E4E7DF", primary: "#3F6212", secondary: "#44403C", accent: "#B45309" }),
      dark: palette("dark", { bg: "#121410", bg2: "#1C2118", primary: "#BEF264", secondary: "#D6D3D1", accent: "#FDBA74" }),
      radius: "10px",
      fontDisplay: "var(--font-plex)",
      fontBody: "var(--font-outfit)",
      density: "spacious",
      glass: "10px",
      shadow: "0 14px 30px rgba(20,24,12,0.2)",
      motion: "subtle",
      defaultMode: "light",
      background: "texture",
    }),
    terminology: { employee: "Operator", employees: "Operators", manager: "Superintendent", unit: "Site", units: "Sites", kpi: "Safety & output", kpis: "Site metrics", leave: "Leave", successor: "Relief", team: "Crew", workspace: "Site Log", goal: "Site goal" },
    hierarchy: [
      { key: "company", label: "Company" },
      { key: "site", label: "Site" },
      { key: "crew", label: "Crew" },
    ],
    roleTitles: { employee: "Operator", supervisor: "Crew lead", branch_manager: "Superintendent", hr: "Site HR" },
    handoff: { default: "Log equipment, permits and the crew who will cover your shift." },
    protectedLeaveKeys: ["maternity", "sick"],
    workflow: [
      { id: "short", label: "Short site absence", maxDays: 2, typeKeys: ["sick", "emergency"], steps: ["supervisor"] },
      { id: "default", label: "Site leave", steps: ["supervisor", "branch_manager", "hr"] },
    ],
    credentials: [{ key: "ticket", label: "Safety ticket" }, { key: "permit", label: "Work permit" }],
    widgets: sharedWidgets,
    careerLadder: ["Operator", "Crew lead", "Superintendent", "Site director"],
    aiContext: "You assist an industrial or field operation. Safety tickets gate suggestions. Never decline leave.",
    onboarding: ["Registering sites", "Loading safety tickets", "Setting crew cover"],
    pillars: [
      { value: "SAFETY", label: "Safety" },
      { value: "OUTPUT", label: "Output" },
      { value: "CARE", label: "Care of people" },
    ],
  }),
];

const bySlug = new Map(PACKS.map((p) => [p.slug, p]));

export function getPack(slug: string): IndustryPack {
  return bySlug.get(slug) ?? bySlug.get("generic")!;
}

export function listPacks() {
  return PACKS;
}

export type ResolvedTheme = {
  palette: Palette;
  radius: string;
  fontDisplay: string;
  fontBody: string;
  density: PackTheme["density"];
  glass: string;
  shadow: string;
  motion: PackTheme["motion"];
  background: PackTheme["background"];
  mode: ColorMode;
};

export function resolveTheme(slug: string, mode: ColorMode | undefined, brand?: BrandOverride): ResolvedTheme {
  const packTheme = getPack(slug).theme;
  const chosen = mode ?? brand?.defaultMode ?? packTheme.defaultMode;
  const palette = { ...packTheme[chosen] };
  if (brand?.primary) palette.primary = brand.primary;
  if (brand?.secondary) palette.secondary = brand.secondary;
  if (brand?.accent) palette.accent = brand.accent;
  return {
    palette,
    radius: brand?.radius || packTheme.radius,
    fontDisplay: brand?.fontDisplay || "var(--font-urbanist)",
    fontBody: brand?.fontBody || "var(--font-epilogue)",
    density: brand?.density || packTheme.density,
    glass: brand?.glass || packTheme.glass,
    shadow: packTheme.shadow,
    motion: brand?.motion || packTheme.motion,
    background: packTheme.background,
    mode: chosen,
  };
}

export function term(slug: string, key: string, overrides?: Record<string, string>) {
  if (overrides?.[key]) return overrides[key];
  const pack = getPack(slug);
  return pack.terminology[key] ?? getPack("generic").terminology[key] ?? key;
}

export function cssVars(theme: ResolvedTheme): Record<string, string> {
  const p = theme.palette;
  return {
    "--bg": p.bg,
    "--bg2": p.bg2,
    "--ink": p.ink,
    "--muted": p.muted,
    "--surface": p.surface,
    "--line": p.line,
    "--primary": p.primary,
    "--secondary": p.secondary,
    "--accent": p.accent,
    "--success": p.success,
    "--warning": p.warning,
    "--danger": p.danger,
    "--radius": theme.radius,
    "--glass": theme.glass,
    "--shadow": theme.shadow,
    "--font-display": theme.fontDisplay,
    "--font-body": theme.fontBody,
    "--pad": theme.density === "compact" ? "0.75rem" : theme.density === "spacious" ? "1.25rem" : "1rem",
  };
}

function channel(hex: string) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full.slice(0, 6), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function luminance(hex: string) {
  const { r, g, b } = channel(hex);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a: string, b: string) {
  if (!a.startsWith("#") || !b.startsWith("#")) return 7;
  const L1 = luminance(a);
  const L2 = luminance(b);
  const [hi, lo] = L1 > L2 ? [L1, L2] : [L2, L1];
  return (hi + 0.05) / (lo + 0.05);
}
