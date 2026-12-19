/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars -- pre-existing lint debt; schema authority */
/**
 * Cases Router — واجهة API للقضايا (Architecture: Clean Controller)
 * ──────────────────────────────────────────────────────────────────
 * ✅ thin controller only — business logic في CaseService
 * ✅ tenant scoping in every request
 * ✅ same URL contract as before (backward compatible)
 */

import { Router }                                  from "express";
import { requireAuthWithTenant, requirePermission } from "../../middlewares/requireAuth";
import { validateUpload }                           from "../../lib/uploadGuard";
import { CaseService }                             from "../../case/case.service";
import { CaseTimeline }                            from "../../case/modules/timeline";
import { CaseCommunications }                      from "../../case/modules/communications";
import { CaseTasks }                               from "../../case/modules/tasks";
import { CaseDocuments }                           from "../../case/modules/documents";
import { db }                                      from "@workspace/db";
import { sql }                                     from "drizzle-orm";
import {
  runCaseAutopilot,
  httpStatusForAutopilotTaskCreation,
} from "../../agents/caseAutopilot";
import { auditLog, auditMeta }                      from "../../lib/auditLogger";
import { ListCasesQueryParams, CreateCaseBody, UpdateCaseBody } from "@workspace/api-zod";
import { runAIAnalysis, getLatestInsight, approveAITask, rejectAITask } from "../../case/case.ai";
import { parsePageLimit, queryHasPageAndLimit } from "../../lib/paginationSafety";

const router = Router();

/* ════════════════════════════════════════════════════
   ONE-TIME STARTUP MIGRATIONS
════════════════════════════════════════════════════ */
(async () => {
  /* cases.case_number / court_* / deleted_at / version / idx_uq_cases_office_case_number
     are owned by migration 017_cases_schema.sql — no Runtime DDL for those. */
  const migs = [
    /* clients.deleted_at owned by migration 068 — no Runtime ALTER. */
    /* Performance indexes — plain B-tree on title (no pg_trgm dependency) */
    sql`CREATE INDEX IF NOT EXISTS idx_cases_title ON cases (title)`,
    sql`CREATE INDEX IF NOT EXISTS idx_cases_client_name ON cases (LOWER(client_name))`,
    sql`CREATE INDEX IF NOT EXISTS idx_cases_office_active ON cases (office_id) WHERE deleted_at IS NULL`,

    /* ── Cross-module integration indexes (task indexes live in migration 015) ── */
    /* idx_invoices_case_office / idx_revenues_case_office / idx_expenses_case_office
       owned by Migration 037 — no Runtime CREATE. */
    sql`CREATE INDEX IF NOT EXISTS idx_contracts_case_office   ON contracts (case_id, office_id)`,
    sql`CREATE INDEX IF NOT EXISTS idx_documents_case_office   ON documents (case_id, office_id)`,
    /* idx_events_case_id owned by migration 020 — no Runtime CREATE. */
    /* idx_messages_case_id owned by Migration 020/030 (Stage 22) — no Runtime CREATE. */
    /* idx_convs_case_id owned by migration 020/031 (Stage 23.3B) — no Runtime CREATE. */
    sql`CREATE INDEX IF NOT EXISTS idx_case_hearings_case      ON case_hearings (case_id, office_id)`,
    sql`CREATE INDEX IF NOT EXISTS idx_case_hearings_upcoming  ON case_hearings (office_id, hearing_date) WHERE status != 'cancelled'`,
  ];
  for (const m of migs) {
    await db.execute(m).catch(() => {});
  }
})();

function getTenant(req: any): string { return req.tenantId; }
function getAuth(req: any)           { return req.auth; }
function getService(req: any)        { return new CaseService(getTenant(req), getAuth(req)?.userId); }

/* Helper: resolve office role for the current user */
async function getOfficeRole(userId: string, tenantId: string): Promise<string> {
  try {
    const rows = await db.execute(sql`
      SELECT role FROM office_members
      WHERE user_id = ${userId} AND office_id = ${tenantId} AND status = 'active'
      LIMIT 1
    `);
    return ((rows as any).rows ?? rows)?.[0]?.role ?? "lawyer";
  } catch { return "lawyer"; }
}

const PRIVILEGED_ROLES = new Set(["owner", "admin"]);

function serializeCase(c: any) {
  return {
    id:                  c.id,
    title:               c.title,
    description:         c.description,
    caseType:            c.caseType   ?? c.case_type,
    status:              c.status,
    clientName:          c.clientName ?? c.client_name,
    assignedTo:          c.assignedTo ?? c.assigned_to,
    source:              c.source     ?? "manual",
    storeOrderId:        c.storeOrderId ?? c.store_order_id ?? null,
    createdBy:           c.createdBy   ?? c.created_by    ?? null,
    /* ── Court & Hearing fields ── */
    caseNumber:          c.caseNumber  ?? c.case_number   ?? null,
    courtName:           c.courtName   ?? c.court_name    ?? null,
    courtCode:           c.courtCode   ?? c.court_code    ?? null,
    courtCity:           c.courtCity   ?? c.court_city    ?? null,
    courtDistrictNumber: c.courtDistrictNumber ?? c.court_district_number ?? null,
    courtDistrictType:   c.courtDistrictType   ?? c.court_district_type   ?? null,
    nextHearingDate:     c.nextHearingDate      ?? c.next_hearing_date     ?? null,
    createdAt:           c.createdAt instanceof Date ? c.createdAt.toISOString() : c.createdAt,
    updatedAt:           c.updatedAt instanceof Date ? c.updatedAt?.toISOString() ?? null : c.updatedAt ?? null,
  };
}

/* ══════════════════════════════════════════════════════
   CRUD
══════════════════════════════════════════════════════ */

/* GET /cases */
router.get("/cases", requireAuthWithTenant, async (req, res) => {
  try {
    const q = ListCasesQueryParams.parse(req.query);
    const paginated = queryHasPageAndLimit(req.query);
    const paging = paginated ? parsePageLimit(req.query, 50) : null;
    const search = req.query.search ? String(req.query.search) : undefined;

    /* ── Row-level visibility by role ── */
    const userId   = getAuth(req)?.userId as string | undefined;
    const tenantId = getTenant(req);
    const isSA     = (req as any).isSuperAdmin;

    let assignedUserId: string | undefined;
    if (!isSA && userId) {
      const role = await getOfficeRole(userId, tenantId);
      if (!PRIVILEGED_ROLES.has(role)) {
        assignedUserId = userId;
      }
    }

    const filters = {
      status:   q.status   as any,
      caseType: q.caseType as any,
      search,
      assignedUserId,
      ...(paging ? { limit: paging.limit, offset: paging.offset } : {}),
    };

    const svc   = getService(req);
    const cases = await svc.listCases(filters);

    if (paging) {
      const total = await svc.countCases({
        status: filters.status,
        caseType: filters.caseType,
        search,
        assignedUserId,
      });
      res.json({
        data: cases.map(serializeCase),
        total,
        page: paging.page,
        limit: paging.limit,
        pages: Math.max(1, Math.ceil(total / paging.limit)),
      });
      return;
    }
    res.json(cases.map(serializeCase));
  } catch (e: any) {
    res.status(e.statusCode ?? 500).json({ error: e.message });
  }
});

