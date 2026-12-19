/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars -- pre-existing lint debt; pagination touch-up */
import { requireAuth, requireAuthWithTenant } from "../../middlewares/requireAuth";
import { Router } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { listPageEnvelope, resolveDualModePaging } from "../../lib/paginationSafety";

const router = Router();

function rowsOf(result: any): any[] {
  return Array.isArray(result) ? result : (result?.rows ?? []);
}

const DB_UNAVAILABLE = "تعذر تحميل التذكيرات الآن";
const DB_WRITE_FAILED = "تعذر حفظ التذكير الآن";

function reminderId(raw: string): number | null {
  if (!/^[0-9]+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function ensureTable() {
  /* Compatibility for databases that have not applied migration 062 yet.
     Creates the TEXT case_id shape and converts legacy INTEGER values exactly.
     Does not remap or delete orphan case links.
     A migrated database already has this shape. The application role may not
     own reminders, and ALTER then fails even though the list query is valid. */
  const ready = await db.execute(sql`
    SELECT
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'reminders'
          AND column_name = 'case_id' AND data_type = 'text'
      ) AS case_id_text,
      COALESCE((
        SELECT c.relrowsecurity AND c.relforcerowsecurity
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = 'reminders'
      ), false) AS rls_forced,
      EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'reminders'
          AND policyname = 'zta_tenant_isolation_reminders'
      ) AS policy_present
  `) as { rows?: Array<{ case_id_text: boolean; rls_forced: boolean; policy_present: boolean }> };
  const shape = ready.rows?.[0];
  if (shape?.case_id_text && shape.rls_forced && shape.policy_present) return;

  await db.execute(sql`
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
    )
  `);
  /* cases.id is TEXT. INTEGER case_id makes the list join fail with
     "operator does not exist: text = integer", and sqlAll used to hide that
     error as an empty page. Convert in place; do not invent UUID mappings. */
  await db.execute(sql`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'reminders'
          AND column_name = 'case_id'
          AND udt_name IN ('int4', 'int8')
      ) THEN
        ALTER TABLE reminders
          ALTER COLUMN case_id TYPE TEXT
          USING CASE WHEN case_id IS NULL THEN NULL ELSE case_id::text END;
      END IF;
    END $$;
  `);
  await db.execute(sql`ALTER TABLE reminders ENABLE ROW LEVEL SECURITY`);
  await db.execute(sql`ALTER TABLE reminders FORCE ROW LEVEL SECURITY`);
  await db.execute(sql`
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
        RAISE EXCEPTION 'reminders: BLOCK — incompatible zta policy; no DROP POLICY';
      END IF;
    END $$;
  `);
}

async function sqlAll(q: any) {
  const r = await db.execute(q) as any;
  return rowsOf(r);
}
async function sqlOne(q: any) {
  const rows = await sqlAll(q);
  return rows[0] ?? null;
}

async function ownedCaseId(tenantId: string, caseId: unknown): Promise<string | null | undefined> {
  if (caseId == null || caseId === "") return null;
  const caseKey = String(caseId).trim();
  if (!caseKey) return null;
  const row = await sqlOne(sql`
    SELECT id
    FROM cases
    WHERE id = ${caseKey}
      AND office_id = ${tenantId}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  return row?.id ? String(row.id) : undefined;
}

router.get("/reminders", requireAuthWithTenant, async (req, res) => {
  await ensureTable();
  try {
    const tenantId = (req as any).tenantId;
    const { done } = req.query;
    const { paginated, page, limit, offset } = resolveDualModePaging(req.query, 50);
    const doneCond =
      done === "true" ? sql`AND r.done = true` : done === "false" ? sql`AND r.done = false` : sql``;
    const rows = await sqlAll(sql`
      SELECT r.*, c.title as case_title
      FROM reminders r
      LEFT JOIN cases c
        ON c.id = r.case_id
       AND c.office_id = r.office_id
      WHERE r.office_id = ${tenantId}
        ${doneCond}
      ORDER BY r.done ASC, r.due_date ASC NULLS LAST, r.created_at DESC, r.id DESC
      LIMIT ${limit} OFFSET ${offset}
    `);
    if (!paginated) return res.json(rows);
    const countRow = await sqlOne(sql`
      SELECT COUNT(*)::int AS total
      FROM reminders r
      WHERE r.office_id = ${tenantId}
        ${doneCond}
    `);
    res.json(listPageEnvelope(rows, Number(countRow?.total ?? 0), page, limit));
  } catch { res.status(500).json({ error: DB_UNAVAILABLE }); }
});

router.get("/reminders/count", requireAuthWithTenant, async (req, res) => {
  await ensureTable();
  try {
    const tenantId = (req as any).tenantId;
    const row = await sqlOne(sql`
      SELECT COUNT(*)::int as count
      FROM reminders
      WHERE office_id = ${tenantId} AND done = false
        AND (due_date IS NULL OR due_date >= CURRENT_DATE - INTERVAL '1 day')
    `);
    res.json({ count: row?.count ?? 0 });
  } catch { res.status(500).json({ error: DB_UNAVAILABLE }); }
});

router.post("/reminders", requireAuthWithTenant, async (req, res) => {
  await ensureTable();
  try {
    const tenantId = (req as any).tenantId;
    const userId   = (req as any).userId;
    const { title, body, dueDate, dueTime, priority, category, caseId } = req.body;
    if (!title || !String(title).trim()) {
      res.status(400).json({ error: "العنوان مطلوب" });
      return;
    }
    const provenCaseId = await ownedCaseId(tenantId, caseId);
    if (provenCaseId === undefined) {
      res.status(404).json({ error: "القضية غير موجودة" });
      return;
    }
    const row = await sqlOne(sql`
      INSERT INTO reminders (office_id, title, body, due_date, due_time, priority, category, case_id, created_by)
      VALUES (${tenantId}, ${String(title).trim()}, ${body ?? null}, ${dueDate ?? null}, ${dueTime ?? null},
              ${priority ?? "medium"}, ${category ?? "general"}, ${provenCaseId}, ${userId ?? null})
      RETURNING *
    `);
    if (!row) { res.status(500).json({ error: DB_WRITE_FAILED }); return; }
    res.json(row);
  } catch { res.status(500).json({ error: DB_WRITE_FAILED }); }
});

router.patch("/reminders/:id", requireAuthWithTenant, async (req, res) => {
  await ensureTable();
  try {
    const tenantId = (req as any).tenantId;
    const { id } = req.params as Record<string, string>;
    const reminderKey = reminderId(String(id));
    if (reminderKey == null) { res.status(400).json({ error: "معرّف التذكير غير صالح" }); return; }
    const { title, body, dueDate, dueTime, priority, category, done, caseId } = req.body;
    const caseProvided = Object.prototype.hasOwnProperty.call(req.body ?? {}, "caseId");
    let provenCaseId: string | null = null;
    if (caseProvided) {
      const owned = await ownedCaseId(tenantId, caseId);
      if (owned === undefined) {
        res.status(404).json({ error: "القضية غير موجودة" });
        return;
      }
      provenCaseId = owned;
    }
    const row = caseProvided
      ? await sqlOne(sql`
          UPDATE reminders SET
            title    = COALESCE(${title ?? null}, title),
            body     = COALESCE(${body ?? null}, body),
            due_date = COALESCE(${dueDate ?? null}::date, due_date),
            due_time = COALESCE(${dueTime ?? null}, due_time),
            priority = COALESCE(${priority ?? null}, priority),
            category = COALESCE(${category ?? null}, category),
            done     = COALESCE(${done ?? null}, done),
            case_id  = ${provenCaseId}
          WHERE id = ${reminderKey} AND office_id = ${tenantId}
          RETURNING *
        `)
      : await sqlOne(sql`
          UPDATE reminders SET
            title    = COALESCE(${title ?? null}, title),
            body     = COALESCE(${body ?? null}, body),
            due_date = COALESCE(${dueDate ?? null}::date, due_date),
            due_time = COALESCE(${dueTime ?? null}, due_time),
            priority = COALESCE(${priority ?? null}, priority),
            category = COALESCE(${category ?? null}, category),
            done     = COALESCE(${done ?? null}, done)
          WHERE id = ${reminderKey} AND office_id = ${tenantId}
          RETURNING *
        `);
    if (!row) { res.status(404).json({ error: "التذكير غير موجود" }); return; }
    res.json(row);
  } catch { res.status(500).json({ error: DB_WRITE_FAILED }); }
});

router.delete("/reminders/:id", requireAuthWithTenant, async (req, res) => {
  await ensureTable();
  try {
    const tenantId = (req as any).tenantId;
    const reminderKey = reminderId(String(req.params.id));
    if (reminderKey == null) { res.status(400).json({ error: "معرّف التذكير غير صالح" }); return; }
    const deleted = await sqlOne(sql`
      DELETE FROM reminders
      WHERE id = ${reminderKey} AND office_id = ${tenantId}
      RETURNING id
    `);
    if (!deleted) { res.status(404).json({ error: "التذكير غير موجود" }); return; }
    res.json({ ok: true });
  } catch { res.status(500).json({ error: DB_WRITE_FAILED }); }
});

export default router;
