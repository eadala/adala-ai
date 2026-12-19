-- Read-only compatibility preflight for migration 064.
-- Does not ALTER, UPDATE, DELETE, or INSERT.
-- Run against a local or synthetic database. Do not point this at production
-- without separate authorization.
--
-- Usage:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/db/preflight-064-client-id.sql

\echo '064 preflight: client_invoices.client_id compatibility (read-only)'

SELECT
  c.udt_name AS client_id_type,
  (SELECT udt_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clients' AND column_name = 'id') AS clients_id_type
FROM information_schema.columns c
WHERE c.table_schema = 'public'
  AND c.table_name = 'client_invoices'
  AND c.column_name = 'client_id';

SELECT
  COUNT(*) AS invoice_rows,
  COUNT(*) FILTER (WHERE client_id IS NULL) AS null_client_id,
  COUNT(*) FILTER (WHERE client_id IS NOT NULL AND btrim(client_id::text) = '') AS blank_client_id,
  COUNT(*) FILTER (
    WHERE client_id IS NOT NULL
      AND btrim(client_id::text) <> ''
      AND NOT pg_input_is_valid(client_id::text, 'uuid')
  ) AS incompatible_pg_uuid,
  COUNT(*) FILTER (
    WHERE client_id IS NOT NULL
      AND btrim(client_id::text) <> ''
      AND pg_input_is_valid(client_id::text, 'uuid')
  ) AS convertible_pg_uuid
FROM client_invoices;

SELECT
  i.id AS invoice_id,
  i.office_id AS invoice_office_id,
  i.client_id::text AS client_id
FROM client_invoices i
WHERE i.client_id IS NOT NULL
  AND btrim(i.client_id::text) <> ''
  AND NOT pg_input_is_valid(i.client_id::text, 'uuid')
ORDER BY i.id
LIMIT 50;

SELECT COUNT(*) AS orphan_client_refs
FROM client_invoices i
WHERE i.client_id IS NOT NULL
  AND btrim(i.client_id::text) <> ''
  AND CASE
    WHEN pg_input_is_valid(i.client_id::text, 'uuid')
      THEN NOT EXISTS (SELECT 1 FROM clients c WHERE c.id = (i.client_id::text)::uuid)
    ELSE false
  END;

SELECT COUNT(*) AS cross_office_client_refs
FROM client_invoices i
JOIN clients c
  ON CASE
    WHEN pg_input_is_valid(i.client_id::text, 'uuid')
      THEN c.id = (i.client_id::text)::uuid
    ELSE false
  END
WHERE i.client_id IS NOT NULL
  AND i.office_id IS DISTINCT FROM c.office_id;
