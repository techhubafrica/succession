-- Aegis Migration 009: Subscription Plans & Payment Gateways (RushPay + Paystack)
-- Non-destructive & idempotent (safe to re-run)

CREATE TABLE IF NOT EXISTS payment_configs (
  id TEXT PRIMARY KEY DEFAULT 'default',
  rushpay_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  rushpay_mode TEXT NOT NULL DEFAULT 'sandbox' CHECK (rushpay_mode IN ('sandbox', 'live')),
  rushpay_api_base TEXT NOT NULL DEFAULT 'https://core.rushpay.cash',
  rushpay_api_key TEXT NOT NULL DEFAULT '',
  rushpay_webhook_secret TEXT NOT NULL DEFAULT '',
  rushpay_currency TEXT NOT NULL DEFAULT 'GHS',
  paystack_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  paystack_mode TEXT NOT NULL DEFAULT 'test' CHECK (paystack_mode IN ('test', 'live')),
  paystack_public_key TEXT NOT NULL DEFAULT '',
  paystack_secret_key TEXT NOT NULL DEFAULT '',
  paystack_webhook_secret TEXT NOT NULL DEFAULT '',
  paystack_currency TEXT NOT NULL DEFAULT 'GHS',
  plans_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  provider_reference TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL CHECK (provider IN ('rushpay', 'paystack')),
  org_id TEXT NOT NULL DEFAULT '',
  org_name TEXT NOT NULL DEFAULT '',
  plan_id TEXT NOT NULL DEFAULT 'growth',
  plan_name TEXT NOT NULL DEFAULT '',
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual')),
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'GHS',
  customer_email TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'cancelled')),
  checkout_url TEXT NOT NULL DEFAULT '',
  raw_status TEXT NOT NULL DEFAULT '',
  verified_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_created ON payment_transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_tx_org ON payment_transactions(org_id, created_at DESC);
