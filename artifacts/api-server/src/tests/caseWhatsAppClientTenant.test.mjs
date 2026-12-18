/**
 * PAEC-001 P0 — WhatsApp case-status notify must resolve client phone
 * within the acting tenant (office_id). Name-only lookup is forbidden.
 *
 * Run: node --import tsx src/tests/caseWhatsAppClientTenant.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "../case");
const src = readFileSync(join(root, "case.service.ts"), "utf8");

test("notifyWhatsApp clients phone SELECT binds office_id to tenant", () => {
  assert.match(src, /notifyWhatsApp/);
  assert.match(
    src,
    /SELECT phone FROM clients[\s\S]{0,200}office_id\s*=\s*\$\{this\.tenantId\}/,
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

console.log("PASS caseWhatsAppClientTenant");
