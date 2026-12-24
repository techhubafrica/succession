-- Migration 014: Security hardening & data integrity fixes
-- 1. Server-side session revocation counter on users
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;

-- 2. Allow direct_messages to persist pre-activation ('person:<id>') recipients until invite acceptance
ALTER TABLE direct_messages DROP CONSTRAINT IF EXISTS direct_messages_to_user_id_fkey;

CREATE OR REPLACE VIEW v_direct_messages AS
SELECT
  dm.id,
  o.name AS organization_name,
  s.display_name AS sender_name,
  COALESCE(r.display_name, dm.to_user_id) AS recipient_name,
  dm.body,
  dm.read,
  dm.at
FROM direct_messages dm
JOIN organizations o ON o.id = dm.organization_id
JOIN users s ON s.id = dm.from_user_id
LEFT JOIN users r ON r.id = dm.to_user_id
ORDER BY dm.at DESC;

-- 3. Speed up payment webhook lookups by provider_reference
CREATE INDEX IF NOT EXISTS idx_payment_tx_provider_ref ON payment_transactions(provider_reference);
