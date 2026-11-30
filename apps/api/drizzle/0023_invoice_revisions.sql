CREATE TABLE "invoice_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"effective_date" date NOT NULL,
	"reason" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"document" jsonb NOT NULL,
	CONSTRAINT "invoice_revisions_version_uq" UNIQUE("business_id","transaction_id","version"),
	CONSTRAINT "invoice_revisions_version_valid" CHECK ("invoice_revisions"."version" BETWEEN 2 AND 1000000)
);
--> statement-breakpoint
ALTER TABLE "invoice_revisions" ADD CONSTRAINT "invoice_revisions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_revisions" ADD CONSTRAINT "invoice_revisions_business_id_transaction_id_posted_transactions_business_id_id_fk" FOREIGN KEY ("business_id","transaction_id") REFERENCES "public"."posted_transactions"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE invoice_revisions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invoice_revisions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY invoice_revisions_tenant ON invoice_revisions
USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER invoice_revisions_append_only BEFORE UPDATE OR DELETE ON invoice_revisions
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
