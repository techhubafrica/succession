# Billing, Subscriptions & Isolated Email Operations Guide

This guide covers configuring Aegis's **Subscription Plans, Entitlements, Multi-Currency FX, Payment Gateways**, and **Isolated Platform & Institution Email (SMTP/IMAP)**.

---

## 1. Dynamic Subscription Plans & Enforced Entitlements

Platform administrators manage subscription tiers in **Platform Control Plane → Subscriptions** (`/app/platform/subscriptions`). Up to 12 custom plan cards can be created, edited, reordered, and synced live to `/pricing`, `/register`, and `/subscribe`.

### Default Plans (`src/lib/payment-types.ts`)
| Plan ID | Name | Default Price (GHS) | Seats | Target Audience |
| --- | --- | --- | --- | --- |
| `trial` | **Starter** | GH₵0 / mo | 25 | Quick start: core directory, leave, Brand Studio, analytics/exports |
| `growth` | **Growth** *(Featured)* | GH₵450 / mo · GH₵4,500 / yr | 150 | Multi-branch institutions: adds Performance/OKRs, Succession & AI Selector, Development/Career, Institution Email, Messaging |
| `enterprise` | **Enterprise** | GH₵1,250 / mo · GH₵12,500 / yr | 1,000 | Regulated groups: unlocks Aegis AI & AutoPilot Inbox, Governance/Audit, and all 11 entitlements |

### The 11 Enforced Entitlement Keys
Navigation items and workspace routes check `planAllowsEntitlement()` and `requiredEntitlementForPath()` against the tenant's active plan:

| Entitlement Key | Modules / Routes Controlled |
| --- | --- |
| `core_workspace` *(Always Included)* | `/app`, `/app/organisation`, `/app/org`, `/app/people`, `/app/notifications`, `/app/support`, `/app/settings`, `/app/admin` |
| `leave_management` | `/app/leave`, `/app/workflows` |
| `performance_okrs` | `/app/performance`, `/app/okr`, `/app/calibration`, `/app/talent` |
| `succession_ai` | `/app/succession`, `/app/positions`, `/app/competencies`, `/app/readiness` |
| `development_career` | `/app/development`, `/app/training`, `/app/career` |
| `ai_autopilot` | `/app/inbox` & Aegis AI Assistant panel |
| `brand_studio` | `/app/brand` |
| `messaging_invites` | `/app/messages`, `/app/invites` |
| `institution_email` | Custom Institution SMTP, Quick Gmail & IMAP inbox sync |
| `analytics_reports` | `/app/analytics`, `/app/reports` |
| `governance_audit` | `/app/governance`, `/app/security`, `/app/audit`, `/app/wellbeing` |

---

## 2. Multi-Currency FX Engine

Aegis supports public pricing display and checkout conversion across four primary display currencies (`GHS`, `USD`, `EUR`, `GBP`) plus regional settlement currencies (`NGN`, `KES`, `ZAR`), pivoted through USD:

- Configure `displayCurrency`, `usdToGhs`, `usdToEur`, `usdToGbp`, and `allowVisitorSwitch` under **Subscriptions → Currency & FX**.
- `convertCurrencyAmount()` and `convertPlanCardCurrency()` dynamically convert stored plan amounts when rendering `/pricing`, `/subscribe`, or initializing international gateway checkouts.

---

## 3. Payment Gateways (Local & International)

All 5 gateways can be enabled independently, tested live from the Platform Billing screen, and store secret keys encrypted at rest in `payment_configs`. Public API responses (`PublicPaymentConfig`) never expose secrets.

