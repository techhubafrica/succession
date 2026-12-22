# Aegis Features & Module Guide

This guide documents all implemented capabilities in the current Aegis build across the **Public Site**, **Authentication & Onboarding**, **Institution Workspace**, **Task Execution & Real-Activity Succession**, **ChatGPT-Style Aegis AI & AutoPilot**, **Billing & Email**, and the **Platform Control Plane**.

---

## 1. Public Marketing Site & Acquisition Flows

Available in all 10 supported languages with a built-in language switcher:

- **Homepage (`/`)** — Cinematic full-bleed hero slider, animated Operating Suite showcase, **Live Industry Morph** (switch between industry packs in real time to preview theme, terminology, and workflows), onboarding launch steps, and dynamic pricing synced live from platform billing configuration.
- **Product & Trust Pages** — `/features`, `/ai` (AutoPilot transparency & governance), `/security`, `/pricing`, `/industries/[slug]` (dedicated pages for all 57 sectors), `/legal/privacy`, and `/legal/terms`.
- **Lead Capture** — `/book` (demo booking) and `/contact` (general inquiry), protected by sliding-window IP rate limiting, persisted into leads/visitor tickets (`012_public_visitor_tickets.sql`), and forwarded via platform email when configured.
- **ChatGPT-Style Ask Aegis Public Assistant** — Redesigned conversational floating guide (`src/lib/public-assistant.ts` + `/api/public/ask-aegis`) with natural multi-turn dialogue, quick prompts, contact context memory, and direct handoff to Platform Admin email and support tickets.

---

## 2. Authentication, Isolated Portals & Onboarding

- **Standard & Platform Sign-In** — `/login` for institution workspaces, `/admin` and `/login/platform` for the Platform Control Plane. Supports optional 6-digit TOTP authenticator verification and backup codes.
- **Strictly Isolated Personal & Institution Portals (`/portal/[code]`)** — Every user receives a unique branded sign-in URL (e.g., `/portal/meridian-bank-selorm-adepa-xxxxxx`), and every organisation resolves at `/portal/[org-slug]`. Authentication enforces strict link binding (`validatePortalLoginBinding()`): a personal portal link signs in *only* that account, and an institution portal link signs in *only* members of that institution.
- **Cross-Tab Idle Session Auto-Logout** — Automatically tracks user activity across tabs, surfaces a countdown warning modal before expiry (default 15 minutes, configurable up to 240 minutes), and logs out cleanly back to the user's originating portal (`?timeout=1`).
- **Multi-Step Registration (`/register`)** — Supports both:
  - **New Institution Onboarding**: Select sector/pack, name the institution, pick brand primary colour, create the institution admin, and route through the **Subscription Plan Gate** (`/subscribe`) when selecting a paid tier.
  - **Personal Account Registration & Join Org**: Employees can register individually, search for their company (`/api/public/orgs`), or join an organisation via `/api/workspace/join-org` or invitation link (`/join/[token]`). Workforce imports also auto-link matching personal accounts.
- **Self-Service Password Reset** — `/forgot-password` (rate-limited) and `/reset-password/[token]` using hashed, expiring single-use tokens stored in `password_resets` and delivered via isolated SMTP.

---

## 3. Institution Workspace (`/app/*`)

### Dashboard, Shell & Persistent Navigation
- **Home (`/app`)** — Scoped executive summary displaying open leave queue, active assigned tasks, ready-now coverage, single points of failure, weighted KPI index, expiring/missing credentials, leave balances, and live Aegis AI insight cards.
- **Global Shell** — Command Search (`Ctrl+K` / `Cmd+K`) across pages and people in scope, real-time Notification Bell with full reader (`/app/notifications`), sidebar badge for open assigned tasks, persistent ChatGPT-style Ask Aegis drawer, 10-language switcher, light/dark toggle, and **URL-persisted sub-tabs** so refreshing any page keeps you on the exact active tab.

