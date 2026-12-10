# Aegis architecture

Aegis is a multi-tenant-shaped operating system for succession, performance and leave. This repository is the R0 product: it runs locally, looks like the institution it is configured for, and keeps a human on every decision the model is allowed to draft.

## What is real in this build

- Industry packs are data (`src/lib/packs.ts`). Components call `getPack` and `term`. They do not branch on a sector name.
- Sectors are data (`src/lib/sectors.ts`), including a generic path for anything not listed.
- Theme precedence is user mode, then tenant brand, then the pack, then Aegis defaults. Tokens are CSS variables.
- Leave follows the performance system this product was modelled on: typed entitlements, monthly or annual accrual, weekend and holiday exclusion, probation locks, notice, reliever, attachments, blackout staffing, and a chain of supervisor → branch manager → HR. Sick leave of two days or fewer stops at the supervisor. Maternity beyond 30 days adds regional HR.
- The workflow published in the workspace replaces the pack chain for new requests. Requests already moving keep the steps they started with.
- Performance cascades an objective into weighted KPIs. Direction matters: lower-is-better does not treat a miss as a win. Reviews move self → supervisor → reviewer → HR → executive. Protected leave is flagged and the evaluation note says the clock paused.
- Succession is a 9-box plus critical chairs with readiness: ready now, 1–2 years, 3–5 years.
- AutoPilot only drafts. Approving a coverage note writes the reliever. Rejecting writes the audit. There is no action that lets the model decline leave.
- Audit rows are hash-chained. Roles are checked in server actions, not only in the navigation.
- English and French cover the product chrome.

## What is deliberately local

The workspace lives in `data/aegis.json`, created from `createSeed()` on first read. That is the demo tenancy, not Postgres row-level security. A second real institution should not share this file. The production shape is Prisma, Postgres, `organization_id` on every row, and RLS. Pack, sector, person, leave, goal and audit types in `src/lib/types.ts` are the contract that schema should follow.

Sessions are HMAC cookies. Passwords in the demo use scrypt. SVG uploads are refused. Five failed sign-ins lock the username for ten minutes in process memory.

## Roles

Employee, supervisor, branch manager, HR, institution admin, platform super admin. Supervisors see their reports. Employees do not see other people’s succession placement. HR and admins see the AutoPilot inbox.

Sample institution: Meridian Bank, Airport City, Accra. Password for every sample account is `Admin123!`.

## Adding a sector

Add a row to the sector table and point it at a pack family. Add a pack only when the look, words, leave chain or credentials are genuinely different. Do not add `if (sector === "…")` in a component.
