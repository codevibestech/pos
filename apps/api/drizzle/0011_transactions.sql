CREATE TABLE "payment_allocations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"amount_paise" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_allocations_amount_positive" CHECK ("payment_allocations"."amount_paise" BETWEEN 1 AND 9007199254740991)
);
--> statement-breakpoint
CREATE TABLE "posted_transactions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"party_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"number" text NOT NULL,
	"date" date NOT NULL,
	"source_id" uuid,
	"document" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "posted_transactions_business_id_id_uq" UNIQUE("business_id","id"),
	CONSTRAINT "posted_transactions_kind_valid" CHECK ("posted_transactions"."kind" IN ('sale','purchase','sales-return','purchase-return','payment-in','payment-out'))
);
--> statement-breakpoint
CREATE TABLE "transaction_cancellations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"date" date NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transaction_cancellations_once_uq" UNIQUE("business_id","transaction_id")
);
--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_business_id_payment_id_posted_transactions_business_id_id_fk" FOREIGN KEY ("business_id","payment_id") REFERENCES "public"."posted_transactions"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_business_id_transaction_id_posted_transactions_business_id_id_fk" FOREIGN KEY ("business_id","transaction_id") REFERENCES "public"."posted_transactions"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posted_transactions" ADD CONSTRAINT "posted_transactions_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posted_transactions" ADD CONSTRAINT "posted_transactions_business_id_party_id_parties_business_id_id_fk" FOREIGN KEY ("business_id","party_id") REFERENCES "public"."parties"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_cancellations" ADD CONSTRAINT "transaction_cancellations_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_cancellations" ADD CONSTRAINT "transaction_cancellations_business_id_transaction_id_posted_transactions_business_id_id_fk" FOREIGN KEY ("business_id","transaction_id") REFERENCES "public"."posted_transactions"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_allocations_target_idx" ON "payment_allocations" USING btree ("business_id","transaction_id");--> statement-breakpoint
CREATE INDEX "payment_allocations_payment_idx" ON "payment_allocations" USING btree ("business_id","payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "posted_transactions_number_uq" ON "posted_transactions" USING btree ("business_id","kind","number");--> statement-breakpoint
CREATE INDEX "posted_transactions_party_date_idx" ON "posted_transactions" USING btree ("business_id","party_id","date");--> statement-breakpoint
ALTER TABLE posted_transactions ADD CONSTRAINT posted_transactions_source_fk FOREIGN KEY (business_id, source_id) REFERENCES posted_transactions(business_id, id);
--> statement-breakpoint
ALTER TABLE posted_transactions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE posted_transactions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON posted_transactions USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid) WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER posted_transactions_append_only BEFORE UPDATE OR DELETE ON posted_transactions FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
--> statement-breakpoint
ALTER TABLE transaction_cancellations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE transaction_cancellations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON transaction_cancellations USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid) WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER transaction_cancellations_append_only BEFORE UPDATE OR DELETE ON transaction_cancellations FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
--> statement-breakpoint
ALTER TABLE payment_allocations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payment_allocations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON payment_allocations USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid) WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER payment_allocations_append_only BEFORE UPDATE OR DELETE ON payment_allocations FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
