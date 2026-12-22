# Database Schema, Migrations & Deployment Guide

Aegis uses **PostgreSQL 16+** as its primary relational store via the `pg` connection pool (`src/lib/db.ts`), while retaining an automatic local JSON fallback (`data/aegis.json`) when no database environment variables are present.

---

## 1. Migration Timeline (`db/migrations/`)

All **13 migrations** are **non-destructive and idempotent** (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, guarded `ALTER TABLE`) and are tracked in `schema_migrations`.

| Migration | Purpose | Key Objects Created / Altered |
| --- | --- | --- |
| `001_initial_schema.sql` | Core multi-tenant relational schema (`organization_id` isolation & FKs) | 45+ core tables covering organisations, units, people, users, leave, performance, succession, talent, AI, notices, messaging, invites, leads, tickets, sessions, audit, and platform config |
| `002_indexes_and_views.sql` | Operational indexes, deferrable unit FKs, and pgAdmin reporting views | Unique user portal codes, deferrable FKs on `people.unit_id` & `critical_roles.unit_id`, and 6 SQL views (`v_*`) |
| `003_support_messages.sql` | Support ticket messaging threads | Adds message/metadata columns to `support_tickets` |
| `004_org_lookup_and_indexes.sql` | Onboarding & notification performance | Case-insensitive org name index, org status index, recent hires index, unread notices index |
| `005_platform_admin_features.sql` | Control-plane governance & announcements | `platform_announcements` table; consent-gated support access columns on `support_tickets`; extended security/feature columns on `platform_config` |
| `006_email_smtp_config.sql` | Isolated platform & institution SMTP configs | `mail_configs` table (encrypted credentials per `scope_key`) |
| `007_mail_messages_and_imap.sql` | Sent/received email log & IMAP sync | IMAP columns on `mail_configs`; `mail_messages` table with scope/direction/message-id indexes |
| `008_password_resets.sql` | Self-service password recovery | `password_resets` table storing hashed single-use expiring tokens |
| `009_payments_and_plans.sql` | Billing configuration & transaction ledger | `payment_configs` and `payment_transactions` tables (RushPay + Paystack) |
| `010_dynamic_plans_and_entitlements.sql` | Custom subscription plans & module gates | `subscription_plans` table; relaxes `organizations.plan` constraint for custom plan IDs |
| `011_international_gateways_and_fx.sql` | Global payments & multi-currency FX | Adds `extra_gateways` (Stripe, PayPal, Flutterwave) & `fx_settings` to `payment_configs`; expands `payment_transactions.provider` constraint |
| `012_public_visitor_tickets.sql` | Public visitor Ask Aegis / Contact / Book tickets | Drops `NOT NULL` on `support_tickets.organization_id` so unauthenticated visitor inquiries persist cleanly without violating organisation FKs |
| `013_assigned_tasks.sql` | Superior task assignment & completion loop | Creates `assigned_tasks` table (`category`, `priority`, `status`, `due_date`, `started_at`, `completed_at`, `completion_note`, `on_time`) with org/assignee, org/status, and org/assigner indexes |

---

## 2. Relational Table Groups

| Domain | Tables |
| --- | --- |
| **Tenancy & Structure** | `organizations`, `org_units`, `people`, `users`, `invites`, `leads`, `password_resets` |
| **Leave Governance** | `leave_types`, `holidays`, `blackouts`, `leave_balances`, `leave_requests`, `delegations` |
| **Performance, Tasks & OKRs** | `objectives`, `goals`, `kpis`, `appraisals`, `checkins`, `assessments`, `pips`, `feedback_360`, `assigned_tasks` |
| **Succession & Talent** | `job_families`, `job_grades`, `competencies`, `critical_roles`, `competency_ratings`, `development_plans`, `appointments`, `nine_box`, `transfer_tasks`, `promotions`, `talent_pool`, `succession_cycles`, `training_courses`, `career_paths`, `readiness_log` |
| **Culture, AI & Comms** | `kudos`, `surveys`, `wellbeing_notes`, `ai_items`, `notices`, `direct_messages`, `support_tickets` |
| **Control Plane & Audit** | `platform_config`, `platform_announcements`, `session_logs`, `audit_entries`, `schema_migrations` |
| **Email & Billing** | `mail_configs`, `mail_messages`, `payment_configs`, `subscription_plans`, `payment_transactions` |

