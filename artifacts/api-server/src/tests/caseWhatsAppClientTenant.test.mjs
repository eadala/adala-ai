/**
 * PAEC/ASEOD — WhatsApp case-status notify must resolve client phone
 * within the acting tenant (office_id). Name-only lookup is forbidden.
 *
 * Run: node --test src/tests/caseWhatsAppClientTenant.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "../case");
const src = readFileSync(join(root, "case.service.ts"), "utf8");

test("notifyWhatsApp prefers the office-scoped case-client link", () => {
  assert.match(src, /FROM client_case_links ccl/);
  assert.match(src, /ccl\.case_id = \$\{c\.id\}/);
  assert.match(src, /ccl\.office_id = \$\{this\.tenantId\}/);
  assert.match(src, /cl\.office_id = \$\{this\.tenantId\}/);
  assert.match(src, /cl\.id::text = ccl\.client_id/);
  assert.doesNotMatch(src, /cl\.id = ccl\.client_id/);
});

test("notifyWhatsApp clients phone SELECT binds office_id to tenant", () => {
  assert.match(src, /notifyWhatsApp/);
  assert.match(src, /selectUniqueTenantPhone/);
  assert.match(
    src,
    /SELECT phone, office_id FROM clients[\s\S]{0,220}office_id\s*=\s*\$\{this\.tenantId\}/,
    "clients phone lookup must include office_id = this.tenantId",
  );
});

test("notifyWhatsApp must not use name-only clients phone lookup", () => {
  assert.doesNotMatch(
    src,
    /SELECT phone FROM clients WHERE full_name = \$\{c\.clientName\} AND phone IS NOT NULL LIMIT 1/,
    "unscoped name-only clients phone query must be removed",
  );
});

test("notifyWhatsApp fetches LIMIT 2 to detect ambiguous recipients", () => {
  assert.match(src, /LIMIT 2/);
});

console.log("PASS caseWhatsAppClientTenant");
