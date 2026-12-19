-- Migration 062: reminders schema authority and cases.id alignment
--
-- reminders is boot-created today. The runtime table stored case_id as INTEGER
-- while cases.id is TEXT. The list join then fails with
-- "operator does not exist: text = integer".
--
-- SAFE convert only:
--   INTEGER/BIGINT → TEXT USING exact case_id::text
-- Never invent UUID mappings. Never NULL or delete orphan case_id values.
-- Validating FK is deferred: legacy integer text and missing cases may exist.
--
-- Apply AFTER 061. Idempotent. Do not rewrite earlier migrations.

BEGIN;

CREATE TABLE IF NOT EXISTS reminders (
  id            SERIAL PRIMARY KEY,
  office_id     TEXT NOT NULL DEFAULT 'default',
  title         TEXT NOT NULL,
  body          TEXT,
  due_date      DATE,
  due_time      TEXT,
  priority      TEXT NOT NULL DEFAULT 'medium',
  category      TEXT NOT NULL DEFAULT 'general',
  case_id       TEXT,
  done          BOOLEAN NOT NULL DEFAULT FALSE,
  created_by    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  case_id_udt TEXT;
  cases_id_udt TEXT;
  orphan_count BIGINT := 0;
BEGIN
  SELECT c.udt_name INTO cases_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'cases'
    AND c.column_name = 'id';

  IF cases_id_udt IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION
      '062_reminders: BLOCK_AND_MANUAL_REVIEW — cases.id udt=%; expected text',
      cases_id_udt;
  END IF;

  SELECT c.udt_name INTO case_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'reminders'
    AND c.column_name = 'case_id';

  IF case_id_udt IS NULL THEN
    RAISE EXCEPTION
      '062_reminders: BLOCK_AND_MANUAL_REVIEW — reminders.case_id missing';
  END IF;

  IF case_id_udt IN ('int4', 'int8') THEN
    ALTER TABLE reminders
      ALTER COLUMN case_id TYPE TEXT
      USING CASE WHEN case_id IS NULL THEN NULL ELSE case_id::text END;
    RAISE NOTICE '062_reminders: converted reminders.case_id % → TEXT (exact ::text)', case_id_udt;
  ELSIF case_id_udt = 'text' THEN
    RAISE NOTICE '062_reminders: ALREADY_CORRECT — reminders.case_id already TEXT';
  ELSE
    RAISE EXCEPTION
      '062_reminders: BLOCK_AND_MANUAL_REVIEW — unexpected reminders.case_id udt=%',
      case_id_udt;
  END IF;

  SELECT COUNT(*) INTO orphan_count
  FROM reminders r
  WHERE r.case_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM cases c
      WHERE c.id = r.case_id
        AND c.office_id = r.office_id
    );

  RAISE NOTICE '062_reminders: orphan_or_cross_office_case_id_rows=% (preserved, not remapped)', orphan_count;
END $$;

CREATE INDEX IF NOT EXISTS idx_reminders_office_due
  ON reminders (office_id, due_date);

ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  existing_qual TEXT;
BEGIN
  SELECT p.qual INTO existing_qual
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename = 'reminders'
    AND p.policyname = 'zta_tenant_isolation_reminders';

  IF existing_qual IS NULL THEN
    CREATE POLICY zta_tenant_isolation_reminders ON reminders
      USING (office_id = NULLIF(current_setting('app.current_tenant', true), ''))
      WITH CHECK (office_id = NULLIF(current_setting('app.current_tenant', true), ''));
  ELSIF existing_qual !~* 'office_id' OR existing_qual !~* 'current_setting' THEN
    RAISE EXCEPTION '062_reminders: BLOCK — incompatible zta policy; no DROP POLICY';
  END IF;
END $$;

COMMIT;
