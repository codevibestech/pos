CREATE TABLE "business_online_stores" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(64),
	"published" boolean NOT NULL,
	"values" jsonb NOT NULL,
	"version" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	CONSTRAINT "business_online_stores_slug_key" UNIQUE("slug"),
	CONSTRAINT "business_online_stores_slug_valid" CHECK (char_length("business_online_stores"."slug") >= 3 and "business_online_stores"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "business_online_stores_public_slug" CHECK (not "business_online_stores"."published" or "business_online_stores"."slug" is not null),
	CONSTRAINT "business_online_stores_version_positive" CHECK ("business_online_stores"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "business_online_stores" ADD CONSTRAINT "business_online_stores_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_online_stores" ADD CONSTRAINT "business_online_stores_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "business_online_stores" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "business_online_stores" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "business_online_stores_tenant" ON "business_online_stores"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "business_online_stores_public_lookup" ON "business_online_stores" FOR SELECT
  USING (
    nullif(current_setting('app.business_id', true), '') IS NULL
    AND published
    AND slug = nullif(current_setting('app.public_store_slug', true), '')
  );
