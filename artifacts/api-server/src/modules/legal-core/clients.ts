/* eslint-disable @typescript-eslint/no-explicit-any -- pre-existing lint debt; pagination touch-up */
import { requireAuthWithTenant, requirePermission } from "../../middlewares/requireAuth";
import { validate } from "../../middlewares/validate";
import { Router } from "express";
import { z } from "zod";
import { db } from "@workspace/db";
import { clientsTable } from "@workspace/db/schema";
import { eq, desc, and } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { eventBus } from "../../core/eventBus";
import { auditLog, auditMeta } from "../../lib/auditLogger";
import { logEndpointError } from "../../lib/endpointErrorLog";
import {
  MAX_PAGE_LIMIT,
  parsePageLimit,
  queryHasPageAndLimit,
} from "../../lib/paginationSafety";

const router = Router();

/* clients.client_account_id owned by Migration 038 — no Runtime ALTER. */
/* deleted_at remains Runtime until a later schema-authority stage. */
db.execute(sql`ALTER TABLE clients ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL`).catch(() => {});

// ── Zod schemas ───────────────────────────────────────────────────────────────
const CreateClientSchema = z.object({
  fullName:   z.string().min(2, "الاسم يجب أن يكون حرفين على الأقل"),
  type:       z.enum(["individual", "company"]).default("individual"),
  email:      z.string().email("بريد إلكتروني غير صحيح").optional().nullable(),
  phone:      z.string().max(20).optional().nullable(),
  nationalId: z.string().max(20).optional().nullable(),
  company:    z.string().max(200).optional().nullable(),
  notes:      z.string().max(2000).optional().nullable(),
  status:     z.enum(["active", "potential", "inactive"]).default("active"),
  source:     z.string().max(50).optional().nullable(),
  tags:       z.array(z.string()).optional().default([]),
});

const UpdateClientSchema = CreateClientSchema.partial();

// ── Unified error helper ──────────────────────────────────────────────────────
function apiErr(res: any, status: number, code: string, message: string) {
  return res.status(status).json({ success: false, error: { code, message } });
}

// ── GET /clients ──────────────────────────────────────────────────────────────
router.get("/clients", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = (req as any).tenantId;
    if (!tenantId) return apiErr(res, 403, "FORBIDDEN", "مكتب غير محدد");

    const paginated = queryHasPageAndLimit(req.query);
    const paging = paginated
      ? parsePageLimit(req.query, 50)
      : { page: 1, limit: 100, offset: 0 };
    const search = req.query.search ? String(req.query.search).toLowerCase() : null;
    const type =
      typeof req.query.type === "string" && req.query.type && req.query.type !== "all"
        ? req.query.type
        : null;
    const status =
      typeof req.query.status === "string" && req.query.status && req.query.status !== "all"
        ? req.query.status
        : null;

    const searchCond = search
      ? sql`AND (LOWER(full_name) LIKE ${"%" + search + "%"} OR LOWER(COALESCE(email,'')) LIKE ${"%" + search + "%"} OR COALESCE(phone,'') LIKE ${"%" + search + "%"} OR LOWER(COALESCE(company,'')) LIKE ${"%" + search + "%"})`
      : sql``;
    const typeCond = type ? sql`AND type = ${type}` : sql``;
    const statusCond = status ? sql`AND status = ${status}` : sql``;

    const [clients, countRow] = await Promise.all([
      db.select().from(clientsTable)
        .where(and(
          eq((clientsTable as any).officeId, tenantId),
          sql`deleted_at IS NULL`,
          search
            ? sql`(LOWER(full_name) LIKE ${"%" + search + "%"} OR LOWER(COALESCE(email,'')) LIKE ${"%" + search + "%"} OR COALESCE(phone,'') LIKE ${"%" + search + "%"} OR LOWER(COALESCE(company,'')) LIKE ${"%" + search + "%"})`
            : sql`true`,
          type ? sql`type = ${type}` : sql`true`,
          status ? sql`status = ${status}` : sql`true`,
        ))
        .orderBy(desc(clientsTable.createdAt))
        .limit(Math.min(paging.limit, MAX_PAGE_LIMIT))
        .offset(paging.offset),
      db.execute(sql`
        SELECT COUNT(*) AS total FROM clients
        WHERE office_id = ${tenantId} AND deleted_at IS NULL
        ${searchCond} ${typeCond} ${statusCond}
      `).then((r: any) => {
        const rows = Array.isArray(r) ? r : (r?.rows ?? []);
        return rows[0];
      }),
    ]);

    const total = Number(countRow?.total ?? 0);

    if (paginated) {
      res.json({
        data: clients,
        total,
        page: paging.page,
        limit: paging.limit,
        pages: Math.max(1, Math.ceil(total / paging.limit)),
      });
    } else {
      res.json(clients);
    }
  } catch (e: any) {
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message } });
  }
});

