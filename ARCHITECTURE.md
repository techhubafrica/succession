# Aegis Technical Architecture

This document explains the internal design, codebase structure, domain engines, persistence model, security boundaries, and extension guidelines for **Aegis**.

---

## 1. Architectural Principles

1. **Data-Driven Industry Adaptation** — Industry differences live in data (`src/lib/packs.ts` and `src/lib/sectors.ts`), never in `if (sector === "...")` UI conditionals. Components read tokens, terminology, career ladders, credentials, and approval chains through `getPack()` and `term()`.
2. **Human-in-the-Loop Governance** — AutoPilot and Aegis AI compute explainable drafts, coverage recommendations, and weighted succession candidate evaluations, but a human actor must approve or reject every state mutation. Every approval or rejection is hash-chained into the audit log.
3. **Strict Control-Plane vs. Tenant Isolation** — Platform administrators operate on redacted control-plane metadata (`redactForPlatform()`). Tenant employee records, KPIs, and succession slates are never exposed to platform roles except via explicit, time-limited, user-consented support impersonation sessions.
4. **Dual-Mode Storage** — All domain reads/writes pass through a unified store abstraction (`src/lib/store.ts`) that uses transactional PostgreSQL when configured and gracefully falls back to a local JSON snapshot (`data/aegis.json`, or `/tmp/aegis.json` on read-only serverless runtimes) for instant local development.

---

## 2. Repository Structure

```text
.
├── db/
│   └── migrations/              # 11 idempotent PostgreSQL migrations (001_initial_schema.sql → 011_international_gateways_and_fx.sql)
├── data/
│   └── aegis.json               # Local fallback snapshot store
├── public/
│   ├── brand/                   # Default system & sample institution marks/covers
│   └── portraits/               # Sample workforce portraits
├── scripts/
│   ├── bootstrap-pg.sh          # Least-privilege PostgreSQL role & database provisioner
│   ├── migrate.ts               # Migration runner + JSON-to-PostgreSQL importer
│   ├── verify-db.ts             # DB health, table count, and transactional round-trip verifier
│   └── clear-mock-data.ts       # Resets JSON & PostgreSQL to a clean production-ready snapshot
├── src/
│   ├── middleware.ts            # Edge/server guard protecting /app/* via aegis_session cookie
│   ├── app/                     # Next.js 15 App Router pages & REST API routes
│   │   ├── (public pages)       # /, /features, /ai, /pricing, /security, /industries/[slug], /book, /contact, /legal/*
│   │   ├── (auth & billing)     # /login, /login/platform, /admin, /register, /forgot-password, /reset-password/[token], /join/[token], /portal/[code], /subscribe, /billing/callback
│   │   ├── app/                 # Authenticated Workspace (26+ module pages) & /app/platform/[section]
│   │   └── api/                 # 26 REST API route handlers (auth, mail, notices, payments, people, platform, public, succession, workspace)
│   ├── components/
│   │   ├── assistant/           # Aegis AI floating panel & dashboard insight strips
│   │   ├── auth/                # Login, Platform Login, Register, Forgot/Reset Password, Join views
│   │   ├── billing/             # Subscription checkout & plan switcher views
│   │   ├── marketing/           # Homepage cinematic hero slider, Live Industry Morph, Public Ask Aegis guide
│   │   └── workspace/           # Shell, Command Palette, Dashboard, Module screens, Platform Control Plane UI
│   └── lib/                     # Pure domain engines, stores, crypto, mail, payments, i18n, and server actions
└── tests/
    └── engines.test.ts          # 35 automated tests covering all engines, RBAC, QR/TOTP, mail, payments, and AI
```

---

## 3. Core Layer Architecture

```mermaid
flowchart LR
  subgraph Presentation["Presentation Layer"]
    Pages["App Router Pages<br/>src/app/**/page.tsx"]
    UI["Client & Server Components<br/>src/components/**"]
    Theme["CSS Token Cascade<br/>User → Brand → Pack → Default"]
  end

  subgraph Controllers["Controller & Boundary Layer"]
    MW["src/middleware.ts"]
    Actions["Server Actions<br/>src/lib/actions.ts<br/>src/lib/suite-actions.ts<br/>src/lib/mail-actions.ts"]
    Routes["REST API Handlers<br/>src/app/api/**/route.ts"]
  end

  subgraph Domain["Domain Engines (src/lib/)"]
    Leave["leave-engine.ts"]
    Perf["performance-engine.ts"]
    Succ["succession-engine.ts"]
    AI["ai-engine.ts & public-assistant.ts"]
    RBAC["permissions.ts · scope.ts · suite.ts"]
    Sec["session.ts · password.ts · totp.ts · qr.ts"]
  end

  subgraph Persistence["Persistence & Integrations"]
    Store["store.ts (Serialized Write Queue)"]
    PG["pg-store.ts · db.ts (PostgreSQL Pool)"]
    MailStore["mail-store.ts · mailer.ts · imap-client.ts"]
    PayStore["payment-store.ts · payment-gateways.ts · payment-fulfill.ts"]
  end

  Presentation --> Controllers
  Controllers --> Domain
  Domain --> Store
  Store --> PG
  Controllers --> MailStore
  Controllers --> PayStore
```

