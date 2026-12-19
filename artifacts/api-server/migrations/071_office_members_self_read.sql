-- 071: office membership must be readable before the office tenant is known.
-- Fail-closed vault policy matches office_id to app.current_tenant.
-- Tenant resolution looks up office_members by the authenticated user first.
-- This SELECT policy exposes only that user's own membership rows.

DO $$
BEGIN
  IF to_regclass('public.office_members') IS NULL THEN
    RAISE NOTICE '071_office_members_self_read: office_members missing, skip';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'office_members'
      AND policyname = 'office_members_self_read'
  ) THEN
    CREATE POLICY office_members_self_read ON office_members
      FOR SELECT
      USING (user_id = nullif(current_setting('app.current_user_id', true), ''));
  END IF;
END $$;
