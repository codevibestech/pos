-- Preserve the historical manual migration and upgrade its role constraint.
-- Runs after 0002 on fresh installs and after 0007 on existing installations.
ALTER TABLE memberships DROP CONSTRAINT memberships_role_valid;
ALTER TABLE memberships ADD CONSTRAINT memberships_role_valid CHECK (
  role IN ('owner', 'manager', 'staff', 'partner', 'salesman_edit',
           'salesman_view', 'delivery', 'stock_manager', 'accountant')
);
ALTER TABLE memberships ADD CONSTRAINT memberships_versions_positive
  CHECK (version > 0 AND session_version > 0);
ALTER TABLE refresh_tokens ADD CONSTRAINT refresh_membership_version_positive
  CHECK (membership_session_version > 0);
