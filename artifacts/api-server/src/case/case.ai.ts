/* eslint-disable @typescript-eslint/no-explicit-any -- pre-existing lint debt; Stage 7 schema ownership only */
/**
 * Case AI — Autonomous Legal Assistant Engine
 * ─────────────────────────────────────────────
 * Safe Semi-Autonomy: AI proposes, human approves.
 * AI is NEVER allowed to:
 *  - modify cases/status directly
 *  - touch financial data
 *  - execute without approval
 *  - bypass tenant isolation
 *
 * Schema owned by Migration 043 — Runtime CREATE/INDEX removed.
 */

import { db }    from "@workspace/db";
import { sql }   from "drizzle-orm";
import { callAI } from "../modules/ai/aiChat";
import { resolveTaskOfficeId } from "../lib/taskTenantVisibility";

/* ── helpers ────────────────────────────────────── */
function sqlOne(r: any)  { return (r?.rows ?? r)?.[0] ?? null; }
function sqlAll(r: any)  { return r?.rows ?? r ?? [];          }

/* ── types ──────────────────────────────────────── */
export type AIActionType =
  | "CREATE_TASK"
  | "REQUEST_DOCUMENT"
  | "SCHEDULE_HEARING"
  | "SEND_MESSAGE"
  | "ALERT_ONLY";

export interface AIAutoTask {
  id:               string;
  type:             AIActionType;
  title:            string;
  description:      string;
  priority:         "high" | "medium" | "low";
  requiresApproval: true;
  status:           "pending_approval" | "approved" | "rejected";
}

export interface AIInsight {
  id:          string;
  case_id:     string;
  office_id:   string;
  risks:       string[];
  suggestions: string[];
  alerts:      string[];
  auto_tasks:  AIAutoTask[];
  created_at:  string;
}

/* ── readiness — schema owned by Migration 043 ── */
let insightsSchemaReady = false;
export async function ensureAIInsightsTable() {
  if (insightsSchemaReady) return;
  try {
    const r = await db.execute(sql`
      SELECT to_regclass('public.case_ai_insights') IS NOT NULL AS present
    `).catch(() => ({ rows: [{}] }));
    const row = ((r as { rows?: Record<string, unknown>[] }).rows ?? [])[0] ?? {};
    if (!row.present) {
      console.error("[case.ai] Migration 043 schema not ready — case_ai_insights missing");
      return;
    }
    insightsSchemaReady = true;
  } catch { /* non-blocking */ }
}

/* ── Mask PII before sending to external AI ─────── */
function maskSensitiveData(ctx: Record<string, any>): {
  masked: Record<string, any>;
  tokenMap: Record<string, string>;
} {
  const tokenMap: Record<string, string> = {};
  const masked  = { ...ctx };

  /* Client name → anonymous token */
  if (ctx.clientName) {
    const token = "العميل-م";
    tokenMap[token] = ctx.clientName;
    masked.clientName = token;
  }
  /* Assigned lawyer name → anonymous token */
  if (ctx.assignedLawyer) {
    const token = "المحامي-م";
    tokenMap[token] = ctx.assignedLawyer;
    masked.assignedLawyer = token;
  }
  /* Redact ID numbers (10-digit), phone numbers (05xx / +966) from description */
  if (ctx.description) {
    masked.description = ctx.description
      .replace(/\b\d{10}\b/g, "***")
      .replace(/\+966\d{7,9}/g, "***")
      .replace(/\b05\d{8}\b/g, "***");
  }

  return { masked, tokenMap };
}

/* Restore tokens in AI response text (best-effort) */
function unmaskResponse(text: string, tokenMap: Record<string, string>): string {
  let result = text;
  for (const [token, real] of Object.entries(tokenMap)) {
    result = result.replaceAll(token, real);
  }
  return result;
}

