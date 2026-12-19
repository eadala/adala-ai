import { requireAuth, requireAuthWithTenant } from "../../middlewares/requireAuth";
import { Router } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

const router = Router();

/* ══════════════════════════════════════════════
   Readiness — schema owned by Migration 055
══════════════════════════════════════════════ */
let orgUnitsSchemaReady = false;
async function ensureOrgUnitsSchemaReady() {
  if (orgUnitsSchemaReady) return;
  try {
    const r = await db.execute(sql`
      SELECT to_regclass('public.organization_units') IS NOT NULL AS present
    `) as { rows?: { present?: boolean }[] };
    const row = (Array.isArray(r) ? r[0] : (r?.rows ?? [])[0]) ?? {};
    if (!row.present) {
      console.error("[orgStructure] Migration 055 schema not ready — organization_units missing");
      return;
    }
    orgUnitsSchemaReady = true;
  } catch { /* non-blocking */ }
}

async function sqlAll(q: any): Promise<any[]> {
  try {
    const r = await db.execute(q) as any;
    return Array.isArray(r) ? r : (r?.rows ?? []);
  } catch { return []; }
}
async function sqlOne(q: any): Promise<any> {
  const rows = await sqlAll(q);
  return rows[0] ?? null;
}

/* ══════════════════════════════════════════════
   ROUTES
══════════════════════════════════════════════ */

