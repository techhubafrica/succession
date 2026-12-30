-- 022_person_custom_fields.sql
-- Preserves all arbitrary/custom columns fetched from any uploaded employee file (zero rigid template).
ALTER TABLE people ADD COLUMN IF NOT EXISTS custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb;