### Superior Task Assignment & Activity Loop (`/app/tasks`)
- **Multi-Assignee Task Dispatch**: Superiors (`institution_admin`, `hr`, `regional_director`, `branch_manager`, `supervisor`) assign tasks to one or multiple scoped staff filtered by unit or search, setting category (**Operations, Leadership, Project, Compliance, Client Service, Development**), priority (**Low, Normal, High, Critical**), and optional due date.
- **Execution Tracking & On-Time Metrics**: Staff view **My Tasks**, start work (`pending → in_progress`), mark tasks `completed` with optional completion notes, and automatically log `on_time` delivery status. Managers monitor **Team / Org Tasks** with overdue filters, search, and CSV/Excel/JSON exports.
- **Automatic Succession Feed**: Completed tasks, completion rates, on-time ratios, and high-impact/leadership deliveries automatically feed into the Succession Engine's candidate evaluation scores.

### Leave Management (`/app/leave` & `/app/workflows`)
Five dedicated views: **Request**, **Tracker**, **Delegations**, **Policies**, and **Calendar**.
- **Automated Policy Engine**: Validates date ranges, weekend/holiday exclusions, half-day (`0.5`) requests, notice periods (skipped for emergency leave), per-request maximums, probation locks, minimum service months, mandatory relievers/attachments, overlapping requests, paid balances, and blackout-period minimum staffing.
- **Accrual & Balances**: Supports `monthly`, `annual`, and `none` accrual modes with capped carry-over (`opening + accrued + carried - used - encashed`). Imported employees automatically receive initialized leave balances.
- **Dynamic Approval Chains**: Routes requests along the published workflow (e.g., Banking pack routes sick/emergency ≤2 days to supervisor only, maternity ≥30 days adds regional HR, standard requests traverse `supervisor → branch manager → HR`). Vacant seats are skipped intelligently; requesters can nudge current approvers; anyone in scope can confirm return.
- **Workflow Builder (`/app/workflows`)**: HR and admins customize approval rules and step ordering. Publishing applies to new requests while in-flight requests retain their original chain.
- **Protected Leave Integration**: Protected leave types (such as sick and maternity) automatically flag active appraisals so evaluation clocks pause without penalizing scores.

### Performance, KPIs, OKRs & Calibration (`/app/performance`, `/app/okr`, `/app/calibration`)
- **Goals & OKRs**: Institution objectives cascade into pillar-aligned personal goals with live progress tracking.
- **KPI Ledger**: Weighted scoring out of `5.00` (capped at `125%` per KPI for stretch attainment) with directional evaluation (`HIGHER_IS_BETTER`, `LOWER_IS_BETTER`, `EXACT_TARGET`) and RAG status (`≥95%` Green, `≥75%` Amber, `<75%` Red). Grades map to **Outstanding (4.5+)**, **Exceeds (4.0+)**, **Meets (3.0+)**, **Developing (2.0+)**, and **Below**.
- **6-Stage Appraisals**: `self → supervisor → reviewer → hr → executive → finalized`. Only the stage owner can advance with commentary. Final score blends reviewer/manager score with weighted KPI attainment.
- **360° Feedback, Assessments, PIPs & Check-ins**: Peer, manager, and subordinate feedback submissions plus read views for assessments, PIPs, and check-ins.
- **Calibration (`/app/calibration`)**: Visualizes appraisal score distributions across A–E bands to surface rating inflation or skew prior to calibration meetings.

### Succession Planning, Real Activity Scoring & Board Random Selector (`/app/succession`, `/app/positions`, `/app/competencies`, `/app/readiness`)
Employees see only their own readiness goals; managers and above see full succession health for their scope.
- **Connected 9-Tab Succession Flow**: Guides institutions smoothly from workforce register through critical role criteria, nomination, competency assessment, readiness, development plans, selector draw, approval, and appointment—with live completion indicators on every step.
- **Health Metrics**: Ready-now coverage %, bench strength (weighted `1.0` / `0.6` / `0.3`), single points of failure (`impact ≥ 4` without a confirmed `ready_now` successor), average risk (`impact × vacancy`), and successor depth ratio.
- **Competency-Gap Readiness**: Readiness classification follows approved competency gap rules—not raw fit percentage:
  - **Ready Now**: Every competency meets required level and required qualifications are held.
  - **1–2 Years**: Maximum competency shortfall of 1 level.
  - **3–5 Years**: Shortfall of 2+ levels or an expired required qualification.
