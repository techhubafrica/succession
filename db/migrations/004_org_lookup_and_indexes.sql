-- Aegis Migration 004: Organisation lookup indexes & employee onboarding views
-- Non-destructive & idempotent (safe to re-run)

-- 1. Case-insensitive organisation lookup index for personal-account company autocomplete
CREATE INDEX IF NOT EXISTS idx_organizations_name_lower
  ON organizations (LOWER(name));

CREATE INDEX IF NOT EXISTS idx_organizations_status
  ON organizations (status);

-- 2. Recent hires / newly joined employees lookup index for company dashboards
CREATE INDEX IF NOT EXISTS idx_people_org_hired_on
  ON people (organization_id, hired_on DESC);

-- 3. Unread notifications lookup index for fast admin alert delivery
CREATE INDEX IF NOT EXISTS idx_notices_user_read_at
  ON notices (user_id, read, at DESC);