/* ── Build context from DB ───────────────────────── */
async function buildCaseContext(caseId: string, officeId: string) {
  const caseRow = sqlOne(
    await db.execute(sql`
      SELECT * FROM cases
      WHERE id         = ${caseId}
        AND office_id  = ${officeId}
        AND deleted_at IS NULL
    `)
  );
  if (!caseRow) return null;

  const tasks = sqlAll(
    await db.execute(sql`
      SELECT title, status, priority, due_date
      FROM tasks WHERE case_id = ${caseId} AND office_id = ${officeId} LIMIT 20
    `)
  );

  const timeline = sqlAll(
    await db.execute(sql`
      SELECT t.entry_type, t.title, t.happened_at
      FROM case_timeline t
      WHERE t.case_id = ${caseId}
        AND EXISTS (
          SELECT 1 FROM cases c
          WHERE c.id = ${caseId}
            AND c.office_id = ${officeId}
            AND c.deleted_at IS NULL
        )
      ORDER BY t.happened_at DESC LIMIT 10
    `)
  );

  const docs = sqlAll(
    await db.execute(sql`
      SELECT file_name, created_at FROM storage_files
      WHERE office_id = ${officeId}
        AND case_id = ${caseId}
        AND COALESCE(is_deleted, false) = false
      ORDER BY created_at DESC
      LIMIT 5
    `)
  );

  return {
    title:          caseRow.title,
    type:           caseRow.case_type,
    status:         caseRow.status,
    clientName:     caseRow.client_name,
    assignedLawyer: caseRow.assigned_to,
    description:    caseRow.description,
    createdAt:      caseRow.created_at,
    tasks:          tasks.map((t: any) => ({
      title:    t.title,
      status:   t.status,
      priority: t.priority,
      dueDate:  t.due_date,
    })),
    recentTimeline: timeline.map((e: any) => ({
      type:  e.entry_type,
      title: e.title,
      date:  e.happened_at,
    })),
    documents: docs.map((d: any) => d.file_name),
  };
}

/* ── Gemini prompt ───────────────────────────────── */
const SYSTEM_PROMPT = `أنت مستشار قانوني ذكي متخصص في تحليل القضايا القانونية العربية.
مهمتك: تحليل بيانات القضية واقتراح إجراءات محددة وقابلة للتنفيذ.

قواعد صارمة:
- لا تنفذ أي إجراء مباشرة
- لا تعدّل أي بيانات
- فقط قدّم التحليل والمقترحات المنظمة
- اكتب كل المحتوى باللغة العربية
- أجب بـ JSON صحيح فقط بدون أي نص إضافي`;

function buildPrompt(ctx: any): string {
  return `حلل هذه القضية القانونية وقدّم توصياتك:

${JSON.stringify(ctx, null, 2)}

أعد JSON دقيقاً بالتنسيق التالي فقط (بدون markdown، بدون أي نص خارج JSON):
{
  "risks": [
    "وصف خطر محدد 1",
    "وصف خطر محدد 2",
    "وصف خطر محدد 3"
  ],
  "suggestions": [
    "اقتراح إجراء قانوني 1",
    "اقتراح إجراء قانوني 2",
    "اقتراح إجراء قانوني 3"
  ],
  "alerts": [
    "تنبيه عاجل 1"
  ],
  "autoTasks": [
    {
      "id": "t1",
      "type": "CREATE_TASK",
      "title": "عنوان المهمة القانونية",
      "description": "وصف تفصيلي للمهمة",
      "priority": "high",
      "requiresApproval": true,
      "status": "pending_approval"
    }
  ]
}

أنواع المهام المتاحة: CREATE_TASK | REQUEST_DOCUMENT | SCHEDULE_HEARING | SEND_MESSAGE | ALERT_ONLY
الأولويات: high | medium | low`;
}

