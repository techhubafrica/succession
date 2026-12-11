-- Aegis Initial Relational Schema (PostgreSQL 16+)
-- Non-destructive, idempotent migration (CREATE TABLE IF NOT EXISTS)
-- Reflects src/lib/types.ts with organization_id isolation and foreign-key integrity.

CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Organizations (unified Tenant + PlatformAccount)
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_primary_workspace BOOLEAN NOT NULL DEFAULT FALSE,
  sector_label TEXT NOT NULL DEFAULT 'Not set',
  sector_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  org_type TEXT NOT NULL DEFAULT 'Organisation',
  pack_slug TEXT NOT NULL DEFAULT 'generic',
  pack_version TEXT NOT NULL DEFAULT '1.0.0',
  country TEXT NOT NULL DEFAULT 'Ghana',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  size TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'trial' CHECK (plan IN ('trial', 'growth', 'enterprise')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'suspended')),
  seats INTEGER NOT NULL DEFAULT 25 CHECK (seats >= 0),
  used_seats INTEGER NOT NULL DEFAULT 0 CHECK (used_seats >= 0),
  renews_on TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  locations JSONB NOT NULL DEFAULT '[]'::jsonb,
  logo_url TEXT,
  cover_url TEXT,
  brand JSONB NOT NULL DEFAULT '{}'::jsonb,
  terms JSONB NOT NULL DEFAULT '{}'::jsonb,
  welcome TEXT NOT NULL DEFAULT '',
  workflow JSONB,
  settings JSONB,
  platform_members JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Organizational Units (hierarchical tree per organization)
CREATE TABLE IF NOT EXISTS org_units (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES org_units(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  head_person_id TEXT,
  lead_name TEXT NOT NULL DEFAULT '',
  headcount_target INTEGER,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_org_units_org ON org_units(organization_id);
CREATE INDEX IF NOT EXISTS idx_org_units_parent ON org_units(parent_id);

-- 3. People / Employees (strictly linked to organization + org_unit)
CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  staff_id TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL,
  title TEXT NOT NULL,
  unit_id TEXT NOT NULL REFERENCES org_units(id) ON DELETE RESTRICT,
  role TEXT NOT NULL,
  supervisor_id TEXT REFERENCES people(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
  reviewer_id TEXT REFERENCES people(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
  hired_on TEXT NOT NULL,
  probation_ends TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'probation', 'leave', 'separated')),
  potential SMALLINT NOT NULL DEFAULT 2 CHECK (potential IN (1, 2, 3)),
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  credentials JSONB NOT NULL DEFAULT '[]'::jsonb,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  phone TEXT,
  aspirations TEXT,
  mobility TEXT,
  avatar_data_url TEXT,
  education JSONB NOT NULL DEFAULT '[]'::jsonb,
  prior_employment JSONB NOT NULL DEFAULT '[]'::jsonb,
  documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  leadership_potential TEXT CHECK (leadership_potential IN ('high', 'medium', 'low')),
  grade_id TEXT,
  UNIQUE (organization_id, staff_id),
  UNIQUE (organization_id, email)
);
CREATE INDEX IF NOT EXISTS idx_people_org ON people(organization_id);
CREATE INDEX IF NOT EXISTS idx_people_unit ON people(unit_id);
CREATE INDEX IF NOT EXISTS idx_people_supervisor ON people(supervisor_id);

-- Add deferred FK from org_units.head_person_id -> people.id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_org_units_head_person'
  ) THEN
    ALTER TABLE org_units
      ADD CONSTRAINT fk_org_units_head_person
      FOREIGN KEY (head_person_id) REFERENCES people(id) ON DELETE SET NULL
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;

-- 4. Users (authentication accounts; platform super_admin has NULL organization_id)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  display_name TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  portal_code TEXT,
  avatar_data_url TEXT,
  blocked BOOLEAN NOT NULL DEFAULT FALSE,
  blocked_reason TEXT,
  platform_role TEXT CHECK (platform_role IN ('super_admin', 'support', 'subscription_admin', 'platform_auditor')),
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
  hats JSONB NOT NULL DEFAULT '[]'::jsonb,
  notice_prefs JSONB
);
CREATE INDEX IF NOT EXISTS idx_users_org ON users(organization_id);
CREATE INDEX IF NOT EXISTS idx_users_person ON users(person_id);

