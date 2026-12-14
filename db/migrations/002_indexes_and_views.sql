-- Aegis Migration 002: Portal uniqueness, performance indexes, deferrable unit FKs, and pgAdmin views
-- Non-destructive & idempotent (safe to re-run)

-- 1. Guarantee unique personal sign-in portal URLs per user
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_portal_code
  ON users(portal_code)
  WHERE portal_code IS NOT NULL;

-- 2. Additional operational indexes for messaging, audit, succession, invites, and development plans
CREATE INDEX IF NOT EXISTS idx_direct_messages_org_at ON direct_messages(organization_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entries_org_seq ON audit_entries(organization_id, seq DESC);
CREATE INDEX IF NOT EXISTS idx_critical_roles_org_unit ON critical_roles(organization_id, unit_id);
CREATE INDEX IF NOT EXISTS idx_development_plans_org_person ON development_plans(organization_id, person_id);
CREATE INDEX IF NOT EXISTS idx_invites_org_status ON invites(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_organizations_primary ON organizations(is_primary_workspace);

-- 3. Make people.unit_id and critical_roles.unit_id foreign keys DEFERRABLE INITIALLY DEFERRED
--    so multi-unit restructures and organization onboarding transactions never trip intermediate FK checks.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_unit_id_fkey') THEN
    ALTER TABLE people DROP CONSTRAINT people_unit_id_fkey;
  END IF;
  ALTER TABLE people
    ADD CONSTRAINT people_unit_id_fkey
    FOREIGN KEY (unit_id) REFERENCES org_units(id) ON DELETE CASCADE
    DEFERRABLE INITIALLY DEFERRED;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'critical_roles_unit_id_fkey') THEN
    ALTER TABLE critical_roles DROP CONSTRAINT critical_roles_unit_id_fkey;
  END IF;
  ALTER TABLE critical_roles
    ADD CONSTRAINT critical_roles_unit_id_fkey
    FOREIGN KEY (unit_id) REFERENCES org_units(id) ON DELETE CASCADE
    DEFERRABLE INITIALLY DEFERRED;
END $$;

-- 4. Clean reporting & inspection views for pgAdmin 4 (Schemas -> public -> Views)
CREATE OR REPLACE VIEW v_organization_overview AS
SELECT
  o.id,
  o.name,
  o.is_primary_workspace,
  o.sector_label,
  o.country,
  o.plan,
  o.status,
  o.seats,
  o.used_seats,
  o.brand->>'brandName' AS brand_name,
  o.brand->>'primary' AS primary_color,
  o.brand->>'accent' AS accent_color,
  o.brand->>'sidebarColor' AS sidebar_color,
  (SELECT count(*) FROM org_units u WHERE u.organization_id = o.id AND NOT u.archived) AS active_units,
  (SELECT count(*) FROM people p WHERE p.organization_id = o.id AND p.status <> 'separated') AS active_people,
  (SELECT count(*) FROM users usr WHERE usr.organization_id = o.id AND NOT usr.blocked) AS active_users,
  o.updated_at
FROM organizations o
ORDER BY o.is_primary_workspace DESC, o.name ASC;

CREATE OR REPLACE VIEW v_user_portals AS
SELECT
  u.id,
  u.username,
  u.display_name,
  u.email,
  u.role,
  COALESCE(o.name, 'Platform Control Plane') AS organization_name,
  CASE
    WHEN u.portal_code IS NOT NULL THEN '/portal/' || u.portal_code
    ELSE NULL
  END AS personal_signin_path,
  u.mfa_enabled,
  u.blocked
FROM users u
LEFT JOIN organizations o ON o.id = u.organization_id
ORDER BY o.name NULLS FIRST, u.role, u.display_name;

CREATE OR REPLACE VIEW v_employee_directory AS
SELECT
  p.id,
  p.staff_id,
  p.first_name || ' ' || p.last_name AS full_name,
  p.email,
  p.title,
  p.role,
  p.status,
  u.name AS unit_name,
  sup.first_name || ' ' || sup.last_name AS supervisor_name,
  o.name AS organization_name,
  p.hired_on
FROM people p
JOIN organizations o ON o.id = p.organization_id
LEFT JOIN org_units u ON u.id = p.unit_id
LEFT JOIN people sup ON sup.id = p.supervisor_id
ORDER BY o.name, u.name, p.last_name, p.first_name;

CREATE OR REPLACE VIEW v_succession_coverage AS
SELECT
  cr.id,
  cr.title AS role_title,
  o.name AS organization_name,
  u.name AS unit_name,
  COALESCE(h.first_name || ' ' || h.last_name, 'Vacant') AS holder_name,
  cr.impact,
  cr.vacancy,
  cr.criticality,
  jsonb_array_length(cr.successors) AS successor_count
FROM critical_roles cr
JOIN organizations o ON o.id = cr.organization_id
LEFT JOIN org_units u ON u.id = cr.unit_id
LEFT JOIN people h ON h.id = cr.holder_id
ORDER BY cr.impact DESC, cr.vacancy DESC, cr.title;

CREATE OR REPLACE VIEW v_leave_pipeline AS
SELECT
  lr.id,
  o.name AS organization_name,
  p.first_name || ' ' || p.last_name AS employee_name,
  lr.type_key,
  lr.start_date,
  lr.end_date,
  lr.days,
  lr.status,
  rel.first_name || ' ' || rel.last_name AS reliever_name,
  lr.submitted_at
FROM leave_requests lr
JOIN organizations o ON o.id = lr.organization_id
JOIN people p ON p.id = lr.person_id
LEFT JOIN people rel ON rel.id = lr.reliever_id
ORDER BY lr.submitted_at DESC NULLS LAST;

CREATE OR REPLACE VIEW v_direct_messages AS
SELECT
  dm.id,
  o.name AS organization_name,
  s.display_name AS sender_name,
  r.display_name AS recipient_name,
  dm.body,
  dm.read,
  dm.at
FROM direct_messages dm
JOIN organizations o ON o.id = dm.organization_id
JOIN users s ON s.id = dm.from_user_id
JOIN users r ON r.id = dm.to_user_id
ORDER BY dm.at DESC;
