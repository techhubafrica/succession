-- Migration 017: Employee sex/gender for default avatars, message attachments, and succession cycle approval metadata

ALTER TABLE people ADD COLUMN IF NOT EXISTS sex TEXT;
ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE succession_cycles ADD COLUMN IF NOT EXISTS created_by_role TEXT;
ALTER TABLE succession_cycles ADD COLUMN IF NOT EXISTS approval_required BOOLEAN NOT NULL DEFAULT FALSE;