---

## 4. Industry Packs, Sectors & Theme Precedence

- **11 Flagship Packs (`src/lib/packs.ts`)**: `generic`, `banking`, `schools`, `universities`, `healthcare`, `corporate`, `agriculture`, `public`, `community`, `commerce`, and `industrial`.
- **57 Sectors (`src/lib/sectors.ts`)**: Grouped across Finance & Insurance, Education, Health & Social Care, Government, Defense/Emergency, Agriculture, Energy/Mining, Manufacturing, Construction, Retail, Logistics, Hospitality, Technology, Media, Professional Services, Non-Profit, Faith, Utilities, Personal Services, International Organisations, and `other` (custom generic fallback).
- **Theme Token Precedence**:
  1. User colour mode preference (light/dark)
  2. Tenant Brand Studio overrides (name, primary/accent/secondary colours, corner radius, logo, terminology)
  3. Selected Industry Pack defaults
  4. Aegis system defaults

### Extending with a New Sector or Pack
- **Adding a sector**: Append a tuple to `ROWS` in `src/lib/sectors.ts` pointing at the closest existing `packSlug`.
- **Adding a pack**: Add a new pack definition in `src/lib/packs.ts` only when visual palette, terminology, career ladder, credentials, and leave approval rules differ substantially from existing packs. Never branch on sector slugs inside React components.

---

## 5. Domain Engines (`src/lib/`)

| Module | Responsibility |
| --- | --- |
| `leave-engine.ts` | Business-day calculation (weekend/holiday exclusion), monthly/annual/none accrual, carry-over caps, full policy validation (notice, max days, probation, minimum service, reliever, attachment, overlap, balance, blackout min-staff), dynamic workflow step resolution along org tree, and ranked coverage suggestions. |
| `performance-engine.ts` | Directional KPI achievement (`HIGHER_IS_BETTER`, `LOWER_IS_BETTER`, `EXACT_TARGET`), 125% stretch cap, RAG thresholds (`≥95%` green, `≥75%` amber, `<75%` red), weighted 5-point scoring, grade mapping, 6-state appraisal pipeline, and protected-leave clock-pause notes. |
| `succession-engine.ts` | Risk index (`impact × vacancy`), bench strength (`ready_now=1.0`, `ready_1_2=0.6`, `ready_3_5=0.3`), single-point-of-failure detection (`impact ≥ 4` and no confirmed `ready_now`), competency-gap readiness classification (`assessSuccessor`), multi-factor candidate scoring (`evaluateSuccessionCandidates`), and softmax-calibrated **AI-Weighted Random Selector Engine** (`runRandomSuccessionSelector`). |
| `ai-engine.ts` | Real-time scoped dashboard insights (`computeDashboardInsights`), deduplicated AutoPilot draft scanner (`generateAutopilotDrafts` for coverage, successors, coaching/reviews, and credential compliance), and context-aware Q&A (`answerAssistantQuery`) for both Workspace and Control Plane. |
| `org-sync.ts` | Maintains referential alignment across units, heads, supervisors, separated employees, blocked accounts, seat counts, and auto-linking of personal accounts during workforce import. |
| `cascade.ts` & `briefing.ts` | Scoped organisational rollups, branch establishment headcount, KPI measure mixes, and vacancy pulse ordering. |
| `export.ts` & `sheets.ts` | UTF-8 BOM CSV builder, native zero-dependency Office Open XML (`.xlsx`) generator, JSON export, and CSV/Excel/Word table import parsing. |

---

## 6. Persistence & State Synchronization

`src/lib/store.ts` coordinates all workspace mutations through an in-process async queue (`updateStore`) that:
1. Loads the current `Snapshot` from PostgreSQL (`pg-store.ts`) if `DATABASE_URL` or `PGDATABASE`+`PGUSER` is set, otherwise from `data/aegis.json`.
2. Applies the mutation callback in memory.
3. Refreshes unique descriptive user portal codes (`withPortalCodes`) and repairs cross-entity links (`syncOrgRelationships`).
4. Persists atomically via a PostgreSQL transaction (`writeSnapshotToPg`) or writes the JSON snapshot.

Dedicated high-isolation subsystems use direct normalized PostgreSQL tables rather than the workspace snapshot:
- **Email configs & logs**: `mail_configs`, `mail_messages` (`src/lib/mail-store.ts`, `src/lib/mail-messages.ts`)
- **Password resets**: `password_resets` (`src/lib/password-reset-store.ts`)
- **Billing, plans & transactions**: `payment_configs`, `subscription_plans`, `payment_transactions` (`src/lib/payment-store.ts`)

