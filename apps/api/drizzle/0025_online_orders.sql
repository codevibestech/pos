CREATE TABLE "online_orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"shopper_id" uuid NOT NULL,
	"mutation_id" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"sequence" integer NOT NULL,
	"quotation_number" text NOT NULL,
	"order_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"customer_name" text NOT NULL,
	"customer_phone" text NOT NULL,
	"quote" jsonb NOT NULL,
	"upi_payee" jsonb,
	"status" text DEFAULT 'open' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"invoice_id" uuid,
	"cancellation_reason" text,
	CONSTRAINT "online_orders_quotation_sequence_key" UNIQUE("business_id","sequence"),
	CONSTRAINT "online_orders_shopper_mutation_key" UNIQUE("business_id","shopper_id","mutation_id"),
	CONSTRAINT "online_orders_invoice_key" UNIQUE("business_id","invoice_id"),
	CONSTRAINT "online_orders_status_valid" CHECK (
    ("online_orders"."status" = 'open' and "online_orders"."invoice_id" is null and "online_orders"."cancellation_reason" is null and "online_orders"."version" = 1)
    or ("online_orders"."status" = 'invoiced' and "online_orders"."invoice_id" is not null and "online_orders"."cancellation_reason" is null and "online_orders"."version" = 2)
    or ("online_orders"."status" = 'cancelled' and "online_orders"."invoice_id" is null and "online_orders"."cancellation_reason" is not null and "online_orders"."version" = 2)
  )
);
--> statement-breakpoint
CREATE TABLE "online_shopper_attempts" (
	"business_id" uuid NOT NULL,
	"key" text NOT NULL,
	"window_started_at" timestamp with time zone NOT NULL,
	"attempts" integer NOT NULL,
	CONSTRAINT "online_shopper_attempts_business_id_key_pk" PRIMARY KEY("business_id","key")
);
--> statement-breakpoint
CREATE TABLE "online_shoppers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "online_shoppers_business_phone_key" UNIQUE("business_id","phone"),
	CONSTRAINT "online_shoppers_business_id_key" UNIQUE("business_id","id")
);
--> statement-breakpoint
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_business_id_business_online_stores_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business_online_stores"("business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_shopper_tenant_fk" FOREIGN KEY ("business_id","shopper_id") REFERENCES "public"."online_shoppers"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_invoice_tenant_fk" FOREIGN KEY ("business_id","invoice_id") REFERENCES "public"."posted_transactions"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_shopper_attempts" ADD CONSTRAINT "online_shopper_attempts_business_id_business_online_stores_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business_online_stores"("business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_shoppers" ADD CONSTRAINT "online_shoppers_business_id_business_online_stores_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business_online_stores"("business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "online_orders_date_idx" ON "online_orders" USING btree ("business_id","order_date","sequence");--> statement-breakpoint
CREATE INDEX "online_shopper_attempts_window_idx" ON "online_shopper_attempts" USING btree ("business_id","window_started_at");
--> statement-breakpoint
ALTER TABLE "online_orders" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "online_orders" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "online_orders_tenant" ON "online_orders"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);

--> statement-breakpoint
ALTER TABLE "online_shoppers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "online_shoppers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "online_shoppers_tenant" ON "online_shoppers"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);

--> statement-breakpoint
ALTER TABLE "online_shopper_attempts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "online_shopper_attempts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "online_shopper_attempts_tenant" ON "online_shopper_attempts"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE FUNCTION enforce_online_order_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Online order history cannot be deleted';
  END IF;
  IF OLD.status <> 'open' OR NEW.status = 'open'
     OR (to_jsonb(OLD) - ARRAY['status','version','invoice_id','cancellation_reason'])
        IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['status','version','invoice_id','cancellation_reason']) THEN
    RAISE EXCEPTION 'Online order snapshots are immutable';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER online_orders_history_guard BEFORE UPDATE OR DELETE ON online_orders
  FOR EACH ROW EXECUTE FUNCTION enforce_online_order_history();
