/**
 * Case Service — المصدر الوحيد للحقيقة (Single Source of Truth)
 * ───────────────────────────────────────────────────────────────
 * القواعد الصارمة:
 *  ✅ كل الـ business logic هنا
 *  ✅ يستخدم CaseRepository للـ DB
 *  ✅ يُطلق أحداث CaseEvents
 *  ❌ لا DB مباشر هنا
 *  ❌ لا req/res هنا (Controller's responsibility)
 */

import { CaseRepository }        from "./case.repository";
import { CaseEvents }             from "./case.events";
import { auditLog }               from "../lib/auditLogger";
import { notifyTelegramCaseStatus } from "../modules/integrations/telegram";
import type { CreateCaseInput, UpdateCaseInput, CaseFilters, CaseEntity } from "./case.entity";
import { STATUS_LABELS }          from "./case.entity";
import { selectUniqueTenantPhone } from "./resolveTenantClientPhone";

export class CaseService {
  private repo: CaseRepository;

  constructor(
    private readonly tenantId: string,
    private readonly userId?: string,
  ) {
    this.repo = new CaseRepository(tenantId);
  }

  /* ── List ── */
  async listCases(filters?: CaseFilters): Promise<CaseEntity[]> {
    return this.repo.findAll(filters);
  }

  /* ── Count (for pagination totals) ── */
  async countCases(filters?: Pick<CaseFilters, "status" | "caseType" | "search" | "assignedUserId">): Promise<number> {
    return this.repo.countAll(filters);
  }

  /* ── Stats ── */
  async getStats() {
    return this.repo.getStats();
  }

  /* ── Get one ── */
  async getCase(id: string): Promise<CaseEntity> {
    const c = await this.repo.findById(id);
    if (!c) throw Object.assign(new Error("القضية غير موجودة"), { statusCode: 404 });
    return c;
  }

  /* ── Create ── */
  async createCase(data: CreateCaseInput): Promise<CaseEntity> {
    if (!data.title?.trim()) throw Object.assign(new Error("العنوان مطلوب"), { statusCode: 400 });

    let clientName = data.clientName;
    const clientId = data.clientId?.trim() || undefined;
    if (clientId) {
      const owned = await this.resolveOwnedClient(clientId);
      if (!owned) {
        throw Object.assign(new Error("الموكل غير موجود في هذا المكتب"), { statusCode: 404 });
      }
      if (!clientName?.trim()) clientName = owned.fullName;
    }

    const created = clientId
      ? await this.createCaseWithClientLink({ ...data, clientName, createdBy: this.userId }, clientId)
      : await this.repo.create({
          ...data,
          clientName,
          createdBy: this.userId,
        });

    CaseEvents.emit("CASE_CREATED", created);
    auditLog({ userId: this.userId, action: "create", resource: "cases", resourceId: created.id, details: created.title }).catch(() => {});
    return created;
  }

  /** Verify client belongs to this tenant; return display name. */
  private async resolveOwnedClient(clientId: string): Promise<{ fullName: string } | null> {
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const r = await db.execute(sql`
      SELECT full_name FROM clients
      WHERE id::text = ${clientId}
        AND office_id = ${this.tenantId}
        AND deleted_at IS NULL
      LIMIT 1
    `);
    const row = ((r as any).rows ?? r)?.[0];
    if (!row) return null;
    return { fullName: String(row.full_name ?? "") };
  }

  /** Persist the case and its office client link together. */
  private async createCaseWithClientLink(data: CreateCaseInput, clientId: string): Promise<CaseEntity> {
    const { db } = await import("@workspace/db");
    return db.transaction(async (tx) => {
      const created = await this.repo.create(data, tx);
      await this.linkOwnedClient(clientId, created.id, tx);
      return created;
    });
  }

  /** Persist durable client↔case link for this office only. */
  private async linkOwnedClient(
    clientId: string,
    caseId: string,
    executor?: { execute: (query: unknown) => Promise<unknown> },
  ): Promise<void> {
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const client = executor ?? db;
    const linked = await client.execute(sql`
      INSERT INTO client_case_links (client_id, case_id, portal_token_id, portal_token, office_id)
      SELECT ${clientId}, ${caseId}, NULL, NULL, ${this.tenantId}
      WHERE EXISTS (
        SELECT 1 FROM clients
        WHERE id::text = ${clientId}
          AND office_id = ${this.tenantId}
          AND deleted_at IS NULL
      )
      ON CONFLICT (client_id, case_id) DO NOTHING
      RETURNING client_id
    `);
    const rows = Array.isArray(linked) ? linked : ((linked as { rows?: unknown[] })?.rows ?? []);
    if (rows.length === 0) {
      throw Object.assign(new Error("تعذر ربط الموكل بالقضية"), { statusCode: 409 });
    }
  }