/* GET /cases/stats */
router.get("/cases/stats", requireAuthWithTenant, async (req, res) => {
  try {
    const stats = await getService(req).getStats();
    res.json(stats);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* POST /cases */
router.post("/cases", requireAuthWithTenant, async (req, res) => {
  try {
    const body    = CreateCaseBody.parse(req.body);
    const clientId = typeof body.clientId === "string" && body.clientId.trim()
      ? body.clientId.trim()
      : undefined;
    const created = await getService(req).createCase({
      title:       body.title,
      description: body.description,
      caseType:    body.caseType as any,
      status:      body.status as any,
      clientName:  body.clientName,
      clientId,
      assignedTo:  body.assignedTo,
    });
    auditLog({ ...auditMeta(req), action: "create", resource: "case", resourceId: String(created.id), details: `عنوان: ${body.title}` }).catch(() => {});
    res.status(201).json(serializeCase(created));
  } catch (e: any) {
    res.status(e.statusCode ?? 400).json({ error: e.message });
  }
});

/* GET /cases/:id */
router.get("/cases/:id", requireAuthWithTenant, async (req, res) => {
  try {
    const id = String(req.params.id);
    if (!id || id.length > 200) return res.status(400).json({ error: "معرف غير صالح" });

    const tenantId = getTenant(req);
    /* include order details via raw SQL join (same as before) */
    const rows = await db.execute(sql`
      SELECT
        c.id, c.title, c.description, c.case_type, c.status,
        c.client_name, c.assigned_to, c.created_at, c.updated_at,
        COALESCE(c.source,'manual') AS source, c.store_order_id, c.created_by,
        c.case_number, c.court_name, c.court_code, c.court_city,
        c.court_district_number, c.court_district_type, c.next_hearing_date,
        oo.id          AS order_db_id,
        oo.amount      AS order_amount,
        oo.client_email AS order_client_email,
        oo.client_phone AS order_client_phone,
        oo.stripe_session_id AS order_stripe_session,
        oo.created_at  AS order_created_at,
        osvc.name      AS order_service_name,
        osvc.description AS order_service_desc
      FROM cases c
      LEFT JOIN office_orders   oo   ON oo.id::text = c.store_order_id
      LEFT JOIN office_services osvc ON osvc.id = oo.service_id
      WHERE c.id = ${id} AND c.office_id = ${tenantId} AND c.deleted_at IS NULL
      LIMIT 1
    `);
    const raw: any[] = (rows as any).rows ?? (rows as any) ?? [];
    const c = raw[0];
    if (!c) return res.status(404).json({ error: "غير موجود" });

    const linked = await db.execute(sql`
      SELECT DISTINCT cl.id::text AS client_id
      FROM client_case_links ccl
      INNER JOIN clients cl
        ON cl.office_id = ${tenantId}
       AND (
         cl.id::text = ccl.client_id
         OR (
           cl.client_account_id IS NOT NULL
           AND cl.client_account_id <> ''
           AND cl.client_account_id = ccl.client_id
         )
       )
      WHERE ccl.case_id = ${id}
        AND ccl.office_id = ${tenantId}
        AND cl.deleted_at IS NULL
    `);
    const clientIds = (((linked as any).rows ?? []) as Array<{ client_id: string }>)
      .map((row) => String(row.client_id));
    const clientId = clientIds.length === 1 ? clientIds[0] : null;

    const orderDetails = c.order_db_id ? {
      id:            c.order_db_id,
      serviceName:   c.order_service_name ?? null,
      serviceDesc:   c.order_service_desc ?? null,
      amount:        c.order_amount ? Number(c.order_amount) : null,
      clientEmail:   c.order_client_email ?? null,
      clientPhone:   c.order_client_phone ?? null,
      stripeSession: c.order_stripe_session ?? null,
      createdAt:     c.order_created_at instanceof Date ? c.order_created_at.toISOString() : c.order_created_at ?? null,
    } : null;

    res.json({
      id: c.id, title: c.title, description: c.description,
      caseType: c.case_type, status: c.status,
      clientName: c.client_name, clientId, clientIds, assignedTo: c.assigned_to,
      source: c.source ?? "manual",
      storeOrderId: c.store_order_id ?? null,
      createdBy: c.created_by ?? null,
      orderDetails,
      /* ── Court & Hearing ── */
      caseNumber:          c.case_number          ?? null,
      courtName:           c.court_name           ?? null,
      courtCode:           c.court_code           ?? null,
      courtCity:           c.court_city           ?? null,
      courtDistrictNumber: c.court_district_number ?? null,
      courtDistrictType:   c.court_district_type  ?? null,
      nextHearingDate:     c.next_hearing_date     ?? null,
      createdAt: c.created_at instanceof Date ? c.created_at.toISOString() : c.created_at,
      updatedAt: c.updated_at instanceof Date ? c.updated_at?.toISOString() ?? null : c.updated_at ?? null,
    });
  } catch (e: any) {
    res.status(e.statusCode ?? 500).json({ error: e.message });
  }
});

/* PATCH /cases/:id */
router.patch("/cases/:id", requireAuthWithTenant, async (req, res) => {
  try {
    const id    = String(req.params.id);
    /* Read version and force BEFORE Zod strips them */
    const clientVersion: number | undefined = typeof req.body.version === "number" ? req.body.version : undefined;
    const force: boolean = req.body.force === true;

    const body  = UpdateCaseBody.parse(req.body);
    const svc   = getService(req);

    /* ── Pre-close checklist: فحص شامل قبل الإغلاق ── */
    if (body.status === "closed" && !force) {
      const caseId   = id;
      const tenantId = getTenant(req);
      await svc.getCase(caseId);

      const [unpaidRows, openTaskRows, upcomingHearingRows] = await Promise.all([
        db.execute(sql`
          SELECT COUNT(*) AS cnt FROM client_invoices
          WHERE case_id = ${caseId} AND office_id = ${tenantId} AND status != 'paid'
        `),
        db.execute(sql`
          SELECT COUNT(*) AS cnt FROM tasks
          WHERE case_id = ${caseId} AND office_id = ${tenantId}
            AND status NOT IN ('done','completed','cancelled')
        `),
        db.execute(sql`
          SELECT COUNT(*) AS cnt FROM case_hearings
          WHERE case_id = ${caseId} AND office_id = ${tenantId}
            AND hearing_date > NOW() AND status != 'cancelled'
        `),
      ]);

      const unpaidCount   = Number(((unpaidRows   as any).rows ?? [])[0]?.cnt ?? 0);
      const openTasks     = Number(((openTaskRows  as any).rows ?? [])[0]?.cnt ?? 0);
      const upcomingHrgs  = Number(((upcomingHearingRows as any).rows ?? [])[0]?.cnt ?? 0);

      const warnings: string[] = [];
      if (unpaidCount > 0)  warnings.push(`${unpaidCount} فاتورة غير مدفوعة`);
      if (openTasks   > 0)  warnings.push(`${openTasks} مهمة مفتوحة`);
      if (upcomingHrgs > 0) warnings.push(`${upcomingHrgs} جلسة قادمة`);

      if (warnings.length > 0) {
        res.json({
          requiresConfirmation: true,
          warning: true,
          unpaidCount,
          openTasks,
          upcomingHearings: upcomingHrgs,
          message: `يوجد لديك: ${warnings.join(" — ")}. هل تريد إغلاق القضية رغم ذلك؟`,
        });
        return;
      }
    }

    const before = await svc.getCase(id).catch(() => null);
    const { after } = await svc.updateCase(id, {
      title:       body.title,
      description: body.description,
      caseType:    body.caseType as any,
      status:      body.status as any,
      clientName:  body.clientName,
      assignedTo:  body.assignedTo,
      version:     clientVersion,
    });
    auditLog({
      ...auditMeta(req), action: "update", resource: "case", resourceId: id,
      oldValue: before ? { title: (before as any).title, status: (before as any).status, assignedTo: (before as any).assignedTo } : null,
      newValue: { title: body.title, status: body.status, assignedTo: body.assignedTo },
    }).catch(() => {});
    res.json(serializeCase(after));
  } catch (e: any) {
    res.status(e.statusCode ?? 400).json({ error: e.message });
  }
});

/* DELETE /cases/:id — soft delete (moves to archive) */
router.delete("/cases/:id", requireAuthWithTenant, requirePermission("cases:delete"), async (req, res) => {
  try {
    const delId = String(req.params.id);
    await getService(req).deleteCase(delId);
    auditLog({ ...auditMeta(req), action: "soft_delete", resource: "case", resourceId: delId }).catch(() => {});
    res.status(204).end();
  } catch (e: any) {
    res.status(e.statusCode ?? 500).json({ error: e.message });
  }
});

/* DELETE /cases/:id/hard — permanent, super_admin only */
router.delete("/cases/:id/hard", requireAuthWithTenant, async (req, res) => {
  if (!(req as any).isSuperAdmin) {
    return res.status(403).json({ error: "الحذف النهائي متاح لمدير النظام فقط" });
  }
  try {
    const delId = String(req.params.id);
    await getService(req).hardDeleteCase(delId);
    auditLog({ ...auditMeta(req), action: "hard_delete", resource: "case", resourceId: delId }).catch(() => {});
    res.status(204).end();
  } catch (e: any) {
    res.status(e.statusCode ?? 500).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   HUB — all related entities in one call
══════════════════════════════════════════════════════ */
router.get("/cases/:id/hub", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = getTenant(req);
    const caseId   = String(req.params.id);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "غير موجود" });
    }

    const [caseRow, invoices, events, documents, tasks, revenues, expenses, hearings, clients] = await Promise.all([
      db.execute(sql`SELECT id, title, description, case_type, status, client_name, assigned_to, case_number, court_name, next_hearing_date, created_at, updated_at FROM cases WHERE id = ${caseId} AND office_id = ${tenantId} AND deleted_at IS NULL LIMIT 1`),
      db.execute(sql`SELECT id,invoice_number,title,total,status,due_date,created_at FROM client_invoices WHERE case_id = ${caseId} AND office_id = ${tenantId} ORDER BY created_at DESC`),
      db.execute(sql`SELECT id,title,event_type,start_at,location,status FROM events WHERE case_id = ${caseId} AND office_id = ${tenantId} ORDER BY start_at DESC LIMIT 20`),
      db.execute(sql`SELECT id,file_name,file_type,file_size,created_at FROM documents WHERE case_id = ${caseId} AND office_id = ${tenantId} ORDER BY created_at DESC LIMIT 20`),
      db.execute(sql`SELECT id,title,status,priority,assignee_name,due_date,created_at FROM tasks WHERE case_id = ${caseId} AND office_id = ${tenantId} ORDER BY created_at DESC LIMIT 30`),
      db.execute(sql`SELECT id,title,category,amount,date,created_at FROM revenues WHERE case_id = ${caseId} AND office_id = ${tenantId} ORDER BY date DESC LIMIT 20`),
      db.execute(sql`SELECT id,title,category,amount,date,created_at FROM expenses WHERE case_id = ${caseId} AND office_id = ${tenantId} ORDER BY date DESC LIMIT 20`),
      db.execute(sql`SELECT id, hearing_date, court_room, status, notes, outcome FROM case_hearings WHERE case_id = ${caseId} AND office_id = ${tenantId} ORDER BY hearing_date DESC LIMIT 20`),
      db.execute(sql`
        SELECT DISTINCT cl.id::text AS client_id, cl.full_name
        FROM client_case_links ccl
        INNER JOIN clients cl
          ON cl.office_id = ${tenantId}
         AND (
           cl.id::text = ccl.client_id
           OR (
             cl.client_account_id IS NOT NULL
             AND cl.client_account_id <> ''
             AND cl.client_account_id = ccl.client_id
           )
         )
        WHERE ccl.case_id = ${caseId}
          AND ccl.office_id = ${tenantId}
          AND cl.deleted_at IS NULL
      `),
    ]);

    const cr = await db.execute(sql`SELECT id,title,type,status,expires_at,created_at FROM contracts WHERE case_id = ${caseId} AND office_id = ${tenantId} ORDER BY created_at DESC`);
    const contractRows: any[] = (cr as any).rows ?? [];

    const found = (caseRow as any).rows?.[0];
    if (!found) return res.status(404).json({ error: "غير موجود" });

    const invRows  = (invoices  as any).rows ?? [];
    const taskRows = (tasks     as any).rows ?? [];
    const revRows  = (revenues  as any).rows ?? [];
    const expRows  = (expenses  as any).rows ?? [];

    /* ── Summary stats for quick access ── */
    const summary = {
      invoices:         { total: invRows.length,  unpaid: invRows.filter((i: any) => i.status !== "paid").length },
      tasks:            { total: taskRows.length, open: taskRows.filter((t: any) => !["done","completed","cancelled"].includes(t.status)).length },
      documents:        { total: ((documents as any).rows ?? []).length },
      hearings:         { total: ((hearings as any).rows ?? []).length },
      clients:          { total: ((clients as any).rows ?? []).length },
      contracts:        { total: contractRows.length, active: contractRows.filter((c: any) => c.status === "active").length },
      financials:       {
        totalRevenue: revRows.reduce((s: number, r: any) => s + Number(r.amount ?? 0), 0),
        totalExpense: expRows.reduce((s: number, e: any) => s + Number(e.amount ?? 0), 0),
      },
    };

    res.json({
      case:      found,
      summary,
      invoices:  invRows,
      contracts: contractRows,
      events:    (events    as any).rows ?? [],
      documents: (documents as any).rows ?? [],
      tasks:     taskRows,
      revenues:  revRows,
      expenses:  expRows,
      hearings:  (hearings as any).rows ?? [],
      clients:   (clients as any).rows ?? [],
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* ── GET /cases/:id/linked-comms ───────────────────────────────────────────
   Returns office_messages + message_conversations where case_id matches.
   Used by the "المراسلات المرتبطة" card in case-detail sidebar.
   The existing /cases/:id/messages (CaseCommunications/case_messages) is
   untouched — this is purely additive.
─────────────────────────────────────────────────────────────────────────── */
router.get("/cases/:id/linked-comms", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = getTenant(req);
    const caseId   = String(req.params.id);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }

    const [msgs, convs] = await Promise.all([
      db.execute(sql`
        SELECT id, subject, body, sender_name, created_at, folder
        FROM office_messages
        WHERE case_id = ${caseId} AND office_id = ${tenantId}
        ORDER BY created_at DESC
        LIMIT 20
      `),
      db.execute(sql`
        SELECT c.id, c.title, c.type, c.created_at, c.updated_at,
          (SELECT m.body FROM office_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
          (SELECT COUNT(*)::int FROM conversation_members cm WHERE cm.conversation_id = c.id) AS member_count
        FROM message_conversations c
        WHERE c.case_id = ${caseId} AND c.office_id = ${tenantId}
        ORDER BY c.updated_at DESC
        LIMIT 10
      `),
    ]);

    res.json({
      direct_messages:  (msgs  as any).rows ?? [],
      conversations:    (convs as any).rows ?? [],
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   TIMELINE
══════════════════════════════════════════════════════ */
router.get("/cases/:id/timeline", requireAuthWithTenant, async (req, res) => {
  try {
    const entries = await new CaseTimeline(getTenant(req)).getEntries(String(req.params.id));
    res.json(entries);
  } catch (e: any) {
    res.status(e?.status ?? 500).json({ error: e.message });
  }
});

router.post("/cases/:id/timeline", requireAuthWithTenant, async (req, res) => {
  try {
    const auth   = getAuth(req);
    const entry  = await new CaseTimeline(getTenant(req)).addEntry(String(req.params.id), {
      ...req.body,
      created_by: auth?.userId,
    });
    auditLog({ userId: auth?.userId, action: "create", resource: "case_timeline", resourceId: String(req.params.id) }).catch(() => {});
    res.status(201).json(entry);
  } catch (e: any) {
    res.status(e?.status ?? 400).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   COMMUNICATIONS (case chat)
══════════════════════════════════════════════════════ */
router.get("/cases/:id/messages", requireAuthWithTenant, async (req, res) => {
  try {
    const msgs = await new CaseCommunications(getTenant(req)).getMessages(String(req.params.id));
    res.json(msgs);
  } catch (e: any) {
    res.status(e.statusCode ?? 500).json({ error: e.message });
  }
});

router.post("/cases/:id/messages", requireAuthWithTenant, async (req, res) => {
  try {
    const { body: msgBody, sender_name } = req.body;
    if (!msgBody?.trim()) return res.status(400).json({ error: "الرسالة فارغة" });
    const auth = getAuth(req);
    const msg  = await new CaseCommunications(getTenant(req)).sendMessage(String(req.params.id), {
      body:        msgBody,
      sender_id:   auth?.userId,
      sender_name: sender_name ?? "المحامي",
    });
    res.status(201).json(msg);
  } catch (e: any) {
    res.status(e.statusCode ?? 400).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   TASKS
══════════════════════════════════════════════════════ */
router.get("/cases/:id/tasks", requireAuthWithTenant, async (req, res) => {
  try {
    const tasks = await new CaseTasks(getTenant(req)).getTasks(String(req.params.id));
    res.json(tasks);
  } catch (e: any) {
    res.status(e.statusCode ?? 500).json({ error: e.message });
  }
});

router.post("/cases/:id/tasks", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = getTenant(req);
    const caseId   = String(req.params.id);
    const caseData = await getService(req).getCase(caseId);
    const task     = await new CaseTasks(tenantId).createTask(caseId, caseData.title, req.body);
    res.status(201).json(task);
  } catch (e: any) {
    res.status(e.statusCode ?? 400).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   AI AUTOPILOT
══════════════════════════════════════════════════════ */
router.get("/cases/:id/health", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = getTenant(req);
    const caseId   = String(req.params.id);
    const force    = req.query.force === "1";
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }

    if (!force) {
      const cached = await db.execute(sql`
        SELECT * FROM case_autopilot_reports WHERE case_id = ${caseId} AND office_id = ${tenantId} LIMIT 1
      `);
      const row = (cached as any)?.rows?.[0];
      if (row) return res.json(row);
    }

    const report = await runCaseAutopilot(caseId, tenantId, false);
    if (!report) return res.status(404).json({ error: "القضية غير موجودة" });
    res.json(report);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/cases/:id/autopilot", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = getTenant(req);
    const caseId   = String(req.params.id);
    const auth     = getAuth(req);

    const report = await runCaseAutopilot(caseId, tenantId, true);
    if (!report) return res.status(404).json({ error: "القضية غير موجودة" });

    const taskCreation = report.taskCreation;
    const httpStatus = httpStatusForAutopilotTaskCreation(taskCreation);

    auditLog({
      userId: auth?.userId,
      action: "autopilot",
      resource: "cases",
      resourceId: caseId,
      details:
        `score=${report.healthScore} status=${taskCreation.status} ` +
        `planned=${taskCreation.planned} created=${taskCreation.created} ` +
        `failed=${taskCreation.failed} skipped=${taskCreation.skipped}` +
        (taskCreation.reason ? ` reason=${taskCreation.reason}` : ""),
    }).catch(() => {});

    /* Never HTTP 200 with tasksCreated:0 when planned > 0 */
    if (httpStatus !== 200) {
      return res.status(httpStatus).json({
        error:
          taskCreation.reason === "MISSING_CANONICAL_OFFICE_UUID"
            ? "تعذر إنشاء المهام: معرف المكتب غير صالح (يلزم Office UUID)"
            : taskCreation.status === "partial"
              ? "تم إنشاء بعض المهام فقط"
              : "فشل إنشاء مهام الطيار الآلي",
        ...report,
      });
    }

    res.status(200).json(report);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   AI AUTONOMOUS ASSISTANT
══════════════════════════════════════════════════════ */

/** GET /cases/:id/ai-insights — latest cached insight */
router.get("/cases/:id/ai-insights", requireAuthWithTenant, async (req, res) => {
  try {
    const insight = await getLatestInsight(String(req.params.id), getTenant(req));
    res.json(insight ?? null);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/** POST /cases/:id/analyze — trigger fresh AI analysis */
router.post("/cases/:id/analyze", requireAuthWithTenant, async (req, res) => {
  try {
    const caseId   = String(req.params.id);
    const tenantId = getTenant(req);
    const result   = await runAIAnalysis(caseId, tenantId);
    if (!result) return res.status(404).json({ error: "القضية غير موجودة" });
    auditLog({ userId: getAuth(req)?.userId, action: "ai_analyze", resource: "cases",
      resourceId: caseId, details: `risks=${result.risks?.length ?? 0}` }).catch(() => {});
    res.json(result);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/** POST /cases/:id/ai-insights/approve-task — approve → create real task */
router.post("/cases/:id/ai-insights/approve-task", requireAuthWithTenant, async (req, res) => {
  try {
    const { insightId, taskId } = req.body as { insightId: string; taskId: string };
    const result = await approveAITask(insightId, taskId, String(req.params.id), getTenant(req));
    if (!result) return res.status(404).json({ error: "المهمة غير موجودة أو تمت معالجتها مسبقاً" });
    res.json(result);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/** POST /cases/:id/ai-insights/reject-task — reject a pending auto-task */
router.post("/cases/:id/ai-insights/reject-task", requireAuthWithTenant, async (req, res) => {
  try {
    const { insightId, taskId } = req.body as { insightId: string; taskId: string };
    const result = await rejectAITask(insightId, taskId, getTenant(req), String(req.params.id));
    res.json(result);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   COURT INFO — PATCH /cases/:id/court
══════════════════════════════════════════════════════ */
router.patch("/cases/:id/court", requireAuthWithTenant, async (req, res) => {
  try {
    const id       = String(req.params.id);
    const tenantId = getTenant(req);
    const { caseNumber, courtName, courtCode, courtCity, districtNumber, districtType } = req.body;
    if (!(await assertCaseOwned(id, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    const updated = await db.execute(sql`
      UPDATE cases SET
        case_number            = ${caseNumber ?? null},
        court_name             = ${courtName ?? null},
        court_code             = ${courtCode ?? null},
        court_city             = ${courtCity ?? null},
        court_district_number  = ${districtNumber ? Number(districtNumber) : null},
        court_district_type    = ${districtType ?? null},
        updated_at             = NOW()
      WHERE id = ${id} AND office_id = ${tenantId} AND deleted_at IS NULL
      RETURNING id
    `);
    if ((((updated as any).rows ?? []) as unknown[]).length === 0) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    auditLog({ ...auditMeta(req), action: "update", resource: "case_court", resourceId: id }).catch(() => {});
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   HEARINGS CALENDAR — GET /cases/hearings/calendar
   (must be registered BEFORE /:id routes to avoid conflict)
══════════════════════════════════════════════════════ */
router.get("/cases/hearings/calendar", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = getTenant(req);
    const rows = await db.execute(sql`
      SELECT
        h.id, h.case_id, h.hearing_date, h.court_room, h.status, h.notes, h.outcome,
        c.title AS case_title, c.case_number, c.court_name, c.case_type, c.status AS case_status,
        c.client_name, c.assigned_to
      FROM case_hearings h
      JOIN cases c ON c.id = h.case_id AND c.office_id = h.office_id AND c.deleted_at IS NULL
      WHERE h.office_id = ${tenantId}
        AND h.hearing_date >= NOW() - INTERVAL '7 days'
      ORDER BY h.hearing_date ASC
      LIMIT 200
    `);
    res.json((rows as any).rows ?? []);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   HEARINGS CRUD — /cases/:id/hearings
══════════════════════════════════════════════════════ */

type CaseSql = { execute: (query: ReturnType<typeof sql>) => Promise<any> };

function hearingAsDate(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

function hearingReminderBody(value: unknown): string {
  return "جلسة محكمة مقررة بتاريخ " + hearingAsDate(value).toLocaleDateString("ar-SA");
}

function hearingReminderDueDate(value: unknown): string {
  const d = hearingAsDate(value);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

async function assertCaseOwned(caseId: string, tenantId: string): Promise<boolean> {
  const r = await db.execute(sql`
    SELECT 1 FROM cases
    WHERE id = ${caseId} AND office_id = ${tenantId} AND deleted_at IS NULL
    LIMIT 1
  `);
  return (((r as any).rows ?? []) as unknown[]).length > 0;
}

async function getCaseTitle(caseId: string, tenantId: string, executor: CaseSql = db): Promise<string> {
  const r = await executor.execute(sql`
    SELECT title FROM cases
    WHERE id = ${caseId} AND office_id = ${tenantId} AND deleted_at IS NULL
    LIMIT 1
  `);
  const title = ((r as any).rows ?? [])[0]?.title;
  if (!title) throw Object.assign(new Error("القضية غير موجودة"), { statusCode: 404 });
  return String(title);
}

async function syncHearingToCalendar(
  hearingId: string, caseId: string, tenantId: string,
  hearingDate: string, courtRoom: string | null, hearingStatus: string, caseTitle: string,
  executor: CaseSql = db,
) {
  const eventId  = `hearing-${hearingId}`;
  const endAt    = new Date(hearingAsDate(hearingDate).getTime() + 2 * 60 * 60 * 1000).toISOString();
  const evtStatus = hearingStatus === "cancelled" ? "cancelled" : "upcoming";
  const title    = `جلسة: ${caseTitle}`;
  const written = await executor.execute(sql`
    INSERT INTO events
      (id, user_id, title, event_type, start_at, end_at, all_day,
       case_id, office_id, location, status, created_at, updated_at)
    VALUES
      (${eventId}, 'system', ${title}, 'court_session',
       ${hearingAsDate(hearingDate).toISOString()}::timestamptz, ${endAt}::timestamptz, false,
       ${caseId}, ${tenantId}, ${courtRoom ?? null}, ${evtStatus}, NOW(), NOW())
    ON CONFLICT (id) DO UPDATE SET
      title      = EXCLUDED.title,
      start_at   = EXCLUDED.start_at,
      end_at     = EXCLUDED.end_at,
      location   = EXCLUDED.location,
      status     = EXCLUDED.status,
      updated_at = NOW()
    WHERE events.office_id = ${tenantId}
    RETURNING id
  `);
  if ((((written as any).rows ?? []) as unknown[]).length === 0) {
    throw new Error("تعذر مزامنة الجلسة مع التقويم");
  }
}

async function deleteHearingFromCalendar(hearingId: string, tenantId: string, executor: CaseSql = db) {
  await executor.execute(sql`
    DELETE FROM events
    WHERE id = ${"hearing-" + hearingId}
      AND office_id = ${tenantId}
  `);
}

async function createHearingReminder(
  tenantId: string, hearingDate: string, caseTitle: string, caseId: string,
  executor: CaseSql = db,
) {
  const owned = await executor.execute(sql`
    SELECT id FROM cases
    WHERE id = ${caseId}
      AND office_id = ${tenantId}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  const authorizedCaseId = ((owned as any).rows ?? [])[0]?.id;
  if (!authorizedCaseId) {
    throw Object.assign(new Error("القضية غير موجودة"), { statusCode: 404 });
  }
  await executor.execute(sql`
    INSERT INTO reminders (office_id, title, body, due_date, due_time, priority, category, case_id, done, created_at)
    VALUES (
      ${tenantId},
      ${"تذكير جلسة: " + caseTitle},
      ${hearingReminderBody(hearingDate)},
      ${hearingReminderDueDate(hearingDate)}::date,
      '08:00', 'high', 'hearing', ${String(authorizedCaseId)}, false, NOW()
    )
  `);
}

async function syncHearingReminder(
  tenantId: string,
  caseId: string,
  caseTitle: string,
  previousDate: unknown,
  nextDate: unknown,
  nextStatus: string,
  executor: CaseSql = db,
) {
  const previousBody = hearingReminderBody(previousDate);
  if (nextStatus === "cancelled") {
    await executor.execute(sql`
      UPDATE reminders SET done = true
      WHERE office_id = ${tenantId}
        AND case_id = ${caseId}
        AND category = 'hearing'
        AND done = false
        AND body = ${previousBody}
    `);
    return;
  }
  const updated = await executor.execute(sql`
    UPDATE reminders SET
      title = ${"تذكير جلسة: " + caseTitle},
      body = ${hearingReminderBody(nextDate)},
      due_date = ${hearingReminderDueDate(nextDate)}::date
    WHERE office_id = ${tenantId}
      AND case_id = ${caseId}
      AND category = 'hearing'
      AND done = false
      AND body = ${previousBody}
    RETURNING id
  `);
  if ((((updated as any).rows ?? []) as unknown[]).length === 0) {
    await createHearingReminder(tenantId, hearingAsDate(nextDate).toISOString(), caseTitle, caseId, executor);
  }
}

async function syncNextHearing(caseId: string, tenantId: string, executor: CaseSql = db) {
  const next = await executor.execute(sql`
    SELECT hearing_date FROM case_hearings
    WHERE case_id = ${caseId} AND office_id = ${tenantId}
      AND hearing_date > NOW()
      AND status != 'cancelled'
    ORDER BY hearing_date ASC LIMIT 1
  `);
  const row = ((next as any).rows ?? [])[0];
  await executor.execute(sql`
    UPDATE cases SET next_hearing_date = ${row?.hearing_date ?? null}
    WHERE id = ${caseId} AND office_id = ${tenantId} AND deleted_at IS NULL
  `);
}

/* GET /cases/:id/hearings */
router.get("/cases/:id/hearings", requireAuthWithTenant, async (req, res) => {
  try {
    const caseId   = String(req.params.id);
    const tenantId = getTenant(req);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    const rows = await db.execute(sql`
      SELECT id, case_id, hearing_date, court_room, status, notes, outcome, created_at
      FROM case_hearings
      WHERE case_id = ${caseId} AND office_id = ${tenantId}
      ORDER BY hearing_date DESC
    `);
    res.json((rows as any).rows ?? []);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* POST /cases/:id/hearings */
router.post("/cases/:id/hearings", requireAuthWithTenant, async (req, res) => {
  try {
    const caseId   = String(req.params.id);
    const tenantId = getTenant(req);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    const { hearingDate, courtRoom, status = "scheduled", notes } = req.body;
    if (!hearingDate) return res.status(400).json({ error: "تاريخ الجلسة مطلوب" });

    const caseTitle = await getCaseTitle(caseId, tenantId);
    const newHearing = await db.transaction(async (tx) => {
      const ins = await tx.execute(sql`
        INSERT INTO case_hearings (case_id, office_id, hearing_date, court_room, status, notes)
        VALUES (${caseId}, ${tenantId}, ${hearingDate}, ${courtRoom ?? null}, ${status}, ${notes ?? null})
        RETURNING *
      `);
      const created = ((ins as any).rows ?? [])[0];
      if (!created) throw new Error("تعذر حفظ الجلسة");
      await syncNextHearing(caseId, tenantId, tx);
      await syncHearingToCalendar(
        String(created.id), caseId, tenantId,
        hearingDate, courtRoom ?? null, status, caseTitle, tx,
      );
      if (status !== "cancelled") {
        await createHearingReminder(tenantId, hearingDate, caseTitle, caseId, tx);
      }
      return created;
    });

    auditLog({ ...auditMeta(req), action: "create", resource: "hearing", resourceId: caseId,
      details: `جلسة: ${hearingDate}` }).catch(() => {});
    res.status(201).json(newHearing);
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

/* PATCH /cases/:id/hearings/:hid */
router.patch("/cases/:id/hearings/:hid", requireAuthWithTenant, async (req, res) => {
  try {
    const caseId   = String(req.params.id);
    const hid      = String(req.params.hid);
    const tenantId = getTenant(req);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    const { hearingDate, courtRoom, status, notes, outcome } = req.body;
    const caseTitle = await getCaseTitle(caseId, tenantId);
    const updated = await db.transaction(async (tx) => {
      const current = await tx.execute(sql`
        SELECT hearing_date, court_room, status FROM case_hearings
        WHERE id = ${hid}::uuid AND case_id = ${caseId} AND office_id = ${tenantId}
        LIMIT 1
      `);
      const before = ((current as any).rows ?? [])[0];
      if (!before) return null;
      const saved = await tx.execute(sql`
        UPDATE case_hearings SET
          hearing_date = COALESCE(${hearingDate ?? null}::timestamptz, hearing_date),
          court_room   = COALESCE(${courtRoom ?? null}, court_room),
          status       = COALESCE(${status ?? null}, status),
          notes        = COALESCE(${notes ?? null}, notes),
          outcome      = COALESCE(${outcome ?? null}, outcome),
          updated_at   = NOW()
        WHERE id = ${hid}::uuid AND case_id = ${caseId} AND office_id = ${tenantId}
        RETURNING hearing_date, court_room, status
      `);
      const row = ((saved as any).rows ?? [])[0];
      if (!row) return null;
      await syncNextHearing(caseId, tenantId, tx);
      await syncHearingToCalendar(
        hid, caseId, tenantId,
        row.hearing_date, row.court_room ?? null, row.status ?? "scheduled", caseTitle, tx,
      );
      await syncHearingReminder(
        tenantId, caseId, caseTitle, before.hearing_date, row.hearing_date, row.status ?? "scheduled", tx,
      );
      return row;
    });
    if (!updated) return res.status(404).json({ error: "الجلسة غير موجودة" });

    res.json({ success: true });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

/* DELETE /cases/:id/hearings/:hid */
router.delete("/cases/:id/hearings/:hid", requireAuthWithTenant, async (req, res) => {
  try {
    const caseId   = String(req.params.id);
    const hid      = String(req.params.hid);
    const tenantId = getTenant(req);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    const deleted = await db.transaction(async (tx) => {
      const current = await tx.execute(sql`
        SELECT hearing_date FROM case_hearings
        WHERE id = ${hid}::uuid AND case_id = ${caseId} AND office_id = ${tenantId}
        LIMIT 1
      `);
      const before = ((current as any).rows ?? [])[0];
      if (!before) return false;
      const removed = await tx.execute(sql`
        DELETE FROM case_hearings
        WHERE id = ${hid}::uuid AND case_id = ${caseId} AND office_id = ${tenantId}
        RETURNING id
      `);
      if ((((removed as any).rows ?? []) as unknown[]).length === 0) return false;
      await syncNextHearing(caseId, tenantId, tx);
      await deleteHearingFromCalendar(hid, tenantId, tx);
      await tx.execute(sql`
        UPDATE reminders SET done = true
        WHERE office_id = ${tenantId}
          AND case_id = ${caseId}
          AND category = 'hearing'
          AND done = false
          AND body = ${hearingReminderBody(before.hearing_date)}
      `);
      return true;
    });
    if (!deleted) return res.status(404).json({ error: "الجلسة غير موجودة" });
    res.status(204).end();
  } catch (e: any) {
    res.status(e.statusCode ?? 500).json({ error: e.message });
  }
});

/* ═══════════════════════════════════════════════════════
   CASE DOCUMENTS — /cases/:id/documents
   GET  → list all docs for a case (no file_url to keep response light)
   POST → upload a new doc (base64 fileData in body)
   DELETE /cases/:id/documents/:did → remove a doc
═══════════════════════════════════════════════════════ */

/* GET /cases/:id/documents */
router.get("/cases/:id/documents", requireAuthWithTenant, async (req, res) => {
  try {
    const caseId   = String(req.params.id);
    const tenantId = getTenant(req);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    /* Exclude file_url from list (heavy) — only sent on /download */
    const { rows } = await db.execute(sql`
      SELECT id, case_id, file_name, file_type, file_size,
             uploaded_by, uploaded_by_name, created_at
      FROM documents
      WHERE case_id = ${caseId} AND office_id = ${tenantId}
      ORDER BY created_at DESC
    `);
    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* POST /cases/:id/documents */
router.post("/cases/:id/documents", requireAuthWithTenant, async (req, res) => {
  try {
    const caseId   = String(req.params.id);
    const tenantId = getTenant(req);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    const userId   = (req as any).auth?.userId ?? "";
    const { fileName, fileType, fileData, uploadedByName } = req.body ?? {};

    /* ── uploadGuard: unified security validation ── */
    const guardResult = validateUpload({
      fileData: fileData ?? "",
      fileName: fileName ?? "",
      fileType,
      context: "cases",
    });
    if (!guardResult.ok) {
      return res.status(guardResult.status ?? 400).json({ error: guardResult.error });
    }

    /* Actual byte size from decoded buffer */
    const fileSize = guardResult.byteSize ?? 0;

    const { rows } = await db.execute(sql`
      INSERT INTO documents
        (id, case_id, office_id, file_url, file_type, file_name, file_size, uploaded_by, uploaded_by_name)
      VALUES
        (gen_random_uuid()::text, ${caseId}, ${tenantId}, ${fileData}, ${fileType ?? "application/octet-stream"},
         ${fileName}, ${fileSize}, ${userId}, ${uploadedByName ?? ""})
      RETURNING id, case_id, file_name, file_type, file_size, uploaded_by, uploaded_by_name, created_at
    `);
    auditLog({
      ...auditMeta(req),
      action: "upload", resource: "document", resourceId: String((rows[0] as any).id),
      details: `مستند: ${fileName} (${fileSize} bytes) — قضية: ${caseId}`,
    }).catch(() => {});
    res.status(201).json(rows[0]);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* GET /cases/:id/documents/:did/download — return the file data */
router.get("/cases/:id/documents/:did/download", requireAuthWithTenant, async (req, res) => {
  try {
    const caseId   = String(req.params.id);
    const did      = String(req.params.did);
    const tenantId = getTenant(req);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    const { rows } = await db.execute(sql`
      SELECT file_url, file_name, file_type
      FROM documents
      WHERE id = ${did} AND case_id = ${caseId} AND office_id = ${tenantId}
      LIMIT 1
    `);
    if (!rows.length) return res.status(404).json({ error: "غير موجود" });
    const doc = rows[0] as any;
    /* file_url is a base64 data URL — strip prefix and send as buffer */
    const dataUrl: string = doc.file_url ?? "";
    const comma = dataUrl.indexOf(",");
    if (comma === -1) return res.status(500).json({ error: "تنسيق الملف غير صحيح" });
    const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
    const mime = mimeMatch ? mimeMatch[1] : (doc.file_type ?? "application/octet-stream");
    const buf = Buffer.from(dataUrl.slice(comma + 1), "base64");
    const safeName = encodeURIComponent(doc.file_name ?? "document");
    res.setHeader("Content-Type", mime);
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${safeName}`);
    res.setHeader("Content-Length", buf.length);
    res.send(buf);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* DELETE /cases/:id/documents/:did */
router.delete("/cases/:id/documents/:did", requireAuthWithTenant, async (req, res) => {
  try {
    const caseId   = String(req.params.id);
    const did      = String(req.params.did);
    const tenantId = getTenant(req);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "القضية غير موجودة" });
    }
    await db.execute(sql`
      DELETE FROM documents
      WHERE id = ${did} AND case_id = ${caseId} AND office_id = ${tenantId}
    `);
    auditLog({ ...auditMeta(req), action: "delete", resource: "document", resourceId: did }).catch(() => {});
    res.status(204).end();
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/* ══════════════════════════════════════════════════════
   INTEGRATION REPORT — GET /cases/:id/integration-report
   تقرير شامل لنسبة تكامل القضية مع جميع الوحدات
══════════════════════════════════════════════════════ */
router.get("/cases/:id/integration-report", requireAuthWithTenant, async (req, res) => {
  try {
    const tenantId = getTenant(req);
    const caseId   = String(req.params.id);
    if (!(await assertCaseOwned(caseId, tenantId))) {
      return res.status(404).json({ error: "غير موجود" });
    }

    const [
      caseRow,
      invoiceCount,
      taskCount,
      docCount,
      eventCount,
      hearingCount,
      msgCount,
      convCount,
      revenueCount,
      expenseCount,
      auditCount,
      contractCount,
      timelineCount,
      aiTaskCount,
      insightCount,
      clientCount,
      reminderCount,
      autopilotRow,
    ] = await Promise.all([
      db.execute(sql`SELECT id,title,status,case_type,created_at FROM cases WHERE id = ${caseId} AND office_id = ${tenantId} AND deleted_at IS NULL LIMIT 1`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM client_invoices     WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM tasks               WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM documents           WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM events              WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM case_hearings       WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM office_messages     WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM message_conversations WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM revenues            WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM expenses            WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM audit_logs          WHERE resource_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM contracts           WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`
        SELECT COUNT(*)::int AS n FROM case_timeline t
        WHERE t.case_id = ${caseId}
          AND EXISTS (
            SELECT 1 FROM cases c
            WHERE c.id = ${caseId} AND c.office_id = ${tenantId} AND c.deleted_at IS NULL
          )
      `),
      db.execute(sql`
        SELECT COUNT(*)::int AS n FROM ai_tasks t
        WHERE t.case_id = ${caseId}
          AND EXISTS (
            SELECT 1 FROM cases c
            WHERE c.id = ${caseId} AND c.office_id = ${tenantId} AND c.deleted_at IS NULL
          )
      `),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM case_ai_insights WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`
        SELECT COUNT(DISTINCT cl.id)::int AS n
        FROM client_case_links ccl
        INNER JOIN clients cl
          ON cl.office_id = ${tenantId}
         AND (
           cl.id::text = ccl.client_id
           OR (
             cl.client_account_id IS NOT NULL
             AND cl.client_account_id <> ''
             AND cl.client_account_id = ccl.client_id
           )
         )
        WHERE ccl.case_id = ${caseId}
          AND ccl.office_id = ${tenantId}
          AND cl.deleted_at IS NULL
      `),
      db.execute(sql`SELECT COUNT(*)::int AS n FROM reminders WHERE case_id = ${caseId} AND office_id = ${tenantId}`),
      db.execute(sql`SELECT health_score FROM case_autopilot_reports WHERE case_id = ${caseId} AND office_id = ${tenantId} ORDER BY created_at DESC LIMIT 1`),
    ]);

    const caseData = ((caseRow as any).rows ?? [])[0];
    if (!caseData) return res.status(404).json({ error: "غير موجود" });

    const n = (r: any) => Number(((r as any).rows ?? [])[0]?.n ?? 0);
    const aiCount = n(aiTaskCount) + n(insightCount);

    const modules = [
      { id: "invoices",      nameAr: "الفواتير",          count: n(invoiceCount),   integrated: n(invoiceCount)  > 0 },
      { id: "tasks",         nameAr: "المهام",             count: n(taskCount),      integrated: n(taskCount)     > 0 },
      { id: "documents",     nameAr: "المستندات",          count: n(docCount),       integrated: n(docCount)      > 0 },
      { id: "calendar",      nameAr: "التقويم",            count: n(eventCount),     integrated: n(eventCount)    > 0 },
      { id: "hearings",      nameAr: "الجلسات",            count: n(hearingCount),   integrated: n(hearingCount)  > 0 },
      { id: "messages",      nameAr: "الرسائل",            count: n(msgCount) + n(convCount), integrated: (n(msgCount) + n(convCount)) > 0 },
      { id: "revenues",      nameAr: "الإيرادات",          count: n(revenueCount),   integrated: n(revenueCount)  > 0 },
      { id: "expenses",      nameAr: "المصروفات",          count: n(expenseCount),   integrated: n(expenseCount)  > 0 },
      { id: "audit",         nameAr: "سجل التدقيق",       count: n(auditCount),     integrated: n(auditCount)    > 0 },
      { id: "contracts",     nameAr: "العقود",             count: n(contractCount),  integrated: n(contractCount) > 0 },
      { id: "timeline",      nameAr: "السجل الزمني",       count: n(timelineCount),  integrated: n(timelineCount) > 0 },
      { id: "ai",            nameAr: "الذكاء الاصطناعي",  count: aiCount,           integrated: aiCount > 0 },
      { id: "clients",       nameAr: "العملاء",            count: n(clientCount),    integrated: n(clientCount) > 0 },
      { id: "notifications", nameAr: "الإشعارات",          count: n(reminderCount),  integrated: n(reminderCount) > 0 },
    ];

    const integratedCount  = modules.filter(m => m.integrated).length;
    const integrationScore = Math.round((integratedCount / modules.length) * 100);

    /* Health score from autopilot if available */
    const healthScore = ((autopilotRow as any).rows ?? [])[0]?.health_score ?? null;

    res.json({
      caseId,
      caseTitle:        caseData.title,
      caseStatus:       caseData.status,
      caseType:         caseData.case_type,
      createdAt:        caseData.created_at,
      integrationScore,
      integratedModules: integratedCount,
      totalModules:      modules.length,
      healthScore,
      modules,
      indexesApplied: [
        "idx_tasks_case_id", "idx_tasks_office_case",
        "idx_invoices_case_office", "idx_contracts_case_office",
        "idx_revenues_case_office", "idx_expenses_case_office",
        "idx_documents_case_office", "idx_events_case_id",
        "idx_messages_case_id", "idx_convs_case_id",
        "idx_case_hearings_case", "idx_case_hearings_upcoming",
      ],
      preCloseChecks: ["unpaid_invoices", "open_tasks", "upcoming_hearings"],
      generatedAt: new Date().toISOString(),
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
