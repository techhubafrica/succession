-- 021_enterprise_features.sql
-- Adds employee age/DOB, CV upload, separation date, appraisal employee acceptance,
-- promotion letter delivery/acknowledgement, schema-free historical report imports,
-- 30-day platform trash bin for soft-deleted companies/records, and quarterly billing.

-- 1. People: Date of birth (age & retirement tracking), CV upload, separation date
ALTER TABLE people ADD COLUMN IF NOT EXISTS date_of_birth TEXT;
ALTER TABLE people ADD COLUMN IF NOT EXISTS cv_file_name TEXT;
ALTER TABLE people ADD COLUMN IF NOT EXISTS cv_data_url TEXT;
ALTER TABLE people ADD COLUMN IF NOT EXISTS cv_mime_type TEXT;
ALTER TABLE people ADD COLUMN IF NOT EXISTS cv_uploaded_at TEXT;
ALTER TABLE people ADD COLUMN IF NOT EXISTS separated_at TEXT;

-- 2. Appraisals: Employee acceptance workflow
ALTER TABLE appraisals ADD COLUMN IF NOT EXISTS employee_acceptance TEXT;
ALTER TABLE appraisals ADD COLUMN IF NOT EXISTS employee_accepted_at TEXT;
ALTER TABLE appraisals ADD COLUMN IF NOT EXISTS employee_acceptance_note TEXT;

-- 3. Promotions: HR delivery to employee & employee acknowledgement
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS sent_to_employee_at TEXT;
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS employee_acknowledged_at TEXT;

-- 4. Subscription plans: Quarterly pricing alongside monthly & annual
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS quarterly_price NUMERIC(14, 2) NOT NULL DEFAULT 0;

-- 5. Schema-free imported historical reports & analytics (per organisation)
CREATE TABLE IF NOT EXISTS imported_reports (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_format TEXT NOT NULL DEFAULT 'csv',
  sheet_name TEXT,
  report_year INTEGER,
  detected_years JSONB NOT NULL DEFAULT '[]'::jsonb,
  row_count INTEGER NOT NULL DEFAULT 0,
  headers JSONB NOT NULL DEFAULT '[]'::jsonb,
  columns_meta JSONB NOT NULL DEFAULT '[]'::jsonb,
  rows JSONB NOT NULL DEFAULT '[]'::jsonb,
  insights JSONB NOT NULL DEFAULT '[]'::jsonb,
  uploaded_by TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_imported_reports_org ON imported_reports (organization_id, uploaded_at DESC);

-- 6. Platform Admin 30-day Trash Can (soft-deleted companies & records with recovery)
CREATE TABLE IF NOT EXISTS platform_trash_bin (
  id TEXT PRIMARY KEY,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  org_id TEXT,
  org_name TEXT,
  title TEXT NOT NULL,
  summary TEXT,
  deleted_by TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_platform_trash_expires ON platform_trash_bin (expires_at DESC);
