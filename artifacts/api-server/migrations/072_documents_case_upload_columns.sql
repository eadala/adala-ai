-- 072: case document upload columns used by POST /cases/:id/documents.
-- The migrated documents table had no uploaded_by columns and no id default.

ALTER TABLE documents ADD COLUMN IF NOT EXISTS uploaded_by TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS uploaded_by_name TEXT;
ALTER TABLE documents ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;
