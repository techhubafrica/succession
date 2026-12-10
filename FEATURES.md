# Aegis features

Aegis is an operating system for succession, performance, and leave. The workspace takes its colours, words, and approval chain from an industry pack. A person approves every draft. This document describes what the current build does.

The sample institution is Meridian Bank, Airport City, Accra. The workspace is stored in a local JSON file (`data/aegis.json`), created from the seed on first read. Production multi-tenancy (Postgres and row-level security) is designed and not turned on. The product clock used for balances and leave checks is 7 December 2026.

## Sign in

Workspace routes under `/app` require a session cookie. Five failed passwords lock that username for ten minutes. Passwords are stored with scrypt. Sessions are HMAC cookies.

Every sample account uses the password `Admin123!`.

| Username | Who | What they can reach |
| --- | --- | --- |
| `employee` | Abena Owusu, teller | Own leave, own KPIs, own review, own readiness goals |
| `supervisor` | Efua Sarpong, retail supervisor | Her reports, plus leave approval and succession for that scope |
| `branch.manager` | Kwame Boateng, Airport City | The branch tree, KPI edits, organisation |
| `hr.officer` | Akosua Mensah, HR | Leave admin, people, workflows, AutoPilot inbox, calibration, audit |
| `admin` | Selorm Adepa, chief executive | Everything except platform tenancy, including brand and final reviews |
| `executive` | Board executive (no person record) | Same rooms as `admin` |
| `auditor` | Internal audit | People, KPIs, succession, reports, audit, and governance. No edits |
| `platform` | Aegis platform admin | Same as the executive, plus tenant management |

An employee sees only themselves. A supervisor sees themselves and their direct reports. A branch manager sees the units they head and every unit under those. HR, executives, the auditor, and the platform admin see the whole institution.

The shell has a command search (Ctrl K) over pages and people in scope, a notice bell, English and French chrome, and sign out.

## Public site

The marketing site is English and French. It includes a home page, a features page, an AutoPilot page, security, pricing, industry pages, privacy, and terms. A short product guide answers from a fixed brief. It is not a live model.

Visitors can:

- Book a demo or send a contact note. Both are stored as leads on the tenant.
- Start a trial: pick a sector, name the institution, set a primary colour, and create an admin. That registration renames the current workspace. Brand studio can reset the sample bank afterwards.
- Accept a cookie notice that stores only the language preference on the device.

## Industry packs and sectors

Eleven published packs supply theme, terminology, hierarchy labels, role titles, handover prompts, credentials, career ladder, performance pillars, and the default leave chain: Generic (The Clearing), Banking (The Vault), K-12 (The Campus), Universities (The Scholar’s Quadrangle), Healthcare (The Ward), Corporate (The Hub), Agriculture (The Steward’s Log), Public service (The Service), Community (The Gathering), Commerce (The Floor), and Industrial (The Works).

About sixty sectors point at one of those packs, including a generic path when the sector is not listed. Screens read the pack. They do not branch on a sector name.

Theme precedence is the user’s colour mode, then the tenant brand, then the pack, then Aegis defaults. Tokens are CSS variables. Brand studio checks contrast of the primary colour against the navy background.

## Home

The home page greets the signed-in person with the tenant welcome line and a count of people in their scope. It shows shortcuts into leave, people, succession, and the AutoPilot inbox when the role allows them.

Cards cover open leave, ready-now coverage, single points of failure, and a weighted KPI score. Managers see critical chairs that have no ready-now successor. The signed-in person sees their 2026 leave balances. Expiring, missing, and expired credentials in scope are listed, along with the leave queue and a KPI pulse (green, amber, red).

## Leave

Leave has five tabs: Request, Tracker, Delegations, Policies, and Calendar.

A person with a staff record can submit leave. The form shows the remaining balance for each type, asks for dates, a reason, a handover note (the prompt changes with the leave type), a reliever, an attachment name, and a half-day flag. The engine then checks the request. It rejects it when:

