# Aegis Technical Architecture

This document explains the internal design, codebase structure, domain engines, persistence model, CIA security boundaries, and extension guidelines for **Aegis**.

---

## 1. Architectural Principles

1. **Data-Driven Industry Adaptation** — Industry differences live in data (`src/lib/packs.ts` and `src/lib/sectors.ts`), never in `if (sector === "...")` UI conditionals. Components read tokens, terminology, career ladders, credentials, and approval chains through `getPack()` and `term()`.
2. **Human-in-the-Loop Governance & Real Activity Evidence** — AutoPilot and Aegis AI compute explainable drafts, coverage recommendations, and succession candidate evaluations driven by real platform activity (completed tasks, KPIs, appraisals, credentials, and feedback), while capping inactive profiles so scores are never inflated. A human actor must explicitly approve or reject every state mutation.
3. **Strict Control-Plane, Portal & Dashboard Isolation** — Platform administrators operate on redacted control-plane metadata (`redactForPlatform()`). Unique portal links bind strictly to their owning user or organisation (`validatePortalLoginBinding()`), and Ask Aegis AI enforces per-dashboard confidentiality guards preventing cross-tenant or secret disclosure.
4. **Dual-Mode Storage** — All domain reads/writes pass through a unified store abstraction (`src/lib/store.ts`) that uses transactional PostgreSQL when configured and gracefully falls back to a local JSON snapshot (`data/aegis.json`, or `/tmp/aegis.json` on read-only serverless runtimes) for instant local development.

---

## 2. Repository Structure

```text
.
├── db/
│   └── migrations/              # 13 idempotent PostgreSQL migrations (001_initial_schema.sql → 013_assigned_tasks.sql)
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
│   │   ├── app/                 # Authenticated Workspace (27+ module pages incl. /app/tasks) & /app/platform/[section]
│   │   └── api/                 # 29 REST API route handlers (auth, health, mail, notices, payments, people, platform, public, succession, workspace)
│   ├── components/
│   │   ├── assistant/           # ChatGPT-style Ask Aegis AI panel & dashboard insight strips
│   │   ├── auth/                # Login, Platform Login, Register, Forgot/Reset Password, Join views
│   │   ├── billing/             # Subscription checkout & plan switcher views
│   │   ├── marketing/           # Homepage cinematic hero slider, Live Industry Morph, Public Ask Aegis guide
│   │   └── workspace/           # Shell, IdleSessionGuard, Command Palette, Dashboard, Tasks, Enriched Person Modal, Module screens & Platform Control Plane UI
│   └── lib/                     # Pure domain engines, stores, crypto, SSRF net-guard, rate-limit, config-guides, mail, payments, i18n, and server actions
└── tests/
    └── engines.test.ts          # 46 automated tests covering engines, tasks, selector modes, portal isolation, idle timeout, SSRF, rate limits, AI confidentiality, mail & payments
```

---

## 3. Core Layer Architecture

