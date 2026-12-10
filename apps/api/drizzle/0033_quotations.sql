CREATE TABLE "quotation_versions" (
	"business_id" uuid NOT NULL,
	"quotation_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"action" text NOT NULL,
	"draft" jsonb NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quotation_versions_business_id_quotation_id_version_pk" PRIMARY KEY("business_id","quotation_id","version"),
	CONSTRAINT "quotation_versions_action_valid" CHECK ("quotation_versions"."action" IN ('created','updated','cancelled','converted'))
);
--> statement-breakpoint
CREATE TABLE "quotations" (
	"id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"number" text NOT NULL,
	"device_id" uuid NOT NULL,
	"fin_year" text NOT NULL,
	"serial" integer NOT NULL,
	"status" text NOT NULL,
	"version" integer NOT NULL,
	"party_id" uuid NOT NULL,
	"date" date NOT NULL,
	"expires_on" date,
	"invoice_id" uuid,
	"draft" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	CONSTRAINT "quotations_business_id_id_pk" PRIMARY KEY("business_id","id"),
	CONSTRAINT "quotations_number_uq" UNIQUE("business_id","number"),
	CONSTRAINT "quotations_device_serial_uq" UNIQUE("business_id","device_id","fin_year","serial"),
	CONSTRAINT "quotations_invoice_uq" UNIQUE("business_id","invoice_id"),
	CONSTRAINT "quotations_status_valid" CHECK ("quotations"."status" IN ('open','converted','cancelled')),
	CONSTRAINT "quotations_invoice_matches_status" CHECK (("quotations"."status" = 'converted') = ("quotations"."invoice_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "quotation_versions" ADD CONSTRAINT "quotation_versions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_versions" ADD CONSTRAINT "quotation_versions_business_id_quotation_id_quotations_business_id_id_fk" FOREIGN KEY ("business_id","quotation_id") REFERENCES "public"."quotations"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_business_id_party_id_parties_business_id_id_fk" FOREIGN KEY ("business_id","party_id") REFERENCES "public"."parties"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_business_id_invoice_id_posted_transactions_business_id_id_fk" FOREIGN KEY ("business_id","invoice_id") REFERENCES "public"."posted_transactions"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quotations_business_date_idx" ON "quotations" USING btree ("business_id","date","number");--> statement-breakpoint
ALTER TABLE "quotations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "quotations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "quotations_tenant" ON "quotations"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "quotation_versions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "quotation_versions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "quotation_versions_tenant" ON "quotation_versions"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER quotation_versions_append_only BEFORE UPDATE OR DELETE ON quotation_versions
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