  /* ── Update ── */
  async updateCase(id: string, data: UpdateCaseInput): Promise<{ before: CaseEntity; after: CaseEntity }> {
    const before = await this.getCase(id);
    const updated = await this.repo.update(id, data);
    if (!updated) throw Object.assign(new Error("فشل التحديث"), { statusCode: 500 });

    /* Side-effects: WhatsApp / Telegram notification on status change */
    if (data.status && data.status !== before.status) {
      notifyTelegramCaseStatus(updated as any).catch(() => {});
      this.notifyWhatsApp(updated).catch(() => {});
    }

    CaseEvents.emit("CASE_UPDATED", { before, after: updated });
    auditLog({ userId: this.userId, action: "update", resource: "cases", resourceId: id, details: updated.title }).catch(() => {});
    return { before, after: updated };
  }

  /* ── Soft Delete (default) ── */
  async deleteCase(id: string): Promise<void> {
    await this.getCase(id);
    await this.repo.softDelete(id);
    CaseEvents.emit("CASE_DELETED", { id });
    auditLog({ userId: this.userId, action: "soft_delete", resource: "cases", resourceId: id }).catch(() => {});
  }

  /* ── Hard Delete (super_admin only) ── */
  async hardDeleteCase(id: string): Promise<void> {
    await this.repo.hardDelete(id);
    auditLog({ userId: this.userId, action: "hard_delete", resource: "cases", resourceId: id }).catch(() => {});
  }

  /* ── WhatsApp notification (private helper) ── */
  private async notifyWhatsApp(c: CaseEntity): Promise<void> {
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    try {
      const settingsR = await db.execute(sql`SELECT * FROM whatsapp_settings WHERE office_id = ${this.tenantId} LIMIT 1`);
      const settings: any = ((settingsR as any).rows ?? settingsR)?.[0];
      if (!settings?.enabled) return;

      // Prefer the stable case-client link. Name match remains only for
      // historical cases that have no link, and still fails closed on ambiguity.
      const linkedR = await db.execute(sql`
        SELECT DISTINCT cl.phone, cl.office_id
        FROM client_case_links ccl
        INNER JOIN clients cl
          ON cl.office_id = ${this.tenantId}
         AND (
           cl.id::text = ccl.client_id
           OR (
             cl.client_account_id IS NOT NULL
             AND cl.client_account_id <> ''
             AND cl.client_account_id = ccl.client_id
           )
         )
        WHERE ccl.case_id = ${c.id}
          AND ccl.office_id = ${this.tenantId}
          AND cl.deleted_at IS NULL
          AND cl.phone IS NOT NULL
        LIMIT 2
      `);
      const linkedRows = (((linkedR as any).rows ?? linkedR) ?? []) as Array<{
        phone?: string | null;
        office_id?: string | null;
      }>;

      let clientR = linkedR;
      if (linkedRows.length === 0) {
        if (!c.clientName || !String(c.clientName).trim()) return;
        clientR = await db.execute(sql`
          SELECT phone, office_id FROM clients
          WHERE full_name = ${c.clientName}
            AND office_id = ${this.tenantId}
            AND phone IS NOT NULL
          LIMIT 2
        `);
      }
      const rows = (((clientR as any).rows ?? clientR) ?? []) as Array<{
        phone?: string | null;
        office_id?: string | null;
      }>;
      const resolved = selectUniqueTenantPhone(this.tenantId, rows);
      if (!resolved.ok) return;

      const statusLabel = STATUS_LABELS[c.status] ?? c.status;
      const message = `السلام عليكم،\nتم تحديث حالة قضيتكم "${c.title}" إلى: ${statusLabel}.\nشكراً لثقتكم.`;

      if (settings.provider === "meta" && settings.meta_token && settings.meta_phone_id) {
        await fetch(`https://graph.facebook.com/v18.0/${settings.meta_phone_id}/messages`, {
          method: "POST",
          headers: { Authorization: `Bearer ${settings.meta_token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: resolved.phone,
            type: "text",
            text: { body: message },
          }),
        });
      }
    } catch { /* non-fatal */ }
  }
}
