-- Migration 067: client_case_links.client_id may store an office clients.id
--
-- clients.id is UUID. client_case_links.client_id is TEXT and, after Migration
-- 038, is constrained to client_accounts.id. Office case creation links the
-- office client id, which that foreign key rejects. Portal links continue to
-- store client_accounts.id in the same TEXT column. One foreign key cannot
-- reference both identity spaces.
--
-- Drop only client_case_links_client_id_fkey. Keep the unique (client_id, case_id)
-- key, existing rows, and the client_sessions foreign key. Do not remap ids.
-- Idempotent. Do not rewrite Migration 038.
-- A later replay of 038 recreates the portal foreign key. Re-apply 067 after
-- that replay. Once office client ids are stored, a 038 replay fails closed
-- with ORPHAN_FK until 067 is applied again.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.client_case_links') IS NULL THEN
    RAISE EXCEPTION '067_client_case_links_office_client_id: BLOCK — public.client_case_links missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.client_case_links'::regclass
      AND conname = 'client_case_links_client_id_fkey'
      AND contype = 'f'
  ) THEN
    ALTER TABLE client_case_links
      DROP CONSTRAINT client_case_links_client_id_fkey;
  END IF;
END $$;

COMMIT;
