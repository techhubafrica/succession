# Aegis — Institutional Succession, Performance & Leave OS

> **One platform. Every institution. Zero succession gaps.**
> Aegis is a multi-tenant institutional operating system for **succession planning, performance management, leave governance, task execution, and workforce continuity**. It dynamically adapts its theme, terminology, career ladders, credentials, and approval chains to any sector—while keeping a human in the loop on every AI-drafted recommendation.

---

## Key Capabilities

- **Industry-Pack Architecture** — 11 flagship industry packs covering 57 sectors (plus a customizable generic path). Every screen reads data-driven tokens, labels, pillars, and workflows rather than hardcoding sector branches.
- **Succession Planning, Real Activity Scoring & Board Random Selector** — Critical role registry, competency-gap readiness classification (`ready_now`, `ready_1_2`, `ready_3_5`), connected 9-tab succession workflow, 9-box talent grid, emergency cover, transfer checklists, and a cryptographic Random Selector Engine with 3 modes (**Fair 1/N Board Tie-Breaker**, **AI-Weighted Random Draw**, and **Top Consensus**), criteria filters, manual finalist shortlists, and real task/KPI activity scoring with anti-inflation guards.
- **Superior Task Assignment & Activity Loop (`/app/tasks`)** — Superiors assign operational, leadership, project, compliance, client, or development tasks with priorities and due dates; staff track progress and log completion notes; on-time delivery feeds automatically into succession candidate evaluations.
- **Leave Governance Engine** — Monthly/annual leave accruals, weekend and holiday exclusions, probation locks, notice rules, blackout staffing thresholds, handover prompts, delegations, and configurable multi-step approval workflows.
- **Performance, KPIs & OKRs** — Cascaded objectives, directional KPI scoring (`HIGHER_IS_BETTER`, `LOWER_IS_BETTER`, `EXACT_TARGET`), 6-stage appraisal chains (`self → supervisor → reviewer → hr → executive → finalized`), protected-leave clock pausing, 360° feedback, and calibration.
- **ChatGPT-Style Ask Aegis AI & Human-Gated AutoPilot** — Redesigned multi-turn conversational AI assistant across workspace, control plane, and public site with strict per-dashboard confidentiality guards (zero cross-tenant leakage or credential disclosure), paired with an AutoPilot Inbox that drafts coverage, successor, coaching, and compliance actions for explicit human approval.
- **PostgreSQL Persistence + Zero-Config Fallback** — Full relational PostgreSQL 16+ schema across **13 idempotent migrations** (46+ tables and 6 reporting views), with automatic local JSON fallback (`data/aegis.json`) and a confidentiality-safe `/api/health` readiness probe.
- **Multi-Gateway Billing & Enforced Entitlements** — Dynamic subscription plans with 11 module entitlement keys, FX conversion (`GHS`, `USD`, `EUR`, `GBP`), and 5 integrated payment gateways (**RushPay, Paystack, Stripe, PayPal, Flutterwave**) with webhook signature verification and built-in step-by-step setup guides.
- **Isolated Platform & Institution Email (24 Guided Providers)** — Strictly isolated SMTP/IMAP configurations with AES-256-GCM encrypted credentials, TLS 1.2+ enforcement, 24 guided provider setups (18 own-domain/company + 6 free personal providers) with one-click auto-fill, high-throughput pooled SMTP batch invites (5 concurrent TLS connections), IMAP reply sync, and DNS (SPF/DMARC/MX) verification.
- **CIA-Hardened Enterprise Security & Auditability** — Strict unique portal link isolation, cross-tab idle session auto-logout (`/api/auth/keepalive`), SSRF network guard (`src/lib/net-guard.ts`), sliding-window IP rate limiting, HTTP security headers (HSTS, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy`), RBAC (8 workspace roles, 12 organisational hats, 4 platform roles with 11 granular permissions), opt-in RFC 6238 TOTP 2FA with built-in QR generation, SHA-256 hash-chained audit logs, consent-gated support access, and 10 full UI locales.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js 15.5 (App Router, Turbopack, Server Actions) · React 19 · TypeScript 5 |
| **Styling & Motion** | Tailwind CSS v4 · CSS custom property theme tokens · Framer Motion · Lenis · Lucide Icons |
| **Database** | PostgreSQL 16+ via `pg` connection pool (`src/lib/db.ts`, `src/lib/pg-store.ts`) + JSON fallback |
| **Security & Auth** | Zod v4 · `scrypt` password hashing · HMAC-SHA256 `httpOnly` session cookies · Idle auto-logout · TOTP MFA · SSRF guard · Rate limiter · Strict security headers |
| **Email** | Nodemailer (pooled TLS 1.2+ SMTP) · Custom TLS 1.2+ IMAP client (`src/lib/imap-client.ts`) · AES-256-GCM secret sealing · 24 provider setup guides |
| **Payments** | RushPay · Paystack · Stripe · PayPal · Flutterwave · Built-in gateway setup guides |
| **Testing** | Node.js native test runner via `tsx --test` (`tests/engines.test.ts` — **46 passing test suites**) |

---

## System Overview

```mermaid
flowchart TB
  subgraph Client["Browser / UI Layer (10 Locales · Pack-Driven Theme · Idle Session Guard)"]
    Pub["Public Site & Live Morph<br/>/ · /features · /pricing · /industries/[slug]"]
    Auth["Auth & Isolated Portals<br/>/login · /register · /portal/[code] · /join/[token]"]
    WS["Institution Workspace<br/>/app/* (27+ Modules: Succession, Tasks, Leave, KPIs, AI)"]
    CP["Platform Control Plane<br/>/app/platform/* (Orgs, Billing, Accounts, Support)"]
  end

  subgraph Server["Next.js 15 Server (Middleware · Security Headers · Server Actions · 29 REST APIs)"]
    MW["Session & Security Boundary<br/>HMAC Cookie · Portal Isolation · Rate Limit · SSRF Guard"]
    API["29 REST API Routes<br/>/api/auth · /api/health · /api/payments · /api/mail · /api/platform"]
    Eng["Domain Engines<br/>Leave · Performance · Succession & Tasks · AI · Scope · RBAC"]
  end

  subgraph Infra["Data & External Services"]
    PG["PostgreSQL 16+<br/>13 Migrations · 46+ Tables · 6 Views"]
    JSON["Local JSON Fallback<br/>data/aegis.json"]
    Mail["SMTP / IMAP Mailboxes (TLS 1.2+)<br/>24 Guided Providers · Pooled Batch Mail"]
    Pay["5 Payment Gateways<br/>RushPay · Paystack · Stripe · PayPal · Flutterwave"]
  end

  Client --> MW --> Server
  Server --> Eng
  Eng --> PG
  Eng -. "When DATABASE_URL unset" .-> JSON
  API --> Mail
  API --> Pay
```

---

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Run Locally (Zero-Config JSON Mode)

Without a `.env.local` database configuration, Aegis runs immediately using a local JSON store (`data/aegis.json`):

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 3. Run with PostgreSQL (Recommended for Staging & Production)

1. Copy the environment template and configure strong secrets:

```bash
cp .env.example .env.local
```

2. Provision the least-privilege PostgreSQL role and database (or point `DATABASE_URL` at an existing Postgres instance such as Neon, Supabase, or self-hosted PostgreSQL 16+):

```bash
bash scripts/bootstrap-pg.sh
```

3. Run all 13 idempotent SQL migrations and seed/import initial data:

```bash
npm run db:migrate
```

4. Verify database connectivity, schema integrity, and transactional round-trip writes:

```bash
npm run db:verify
```

5. Start the application and optionally check `/api/health`:

```bash
npm run dev
```

---

## Environment Variables

Configure these in `.env.local` (never commit `.env.local` to version control):

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Optional* | — | Full PostgreSQL connection string (`postgresql://user:pass@host:port/db`). Enables PostgreSQL mode. |
| `PGHOST` | Optional* | `127.0.0.1` | PostgreSQL host (used when `DATABASE_URL` is omitted). |
| `PGPORT` | Optional* | `5435` | PostgreSQL port. |
| `PGDATABASE` | Optional* | `aegis` | PostgreSQL database name. |
| `PGUSER` | Optional* | `aegis_app` | Least-privilege PostgreSQL user. |
| `PGPASSWORD` | Optional* | — | PostgreSQL password. |
| `PG_POOL_MAX` | Optional | `10` (`5` on Vercel) | Maximum connection pool size. |
| `PG_IDLE_TIMEOUT_MS` | Optional | `30000` | Idle client timeout in milliseconds. |
| `PG_CONNECT_TIMEOUT_MS` | Optional | `10000` | Connection timeout in milliseconds. |
| `PG_SSL` | Optional | Auto-detected | Set `true` or `false` to override SSL auto-detection (auto-enabled for Vercel, Neon, Supabase, Railway, Render). |
| `AEGIS_SESSION_SECRET` | **Production** | Dev fallback | 64-character hex secret for signing `aegis_session` cookies and sealing secrets (`openssl rand -hex 32`). |

*\*If neither `DATABASE_URL` nor `PGDATABASE`/`PGUSER` is set, Aegis automatically runs in local JSON fallback mode.*

---

## Sample Workspace Accounts (Demo Seed)

When loaded with the **Meridian Bank** sample seed (`createSeed()`), the following demo accounts are available (password for all Meridian Bank demo accounts: `Admin123!`):

| Username | Role | Scope |
| --- | --- | --- |
| `admin` | Institution Admin (`Selorm Adepa`) | Full institution workspace, Brand Studio, tasks, final appraisal sign-off |
| `executive` | Board Executive | Succession committee & executive reviews |
| `hr.officer` | HR (`Akosua Mensah`) | Full workforce, leave admin, workflows, tasks, AutoPilot inbox, calibration, audit |
| `branch.manager` | Branch Manager (`Kwame Boateng`) | Airport City branch tree, tasks, KPI edits, org management, invites |
| `supervisor` | Supervisor (`Efua Sarpong`) | Retail Banking team, task assignments, leave approval, team succession |
| `employee` | Employee (`Abena Owusu`) | Self-service leave, assigned tasks, personal KPIs, appraisals, readiness goals, self-profile |
| `auditor` | Auditor (`Internal Audit`) | Read-only institution view, audit chain verification, governance controls |

> **Clean Workspace Reset:** Run `npx tsx scripts/clear-mock-data.ts` to wipe sample data and reset the workspace to a clean state ready for real onboarding.

---

## NPM Scripts & Checks

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Next.js development server with Turbopack |
| `npm run build` | Production build with Turbopack |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint checks |
| `npm test` | Run all **46** unit & integration engine/security/AI tests (`tests/engines.test.ts`) |
| `npm run db:migrate` | Apply SQL migrations (`001`–`013`) and initialize PostgreSQL state |
| `npm run db:verify` | Verify PostgreSQL health, table counts, and write/read round-trips |

---

## Documentation Index

| Document | Contents |
| --- | --- |
| **[ARCHITECTURE.md](ARCHITECTURE.md)** | Technical architecture, module layout, industry-pack design, CIA security & RBAC model, and i18n |
| **[FEATURES.md](FEATURES.md)** | Complete product & module guide across workspace, tasks, succession, AI, marketing site, and platform control plane |
| **[docs/API_REFERENCE.md](docs/API_REFERENCE.md)** | All 29 REST API endpoints, request/response contracts, auth guards, rate limits, and webhook handlers |
| **[docs/DATABASE_AND_DEPLOYMENT.md](docs/DATABASE_AND_DEPLOYMENT.md)** | PostgreSQL schema, migrations (`001`–`013`), views, health probes, operational scripts, and deployment guide |
| **[docs/BILLING_AND_EMAIL.md](docs/BILLING_AND_EMAIL.md)** | Subscription plans, entitlements, FX rates, 5 payment gateways, 24 email setup guides, pooled batch mail, and isolated SMTP/IMAP |