```mermaid
flowchart LR
  subgraph Presentation["Presentation Layer"]
    Pages["App Router Pages<br/>src/app/**/page.tsx"]
    UI["Client & Server Components<br/>IdleSessionGuard · URL-Persisted LineTabs"]
    Theme["CSS Token Cascade<br/>User → Brand → Pack → Default"]
  end

  subgraph Controllers["Controller & Security Boundary"]
    MW["src/middleware.ts & next.config.ts<br/>HSTS · DENY · nosniff · no-store"]
    Guards["net-guard.ts (SSRF) · rate-limit.ts<br/>portal.ts (Link Binding) · session.ts"]
    Actions["Server Actions & 29 REST Routes<br/>actions.ts · suite-actions.ts · /api/*"]
  end

  subgraph Domain["Domain Engines (src/lib/)"]
    Leave["leave-engine.ts"]
    Perf["performance-engine.ts"]
    Succ["succession-engine.ts (7 Signals + 3 Modes)"]
    AI["ai-engine.ts (Multi-Turn + Confidentiality)"]
    RBAC["permissions.ts · scope.ts · suite.ts"]
    Guides["config-guides.ts (24 Mail + 5 Pay Guides)"]
  end

  subgraph Persistence["Persistence & Integrations"]
    Store["store.ts (Serialized Write Queue)"]
    PG["pg-store.ts · db.ts (PostgreSQL Pool)"]
    MailStore["mail-store.ts · mailer.ts (Pooled TLS 1.2+) · imap-client.ts"]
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

## 5. Domain Engines & Core Modules (`src/lib/`)

| Module | Responsibility |
| --- | --- |
| `leave-engine.ts` | Business-day calculation (weekend/holiday exclusion), monthly/annual/none accrual, carry-over caps, full policy validation (notice, max days, probation, minimum service, reliever, attachment, overlap, balance, blackout min-staff), dynamic workflow step resolution along org tree, and ranked coverage suggestions. |
| `performance-engine.ts` | Directional KPI achievement (`HIGHER_IS_BETTER`, `LOWER_IS_BETTER`, `EXACT_TARGET`), 125% stretch cap, RAG thresholds (`≥95%` green, `≥75%` amber, `<75%` red), weighted 5-point scoring, grade mapping, 6-state appraisal pipeline, and protected-leave clock-pause notes. |
| `succession-engine.ts` | Risk index (`impact × vacancy`), bench strength (`ready_now=1.0`, `ready_1_2=0.6`, `ready_3_5=0.3`), SPOF detection (`impact ≥ 4` and no confirmed `ready_now`), competency-gap readiness (`assessSuccessor`), **7-factor real-activity candidate evaluator** (including **Task Execution & Delivery** completion/on-time/high-impact metrics plus zero-activity anti-inflation cap), criteria filter (`filterCandidatesByCriteria`), and cryptographic **Random Selector Engine** (`fair_random` 1/N tie-breaker, `ai_weighted`, `top_consensus`). |
| `ai-engine.ts` | Real-time scoped dashboard insights (`computeDashboardInsights`), deduplicated AutoPilot draft scanner (`generateAutopilotDrafts`), and **ChatGPT-style multi-turn conversational Q&A** (`answerAssistantQuery` with `AiChatTurn` history and strict per-dashboard confidentiality guards blocking credentials, cross-tenant lookups, and platform-to-employee queries). |
| `org-sync.ts` | Maintains referential alignment across units, heads, supervisors, separated employees, blocked accounts, seat counts, auto-linking of personal accounts, and immediate synchronization of imported staff across Messages, leave balances, and superior dashboards. |
| `sheets.ts` & `export.ts` | Smart dynamic 14-field workforce import parser (CSV, `.xlsx`, Word tables) with auto-generated staff IDs/emails and role/unit matching; UTF-8 BOM CSV, native Office Open XML (`.xlsx`), and JSON exporters. |
| `net-guard.ts` & `rate-limit.ts` | DNS-resolved SSRF network guard blocking loopback/RFC1918/link-local/cloud-metadata hosts and non-HTTPS API URLs; sliding-window per-IP rate limiter for sensitive auth, contact, mail, and billing endpoints. |
| `config-guides.ts` | Structured step-by-step setup guides, DNS tips, and troubleshooting for **24 email providers** (18 own-domain + 6 free) and all **5 payment gateways**. |
| `mailer.ts` & `imap-client.ts` | Scoped TLS 1.2+ SMTP sender, **pooled batch mail sender** (`sendBatchMailForScope` reusing up to 5 concurrent authenticated TLS connections, max 250/batch), and custom TLS 1.2+ IMAP reply sync client. |

---

## 6. Persistence & State Synchronization

`src/lib/store.ts` coordinates all workspace mutations through an in-process async queue (`updateStore`) that:
1. Loads the current `Snapshot` from PostgreSQL (`pg-store.ts`) if `DATABASE_URL` or `PGDATABASE`+`PGUSER` is set, otherwise from `data/aegis.json`.
2. Applies the mutation callback in memory (including `assigned_tasks` sync).
3. Refreshes unique descriptive user portal codes (`withPortalCodes`) and repairs cross-entity links (`syncOrgRelationships`).
4. Persists atomically via a PostgreSQL transaction (`writeSnapshotToPg`) or writes the JSON snapshot.

Dedicated high-isolation subsystems use direct normalized PostgreSQL tables rather than the workspace snapshot:
- **Email configs & logs**: `mail_configs`, `mail_messages` (`src/lib/mail-store.ts`, `src/lib/mail-messages.ts`)
- **Password resets**: `password_resets` (`src/lib/password-reset-store.ts`)
- **Billing, plans & transactions**: `payment_configs`, `subscription_plans`, `payment_transactions` (`src/lib/payment-store.ts`)

See [docs/DATABASE_AND_DEPLOYMENT.md](docs/DATABASE_AND_DEPLOYMENT.md) for the full table and migration reference.

---

## 7. Security, CIA Hardening, Authentication & RBAC

### Authentication, Sessions & Portal Isolation
- **Session Cookie**: `aegis_session` — `httpOnly`, `sameSite: "lax"`, `secure` in production, signed with HMAC-SHA256 using `AEGIS_SESSION_SECRET`, verified via constant-time `timingSafeEqual`, and carrying a sliding `lastActive` timestamp.
- **Idle Session Auto-Logout (`IdleSessionGuard` + `/api/auth/keepalive`)**: Monitors real interaction across browser tabs (`localStorage` sync), enforces configurable `idleTimeoutMinutes` (`1–240` min, default `15` min), shows a countdown warning modal requiring explicit **Stay Signed In** confirmation, and clears the session automatically to the user's originating login portal (`?timeout=1`).
- **Strict Unique Portal Link Isolation (`validatePortalLoginBinding()` in `src/lib/portal.ts`)**: Personal `/portal/[user-code]` links authenticate *only* their owning account; organisation `/portal/[org-slug]` links authenticate *only* members of that exact organisation, rejecting cross-user, cross-company, and platform-staff attempts.
- **Middleware (`src/middleware.ts`)**: Intercepts `/app` and `/app/*`. Unauthenticated requests redirect to `/admin` (for `/app/platform*`) or `/login` with a `?next=` parameter, honoring `x-forwarded-host` and `x-forwarded-proto` behind reverse proxies.
- **Passwords & 2FA**: Salted `scrypt` hashes (`src/lib/password.ts`) with constant-time comparison and configurable lockout (default 5 attempts / 15-minute lockout). Opt-in RFC 6238 6-digit TOTP (`src/lib/totp.ts`) with 6 backup codes and a pure TypeScript ISO/IEC 18004 QR generator (`src/lib/qr.ts`).
- **Testing Account Auto-Expiry**: Platform-created institution testing accounts enforce `expiresAt` checks across login, keepalive, API routes, and portals—automatically blocking access once due.

### CIA Security Hardening Controls
- **Confidentiality**: Strict per-dashboard AI confidentiality guards; AES-256-GCM secret sealing (`enc:v1:...`); secret redaction on all public APIs; `Cache-Control: no-store, private, max-age=0` on `/app/*` and sensitive APIs; `poweredByHeader: false`; TLS 1.2+ (`minVersion: "TLSv1.2"`, `rejectUnauthorized: true`) on all outbound SMTP and IMAP sockets.
- **Integrity**: SHA-256 hash-chained audit logs (`GENESIS → prevHash`); SSRF network guard (`src/lib/net-guard.ts`) validating both syntax and resolved DNS IPs (blocking loopback, RFC1918, CGNAT, link-local/cloud metadata `169.254.169.254`, IPv6 ULA, and HTTP downgrades); signed payment webhooks; strict HTTP headers (`HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `X-DNS-Prefetch-Control: off`); SVG logo upload rejection.
- **Availability**: Sliding-window per-IP rate limiter (`src/lib/rate-limit.ts`) protecting `/api/auth/forgot-password`, `/api/public/contact`, `/api/mail/actions`, and `/api/payments/config`; pooled SMTP delivery (`max 5` concurrent connections); and confidentiality-safe `GET /api/health` readiness endpoint.

### Role-Based Access Control & Data Scoping

#### Workspace Roles (`src/lib/permissions.ts` & `src/lib/scope.ts`)
| Role | Data Visibility Scope | Key Capabilities |
| --- | --- | --- |
| `employee` | Self only | Request leave, complete assigned tasks, view own KPIs, self-appraisal, edit self-profile, scoped messaging |
| `supervisor` | Direct/indirect reports + managed unit tree | Assign tasks, approve leave, view/remove team, review appraisals, edit team succession, invites |
| `branch_manager` | Headed units + branch subtree | Supervisor rights + bulk import, KPI edits, org structure management |
| `regional_director` | Headed units + region subtree | Branch manager rights scoped to region |
| `hr` | Whole institution | Full HR operations, tasks, leave admin, workflows, AutoPilot inbox, calibration, audit |
| `auditor` | Whole institution (**read-only**) | View people, tasks, KPIs, succession, insights, audit trail, governance; zero write rights |
| `institution_admin` | Whole institution | All workspace permissions including Brand Studio & final appraisal sign-off |
| `super_admin` | **Zero tenant employee records** | Platform Control Plane (`tenant.manage`, `audit.view`) with strict redaction |

Workspace users also carry **12 Organisational Hats** (`org_admin`, `hr_director`, `hr_manager`, `hr_officer`, `department_head`, `line_manager`, `assessment_officer`, `training_coordinator`, `succession_committee`, `executive`, `employee`, `auditor`) to govern configurable plan-approval ownership (`executive` vs `committee`).

#### Platform Control-Plane Roles (`src/lib/suite.ts`)
4 platform roles (`super_admin`, `support`, `subscription_admin`, `platform_auditor`) backed by 11 granular `platform.*` permissions with per-user override support.

### Audit Integrity & Consent-Gated Support
- **Hash-Chained Audit Log**: Every `appendAudit()` computes `SHA-256(prevHash + JSON.stringify(body))` starting from `"GENESIS"`. The Audit screen replays and verifies the full chain.
- **Consent-Gated Impersonation & Safe Exit**: Support officers must request access on a ticket; once granted, a time-boxed impersonation context is embedded in the session and audited. Expired or revoked sessions exit cleanly via `GET /api/auth/end-impersonation`, restoring the Platform Admin session without mutating cookies in React Server Components.

---

## 8. Internationalization & Workspace UX

- **10 Full Locales** (`src/lib/i18n.ts`, `src/lib/i18n-locales.ts`, `src/lib/i18n-phrases.ts`):

| Code | Language | Code | Language |
| --- | --- | --- | --- |
| `en` | English | `ar` | Arabic |
| `fr` | French | `sw` | Swahili |
| `es` | Spanish | `ha` | Hausa |
| `pt` | Portuguese | `yo` | Yoruba |
| `de` | German | `zh` | Chinese |

- **URL-Persisted Sub-Tabs (`LineTabs`)**: Active sub-tabs across workspace and platform modules synchronize with URL query parameters (`?tab=...` / `?step=...`) so page refreshes and deep links preserve exact user context.