See [docs/DATABASE_AND_DEPLOYMENT.md](docs/DATABASE_AND_DEPLOYMENT.md) for the full table and migration reference.

---

## 7. Security, Authentication & RBAC

### Authentication & Session Management
- **Session Cookie**: `aegis_session` — `httpOnly`, `sameSite: "lax"`, `secure` in production, 7-day expiry, signed with HMAC-SHA256 using `AEGIS_SESSION_SECRET` and verified via constant-time `timingSafeEqual`.
- **Middleware (`src/middleware.ts`)**: Intercepts `/app` and `/app/*`. Unauthenticated requests redirect to `/admin` (for `/app/platform*`) or `/login` with a `?next=` parameter, honoring `x-forwarded-host` and `x-forwarded-proto` behind reverse proxies.
- **Passwords**: Salted `scrypt` hashes (`src/lib/password.ts`) with constant-time comparison and configurable lockout after repeated failed attempts.
- **2FA / TOTP (`src/lib/totp.ts` & `src/lib/qr.ts`)**: Opt-in RFC 6238 6-digit TOTP (30-second window, ±1 skew tolerance), 6 backup codes, and a built-in pure TypeScript ISO/IEC 18004 QR code generator with Reed-Solomon ECC (zero external QR dependencies).
- **Branded Sign-In Portals (`src/lib/portal.ts`)**: Every user receives a unique `/portal/[code]` URL (combining org slug, display name, and deterministic hash tag); institutions also resolve at `/portal/[org-slug]`. Sessions store `loginOrigin` so sign-out returns users to their portal.
- **Testing Account Auto-Expiry**: Platform-created institution testing accounts enforce `expiresAt` checks across login, API routes, and portals—automatically blocking access once due.

### Role-Based Access Control & Data Scoping

#### Workspace Roles (`src/lib/permissions.ts` & `src/lib/scope.ts`)
| Role | Data Visibility Scope | Key Capabilities |
| --- | --- | --- |
| `employee` | Self only | Request leave, view own KPIs, self-appraisal, scoped messaging |
| `supervisor` | Direct/indirect reports + managed unit tree | Approve leave, view/remove team, review appraisals, edit team succession, invites |
| `branch_manager` | Headed units + branch subtree | Supervisor rights + bulk import, KPI edits, org structure management |
| `regional_director` | Headed units + region subtree | Branch manager rights scoped to region |
| `hr` | Whole institution | Full HR operations, leave admin, workflows, AutoPilot inbox, calibration, audit |
| `auditor` | Whole institution (**read-only**) | View people, KPIs, succession, insights, audit trail, governance; zero write rights |
| `institution_admin` | Whole institution | All workspace permissions including Brand Studio & final appraisal sign-off |
| `super_admin` | **Zero tenant employee records** | Platform Control Plane (`tenant.manage`, `audit.view`) with strict redaction |

Workspace users also carry **Organisational Hats** (`org_admin`, `hr_director`, `hr_manager`, `hr_officer`, `department_head`, `line_manager`, `assessment_officer`, `training_coordinator`, `succession_committee`, `executive`, `employee`, `auditor`) to govern configurable plan-approval ownership (`executive` vs `committee`).

#### Platform Control-Plane Roles (`src/lib/suite.ts`)
4 platform roles (`super_admin`, `support`, `subscription_admin`, `platform_auditor`) backed by 11 granular `platform.*` permissions with per-user override support.

### Audit Integrity & Consent-Gated Support
- **Hash-Chained Audit Log**: Every `appendAudit()` computes `SHA-256(prevHash + JSON.stringify(body))` starting from `"GENESIS"`. The Audit screen replays and verifies the full chain.
- **Consent-Gated Impersonation**: Support officers cannot open tenant accounts silently. They create an access request on a support ticket; once the user grants consent, a time-boxed impersonation context (`impersonation: { adminId, ticketId, accessRequestId, expiresAt }`) is embedded in the session token and audited.
- **Upload Safety**: Brand logo uploads accept PNG, JPEG, or WebP and explicitly reject SVG uploads to prevent stored XSS.

---

## 8. Internationalization (10 Locales)

`src/lib/i18n.ts`, `src/lib/i18n-locales.ts`, and `src/lib/i18n-phrases.ts` provide full translations across **10 locales**:

| Code | Language | Code | Language |
| --- | --- | --- | --- |
| `en` | English | `ar` | Arabic |
| `fr` | French | `sw` | Swahili |
| `es` | Spanish | `ha` | Hausa |
| `pt` | Portuguese | `yo` | Yoruba |
| `de` | German | `zh` | Chinese |
