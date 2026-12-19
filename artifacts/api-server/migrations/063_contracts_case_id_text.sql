-- Migration 063: contracts.case_id follows cases.id (TEXT)
--
-- cases.id is TEXT and may be UUID-shaped or a legacy non-UUID key.
-- contracts.case_id was UUID, so a bound case id failed with
-- "operator does not exist: uuid = text" and non-UUID cases could not be linked.
--
-- Convert UUID → TEXT with the exact uuid text form. Do not remap or drop rows.
-- A partial contracts table may exist without case_id because 003 uses
-- CREATE TABLE IF NOT EXISTS. Add the TEXT column in that case; do not invent links.
-- No validating FK: historical contracts may reference missing cases.
-- Idempotent. Do not rewrite earlier migrations.

BEGIN;

DO $$
DECLARE
  case_id_udt TEXT;
  cases_id_udt TEXT;
  kept BIGINT;
BEGIN
  IF to_regclass('public.contracts') IS NULL THEN
    RAISE EXCEPTION '063_contracts_case_id: BLOCK — public.contracts missing';
  END IF;
  IF to_regclass('public.cases') IS NULL THEN
    RAISE EXCEPTION '063_contracts_case_id: BLOCK — public.cases missing';
  END IF;

  SELECT c.udt_name INTO cases_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'cases' AND c.column_name = 'id';

  IF cases_id_udt IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION '063_contracts_case_id: BLOCK — cases.id type is %, expected text', cases_id_udt;
  END IF;

  SELECT c.udt_name INTO case_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'contracts' AND c.column_name = 'case_id';

  SELECT COUNT(*) INTO kept FROM contracts;

  IF case_id_udt IS NULL THEN
    ALTER TABLE contracts ADD COLUMN case_id TEXT;
    case_id_udt := 'text';
    RAISE NOTICE '063_contracts_case_id: added missing contracts.case_id TEXT; existing rows kept with NULL case_id';
  END IF;

  IF case_id_udt = 'uuid' THEN
    ALTER TABLE contracts
      ALTER COLUMN case_id TYPE TEXT
      USING CASE WHEN case_id IS NULL THEN NULL ELSE case_id::text END;
  ELSIF case_id_udt <> 'text' THEN
    RAISE EXCEPTION '063_contracts_case_id: BLOCK — contracts.case_id type is %, expected uuid or text', case_id_udt;
  END IF;

  IF (SELECT COUNT(*) FROM contracts) <> kept THEN
    RAISE EXCEPTION '063_contracts_case_id: BLOCK — contract row count changed';
  END IF;

  RAISE NOTICE '063_contracts_case_id: contracts.case_id is TEXT; rows preserved=%', kept;
END $$;

CREATE INDEX IF NOT EXISTS idx_contracts_case_office ON contracts (case_id, office_id);

COMMIT;
