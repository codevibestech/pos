CREATE TABLE "workspace_download_rows" (
	"business_id" uuid NOT NULL,
	"download_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "workspace_download_rows_business_id_download_id_ordinal_pk" PRIMARY KEY("business_id","download_id","ordinal")
);
--> statement-breakpoint
CREATE TABLE "workspace_downloads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"role" text NOT NULL,
	"membership_session_version" integer NOT NULL,
	"base_cursor" uuid,
	"head_seq" bigint NOT NULL,
	"manifest" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"cursor_expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "workspace_downloads_tenant_id" UNIQUE("business_id","id")
);
--> statement-breakpoint
ALTER TABLE "workspace_download_rows" ADD CONSTRAINT "workspace_download_rows_business_id_download_id_workspace_downloads_business_id_id_fk" FOREIGN KEY ("business_id","download_id") REFERENCES "public"."workspace_downloads"("business_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_downloads" ADD CONSTRAINT "workspace_downloads_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_downloads_expiry" ON "workspace_downloads" USING btree ("business_id","expires_at");