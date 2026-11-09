ALTER TABLE "items" ADD COLUMN "tracking" jsonb DEFAULT '{"mode":"none"}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "custom_fields" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "image" jsonb;