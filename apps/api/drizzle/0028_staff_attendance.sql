CREATE TABLE "payroll_staff" (
	"id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"staff_type" text NOT NULL,
	"enrolled_on" date NOT NULL,
	"inactive_on" date,
	"pay" jsonb NOT NULL,
	"version" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	CONSTRAINT "payroll_staff_business_id_id_pk" PRIMARY KEY("business_id","id"),
	CONSTRAINT "payroll_staff_business_phone_key" UNIQUE("business_id","phone")
);
--> statement-breakpoint
CREATE TABLE "staff_attendance" (
	"business_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"date" date NOT NULL,
	"code" text,
	"check_in" text,
	"check_out" text,
	"overtime_minutes" integer NOT NULL,
	"version" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	CONSTRAINT "staff_attendance_business_id_staff_id_date_pk" PRIMARY KEY("business_id","staff_id","date")
);
--> statement-breakpoint
CREATE TABLE "staff_attendance_settings" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"settings" jsonb NOT NULL,
	"version" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_user_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payroll_staff" ADD CONSTRAINT "payroll_staff_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_staff" ADD CONSTRAINT "payroll_staff_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_business_id_staff_id_payroll_staff_business_id_id_fk" FOREIGN KEY ("business_id","staff_id") REFERENCES "public"."payroll_staff"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance_settings" ADD CONSTRAINT "staff_attendance_settings_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance_settings" ADD CONSTRAINT "staff_attendance_settings_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payroll_staff_business_name_idx" ON "payroll_staff" USING btree ("business_id","name","id");
--> statement-breakpoint
ALTER TABLE "payroll_staff" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "payroll_staff" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "payroll_staff_tenant" ON "payroll_staff"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "staff_attendance" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "staff_attendance" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "staff_attendance_tenant" ON "staff_attendance"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "staff_attendance_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "staff_attendance_settings" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "staff_attendance_settings_tenant" ON "staff_attendance_settings"
  USING (business_id = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.business_id', true), '')::uuid);