// ── POST /clients ─────────────────────────────────────────────────────────────
router.post("/clients", requireAuthWithTenant, validate(CreateClientSchema), async (req, res) => {
  try {
    const tenantId = (req as any).tenantId;
    if (!tenantId) return apiErr(res, 403, "FORBIDDEN", "مكتب غير محدد");
    const { fullName, type, email, phone, nationalId, company, notes, status, source, tags } = req.body;

    const [client] = await db.insert(clientsTable).values({
      fullName, type,
      email:      email      ?? null,
      phone:      phone      ?? null,
      nationalId: nationalId ?? null,
      company:    company    ?? null,
      notes:      notes      ?? null,
      status,
      source:     source ?? "direct",
      tags:       tags   ?? [],
      officeId:   tenantId,
    } as any).returning();

    /* Auto-link client_account_id if this email exists in client_accounts */
    if (email) {
      try {
        const caR = await db.execute(sql`SELECT id FROM client_accounts WHERE LOWER(email) = ${email.toLowerCase()} LIMIT 1`);
        const caRow = ((caR as any).rows ?? [])[0];
        if (caRow) {
          await db.execute(sql`UPDATE clients SET client_account_id = ${caRow.id as string} WHERE id = ${String((client as any).id)}::uuid`).catch(() => {});
        }
      } catch { /* non-critical */ }
    }

    /* Stage 16.4 — carry canonical office UUID; listener skips non-UUID */
    eventBus.emit({
      type: "CLIENT_ADDED",
      officeId: tenantId,
      data: { fullName, email, phone, type, company, source, officeId: tenantId },
    }).catch(() => {});

    auditLog({ ...auditMeta(req), action: "create", resource: "client", resourceId: String((client as any)?.id ?? ""), details: `اسم: ${fullName}` }).catch(() => {});
    res.status(201).json(client);
  } catch (e: any) {
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message } });
  }
});

// ── PATCH /clients/:id ────────────────────────────────────────────────────────
router.patch("/clients/:id", requireAuthWithTenant, validate(UpdateClientSchema), async (req, res) => {
  try {
    const tenantId = (req as any).tenantId;
    if (!tenantId) return apiErr(res, 403, "FORBIDDEN", "مكتب غير محدد");
    const { fullName, type, email, phone, nationalId, company, notes, status, source, tags } = req.body;
    const [updated] = await db.update(clientsTable)
      .set({
        ...(fullName   !== undefined && { fullName }),
        ...(type       !== undefined && { type }),
        ...(email      !== undefined && { email }),
        ...(phone      !== undefined && { phone }),
        ...(nationalId !== undefined && { nationalId }),
        ...(company    !== undefined && { company }),
        ...(notes      !== undefined && { notes }),
        ...(status     !== undefined && { status }),
        ...(source     !== undefined && { source }),
        ...(tags       !== undefined && { tags }),
        updatedAt: new Date(),
      })
      .where(and(eq(clientsTable.id, String(req.params.id)), eq((clientsTable as any).officeId, tenantId)))
      .returning();
    if (!updated) return apiErr(res, 404, "NOT_FOUND", "الموكل غير موجود");
    auditLog({
      ...auditMeta(req), action: "update", resource: "client", resourceId: String(req.params.id),
      oldValue: null,
      newValue: { fullName, email, phone, status, type },
    }).catch(() => {});
    res.json(updated);
  } catch (e: any) {
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message } });
  }
});