- **7-Signal Real-Activity Candidate Evaluator**: Evaluates eligible candidates across AI role/unit match, competency fit, credentials compliance, appraisal/KPI performance, **Task Execution & Delivery** (completion rate, on-time %, high-impact bonus), peer/360° endorsement, and personal verification check. Includes an **anti-inflation guard** capping candidates with zero recorded platform activity.
- **Cryptographic Board Random Selector Engine**: Supports criteria filters (minimum composite/performance score, readiness tier, clean credentials, slate-only), manual finalist shortlists, and **3 selection modes**:
  1. **Fair Random (`1/N` Tie-Breaker)** — Equal-chance impartial cryptographic draw (`crypto.getRandomValues()`) for board tie-breakers.
  2. **AI-Weighted Random Draw** — Cryptographic draw weighted by real activity, performance, readiness, and personal verification.
  3. **Top Consensus** — Deterministic #1 pick from AI + performance analysis.
  Every draw displays transparent probabilities and rationale and requires explicit human confirmation before mutating the slate.
- **Continuity Toolkit**: Critical Positions & Requirements, Bench, Nominate, Knowledge Transfer Checklists, Emergency Acting Cover, Career Pipeline, and interactive 9-Box Grid.

### Talent, Development, Training, Career & Wellbeing
- **Development Plans (`/app/development`)**, **Training Management (`/app/training`)**, and **Career Paths (`/app/career`)**: Close competency gaps with targeted courses, structured career ladders, and readiness history logs.
- **Recognition & Talent Pool (`/app/talent`)**: Peer badges and points (10–200 pts) on a public leaderboard, talent pool roster displaying full employee names and units, and HR/executive promotion approvals.
- **Wellbeing (`/app/wellbeing`)**: 1–5 pulse check-ins plus named or strictly anonymous feedback notes (stored without user identity).

### Organisation, People, Enriched Profiles, Invites & Messaging
- **Organisation Structure (`/app/organisation`, `/app/org`)**: Interactive multi-level hierarchy (`organisation → country → region → branch → department → team`) showing unit heads, headcount vs. target establishment, vacant chairs, unit creation, renaming, and merging.
- **Employee Directory & Smart Dynamic Bulk Import (`/app/people`)**: Scoped directory with staff ID, title, unit, employment status, and credential health. Supports smart 14-field auto-mapped imports from **CSV, Excel (`.xlsx`), or Word tables** (`/api/people/import`) with automatic ID/email generation, supervisor wiring, leave-balance initialization, auto-linked personal accounts, and immediate reflection across Messages and all superior dashboards.
- **Centered Enriched Employee Profile Modal**: Clicking any employee opens a rich modal showing org tree context, KPI/appraisal summary, assigned tasks, credentials, direct messaging, peer kudos, quick invitation, transfer, inline edits, and separation actions.
- **Pooled Batch Invitations (`/app/invites`)**: Directory-driven invite links scoped by unit and audience, powered by a high-throughput pooled SMTP sender (5 concurrent TLS connections, up to 250 emails per batch) with delegated-invite notifications to superior dashboards.
- **Direct Messaging (`/app/messages`)**: Scoped 1-to-1 and group broadcasts (team, supervisors, branch managers, regional directors, all employees), immediately including newly imported staff.