### Built-In SQL Reporting Views (`002_indexes_and_views.sql`)
Designed for direct inspection in `psql` or pgAdmin 4:
- `v_organization_overview` — Organisations with seat quotas and structural summaries
- `v_user_portals` — User accounts with resolved unique portal sign-in codes
- `v_employee_directory` — Active employees joined with units and supervisors
- `v_succession_coverage` — Critical roles and bench readiness posture
- `v_leave_pipeline` — Leave requests with approval progress
- `v_direct_messages` — Direct messaging ledger across organisations

---

## 3. Database Operational Scripts (`scripts/`)

### Initial Local Provisioning
```bash
# 1. Configure .env.local from .env.example
cp .env.example .env.local

# 2. Create least-privilege role (NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT) & database
bash scripts/bootstrap-pg.sh

# 3. Apply all 13 migrations (imports data/aegis.json if DB is empty, otherwise preserves data)
npm run db:migrate

# 4. Run live connectivity + non-destructive write/read round-trip check
npm run db:verify
```

### Resetting to a Clean Production Workspace
To remove all Meridian Bank demo records and audit logs from both `data/aegis.json` and PostgreSQL:

```bash
npx tsx scripts/clear-mock-data.ts
```

---

## 4. Connection Pooling, SSL & Health Probe (`src/lib/db.ts`, `/api/health`)

- **Pool Sizing**: Defaults to `PG_POOL_MAX=10` (`5` automatically when `process.env.VERCEL` is detected) with `30s` idle timeout and `10s` connect timeout.
- **SSL Auto-Detection**: Automatically enables TLS (`{ rejectUnauthorized: false }`) when `PG_SSL=true`, when running on Vercel, or when `DATABASE_URL` matches hosted Postgres providers (`neon.tech`, `supabase.co`, `supabase.com`, `vercel-storage.com`, `railway.app`, `render.com`, or `sslmode=require|verify|prefer`). Set `PG_SSL=false` explicitly for local non-TLS clusters.
- **Readiness Endpoint (`GET /api/health`)**: Returns HTTP `200` (`operational`) or `503` (`degraded`) with storage engine (`postgresql` or `json-fallback`), connection state, and latency in ms—strictly redacting credentials, hostnames, and tenant data for safe load-balancer and uptime checks.
- **Server-Only Guard**: `src/lib/db.ts`, `src/lib/net-guard.ts`, and `src/lib/rate-limit.ts` throw immediately if accidentally imported in browser/client code.

---

## 5. Deployment & Hardening Configuration (`next.config.ts`)

- **Output File Tracing**: Bundles `./db/migrations/**/*` and `./data/aegis.json` into standalone/serverless outputs so migrations can run automatically at boot.
- **Hardened HTTP Response Headers**: Disables `X-Powered-By` (`poweredByHeader: false`) and applies `Strict-Transport-Security` (1-year + `includeSubDomains`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-DNS-Prefetch-Control: off`, and `Cache-Control: no-store, private, max-age=0` on `/app/*`.
- **Server Actions Body Limit & Origins**: Sets `serverActions.bodySizeLimit` to `6mb` for brand logos and bulk imports. Update `experimental.serverActions.allowedOrigins` whenever deploying to a new custom domain or reverse proxy host.
- **Reverse Proxy Headers**: `src/middleware.ts`, rate limiter (`cf-connecting-ip`, `x-forwarded-for`, `x-real-ip`), and password-reset URL builders inspect proxy headers so redirects and emailed links resolve to the public HTTPS domain.

### Pre-Deployment Checklist
1. Generate a unique 64-character `AEGIS_SESSION_SECRET` (`openssl rand -hex 32`).
2. Provision PostgreSQL 16+ and set `DATABASE_URL` (and `PG_SSL=true` for managed cloud Postgres).
3. Run `npm run db:migrate && npm run db:verify`.
4. Run `npm test && npm run build` to confirm all **46 automated tests** and the production bundle succeed.
5. Verify `GET /api/health` returns `200 operational`, sign into `/admin`, enable **Authenticator 2FA**, configure **Idle Session Timeout**, set up Platform SMTP via the 24-provider guide, and activate payment gateways under **Subscriptions**.
