/* eslint-disable @typescript-eslint/no-explicit-any -- pre-existing lint debt; pagination touch-up */
/**
 * Case Tasks Module — وحدة المهام المرتبطة بالقضية
 */

import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { resolveTaskOfficeId } from "../../lib/taskTenantVisibility";

export class CaseTasks {
  constructor(private readonly tenantId: string) {}

  async getTasks(caseId: string): Promise<any[]> {
    const officeId = resolveTaskOfficeId(this.tenantId);
    if (!officeId) {
      throw Object.assign(new Error("تعذر تحديد المكتب — صلاحية العرض مرفوضة"), { statusCode: 403 });
    }

    /* tasks.case_id and tasks.office_id are TEXT. Compare as text. */
    const owned = await db.execute(sql`
      SELECT 1 FROM cases
      WHERE id = ${caseId} AND office_id = ${this.tenantId} AND deleted_at IS NULL
      LIMIT 1
    `);
    if ((((owned as any).rows ?? []) as unknown[]).length === 0) {
      throw Object.assign(new Error("القضية غير موجودة"), { statusCode: 404 });
    }
    const r = await db.execute(sql`
      SELECT id, title, description, status, priority, assignee_name, due_date, created_at
      FROM tasks
      WHERE case_id = ${caseId}
        AND office_id = ${officeId}
      ORDER BY created_at DESC
    `);
    return (r as any).rows ?? (r as any) ?? [];
  }

  async createTask(caseId: string, caseTitle: string, data: {
    title:         string;
    description?:  string;
    priority?:     string;
    assignee_name?: string;
    due_date?:     string;
  }): Promise<any> {
    const officeId = resolveTaskOfficeId(this.tenantId);
    if (!officeId) {
      throw new Error("تعذر تحديد المكتب — صلاحية إنشاء المهمة مرفوضة");
    }

    const r = await db.execute(sql`
      INSERT INTO tasks (case_id, case_title, office_id, title, description, priority, assignee_name, due_date, status)
      VALUES (
        ${caseId},
        ${caseTitle},
        ${officeId},
        ${data.title},
        ${data.description ?? null},
        ${data.priority ?? "medium"},
        ${data.assignee_name ?? null},
        ${data.due_date ? sql`${data.due_date}::date` : sql`NULL`},
        'todo'
      )
      RETURNING id, title, status, priority, assignee_name, due_date, created_at
    `);
    return ((r as any).rows ?? (r as any))?.[0] ?? {};
  }

  async updateTaskStatus(taskId: string, status: string): Promise<void> {
    const officeId = resolveTaskOfficeId(this.tenantId);
    if (!officeId) {
      throw new Error("تعذر تحديد المكتب — صلاحية تحديث المهمة مرفوضة");
    }

    await db.execute(sql`
      UPDATE tasks SET status = ${status}, updated_at = NOW()
      WHERE id = ${taskId}::uuid AND office_id = ${officeId}
    `);
  }
}
