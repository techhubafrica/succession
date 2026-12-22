# Aegis REST API Reference

All **29 REST endpoints** live under `src/app/api/` and are marked `export const dynamic = "force-dynamic"` with `Cache-Control: no-store, max-age=0` on sensitive responses.

> **Authentication & Rate Limiting:** Protected routes validate the HMAC-signed `aegis_session` cookie via `getSession()`, verify the user is not blocked, separated, or expired (`isAccountExpired()`), and enforce role/permission checks via `can()` or `hasPlatformPermission()`. Sensitive endpoints are protected by sliding-window per-IP rate limiting (`src/lib/rate-limit.ts`) and SSRF host validation (`src/lib/net-guard.ts`). Standard workspace UI mutations also run through Next.js Server Actions in `src/lib/actions.ts` and `src/lib/suite-actions.ts`.

---

## 1. Authentication & Session Lifecycle (`/api/auth/*`)

| Method | Endpoint | Auth / Rate Limit | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Registers a new institution workspace or personal account. Returns `{ ok, requiresSubscription }` when a paid plan requires checkout at `/subscribe`. |
| `POST` | `/api/auth/keepalive` | Session | Refreshes the sliding `lastActive` timestamp inside the signed `aegis_session` cookie while the user is actively interacting; revokes expired, blocked, separated, or idle-timed-out sessions (`401`). |
| `GET` | `/api/auth/end-impersonation` | Session | Safely exits an expired or revoked assisted support impersonation session from a Route Handler, restoring the Platform Admin session and redirecting back to the support ticket (or `/admin`). |
| `POST` | `/api/auth/logout` | Session | Clears the `aegis_session` cookie (accepts optional `{ reason: "timeout" \| "manual" }`) and returns `{ ok: true, redirectTo }` targeting the user's originating portal. |
| `GET` | `/api/auth/logout` | Session | Clears the session cookie and redirects to the originating login/portal URL. |
| `POST` | `/api/auth/forgot-password` | Public · `8 req / 15 min` | Accepts `{ email, origin?, returnTo? }`. Generates a hashed single-use reset token in `password_resets` and emails a reset link via configured SMTP. |
| `GET` | `/api/auth/reset-password` | Public | Validates a reset token passed via query parameter (`?token=...`) without consuming it. |
| `POST` | `/api/auth/reset-password` | Public | Consumes a valid reset token and updates the user's `scrypt` password hash. |

---

## 2. System Health & Public Discovery (`/api/health`, `/api/public/*`)

| Method | Endpoint | Auth / Rate Limit | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Confidentiality-safe availability & readiness probe returning `{ ok, status, storage: { engine, connected, latencyMs }, timestamp }` (`200` operational / `503` degraded). Never exposes credentials, hostnames, or user data. |
| `GET` | `/api/public/site-info` | Public | Returns public platform contact info, social links, maintenance status, and feature flags. |
| `GET` | `/api/public/orgs` | Public | Case-insensitive organisation lookup for personal-account registration and onboarding autocomplete (`?q=...`). |
| `POST` | `/api/public/contact` | Public · `10 req / 15 min` | Captures demo booking (`mode: "demo"`) or contact form (`mode: "contact"`) leads, writes them to `leads` / public visitor tickets, and notifies platform email when configured. |
| `POST` | `/api/public/ask-aegis` | Public | Handles visitor escalation from the ChatGPT-style public Ask Aegis assistant, creating a public visitor support ticket (`organization_id = NULL`) and notifying Platform Admin email. |

---

## 3. Workspace Operations (`/api/workspace/*`, `/api/people/*`, `/api/succession/*`, `/api/notices`)

| Method | Endpoint | Auth & Permission | Description |
| --- | --- | --- | --- |
| `POST` | `/api/workspace/join-org` | Workspace Session (non-`super_admin`) | Joins an authenticated personal account to an existing organisation (`{ orgId, jobTitle, role }`), creates/links their employee profile, and refreshes their session & portal code. |
| `POST` | `/api/people/import` | Workspace Session (`people.import`) | Accepts `{ rows: [...], invite?: boolean }` parsed from CSV, Excel, or Word tables across 14 smart-mapped fields. Imports staff, syncs org relationships, auto-wires supervisors & leave balances, auto-links personal accounts, syncs Messages & superior dashboards immediately, and optionally prepares invitations. |
| `POST` | `/api/succession/actions` | Workspace Session (`succession.edit`, non-`auditor`) | Executes succession mutations: designating critical roles (with tailored default competency requirements), updating competency ratings, approving assessments, and recording Random Selector (`fair_random`, `ai_weighted`, `top_consensus`) nominations. |
| `POST` | `/api/notices` | Session | Manages notifications (`action: "markRead"` with `noticeId`, or `action: "markAllRead"`). Returns the updated (platform-redacted if `super_admin`) snapshot. |

