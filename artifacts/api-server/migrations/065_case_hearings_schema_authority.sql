-- Migration 065: case_hearings schema authority
--
-- The cases API reads and writes case_hearings, but no prior migration creates
-- the table. The only CREATE is a lab fixture. This migration owns the table.
-- case_id is TEXT to match cases.id, including legacy non-UUID keys.
-- No validating FK: do not invent a constraint the rest of the case graph lacks.
-- RLS is fail-closed on office_id. Idempotent.

BEGIN;

CREATE TABLE IF NOT EXISTS case_hearings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  hearing_date TIMESTAMPTZ NOT NULL,
  court_room TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled',
  notes TEXT,
  outcome TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  case_id_udt TEXT;
  office_id_udt TEXT;
BEGIN
  SELECT c.udt_name INTO case_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'case_hearings' AND c.column_name = 'case_id';

  SELECT c.udt_name INTO office_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'case_hearings' AND c.column_name = 'office_id';

  IF case_id_udt IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION '065_case_hearings: BLOCK — case_hearings.case_id type is %, expected text', case_id_udt;
  END IF;
  IF office_id_udt IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION '065_case_hearings: BLOCK — case_hearings.office_id type is %, expected text', office_id_udt;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_case_hearings_case ON case_hearings (case_id, office_id);
CREATE INDEX IF NOT EXISTS idx_case_hearings_upcoming ON case_hearings (office_id, hearing_date) WHERE status <> 'cancelled';

ALTER TABLE case_hearings ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_hearings FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  existing_qual TEXT;
BEGIN
  SELECT p.qual INTO existing_qual
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename = 'case_hearings'
    AND p.policyname = 'zta_tenant_isolation_case_hearings';

  IF existing_qual IS NULL THEN
    CREATE POLICY zta_tenant_isolation_case_hearings ON case_hearings
      USING (office_id = NULLIF(current_setting('app.current_tenant', true), ''));
  ELSIF existing_qual !~* 'office_id' OR existing_qual !~* 'current_setting' THEN
    RAISE EXCEPTION '065_case_hearings: BLOCK — incompatible zta policy; no DROP POLICY';
  END IF;

  SELECT p.qual INTO existing_qual
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename = 'case_hearings'
    AND p.policyname = 'vault_tenant_isolation';

  IF existing_qual IS NULL THEN
    CREATE POLICY vault_tenant_isolation ON case_hearings
      FOR ALL USING (
        office_id::text = NULLIF(current_setting('app.current_tenant', true), '')
        OR current_setting('app.bypass_rls', true) = 'on'
      );
  ELSIF existing_qual !~* 'office_id' OR existing_qual !~* 'current_setting' THEN
    RAISE EXCEPTION '065_case_hearings: BLOCK — incompatible vault policy; no DROP POLICY';
  END IF;
END $$;

COMMIT;
