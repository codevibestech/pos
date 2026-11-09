CREATE TABLE "godowns" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "godowns_business_id_id_key" UNIQUE("business_id","id")
);
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "godown_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "effective_date" date;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "godowns" ADD CONSTRAINT "godowns_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "godowns_active_name_idx" ON "godowns" USING btree ("business_id",lower("name")) WHERE "godowns"."archived_at" is null;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_business_id_godown_id_godowns_business_id_id_fk" FOREIGN KEY ("business_id","godown_id") REFERENCES "public"."godowns"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_godown_idx" ON "stock_movements" USING btree ("business_id","godown_id","item_id");
--> statement-breakpoint
ALTER TABLE "godowns" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "godowns" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "godowns_tenant" ON "godowns"
  USING ("business_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("business_id" = nullif(current_setting('app.business_id', true), '')::uuid);
