CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"name" varchar(40) NOT NULL,
	"details" jsonb,
	"upi_id" varchar(255),
	"version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "bank_accounts_business_id_id_uq" UNIQUE("business_id","id"),
	CONSTRAINT "bank_accounts_version_positive" CHECK ("bank_accounts"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "bank_opening_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"bank_account_id" uuid NOT NULL,
	"amount_paise" bigint NOT NULL,
	"as_of_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	CONSTRAINT "bank_opening_entries_account_uq" UNIQUE("business_id","bank_account_id"),
	CONSTRAINT "bank_opening_entries_safe_amount" CHECK ("bank_opening_entries"."amount_paise" BETWEEN -9007199254740991 AND 9007199254740991)
);
--> statement-breakpoint
ALTER TABLE "business_invoice_settings" ADD COLUMN "bank_account_id" uuid;--> statement-breakpoint
ALTER TABLE "business_invoice_settings" ADD COLUMN "payment_qr_bank_account_id" uuid;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_opening_entries" ADD CONSTRAINT "bank_opening_entries_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_opening_entries" ADD CONSTRAINT "bank_opening_entries_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_opening_entries" ADD CONSTRAINT "bank_opening_entries_account_fk" FOREIGN KEY ("business_id","bank_account_id") REFERENCES "public"."bank_accounts"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_accounts_business_archived_idx" ON "bank_accounts" USING btree ("business_id","archived_at");--> statement-breakpoint
ALTER TABLE "business_invoice_settings" ADD CONSTRAINT "invoice_settings_bank_account_fk" FOREIGN KEY ("business_id","bank_account_id") REFERENCES "public"."bank_accounts"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_invoice_settings" ADD CONSTRAINT "invoice_settings_payment_qr_account_fk" FOREIGN KEY ("business_id","payment_qr_bank_account_id") REFERENCES "public"."bank_accounts"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Keep security in this generated migration transaction, including fresh
-- installations where the older manual policies have not run yet.
ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "bank_accounts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "bank_accounts"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "bank_opening_entries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "bank_opening_entries" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "bank_opening_entries"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
-- Reuse the same append-only guard as the existing transaction tables. Define
-- it here as well because generated migrations run before manual/0001 on a
-- fresh install. This body preserves that guard's existing semantics.
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $fn$
BEGIN
  RAISE EXCEPTION
    'append-only table: % on % is not permitted. Write a reversal row instead.',
    TG_OP, TG_TABLE_NAME;
END;
$fn$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER bank_opening_entries_append_only
  BEFORE UPDATE OR DELETE ON "bank_opening_entries"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
