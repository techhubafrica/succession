-- Migration 013: Superior task assignment, tracking, and completion activity loop
CREATE TABLE IF NOT EXISTS assigned_tasks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  assignee_person_id TEXT NOT NULL,
  assigned_by_user_id TEXT NOT NULL,
  assigned_by_name TEXT NOT NULL DEFAULT '',
  unit_id TEXT,
  category TEXT NOT NULL DEFAULT 'operations',
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'pending',
  due_date TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  completion_note TEXT,
  on_time BOOLEAN
);

CREATE INDEX IF NOT EXISTS idx_assigned_tasks_org_assignee
  ON assigned_tasks (organization_id, assignee_person_id);

CREATE INDEX IF NOT EXISTS idx_assigned_tasks_org_status
  ON assigned_tasks (organization_id, status);

CREATE INDEX IF NOT EXISTS idx_assigned_tasks_org_assigner
  ON assigned_tasks (organization_id, assigned_by_user_id);
