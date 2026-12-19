/* eslint-disable @typescript-eslint/no-explicit-any -- pre-existing lint debt; pagination touch-up */
/**
 * Case Communications Module — وحدة الاتصالات الداخلية للقضية
 * ─────────────────────────────────────────────────────────────
 * chat داخلي مرتبط بكل قضية (case_messages table)
 */

import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

export class CaseCommunications {
  constructor(private readonly tenantId: string) {}

  private async assertOwnedCase(caseId: string): Promise<void> {
    const owned = await db.execute(sql`
      SELECT 1 FROM cases
      WHERE id = ${caseId}
        AND office_id = ${this.tenantId}
        AND deleted_at IS NULL
      LIMIT 1
    `);
    if ((((owned as any).rows ?? []) as unknown[]).length === 0) {
      throw Object.assign(new Error("القضية غير موجودة"), { statusCode: 404 });
    }
  }

  async getMessages(caseId: string): Promise<any[]> {
    await this.assertOwnedCase(caseId);
    const r = await db.execute(sql`
      SELECT id, case_id, sender_name, body, msg_type, is_read, created_at
      FROM case_messages
      WHERE case_id = ${caseId} AND office_id = ${this.tenantId}
      ORDER BY created_at ASC
    `);
    return (r as any).rows ?? (r as any) ?? [];
  }

  async sendMessage(caseId: string, data: {
    body:         string;
    sender_id?:   string;
    sender_name?: string;
    msg_type?:    string;
  }): Promise<any> {
    await this.assertOwnedCase(caseId);
    const id = crypto.randomUUID();
    await db.execute(sql`
      INSERT INTO case_messages (id, case_id, office_id, sender_id, sender_name, body, msg_type)
      VALUES (${id}, ${caseId}, ${this.tenantId}, ${data.sender_id ?? null}, ${data.sender_name ?? "المحامي"}, ${data.body}, ${data.msg_type ?? "internal"})
    `);
    return { id, case_id: caseId, ...data, created_at: new Date().toISOString() };
  }

  async markRead(caseId: string): Promise<void> {
    await this.assertOwnedCase(caseId);
    await db.execute(sql`
      UPDATE case_messages SET is_read = true
      WHERE case_id = ${caseId} AND office_id = ${this.tenantId}
    `);
  }
}