// ── DELETE /clients/:id (soft delete with active-case guard) ─────────────────
router.delete("/clients/:id", requireAuthWithTenant, requirePermission("clients:delete"), async (req, res) => {
  try {
    const tenantId = (req as any).tenantId;
    if (!tenantId) return apiErr(res, 403, "FORBIDDEN", "مكتب غير محدد");

    const clientId = String(req.params.id);

    /* Fetch client to get full_name for name-based case lookup */
    const clientRows = await db.execute(sql`
      SELECT full_name FROM clients WHERE id = ${clientId}::uuid AND office_id = ${tenantId} LIMIT 1
    `);
    const client: any = ((clientRows as any).rows ?? clientRows)?.[0];
    if (!client) return apiErr(res, 404, "NOT_FOUND", "العميل غير موجود");

    /* Block deletion if client has active (non-closed, non-deleted) cases */
    const activeRows = await db.execute(sql`
      SELECT COUNT(*) AS cnt FROM cases
      WHERE client_name = ${client.full_name}
        AND office_id   = ${tenantId}
        AND status     != 'closed'
        AND deleted_at IS NULL
    `);
    const activeCnt = Number(((activeRows as any).rows ?? activeRows)?.[0]?.cnt ?? 0);
    if (activeCnt > 0) {
      return apiErr(res, 400, "HAS_ACTIVE_CASES",
        `لا يمكن حذف هذا العميل، لديه ${activeCnt} قضية نشطة. أغلق القضايا أولاً أو أرشفها قبل حذف العميل.`);
    }

    /* Soft delete */
    await db.execute(sql`
      UPDATE clients SET deleted_at = NOW()
      WHERE id = ${clientId}::uuid AND office_id = ${tenantId}
    `);
    auditLog({ ...auditMeta(req), action: "soft_delete", resource: "client", resourceId: clientId }).catch(() => {});
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message } });
  }
});

// ── GET /clients/stats ────────────────────────────────────────────────────────
router.get("/clients/stats", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = (req as any).tenantId;
    if (!tenantId) return apiErr(res, 403, "FORBIDDEN", "مكتب غير محدد");
    const all = await db.select().from(clientsTable)
      .where(eq((clientsTable as any).officeId, tenantId));
    res.json({
      total:       all.length,
      active:      all.filter(c => c.status === "active").length,
      potential:   all.filter(c => c.status === "potential").length,
      companies:   all.filter(c => c.type   === "company").length,
      individuals: all.filter(c => c.type   === "individual").length,
    });
  } catch (e: any) {
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message } });
  }
});

// ── GET /clients/:id ──────────────────────────────────────────────────────────
router.get("/clients/:id", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = (req as any).tenantId;
    if (!tenantId) return apiErr(res, 403, "FORBIDDEN", "مكتب غير محدد");
    const [client] = await db.select().from(clientsTable)
      .where(and(eq(clientsTable.id, String(req.params.id)), eq((clientsTable as any).officeId, tenantId)));
    if (!client) return apiErr(res, 404, "NOT_FOUND", "الموكل غير موجود");
    res.json(client);
  } catch (e: any) {
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message } });
  }
});

