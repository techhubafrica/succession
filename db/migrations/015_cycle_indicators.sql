-- Migration 015: Succession cycle readiness indicators
ALTER TABLE succession_cycles ADD COLUMN IF NOT EXISTS indicators JSONB NOT NULL DEFAULT '[]'::jsonb;
