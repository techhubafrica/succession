-- Migration 020: Employee Promotion Letter submissions and approval tracking
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS letter_name TEXT;
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS letter_data_url TEXT;
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS letter_body TEXT;
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS submitted_at TEXT;
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS submitted_by_user_id TEXT;
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
