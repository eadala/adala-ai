-- Migration 066: invoice_payments.invoice_id follows client_invoices.id (TEXT)
--
-- client_invoices.id is TEXT from Migration 003, including legacy non-UUID keys.
-- Migration 037 stored invoice_payments.invoice_id as UUID, so a text invoice id
-- failed with "invalid input syntax for type uuid" or "operator does not exist:
-- uuid = text".
--
-- Convert UUID → TEXT with the exact uuid text form. Do not remap, drop, or
-- invent payment or invoice identifiers. A missing invoice_id column is added
-- as TEXT; existing payment rows keep a NULL invoice_id rather than a fabricated
-- link. No validating FK: historical payments may reference missing invoices.
-- Idempotent. Do not rewrite earlier migrations.
-- A fresh apply of 037 still creates invoice_id as UUID. This migration then
-- converts that UUID column to TEXT. A later replay of 037 and preflight 037
-- accepts that TEXT column and leaves existing payment ids unchanged.

BEGIN;

DO $$
DECLARE
  invoice_id_udt TEXT;
  invoices_id_udt TEXT;
  kept BIGINT;
  rls_on BOOLEAN;
  force_on BOOLEAN;
  policy_count INTEGER;
  policy_snapshot TEXT;
BEGIN
  IF to_regclass('public.invoice_payments') IS NULL THEN
    RAISE EXCEPTION '066_invoice_payments_invoice_id: BLOCK — public.invoice_payments missing';
  END IF;
  IF to_regclass('public.client_invoices') IS NULL THEN
    RAISE EXCEPTION '066_invoice_payments_invoice_id: BLOCK — public.client_invoices missing';
  END IF;

  SELECT c.udt_name INTO invoices_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'client_invoices' AND c.column_name = 'id';

  IF invoices_id_udt IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION '066_invoice_payments_invoice_id: BLOCK — client_invoices.id type is %, expected text', invoices_id_udt;
  END IF;

  SELECT c.udt_name INTO invoice_id_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'invoice_payments' AND c.column_name = 'invoice_id';

  SELECT COUNT(*) INTO kept FROM invoice_payments;

  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO rls_on, force_on
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'invoice_payments';

  SELECT COUNT(*), COALESCE(string_agg(p.policyname || '|' || COALESCE(p.qual, '') || '|' || COALESCE(p.with_check, ''), ',' ORDER BY p.policyname), '')
    INTO policy_count, policy_snapshot
  FROM pg_policies p
  WHERE p.schemaname = 'public' AND p.tablename = 'invoice_payments';

  IF invoice_id_udt IS NULL THEN
    ALTER TABLE invoice_payments ADD COLUMN invoice_id TEXT;
    invoice_id_udt := 'text';
    RAISE NOTICE '066_invoice_payments_invoice_id: added missing invoice_payments.invoice_id TEXT; existing rows kept with NULL invoice_id';
  END IF;

  IF invoice_id_udt = 'uuid' THEN
    ALTER TABLE invoice_payments
      ALTER COLUMN invoice_id TYPE TEXT
      USING CASE WHEN invoice_id IS NULL THEN NULL ELSE invoice_id::text END;
  ELSIF invoice_id_udt <> 'text' THEN
    RAISE EXCEPTION '066_invoice_payments_invoice_id: BLOCK — invoice_payments.invoice_id type is %, expected uuid or text', invoice_id_udt;
  END IF;

  IF (SELECT COUNT(*) FROM invoice_payments) <> kept THEN
    RAISE EXCEPTION '066_invoice_payments_invoice_id: BLOCK — payment row count changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'invoice_payments'
      AND (c.relrowsecurity IS DISTINCT FROM rls_on OR c.relforcerowsecurity IS DISTINCT FROM force_on)
  ) THEN
    RAISE EXCEPTION '066_invoice_payments_invoice_id: BLOCK — invoice_payments RLS flags changed';
  END IF;

  IF (
    SELECT COUNT(*) FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = 'invoice_payments'
  ) <> policy_count
  OR COALESCE((
    SELECT string_agg(p.policyname || '|' || COALESCE(p.qual, '') || '|' || COALESCE(p.with_check, ''), ',' ORDER BY p.policyname)
    FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = 'invoice_payments'
  ), '') <> policy_snapshot THEN
    RAISE EXCEPTION '066_invoice_payments_invoice_id: BLOCK — invoice_payments policy changed';
  END IF;

  RAISE NOTICE '066_invoice_payments_invoice_id: invoice_payments.invoice_id is TEXT; rows preserved=%', kept;
END $$;

CREATE INDEX IF NOT EXISTS idx_inv_payments_invoice ON invoice_payments (invoice_id);

COMMIT;
