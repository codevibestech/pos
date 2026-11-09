CREATE TABLE "item_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "item_categories_business_id_id_key" UNIQUE("business_id","id")
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "type" varchar(7) DEFAULT 'product' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "sku" varchar(100);--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "show_in_online_store" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "item_categories_active_name_idx" ON "item_categories" USING btree ("business_id",lower("name")) WHERE "item_categories"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_category_fk" FOREIGN KEY ("business_id","category_id") REFERENCES "public"."item_categories"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_category_idx" ON "items" USING btree ("business_id","category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "items_active_sku_idx" ON "items" USING btree ("business_id",lower("sku")) WHERE "items"."deleted_at" is null and "items"."sku" is not null;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_type_valid" CHECK ("items"."type" in ('product', 'service'));
--> statement-breakpoint
ALTER TABLE "item_categories" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "item_categories" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "item_categories_tenant" ON "item_categories"
  USING ("business_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("business_id" = nullif(current_setting('app.business_id', true), '')::uuid);
