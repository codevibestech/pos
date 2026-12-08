CREATE TABLE "workspace_commands" (
	"mutation_id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"command" jsonb NOT NULL,
	"receipt" jsonb NOT NULL,
	"completed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspace_commands" ADD CONSTRAINT "workspace_commands_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_commands_scope" ON "workspace_commands" USING btree ("business_id","user_id","device_id");