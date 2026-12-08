ALTER TABLE workspace_commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_commands FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_workspace_commands ON workspace_commands
  USING (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);
CREATE FUNCTION reject_workspace_command_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Workspace command receipts are immutable';
END;
$$;
CREATE TRIGGER immutable_workspace_command BEFORE UPDATE OR DELETE ON workspace_commands
  FOR EACH ROW EXECUTE FUNCTION reject_workspace_command_change();
