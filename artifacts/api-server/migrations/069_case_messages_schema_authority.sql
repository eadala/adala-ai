-- Migration 069: case_messages schema authority
--
-- Case team chat reads and writes case_messages, but no prior migration
-- creates the table. This migration owns it.
-- case_id and office_id are TEXT to match cases.id and cases.office_id.
-- No validating FK: do not invent a constraint the rest of the case graph lacks.
-- RLS is fail-closed on office_id. Idempotent.

BEGIN;

CREATE TABLE IF NOT EXISTS case_messages (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  sender_id TEXT,
  sender_name TEXT,
  body TEXT NOT NULL,
  msg_type TEXT NOT NULL DEFAULT 'internal',
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  case_id_udt TEXT;
  office_id_udt TEXT;
BEGIN
  SELECT c.udt_name INTO case_id_udt
    FROM information_schema.columns c
   WHERE c.table_schema = 'public' AND c.table_name = 'case_messages' AND c.column_name = 'case_id';

  SELECT c.udt_name INTO office_id_udt
    FROM information_schema.columns c
   WHERE c.table_schema = 'public' AND c.table_name = 'case_messages' AND c.column_name = 'office_id';

  IF case_id_udt IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION '069_case_messages: BLOCK — case_messages.case_id type is %, expected text', case_id_udt;
  END IF;
  IF office_id_udt IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION '069_case_messages: BLOCK — case_messages.office_id type is %, expected text', office_id_udt;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_case_messages_case_office
  ON case_messages (case_id, office_id, created_at);

ALTER TABLE case_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_messages FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  existing_qual TEXT;
BEGIN
  SELECT p.qual INTO existing_qual
    FROM pg_policies p
   WHERE p.schemaname = 'public'
     AND p.tablename = 'case_messages'
     AND p.policyname = 'zta_tenant_isolation_case_messages';

  IF existing_qual IS NULL THEN
    CREATE POLICY zta_tenant_isolation_case_messages ON case_messages
      USING (office_id = NULLIF(current_setting('app.current_tenant', true), ''));
  ELSIF existing_qual !~* 'office_id' OR existing_qual !~* 'current_setting' THEN
    RAISE EXCEPTION '069_case_messages: BLOCK — incompatible zta policy; no DROP POLICY';
  END IF;

  SELECT p.qual INTO existing_qual
    FROM pg_policies p
   WHERE p.schemaname = 'public'
     AND p.tablename = 'case_messages'
     AND p.policyname = 'vault_tenant_isolation';

  IF existing_qual IS NULL THEN
    CREATE POLICY vault_tenant_isolation ON case_messages
      FOR ALL USING (
        office_id::text = NULLIF(current_setting('app.current_tenant', true), '')
        OR current_setting('app.bypass_rls', true) = 'on'
      );
  ELSIF existing_qual !~* 'office_id' OR existing_qual !~* 'current_setting' THEN
    RAISE EXCEPTION '069_case_messages: BLOCK — incompatible vault policy; no DROP POLICY';
  END IF;
END $$;

COMMIT;
