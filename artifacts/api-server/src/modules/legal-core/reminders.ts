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

async function ensureTable() {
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
  } catch (e: any) { res.status(500).json({ error: e.message }); }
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
  } catch { res.json({ count: 0 }); }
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
    if (!row) { res.status(500).json({ error: "تعذر حفظ التذكير" }); return; }
    res.json(row);
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.patch("/reminders/:id", requireAuthWithTenant, async (req, res) => {
  await ensureTable();
  try {
    const tenantId = (req as any).tenantId;
    const { id } = req.params as Record<string, string>;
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
          WHERE id = ${parseInt(id)} AND office_id = ${tenantId}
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
          WHERE id = ${parseInt(id)} AND office_id = ${tenantId}
          RETURNING *
        `);
    if (!row) { res.status(404).json({ error: "التذكير غير موجود" }); return; }
    res.json(row);
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.delete("/reminders/:id", requireAuthWithTenant, async (req, res) => {
  await ensureTable();
  try {
    const tenantId = (req as any).tenantId;
    await db.execute(sql`DELETE FROM reminders WHERE id = ${parseInt(String(req.params.id))} AND office_id = ${tenantId}`);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

export default router;
