ALTER TABLE workspace_downloads ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_downloads FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_workspace_downloads ON workspace_downloads
  USING (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);
ALTER TABLE workspace_download_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_download_rows FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_workspace_download_rows ON workspace_download_rows
  USING (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);
