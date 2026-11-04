CREATE TABLE "business_invoice_settings" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"values" jsonb NOT NULL,
	"version" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	CONSTRAINT "business_invoice_settings_version_positive" CHECK ("business_invoice_settings"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "business_invoice_settings" ADD CONSTRAINT "business_invoice_settings_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_invoice_settings" ADD CONSTRAINT "business_invoice_settings_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Keep tenant protection in the same generated migration transaction as CREATE
-- TABLE. Drizzle does not model FORCE RLS or this policy; preserve these SQL
-- statements when regenerating/reviewing this migration.
ALTER TABLE "business_invoice_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "business_invoice_settings" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "business_invoice_settings"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