// ── GET /clients/:id/overview ─────────────────────────────────────────────────
router.get("/clients/:id/overview", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = (req as any).tenantId;
    if (!tenantId) return apiErr(res, 403, "FORBIDDEN", "مكتب غير محدد");
    const { id } = req.params as Record<string, string>;

    const [client] = await db.select().from(clientsTable)
      .where(and(eq(clientsTable.id, id), eq((clientsTable as any).officeId, tenantId)));
    if (!client) return apiErr(res, 404, "NOT_FOUND", "الموكل غير موجود");

    async function safeRows(q: any): Promise<any[]> {
      try {
        const r = await db.execute(q) as any;
        return Array.isArray(r) ? r : (r?.rows ?? []);
      } catch { return []; }
    }

    const accountRows = await db.execute(sql`
      SELECT client_account_id
      FROM clients
      WHERE id = ${id}::uuid AND office_id = ${tenantId}
      LIMIT 1
    `);
    const accountId = String((((accountRows as any).rows ?? [])[0]?.client_account_id as string | null) ?? "");

    const [cases, invoices, contracts, events, messages] = await Promise.all([
      safeRows(sql`
        SELECT c.*
        FROM cases c
        WHERE c.office_id = ${tenantId}
          AND c.deleted_at IS NULL
          AND EXISTS (
            SELECT 1
            FROM client_case_links ccl
            WHERE ccl.case_id = c.id
              AND ccl.office_id = ${tenantId}
              AND (
                ccl.client_id = ${id}
                OR (${accountId} <> '' AND ccl.client_id = ${accountId})
              )
          )
        ORDER BY c.created_at DESC
        LIMIT 20
      `),
      safeRows(sql`SELECT * FROM client_invoices WHERE client_id = ${id}::uuid AND office_id = ${tenantId} ORDER BY created_at DESC LIMIT 20`),
      safeRows(sql`SELECT * FROM contracts WHERE client_id = ${id}::uuid AND office_id = ${tenantId} ORDER BY created_at DESC LIMIT 20`),
      safeRows(sql`SELECT * FROM events WHERE client_id = ${id} AND office_id = ${tenantId} ORDER BY start_at DESC LIMIT 10`),
      safeRows(sql`
        SELECT m.*
        FROM office_messages m
        WHERE m.office_id = ${tenantId}
          AND m.deleted_at IS NULL
          AND m.case_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM client_case_links ccl
            INNER JOIN cases c
              ON c.id = ccl.case_id
             AND c.office_id = ${tenantId}
             AND c.deleted_at IS NULL
            WHERE ccl.case_id = m.case_id
              AND ccl.office_id = ${tenantId}
              AND (
                ccl.client_id = ${id}
                OR (${accountId} <> '' AND ccl.client_id = ${accountId})
              )
          )
        ORDER BY m.created_at DESC
        LIMIT 10
      `),
    ]);

    const paidTotal = invoices
      .filter((i: any) => i.status === "paid")
      .reduce((s: number, i: any) => s + (parseInt(String(i.total ?? 0)) / 100), 0 as number);
    const outstandingTotal = invoices
      .filter((i: any) => i.status !== "paid" && i.status !== "cancelled")
      .reduce((s: number, i: any) => s + (parseInt(String(i.total ?? 0)) / 100), 0 as number);

    const activities = [
      { type: "client_created", date: client.createdAt, label: "تم إضافة الموكل" },
      ...cases.map((c: any) => ({ type: "case_created", date: c.created_at, label: `قضية: ${c.title}` })),
      ...invoices.map((i: any) => ({ type: "invoice_created", date: i.created_at, label: `فاتورة: ${i.invoice_number ?? i.id}` })),
      ...contracts.map((c: any) => ({ type: "contract_created", date: c.created_at, label: `عقد: ${c.title}` })),
      ...events.map((e: any) => ({ type: "event_scheduled", date: e.start_at, label: `موعد: ${e.title}` })),
    ].sort((a, b) => new Date(b.date as any).getTime() - new Date(a.date as any).getTime()).slice(0, 20);

    res.json({
      client, cases, invoices, contracts, events, messages, activities,
      stats: {
        casesCount:       cases.length,
        invoicesCount:    invoices.length,
        contractsCount:   contracts.length,
        paidTotal,
        outstandingTotal,
      },
    });
  } catch (e: any) {
    logEndpointError("GET /api/clients/:id/overview", req, e, { clientId: req.params.id });
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message } });
  }
});

