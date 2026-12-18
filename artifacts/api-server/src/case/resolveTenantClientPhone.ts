/**
 * ASEOD-001 / PAEC — fail-closed tenant-scoped client phone resolution.
 * Used by case status WhatsApp notify. Never selects by name alone.
 */
export type PhoneResolveResult =
  | { ok: true; phone: string }
  | { ok: false; reason: string };

export type ClientPhoneRow = { phone?: string | null; office_id?: string | null };

/**
 * Pure selection over already-fetched candidate rows.
 * Callers must query WITH office_id = tenantId (or pass only tenant-scoped rows).
 */
export function selectUniqueTenantPhone(
  tenantId: string,
  rows: ClientPhoneRow[],
): PhoneResolveResult {
  if (!tenantId || !String(tenantId).trim()) {
    return { ok: false, reason: "missing_tenant" };
  }
  const scoped = rows.filter((r) => {
    const phone = typeof r.phone === "string" ? r.phone.trim() : "";
    if (!phone) return false;
    // If office_id present on row, require exact match (defense in depth).
    if (r.office_id != null && String(r.office_id) !== String(tenantId)) return false;
    return true;
  });
  if (scoped.length === 0) return { ok: false, reason: "no_recipient" };
  if (scoped.length > 1) return { ok: false, reason: "ambiguous_recipient" };
  return { ok: true, phone: String(scoped[0].phone).trim() };
}

/** Build the mandatory SQL predicate fragments for static/fitness checks. */
export const CLIENT_PHONE_TENANT_SQL_MARKERS = [
  "office_id = ${this.tenantId}",
  "full_name = ${c.clientName}",
] as const;