---

## 4. Email, SMTP & IMAP (`/api/mail/*`)

All email endpoints accept a `scope` parameter (`"platform"` or `"institution"`). Platform endpoints require Platform Admin permissions; Institution endpoints require Institution Admin/HR permissions and are strictly isolated per organisation. All outbound SMTP/IMAP hosts are validated by `assertSafeExternalHost()` (SSRF guard) and enforce TLS 1.2+.

| Method | Endpoint | Query / Body / Limit | Description |
| --- | --- | --- | --- |
| `GET` | `/api/mail/config` | `?scope=platform\|institution` | Returns `PublicMailConfig` (readiness status, provider preset, IMAP readiness). Passwords are **never** returned—only boolean `hasPassword` / `hasImapPassword` flags. |
| `GET` | `/api/mail/messages` | `?scope=...&direction=all\|sent\|received&search=...` | Lists stored sent and IMAP-synced received emails along with unread counts. |
| `POST` | `/api/mail/actions` | `{ scope, action, payload }` · `20 req / min` | Dispatches mail actions: `saveIdentity`, `connectSmtp`, `quickGmail`, `disconnectSmtp`, `sendTest`, `compose`, `syncInbox`, `markRead`, `deleteMessage`, and `checkDns`. |

---

## 5. Payments, Plans & Webhooks (`/api/payments/*`)

### Public & Checkout Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/payments/public` | Public | Returns `PublicBillingSummary`: dynamic subscription plans, FX conversion settings (`GHS`, `USD`, `EUR`, `GBP`), and readiness/public keys for all 5 gateways. Secret keys are strictly stripped. |
| `POST` | `/api/payments/initialize` | Session / Checkout | Initializes a checkout session with `provider` (`rushpay`, `paystack`, `stripe`, `paypal`, `flutterwave`), `planId`, and `billingCycle` (`monthly` \| `annual`). Applies FX conversion as needed, validates outbound HTTPS gateway URLs against SSRF, records a `pending` row in `payment_transactions`, and returns `{ checkoutUrl, reference }`. |
| `GET` | `/api/payments/verify` | Public / Callback | Accepts `?ref=`, `?reference=`, or `?trxref=`. Verifies transaction status with the originating gateway via `verifyAndFulfillPayment()`, marks the transaction `completed`, upgrades the organisation's plan/seats/renewal date, and appends an audit entry. |
| `POST` | `/api/payments/activate-plan` | Workspace Session | Activates a zero-cost/trial plan (or applies plan selection when eligible) and updates the tenant's active plan and entitlements. |

### Platform Billing Configuration

| Method | Endpoint | Auth & Limit | Description |
| --- | --- | --- | --- |
| `GET` | `/api/payments/config` | Platform (`platform.subscriptions`) | Returns full `PublicPaymentConfig` (secrets redacted) and recent `payment_transactions`. |
| `POST` | `/api/payments/config` | Platform (`platform.subscriptions`) · `20 req / min` | Saves gateway credentials (encrypted at rest, SSRF-validated HTTPS API URLs), toggles providers, updates dynamic plan cards & per-plan entitlements, updates FX rates, or runs live gateway connection tests. |

### Gateway Webhook Receivers

All webhook endpoints verify provider signatures before fulfilling payments:

| Method | Endpoint | Verification Header / Mechanism |
| --- | --- | --- |
| `POST` | `/api/payments/webhook/rushpay` | `x-rushpay-signature` verified via `verifyRushPayWebhookSignature()` |
| `POST` | `/api/payments/webhook/paystack` | `x-paystack-signature` (HMAC-SHA512) verified via `verifyPaystackWebhookSignature()` |
| `POST` | `/api/payments/webhook/stripe` | `stripe-signature` (timestamped HMAC-SHA256) verified via `verifyStripeWebhookSignature()` |
| `POST` | `/api/payments/webhook/flutterwave` | `verif-hash` verified via `verifyFlutterwaveWebhookHash()` |
| `POST` | `/api/payments/webhook/paypal` | PayPal webhook event verification & order capture fulfillment |

---

## 6. Platform Accounts Management (`/api/platform/accounts`)

Requires a Platform Admin session with `platform.orgs.view`, `platform.staff.manage`, or `platform.support.assist` (writes require `super_admin` or `platform.orgs.manage` / `platform.staff.manage`).

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/platform/accounts` | Returns all workspace, platform, and institution testing accounts with live status (`active`, `suspended`, `locked`, `expired`), MFA state, portal code, recent sessions, and test expiry dates. |
| `POST` | `/api/platform/accounts` | Manages accounts: create institution testing accounts with automatic expiry due dates, extend or clear expiry dates, suspend/reactivate accounts, unlock failed-login lockouts, reset passwords, delete accounts, or email credentials/portal links via platform SMTP. |
