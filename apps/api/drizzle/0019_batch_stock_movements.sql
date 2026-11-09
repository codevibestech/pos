ALTER TABLE "stock_movements" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
CREATE INDEX "stock_movements_batch_idx" ON "stock_movements" USING btree ("business_id","item_id","batch_id");