// ── GET /clients/:id/accounting ───────────────────────────────────────────────
router.get("/clients/:id/accounting", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = (req as any).tenantId;
    if (!tenantId) return apiErr(res, 403, "FORBIDDEN", "مكتب غير محدد");
    const { id } = req.params as Record<string, string>;
    const { period = "annual", year = new Date().getFullYear(), month = "1" } = req.query as any;

    const [client] = await db.select().from(clientsTable)
      .where(and(eq(clientsTable.id, id), eq((clientsTable as any).officeId, tenantId)));
    if (!client) return apiErr(res, 404, "NOT_FOUND", "الموكل غير موجود");

    async function safeRows(q: any): Promise<any[]> {
      try {
        const r = await db.execute(q) as any;
        return Array.isArray(r) ? r : (r?.rows ?? []);
      } catch { return []; }
    }

    const y = parseInt(year);
    const m = parseInt(month);
    let startDate: string, endDate: string, label: string;
    if (period === "monthly") {
      startDate = `${y}-${String(m).padStart(2, "0")}-01`;
      const lastDay = new Date(y, m, 0).getDate();
      endDate = `${y}-${String(m).padStart(2, "0")}-${lastDay}`;
      label = `${y}/${String(m).padStart(2, "0")}`;
    } else if (period === "quarterly") {
      const q2 = Math.ceil(m / 3);
      const sm = (q2 - 1) * 3 + 1;
      const em = q2 * 3;
      startDate = `${y}-${String(sm).padStart(2, "0")}-01`;
      endDate = `${y}-${String(em).padStart(2, "0")}-${new Date(y, em, 0).getDate()}`;
      label = `الربع ${q2} - ${y}`;
    } else if (period === "semi") {
      const isFirst = m <= 6;
      startDate = isFirst ? `${y}-01-01` : `${y}-07-01`;
      endDate = isFirst ? `${y}-06-30` : `${y}-12-31`;
      label = isFirst ? `النصف الأول ${y}` : `النصف الثاني ${y}`;
    } else {
      startDate = `${y}-01-01`;
      endDate = `${y}-12-31`;
      label = `سنة ${y}`;
    }

    const invoices = await safeRows(sql`
      SELECT * FROM client_invoices
      WHERE client_id = ${id} AND office_id = ${tenantId}
        AND created_at::date BETWEEN ${startDate}::date AND ${endDate}::date
    `);

    const expenses = await safeRows(sql`
      SELECT * FROM expenses
      WHERE client_id = ${id}
        AND office_id = ${tenantId}
        AND date BETWEEN ${startDate}::date AND ${endDate}::date
    `).catch(() => []);

    const revenue = invoices
      .filter((i: any) => i.status === "paid")
      .reduce((s: number, i: any) => s + (parseInt(String(i.total ?? 0)) / 100), 0 as number);

    const receivables = invoices
      .filter((i: any) => i.status !== "paid" && i.status !== "cancelled")
      .reduce((s: number, i: any) => s + (parseInt(String(i.total ?? 0)) / 100), 0 as number);

    const totalExpenses = (expenses as any[]).reduce((s: number, e: any) => s + (parseFloat(String(e.amount ?? 0))), 0);
    const netProfit = revenue - totalExpenses;

    const monthlyRows = await safeRows(sql`
      SELECT
        EXTRACT(MONTH FROM created_at)::int AS month,
        SUM(CASE WHEN status = 'paid' THEN total ELSE 0 END)::float / 100 AS revenue,
        SUM(CASE WHEN status != 'paid' AND status != 'cancelled' THEN total ELSE 0 END)::float / 100 AS receivables,
        COUNT(*)::int AS count
      FROM client_invoices
      WHERE client_id = ${id} AND office_id = ${tenantId}
        AND EXTRACT(YEAR FROM created_at) = ${y}
      GROUP BY month ORDER BY month
    `);

    const MONTHS_AR = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
    const monthly = MONTHS_AR.map((name, i) => {
      const row = monthlyRows.find((r: any) => parseInt(r.month) === i + 1);
      return {
        name,
        revenue:     parseFloat(String(row?.revenue ?? 0)),
        receivables: parseFloat(String(row?.receivables ?? 0)),
      };
    });

    const byStatus = {
      paid:    invoices.filter((i: any) => i.status === "paid").length,
      overdue: invoices.filter((i: any) => i.status === "overdue").length,
      sent:    invoices.filter((i: any) => i.status === "sent").length,
      draft:   invoices.filter((i: any) => i.status === "draft").length,
    };

    res.json({
      period: { type: period, startDate, endDate, label, year: y },
      accounting: { revenue, receivables, expenses: totalExpenses, netProfit },
      financialStatements: {
        incomeStatement: { revenue, expenses: totalExpenses, netProfit, margin: revenue > 0 ? ((netProfit / revenue) * 100) : 0 },
        balanceSheet: { assets: { cash: revenue, receivables }, totalAssets: revenue + receivables, equity: revenue + receivables - totalExpenses },
        cashFlow: { cashIn: revenue, cashOut: totalExpenses, netCashFlow: revenue - totalExpenses },
      },
      monthly,
      byStatus,
      invoicesCount: invoices.length,
    });
  } catch (e: any) {
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message } });
  }
});