/* GET all units */
router.get("/org-units", requireAuthWithTenant, async (req, res) => {
  await ensureOrgUnitsSchemaReady();
  const tid = (req as any).tenantId as string;
  try {
    const units = await sqlAll(sql`
      SELECT * FROM organization_units WHERE firm_id = ${tid} ORDER BY created_at ASC
    `);
    res.json(units);
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

/* GET single unit */
router.get("/org-units/:id", requireAuthWithTenant, async (req, res) => {
  await ensureOrgUnitsSchemaReady();
  try {
    const tid = (req as any).tenantId as string;
    const unit = await sqlOne(sql`SELECT * FROM organization_units WHERE id = ${parseInt(String(req.params.id))} AND firm_id = ${tid}`);
    if (!unit) return res.status(404).json({ error: "الوحدة غير موجودة" });
    res.json(unit);
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

/* GET unit stats */
router.get("/org-units/:id/stats", requireAuthWithTenant, async (req, res) => {
  await ensureOrgUnitsSchemaReady();
  const id = parseInt(String(req.params.id));
  const tid = (req as any).tenantId as string;
  try {
    const unit = await sqlOne(sql`SELECT id FROM organization_units WHERE id = ${id} AND firm_id = ${tid}`);
    if (!unit) return res.status(404).json({ error: "الوحدة غير موجودة" });
    /* Records are not assigned to organization units in the migrated schema. */
    res.json({ cases: null, clients: null, contracts: null, invoices: null, revenue: null });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

/* GET dashboard aggregate stats */
router.get("/org-units-dashboard", requireAuthWithTenant, async (req, res) => {
  await ensureOrgUnitsSchemaReady();
  const tid = (req as any).tenantId as string;
  try {
    const [total, active, byType, topUnits] = await Promise.all([
      sqlOne(sql`SELECT COUNT(*)::int as count FROM organization_units WHERE firm_id = ${tid}`),
      sqlOne(sql`SELECT COUNT(*)::int as count FROM organization_units WHERE firm_id = ${tid} AND status = 'active'`),
      sqlAll(sql`SELECT type, COUNT(*)::int as count FROM organization_units WHERE firm_id = ${tid} GROUP BY type ORDER BY count DESC`),
      sqlAll(sql`
        SELECT o.id, o.name, o.type, o.status,
          NULL::int as cases_count,
          NULL::int as clients_count
        FROM organization_units o
        WHERE o.firm_id = ${tid} AND o.status = 'active'
        ORDER BY o.name ASC
        LIMIT 8
      `),
    ]);
    res.json({
      total:    total?.count ?? 0,
      active:   active?.count ?? 0,
      byType,
      topUnits,
    });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

/* POST create unit */
router.post("/org-units", requireAuthWithTenant, async (req, res) => {
  await ensureOrgUnitsSchemaReady();
  try {
    const { name, type, parentId, managerId, managerName, description } = req.body as {
      name: string; type: string; parentId?: number | null;
      managerId?: string; managerName?: string; description?: string;
    };
    if (!name) return res.status(400).json({ error: "اسم الوحدة مطلوب" });
    const tid = (req as any).tenantId as string;

    const unit = await sqlOne(sql`
      INSERT INTO organization_units (firm_id, name, type, parent_id, manager_id, manager_name, description, status)
      VALUES (${tid}, ${name}, ${type ?? 'DEPARTMENT'}, ${parentId ?? null}, ${managerId ?? null}, ${managerName ?? null}, ${description ?? null}, 'active')
      RETURNING *
    `);
    res.status(201).json(unit);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

/* PATCH update unit */
router.patch("/org-units/:id", requireAuthWithTenant, async (req, res) => {
  await ensureOrgUnitsSchemaReady();
  try {
    const tid = (req as any).tenantId as string;
    const { name, type, parentId, managerId, managerName, description, status } = req.body as any;
    const existing = await sqlOne(sql`SELECT id FROM organization_units WHERE id = ${parseInt(String(req.params.id))} AND firm_id = ${tid}`);
    if (!existing) return res.status(404).json({ error: "الوحدة غير موجودة" });

    const unit = await sqlOne(sql`
      UPDATE organization_units SET
        name         = COALESCE(${name ?? null}, name),
        type         = COALESCE(${type ?? null}, type),
        parent_id    = ${parentId !== undefined ? (parentId ?? null) : sql`parent_id`},
        manager_id   = COALESCE(${managerId ?? null}, manager_id),
        manager_name = COALESCE(${managerName ?? null}, manager_name),
        description  = COALESCE(${description ?? null}, description),
        status       = COALESCE(${status ?? null}, status),
        updated_at   = NOW()
      WHERE id = ${parseInt(String(req.params.id))} AND firm_id = ${tid}
      RETURNING *
    `);
    res.json(unit);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

/* PATCH move unit (change parent) */
router.patch("/org-units/:id/move", requireAuthWithTenant, async (req, res) => {
  await ensureOrgUnitsSchemaReady();
  try {
    const tid = (req as any).tenantId as string;
    const { parentId } = req.body as { parentId: number | null };
    const unit = await sqlOne(sql`
      UPDATE organization_units SET parent_id = ${parentId ?? null}, updated_at = NOW()
      WHERE id = ${parseInt(String(req.params.id))} AND firm_id = ${tid} RETURNING *
    `);
    if (!unit) return res.status(404).json({ error: "الوحدة غير موجودة" });
    res.json(unit);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

/* PATCH toggle status */
router.patch("/org-units/:id/status", requireAuthWithTenant, async (req, res) => {
  await ensureOrgUnitsSchemaReady();
  try {
    const tid = (req as any).tenantId as string;
    const { status } = req.body as { status: string };
    const unit = await sqlOne(sql`
      UPDATE organization_units SET status = ${status}, updated_at = NOW()
      WHERE id = ${parseInt(String(req.params.id))} AND firm_id = ${tid} RETURNING *
    `);
    if (!unit) return res.status(404).json({ error: "الوحدة غير موجودة" });
    res.json(unit);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

/* DELETE unit */
router.delete("/org-units/:id", requireAuthWithTenant, async (req, res) => {
  await ensureOrgUnitsSchemaReady();
  try {
    const tid = (req as any).tenantId as string;
    const children = await sqlOne(sql`SELECT id FROM organization_units WHERE parent_id = ${parseInt(String(req.params.id))} AND firm_id = ${tid} LIMIT 1`);
    if (children) return res.status(400).json({ error: "لا يمكن حذف وحدة تحتوي على وحدات فرعية" });

    await db.execute(sql`DELETE FROM organization_units WHERE id = ${parseInt(String(req.params.id))} AND firm_id = ${tid}`);
    res.status(204).end();
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

/* GET users list (for manager selection) */
router.get("/org-units-users", requireAuthWithTenant, async (req, res) => {
  try {
    const tid = (req as any).tenantId as string;
    if (!tid) return res.status(403).json({ error: "مكتب غير محدد" });
    const users = await sqlAll(sql`
      SELECT id, full_name, email, role FROM users
      WHERE office_id = ${tid}
      ORDER BY full_name LIMIT 100
    `);
    res.json(users);
  } catch { res.json([]); }
});

export default router;
