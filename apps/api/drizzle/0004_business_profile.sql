ALTER TABLE "sync_log" ALTER COLUMN "version" SET DATA TYPE integer;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "email" varchar(254);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "billing_address" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "pincode" varchar(6);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "city" varchar(120);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "gst_registered" boolean;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "pan_number" varchar(10);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "business_types" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "industry_type" varchar(80);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "registration_type" varchar(80);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "custom_fields" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "updated_by_user_id" uuid;