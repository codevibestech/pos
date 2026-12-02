-- Existing rows keep a null override and inherit price_is_inclusive for both prices.
-- New writes store separate bases. No updates to existing tenant or invoice rows are needed.
ALTER TABLE "items" ADD COLUMN "purchase_price_includes_tax" boolean;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "mrp_paise" bigint;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_mrp_range" CHECK ("items"."mrp_paise" BETWEEN 0 AND 9007199254740991);
