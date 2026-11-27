ALTER TABLE "items" ADD CONSTRAINT "items_business_id_id_key" UNIQUE("business_id","id");
--> statement-breakpoint
CREATE TABLE "item_pricing" (
	"item_id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"values" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	CONSTRAINT "item_pricing_version_positive" CHECK ("item_pricing"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "item_pricing" ADD CONSTRAINT "item_pricing_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_pricing" ADD CONSTRAINT "item_pricing_tenant_item_fk" FOREIGN KEY ("business_id","item_id") REFERENCES "public"."items"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_pricing" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "item_pricing" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "item_pricing_tenant" ON "item_pricing"
USING ("business_id" = nullif(current_setting('app.business_id', true), '')::uuid)
WITH CHECK ("business_id" = nullif(current_setting('app.business_id', true), '')::uuid);
