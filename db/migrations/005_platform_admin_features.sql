-- Aegis Migration 005: Platform admin announcements, consent-gated support access, and extended config
-- Non-destructive & idempotent (safe to re-run)

-- 1. System-wide platform announcements
CREATE TABLE IF NOT EXISTS platform_announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'success', 'warning', 'critical')),
  audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'workspace_users', 'admins_only')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  dismissible BOOLEAN NOT NULL DEFAULT TRUE,
  cta_label TEXT,
  cta_href TEXT,
  expires_at TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  acknowledged_by JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_platform_announcements_status ON platform_announcements(status, published_at DESC);

-- 2. Consent-gated support access requests and private support notes on support tickets
ALTER TABLE support_tickets
  ADD COLUMN IF NOT EXISTS access_request JSONB,
  ADD COLUMN IF NOT EXISTS internal_notes JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 3. Extended platform configuration (security policies, maintenance mode, feature flags)
ALTER TABLE platform_config
  ADD COLUMN IF NOT EXISTS extras JSONB NOT NULL DEFAULT '{}'::jsonb;