// ── GET /clients/:id/portal-activity ─────────────────────────────────────────
router.get("/clients/:id/portal-activity", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = (req as any).tenantId;
    if (!tenantId) return apiErr(res, 403, "FORBIDDEN", "مكتب غير محدد");
    const id = String(req.params.id);

    /* fetch client email + client_account_id */
    const cRows = await db.execute(sql`
      SELECT email, client_account_id FROM clients WHERE id = ${id}::uuid AND office_id = ${tenantId} LIMIT 1
    `);
    const cl = ((cRows as any).rows ?? [])[0];
    if (!cl) return apiErr(res, 404, "NOT_FOUND", "الموكل غير موجود");

    const email     = (cl.email            as string | null) ?? "";
    const accountId = (cl.client_account_id as string | null) ?? "";

    /* portal account — by stored id first, fall back to email lookup */
    let portalAccount: any = null;
    if (accountId) {
      const r = await db.execute(sql`SELECT id, email, name, email_verified, created_at FROM client_accounts WHERE id = ${accountId} LIMIT 1`);
      portalAccount = ((r as any).rows ?? [])[0] ?? null;
    }
    if (!portalAccount && email) {
      const r = await db.execute(sql`SELECT id, email, name, email_verified, created_at FROM client_accounts WHERE LOWER(email) = ${email.toLowerCase()} LIMIT 1`);
      portalAccount = ((r as any).rows ?? [])[0] ?? null;
    }
    /* if found via email but no stored id, back-fill immediately */
    if (portalAccount && !accountId) {
      db.execute(sql`UPDATE clients SET client_account_id = ${portalAccount.id as string} WHERE id = ${id}::uuid`).catch(() => {});
    }

    /* Case links may store clients.id or the portal account id. */
    const portalAccountId = portalAccount ? String(portalAccount.id) : accountId;
    const caseLinks = await db.execute(sql`
          SELECT ccl.case_id, ccl.portal_token, ccl.office_id, ccl.linked_at,
                 c.title, c.status, c.case_type
          FROM   client_case_links ccl
          INNER JOIN cases c
            ON c.id = ccl.case_id
           AND c.office_id = ${tenantId}
           AND c.deleted_at IS NULL
          WHERE  ccl.office_id = ${tenantId}
            AND (
              ccl.client_id = ${id}
              OR (${portalAccountId} <> '' AND ccl.client_id = ${portalAccountId})
            )
          ORDER BY ccl.linked_at DESC LIMIT 20
        `).then(r => (r as any).rows ?? []).catch(() => []);

    /* store orders (office_orders) by client email — must bind this office */
    const storeOrders = email
      ? await db.execute(sql`
          SELECT id, service_name, total_amount, status, created_at, portal_token, auto_case_id
          FROM   office_orders
          WHERE  LOWER(client_email) = ${email.toLowerCase()}
            AND  office_id::text = ${tenantId}
          ORDER BY created_at DESC LIMIT 10
        `).then(r => (r as any).rows ?? []).catch(() => [])
      : [];

    /* marketplace orders by buyer email + this office */
    const marketplaceOrders = email
      ? await db.execute(sql`
          SELECT id, service_title, amount, status, created_at
          FROM   marketplace_orders
          WHERE  LOWER(buyer_email) = ${email.toLowerCase()} AND seller_id = ${tenantId}
          ORDER BY created_at DESC LIMIT 10
        `).then(r => (r as any).rows ?? []).catch(() => [])
      : [];

    res.json({ portalAccount, caseLinks, storeOrders, marketplaceOrders });
  } catch (e: any) {
    logEndpointError("GET /api/clients/:id/portal-activity", req, e, { clientId: req.params.id });
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message } });
  }
});

export default router;