/* ── fallback when AI unavailable ───────────────── */
function fallbackInsight(caseType: string) {
  const byType: Record<string, any> = {
    criminal: {
      risks:       ["احتمال تقادم مدة الاعتراض", "نقص في الأدلة الجنائية", "تعارض شهادات الشهود"],
      suggestions: ["مراجعة ملف الأدلة بالكامل", "التقدم بطلب تأجيل الجلسة إذا لزم", "إعداد مذكرة دفاع شاملة"],
      alerts:      ["تأكد من مواعيد الجلسات القادمة"],
      autoTasks:   [
        { id: "ft1", type: "CREATE_TASK", title: "إعداد مذكرة الدفاع", description: "إعداد مذكرة دفاع شاملة للقضية الجنائية", priority: "high", requiresApproval: true, status: "pending_approval" },
        { id: "ft2", type: "REQUEST_DOCUMENT", title: "طلب نسخة من محضر الضبط", description: "طلب الحصول على نسخة رسمية من محضر الضبط", priority: "medium", requiresApproval: true, status: "pending_approval" },
      ],
    },
    commercial: {
      risks:       ["نزاع محتمل على بنود العقد", "تأخر في سداد المبالغ المتنازع عليها", "غياب وثائق داعمة للمطالبة"],
      suggestions: ["جمع جميع المستندات المالية الداعمة", "إعداد تقرير خبير مالي", "استكشاف التسوية الودية أولاً"],
      alerts:      ["مراجعة مواعيد التقادم التجارية"],
      autoTasks:   [
        { id: "ft1", type: "CREATE_TASK", title: "إعداد تقرير المطالبة المالية", description: "حساب وتوثيق كامل المبالغ المطالب بها مع الفوائد", priority: "high", requiresApproval: true, status: "pending_approval" },
      ],
    },
    civil: {
      risks:       ["احتمال عدم قبول الدعوى شكلاً", "نقص في الإثبات", "تعقيدات إجرائية"],
      suggestions: ["التحقق من اختصاص المحكمة", "مراجعة شروط قبول الدعوى", "إعداد حافظة مستندات متكاملة"],
      alerts:      ["تأكد من سريان مدة التقاضي"],
      autoTasks:   [
        { id: "ft1", type: "REQUEST_DOCUMENT", title: "تجميع المستندات الداعمة", description: "جمع وتصنيف جميع المستندات اللازمة للدعوى المدنية", priority: "high", requiresApproval: true, status: "pending_approval" },
      ],
    },
  };

  return byType[caseType] ?? {
    risks:       ["مراجعة مدة التقادم", "التأكد من اكتمال المستندات", "متابعة مواعيد الجلسات"],
    suggestions: ["إعداد ملخص القضية", "التواصل مع الموكل لتحديث المعلومات", "مراجعة الإجراءات المتبقية"],
    alerts:      ["تحقق من جدول الجلسات القادمة"],
    autoTasks:   [
      { id: "ft1", type: "CREATE_TASK", title: "مراجعة ملف القضية", description: "مراجعة شاملة لكافة وثائق وإجراءات القضية", priority: "medium", requiresApproval: true, status: "pending_approval" },
    ],
  };
}

/* ══════════════════════════════════════════════════
   PUBLIC API
══════════════════════════════════════════════════ */

/** Run AI analysis and persist result */
export async function runAIAnalysis(caseId: string, officeId: string): Promise<AIInsight | null> {
  await ensureAIInsightsTable();

  const ctx = await buildCaseContext(caseId, officeId);
  if (!ctx) return null;

  /* ── Mask PII before sending context to external AI ── */
  const { masked: maskedCtx, tokenMap } = maskSensitiveData(ctx);

  let parsed: any = null;
  try {
    const { reply } = await callAI(SYSTEM_PROMPT, buildPrompt(maskedCtx), [], "gemini", officeId);
    /* Un-mask any tokens that appeared in the AI response */
    const unmasked = unmaskResponse(reply, tokenMap);
    const clean = unmasked
      .replace(/```json\n?/g, "")
      .replace(/```\n?/g, "")
      .trim();
    parsed = JSON.parse(clean);
  } catch {
    parsed = fallbackInsight(ctx.type ?? "civil");
  }

  const risks       = (parsed.risks       ?? []).slice(0, 5);
  const suggestions = (parsed.suggestions ?? []).slice(0, 5);
  const alerts      = (parsed.alerts      ?? []).slice(0, 3);
  const autoTasks   = (parsed.autoTasks   ?? []).slice(0, 4).map((t: any, i: number) => ({
    id:               t.id ?? `ai-${Date.now()}-${i}`,
    type:             t.type             ?? "CREATE_TASK",
    title:            t.title            ?? "مهمة مقترحة",
    description:      t.description      ?? "",
    priority:         t.priority         ?? "medium",
    requiresApproval: true,
    status:           "pending_approval",
  }));

  const row = sqlOne(await db.execute(sql`
    INSERT INTO case_ai_insights
      (case_id, office_id, risks, suggestions, alerts, auto_tasks)
    VALUES
      (${caseId}, ${officeId},
       ${JSON.stringify(risks)}::jsonb,
       ${JSON.stringify(suggestions)}::jsonb,
       ${JSON.stringify(alerts)}::jsonb,
       ${JSON.stringify(autoTasks)}::jsonb)
    RETURNING *
  `));

  return row as AIInsight;
}

