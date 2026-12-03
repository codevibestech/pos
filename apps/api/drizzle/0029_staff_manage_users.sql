ALTER TABLE "payroll_staff" ALTER COLUMN "pay" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_staff" ADD COLUMN "managed_user_id" uuid;--> statement-breakpoint
ALTER TABLE "payroll_staff" ADD CONSTRAINT "payroll_staff_managed_user_id_users_id_fk" FOREIGN KEY ("managed_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_staff" ADD CONSTRAINT "payroll_staff_business_managed_user_key" UNIQUE("business_id","managed_user_id");--> statement-breakpoint
-- The role change and the attendance entry commit together. FORCE RLS stays on.
CREATE FUNCTION public.sync_managed_staff(member public.memberships, enabled boolean, effective_at timestamptz)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  prior_tenant text := current_setting('app.business_id', true);
  effective_day date := (effective_at AT TIME ZONE 'Asia/Kolkata')::date;
  identity_phone text;
  identity_name text;
BEGIN
  IF enabled THEN
    SELECT u.phone, left(coalesce(nullif(btrim(member.display_name), ''), nullif(btrim(u.name), ''), u.phone), 200)
    INTO identity_phone, identity_name
    FROM public.users u WHERE u.id = member.user_id;
    IF NOT FOUND THEN
      RETURN;
    END IF;
  END IF;

  PERFORM set_config('app.business_id', member.business_id::text, true);
  IF enabled THEN
    UPDATE public.payroll_staff
    SET inactive_on = NULL, version = version + 1, updated_at = effective_at,
        updated_by_user_id = member.user_id
    WHERE business_id = member.business_id AND managed_user_id = member.user_id AND inactive_on IS NOT NULL;

    IF NOT EXISTS (
      SELECT 1 FROM public.payroll_staff
      WHERE business_id = member.business_id AND managed_user_id = member.user_id
    ) THEN
      -- Link a matching manual record and preserve its id, pay, and history.
      INSERT INTO public.payroll_staff (
        id, business_id, name, phone, staff_type, enrolled_on, managed_user_id,
        version, updated_at, updated_by_user_id
      )
      VALUES (
        CASE WHEN EXISTS (
          SELECT 1 FROM public.payroll_staff WHERE business_id = member.business_id AND id = member.id
        ) THEN gen_random_uuid() ELSE member.id END,
        member.business_id, identity_name, identity_phone, 'Staff', effective_day,
        member.user_id, 1, effective_at, member.user_id
      )
      ON CONFLICT ON CONSTRAINT payroll_staff_business_phone_key
      DO UPDATE SET managed_user_id = excluded.managed_user_id, inactive_on = NULL,
        version = payroll_staff.version + 1, updated_at = excluded.updated_at,
        updated_by_user_id = excluded.updated_by_user_id
      WHERE payroll_staff.managed_user_id IS NULL;
    END IF;
  ELSE
    UPDATE public.payroll_staff
    SET inactive_on = greatest(enrolled_on, effective_day),
        version = version + 1, updated_at = effective_at, updated_by_user_id = member.user_id
    WHERE business_id = member.business_id AND managed_user_id = member.user_id
      AND pay IS NULL AND inactive_on IS NULL;
  END IF;
  PERFORM set_config('app.business_id', coalesce(prior_tenant, ''), true);
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.sync_managed_staff_on_membership_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  was_staff boolean := false;
  is_staff boolean := false;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    was_staff := OLD.role = 'staff' AND OLD.revoked_at IS NULL;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    is_staff := NEW.role = 'staff' AND NEW.revoked_at IS NULL;
  END IF;
  IF is_staff AND NOT was_staff THEN
    PERFORM public.sync_managed_staff(NEW, true, statement_timestamp());
  ELSIF was_staff AND NOT is_staff THEN
    PERFORM public.sync_managed_staff(OLD, false, statement_timestamp());
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER sync_managed_staff_on_membership_change
AFTER INSERT OR UPDATE OF role, revoked_at OR DELETE ON public.memberships
FOR EACH ROW EXECUTE FUNCTION public.sync_managed_staff_on_membership_change();
--> statement-breakpoint
DO $$
DECLARE
  member_row public.memberships%ROWTYPE;
BEGIN
  FOR member_row IN SELECT * FROM public.memberships WHERE role = 'staff' AND revoked_at IS NULL
  LOOP
    PERFORM public.sync_managed_staff(member_row, true, member_row.created_at);
  END LOOP;
END;
$$;
