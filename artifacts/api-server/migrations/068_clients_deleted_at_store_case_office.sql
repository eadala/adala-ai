-- Migration 068: own clients.deleted_at and restore store-case office ownership
--
-- Client reads, soft-delete, and case creation already use clients.deleted_at.
-- The migrated catalog did not define that column, so a database that had not
-- run the runtime ALTER failed with: column "deleted_at" does not exist.
--
-- Store checkout wrote the office id into cases.created_by and left
-- cases.office_id null. Office-scoped case reads and portal links use office_id.
-- Backfill only store cases whose created_by matches a known office id.
-- Do not treat created_by as an office id for ordinary cases.
--
-- Idempotent. Do not rewrite earlier migrations.

BEGIN;

ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

UPDATE cases c
SET office_id = c.created_by
WHERE c.office_id IS NULL
  AND c.source = 'store'
  AND c.created_by IS NOT NULL
  AND (
    EXISTS (
      SELECT 1 FROM office_registry r
      WHERE r.id = c.created_by
    )
    OR EXISTS (
      SELECT 1 FROM office_page op
      WHERE op.id::text = c.created_by
    )
  );

COMMIT;