### Reports, Analytics, Brand Studio, Settings, Security & Governance
- **Reports Hub (`/app/reports`) & Analytics (`/app/analytics`)**: Executive workforce summaries, grade distributions, vacancy risk, credential/probation flags, and multi-format downloads (**CSV, native Excel `.xlsx`, and JSON**).
- **Brand Studio (`/app/brand`)**: Customize institution name, welcome line, primary/accent/secondary colours (with contrast checking), corner radius, PNG/JPEG/WebP logo (SVG refused), light/dark theme, and custom terminology overrides.
- **Expanded Self-Profile & Settings (`/app/settings`)**: Employees can edit their own display name, phone number, skills, password, and opt-in Authenticator 2FA; institution admins manage brand defaults, user access (`/app/admin`), and isolated Institution Email (24-provider setup dropdown).
- **Audit Logs (`/app/audit`, `/app/security`) & Governance (`/app/governance`)**: Real-time SHA-256 hash-chain replay & verification and separation-of-duties controls.
- **Workspace Support (`/app/support`)**: Direct ticket threads with Platform Support, including one-click approval/revocation for consent-gated assisted login sessions.

---

## 4. ChatGPT-Style Ask Aegis AI & AutoPilot Inbox (`/app/inbox`)

- **Interactive ChatGPT-Style Ask Aegis Panel**: Available across workspace and platform screens with a clean conversational interface, multi-turn memory, natural casual greetings, page-adapted quick prompts, and clickable deep links. Answers questions about named employees, tasks, critical roles, leave queues, KPIs, credentials, or platform renewals while enforcing **strict per-dashboard confidentiality guards** (refuses secret/password requests, cross-company or other-user dashboard queries, and private tenant employee lookups from the Platform Control Plane).
- **AutoPilot Inbox (`/app/inbox`)**: Available to HR and institution admins. Clicking **Run AutoPilot Scan** analyzes live data to produce deduplicated, explainable drafts with confidence scores and sources:
  1. **Leave Coverage Drafts** — Approving assigns the recommended reliever to the open request.
  2. **Successor Nomination Drafts** — Approving adds the candidate to the critical role slate.
  3. **Performance & Coaching Drafts** — Evidence-backed review or coaching notes for KPI outliers.
  4. **Compliance Renewal Alerts** — Reminders for missing, expired, or expiring credentials.

---

## 5. Platform Control Plane (`/app/platform/*`)

Dedicated control plane for Aegis operators (`super_admin`, `support`, `subscription_admin`, `platform_auditor`):

- **Dashboard (`/app/platform`)**: Live KPIs across registered organisations, seat utilization, renewals, open tickets, and security posture.
- **Organisations (`/app/platform/organisations`) & Structure (`/app/platform/network`)**: Register, activate, suspend, edit, or delete tenant organisations and inspect region/branch structures without accessing employee records.
- **All Accounts Hub (`/app/platform/accounts`)**: Unified review & management of platform staff, workspace accounts, and **Institution Testing Accounts** (with automatic due-date expiration, manual extend/revoke controls, and instant portal links).
- **Subscriptions & Billing (`/app/platform/subscriptions`)**: Manage dynamic plan cards, enforce per-plan module entitlements across 11 keys, configure multi-currency FX rates (`GHS`, `USD`, `EUR`, `GBP`), connect all 5 payment gateways with built-in step-by-step setup guides, and review transaction history.
- **Support Desk (`/app/platform/support`)**: Manage organisation & public visitor tickets, reply in real time, and initiate consent-gated assisted login sessions (with safe `/api/auth/end-impersonation` exit).
- **Usage & Reports (`/app/platform/usage`, `/app/platform/reports`)**: Seat capacity trends, industry mix, and platform-level reporting.
- **Platform Staff, Settings & Audit (`/app/platform/staff`, `/app/platform/configuration`, `/app/platform/audit`)**: Manage monitor roles/permissions, system-wide announcements, maintenance mode, security policies (session timeout, idle auto-logout timeout, retention years, lockout rules, feature flags), public contact/social links, isolated Platform Email/SMTP/IMAP with 24 guided provider setups, and hash-chained platform audit logs.
