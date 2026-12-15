-- Aegis Migration 007: Sent & Received Mail Log + IMAP Receiving Support
-- Non-destructive & idempotent (safe to re-run)

ALTER TABLE mail_configs
  ADD COLUMN IF NOT EXISTS imap_host TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS imap_port INTEGER NOT NULL DEFAULT 993,
  ADD COLUMN IF NOT EXISTS imap_encryption TEXT NOT NULL DEFAULT 'ssl',
  ADD COLUMN IF NOT EXISTS imap_username TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS imap_password TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_sync_at TEXT,
  ADD COLUMN IF NOT EXISTS last_sync_error TEXT;

CREATE TABLE IF NOT EXISTS mail_messages (
  id TEXT PRIMARY KEY,
  scope_key TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('sent', 'received')),
  status TEXT NOT NULL DEFAULT 'sent',
  from_name TEXT NOT NULL DEFAULT '',
  from_email TEXT NOT NULL DEFAULT '',
  to_emails TEXT NOT NULL DEFAULT '',
  reply_to TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  body_text TEXT NOT NULL DEFAULT '',
  body_html TEXT NOT NULL DEFAULT '',
  message_id TEXT NOT NULL DEFAULT '',
  in_reply_to TEXT NOT NULL DEFAULT '',
  provider_uid TEXT NOT NULL DEFAULT '',
  delivery_mode TEXT NOT NULL DEFAULT '',
  error_message TEXT,
  read_at TEXT,
  sent_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mail_messages_scope_dir ON mail_messages(scope_key, direction, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mail_messages_msgid ON mail_messages(scope_key, message_id);
