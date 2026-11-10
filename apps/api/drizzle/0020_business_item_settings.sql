CREATE TABLE "business_item_settings" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"values" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "business_item_settings" ADD CONSTRAINT "business_item_settings_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "business_item_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "business_item_settings" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "business_item_settings_tenant" ON "business_item_settings"
  USING ("business_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("business_id" = nullif(current_setting('app.business_id', true), '')::uuid);
