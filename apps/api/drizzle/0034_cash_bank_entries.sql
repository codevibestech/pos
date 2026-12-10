CREATE TABLE "cash_bank_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"bank_account_id" uuid,
	"to_bank_account_id" uuid,
	"amount_paise" bigint NOT NULL,
	"date" date NOT NULL,
	"remarks" varchar(1000) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	CONSTRAINT "cash_bank_entries_kind_valid" CHECK ("cash_bank_entries"."kind" IN ('cash-opening','opening-correction','add','reduce','transfer')),
	CONSTRAINT "cash_bank_entries_safe_amount" CHECK ("cash_bank_entries"."amount_paise" BETWEEN -9007199254740991 AND 9007199254740991),
	CONSTRAINT "cash_bank_entries_positive_movement" CHECK ("cash_bank_entries"."kind" NOT IN ('add','reduce','transfer') OR "cash_bank_entries"."amount_paise" > 0),
	CONSTRAINT "cash_bank_entries_nonzero_correction" CHECK ("cash_bank_entries"."kind" <> 'opening-correction' OR "cash_bank_entries"."amount_paise" <> 0),
	CONSTRAINT "cash_bank_entries_cash_opening_is_cash" CHECK ("cash_bank_entries"."kind" <> 'cash-opening' OR "cash_bank_entries"."bank_account_id" IS NULL),
	CONSTRAINT "cash_bank_entries_transfer_accounts" CHECK (("cash_bank_entries"."kind" <> 'transfer' AND "cash_bank_entries"."to_bank_account_id" IS NULL) OR ("cash_bank_entries"."kind" = 'transfer' AND "cash_bank_entries"."bank_account_id" IS DISTINCT FROM "cash_bank_entries"."to_bank_account_id"))
);
--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_account_fk" FOREIGN KEY ("business_id","bank_account_id") REFERENCES "public"."bank_accounts"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_to_account_fk" FOREIGN KEY ("business_id","to_bank_account_id") REFERENCES "public"."bank_accounts"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_bank_entries_cash_opening_uq" ON "cash_bank_entries" USING btree ("business_id") WHERE "cash_bank_entries"."kind" = 'cash-opening';--> statement-breakpoint
CREATE INDEX "cash_bank_entries_business_date_idx" ON "cash_bank_entries" USING btree ("business_id","date");--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "cash_bank_entries" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "cash_bank_entries_tenant" ON "cash_bank_entries"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER cash_bank_entries_append_only BEFORE UPDATE OR DELETE ON cash_bank_entries
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
