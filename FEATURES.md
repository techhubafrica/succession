# Aegis Features & Module Guide

This guide documents all implemented capabilities in the current Aegis build across the **Public Site**, **Authentication & Onboarding**, **Institution Workspace**, **Aegis AI & AutoPilot**, **Billing & Email**, and the **Platform Control Plane**.

---

## 1. Public Marketing Site & Acquisition Flows

Available in all 10 supported languages with a built-in language switcher:

- **Homepage (`/`)** — Cinematic full-bleed hero slider, animated Operating Suite showcase, **Live Industry Morph** (switch between industry packs in real time to preview theme, terminology, and workflows), onboarding launch steps, and dynamic pricing synced live from platform billing configuration.
- **Product & Trust Pages** — `/features`, `/ai` (AutoPilot transparency & governance), `/security`, `/pricing`, `/industries/[slug]` (dedicated pages for all 57 sectors), `/legal/privacy`, and `/legal/terms`.
- **Lead Capture** — `/book` (demo booking) and `/contact` (general inquiry), persisted into the leads ledger and optionally forwarded via platform email.
- **Ask Aegis Public Assistant** — Conversational floating guide (`src/lib/public-assistant.ts` + `/api/public/ask-aegis`) that answers product/pricing questions naturally, remembers visitor contact context, and offers direct handoff to the Platform Admin email and support desk.

---

## 2. Authentication, Portals & Onboarding

- **Standard & Platform Sign-In** — `/login` for institution workspaces, `/admin` and `/login/platform` for the Platform Control Plane. Supports optional 6-digit TOTP authenticator verification and backup codes.
- **Personal & Institution Portals (`/portal/[code]`)** — Every user has a unique branded sign-in URL (e.g., `/portal/meridian-bank-selorm-adepa-xxxxxx`), and every organisation has an institution portal (`/portal/meridian-bank`). Signing out returns users to their originating portal.
- **Multi-Step Registration (`/register`)** — Supports both:
  - **New Institution Onboarding**: Select sector/pack, name the institution, pick brand primary colour, create the institution admin, and route through the **Subscription Plan Gate** (`/subscribe`) when selecting a paid tier.
  - **Personal Account Registration & Join Org**: Employees can register individually, search for their company (`/api/public/orgs`), or join an organisation via `/api/workspace/join-org` or invitation link (`/join/[token]`). Workforce imports also auto-link matching personal accounts.
- **Self-Service Password Reset** — `/forgot-password` and `/reset-password/[token]` using hashed, expiring single-use tokens stored in `password_resets` and delivered via isolated SMTP.

---

## 3. Institution Workspace (`/app/*`)

### Dashboard & Navigation Shell
- **Home (`/app`)** — Scoped executive summary displaying open leave queue, ready-now coverage, single points of failure, weighted KPI index, expiring/missing credentials, leave balances, and live Aegis AI insight cards.
- **Global Shell** — Command Search (`Ctrl+K` / `Cmd+K`) across pages and people in scope, real-time Notification Bell with full reader (`/app/notifications`), persistent Aegis AI Assistant drawer, 10-language switcher, and light/dark theme toggle.

### Leave Management (`/app/leave` & `/app/workflows`)
Five dedicated views: **Request**, **Tracker**, **Delegations**, **Policies**, and **Calendar**.
- **Automated Policy Engine**: Validates date ranges, weekend/holiday exclusions, half-day (`0.5`) requests, notice periods (skipped for emergency leave), per-request maximums, probation locks, minimum service months, mandatory relievers/attachments, overlapping requests, paid balances, and blackout-period minimum staffing.
- **Accrual & Balances**: Supports `monthly`, `annual`, and `none` accrual modes with capped carry-over (`opening + accrued + carried - used - encashed`).
- **Dynamic Approval Chains**: Routes requests along the published workflow (e.g., Banking pack routes sick/emergency ≤2 days to supervisor only, maternity ≥30 days adds regional HR, standard requests traverse `supervisor → branch manager → HR`). Vacant seats are skipped intelligently; requesters can nudge current approvers; anyone in scope can confirm return.
- **Workflow Builder (`/app/workflows`)**: HR and admins customize approval rules and step ordering. Publishing applies to new requests while in-flight requests retain their original chain.
- **Protected Leave Integration**: Protected leave types (such as sick and maternity) automatically flag active appraisals so evaluation clocks pause without penalizing scores.

### Performance, KPIs, OKRs & Calibration (`/app/performance`, `/app/okr`, `/app/calibration`)
- **Goals & OKRs**: Institution objectives cascade into pillar-aligned personal goals with live progress tracking.
- **KPI Ledger**: Weighted scoring out of `5.00` (capped at `125%` per KPI for stretch attainment) with directional evaluation (`HIGHER_IS_BETTER`, `LOWER_IS_BETTER`, `EXACT_TARGET`) and RAG status (`≥95%` Green, `≥75%` Amber, `<75%` Red). Grades map to **Outstanding (4.5+)**, **Exceeds (4.0+)**, **Meets (3.0+)**, **Developing (2.0+)**, and **Below**.
- **6-Stage Appraisals**: `self → supervisor → reviewer → hr → executive → finalized`. Only the stage owner can advance with commentary. Final score blends reviewer/manager score with weighted KPI attainment.
- **360° Feedback, Assessments, PIPs & Check-ins**: Peer, manager, and subordinate feedback submissions plus read views for assessments, PIPs, and check-ins.
- **Calibration (`/app/calibration`)**: Visualizes appraisal score distributions across A–E bands to surface rating inflation or skew prior to calibration meetings.

