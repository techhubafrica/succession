-- Aegis Migration 006: Platform & Institution Email / SMTP Configuration
-- Non-destructive & idempotent (safe to re-run)

CREATE TABLE IF NOT EXISTS mail_configs (
  scope_key TEXT PRIMARY KEY,
  delivery_mode TEXT NOT NULL DEFAULT 'shared' CHECK (delivery_mode IN ('shared', 'own', 'platform')),
  sender_name TEXT NOT NULL DEFAULT '',
  from_email TEXT NOT NULL DEFAULT '',
  reply_to_email TEXT NOT NULL DEFAULT '',
  noreply_email TEXT NOT NULL DEFAULT '',
  receive_email TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'webmail',
  smtp_host TEXT NOT NULL DEFAULT '',
  smtp_port INTEGER NOT NULL DEFAULT 587,
  smtp_encryption TEXT NOT NULL DEFAULT 'tls' CHECK (smtp_encryption IN ('tls', 'ssl', 'none')),
  smtp_username TEXT NOT NULL DEFAULT '',
  smtp_password TEXT NOT NULL DEFAULT '',
  allow_shared_relay BOOLEAN NOT NULL DEFAULT TRUE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auto_send_invites BOOLEAN NOT NULL DEFAULT TRUE,
  verified_at TEXT,
  last_error TEXT,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT ''
);
