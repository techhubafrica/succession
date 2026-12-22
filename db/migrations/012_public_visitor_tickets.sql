-- Allow support_tickets created by unauthenticated public visitors (Ask Aegis / Contact / Book)
-- to store NULL organization_id without violating the organizations(id) foreign key.
ALTER TABLE support_tickets ALTER COLUMN organization_id DROP NOT NULL;