### Succession Planning & AI Random Selector (`/app/succession`, `/app/positions`, `/app/competencies`, `/app/readiness`)
Employees see only their own readiness goals; managers and above see full succession health for their scope.
- **Health Metrics**: Ready-now coverage %, bench strength (weighted `1.0` / `0.6` / `0.3`), single points of failure (`impact ≥ 4` without a confirmed `ready_now` successor), average risk (`impact × vacancy`), and successor depth ratio.
- **Competency-Gap Readiness**: Readiness classification follows approved competency gap rules—not raw fit percentage:
  - **Ready Now**: Every competency meets required level and required qualifications are held.
  - **1–2 Years**: Maximum competency shortfall of 1 level.
  - **3–5 Years**: Shortfall of 2+ levels or an expired required qualification.
- **AI-Weighted Random Selector Engine**: Evaluates eligible candidates across 6 signal families (AI role/unit match, competency fit, credentials compliance, appraisal/KPI performance, peer/360° endorsement, and reviewer personal verification check). Runs either a temperature-calibrated **AI-weighted random draw** or **top-consensus selection** with transparent probabilities, rationale, and human confirmation before mutating the slate.
- **Views**: Critical Positions & Requirements, Bench, Nominate, Knowledge Transfer Checklists, Emergency Acting Cover, Career Pipeline, and interactive 9-Box Grid.

### Talent, Development, Training, Career & Wellbeing
- **Development Plans (`/app/development`)**, **Training Management (`/app/training`)**, and **Career Paths (`/app/career`)**: Close competency gaps with targeted courses, structured career ladders, and readiness history logs.
- **Recognition & Talent Pool (`/app/talent`)**: Peer badges and points (10–200 pts) on a public leaderboard, talent pool roster, and HR/executive promotion approvals.
- **Wellbeing (`/app/wellbeing`)**: 1–5 pulse check-ins plus named or strictly anonymous feedback notes (stored without user identity).

### Organisation, People, Invites & Messaging
- **Organisation Structure (`/app/organisation`, `/app/org`)**: Interactive multi-level hierarchy (`organisation → country → region → branch → department → team`) showing unit heads, headcount vs. target establishment, vacant chairs, unit creation, renaming, and merging.
- **Employee Directory & Bulk Import (`/app/people`)**: Scoped directory with staff ID, title, unit, employment status, and credential health. Supports bulk import from **CSV, Excel (`.xlsx`), or Word tables** (`/api/people/import`), auto-linking existing personal accounts and optionally preparing invitations.
- **Invitations (`/app/invites`)**: Directory-driven invite links scoped by unit and audience (`workforce`, `supervisor`, `branch_manager`, etc.), with one-click copy or email delivery.
- **Direct Messaging (`/app/messages`)**: Scoped 1-to-1 and group broadcasts (team, supervisors, branch managers, regional directors, all employees).

### Reports, Analytics, Brand Studio, Security & Governance
- **Reports Hub (`/app/reports`) & Analytics (`/app/analytics`)**: Executive workforce summaries, grade distributions, vacancy risk, credential/probation flags, and multi-format downloads (**CSV, native Excel `.xlsx`, and JSON**).
- **Brand Studio (`/app/brand`)**: Customize institution name, welcome line, primary/accent/secondary colours (with contrast checking), corner radius, PNG/JPEG/WebP logo (SVG refused), light/dark theme, and custom terminology overrides.
- **Audit Logs (`/app/audit`, `/app/security`) & Governance (`/app/governance`)**: Real-time SHA-256 hash-chain replay & verification, separation-of-duties controls, 2FA setup (`Settings → Authenticator`), and user access overview (`/app/admin`, `/app/settings`).
- **Workspace Support (`/app/support`)**: Direct ticket threads with Platform Support, including one-click approval/revocation for consent-gated assisted login sessions.

---

## 4. Aegis AI Assistant & AutoPilot Inbox (`/app/inbox`)

- **Interactive Aegis AI Panel**: Available across workspace and platform screens. Adapts suggested prompts to the active route, answers questions about named employees, critical roles, leave queues, KPIs, credentials, or platform renewals, and strictly honors role scope and tenant isolation.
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
- **Subscriptions & Billing (`/app/platform/subscriptions`)**: Manage dynamic plan cards, enforce per-plan module entitlements across 11 keys, configure multi-currency FX rates (`GHS`, `USD`, `EUR`, `GBP`), connect all 5 payment gateways, and review transaction history.
- **Support Desk (`/app/platform/support`)**: Manage organisation tickets, reply in real time, and initiate consent-gated assisted login sessions.
- **Usage & Reports (`/app/platform/usage`, `/app/platform/reports`)**: Seat capacity trends, industry mix, and platform-level reporting.
- **Platform Staff, Settings & Audit (`/app/platform/staff`, `/app/platform/configuration`, `/app/platform/audit`)**: Manage monitor roles/permissions, system-wide announcements, maintenance mode, security policies (session timeout, retention years, lockout rules, feature flags), public contact/social links, isolated Platform Email/SMTP/IMAP settings, and hash-chained platform audit logs.