| Gateway | Scope | Modes | Required Credentials | Webhook Endpoint |
| --- | --- | --- | --- | --- |
| **RushPay** | Local (Ghana / Mobile Money & Cards) | `sandbox` / `live` | API Base URL, API Key, Webhook Secret | `/api/payments/webhook/rushpay` |
| **Paystack** | Local / Pan-African | `test` / `live` | Public Key, Secret Key, Webhook Secret | `/api/payments/webhook/paystack` |
| **Stripe** | International Cards | `test` / `live` | Publishable Key, Secret Key, Webhook Secret | `/api/payments/webhook/stripe` |
| **PayPal** | International Wallets & Cards | `sandbox` / `live` | Client ID, Client Secret | `/api/payments/webhook/paypal` |
| **Flutterwave** | African & International | `test` / `live` | Public Key, Secret Key, Webhook Hash | `/api/payments/webhook/flutterwave` |

### Checkout & Fulfillment Flow
1. User selects a plan and billing cycle on `/subscribe` and clicks checkout.
2. `POST /api/payments/initialize` creates a `pending` row in `payment_transactions` and redirects to the gateway's hosted checkout.
3. Upon redirect to `/billing/callback` (or asynchronous gateway webhook delivery), `verifyAndFulfillPayment()` verifies the transaction directly with the gateway, marks it `completed`, updates the organisation's `plan`, `seats`, and `renewsOn` date, and appends a hash-chained audit entry.

---

## 4. Isolated Platform & Institution Email (SMTP + IMAP)

Aegis enforces **strict email isolation** (`src/lib/mail-types.ts`, `src/lib/mail-store.ts`):
- **Platform Email (`scopeKey = "platform"`)**: Used exclusively for platform operations (password resets, platform support replies, test account invitations, visitor handoffs from Ask Aegis, and optional shared relay if explicitly enabled).
- **Institution Email (`scopeKey = "org:<id>"`)**: Used exclusively for that organisation's invitations, staff communications, and inbox sync. One institution's credentials or messages never leak into another institution or the platform control plane.

### Secret Sealing
All SMTP and IMAP passwords are encrypted before storage using **AES-256-GCM** (`enc:v1:...` via `sealMailSecret()` / `unsealMailSecret()` in `src/lib/mail-store.ts`), derived from `AEGIS_SESSION_SECRET`.

### Built-In SMTP & IMAP Provider Presets
| Provider ID | Label | Default SMTP | Default IMAP | Notes |
| --- | --- | --- | --- | --- |
| `webmail` | SMTP Webmail | Custom host · `587` (TLS) | Inferred (`imap.*` or same host) · `993` (SSL) | Ideal for cPanel, Roundcube, ISP mailboxes |
| `google` | Gmail / Google | `smtp.gmail.com:587` (TLS) | `imap.gmail.com:993` (SSL) | Supports **Quick Gmail Setup**; strips spaces from 16-char Google App Passwords automatically |
| `microsoft` | Microsoft 365 | `smtp.office365.com:587` (TLS) | `outlook.office365.com:993` (SSL) | Outlook.com & Microsoft 365 |
| `brevo` | Brevo | `smtp-relay.brevo.com:587` (TLS) | Manual IMAP host required for replies | Transactional SMTP relay |
| `mailgun` | Mailgun | `smtp.mailgun.org:587` (TLS) | Manual IMAP host required for replies | Transactional SMTP relay |
| `zoho` | Zoho Mail | `smtp.zoho.com:465` (SSL) | `imap.zoho.com:993` (SSL) | Native SMTP + IMAP |

### Public Mailbox Guard & DNS Verification
- **Public Mailbox Protection**: If an institution sets a public mailbox (`gmail.com`, `outlook.com`, `yahoo.com`, etc.) as its `fromEmail`, Aegis automatically requires connecting that mailbox's own SMTP credentials rather than spoofing it through a shared relay.
- **DNS Diagnostics (`checkDns`)**: Inspects the configured domain's **SPF (`TXT`)**, **DMARC (`TXT`)**, and **MX** records and surfaces actionable DNS guidance directly in the Mail Configuration panel.
- **IMAP Inbox Sync (`syncInbox`)**: Connects via TLS (`src/lib/imap-client.ts`), parses RFC 822 / MIME / RFC 2047 headers, deduplicates by `message_id`, and stores replies in `mail_messages` scoped to the mailbox owner.