/** Get latest cached insight for a case */
export async function getLatestInsight(caseId: string, officeId: string): Promise<AIInsight | null> {
  await ensureAIInsightsTable();
  const owned = sqlOne(await db.execute(sql`
    SELECT 1 FROM cases
    WHERE id = ${caseId} AND office_id = ${officeId} AND deleted_at IS NULL
    LIMIT 1
  `));
  if (!owned) return null;
  const row = sqlOne(await db.execute(sql`
    SELECT * FROM case_ai_insights
    WHERE case_id = ${caseId} AND office_id = ${officeId}
    ORDER BY created_at DESC LIMIT 1
  `));
  return row as AIInsight | null;
}

/** Approve auto-task → create real task */
export async function approveAITask(
  insightId: string,
  taskId: string,
  caseId: string,
  officeId: string,
): Promise<any> {
  const insight = sqlOne(await db.execute(sql`
    SELECT i.* FROM case_ai_insights i
    JOIN cases c ON c.id = i.case_id AND c.office_id = i.office_id AND c.deleted_at IS NULL
    WHERE i.id = ${insightId} AND i.office_id = ${officeId} AND i.case_id = ${caseId}
  `));
  if (!insight) return null;

  const tasks   = (insight.auto_tasks ?? []) as AIAutoTask[];
  const target  = tasks.find(t => t.id === taskId);
  if (!target || target.status !== "pending_approval") return null;

  /* create real task — never insert office_id NULL */
  const resolvedOffice = resolveTaskOfficeId(officeId);
  if (!resolvedOffice) return null;

  const created = sqlOne(await db.execute(sql`
    INSERT INTO tasks (case_id, title, description, priority, status, office_id)
    VALUES (
      ${caseId},
      ${target.title},
      ${target.description ?? ""},
      ${target.priority ?? "medium"},
      'todo',
      ${resolvedOffice}
    )
    RETURNING *
  `));

  /* mark as approved in insight */
  const updated = tasks.map(t => t.id === taskId ? { ...t, status: "approved" as const } : t);
  await db.execute(sql`
    UPDATE case_ai_insights SET auto_tasks = ${JSON.stringify(updated)}::jsonb
    WHERE id = ${insightId} AND office_id = ${resolvedOffice}
  `);

  return created;
}

/** Reject auto-task */
export async function rejectAITask(
  insightId: string,
  taskId: string,
  officeId: string,
  caseId: string,
): Promise<{ ok: boolean }> {
  const insight = sqlOne(await db.execute(sql`
    SELECT i.* FROM case_ai_insights i
    JOIN cases c ON c.id = i.case_id AND c.office_id = i.office_id AND c.deleted_at IS NULL
    WHERE i.id = ${insightId} AND i.office_id = ${officeId} AND i.case_id = ${caseId}
  `));
  if (!insight) return { ok: false };

  const updated = ((insight.auto_tasks ?? []) as AIAutoTask[])
    .map(t => t.id === taskId ? { ...t, status: "rejected" as const } : t);
  await db.execute(sql`
    UPDATE case_ai_insights SET auto_tasks = ${JSON.stringify(updated)}::jsonb
    WHERE id = ${insightId} AND office_id = ${officeId}
  `);
  return { ok: true };
}
