ALTER TABLE "stock_movements" ADD COLUMN "serial_id" uuid;--> statement-breakpoint
CREATE INDEX "stock_movements_serial_idx" ON "stock_movements" USING btree ("business_id","item_id","serial_id");