-- 5. Leave domain
CREATE TABLE IF NOT EXISTS leave_types (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  paid BOOLEAN NOT NULL DEFAULT TRUE,
  requires_attachment BOOLEAN NOT NULL DEFAULT FALSE,
  entitlement INTEGER NOT NULL DEFAULT 0,
  accrual TEXT NOT NULL DEFAULT 'annual' CHECK (accrual IN ('monthly', 'annual', 'none')),
  carry_max INTEGER NOT NULL DEFAULT 0,
  carry_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  probation_restricted BOOLEAN NOT NULL DEFAULT FALSE,
  exclude_weekends BOOLEAN NOT NULL DEFAULT TRUE,
  min_notice_days INTEGER NOT NULL DEFAULT 0,
  max_days_per_request INTEGER,
  min_service_months INTEGER NOT NULL DEFAULT 0,
  requires_reliever BOOLEAN NOT NULL DEFAULT FALSE,
  protected BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (organization_id, key)
);

CREATE TABLE IF NOT EXISTS holidays (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (organization_id, date)
);

CREATE TABLE IF NOT EXISTS blackouts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  unit_id TEXT REFERENCES org_units(id) ON DELETE SET NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  min_staff INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS leave_balances (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type_key TEXT NOT NULL,
  year INTEGER NOT NULL,
  opening NUMERIC(8,2) NOT NULL DEFAULT 0,
  carried NUMERIC(8,2) NOT NULL DEFAULT 0,
  used NUMERIC(8,2) NOT NULL DEFAULT 0,
  encashed NUMERIC(8,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (organization_id, person_id, type_key, year)
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type_key TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days NUMERIC(8,2) NOT NULL,
  half_day BOOLEAN NOT NULL DEFAULT FALSE,
  reason TEXT NOT NULL,
  handoff JSONB NOT NULL DEFAULT '{}'::jsonb,
  reliever_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  attachment_name TEXT,
  status TEXT NOT NULL,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_at TEXT,
  return_confirmed_at TEXT,
  pause_kpi BOOLEAN NOT NULL DEFAULT FALSE,
  balance_posted BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_leave_requests_org ON leave_requests(organization_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_person ON leave_requests(person_id);

-- 6. Performance domain
CREATE TABLE IF NOT EXISTS objectives (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  pillar TEXT NOT NULL,
  year INTEGER NOT NULL,
  progress NUMERIC(6,4) NOT NULL DEFAULT 0,
  owner TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  objective_id TEXT REFERENCES objectives(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  pillar TEXT NOT NULL,
  category TEXT NOT NULL,
  year INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  readiness BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS kpis (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  weight NUMERIC(8,2) NOT NULL,
  target NUMERIC(12,2) NOT NULL,
  actual NUMERIC(12,2) NOT NULL,
  unit TEXT NOT NULL,
  direction TEXT NOT NULL,
  period TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS appraisals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  cycle TEXT NOT NULL,
  stage TEXT NOT NULL,
  self_score NUMERIC(4,2),
  self_comments TEXT,
  manager_score NUMERIC(4,2),
  manager_comments TEXT,
  reviewer_score NUMERIC(4,2),
  reviewer_comments TEXT,
  hr_comments TEXT,
  executive_comments TEXT,
  final_score NUMERIC(4,2),
  grade TEXT
);

CREATE TABLE IF NOT EXISTS checkins (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  manager_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,
  notes TEXT NOT NULL
);

-- 7. Succession, Career, Competency & Talent domain
CREATE TABLE IF NOT EXISTS job_families (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS job_grades (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  level INTEGER NOT NULL,
  family_id TEXT NOT NULL REFERENCES job_families(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS competencies (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'template'
);

CREATE TABLE IF NOT EXISTS critical_roles (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  holder_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  unit_id TEXT NOT NULL REFERENCES org_units(id) ON DELETE RESTRICT,
  impact SMALLINT NOT NULL,
  vacancy SMALLINT NOT NULL,
  requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
  successors JSONB NOT NULL DEFAULT '[]'::jsonb,
  emergency_note TEXT,
  description TEXT,
  responsibilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  grade_id TEXT,
  family_id TEXT,
  criticality TEXT,
  retirement_risk SMALLINT,
  replacement TEXT,
  succession_history JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS competency_ratings (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES critical_roles(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  level TEXT NOT NULL,
  assessed_on TEXT NOT NULL,
  assessor TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  notes TEXT
);

CREATE TABLE IF NOT EXISTS development_plans (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES critical_roles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned',
  progress INTEGER NOT NULL DEFAULT 0,
  due TEXT,
  milestone TEXT,
  feedback TEXT
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES critical_roles(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  candidate_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  appointed_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS nine_box (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  performance TEXT NOT NULL,
  potential TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (organization_id, person_id)
);

CREATE TABLE IF NOT EXISTS transfer_tasks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES critical_roles(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  task TEXT NOT NULL,
  done BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS delegations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  from_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  scope TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pips (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  manager_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  targets TEXT NOT NULL,
  outcome TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assessments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  role_id TEXT REFERENCES critical_roles(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  category TEXT,
  score NUMERIC(4,2) NOT NULL,
  date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  assessor TEXT,
  status TEXT,
  evidence TEXT
);

CREATE TABLE IF NOT EXISTS feedback_360 (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  rater_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL,
  score NUMERIC(4,2) NOT NULL,
  comments TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS surveys (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  question TEXT NOT NULL,
  responses JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS promotions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  from_title TEXT NOT NULL,
  to_title TEXT NOT NULL,
  status TEXT NOT NULL,
  eligibility NUMERIC(6,2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS talent_pool (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  pool TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (organization_id, person_id)
);

CREATE TABLE IF NOT EXISTS succession_cycles (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  period TEXT NOT NULL,
  objective TEXT NOT NULL,
  status TEXT NOT NULL,
  position_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  opened_on TEXT NOT NULL,
  approved_on TEXT
);

CREATE TABLE IF NOT EXISTS training_courses (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  provider TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on TEXT NOT NULL,
  budget NUMERIC(12,2) NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  enrolments JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS career_paths (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  family_id TEXT NOT NULL,
  rungs JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS readiness_log (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  band TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  actor TEXT NOT NULL
);

-- 8. Engagement, Communication, AI, Audit & Platform Operations
CREATE TABLE IF NOT EXISTS kudos (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  from_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  badge TEXT NOT NULL,
  message TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wellbeing_notes (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_items (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  reasoning JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence NUMERIC(6,2) NOT NULL,
  sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL,
  related_id TEXT,
  suggestion JSONB,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  at TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  href TEXT
);
CREATE INDEX IF NOT EXISTS idx_notices_user ON notices(user_id, read);

CREATE TABLE IF NOT EXISTS direct_messages (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  from_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  at TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_messages_to ON direct_messages(to_user_id, read);
CREATE INDEX IF NOT EXISTS idx_messages_from ON direct_messages(from_user_id);

CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  unit_id TEXT REFERENCES org_units(id) ON DELETE SET NULL,
  supervisor_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  title TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  sent_at TEXT,
  registered_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  organisation TEXT NOT NULL,
  sector TEXT NOT NULL,
  size TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting', 'closed')),
  body TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS session_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('success', 'failed', 'locked')),
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_session_logs_at ON session_logs(at DESC);

CREATE TABLE IF NOT EXISTS audit_entries (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
  seq BIGSERIAL,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  before_val TEXT,
  after_val TEXT,
  hash TEXT NOT NULL,
  prev_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_seq ON audit_entries(seq);

CREATE TABLE IF NOT EXISTS platform_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  session_minutes INTEGER NOT NULL DEFAULT 480,
  retention_years INTEGER NOT NULL DEFAULT 7,
  export_role TEXT NOT NULL DEFAULT 'HR and auditors may export. Platform staff may not.',
  maintenance_note TEXT NOT NULL DEFAULT ''
);
