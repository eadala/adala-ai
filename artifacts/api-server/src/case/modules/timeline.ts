/* eslint-disable @typescript-eslint/no-explicit-any -- pre-existing lint debt; pagination touch-up */
/**
 * Case Timeline Module — وحدة الجدول الزمني للقضية
 *
 * Schema (migration 038): case_timeline has NO office_id.
 * Tenant isolation is via JOIN/EXISTS on cases.office_id — never phantom office_id predicates.
 */

import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

export class CaseTimeline {
  constructor(private readonly tenantId: string) {}

  private ownedCasePredicate(caseId: string) {
    return sql`EXISTS (
      SELECT 1 FROM cases c
      WHERE c.id::text = ${caseId}
        AND c.office_id = ${this.tenantId}
        AND c.deleted_at IS NULL
    )`;
  }

  async getEntries(caseId: string): Promise<any[]> {
    const r = await db.execute(sql`
      SELECT t.id, t.case_id, t.entry_type, t.title, t.description,
             t.happened_at, t.is_shared, t.created_by, t.created_at
      FROM case_timeline t
      WHERE t.case_id = ${caseId}
        AND ${this.ownedCasePredicate(caseId)}
      ORDER BY t.happened_at DESC
    `);
    return (r as any).rows ?? (r as any) ?? [];
  }

  async addEntry(caseId: string, data: {
    entry_type:   string;
    title:        string;
    description?: string;
    is_shared?:   boolean;
    created_by?:  string;
  }): Promise<any> {
    const id = crypto.randomUUID();
    const ins = await db.execute(sql`
      INSERT INTO case_timeline (id, case_id, entry_type, title, description, is_shared, created_by)
      SELECT ${id}, ${caseId}, ${data.entry_type}, ${data.title},
             ${data.description ?? null}, ${data.is_shared ?? true}, ${data.created_by ?? null}
      WHERE ${this.ownedCasePredicate(caseId)}
      RETURNING id, case_id, entry_type, title, description, happened_at, is_shared, created_by, created_at
    `);
    const row = ((ins as any).rows ?? [])[0];
    if (!row) {
      const err = new Error("القضية غير موجودة");
      (err as any).status = 404;
      throw err;
    }
    return row;
  }

  async deleteEntry(entryId: string): Promise<void> {
    await db.execute(sql`
      DELETE FROM case_timeline t
      USING cases c
      WHERE t.id = ${entryId}
        AND t.case_id = c.id::text
        AND c.office_id = ${this.tenantId}
        AND c.deleted_at IS NULL
    `);
  }
}
