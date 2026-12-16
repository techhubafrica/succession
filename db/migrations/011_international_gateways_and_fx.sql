-- Aegis Migration 011: International Payment Gateways (Stripe, PayPal, Flutterwave) & Multi-Currency FX
-- Non-destructive & idempotent (safe to re-run)

-- 1. Add extra_gateways (Stripe, PayPal, Flutterwave encrypted credentials) and fx_settings (GHS <-> USD/EUR/GBP) to payment_configs
ALTER TABLE payment_configs
  ADD COLUMN IF NOT EXISTS extra_gateways JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE payment_configs
  ADD COLUMN IF NOT EXISTS fx_settings JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Expand payment_transactions.provider CHECK constraint to support international gateways
DO $$
DECLARE
  con_name TEXT;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'payment_transactions'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%provider%'
  LOOP
    EXECUTE format('ALTER TABLE payment_transactions DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

ALTER TABLE payment_transactions
  ADD CONSTRAINT payment_transactions_provider_check
  CHECK (provider IN ('rushpay', 'paystack', 'stripe', 'paypal', 'flutterwave'));
