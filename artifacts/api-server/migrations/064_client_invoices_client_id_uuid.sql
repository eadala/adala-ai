-- Migration 064: client_invoices.client_id follows clients.id (UUID)
--
-- Inspect every stored client_id before conversion.
-- NULL stays NULL. A non-null value that PostgreSQL cannot cast to uuid
-- blocks the migration. Compatibility uses pg_input_is_valid, not a regex.
-- Never delete, remap, or invent client identifiers.
-- Idempotent. Do not rewrite earlier migrations.

BEGIN;

DO $$
DECLARE
  client_id_udt TEXT;
  clients_id_udt TEXT;
  invalid_count BIGINT := 0;
  kept BIGINT;
BEGIN
  IF to_regclass('public.client_invoices') IS NULL THEN
    RAISE EXCEPTION '064_client_invoices_client_id: BLOCK — public.client_invoices missing';
  END IF;
  IF to_regclass('public.clients') IS NULL THEN
    RAISE EXCEPTION '064_client_invoices_client_id: BLOCK — public.clients missing';
  END IF;

  SELECT c.udt_name INTO clients_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'clients' AND c.column_name = 'id';

  IF clients_id_udt IS DISTINCT FROM 'uuid' THEN
    RAISE EXCEPTION '064_client_invoices_client_id: BLOCK — clients.id type is %, expected uuid', clients_id_udt;
  END IF;

  SELECT c.udt_name INTO client_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'client_invoices' AND c.column_name = 'client_id';

  IF client_id_udt IS NULL THEN
    RAISE EXCEPTION '064_client_invoices_client_id: BLOCK — client_invoices.client_id missing';
  END IF;

  SELECT COUNT(*) INTO kept FROM client_invoices;

  IF client_id_udt = 'text' OR client_id_udt = 'varchar' THEN
    SELECT COUNT(*) INTO invalid_count
    FROM client_invoices
    WHERE client_id IS NOT NULL
      AND btrim(client_id) <> ''
      AND NOT pg_input_is_valid(client_id, 'uuid');

    IF invalid_count > 0 THEN
      RAISE EXCEPTION
        '064_client_invoices_client_id: BLOCK — % non-null client_id values are not valid PostgreSQL uuid input; rows preserved, conversion refused',
        invalid_count;
    END IF;

    IF EXISTS (
      SELECT 1 FROM client_invoices
      WHERE client_id IS NOT NULL AND btrim(client_id) = ''
    ) THEN
      RAISE EXCEPTION
        '064_client_invoices_client_id: BLOCK — blank client_id values present; rows preserved, conversion refused';
    END IF;

    ALTER TABLE client_invoices
      ALTER COLUMN client_id TYPE UUID
      USING CASE
        WHEN client_id IS NULL THEN NULL
        ELSE client_id::uuid
      END;
  ELSIF client_id_udt <> 'uuid' THEN
    RAISE EXCEPTION '064_client_invoices_client_id: BLOCK — client_invoices.client_id type is %, expected text or uuid', client_id_udt;
  END IF;

  IF (SELECT COUNT(*) FROM client_invoices) <> kept THEN
    RAISE EXCEPTION '064_client_invoices_client_id: BLOCK — invoice row count changed';
  END IF;

  RAISE NOTICE '064_client_invoices_client_id: client_id is UUID; rows preserved=%', kept;
END $$;

COMMIT;
