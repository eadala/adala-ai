-- 073: portal tokens created by the store webhook omitted office_id.
-- Public portal reads set the tenant from that column. Backfill only when the
-- case already has an office. Re-apply is a no-op for rows already filled.

UPDATE client_portal_tokens AS token
SET office_id = owned.office_id
FROM cases AS owned
WHERE token.case_id = owned.id
  AND token.office_id IS NULL
  AND owned.office_id IS NOT NULL;
