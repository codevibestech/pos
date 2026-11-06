CREATE TABLE "party_definitions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "party_definitions_business_id_id_uq" UNIQUE("business_id","id"),
	CONSTRAINT "party_definitions_kind_valid" CHECK ("party_definitions"."kind" IN ('category', 'custom-field')),
	CONSTRAINT "party_definitions_version_positive" CHECK ("party_definitions"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "party_opening_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"party_id" uuid NOT NULL,
	"amount_paise" bigint NOT NULL,
	"as_of_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	CONSTRAINT "party_opening_entries_party_uq" UNIQUE("business_id","party_id"),
	CONSTRAINT "party_opening_entries_amount_valid" CHECK ("party_opening_entries"."amount_paise" <> 0 AND "party_opening_entries"."amount_paise" BETWEEN -9007199254740991 AND 9007199254740991)
);
--> statement-breakpoint
ALTER TABLE "parties" ALTER COLUMN "version" SET DATA TYPE integer;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "type" text DEFAULT 'customer' NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "email" varchar(254);--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "pan" varchar(10);--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "pincode" varchar(6);--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "contact_name" text;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "date_of_birth" date;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "credit_period_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "credit_limit_paise" bigint;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "shipping" jsonb DEFAULT '{"addresses":[],"defaultAddressId":null}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "custom_values" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "bank_details" jsonb;--> statement-breakpoint
ALTER TABLE "party_definitions" ADD CONSTRAINT "party_definitions_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_opening_entries" ADD CONSTRAINT "party_opening_entries_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_opening_entries" ADD CONSTRAINT "party_opening_entries_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parties" ADD CONSTRAINT "parties_business_id_id_uq" UNIQUE("business_id","id");--> statement-breakpoint
ALTER TABLE "party_opening_entries" ADD CONSTRAINT "party_opening_entries_party_fk" FOREIGN KEY ("business_id","party_id") REFERENCES "public"."parties"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "party_definitions_active_name_uq" ON "party_definitions" USING btree ("business_id","kind",lower("name")) WHERE "party_definitions"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD CONSTRAINT "parties_category_fk" FOREIGN KEY ("business_id","category_id") REFERENCES "public"."party_definitions"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "parties_business_category_idx" ON "parties" USING btree ("business_id","category_id");--> statement-breakpoint
ALTER TABLE "parties" ADD CONSTRAINT "parties_type_valid" CHECK ("parties"."type" IN ('customer', 'supplier'));--> statement-breakpoint
ALTER TABLE "parties" ADD CONSTRAINT "parties_version_positive" CHECK ("parties"."version" > 0);--> statement-breakpoint
ALTER TABLE "parties" ADD CONSTRAINT "parties_credit_valid" CHECK ("parties"."credit_period_days" BETWEEN 0 AND 9999 AND ("parties"."credit_limit_paise" IS NULL OR "parties"."credit_limit_paise" BETWEEN 0 AND 9007199254740991));
--> statement-breakpoint
ALTER TABLE "party_definitions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "party_definitions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "party_definitions"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "party_opening_entries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "party_opening_entries" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "party_opening_entries"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER party_opening_entries_append_only
  BEFORE UPDATE OR DELETE ON "party_opening_entries"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
