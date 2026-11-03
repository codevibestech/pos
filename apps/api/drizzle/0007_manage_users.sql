CREATE TABLE "user_activities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"actor_name" text,
	"actor_role" varchar(16),
	"action" varchar(32) NOT NULL,
	"target_id" uuid NOT NULL,
	"target_type" varchar(16) NOT NULL,
	"target_name" text,
	"previous_role" varchar(16),
	"role" varchar(16),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_invitations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"phone" varchar(20) NOT NULL,
	"display_name" text NOT NULL,
	"email" varchar(254),
	"role" varchar(16) NOT NULL,
	"version" integer NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"accepted_by_user_id" uuid,
	"accepted_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_invitations_version_positive" CHECK ("user_invitations"."version" > 0),
	CONSTRAINT "user_invitations_not_owner" CHECK ("user_invitations"."role" <> 'owner')
);
--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "session_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "email" varchar(254);--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD COLUMN "membership_session_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_activities" ADD CONSTRAINT "user_activities_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_invitations" ADD CONSTRAINT "user_invitations_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_activities_cursor_idx" ON "user_activities" USING btree ("business_id","created_at","id");--> statement-breakpoint
CREATE INDEX "user_invitations_phone_idx" ON "user_invitations" USING btree ("business_id","phone");
--> statement-breakpoint
ALTER TABLE "user_invitations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_invitations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "user_invitations"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);

--> statement-breakpoint
ALTER TABLE "user_activities" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_activities" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "user_activities"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE TRIGGER user_activities_append_only BEFORE UPDATE OR DELETE ON "user_activities"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
