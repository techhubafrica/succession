-- Aegis Migration 010: Dynamic Subscription Plan Cards & Per-Plan Entitlements
-- Non-destructive & idempotent (safe to re-run)

-- 1. Relax organizations.plan CHECK constraint so custom platform-created plan IDs can be assigned
DO $$
DECLARE
  con_name TEXT;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'organizations'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%plan%'
  LOOP
    EXECUTE format('ALTER TABLE organizations DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

ALTER TABLE organizations
  ADD CONSTRAINT organizations_plan_nonempty_check CHECK (length(trim(plan)) > 0);

-- 2. Normalized subscription_plans table (synced with payment_configs.plans_json)
CREATE TABLE IF NOT EXISTS subscription_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  badge TEXT NOT NULL DEFAULT '',
  monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_price >= 0),
  annual_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (annual_price >= 0),
  currency TEXT NOT NULL DEFAULT 'GHS',
  seats INTEGER NOT NULL DEFAULT 25 CHECK (seats >= 1),
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  cta_label TEXT NOT NULL DEFAULT 'Choose Plan',
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  entitlements JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_subscription_plans_order ON subscription_plans(sort_order ASC, id ASC);