- The end date is before the start, or the range has no working days after weekends and holidays.
- Notice is shorter than the type requires. Emergency leave skips the notice rule.
- The request exceeds the type’s maximum days.
- The person is on probation and the type is restricted, or they have not completed the minimum months of service.
- A reliever or an attachment name is required and missing.
- The dates overlap another open request.
- A paid type does not have enough balance.
- A blackout period would drop the unit below its minimum staff.

Balances are opening plus accrual plus carried days, minus used and encashed days. Accrual is monthly, annual, or none. Carry is capped. Day counts exclude weekends when the type says so, and always exclude holidays. A half day counts as 0.5.

The sample bank’s types are:

| Type | Entitlement | Notable rules |
| --- | --- | --- |
| Annual | 21, accrued monthly | 7 days’ notice, max 15 per request, reliever required, blocked on probation, up to 5 days carried |
| Sick | 14, granted annually | Attachment required, protected (pauses the evaluation clock) |
| Maternity | 90, no accrual | 30 days’ notice, attachment required, protected |
| Compassionate | 5 | Attachment required, max 5 |
| Emergency | 3 | Reliever required, no notice |

The tracker shows each request the viewer owns, sits in the scope of, or is assigned to approve. The approval chain is drawn step by step. The current assignee can approve or decline. A decline needs a comment. The requester can nudge the person holding the step. Once leave is approved or in progress, anyone with the request in view can confirm the return.

New requests use the chain published in Workflows. Requests already moving keep the steps they started with. On the banking pack, sick or emergency leave of two days or fewer stops at the supervisor. Maternity of 30 days or more adds regional HR. Everything else goes supervisor, then branch manager, then HR. When every step is approved, the status becomes approved, in progress, or completed according to the product clock.

Delegations record who may approve while someone is away, with a date range and a scope note. Policies list each type’s entitlement, accrual, carry, notice, probation rule, and whether it pauses the evaluation clock. The calendar lists December 2026 requests, holidays, and the retail blackout.

Protected leave (sick and maternity in the seed) is flagged on the request and on the performance page.

## Performance

Performance has seven tabs.

**Goals.** Institution objectives show a progress bar. Personal goals in scope are listed under them. A signed-in person can add a goal against a pack pillar (for banking: financial growth, customer experience, operational excellence, digital transformation, risk and compliance, people and culture).

**KPIs.** Each person in scope with KPIs shows a weighted score out of 5 and a grade: Outstanding (4.5+), Exceeds (4+), Meets (3+), Developing (2+), Below. Achievement respects direction: higher is better, lower is better, or exact target. A score is capped at 125% of weight. Green is 95% or better, amber is 75% or better, otherwise red. The person and anyone who can edit KPIs can move the actual with a slider. Weights that do not add up to 100 are marked.

**Appraisals.** Reviews move self, supervisor, reviewer, HR, executive, then finalized. Only the person who owns the current stage can advance it, with a comment. On finalization the grade is the average of the reviewer (or manager) score and the KPI-weighted score.

**Assessments, PIPs, and check-ins** are read-only lists in scope: scored assessments, performance-improvement plans, and weekly, monthly, or return check-ins.

**360.** Existing feedback is listed. A person can send a score and a comment as a peer, manager, or subordinate.

If protected leave is approved, in progress, or completed, the page states that the evaluation clock is paused for those days. The score itself is not reduced. The note says it should be read against the active days.

OKRs, under Work in the navigation, show the same objectives and the goals aligned to them. Adding a goal is done on the performance page.

## Succession

Employees do not see other people’s placement. They see only readiness goals assigned to them.

Managers and above see four health numbers: ready-now coverage of critical chairs, bench strength, single points of failure, and successors per critical chair. A chair is a single point of failure when its impact is 4 or 5 and nobody is ready now. Bench strength weights ready-now as 1, one-to-two years as 0.6, and three-to-five years as 0.3. Risk is impact times vacancy risk.

Tabs:

- **Bench.** Each critical chair, its holder, impact, vacancy, risk, bench score, named successors, and credential gaps.
- **Nominate.** An editor can name a successor with a readiness band and a note. The screen also ranks up to three candidates from performance and potential on the 9-box, whether they already sit in the unit, credential gaps (expired or missing credentials cut the score), and recognition points.
- **Transfer.** Checklist tasks for handing a chair over. Tasks can be added and ticked off.
- **Emergency.** Who would act today: the ready-now successor, or a note that there is none.
- **Pipeline.** Headcount on each rung of the pack’s career ladder. Banking is teller, head teller, personal banker, branch manager.
- **9-box.** People placed on performance and potential (low, medium, high). An editor can move a person.

## Recognition, reports, and people signals

**Recognition.** Anyone with a staff record can give a badge, a message, and 10 to 200 points. Points are public on a leaderboard. The talent pool is listed. Promotions show eligibility and status. HR or an executive can approve or decline a pending promotion. AutoPilot does not promote anyone.

**Reports.** Headcount in view, approved leave days, and open reviews. A grade distribution bar. People editors also see a payroll-style table of person, title, score, and grade. It is a view on the screen, not a file download.

**Analytics.** Visible to supervisors and above. Average vacancy risk, ready-now coverage, and people flagged for a credential gap or probation.

**Calibration.** Visible to HR and executives. Appraisal scores bucketed into A–E bands so a pile-up is visible before a calibration meeting.

**Wellbeing.** Anyone can answer a pulse survey (1–5) and send a named pulse or an anonymous note. Managers and above can read the notes. Anonymous notes are stored without a person.

## Organisation and people

**Organisation.** A tree of units with kind, head, headcount against target, and a vacant-chair marker. An editor can create a unit under a parent, rename a unit, or merge one unit into another and move its people.

**People.** A directory limited to the viewer’s scope: name, staff id, title, unit, status, and credentials. HR and admins can paste a CSV (`staffId, firstName, lastName, email, title, unitId`) and import the preview. Unknown unit ids are stored so they can be fixed later.

**Administration.** A table of accounts: display name, username, role, and linked person. It does not change passwords or roles.

## Workflows and brand

**Workflows.** HR and admins edit the approval chain. Each rule names leave types and optional day bounds, then an ordered list of approver roles: supervisor, branch manager, regional HR, HR, executive. Steps can be reordered. Publishing applies the chain to new requests only.

**Brand studio.** Institution admins set the name, welcome line, primary and accent colours, corner radius, and a logo. Logos must be PNG, JPEG, or WebP. SVG is refused. They can publish terminology overrides (employee, manager, unit, KPI, leave, workspace, goal), switch light and dark, and reset the workspace to the Meridian seed.

## AutoPilot

The inbox is for HR and admins. Each item is a seeded draft with a title, summary, reasons, confidence, and sources. Kinds are coverage, successor, and review draft. Status is pending, approved, or rejected.

Approving a coverage draft writes the suggested reliever onto the related leave request, if that request is still open. Approving a successor draft adds that person to the chair at three-to-five years, if they are not already listed. Rejecting writes an audit row and changes nothing else. There is no action that lets a draft decline leave or decide a promotion.

The inbox does not call a model. The drafts are part of the sample data.

## Audit and governance

Every meaningful change appends an audit row: actor, action, entity, and a SHA-256 hash chained to the previous row. The audit screen replays that chain and says whether it still holds.

Governance, visible to the auditor, states the controls in force: the requester does not approve their own leave, the auditor cannot edit, audit rows are append-only in this store, and resetting the demo rewrites the seed. It shows the latest hashes. It does not export or delete a person.

## Notices

Actions that need a person (a leave step, a nudge, an import, a brand publish) write a notice to the relevant account. Opening the bell marks that person’s notices read. The Notices page keeps the full list.

## What this build does not do

- It does not run a second real institution beside the first. One JSON file is the whole tenant.
- It does not send email, generate payroll files, or call an external model.
- It does not let the auditor, or AutoPilot, change leave, people, or the succession slate.
- Assessments, check-ins, PIPs, the talent pool, objectives, and the user table are visible. This build does not add or edit them from the screen, except where another action already writes them (goals, feedback, promotions, kudos).
