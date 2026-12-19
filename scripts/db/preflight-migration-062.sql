-- Read-only preflight for migration 062. Does not modify data.
\echo '062 preflight: cases.id and reminders.case_id'
SELECT table_name, column_name, udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'cases' AND column_name = 'id')
    OR (table_name = 'reminders' AND column_name = 'case_id')
  )
ORDER BY table_name, column_name;

\echo '062 preflight: reminders presence and orphan case links'
DO $$
DECLARE
  reminder_rows INT := 0;
  orphan_rows INT := 0;
BEGIN
  IF to_regclass('public.reminders') IS NULL THEN
    RAISE NOTICE '062_preflight: reminders absent; migration will create it';
    RETURN;
  END IF;
  SELECT COUNT(*)::int INTO reminder_rows FROM reminders;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'reminders'
      AND column_name = 'case_id' AND udt_name = 'text'
  ) THEN
    SELECT COUNT(*)::int INTO orphan_rows
    FROM reminders r
    WHERE r.case_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM cases c
        WHERE c.id = r.case_id AND c.office_id = r.office_id
      );
  END IF;
  RAISE NOTICE '062_preflight: reminder_rows=% orphan_or_cross_office_case_id_rows=%',
    reminder_rows, orphan_rows;
END $$;
