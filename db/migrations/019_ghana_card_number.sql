-- Migration 019: Employee Ghana Card Number (NIA National ID)
ALTER TABLE people ADD COLUMN IF NOT EXISTS ghana_card_number TEXT;
CREATE INDEX IF NOT EXISTS idx_people_org_ghana_card
  ON people (organization_id, lower(ghana_card_number))
  WHERE ghana_card_number IS NOT NULL;
